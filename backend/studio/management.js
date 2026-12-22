import {$,el,wings,date,story,external} from '/api.js';

const wingNames=Object.entries(wings).filter(([id])=>id!=='club');
export const scopeLabel=grants=>wingNames.filter(([id])=>grants[id])
  .map(([id,name])=>name+' · '+(grants[id]==='edit'?'Edit':'View')).join('  /  ')||'No wing access';

function row(list,title,description,extra=''){
  const card=el('div',null,'fc-item'),info=el('div'),actions=el('div',null,'fc-row');
  info.append(el('strong',title),el('small',description));
  if(extra)info.append(el('small',extra));
  card.append(info,actions);
  list.append(card);
  return actions;
}
function download(path,label){
  const a=el('a',label,'btn');
  a.href='/api/admin/'+path;
  return a;
}
export function initManagement({show,button,request,notify,busy,me},{open,dialogForm}){
  let roles=[];
  function roleForm(role){
    const form=dialogForm(role?'Edit role':'New role',
      '<label>Role name<input name="name" required maxlength="60" placeholder="Programme lead"></label>'+
      '<div id="permissions" class="block"></div>'+
      '<small>View includes drafts and files. Edit also allows publishing, managing participants and moving entries to trash. Changes sign out everyone with this role.</small>',
      async data=>{
        const {name,...grants}=data;
        await request('roles'+(role?'/'+role.id:''),role?'PUT':'POST',{name,grants});
        await users();
      });
    form.elements.name.value=role?.name||'';
    for(const [id,name] of wingNames){
      const label=el('label',name),select=el('select');
      select.name=id;
      for(const [value,desc] of [['none','No access'],['view','View'],['edit','Edit']])select.add(new Option(desc,value));
      select.value=role?.grants[id]||'none';
      label.append(select);
      $('#permissions').append(label);
    }
  }
  function accountForm(user){
    const form=dialogForm(user?'Edit access':'Add person',
      '<label>Username<input name="username" autocomplete="off" autocapitalize="none" spellcheck="false" minlength="3" maxlength="40" required></label>'+
      '<small>Use letters, numbers, underscores or hyphens. Give each person their own username.</small>'+
      '<label>Role<select name="roleId"></select></label><small id="grant-summary"></small>'+
      '<label class="fc-check"><input type="checkbox" name="enabled">Account enabled</label>'+
      (user?'<label class="fc-check"><input type="checkbox" name="reset">Reset password and issue a temporary key</label><small>Saving signs this person out on all devices.</small>':
        '<small>You’ll get a temporary key to share privately. It expires in 48 hours.</small>'),
      async data=>{
        const saved=await request('editors'+(user?'/'+user.id:''),user?'PUT':'POST',
          {...data,enabled:data.enabled==='on',reset:data.reset==='on'});
        if(saved.key){
          const box=el('div',null,'block');
          box.append(el('strong','Username · '+saved.username),el('code',saved.key),
            el('p','Share this key privately. It is shown only here and expires in 48 hours. They’ll choose their own password on first sign-in.'));
          const copy=button('Copy key',async()=>{
            try{await navigator.clipboard.writeText(saved.key);copy.textContent='Copied';}
            catch{copy.textContent='Select the key above and copy it';}
          });
          box.append(copy);
          open('Temporary sign-in key',box);
          await users();
          return false;
        }
        await users();
      });
    const fields=form.elements;
    fields.username.value=user?.username||'';
    fields.enabled.checked=user?.enabled??true;
    fields.roleId.add(new Option('No role',''));
    for(const role of roles)fields.roleId.add(new Option(role.name,role.id));
    fields.roleId.value=user?.roleId||'';
    fields.roleId.onchange=()=>{ $('#grant-summary').textContent=scopeLabel(roles.find(r=>r.id===fields.roleId.value)?.grants||{}); };
    fields.roleId.onchange();
  }
  async function users(){
    const result=await request('roles');
    const {editors}=await request('editors');
    roles=result.roles;
    const list=$('#roles'),accounts=$('#editors');
    list.replaceChildren();accounts.replaceChildren();
    for(const role of roles){
      const actions=row(list,role.name+' · '+role.members+(role.members===1?' person':' people'),scopeLabel(role.grants));
      actions.append(button('Edit role',()=>roleForm(role)),button('Remove',async()=>{
        if(!confirm('Remove “'+role.name+'”? '+role.members+' people will lose access and be signed out.'))return;
        await request('roles/'+role.id,'DELETE');await users();
      },'fc-danger'));
    }
    if(!roles.length)list.append(el('p','Choose New role to set permissions for your first coordinator.','fc-pane'));
    for(const user of editors){
      const role=roles.find(r=>r.id===user.roleId);
      const state=!user.enabled?'Disabled':!user.mustChange?'Active':user.keyExpires&&Date.parse(user.keyExpires)<=Date.now()?'Key expired':'Setup pending';
      const actions=row(accounts,user.username+' · '+(role?.name||'No role'),
        state+' · '+user.sessions+' active sessions',user.legacyEmail?'Previous login · '+user.legacyEmail:'');
      actions.append(button('Edit access',()=>accountForm(user)),button('Sign out all',async()=>{
        await request('editors/'+user.id+'/revoke','POST');await users();notify('Signed out '+user.username+'.');
      }),button('Remove',async()=>{
        if(!confirm('Remove '+user.username+' and end all their sessions? Published work stays in place.'))return;
        await request('editors/'+user.id,'DELETE');await users();
      },'fc-danger'));
    }
    if(!editors.length)accounts.append(el('p','Only the master has access.','fc-pane'));
    show('users');
  }
  function preview(p,path){
    const body=story({...p,files:null});
    if(p.type==='event')body.append(el('p',p.registrationCount+' registrations · '+p.venue));
    if(path)for(const [slot,name] of Object.entries(p.files||{}))body.append(download(path+'/'+slot,'Download '+name.replace(/^entry-/,'')));
    open('Entry preview',body);
  }
  async function trash(){
    const {entries,versions}=await request('trash');
    for(const [kind,rows,area] of [['entries',entries,$('#removed')],['versions',versions,$('#versions')]]){
      area.replaceChildren();
      if(!rows.length)area.append(el('p','Nothing to recover here.','fc-pane'));
      for(const item of rows){
        const entry=kind==='entries';
        const path='trash/'+kind+'/'+item.id;
        const actions=row(area,[item.title,item.kind,item.participant,item.filename?.replace(/^entry-/,'')].filter(Boolean).join(' · '),
          wings[item.wing]+' · '+item.actor+' · '+date(item.removedAt,true),
          'Expires '+date(item.expires,true)+(item.blocked?' · Restore the entry first':''));
        if(entry||item.kind==='entry')actions.append(button('View',async()=>preview((await request(path)).post,entry?path:null)));
        else if(item.href)actions.append(external(item.href,'Open link ↗'));
        else actions.append(download(path,'Download'));
        if(!item.blocked)actions.append(button('Restore',async()=>{
          const note=item.kind==='submission'?'Restore this submission and withdraw the results for review?':
            'Restore this item? The entry will stay hidden until you show it.';
          if(!confirm(note))return;
          await request(path+'/restore','POST');await trash();notify('Restored. Review the entry before making it public.');
        }));
        actions.append(button('Delete forever',async()=>{
          if(!confirm('Permanently erase '+(entry?'this entry and all its versions, files and participants':'this version')+'? This cannot be undone.'))return;
          await request(path,'DELETE');await trash();notify('Permanently deleted.');
        },'fc-danger'));
      }
    }
    show('trash');
  }
  async function activity(){
    const data=await request('activity'),list=$('#timeline');
    list.replaceChildren();
    for(const item of data.activity)row(list,item.action+' · '+item.subject,item.actor+' · '+date(item.when,true));
    if(!data.activity.length)list.append(el('p','No changes yet.','fc-pane'));
    show('activity');
  }
  $('#invite').onclick=()=>accountForm();
  $('#new-role').onclick=()=>roleForm();
  $('#refresh-trash').onclick=e=>busy(e.currentTarget,trash);
  $('#refresh-activity').onclick=e=>busy(e.currentTarget,activity);
  $('#password').hidden=me.role==='master';
  $('#password').onclick=()=>dialogForm('Change password',
    '<label>Current password<input name="current" required type="password" autocomplete="current-password"></label>'+
    '<label>New password<input name="password" type="password" minlength="16" maxlength="256" autocomplete="new-password" required></label>'+
    '<small>Use 16–256 characters. This signs you out on other devices.</small>',async data=>{
      await request('password','POST',data);notify('Password updated.');
    });
  return {users,trash,activity,preview};
}
