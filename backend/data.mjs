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

export const fields = 'p.id,p.type,p.title,p.summary,p.body,p.author,p.link,p.published,p.wing,p.settings,'+
  'p.starts_at AS "startsAt",p.venue,p.capacity,p.registration_open AS "registrationOpen",'+
  'p.created_at AS "createdAt",p.updated_at AS "updatedAt",'+
  '(SELECT count(*)::int FROM club.registrations WHERE post_id=p.id) AS "registrationCount",'+
  "(SELECT json_object_agg(slot,filename) FROM club.attachments WHERE post_id=p.id) AS files";
export const selection='SELECT '+fields+' FROM club.posts p ';

// Keep the same policy for individual reads, mutations, rosters and uploads.
// Mutations hold a lock until the complete operation commits.
export async function postFor(db,id,actor,lock=false) {
  const access = actor ? 'AND ($2::text IS NULL OR p.wing=$2)' : 'AND p.published';
  const post=await single(db,selection+'WHERE p.id=$1 '+access+(lock?' FOR UPDATE OF p':''),
    actor?[uid(id),actor.wing]:[uid(id)]);
  if(lock) {
    // A previous registration may have committed while we waited for the lock.
    post.registrationCount=(await single(db,'SELECT count(*)::int AS n FROM club.registrations WHERE post_id=$1',[id])).n;
  }
  return post;
}
