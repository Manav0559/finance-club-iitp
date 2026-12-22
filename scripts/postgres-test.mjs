import {randomBytes} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {readFile,readdir} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {createServer} from 'node:net';
import assert from 'node:assert/strict';
import pg from 'pg';
import {hashPassword} from '../backend/auth.mjs';
import {exerciseRender} from './render-flow.mjs';
import {exercise} from './browser-flow.mjs';

const username='master', password=randomBytes(26).toString('hex');
const dbPass=randomBytes(22).toString('hex');
const docker=(...args)=>execFileSync('docker',args,{
  encoding:'utf8',windowsHide:true,env:{...process.env,POSTGRES_PASSWORD:dbPass}
}).trim();
const id=docker('run','-d','--rm','--tmpfs','/var/lib/postgresql/data','-p','127.0.0.1::5432',
  '-e','POSTGRES_PASSWORD','postgres:17-alpine');
assert.match(id,/^[a-f0-9]{64}$/);
let server, db;
try {
  const dbPort=docker('port',id,'5432/tcp').split(':').pop();
  const connectionString='postgres://postgres:'+dbPass+'@127.0.0.1:'+dbPort+'/postgres';
  db=new pg.Pool({connectionString});
  for(let i=0;i<50;i++) {
    try { await db.query('SELECT 1');break; }
    catch(err){if(i===49)throw err;await delay(300);}
  }
  let previous;
  for(const sql of (await readdir('migrations')).filter(s=>s.endsWith('.sql')).sort()) {
    await db.query(await readFile('migrations/'+sql,'utf8'));
    console.log('✓ Applied '+sql+' on PostgreSQL 17');
    if(sql==='20261219150000_wings.sql'){
      const oldUser=await db.query("INSERT INTO club.editors(email,password_hash,wing) VALUES('old@example.org',$1,'marketing') RETURNING id",
        [await hashPassword(randomBytes(21).toString('hex'))]);
      await db.query("INSERT INTO club.sessions(fingerprint,expires_at,editor_id) VALUES('oldSession',now()+interval '1 hour',$1)",[oldUser.rows[0].id]);
    }
    if(sql==='20261219093000_club.sql'){
      previous=(await db.query("INSERT INTO club.posts(type,title,summary,body,author,starts_at,venue,capacity) "+
        "VALUES ('event','Existing','Text','Text','Club',now(),'Hall',2) RETURNING id")).rows[0].id;
      await db.query("INSERT INTO club.registrations(post_id,name,email) VALUES ($1,'Test','legacy@example.org')",[previous]);
    }
  }
  const migrated=(await db.query('SELECT e.username,e.must_change,r.grants FROM club.editors e JOIN club.roles r ON e.role_id=r.id')).rows[0];
  assert.match(migrated.username,/^member_/);
  assert.equal(migrated.must_change,true);
  assert.deepEqual(migrated.grants,{marketing:'edit'});
  assert.equal((await db.query("SELECT 1 FROM club.sessions WHERE fingerprint='oldSession'")).rows.length,0);
  console.log('✓ Legacy editor kept wing access under a new username, prior session revoked');
  const retained=await db.query('SELECT wing,settings,email FROM club.posts p JOIN club.registrations r ON p.id=r.post_id WHERE p.id=$1',[previous]);
  assert.deepEqual(retained.rows,[{wing:'club',settings:{},email:'legacy@example.org'}]);
  await db.query('DELETE FROM club.posts WHERE id=$1',[previous]);
  console.log('✓ Legacy event and attendee retained under master control');
  await exerciseRender({connectionString,username,password});
  const socket=createServer().listen(0,'127.0.0.1');
  await once(socket,'listening');
  const port=String(socket.address().port);
  const origin='http://127.0.0.1:'+port;
  await new Promise(resolve=>socket.close(resolve));
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','-p',port],{
    windowsHide:true,stdio:'inherit',env:{...process.env,NODE_ENV:'production',DATABASE_URL:connectionString,
      MASTER_KEY_HASH:await hashPassword(password),ALLOWED_ORIGIN:origin,
      AMPLIFY_BACKEND_BRANCH_ARN:'',NEXT_TELEMETRY_DISABLED:'1'}
  });
  for(let i=0;i<60;i++){
    if(server.exitCode!==null) throw Error('Next server stopped');
    try {
      const http=await fetch(origin);
      if(!http.ok)throw Error('Home page HTTP '+http.status);
      assert.match(http.headers.get('content-security-policy')??'',/frame-ancestors 'none'/);
      break;
    } catch(err){if(i===59)throw err;await delay(250);}
  }
  await exercise({origin,username,password});
  const send=async(path,data,token)=>fetch(origin+'/api/'+path,{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify(data)
  });
  const {token}=await (await send('login',{username,password})).json();
  const created=await send('admin/posts',{
    type:'event',title:'Capacity test',summary:'One seat available',author:'Club admin',body:'Local test data.',
    published:true,registrationOpen:true,startsAt:'2035-03-10T13:00:00Z',capacity:1,venue:'Auditorium'
  },token);
  const {post}=await created.json();
  assert.ok(post);
  const responses=await Promise.all([1,2,3].map(n=>send('posts/'+post.id+'/register',{email:'user'+n+'@example.org',name:'Test User '+n})));
  assert.equal(responses.filter(r=>r.ok).length,1);
  assert.equal(responses.filter(r=>r.status===409).length,2);
  console.log('✓ Three concurrent registrations, exactly one seat allocated');
} finally {
  if(server && server.exitCode===null) server.kill();
  try {await db?.end();} finally { docker('stop','--time','2',id); }
}
