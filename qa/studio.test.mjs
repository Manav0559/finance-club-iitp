import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createTestApp} from '../backend/test-helper.mjs';
import {enforceBudget} from '../backend/files.mjs';
import {expire} from '../backend/recovery.mjs';
import {migrate} from '../backend/migrate.mjs';

let app,master,wing,other;
const origin='http://localhost:8787';
const password=randomBytes(20).toString('hex');
const future=offset=>new Date(Date.now()+offset*3600000).toISOString();
const event={type:'event',wing:'investing',published:true,title:'Portfolio challenge',author:'Finance Club',
  summary:'Submit your fund proposal',body:'Pitch to the panel.',startsAt:future(2),capacity:4,
  venue:'Main hall',registrationOpen:true,settings:{kind:'Competition',endsAt:future(4),
    submit:true,formats:['pdf','pptx','link'],limit:1,deadline:future(3),replace:true,
    announcement:'Private before release'}};
const pdf=Buffer.from('%PDF-1.4\nTest upload\n%%EOF');
async function call(method,path,token,data,status=200,extra={}){
  const binary=Buffer.isBuffer(data);
  const headers={Origin:origin,...(token?{Authorization:'Bearer '+token}:{}),
    'Content-Type':binary?'application/octet-stream':'application/json',...extra};
  const res=await app.fetch(new Request(origin+'/api/'+path,{method,headers,body:binary?data:JSON.stringify(data)}),'test');
  assert.equal(res.status,status,method+' '+path+' '+(res.status!==status?await res.text():''));
  if(res.headers.get('content-type')?.includes('application/json'))return res.json();
  return res;
}
async function addWing(id) {
  const role=await call('POST','admin/roles',master,{name:id,grants:{[id]:'edit'}});
  const {key}=await call('POST','admin/editors',master,{username:id,roleId:role.id,enabled:true});
  const {token}=await call('POST','login',null,{username:id,password:key});
  await call('GET','admin/posts',token,undefined,403);
  await call('POST','admin/password',token,{password});
  return token;
}
before(async()=>{
  app=await createTestApp();
  master=(await call('POST','login',null,{username:app.username,password:app.password})).token;
  wing=await addWing('investing');
  other=await addWing('consulting');
});
after(async()=>await app.close());

test('private review invitations, master-only reports, screenshots and link revocation',async()=>{
  const root='admin/feedback';
  await call('GET',root,null,undefined,401);
  await call('GET',root,wing,undefined,403);
  const {url}=await call('GET',root,master);
  const headers={'X-Receipt':url.split('#')[1]};
  const open={action:'open'};
  await call('POST','review',null,open,404);
  const shell=await call('GET','review');
  assert.match(shell.headers.get('x-robots-tag'),/noindex/);
  assert.ok(!(await shell.text()).includes(headers['X-Receipt']));
  assert.ok((await call('POST','review',null,open,200,headers)).form);
  const data={action:'submit',page:'Events',rating:4,experience:2,device:'Phone',theme:'Light',kind:'Bug',
    impact:'Minor',steps:'Open event',expected:'Title',message:'=example'};
  const send=(status,change={})=>call('POST','review',null,{...data,...change},status,headers);
  await send(400,{rating:0});
  await send(415,{screenshot:'not a jpeg'});
  await send(200);
  const [r]=(await call('GET',root,master)).rows;
  assert.equal(r.details.message,data.message);
  await call('GET',root+'/'+r.number+'/image',wing,undefined,403);
  await call('PATCH',root+'/'+r.number,wing,{status:'Resolved'},403);
  await call('PATCH',root+'/'+r.number,master,{status:'Resolved'});
  await call('POST',root+'/export',wing,{ids:[r.number]},403);
  const file=await call('POST',root+'/export',master,{ids:[r.number]});
  assert.match(file.headers.get('content-disposition'),/xlsx/);
  await call('POST',root+'/link',master,{action:'pause'});
  await send(404);
  await call('POST',root+'/link',master,{action:'resume'});
  await call('POST',root+'/link',master,{action:'replace'});
  await send(404);
  await migrate(app.db);
  const latest=await call('GET',root,master);
  assert.notEqual(latest.url,url);
  assert.equal(latest.rows[0].status,'Resolved');
});

