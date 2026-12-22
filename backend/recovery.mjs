import {fail,bool} from './validation.mjs';
import {transaction,postFor,masterOnly,uid,single,selection,log} from './data.mjs';
import {writePost} from './posts.mjs';
import {archiveFile,archiveSubmission,download} from './files.mjs';

// Use the database clock for the 14-day boundary, including during host sleep.
const age="interval '336 hours'";
const active='removed_at>clock_timestamp()-'+age;
export async function expire(db){
  await db.query('DELETE FROM club.posts WHERE removed_at<=clock_timestamp()-'+age);
  await db.query('DELETE FROM club.history WHERE removed_at<=clock_timestamp()-'+age);
}

export async function visibility(db,id,actor,data){
  const hidden=bool(data.hidden);
  return transaction(db,async tx=>{
    const post=await postFor(tx,id,actor,true);
    await tx.query('UPDATE club.posts SET hidden=$2,updated_at=clock_timestamp() WHERE id=$1',[id,hidden]);
    await log(tx,actor,hidden?'Hid entry':'Unhid entry',post.title);
    return {ok:true};
  });
}

export async function remove(db,id,actor,permanent){
  if(permanent)masterOnly(actor);
  return transaction(db,async tx=>{
    const post=await postFor(tx,id,actor,true);
    if(permanent)await tx.query('DELETE FROM club.posts WHERE id=$1',[id]);
    else await tx.query('UPDATE club.posts SET removed_at=clock_timestamp(),removed_by=$2,hidden=true WHERE id=$1',[id,actor.username]);
    await log(tx,actor,permanent?'Permanently deleted':'Moved to trash',post.title);
    return {ok:true};
  });
}

async function restoreVersion(tx,actor,version,parent){
  const {kind,post_id:id,registration_id:registration}=version;
  if(parent.removed_at)fail(409,'Restore the deleted entry first.');
  if(kind==='entry'){
    const {updatedAt,...snapshot}=version.snapshot;
    await writePost(tx,id,snapshot,actor,true);
  }else if(kind==='submission'){
    await archiveSubmission(tx,id,registration,actor.username);
    // A review belongs to a specific submission. Keep both together when swapping versions.
    const s=version.snapshot;
    await tx.query('UPDATE club.submissions SET filename=$2,payload=$3,href=$4,submitted_at=$5,status=$6,'+
      'feedback=$7,score=$8,place=$9,public_label=$10 WHERE registration_id=$1',
      [registration,version.filename,version.payload,version.href,s.submitted_at,s.status,s.feedback,s.score,s.place,s.public_label]);
    await tx.query("UPDATE club.posts SET settings=settings||'{\"resultsPublished\":false}'::jsonb,updated_at=clock_timestamp() WHERE id=$1",[id]);
  }else{
    if(kind==='results'&&parent.type!=='event')fail(409,'Restore the event before its results.');
    await archiveFile(tx,id,kind,actor.username);
    await tx.query('INSERT INTO club.attachments(post_id,slot,filename,payload) VALUES($1,$2,$3,$4) '+
      'ON CONFLICT(post_id,slot) DO UPDATE SET filename=excluded.filename,payload=excluded.payload',
      [id,kind,version.filename,version.payload]);
    await tx.query('UPDATE club.posts SET hidden=true,updated_at=clock_timestamp() WHERE id=$1',[id]);
  }
  await tx.query('DELETE FROM club.history WHERE id=$1',[version.id]);
}

export async function recovery(db,req,actor,kind,id,action){
  masterOnly(actor);
  const method=req.method;
  if(!kind&&method==='GET'){
    const entries=(await db.query('SELECT id,title,wing,removed_by AS actor,removed_at AS "removedAt",removed_at+'+age+
      ' AS expires FROM club.posts WHERE '+active+' ORDER BY removed_at DESC')).rows;
    const versions=(await db.query('SELECT h.id,h.kind,h.actor,h.filename,h.href,h.removed_at AS "removedAt",h.removed_at+'+age+
      ' AS expires,p.title,p.wing,p.removed_at IS NOT NULL AS blocked,r.name AS participant FROM club.history h '+
      'JOIN club.posts p ON p.id=h.post_id LEFT JOIN club.registrations r ON r.id=h.registration_id '+
      'WHERE h.'+active+' ORDER BY h.removed_at DESC')).rows;
    return {entries,versions};
  }
  if(!['entries','versions'].includes(kind))fail(404,'Unknown recovery item.');
  uid(id);
  const entry=kind==='entries';
  if(method==='GET'){
    if(entry){
      const post=await single(db,selection+'WHERE p.id=$1 AND p.'+active,[id]);
      if(!action)return {post};
      if(['resource','results'].includes(action))return download(await single(db,
        'SELECT filename,payload FROM club.attachments WHERE post_id=$1 AND slot=$2',[id,action]));
    }else{
      const v=await single(db,'SELECT * FROM club.history WHERE id=$1 AND '+active,[id]);
      if(v.kind==='entry')return {post:v.snapshot};
      if(v.href)return {href:v.href};
      return download(v);
    }
    fail(404,'File not found.');
  }
  const restore=method==='POST'&&action==='restore';
  if(!restore&&!(method==='DELETE'&&!action))fail(405,'Unsupported recovery operation.');
  return transaction(db,async tx=>{
    const parentId=entry?id:(await single(tx,'SELECT post_id FROM club.history WHERE id=$1',[id])).post_id;
    const parent=await single(tx,'SELECT title,type,removed_at FROM club.posts WHERE id=$1'+
      (entry?' AND '+active:'')+' FOR UPDATE',[parentId]);
    if(entry){
      if(restore)await tx.query('UPDATE club.posts SET removed_at=NULL,removed_by=NULL,hidden=true,updated_at=clock_timestamp() WHERE id=$1',[id]);
      else await tx.query('DELETE FROM club.posts WHERE id=$1',[id]);
    }else{
      const version=await single(tx,'SELECT * FROM club.history WHERE id=$1 AND '+active+' FOR UPDATE',[id]);
      if(restore)await restoreVersion(tx,actor,version,parent);
      else await tx.query('DELETE FROM club.history WHERE id=$1',[id]);
    }
    await log(tx,actor,(restore?'Restored ':'Permanently deleted ')+(entry?'entry':'version'),parent.title);
    return {ok:true};
  });
}
