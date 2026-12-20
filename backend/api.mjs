import { randomBytes } from 'node:crypto';
import { authConfig, digest } from './auth.mjs';
import { ApiError, fail, json, attendee, postValues, bool } from './validation.mjs';

const fields = 'id,type,title,summary,body,author,link,published,starts_at AS "startsAt",venue,capacity,' +
  'registration_open AS "registrationOpen",created_at AS "createdAt",updated_at AS "updatedAt"';
const select = 'SELECT ' + fields + ',(SELECT count(*)::int FROM club.registrations WHERE post_id=p.id) ' +
  'AS "registrationCount" FROM club.posts p ';
const registration = 'id,name,email,checked_in AS "checkedIn",created_at AS "createdAt"';
const single = async (db, sql, params) => (await db.query(sql, params)).rows[0] ?? fail(404, 'Entry not found.');
const uid = value => {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) fail(404, 'Entry not found.');
  return value;
};

async function transaction(pool, action) {
  if (pool.transaction) return pool.transaction(action); // PGlite
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Both registration and edits first lock the event. Count seats in a separate
// statement, so a concurrent registration that just committed is visible.
async function lockedCount(tx, id, publicOnly = false) {
  const where = publicOnly ? " AND published AND type='event'" : '';
  const row = await single(tx, 'SELECT capacity,registration_open,starts_at > clock_timestamp() AS upcoming ' +
    'FROM club.posts WHERE id=$1' + where + ' FOR UPDATE', [id]);
  const {count} = await single(tx, 'SELECT count(*)::int AS count FROM club.registrations WHERE post_id=$1', [id]);
  return {...row, count};
}

async function save(pool, id, data) {
  const values = postValues(data);
  return transaction(pool, async tx => {
    if (id) {
      const {count} = await lockedCount(tx, id);
      if (count && (data.type !== 'event' || data.capacity < count))
        fail(409, 'Keep this event and all its registered seats.');
      await tx.query('UPDATE club.posts SET type=$1,title=$2,summary=$3,body=$4,author=$5,link=$6,published=$7,' +
        'starts_at=$8,venue=$9,capacity=$10,registration_open=$11,updated_at=now() WHERE id=$12', [...values,id]);
    } else {
      const row = await single(tx, 'INSERT INTO club.posts ' +
        '(type,title,summary,body,author,link,published,starts_at,venue,capacity,registration_open) ' +
        'VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id', values);
      id = row.id;
    }
    return {post: await single(tx, select + 'WHERE id=$1', [id])};
  });
}

async function throttle(pool, bucket, max) {
  await pool.query('DELETE FROM club.limits WHERE expires_at <= now()');
  const {hits} = await single(pool,
    "INSERT INTO club.limits AS t VALUES ($1, 1, now() + interval '15 minutes') " +
    'ON CONFLICT (bucket) DO UPDATE SET hits=t.hits+1 RETURNING hits', [digest(bucket)]);
  if (hits > max) fail(429, 'Too many attempts. Try again in 15 minutes.');
}

export function createApp(pool, env = process.env, {readOnly = false} = {}) {
  const auth = readOnly ? null : authConfig(env);
  const origin = env.ALLOWED_ORIGIN;
  const registrationLimit = Number(env.REGISTER_LIMIT ?? 120);
  if (!Number.isSafeInteger(registrationLimit) || registrationLimit < 1)
    throw Error('REGISTER_LIMIT must be a positive whole number.');
  if (!origin || new URL(origin).origin !== origin || origin === 'null')
    throw Error('ALLOWED_ORIGIN must be the exact site origin without a trailing slash.');

  async function route(req, ip) {
    const path = new URL(req.url).pathname;
    const method = req.method;
    if (readOnly && (method !== 'GET' || !/^\/api\/posts(?:\/|$)/.test(path)))
      fail(503, 'Publishing and registration are disabled for this preview.');
    if (method === 'POST' && path === '/api/login') {
      await throttle(pool, 'login:' + ip, 6);
      if (!await auth.verify(await json(req))) fail(401, 'Incorrect email or password.');
      const token = randomBytes(32).toString('hex');
      await pool.query('DELETE FROM club.sessions WHERE expires_at <= now()');
      const session = await single(pool, "INSERT INTO club.sessions VALUES ($1,now()+interval '4 hours')" +
        ' RETURNING expires_at AS "expiresAt"', [auth.fingerprint(token)]);
      return {token,...session};
    }
    const admin = path.startsWith('/api/admin/') || path === '/api/logout';
    if (admin) {
      const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('authorization'))?.[1];
      if (!token) fail(401, 'Sign in to continue.');
      const fingerprint = auth.fingerprint(token);
      const active = await pool.query('SELECT 1 FROM club.sessions WHERE fingerprint=$1 AND expires_at > now()', [fingerprint]);
      if (!active.rows.length) fail(401, 'Session expired. Sign in again.');
      if (method === 'POST' && path === '/api/logout') {
        await pool.query('DELETE FROM club.sessions WHERE fingerprint=$1', [fingerprint]);
        return {ok:true};
      }
    }
    const base = admin ? '/api/admin/posts' : '/api/posts';
    if (path === base) {
      if (method === 'GET') {
        const filter = admin ? '' : 'WHERE published ';
        return {posts:(await pool.query(select + filter + 'ORDER BY created_at DESC,id')).rows};
      }
      if (admin && method === 'POST') return save(pool, null, await json(req, 160000));
    }
    if (!path.startsWith(base + '/')) fail(404, 'Route not found.');
    const parts = path.slice(base.length + 1).split('/');
    const id = uid(parts[0]);
    if (parts.length === 1) {
      if (method === 'GET') return {post:await single(pool, select + 'WHERE id=$1' + (admin ? '' : ' AND published'), [id])};
      if (admin && method === 'PUT') return save(pool, id, await json(req, 160000));
      if (admin && method === 'DELETE') {
        await single(pool, 'DELETE FROM club.posts WHERE id=$1 RETURNING id', [id]);
        return {ok:true};
      }
    }
    if (!admin && parts.length === 2 && parts[1] === 'register' && method === 'POST') {
      await throttle(pool, 'register:' + ip, registrationLimit);
      const details = attendee(await json(req));
      return transaction(pool, async tx => {
        const event = await lockedCount(tx, id, true);
        if (!event.registration_open || !event.upcoming) fail(409, 'Registration is closed.');
        if (event.count >= event.capacity) fail(409, 'This event is full.');
        const result = await tx.query('INSERT INTO club.registrations (post_id,name,email) ' +
          'VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id', [id,...details]);
        if (!result.rows.length) fail(409, 'This email is already registered.');
        return {ok:true};
      });
    }
    if (admin && parts[1] === 'registrations') {
      if (parts.length === 2 && method === 'GET') {
        await single(pool, "SELECT 1 FROM club.posts WHERE id=$1 AND type='event'", [id]);
        const result = await pool.query('SELECT ' + registration + ' FROM club.registrations WHERE post_id=$1 ORDER BY created_at,id', [id]);
        return {registrations:result.rows};
      }
      if (parts.length === 3 && method === 'PATCH') {
        const checked = bool((await json(req)).checkedIn);
        return {registration:await single(pool, 'UPDATE club.registrations SET checked_in=$1 WHERE post_id=$2 AND id=$3 RETURNING ' +
          registration, [checked, id, uid(parts[2])])};
      }
    }
    fail(404, 'Route not found.');
  }

  return async (req, ip = 'shared') => {
    const headers = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'};
    try {
      if (req.headers.has('origin')) {
        if (req.headers.get('origin') !== origin) fail(403, 'Origin denied.');
        headers['Access-Control-Allow-Origin'] = origin;
      }
      if (req.method === 'OPTIONS') return new Response(null, {status:204, headers:{
        ...headers,'Access-Control-Allow-Headers':'Content-Type, Authorization',
        'Access-Control-Allow-Methods':'GET, POST, PUT, PATCH, DELETE'
      }});
      return Response.json(await route(req, ip), {headers});
    } catch (err) {
      if (err instanceof ApiError) return Response.json({error:err.message}, {status:err.status, headers});
      console.error('Club API database or request failure', err.code || err.name);
      return Response.json({error:'Could not complete your request. Please try again.'}, {status:500, headers});
    }
  };
}
