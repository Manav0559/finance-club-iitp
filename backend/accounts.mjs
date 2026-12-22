import {randomBytes} from 'node:crypto';
import {authConfig,hashPassword,digest} from './auth.mjs';
import {fail,json} from './validation.mjs';
import {single,throttle,transaction,log} from './data.mjs';

const profile=actor=>({
  username:actor.username,role:actor.role,roleName:actor.roleName,
  grants:actor.grants,mustChange:actor.mustChange
});

export function accounts(pool,env){
  const master=authConfig('master',env.MASTER_KEY_HASH||env.ADMIN_PASSWORD_HASH);
  const secure=env.ALLOWED_ORIGIN.startsWith('https:')?'; Secure':'';
  const cookie=(token,age)=>'club_session='+token+'; HttpOnly; Path=/api; SameSite=Strict; Max-Age='+age+secure;

  async function login(req,ip,browser) {
    const data=await json(req);
    const username=typeof data.username==='string'?data.username.trim().toLowerCase():'';
    await throttle(pool,digest('login:'+ip),60);
    await throttle(pool,digest('account:'+ip+':'+username),6);
    const editor=username==='master'?null:(await pool.query(
      'SELECT id,password_hash FROM club.editors WHERE username=$1 AND enabled AND (key_expires IS NULL OR key_expires>now())',[username])).rows[0];
    const auth=editor?authConfig(username,editor.password_hash):master;
    if(!await auth.verify(username,data.password))fail(401,'Incorrect username or password, or expired key.');
    const token=randomBytes(32).toString('hex');
    const session=await transaction(pool,async tx=>{
      if(editor) {
        const current=await tx.query('SELECT id FROM club.editors WHERE id=$1 AND username=$2 AND enabled AND password_hash=$3 '+
          'AND (key_expires IS NULL OR key_expires>now()) FOR SHARE',[editor.id,username,editor.password_hash]);
        if(!current.rows.length)fail(401,'Account changed. Sign in again.');
      }
      await tx.query('DELETE FROM club.sessions WHERE expires_at<=now()');
      return single(tx,"INSERT INTO club.sessions(fingerprint,expires_at,editor_id) VALUES ($1,now()+interval '4 hours',$2) "+
        'RETURNING expires_at AS "expiresAt"',[master.fingerprint(token),editor?.id??null]);
    });
    const actor=await lookup(master.fingerprint(token));
    if(!actor)fail(401,'Access changed. Sign in again.');
    const info={...session,...profile(actor)};
    return browser?Response.json(info,{headers:{'Set-Cookie':cookie(token,14400)}}):{...info,token};
  }

  async function lookup(fingerprint) {
    const row=(await pool.query(
      'SELECT s.editor_id,e.username,e.enabled,e.must_change,e.key_expires,r.grants,r.name FROM club.sessions s '+
      'LEFT JOIN club.editors e ON e.id=s.editor_id LEFT JOIN club.roles r ON e.role_id=r.id '+
      'WHERE s.fingerprint=$1 AND s.expires_at>now() AND (e.key_expires IS NULL OR e.key_expires>now())',[fingerprint])).rows[0];
    if(!row)return null;
    if(!row.editor_id)return {username:'master',role:'master',roleName:'Master',grants:{},mustChange:false,fingerprint};
    if(!row.enabled||!row.username)return null;
    return {id:row.editor_id,username:row.username,role:'member',roleName:row.name||'No role',
      grants:row.grants||{},mustChange:row.must_change,fingerprint};
  }
  async function identity(req) {
    const bearer=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('authorization'))?.[1];
    const browser=/(?:^|;\s*)club_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.get('cookie'))?.[1];
    const token=bearer||browser;
    if(!token)return null;
    if(!bearer && req.method!=='GET' && req.headers.get('origin')!==env.ALLOWED_ORIGIN)
      fail(403,'This action must come from the club website.');
    return lookup(master.fingerprint(token));
  }
  async function logout(actor) {
    await pool.query('DELETE FROM club.sessions WHERE fingerprint=$1',[actor.fingerprint]);
    return Response.json({ok:true},{headers:{'Set-Cookie':cookie('',0)}});
  }
  async function password(req,actor) {
    if(!actor.id)fail(403,'Rotate the master key in server settings.');
    const {current,password}=await json(req);
    if(typeof password!=='string'||password.length<16||password.length>256)
      fail(400,'Use a password with 16–256 characters.');
    const row=await single(pool,'SELECT password_hash FROM club.editors WHERE id=$1',[actor.id]);
    if(!actor.mustChange){
      await throttle(pool,digest('password:'+actor.id),6);
      if(!await authConfig(actor.username,row.password_hash).verify(actor.username,current))fail(400,'Incorrect current password.');
    }
    if(await authConfig(actor.username,row.password_hash).verify(actor.username,password))fail(400,'Choose a different password.');
    const hash=await hashPassword(password);
    await transaction(pool,async tx=>{
      const updated=await tx.query('UPDATE club.editors SET password_hash=$1,must_change=false,key_expires=NULL '+
        'WHERE id=$2 AND password_hash=$3 AND enabled AND (key_expires IS NULL OR key_expires>now()) AND EXISTS '+
        '(SELECT 1 FROM club.sessions WHERE fingerprint=$4 AND expires_at>now()) RETURNING id',
        [hash,actor.id,row.password_hash,actor.fingerprint]);
      if(!updated.rows.length)fail(401,'Session expired. Sign in again.');
      await tx.query('DELETE FROM club.sessions WHERE editor_id=$1 AND fingerprint<>$2',[actor.id,actor.fingerprint]);
      await log(tx,actor,'Changed password',actor.username);
    });
    return {ok:true};
  }
  return {login,identity,logout,profile,password};
}
