import {randomBytes} from 'node:crypto';
import {authConfig,hashPassword,digest} from './auth.mjs';
import {bool,fail,json,wingId,attendee} from './validation.mjs';
import {single,throttle,transaction,uid} from './data.mjs';

export function accounts(pool,env){
  const master=authConfig(env);
  const masterEmail=env.ADMIN_EMAIL.trim().toLowerCase();
  const secure=env.ALLOWED_ORIGIN.startsWith('https:')?'; Secure':'';
  const cookie=(token,age)=>'club_session='+token+'; HttpOnly; Path=/api; SameSite=Strict; Max-Age='+age+secure;

  async function login(req,ip,browser) {
    const data=await json(req);
    const email=typeof data.email==='string'?data.email.trim().toLowerCase():'';
    await throttle(pool,digest('login:'+ip),60);
    await throttle(pool,digest('account:'+ip+':'+email),6);
    const editor=email===masterEmail ? null : (await pool.query(
      'SELECT * FROM club.editors WHERE email=$1 AND enabled',[email])).rows[0];
    const auth=editor ? authConfig({ADMIN_EMAIL:email,ADMIN_PASSWORD_HASH:editor.password_hash}) : master;
    if(!await auth.verify(data))fail(401,'Incorrect email or password.');
    const token=randomBytes(32).toString('hex');
    const session=await transaction(pool,async tx=>{
      if(editor) {
        const current=await tx.query('SELECT id FROM club.editors WHERE id=$1 AND enabled AND password_hash=$2 AND wing=$3 FOR SHARE',
          [editor.id,editor.password_hash,editor.wing]);
        if(!current.rows.length) fail(401,'Account changed. Sign in again.');
      }
      await tx.query('DELETE FROM club.sessions WHERE expires_at<=now()');
      return single(tx,"INSERT INTO club.sessions(fingerprint,expires_at,editor_id) VALUES ($1,now()+interval '4 hours',$2) "+
        'RETURNING expires_at AS "expiresAt"',[master.fingerprint(token),editor?.id??null]);
    });
    const info={...session,email,wing:editor?.wing??null,role:editor?'wing':'master'};
    return browser?Response.json(info,{headers:{'Set-Cookie':cookie(token,14400)}}):{...info,token};
  }

  async function identity(req) {
    const bearer=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('authorization'))?.[1];
    const browser=/(?:^|;\s*)club_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.get('cookie'))?.[1];
    const token=bearer||browser;
    if(!token) return null;
    if(!bearer && req.method!=='GET' && req.headers.get('origin')!==env.ALLOWED_ORIGIN)
      fail(403,'This action must come from the club website.');
    const fingerprint=master.fingerprint(token);
    const session=(await pool.query(
      'SELECT s.editor_id,e.wing,e.email,e.enabled FROM club.sessions s LEFT JOIN club.editors e ON e.id=s.editor_id '+
      'WHERE s.fingerprint=$1 AND s.expires_at>now()',[fingerprint])).rows[0];
    if(!session || (session.editor_id && (!session.enabled || !session.wing)))return null;
    return {email:session.email??masterEmail,role:session.editor_id?'wing':'master',wing:session.wing,fingerprint};
  }
  async function logout(actor) {
    await pool.query('DELETE FROM club.sessions WHERE fingerprint=$1',[actor.fingerprint]);
    return Response.json({ok:true},{headers:{'Set-Cookie':cookie('',0)}});
  }
  async function manage(req,actor,id) {
    if(actor.role!=='master') fail(403,'Master access required.');
    if(!id && req.method==='GET')return {editors:(await pool.query(
      'SELECT id,email,wing,enabled FROM club.editors ORDER BY wing,email')).rows};
    if(id)uid(id);
    if(id && req.method==='DELETE') {
      await single(pool,'DELETE FROM club.editors WHERE id=$1 RETURNING id',[id]);
      return {ok:true};
    }
    if(req.method!==(id?'PUT':'POST'))fail(405,'Invalid account action.');
    const data=await json(req);
    const [,email]=attendee({name:'Editor',email:data.email});
    const wing=wingId(data.wing);
    if(wing==='club'||email===masterEmail)fail(400,'Use a wing and a separate editor email.');
    const enabled=bool(data.enabled);
    if(!id||data.password) {
      if(typeof data.password!=='string'||data.password.length<16||data.password.length>256)
        fail(400,'Use a password with 16–256 characters.');
    }
    const hash=data.password?await hashPassword(data.password):null;
    try {
      return await transaction(pool,async tx=>{
        if(id) {
          await single(tx,'UPDATE club.editors SET email=$1,wing=$2,enabled=$3,password_hash=coalesce($4,password_hash) WHERE id=$5 RETURNING id',
            [email,wing,enabled,hash,id]);
          await tx.query('DELETE FROM club.sessions WHERE editor_id=$1',[id]);
        } else await tx.query('INSERT INTO club.editors(email,wing,enabled,password_hash) VALUES($1,$2,$3,$4)',[email,wing,enabled,hash]);
        return {ok:true};
      });
    }catch(error){if(error.code==='23505')fail(409,'An editor already uses that email.');throw error;}
  }
  return {login,identity,logout,manage};
}
