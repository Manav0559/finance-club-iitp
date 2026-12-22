import {access} from './roles.mjs';
import {expire,recovery,visibility,remove} from './recovery.mjs';
import {accounts} from './accounts.mjs';
import {digest} from './auth.mjs';
import {ApiError,fail,json} from './validation.mjs';
import {transaction,throttle,postFor,uid,log} from './data.mjs';
import {list,save,detail} from './posts.mjs';
import {register,submit,check,roster} from './events.mjs';
import {attachment} from './files.mjs';
import {studio} from './studio.mjs';
import {review,inbox} from './feedback.mjs';

export function createApp(pool,env=process.env,{readOnly=false}={}) {
  const auth=readOnly?null:accounts(pool,env);
  const origin=env.ALLOWED_ORIGIN;
  const fileBudget=Number(env.UPLOAD_BUDGET_MIB??256)*1024*1024;
  if(!Number.isSafeInteger(fileBudget)||fileBudget<=0)throw Error('Invalid upload budget.');
  const registrationLimit=Number(env.REGISTER_LIMIT??120);
  if(!Number.isSafeInteger(registrationLimit)||registrationLimit<1)throw Error('Invalid registration limit.');
  if(!origin||new URL(origin).origin!==origin||origin==='null')throw Error('Set the exact ALLOWED_ORIGIN.');

  let nextCleanup=0;
  async function route(req,ip){
    const path=new URL(req.url).pathname;
    const method=req.method;
    if(readOnly && (method!=='GET'||!/^\/api\/posts(?:\/|$)/.test(path)))
      fail(503,'Publishing and registration are disabled for this preview.');
    if(!readOnly&&Date.now()>=nextCleanup){
      nextCleanup=Date.now()+60000;
      await expire(pool);
    }
    if(method==='POST' && ['/api/login','/api/studio/login'].includes(path))
      return auth.login(req,ip,path==='/api/studio/login');
    if(method==='GET' && (path==='/api/studio'||path.startsWith('/api/studio/')))
      return studio(path,await auth.identity(req));
    if(path==='/api/review'||path==='/api/review.js')
      return review(pool,req,path,ip,fileBudget);

    const admin=path.startsWith('/api/admin/')||path==='/api/logout';
    const actor=admin?await auth.identity(req):null;
    if(admin&&!actor)fail(401,'Session expired. Sign in again.');
    if(admin){
      if(path==='/api/logout'&&method==='POST')return auth.logout(actor);
      if(path==='/api/admin/me'&&method==='GET')return auth.profile(actor);
      if(path==='/api/admin/password'&&method==='POST')return auth.password(req,actor);
      if(actor.mustChange)fail(403,'Set a personal password before continuing.');
      if(path==='/api/admin/feedback'||path.startsWith('/api/admin/feedback/'))
        return inbox(pool,req,path,actor,origin);
      const match=path.match(/^\/api\/admin\/(editors|roles|activity)(?:\/([^/]+)(?:\/([^/]+))?)?$/);
      if(match)return access(pool,req,actor,...match.slice(1));
      const trash=path.match(/^\/api\/admin\/trash(?:\/([^/]+)\/([^/]+)(?:\/([^/]+))?)?$/);
      if(trash)return recovery(pool,req,actor,...trash.slice(1));
    }
    const base=admin?'/api/admin/posts':'/api/posts';
    if(path===base){
      if(method==='GET')return list(pool,actor);
      if(admin&&method==='POST')return save(pool,null,await json(req,400000),actor);
    }
    if(!path.startsWith(base+'/'))fail(404,'Route not found.');
    const [raw,action,...rest]=path.slice(base.length+1).split('/');
    const id=uid(raw);
    if(action===undefined) {
      if(method==='GET'){
        const post=await postFor(pool,id,actor);
        return admin?{post}:detail(pool,post);
      }
      if(admin&&method==='PUT')return save(pool,id,await json(req,400000),actor);
      if(admin&&method==='DELETE')return remove(pool,id,actor,false);
      if(admin&&method==='PATCH')return visibility(pool,id,actor,await json(req));
    }
    if(admin&&action==='permanent'&&method==='DELETE'&&!rest.length)return remove(pool,id,actor,true);
    if(admin&&action==='registrations')return transaction(pool,async tx=>{
      const p=await postFor(tx,id,actor,true);
      const result=await roster(tx,p,rest,req);
      if(method!=='GET')await log(tx,actor,rest[1]==='receipt'?'Reissued code':rest[1]==='review'?'Reviewed submission':'Updated attendance',p.title);
      return result;
    });
    if(!admin&&method==='POST'&&!rest.length){
      if(action==='register'){
        await throttle(pool,digest('register:'+ip),registrationLimit);
        return register(pool,id,req);
      }
      if(action==='submit')return submit(pool,await postFor(pool,id,null),req,ip,fileBudget);
      if(action==='check'){
        await throttle(pool,digest('check:'+ip),600);
        return check(pool,await postFor(pool,id,null),req);
      }
    }
    if(action==='files'&&rest.length===1)return attachment(pool,req,await postFor(pool,id,actor),actor,rest[0],fileBudget);
    fail(404,'Route not found.');
  }
  return async (req,ip='shared')=>{
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin, Cookie, Authorization'};
    try{
      if(req.headers.has('origin')){
        if(req.headers.get('origin')!==origin)fail(403,'Origin denied.');
        headers['Access-Control-Allow-Origin']=origin;
      }
      if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,
        'Access-Control-Allow-Headers':'Content-Type, Authorization, X-Receipt, X-File-Name',
        'Access-Control-Allow-Methods':'GET, POST, PUT, PATCH, DELETE'}});
      const result=await route(req,ip);
      const response=result instanceof Response?result:Response.json(result);
      for(const [key,value] of Object.entries(headers))response.headers.set(key,value);
      return response;
    }catch(error){
      if(error instanceof ApiError)return Response.json({error:error.message},{status:error.status,headers});
      console.error('Club API request failed',error.code||error.name);
      return Response.json({error:'Could not complete your request. Please try again.'},{status:500,headers});
    }
  };
}
