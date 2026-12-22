import {randomBytes} from 'node:crypto';
import {hashPassword} from './auth.mjs';
import {bool,fail,json,text,wingId} from './validation.mjs';
import {log,masterOnly,single,transaction,uid} from './data.mjs';

function permissions(value){
  if(!value||Array.isArray(value)||typeof value!=='object')fail(400,'Choose wing permissions.');
  const grants={};
  for(const [wing,access] of Object.entries(value)){
    if(wingId(wing)==='club'||!['edit','view','none'].includes(access))fail(400,'Invalid wing permission.');
    if(access!=='none')grants[wing]=access;
  }
  return grants;
}

async function roles(db,req,actor,id){
  if(!id&&req.method==='GET')return {roles:(await db.query(
    'SELECT r.id,r.name,r.grants,count(e.id)::int AS members FROM club.roles r LEFT JOIN club.editors e '+
    'ON e.role_id=r.id GROUP BY r.id ORDER BY lower(r.name)')).rows};
  if(id&&req.method==='DELETE')return transaction(db,async tx=>{
    const role=await single(tx,'SELECT name FROM club.roles WHERE id=$1 FOR UPDATE',[id]);
    await tx.query('DELETE FROM club.sessions WHERE editor_id IN (SELECT id FROM club.editors WHERE role_id=$1)',[id]);
    await tx.query('DELETE FROM club.roles WHERE id=$1',[id]);
    await log(tx,actor,'Removed role',role.name);
    return {ok:true};
  });
  if(req.method!==(id?'PUT':'POST'))fail(405,'Invalid role action.');
  const data=await json(req);
  const name=text(data.name,'a role name',60);
  if(['master','no role'].includes(name.toLowerCase()))fail(400,'Choose a different role name.');
  const grants=JSON.stringify(permissions(data.grants));
  return transaction(db,async tx=>{
    const role=id?await single(tx,'UPDATE club.roles SET name=$1,grants=$2 WHERE id=$3 RETURNING id',[name,grants,id]):
      await single(tx,'INSERT INTO club.roles(name,grants) VALUES($1,$2) RETURNING id',[name,grants]);
    if(id)await tx.query('DELETE FROM club.sessions WHERE editor_id IN (SELECT id FROM club.editors WHERE role_id=$1)',[id]);
    await log(tx,actor,id?'Updated role':'Created role',name);
    return role;
  });
}

async function members(db,req,actor,id,action){
  if(!id&&req.method==='GET')return {editors:(await db.query(
    'SELECT e.id,e.username,e.email AS "legacyEmail",e.enabled,e.role_id AS "roleId",e.must_change AS "mustChange",'+
    'e.key_expires AS "keyExpires",(SELECT count(*)::int FROM club.sessions WHERE editor_id=e.id AND expires_at>now()) AS sessions '+
    'FROM club.editors e ORDER BY e.username')).rows};
  if(action==='revoke'&&req.method==='POST')return transaction(db,async tx=>{
    const user=await single(tx,'SELECT username FROM club.editors WHERE id=$1 FOR UPDATE',[id]);
    await tx.query('DELETE FROM club.sessions WHERE editor_id=$1',[id]);
    await log(tx,actor,'Ended sessions',user.username);
    return {ok:true};
  });
  if(action)fail(404,'Unknown account action.');
  if(id&&req.method==='DELETE')return transaction(db,async tx=>{
    const user=await single(tx,'DELETE FROM club.editors WHERE id=$1 RETURNING username',[id]);
    await log(tx,actor,'Removed account',user.username);
    return {ok:true};
  });
  if(req.method!==(id?'PUT':'POST'))fail(405,'Invalid account action.');
  const data=await json(req);
  const username=text(data.username,'a username',40).toLowerCase();
  if(!/^[a-z0-9][a-z0-9_-]{2,39}$/.test(username)||username==='master')
    fail(400,'Use 3–40 letters, numbers, underscores or hyphens. Master is reserved.');
  const role=data.roleId?uid(data.roleId):null;
  const enabled=bool(data.enabled);
  const key=(!id||bool(data.reset??false))?randomBytes(20).toString('base64url'):null;
  const hash=key?await hashPassword(key):null;
  return transaction(db,async tx=>{
    if(role)await single(tx,'SELECT id FROM club.roles WHERE id=$1 FOR SHARE',[role]);
    const account=id?await single(tx,'UPDATE club.editors SET username=$1,role_id=$2,enabled=$3,'+
      'password_hash=coalesce($4,password_hash),must_change=must_change OR $4::text IS NOT NULL,'+
      "key_expires=CASE WHEN $4::text IS NULL THEN key_expires ELSE now()+interval '48 hours' END WHERE id=$5 RETURNING id",
      [username,role,enabled,hash,id]):
      await single(tx,'INSERT INTO club.editors(username,role_id,enabled,password_hash,key_expires) '+
        "VALUES($1,$2,$3,$4,now()+interval '48 hours') RETURNING id",[username,role,enabled,hash]);
    if(id)await tx.query('DELETE FROM club.sessions WHERE editor_id=$1',[id]);
    await log(tx,actor,!id?'Created account':key?'Reset account key':enabled?'Updated access':'Disabled account',username);
    return {...account,username,...(key?{key}:{})};
  });
}

export async function access(db,req,actor,kind,id,action){
  masterOnly(actor);
  if(id)uid(id);
  try{
    if(kind==='roles'&&!action)return await roles(db,req,actor,id);
    if(kind==='editors')return await members(db,req,actor,id,action);
    if(kind==='activity'&&!id&&req.method==='GET')return {activity:(await db.query(
      'SELECT actor,action,subject,happened_at AS "when" FROM club.activity ORDER BY id DESC LIMIT 250')).rows};
    fail(404,'Unknown action.');
  }catch(error){
    if(error.code==='23505')fail(409,'That name is already taken.');
    throw error;
  }
}
