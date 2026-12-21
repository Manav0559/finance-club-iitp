import {selection,single,transaction,postFor} from './data.mjs';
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
  const where=actor?.wing?'WHERE p.wing=$1':actor?'':'WHERE p.published';
  const {rows}=await db.query(selection+where+' ORDER BY p.created_at DESC,p.id',actor?.wing?[actor.wing]:[]);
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
  const input=postValues(data);
  const config=settings(data);
  return transaction(db,async tx=>{
    const old=id?await postFor(tx,id,actor,true):null;
    const wing=wingId(data.wing??old?.wing??actor.wing??'club');
    if(actor.wing && wing!==actor.wing)fail(403,'This account cannot publish for that wing.');
    const args=[...input,wing,JSON.stringify(config)];
    if(old) {
      if(data.updatedAt && Date.parse(data.updatedAt)!==+new Date(old.updatedAt))
        fail(409,'Another editor changed this entry. Reopen it before saving.');
      if(old.registrationCount && (data.type!=='event'||data.capacity<old.registrationCount))
        fail(409,'Keep this event and all its registered seats.');
      if(old.files?.results && data.type!=='event')fail(409,'Remove the results file first.');
      if(old.registrationCount && ((old.settings.teamMin??1)!==config.teamMin || (old.settings.teamMax??1)!==config.teamMax))
        fail(409,'Team sizes are locked after the first registration.');
      await tx.query('UPDATE club.posts SET type=$1,title=$2,summary=$3,body=$4,author=$5,link=$6,published=$7,'+
        'starts_at=$8,venue=$9,capacity=$10,registration_open=$11,wing=$12,settings=$13,updated_at=clock_timestamp() WHERE id=$14',[...args,id]);
    }else{
      id=(await single(tx,'INSERT INTO club.posts(type,title,summary,body,author,link,published,starts_at,venue,capacity,registration_open,wing,settings) '+
        'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id',args)).id;
    }
    return {post:await postFor(tx,id,actor)};
  });
}
