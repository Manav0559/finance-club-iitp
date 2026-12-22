import {randomBytes} from 'node:crypto';
import {digest} from './auth.mjs';
import {single,uid,postFor,transaction,throttle} from './data.mjs';
import {json,fail,attendee,bool,number,text,optional} from './validation.mjs';
import {upload,download,enforceBudget,archiveSubmission} from './files.mjs';

const newKey=()=>randomBytes(18).toString('base64url');
function writable(p){
  if(p.type!=='event'||p.settings.cancelled)fail(409,'This event is unavailable.');
}

export async function register(pool,id,req) {
  const data=await json(req);
  const [name,email]=attendee(data);
  return transaction(pool,async tx=>{
    const p=await postFor(tx,id,null,true);
    writable(p);
    const s=p.settings, now=Date.now();
    if(!p.registrationOpen || now<Date.parse(s.opens) || now>=Date.parse(s.closes||p.startsAt))
      fail(409,'Registration is closed.');
    if(p.registrationCount>=p.capacity)fail(409,'This event is full.');
    const team=s.teamMax>1?text(data.team,'a team name',100):null;
    const members=team?number(data.members,s.teamMin,s.teamMax):1;
    const receipt=s.submit?newKey():null;
    const result=await tx.query('INSERT INTO club.registrations(post_id,name,email,team,members,receipt) '+
      'VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id',[id,name,email,team,members,receipt?digest(receipt):null]);
    if(!result.rows.length)fail(409,'This email is already registered.');
    return receipt?{ok:true,receipt}:{ok:true};
  });
}

async function participant(db,id,receipt) {
  const result=await db.query('SELECT id FROM club.registrations WHERE post_id=$1 AND receipt=$2',[id,digest(receipt)]);
  if(!result.rows.length)fail(403,'Check the private code for this event.');
  return result.rows[0].id;
}
function canSubmit(post) {
  writable(post);
  const s=post.settings;
  if(!s.submit||!s.deadline||Date.now()<Date.parse(s.from)||Date.now()>=Date.parse(s.deadline))
    fail(409,'The submission window is closed.');
}

export async function submit(pool,post,req,ip,fileBudget) {
  await throttle(pool,digest('submission:'+ip),360);
  canSubmit(post);
  const receipt=req.headers.get('x-receipt')||'';
  await participant(pool,post.id,receipt);
  const file=await upload(req,post.settings.formats,post.settings.limit);
  return transaction(pool,async tx=>{
    const current=await postFor(tx,post.id,null,true);
    canSubmit(current);
    const s=current.settings;
    if(!s.formats.includes(file.ext||'link')||file.payload?.length>s.limit*1024*1024)
      fail(409,'The submission rules changed. Reload the event.');
    const registration=await participant(tx,post.id,receipt);
    if(s.replace)await archiveSubmission(tx,post.id,registration,'Participant');
    const result=await tx.query('INSERT INTO club.submissions AS sub(registration_id,filename,payload,href) VALUES($1,$2,$3,$4) '+
      'ON CONFLICT(registration_id) DO UPDATE SET filename=excluded.filename,payload=excluded.payload,href=excluded.href,'+
      "submitted_at=now() WHERE $5 AND sub.status='Pending' AND sub.feedback='' AND sub.score IS NULL AND sub.place IS NULL AND sub.public_label='' "+
      'RETURNING submitted_at AS "submittedAt"',[registration,file.filename??null,file.payload??null,file.href??null,s.replace]);
    if(!result.rows.length)fail(409,'Already submitted. Replacements are closed for this entry.');
    if(file.payload)await enforceBudget(tx,fileBudget);
    return {ok:true,...result.rows[0]};
  });
}

export async function check(pool,post,req) {
  const id=await participant(pool,post.id,req.headers.get('x-receipt')||'');
  const row=(await pool.query('SELECT filename,href,status,feedback,score,place,submitted_at AS "submittedAt" '+
    'FROM club.submissions WHERE registration_id=$1',[id])).rows[0];
  if(!row)return {submitted:false};
  const {submittedAt,filename,href,status,feedback,score,place}=row;
  return {submitted:true,submittedAt,filename,href,...(post.settings.resultsPublished&&status!=='Pending'?{review:{status,feedback,score,place}}:{})};
}

export async function roster(db,post,parts,req) {
  if(post.type!=='event')fail(404,'Event not found.');
  const [id,action]=parts;
  if(!parts.length&&req.method==='GET') {
    const {rows}=await db.query('SELECT r.id,r.name,r.email,r.team,r.members,r.checked_in AS "checkedIn",r.created_at AS "createdAt",'+
      's.submitted_at AS "submittedAt",s.filename,s.href,s.status,s.feedback,s.score,s.place,s.public_label AS "publicLabel" '+
      'FROM club.registrations r LEFT JOIN club.submissions s ON r.id=s.registration_id WHERE r.post_id=$1 ORDER BY r.created_at,r.id',[post.id]);
    return {registrations:rows};
  }
  const args=[uid(id),post.id];
  if(parts.length===1&&req.method==='PATCH'){
    const checked=bool((await json(req)).checkedIn);
    return {registration:await single(db,'UPDATE club.registrations SET checked_in=$3 WHERE id=$1 AND post_id=$2 RETURNING id,checked_in AS "checkedIn"',[...args,checked])};
  }
  if(parts.length!==2)fail(404,'Unknown action.');
  if(action==='receipt'&&req.method==='POST'){
    const receipt=newKey();
    await single(db,'UPDATE club.registrations SET receipt=$3 WHERE id=$1 AND post_id=$2 RETURNING id',[...args,digest(receipt)]);
    return {receipt};
  }
  if(action==='file'&&req.method==='GET')return download(await single(db,
    'SELECT filename,payload FROM club.submissions s JOIN club.registrations r ON r.id=s.registration_id '+
    'WHERE r.id=$1 AND r.post_id=$2 AND filename IS NOT NULL',args));
  if(action==='review'&&req.method==='PUT'){
    const d=await json(req,16000);
    if(!['Pending','Shortlisted','Selected','Not selected','Reviewed'].includes(d.status))fail(400,'Invalid decision.');
    if(d.score!=null && (!Number.isFinite(d.score)||d.score<0||d.score>100))fail(400,'Use a score from 0 to 100.');
    const place=d.place==null?null:number(d.place,1,100000);
    const label=optional(d.publicLabel,100);
    if(label && (!place || d.status==='Pending'))fail(400,'Published names need a rank and a completed decision.');
    await single(db,'UPDATE club.submissions s SET status=$3,score=$4,feedback=$5,public_label=$6,place=$7 '+
      'FROM club.registrations r WHERE r.id=s.registration_id AND r.id=$1 AND r.post_id=$2 RETURNING r.id',
      [...args,d.status,d.score??null,optional(d.feedback),label,place]);
    return {ok:true};
  }
  fail(404,'Unknown action.');
}
