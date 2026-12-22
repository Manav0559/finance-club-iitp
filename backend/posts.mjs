import {isDeepStrictEqual} from 'node:util';
import {scope,selection,single,transaction,postFor,requireEdit,isMaster,log} from './data.mjs';
import {settings,postValues,wingId,fail} from './validation.mjs';

export function publicPost(post){
  if(!post.settings.resultsPublished){
    delete post.settings.announcement;
    delete post.settings.resultsLink;
    if(post.files)delete post.files.results;
  }
  return post;
}

export async function list(db,actor) {
  const {sql,args}=scope(actor);
  const {rows}=await db.query(selection+'WHERE p.removed_at IS NULL '+sql+' ORDER BY p.created_at DESC,p.id',args);
  return {posts:actor?rows:rows.map(publicPost)};
}

export async function detail(db,p) {
  if(p.settings.resultsPublished){
    p.winners=(await db.query('SELECT s.place,s.public_label AS label FROM club.submissions s '+
      "JOIN club.registrations r ON r.id=s.registration_id WHERE r.post_id=$1 AND s.public_label<>'' ORDER BY s.place,s.public_label",[p.id])).rows;
  }
  return {post:publicPost(p)};
}

export async function save(db,id,data,actor){
  return transaction(db,tx=>writePost(tx,id,data,actor));
}

export async function writePost(tx,id,data,actor,restoring=false){
  const input=postValues(data);
  const config=settings(data);
  const old=id?await postFor(tx,id,actor,true):null;
  const wing=wingId(data.wing??old?.wing??'club');
  if(!old)await requireEdit(tx,actor,wing);
  if(old&&!isMaster(actor)&&old.wing!==wing)fail(403,'Only the master can transfer entries.');
  const args=[...input,wing,JSON.stringify(config)];
  if(old) {
    if(data.updatedAt && Date.parse(data.updatedAt)!==+new Date(old.updatedAt))
      fail(409,'Another editor changed this entry. Reopen it before saving.');
    if(old.registrationCount && (data.type!=='event'||data.capacity<old.registrationCount))
      fail(409,'Keep this event and all its registered seats.');
    if(old.files?.results && data.type!=='event')fail(409,'Remove the results file first.');
    if(old.registrationCount && ((old.settings.teamMin??1)!==config.teamMin || (old.settings.teamMax??1)!==config.teamMax))
      fail(409,'Team sizes are locked after the first registration.');
    // A text edit must not be a way around recovery. Skip publication-only changes.
    const keys=['type','title','summary','body','author','link','published','startsAt','venue','capacity','registrationOpen','wing'];
    const changed=keys.some((k,i)=>k==='startsAt'?Number(new Date(old[k]))!==Number(new Date(args[i])):k!=='published'&&old[k]!==args[i]);
    if(changed||!isDeepStrictEqual(old.settings,config))
      await tx.query("INSERT INTO club.history(post_id,kind,actor,snapshot) VALUES($1,'entry',$2,$3)",
        [id,actor.username,JSON.stringify(old)]);
    await tx.query('UPDATE club.posts SET type=$1,title=$2,summary=$3,body=$4,author=$5,link=$6,published=$7,'+
      'starts_at=$8,venue=$9,capacity=$10,registration_open=$11,wing=$12,settings=$13,updated_at=clock_timestamp() WHERE id=$14',[...args,id]);
  }else{
    id=(await single(tx,'INSERT INTO club.posts(type,title,summary,body,author,link,published,starts_at,venue,capacity,registration_open,wing,settings) '+
      'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id',args)).id;
  }
  if(restoring)await tx.query('UPDATE club.posts SET hidden=true WHERE id=$1',[id]);
  await log(tx,actor,restoring?'Restored revision':old?'Edited entry':'Created entry',data.title);
  return {post:await postFor(tx,id,actor)};
}
