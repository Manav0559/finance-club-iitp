import {bytes,fail,formats,https,json} from './validation.mjs';
import {single,postFor,transaction,log,editable} from './data.mjs';

const signatures={
  pdf:'255044462d',ppt:'d0cf11e0a1b11ae1',png:'89504e470d0a1a0a',jpg:'ffd8ff',
  zip:'504b0304',docx:'504b0304',xlsx:'504b0304',pptx:'504b0304'
};
const markers={pptx:'ppt/presentation.xml',docx:'word/document.xml',xlsx:'xl/workbook.xml'};

export async function upload(req,allowed,limit){
  if(req.headers.get('content-type')==='application/json'){
    const href=https((await json(req)).link);
    if(!href||!allowed.includes('link'))fail(400,'This event requires a file.');
    return {href};
  }
  const filename=req.headers.get('x-file-name');
  if(!filename || !/^[a-z0-9_-][a-z0-9_. -]{0,140}\.[a-z0-9]{2,5}$/i.test(filename))
    fail(400,'Choose a file with a short, valid name and extension.');
  const ext=filename.split('.').pop().toLowerCase();
  if(!allowed.includes(ext)||ext==='link')fail(415,'Choose one of the accepted file types.');
  const payload=await bytes(req,limit*1024*1024);
  if(!payload.length)fail(400,'Choose a non-empty file.');
  // Shallow format checks only. Never expand archives or render participant files inline.
  const signature=signatures[ext];
  if(signature?!payload.subarray(0,signature.length/2).equals(Buffer.from(signature,'hex')):payload.includes(0))
    fail(415,'File contents do not match the extension.');
  if(markers[ext]&&(!payload.includes(markers[ext])||payload.includes('vbaProject.bin')))
    fail(415,'Choose a standard Office document without macros.');
  return {filename,payload,ext};
}

export function download({filename,payload}){
  return new Response(payload,{headers:{
    'Content-Type':'application/octet-stream',
    'Content-Disposition':'attachment; filename="'+filename+'"',
    'Content-Security-Policy':"default-src 'none'; sandbox",
    'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'
  }});
}

// Serialize quota checks across different events. The insert and this check
// share a transaction so a rejected replacement keeps the previous file.
export async function enforceBudget(db,budget) {
  await db.query('SELECT pg_advisory_xact_lock(7280901)');
  const {used}=await single(db,'SELECT coalesce((SELECT sum(octet_length(payload)) FROM club.attachments),0) + '+
    'coalesce((SELECT sum(octet_length(payload)) FROM club.history),0) + '+
    'coalesce((SELECT sum(octet_length(payload)) FROM club.submissions),0) + '+
    'coalesce((SELECT sum(octet_length(screenshot)) FROM club.feedback),0) AS used');
  if(Number(used)>budget)fail(507,'Club file storage is full. Contact the organiser.');
}

export async function archiveFile(db,id,slot,username){
  await db.query('INSERT INTO club.history(post_id,kind,actor,filename,payload) '+
    'SELECT post_id,slot,$3,filename,payload FROM club.attachments WHERE post_id=$1 AND slot=$2',[id,slot,username]);
}

export async function archiveSubmission(db,id,registration,actor){
  await db.query('INSERT INTO club.history(post_id,kind,actor,registration_id,filename,payload,href,snapshot) '+
    "SELECT $1,'submission',$3,registration_id,filename,payload,href,"+
    "jsonb_build_object('submitted_at',submitted_at,'status',status,'feedback',feedback,'score',score,'place',place,'public_label',public_label) "+
    'FROM club.submissions WHERE registration_id=$2',[id,registration,actor]);
}

export async function attachment(db,req,post,actor,slot,fileBudget) {
  if(!['results','resource'].includes(slot) || (slot==='results' &&
      (post.type!=='event'||(!actor&&!post.settings.resultsPublished))))fail(404,'File not found.');
  if(req.method==='GET')return download(await single(db,
    'SELECT filename,payload FROM club.attachments WHERE post_id=$1 AND slot=$2',[post.id,slot]));
  if(!actor||!['PUT','DELETE'].includes(req.method))fail(405,'Unsupported file action.');
  if(!editable(actor,post.wing))fail(403,'Read-only access.');
  const file=req.method==='PUT'?await upload(req,formats.filter(f=>f!=='link'),10):null;
  return transaction(db,async tx=>{
    const current=await postFor(tx,post.id,actor,true);
    if(slot==='results' && current.type!=='event')fail(409,'Entry type changed.');
    await archiveFile(tx,post.id,slot,actor.username);
    if(file)await tx.query('INSERT INTO club.attachments(post_id,slot,filename,payload) VALUES ($1,$2,$3,$4) '+
      'ON CONFLICT (post_id,slot) DO UPDATE SET filename=excluded.filename,payload=excluded.payload',
      [post.id,slot,file.filename,file.payload]);
    else await tx.query('DELETE FROM club.attachments WHERE post_id=$1 AND slot=$2',[post.id,slot]);
    if(file)await enforceBudget(tx,fileBudget);
    await log(tx,actor,(file?'Uploaded ':'Removed ')+slot,post.title);
    return {ok:true};
  });
}