test('staff cookies require the configured origin for changes and expire on sign-out',async()=>{
  const res=await app.fetch(new Request(origin+'/api/studio/login',{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username:app.username,password:app.password})}));
  assert.equal(res.status,200);
  const cookie=res.headers.get('set-cookie').split(';')[0];
  assert.ok(!('token' in await res.json()));
  const logout=headers=>app.fetch(new Request(origin+'/api/logout',{method:'POST',headers:{cookie,...headers}}));
  assert.equal((await logout({})).status,403);
  assert.equal((await logout({origin:'https://other.example.org'})).status,403);
  assert.equal((await logout({origin})).status,200);
  assert.equal((await logout({origin})).status,401);
});

test('studio requires a session and wing roles are enforced on every post action',async()=>{
  const gate=await call('GET','studio');
  assert.doesNotMatch(await gate.text(),/id="edit"/);
  await call('GET','studio/editor.js',null,undefined,401);
  assert.match(await (await call('GET','studio',wing)).text(),/id="edit"/);
  await call('GET','admin/editors',other,undefined,403);
  await call('POST','admin/editors',other,{},403);
  await call('POST','admin/posts',other,event,403);
  const {post}=await call('POST','admin/posts',wing,{...event,published:false});
  const url='admin/posts/'+post.id;
  assert.equal((await call('GET','admin/posts',other)).posts.length,0);
  assert.equal((await call('GET',url,master)).post.wing,'investing');
  for(const path of ['', '/registrations','/files/resource'])await call('GET',url+path,other,undefined,404);
  await call('PUT',url,other,{...event,wing:'consulting'},404);
  await call('PUT',url,wing,{...event,wing:'club'},403);
  await call('DELETE',url,other,undefined,404);
  await call('PUT',url,master,{...event,wing:'consulting'});
  await call('GET',url,wing,undefined,404);
  await call('DELETE',url,other);
});

test('files and results stay private until release, with a separate personal result',async()=>{
  const {post}=await call('POST','admin/posts',wing,event);
  const path='posts/'+post.id,admin='admin/'+path;
  const {receipt}=await call('POST',path+'/register',null,{name:'Student',email:'participant@example.org'});
  const code={'X-Receipt':receipt};
  const file={...code,'X-File-Name':'proposal.pdf'};
  await call('POST',path+'/submit',null,pdf,403,{'X-File-Name':'proposal.pdf'});
  await call('POST',path+'/submit',null,Buffer.from('text'),415,file);
  await call('POST',path+'/submit',null,Buffer.alloc(1048577),413,file);
  await call('POST',path+'/submit',null,pdf,415,{...file,'X-File-Name':'proposal.jpg'});
  await call('POST',path+'/submit',null,pdf,200,file);
  const [row]=(await call('GET',admin+'/registrations',master)).registrations;
  const r=admin+'/registrations/'+row.id;
  await call('GET',r+'/file',other,undefined,404);
  const download=await call('GET',r+'/file',wing);
  assert.match(download.headers.get('content-disposition'),/^attachment;/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),pdf);
  const verdict={status:'Selected',score:91.5,feedback:'Private feedback',place:1,publicLabel:'Team A'};
  await call('PUT',r+'/review',other,verdict,404);
  await call('PUT',r+'/review',wing,verdict);
  await call('POST',path+'/submit',null,pdf,409,file);
  await call('PUT',admin+'/files/results',wing,pdf,200,file);
  await call('GET',path+'/files/results',null,undefined,404);
  assert.doesNotMatch(JSON.stringify(await call('GET',path)),/Team A|Private|proposal\.pdf|participant@/);
  assert.equal((await call('POST',path+'/check',null,undefined,200,code)).review,undefined);
  await call('PUT',admin,master,{...event,settings:{...event.settings,resultsPublished:true}});
  const pub=await call('GET',path);
  assert.deepEqual(pub.post.winners,[{label:'Team A',place:1}]);
  assert.doesNotMatch(JSON.stringify(pub),/participant@|"score"|Private feedback/);
  await call('GET',path+'/files/results');
  const result=await call('POST',path+'/check',null,undefined,200,code);
  assert.equal(result.review.feedback,verdict.feedback);
  const rotated=await call('POST',r+'/receipt',wing);
  assert.notEqual(rotated.receipt,receipt);
  await call('POST',path+'/check',null,undefined,403,code);
  await call('DELETE',admin,master);
  assert.equal((await app.db.query('SELECT * FROM club.submissions')).rows.length,1);
  await call('DELETE','admin/trash/entries/'+post.id,master);
  assert.equal((await app.db.query('SELECT * FROM club.submissions')).rows.length,0);
});

