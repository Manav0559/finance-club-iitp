import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {hashPassword} from '../backend/auth.mjs';

// Run the actual Render entry point against the disposable Docker database.
// Keep the frontend origin distinct to simulate the Vercel rewrite.
export async function exerciseRender({connectionString,username,password}){
  const origin='https://review.example.org';
  const server=spawn(process.execPath,['backend/render.mjs'],{
    windowsHide:true,stdio:['ignore','pipe','inherit'],env:{...process.env,PORT:'0',RENDER:'',
      ALLOWED_ORIGIN:origin,MASTER_KEY_HASH:await hashPassword(password),
      DATABASE_URL:connectionString,NODE_ENV:'production'}
  });
  try {
    const [msg]=await Promise.race([
      once(server.stdout,'data'),
      once(server,'exit').then(()=>{throw Error('Render stopped before listening')}),
      delay(12000,null,{ref:false}).then(()=>{throw Error('Render startup timeout')})
    ]);
    const port=String(msg).match(/listening (\d+)/)?.[1];
    assert.ok(port);
    const base='http://127.0.0.1:'+port;
    const req=async(path,method='GET',body,headers={},status=200)=>{
      const bytes=Buffer.isBuffer(body);
      const r=await fetch(base+path,{method,headers:{origin,...(body?{'Content-Type':bytes?'application/octet-stream':'application/json'}:{}),...headers},
        body:bytes?body:JSON.stringify(body)});
      assert.equal(r.status,status,method+' '+path);
      return r;
    };
    await req('/healthz');
    await req('/api/studio/desk.js','GET',undefined,{},401);
    const session=await req('/api/studio/login','POST',{username,password});
    const setCookie=session.headers.get('set-cookie');
    for(const flag of ['HttpOnly','Secure','SameSite=Strict','Path=/api'])assert.ok(setCookie.includes(flag));
    const auth={cookie:setCookie.split(';')[0]};
    await req('/api/studio/desk.js','GET',undefined,auth);
    const {post}=await (await req('/api/admin/posts','POST',{
      type:'event',title:'Render test',summary:'Private work',author:'Club',body:'Submit slides.',
      published:true,registrationOpen:true,startsAt:new Date(Date.now()+86400000).toISOString(),capacity:10,
      venue:'Hall',settings:{submit:true,deadline:new Date(Date.now()+172800000).toISOString(),formats:['pdf']}
    },auth)).json();
    const path='/api/posts/'+post.id, admin='/api/admin/posts/'+post.id;
    const {receipt}=await (await req(path+'/register','POST',{name:'Example',email:'review@example.org'})).json();
    const pdf=Buffer.concat([Buffer.from('%PDF-1.4\n'),Buffer.from([0,11,130,200,254,255]),Buffer.from('\n%%EOF')]);
    await req(path+'/submit','POST',pdf,{'X-File-Name':'case.pdf','X-Receipt':receipt});
    const {registrations}=await (await req(admin+'/registrations','GET',undefined,auth)).json();
    const file=await req(admin+'/registrations/'+registrations[0].id+'/file','GET',undefined,auth);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()),pdf);
    await req(admin,'DELETE',undefined,auth);
    await req(path,'GET',undefined,{},404);
    const bin='/api/admin/trash/entries/'+post.id;
    assert.equal((await (await req(bin,'GET',undefined,auth)).json()).post.registrationCount,1);
    await req(bin+'/restore','POST',undefined,auth);
    await req(path,'GET',undefined,{},404);
    const role=await (await req('/api/admin/roles','POST',{name:'Coordinator',grants:{product:'edit',consulting:'view'}},auth)).json();
    const user=await (await req('/api/admin/editors','POST',{username:'lead',enabled:true,roleId:role.id},auth)).json();
    const {token}=await (await req('/api/login','POST',{username:'lead',password:user.key})).json();
    const member={authorization:'Bearer '+token};
    await req('/api/admin/password','POST',{password},member);
    await req(admin+'/permanent','DELETE',undefined,member,403);
    await req('/api/admin/trash','GET',undefined,member,403);
    await req('/api/admin/posts','GET',undefined,member);
    await req('/api/admin/roles/'+role.id,'PUT',{name:'Paused',grants:{}},auth);
    await req('/api/admin/posts','GET',undefined,member,401);
    await req(admin+'/permanent','DELETE',undefined,auth);
    await req('/api/logout','POST',undefined,auth);
    await req('/api/studio/desk.js','GET',undefined,auth,401);
    console.log('✓ Render startup, HTTPS session, participant upload, identical download, restore, permissions and logout');
  }finally{
    if(server.exitCode===null)server.kill();
  }
}
