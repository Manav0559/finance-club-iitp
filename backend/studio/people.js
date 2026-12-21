import {$,el,wings,external,date} from '/api.js';

export function initPeople({show,button,request,busy,notify,refresh}){
  const modal=$('#modal'),content=$('#modal-body');
  const decisions=['Pending','Reviewed','Shortlisted','Selected','Not selected'];
  let current,guests=[];
  $('#dismiss').onclick=()=>modal.close();
  modal.onclose=()=>content.replaceChildren();
  function open(title,body){
    $('#modal-title').textContent=title;
    $('#modal [role=alert]').textContent='';
    content.replaceChildren(body);
    modal.showModal();
  }
  function dialogForm(title,html,action){
    const form=el('form');
    form.method='post';form.innerHTML=html;
    const save=el('button','Save','btn main');
    form.append(save);
    form.onsubmit=e=>{
      e.preventDefault();
      busy(save,async()=>{
        if(await action(Object.fromEntries(new FormData(form)))===false)return;
        modal.close();
      });
    };
    open(title,form);
    return form;
  }
  async function accounts(){
    const {editors}=await request('editors');
    show('users');
    const list=$('#editors');
    list.replaceChildren();
    for(const user of editors){
      const row=el('div',null,'fc-item'),person=el('div');
      person.append(el('div',wings[user.wing]+' · '+(user.enabled?'Active':'Disabled'),'fc-label'),el('strong',user.email));
      row.append(person,button('Edit access',()=>accountForm(user)),button('Remove',async()=>{
        if(!confirm('Remove '+user.email+' and end their sessions? Entries will be kept.'))return;
        await request('editors/'+user.id,'DELETE');await accounts();
      },'fc-danger'));
      list.append(row);
    }
    if(!editors.length)list.append(el('p','No wing accounts yet. Create an account to give a coordinator access.','fc-pane'));
  }
  function accountForm(user){
    const form=dialogForm(user?'Edit access':'New wing account',
      '<label>Email<input name="email" type="email" autocomplete="off" maxlength="254" required></label>'+
      '<label>Wing<select name="wing"></select></label>'+
      '<label>Password<input type="password" name="password" minlength="16" maxlength="256" autocomplete="new-password"></label>'+
      '<small>Use at least 16 characters. Share the password privately. When editing, leave blank to keep it. Saving changes ends this editor’s sessions.</small>'+
      '<label class="fc-check"><input type="checkbox" name="enabled">Account enabled</label>',async data=>{
        await request('editors'+(user?'/'+user.id:''),user?'PUT':'POST',{...data,enabled:data.enabled==='on'});
        await accounts();
      });
    for(const [id,label] of Object.entries(wings))if(id!=='club')form.elements.wing.add(new Option(label,id));
    form.elements.enabled.checked=user?.enabled??true;
    form.elements.password.required=!user;
    if(user){form.elements.email.value=user.email;form.elements.wing.value=user.wing;}
  }
  $('#invite').onclick=()=>accountForm();
  const base=()=> 'posts/'+current.id+'/registrations';
  async function roster(event,reset=true){
    const result=await request('posts/'+event.id+'/registrations');
    current=event;guests=result.registrations;
    if(reset){$('#find-guest').value='';$('#decisions').selectedIndex=0;}
    $('#roster-title').textContent=current.title;
    draw();show('roster');
  }
  function review(g){
    const form=dialogForm('Review submission',
      '<div id="work"></div><label>Decision<select name="status"></select></label>'+
      '<div class="fc-pair"><label>Score out of 100<input type="number" name="score" min="0" max="100" step="0.01"></label>'+
      '<label>Rank<input type="number" name="place" min="1" max="100000"></label></div>'+
      '<label>Private feedback<textarea rows="3" name="feedback" maxlength="2000"></textarea></label>'+
      '<label>Public display name (optional)<input name="publicLabel" maxlength="100"></label>'+
      '<small>Only this name and rank appear on the leaderboard. Leave blank for a private decision.</small>',async data=>{
        if(current.settings.resultsPublished&&!confirm('Results are live. Publish these changes immediately?'))return false;
        await request(base()+'/'+g.id+'/review','PUT',{...data,score:data.score?+data.score:null,place:data.place?+data.place:null});
        await roster(current,false);
      });
    const work=$('#work');
    work.append(el('strong',g.team||g.name),el('small','Submitted '+date(g.submittedAt,true)));
    if(g.href)work.append(external(g.href,'Open participant link ↗'));
    else{
      const link=el('a','Download '+g.filename.replace(/^entry-/,''));
      link.href='/api/admin/'+base()+'/'+g.id+'/file';work.append(link);
    }
    work.append(el('small','Check the file or link before opening it. Participant uploads are untrusted.'));
    for(const d of decisions)form.elements.status.add(new Option(d,d));
    for(const key of ['status','score','place','publicLabel','feedback'])form.elements[key].value=g[key]??'';
  }
  function draw(){
    const search=$('#find-guest').value.toLowerCase().trim(),decision=$('#decisions').value;
    const list=$('#guests');
    $('#counts').textContent=guests.filter(g=>g.checkedIn).length+' checked in · '+guests.length+' registered · '+
      guests.filter(g=>g.submittedAt).length+' submitted · '+current.capacity+' slots';
    list.replaceChildren();
    for(const g of guests){
      if(![g.name,g.email,g.team].join(' ').toLowerCase().includes(search))continue;
      if(!['Everyone',g.status,g.submittedAt?'Submitted':'Missing'].includes(decision))continue;
      const row=el('div',null,'fc-item'),person=el('div'),actions=el('div',null,'fc-row');
      person.append(el('strong',g.team?g.team+' ('+g.members+') · '+g.name:g.name),el('small',g.email));
      if(g.submittedAt)person.append(el('div',g.status+' · '+(g.score??'—')+' / 100','fc-label'));
      actions.append(button(g.checkedIn?'Undo check-in':'Check in',async()=>{
        const {registration}=await request(base()+'/'+g.id,'PATCH',{checkedIn:!g.checkedIn});
        g.checkedIn=registration.checkedIn;draw();
      },g.checkedIn?'':'main'));
      if(g.submittedAt)actions.append(button('Review',()=>review(g)));
      if(current.settings.submit||g.submittedAt)actions.append(button('Reissue code',async()=>{
        if(!confirm('Invalidate the old submission code for '+g.email+'? Verify their identity before sharing a new one.'))return;
        const {receipt}=await request(base()+'/'+g.id+'/receipt','POST');
        const message=el('div','Send only to '+g.email+'. This code will not be shown again.');
        message.append(el('code',receipt));open('New private code',message);
      }));
      row.append(person,actions);list.append(row);
    }
    if(!list.childElementCount)list.append(el('p',guests.length?'No matching participants.':'Nobody has registered yet.','fc-pane'));
  }
  $('#find-guest').oninput=draw;$('#decisions').onchange=draw;
  $('#reload-guests').onclick=e=>busy(e.currentTarget,()=>roster(current,false));
  $('#done').onclick=e=>busy(e.currentTarget,async()=>{guests=[];$('#guests').replaceChildren();await refresh();});
  $('#export').onclick=()=>{
    const keys=['name','email','team','members','checkedIn','submittedAt','status','score','place'];
    function csv(value){
      const raw=String(value??'');
      return '"'+(/^\s*[+=@-]/.test(raw)?"'":'')+raw.replaceAll('"','""')+'"';
    }
    const lines=[keys.join(','),...guests.map(g=>keys.map(k=>csv(g[k])).join(','))];
    const a=el('a');a.download='attendance-'+current.id+'.csv';
    a.href=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/csv'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    notify('Attendance exported. Keep the file private.');
  };
  return {accounts,roster};
}