test('registration windows, team bounds, cancellation and submission deadlines',async()=>{
  const sign={name:'Alice',email:'student@example.org',team:'Test',members:2};
  const settings={...event.settings,teamMin:2,teamMax:3,opens:future(1),mode:'Online',meeting:'https://example.org/meet'};
  const {post}=await call('POST','admin/posts',wing,{...event,settings});
  const path='posts/'+post.id;
  const update=opts=>call('PUT','admin/'+path,wing,{...event,settings:{...settings,opens:null,...opts}});
  await call('POST',path+'/register',null,sign,409);
  await update({cancelled:true});
  await call('POST',path+'/register',null,sign,409);
  await update({deadline:future(-1)});
  await call('POST',path+'/register',null,{...sign,members:5},400);
  const {receipt}=await call('POST',path+'/register',null,sign);
  const send=status=>call('POST',path+'/submit',null,{link:'https://example.org/pitch'},status,{'X-Receipt':receipt});
  await send(409);await update({from:future(1)});await send(409);
  await update({replace:false});await send(200);await send(409);
  await update({replace:true});await send(200);
  await call('DELETE','admin/'+path,wing);
});

test('course modules, private draft attachments and migration on existing data',async()=>{
  const course={wing:'investing',type:'course',title:'Market basics',body:'Reading list',summary:'Course',author:'Club',
    published:false,settings:{steps:[{title:'Read',link:'https://example.org/lesson'}],level:'Beginner'}};
  const {post}=await call('POST','admin/posts',wing,course);
  assert.equal(post.wing,'investing');
  const url='posts/'+post.id;
  await call('PUT','admin/'+url+'/files/resource',wing,pdf,200,{'X-File-Name':'course.pdf'});
  await call('GET',url+'/files/resource',null,undefined,404);
  await app.db.transaction(tx=>enforceBudget(tx,pdf.length));
  await assert.rejects(app.db.transaction(tx=>enforceBudget(tx,pdf.length-1)),{status:507});
  await migrate(app.db);
  await call('PUT','admin/'+url,wing,{...course,published:true});
  await call('GET',url+'/files/resource');
  const {post:live}=await call('GET',url);
  assert.equal(live.settings.steps[0].title,'Read');
  await call('PUT','admin/'+url,wing,{...course,settings:{steps:[{title:'Invalid',link:'http://example.org'}]}},400);
  await call('DELETE','admin/'+url,master);
});

