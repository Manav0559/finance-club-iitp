import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from './test-helper.mjs';
import { createApp } from './api.mjs';
import { hashPassword } from './auth.mjs';

const origin = 'http://localhost:8787';
let app;
before(async () => { app = await createTestApp(); });
after(async () => { await app?.close(); });

async function send(path, status, {token, data, method = data ? 'POST' : 'GET',
    headers = {}, raw, ip = 'local', handle = app.fetch} = {}) {
  const req = new Request(origin + '/api/' + path, {
    method,
    headers:{ Origin:origin, 'Content-Type':'application/json',
      ...(token ? { Authorization:'Bearer ' + token } : {}), ...headers },
    body:raw ?? JSON.stringify(data)
  });
  const res = await handle(req,ip);
  const json = await res.json();
  assert.equal(res.status,status,method + ' ' + path + ': ' + (json.error ?? res.status));
  assert.equal(res.headers.get('cache-control'),'no-store');
  if (status >= 400) assert.deepEqual(Object.keys(json),['error']);
  return json;
}
async function login(ip) {
  return send('login',200,{data:{username:app.username,password:app.password},ip});
}

test('admin configuration, expiry and rotation invalidate access', async () => {
  assert.throws(()=>createApp(app.db, {}));
  await assert.rejects(hashPassword('short'));
  const {token,expiresAt} = await login('session-test');
  assert.ok(Date.parse(expiresAt) > Date.now());
  const {rows} = await app.db.query('SELECT * FROM club.sessions');
  assert.ok(rows.length && !JSON.stringify(rows).includes(token));
  const handle = createApp(app.db, {ALLOWED_ORIGIN:origin,
    ADMIN_PASSWORD_HASH:await hashPassword(app.password)});
  await send('admin/posts',401,{token,handle});
  await send('admin/posts',200,{token});
  await app.db.query("UPDATE club.sessions SET expires_at=now()-interval '1 hour'");
  await send('admin/posts',401,{token});
});

test('limits persist across handler instances, expire, and are scoped to an address', async () => {
  const ip = 'limit-test';
  const data = {username:'someone',password:'wrong'};
  for (let i=0; i<6; i++) await send('login',401,{data,ip});
  const handle = createApp(app.db, {ALLOWED_ORIGIN:origin,
    ADMIN_PASSWORD_HASH:await hashPassword(app.password)});
  await send('login',429,{data,ip,handle});
  await send('login',401,{data,ip:'another'});
  await app.db.query("UPDATE club.limits SET expires_at=now()-interval '1 second'");
  await send('login',401,{data,ip});
});

test('rejects foreign browser origins, oversized payloads and invalid JSON', async () => {
  await send('posts',403,{headers:{Origin:'http://localhost:8788'}});
  await send('login',415,{method:'POST',headers:{'Content-Type':'text/plain'}});
  await send('login',400,{method:'POST',raw:'{'});
  await send('login',413,{method:'POST',raw:' '.repeat(4097)});
  await send('login',400,{data:[]});
});

test('registration allowance can be adjusted independently of login attempts', async () => {
  const ip = 'shared-campus';
  const env = {ALLOWED_ORIGIN:origin, ADMIN_PASSWORD_HASH:await hashPassword(app.password)};
  assert.throws(()=>createApp(app.db,{...env,REGISTER_LIMIT:'0'}));
  const handle = createApp(app.db,{...env,REGISTER_LIMIT:'2'});
  const path = 'posts/01234567-89ab-cdef-0123-456789abcdef/register';
  const data = {name:'Student',email:'person@example.org'};
  for (let i=0; i<2; i++) await send(path,404,{ip,handle,data});
  await send(path,429,{ip,handle,data});
  await login(ip);
  for (let i=0; i<120; i++) await send(path,400,{ip:'campus-default',data:{}});
  await send(path,429,{ip:'campus-default',data:{}});
});

const event = {
  title:'Planning a portfolio', summary:'Workshop', author:'Finance Club', body:'Session notes',
  type:'event', published:true, registrationOpen:true, venue:'Hall B', capacity:1,
  startsAt:new Date(Date.now()+86400000).toISOString().slice(0,19)+'Z'
};
test('only complete posts and valid event settings persist', async () => {
  const {token} = await login('post-validation');
  for (const change of [
    {title:' '}, {body:'x'.repeat(30001)}, {link:'http://example.org'},
    {published:'true'}, {venue:''}, {registrationOpen:1}, {capacity:0},
    {capacity:3.5}, {startsAt:'2031-02-30T12:00:00Z'}, {type:'unknown'}
  ]) await send('admin/posts',400,{token,data:{...event,...change}});
  assert.deepEqual((await send('admin/posts',200,{token})).posts,[]);
});

test('no late registration, cross-event check-ins, or orphaned registrations', async () => {
  const {token} = await login('seat-validation');
  const create = async data => (await send('admin/posts',200,{token,data})).post.id;
  const past = await create({...event,startsAt:'2020-02-01T12:00:00Z'});
  const live = await create(event);
  const signup = {name:'A student',email:'person@example.org'};
  const register = id => 'posts/' + id + '/register';
  const roster = id => 'admin/posts/' + id + '/registrations';
  await send(register(past),409,{data:signup});
  await send(register(live),400,{data:{...signup,email:'invalid'}});
  await send(register(live),200,{data:signup});
  const [guest] = (await send(roster(live),200,{token})).registrations;
  await send(roster(past)+'/'+guest.id,404,{token,method:'PATCH',data:{checkedIn:true}});
  assert.equal((await send(roster(live),200,{token})).registrations[0].checkedIn,false);
  await send('admin/posts/'+live,200,{token,method:'DELETE'});
  assert.equal((await app.db.query('SELECT id FROM club.registrations')).rows.length,1);
  await send(roster(live),404,{token});
  await send('admin/trash/entries/'+live,200,{token,method:'DELETE'});
  assert.deepEqual((await app.db.query('SELECT id FROM club.registrations')).rows,[]);
});

test('Render preview permits public reads without editor credentials and refuses writes', async () => {
  const handle = createApp(app.db, {ALLOWED_ORIGIN:origin}, {readOnly:true});
  await send('posts',200,{handle});
  await send('login',503,{handle,data:{}});
  await send('admin/posts',503,{handle});
  await send('posts/00000000-0000-0000-0000-000000000000/register',503,{handle,data:{}});
});
