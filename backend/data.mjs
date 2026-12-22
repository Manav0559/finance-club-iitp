import {fail} from './validation.mjs';

export async function single(db,sql,params=[]) {
  return (await db.query(sql,params)).rows[0] ?? fail(404,'Entry not found.');
}
export function uid(value) {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) fail(404,'Entry not found.');
  return value;
}
export async function transaction(pool, action) {
  if (pool.transaction) return pool.transaction(action);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally { client.release(); }
}

export async function throttle(pool,bucket,max) {
  await pool.query('DELETE FROM club.limits WHERE expires_at<=now()');
  const {hits}=await single(pool,
    "INSERT INTO club.limits AS t VALUES ($1,1,now()+interval '15 minutes') "+
    'ON CONFLICT (bucket) DO UPDATE SET hits=t.hits+1 RETURNING hits',[bucket]);
  if(hits>max) fail(429,'Too many attempts. Try again in 15 minutes.');
}

export async function log(db,actor,action,subject) {
  await db.query('INSERT INTO club.activity(actor,action,subject) VALUES ($1,$2,$3)',[actor.username,action,subject]);
}

export const isMaster=actor=>actor?.role==='master';
export function masterOnly(actor){
  if(!isMaster(actor))fail(403,'Master access required.');
}

export function editable(actor,wing){
  return isMaster(actor)||actor.grants[wing]==='edit';
}

export function scope(actor){
  if(!actor)return {sql:'AND p.published AND NOT p.hidden',args:[]};
  if(isMaster(actor))return {sql:'',args:[]};
  return {sql:'AND p.wing=ANY($1::text[])',args:[Object.keys(actor.grants)]};
}

// Recheck the session in the transaction, including after a slow file upload.
export async function requireEdit(db,actor,wing) {
  if(!editable(actor,wing))fail(403,'Editing is not allowed for this wing.');
  const {rows}=await db.query('SELECT fingerprint FROM club.sessions WHERE fingerprint=$1 AND expires_at>now() FOR SHARE',[actor.fingerprint]);
  if(!rows.length)fail(401,'Access changed. Sign in again.');
}

export const fields = 'p.id,p.type,p.title,p.summary,p.body,p.author,p.link,p.published,p.hidden,p.wing,p.settings,'+
  'p.starts_at AS "startsAt",p.venue,p.capacity,p.registration_open AS "registrationOpen",'+
  'p.created_at AS "createdAt",p.updated_at AS "updatedAt",'+
  '(SELECT count(*)::int FROM club.registrations WHERE post_id=p.id) AS "registrationCount",'+
  "(SELECT json_object_agg(slot,filename) FROM club.attachments WHERE post_id=p.id) AS files";
export const selection='SELECT '+fields+' FROM club.posts p ';

// Keep the same policy for individual reads, mutations, rosters and uploads.
// Mutations hold a lock until the complete operation commits.
export async function postFor(db,id,actor,lock=false) {
  const {sql,args}=scope(actor);
  const post=await single(db,selection+'WHERE p.removed_at IS NULL '+sql+' AND p.id=$'+(args.length+1)+
    (lock?' FOR UPDATE OF p':''),[...args,uid(id)]);
  if(lock) {
    if(actor)await requireEdit(db,actor,post.wing);
    // A previous registration may have committed while we waited for the lock.
    post.registrationCount=(await single(db,'SELECT count(*)::int AS n FROM club.registrations WHERE post_id=$1',[id])).n;
  }
  return post;
}