test('roles allow several wings, read-only, no access and revocation without a master grant',async()=>{
  const username='program_lead';
  const grants={investing:'edit',consulting:'view',product:'edit',marketing:'none'};
  await call('POST','admin/roles',master,{name:'anything',grants:{club:'edit'}},400);
  await call('POST','admin/roles',master,{name:'master',grants},400);
  await call('POST','admin/editors',master,{username:'master',enabled:true},400);
  const role=await call('POST','admin/roles',master,{name:'Programme manager',grants});
  const user=await call('POST','admin/editors',master,{username,roleId:role.id,enabled:true});
  const login=async(pass=password)=>(await call('POST','login',null,{username,password:pass})).token;
  const token=await login(user.key);
  await call('GET','admin/posts',token,undefined,403);
  await call('GET','studio/desk.js',token,undefined,401);
  await call('POST','admin/password',token,{password:user.key},400);
  await call('POST','admin/password',token,{password});
  await call('POST','login',null,{username,password:user.key},401);
  const urls={};
  for(const w of ['investing','product','consulting','marketing','club']){
    const data={...event,published:false,wing:w};
    const saved=await call('POST','admin/posts',grants[w]==='edit'?token:master,data);
    urls[w]='admin/posts/'+saved.post.id;
  }
  const visible=(await call('GET','admin/posts',token)).posts.map(p=>p.wing);
  assert.deepEqual([...new Set(visible)].sort(),['consulting','investing','product']);
  const read=urls.consulting;
  await call('GET',read,token);
  await call('GET',read+'/registrations',token,undefined,403);
  await call('PUT',read,token,event,403);
  await call('PATCH',read,token,{hidden:true},403);
  await call('DELETE',read,token,undefined,403);
  await call('PUT',read+'/files/resource',token,pdf,403,{'X-File-Name':'x.pdf'});
  await call('GET',urls.marketing,token,undefined,404);
  await call('GET',urls.club,token,undefined,404);
  await call('PUT',urls.investing,token,{...event,wing:'product'},403);
  for(const path of ['roles','activity','trash','editors'])await call('GET','admin/'+path,token,undefined,403);
  await call('DELETE',urls.product+'/permanent',token,undefined,403);
  const updated={name:'Limited',grants:{}};
  await call('PUT','admin/roles/'+role.id,master,updated);
  await call('GET','admin/posts',token,undefined,401);
  const empty=await login();
  assert.deepEqual((await call('GET','admin/posts',empty)).posts,[]);
  await call('POST','admin/posts',empty,event,403);
  await call('GET',urls.investing,empty,undefined,404);
  await call('DELETE','admin/roles/'+role.id,master);
  await call('GET','admin/posts',empty,undefined,401);
  const none=await login();
  assert.deepEqual((await call('GET','admin/posts',none)).posts,[]);
  await call('POST','admin/editors/'+user.id+'/revoke',master);
  await call('GET','admin/me',none,undefined,401);
  const reset=await call('PUT','admin/editors/'+user.id,master,{username,enabled:true,reset:true});
  await call('POST','login',null,{username,password},401);
  await app.db.query("UPDATE club.editors SET key_expires=now()-interval '1 hour' WHERE id=$1",[user.id]);
  await call('POST','login',null,{username,password:reset.key},401);
  const log=JSON.stringify(await call('GET','admin/activity',master));
  assert.ok(log.includes('Programme manager')&&!log.includes(password)&&!log.includes(user.key));
  for(const path of Object.values(urls))await call('DELETE',path+'/permanent',master);
});

test('hiding, trash and master restoration retain all event data until expiry',async()=>{
  const {post}=await call('POST','admin/posts',wing,event);
  const pub='posts/'+post.id,path='admin/'+pub,bin='admin/trash/entries/'+post.id;
  const {receipt}=await call('POST',pub+'/register',null,{name:'Participant',email:'p@example.org'});
  const file={'X-Receipt':receipt,'X-File-Name':'case.pdf'};
  await call('POST',pub+'/submit',null,pdf,200,file);
  await call('PUT',path+'/files/resource',wing,pdf,200,file);
  await call('PATCH',path,wing,{hidden:true});
  await call('GET',pub,null,undefined,404);
  await call('GET',pub+'/files/resource',null,undefined,404);
  await call('POST',pub+'/check',null,undefined,404,file);
  await call('POST',pub+'/register',null,{name:'X',email:'x@example.org'},404);
  await call('PUT',path,wing,{...event,hidden:false});
  assert.equal((await call('GET',path,wing)).post.hidden,true);
  await call('PATCH',path,wing,{hidden:false});
  await call('GET',pub);
  await call('DELETE',path,wing);
  for(const suffix of ['','/files/resource','/registrations'])await call('GET',path+suffix,wing,undefined,404);
  await call('GET',pub,null,undefined,404);
  await call('PUT',path,wing,event,404);
  await call('GET',bin,wing,undefined,403);
  await call('DELETE',bin,wing,undefined,403);
  await call('POST',bin+'/restore',wing,undefined,403);
  await call('GET',bin+'/resource',master);
  assert.equal((await call('GET',bin,master)).post.registrationCount,1);
  const {entries}=await call('GET','admin/trash',master);
  const item=entries.find(r=>r.id===post.id);
  assert.equal(Date.parse(item.expires)-Date.parse(item.removedAt),14*86400000);
  await call('POST',bin+'/restore',master);
  await call('GET',pub,null,undefined,404);
  await call('PATCH',path,master,{hidden:false});
  assert.equal((await call('POST',pub+'/check',null,undefined,200,file)).submitted,true);
  await call('DELETE',path,wing);
  await app.db.query("UPDATE club.posts SET removed_at=now()-interval '335 hours' WHERE id=$1",[post.id]);
  await expire(app.db);
  await call('GET',bin,master);
  await app.db.query("UPDATE club.posts SET removed_at=now()-interval '337 hours' WHERE id=$1",[post.id]);
  await call('POST',bin+'/restore',master,undefined,404);
  await expire(app.db);
  assert.equal((await app.db.query('SELECT id FROM club.registrations WHERE post_id=$1',[post.id])).rows.length,0);
  assert.equal((await app.db.query('SELECT * FROM club.attachments WHERE post_id=$1',[post.id])).rows.length,0);
});

