import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createTestApp} from '../backend/test-helper.mjs';
import {enforceBudget} from '../backend/files.mjs';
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
  const email=id+'@example.org';
  await call('POST','admin/editors',master,{email,password,wing:id,enabled:true});
  return (await call('POST','login',null,{email,password})).token;
}
before(async()=>{
  app=await createTestApp();
  master=(await call('POST','login',null,{email:app.email,password:app.password})).token;
  wing=await addWing('investing');
  other=await addWing('consulting');
});
after(async()=>await app.close());

test('staff cookies require the configured origin for changes and expire on sign-out',async()=>{
  const res=await app.fetch(new Request(origin+'/api/studio/login',{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email:app.email,password:app.password})}));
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
  const course={type:'course',title:'Market basics',body:'Reading list',summary:'Course',author:'Club',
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

test('account changes invalidate existing sessions and disabled editors cannot sign in',async()=>{
  const {editors}=await call('GET','admin/editors',master);
  const user=editors.find(x=>x.wing==='investing');
  assert.ok(!JSON.stringify(editors).includes('password'));
  await call('PUT','admin/editors/'+user.id,master,{...user,enabled:false});
  await call('GET','admin/posts',wing,undefined,401);
  await call('POST','login',null,{email:user.email,password},401);
  await call('DELETE','admin/editors/'+user.id,master);
});
