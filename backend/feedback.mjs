import {readFile} from 'node:fs/promises';
import {digest} from './auth.mjs';
import {fail,json,text} from './validation.mjs';
import {log,masterOnly,single,transaction,throttle} from './data.mjs';
import {download,enforceBudget} from './files.mjs';
import {asset} from './studio.mjs';
import {workbook} from './workbook.mjs';

const options={
  page:['Homepage','Wings','Roadmap','Publications','Events','Registration','Submissions & results','Club Studio','Other'],
  device:['Phone','Desktop / laptop','Tablet'],
  theme:['Light','Dark','Both'],
  kind:['Suggestion','Bug','Praise','Question'],
  impact:['Minor','Major','Blocked','No issue']
};
const statuses=['New','In progress','Resolved'];
const fields={name:70,location:180,browser:80,steps:1500,expected:1000,message:3000};
function validate(data){
  const result={};
  for(const [key,list] of Object.entries(options)){
    if(!list.includes(data[key]))fail(400,'Select a valid '+key+'.');
    result[key]=data[key];
  }
  for(const key of ['rating','experience']){
    if(!Number.isInteger(data[key])||data[key]<1||data[key]>5)fail(400,'Choose both ratings from 1 to 5.');
    result[key]=data[key];
  }
  for(const [key,max] of Object.entries(fields)){
    const required=key==='message'||(data.kind==='Bug'&&['steps','expected'].includes(key));
    result[key]=required||data[key]?text(data[key],key,max):'';
  }
  return result;
}
function image(value){
  if(value==null)return null;
  if(typeof value!=='string'||!value.startsWith('/9j/'))fail(415,'Attach a screenshot image.');
  const bytes=Buffer.from(value,'base64');
  if(bytes.length>1024*1024)fail(413,'Choose a smaller screenshot.');
  if(bytes.length<32||bytes.readUInt16BE(bytes.length-2)!==0xffd9||bytes.toString('base64')!==value)
    fail(415,'Invalid screenshot.');
  return bytes;
}

async function allowed(db,secret,lock=false){
  const link=await single(db,'SELECT secret,enabled FROM club.feedback_link'+(lock?' FOR SHARE':''));
  if(!link.enabled||link.secret!==secret)fail(404,'This invitation is unavailable. Ask the organiser for the latest link.');
}
export async function review(db,req,path,ip,budget){
  if(req.method==='GET')return asset(path.endsWith('.js')?'review.js':'review.html');
  if(req.method!=='POST'||path!=='/api/review')fail(404,'Not found.');
  // The fragment never goes into the HTTP request URL or the static build.
  const secret=req.headers.get('x-receipt');
  await allowed(db,secret);
  const data=await json(req,1450000);
  if(data.action==='open'){
    return {options,form:await readFile(new URL('./studio/form.html',import.meta.url),'utf8')};
  }
  if(data.action!=='submit')fail(400,'Invalid action.');
  const details=validate(data);
  const shot=image(data.screenshot);
  await throttle(db,digest('feedback:'+ip+':'+secret),150);
  return transaction(db,async tx=>{
    await allowed(tx,secret,true);
    if(shot) {
      await tx.query('SELECT pg_advisory_xact_lock(7280902)');
      const {used}=await single(tx,'SELECT coalesce(sum(octet_length(screenshot)),0) AS used FROM club.feedback');
      if(Number(used)+shot.length>32*1024*1024)fail(507,'Screenshot space is full. Remove the image and send the text.');
    }
    await tx.query('INSERT INTO club.feedback(details,screenshot) VALUES ($1,$2)',[details,shot]);
    if(shot)await enforceBudget(tx,budget);
    return {ok:true};
  });
}
const base='/api/admin/feedback';
const selection='SELECT id::text AS number,created,status,details,screenshot IS NOT NULL AS attached FROM club.feedback ORDER BY id DESC';
export async function inbox(db,req,path,actor,origin){
  masterOnly(actor);
  if(path===base&&req.method==='GET'){
    const {secret,enabled}=await single(db,'SELECT secret,enabled FROM club.feedback_link');
    const {rows}=await db.query(selection);
    return {url:origin+'/api/review#'+secret,enabled,rows,statuses,options};
  }
  if(path===base+'/link'&&req.method==='POST'){
    const {action}=await json(req);
    if(!['pause','resume','replace'].includes(action))fail(400,'Unknown action.');
    return transaction(db,async tx=>{
      if(action==='replace')await tx.query('UPDATE club.feedback_link SET secret=gen_random_uuid()');
      else await tx.query('UPDATE club.feedback_link SET enabled=$1',[action==='resume']);
      await log(tx,actor,'Feedback link',action);
      return {ok:true};
    });
  }
  if(path===base+'/export'&&req.method==='POST'){
    const {ids}=await json(req,500000);
    if(!Array.isArray(ids)||!ids.length||!ids.every(s=>typeof s==='string'&&/^\d{1,18}$/.test(s)))fail(400,'Choose reports.');
    const {rows}=await db.query(selection.replace(' ORDER BY',' WHERE id=ANY($1::bigint[]) ORDER BY'),[ids]);
    const keys=['name','kind','impact','page','location','device','browser','theme','rating','experience','message','steps','expected'];
    const file=workbook([['ID','Received (UTC)','Status','Reviewer','Type','Impact','Page','Section','Device','Browser','Theme','Page /5','Device /5','Feedback','Steps','Expected','Screenshot'],
      ...rows.map(r=>[r.number,new Date(r.created).toISOString(),r.status,...keys.map(k=>r.details[k]),r.attached?'Yes':'No'])]);
    return download({filename:'club-feedback.xlsx',payload:file});
  }
  const match=path.match(/^\/api\/admin\/feedback\/(\d{1,18})(\/image)?$/);
  if(match?.[2]&&req.method==='GET'){
    const {screenshot}=await single(db,'SELECT screenshot FROM club.feedback WHERE id=$1 AND screenshot IS NOT NULL',[match[1]]);
    return download({filename:'screenshot-'+match[1]+'.jpg',payload:screenshot});
  }
  if(match&&!match[2]&&req.method==='PATCH'){
    const {status}=await json(req);
    if(!statuses.includes(status))fail(400,'Choose a status.');
    return transaction(db,async tx=>{
      await single(tx,'UPDATE club.feedback SET status=$1 WHERE id=$2 RETURNING id',[status,match[1]]);
      await log(tx,actor,'Feedback '+status,'#'+match[1]);
      return {ok:true};
    });
  }
  fail(404,'Not found.');
}