test('removed and replaced files, post edits and submission replacements remain recoverable',async()=>{
  const {post}=await call('POST','admin/posts',wing,{...event,title:'Original text'});
  const pub='posts/'+post.id,path='admin/'+pub,uploads=path+'/files/resource';
  const versions=async()=> (await call('GET','admin/trash',master)).versions;
  const version=async kind=>'admin/trash/versions/'+(await versions()).find(v=>v.kind===kind&&v.title===event.title).id;
  const a={'X-File-Name':'first.pdf'},b={'X-File-Name':'second.pdf'};
  await call('PUT',uploads,wing,pdf,200,a);
  await call('PUT',uploads,wing,pdf,200,b);
  await call('DELETE',uploads,wing);
  await call('PUT',path,wing,event);
  const text=await version('entry');
  assert.equal((await call('GET',text,master)).post.title,'Original text');
  const prior=await version('resource');
  await call('GET',prior,wing,undefined,403);
  await call('DELETE',prior,wing,undefined,403);
  assert.deepEqual(Buffer.from(await (await call('GET',prior,master)).arrayBuffer()),pdf);
  await call('POST',prior+'/restore',master);
  assert.equal((await call('GET',path,master)).post.files.resource,'second.pdf');
  await call('PATCH',path,master,{hidden:false});
  const {receipt}=await call('POST',pub+'/register',null,{name:'Participant',email:'s@example.org'});
  const code={'X-Receipt':receipt};
  await call('POST',pub+'/submit',null,pdf,200,{...code,...a});
  await call('POST',pub+'/submit',null,{link:'https://example.org/slides'},200,code);
  const sub=await version('submission');
  await call('POST',sub+'/restore',master);
  assert.equal((await call('POST',pub+'/check',null,undefined,200,code)).filename,'first.pdf');
  await call('POST',text+'/restore',master);
  assert.equal((await call('GET',path,master)).post.title,'Original text');
  const pending=(await versions()).find(v=>v.title==='Original text'&&v.kind==='resource');
  await call('DELETE','admin/trash/versions/'+pending.id,master);
  await app.db.query("UPDATE club.history SET removed_at=now()-interval '15 days' WHERE post_id=$1",[post.id]);
  await expire(app.db);
  assert.equal((await app.db.query('SELECT id FROM club.history WHERE post_id=$1',[post.id])).rows.length,0);
  await call('DELETE',path+'/permanent',master);
  await call('GET','admin/trash/entries/'+post.id,master,undefined,404);
});

test('account changes invalidate existing sessions and disabled editors cannot sign in',async()=>{
  const {editors}=await call('GET','admin/editors',master);
  const user=editors.find(x=>x.username==='investing');
  assert.ok(!JSON.stringify(editors).includes('password'));
  await call('PUT','admin/editors/'+user.id,master,{...user,enabled:false});
  await call('GET','admin/posts',wing,undefined,401);
  await call('POST','login',null,{username:user.username,password},401);
  await call('DELETE','admin/editors/'+user.id,master);
});
