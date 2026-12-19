import {api, $, kinds, el, date, postURL, story} from './api.js';

let token, entries=[], editing, roster, guests=[], dirty=false, expiry;
const form=$('#edit'), fields=form.elements;
function notify(text='',error=false) {
  const status=$('#notice');
  status.textContent=text;
  status.classList.toggle('fc-error',error);
  if (error) status.focus();
}
function change(panel) {
  for (const view of ['desk','editor','roster']) $('#'+view).hidden = panel!==view;
  notify();
  window.scrollTo({top:0,behavior:'instant'});
}
function lock(message) {
  clearTimeout(expiry);
  token=editing=roster=undefined;
  guests=[]; entries=[]; dirty=false;
  $('#workspace').hidden=true;
  $('#gate').hidden=false;
  $('#proof').close();
  form.reset();
  $('#login').reset();
  for (const selector of ['#guests','#entries','#sample','#counts','#roster-title']) $(selector).replaceChildren();
  for (const selector of ['#finder','#find-guest']) $(selector).value='';
  notify(message);
}
async function request(path, method, data) {
  const session=token;
  try {
    const result=await api('admin/posts'+path,{method,data,token:session});
    if (session!==token) throw Error('Please sign in again.');
    return result;
  } catch(err) {
    if (err.status===401 && token===session) lock('Session expired. Sign in again.');
    throw err;
  }
}
async function busy(button, action) {
  button.disabled=true;
  notify();
  try { await action(); }
  catch(err) { notify(err.message,true); }
  finally { button.disabled=false; }
}
$('#login').onsubmit=e=>{
  e.preventDefault();
  const login=e.currentTarget;
  busy(login.querySelector('button'),async()=>{
    const auth=await api('login',{method:'POST',data:Object.fromEntries(new FormData(login))});
    login.reset();
    token=auth.token;
    expiry=setTimeout(()=>lock('Your session expired. Sign in again.'),4*60*60*1000);
    $('#workspace').hidden=false;
    $('#gate').hidden=true;
    change('desk');
    await reload();
  });
};
const discard=()=> !dirty || confirm('Discard your unsaved changes?');
window.addEventListener('beforeunload',e=>{if (dirty) {e.preventDefault();e.returnValue=true;}});
window.addEventListener('pageshow',e=>{if(e.persisted) lock('Please sign in again.');});
$('#logout').onclick=e=>{
  if (!discard()) return;
  const session=token;
  lock('Signed out.');
  api('logout',{method:'POST',token:session}).catch(()=>{
    if(!token) notify('Signed out on this device. The server could not confirm session revocation.',true);
  });
};
function button(title, handler, cls='') {
  const b=el('button',title,'btn '+cls);
  b.type='button';
  b.onclick=()=>busy(b,handler);
  return b;
}
async function reload(message='') {
  const result=await request('','GET');
  entries=result.posts;
  drawList();
  notify(message);
}
function drawList() {
  const term=$('#finder').value.toLowerCase().trim();
  const list=$('#entries');
  list.replaceChildren();
  for (const p of entries) {
    const state=p.published?'Published':'Draft';
    if (![p.title,p.author,kinds[p.type],state].join(' ').toLowerCase().includes(term)) continue;
    const row=el('div',null,'fc-item');
    const info=el('div');
    info.append(el('div',kinds[p.type]+' · '+state+' · '+date(p.startsAt||p.updatedAt,!!p.startsAt),'fc-label'),el('h2',p.title));
    const actions=el('div',null,'fc-row');
    if (p.published) {
      const a=el('a','View ↗'); a.href=postURL(p); a.target='_blank'; a.rel='noopener';
      actions.append(a);
    }
    if (p.type==='event') actions.append(button('Attendance ('+p.registrationCount+')',()=>showGuests(p)));
    actions.append(button('Edit',()=>edit(p)),button('Delete',async()=>{
      if (!confirm('Permanently delete “'+p.title+'”'+(p.type==='event'?' and all registrations':'')+'?')) return;
      await request('/'+p.id,'DELETE');
      await reload('Entry deleted.');
    },'fc-danger'));
    row.append(info,actions);
    list.append(row);
  }
  if (!list.childElementCount) list.append(el('p',term?'No entries found.':'Create your first post or event to get started.','fc-pane'));
}
$('#refresh').onclick=e=>busy(e.currentTarget,()=>reload());
$('#finder').oninput=drawList;
$('#create').onclick=()=>edit();
$('#cancel').onclick=()=>{ if(discard()){dirty=false;change('desk');} };
form.oninput=()=>{dirty=true;};
function extras() {
  $('#event').hidden=$('#event').disabled=fields.type.value!=='event';
}
fields.type.onchange=extras;
function edit(p) {
  form.reset();
  dirty=false;
  editing=p;
  $('#editor-title').textContent=p?'Edit entry':'New entry';
  $('#publish').textContent=p?.published?'Save changes':'Publish';
  $('#draft').textContent=p?.published?'Move to drafts':'Save draft';
  fields.type.disabled=!!p?.registrationCount;
  if (p) {
    for (const key of ['title','type','summary','author','link','body','venue','capacity']) fields[key].value=p[key]??'';
    fields.registrationOpen.checked=!!p.registrationOpen;
    if (p.startsAt) fields.startsAt.value=new Date(Date.parse(p.startsAt)+330*60000).toISOString().slice(0,16);
  }
  extras();
  change('editor');
}
function readForm() {
  const data=Object.fromEntries(new FormData(form));
  data.type=fields.type.value;
  if(!data.link) data.link=null;
  if(data.type==='event'){
    data.startsAt=new Date(data.startsAt+'+05:30').toISOString();
    data.capacity=Number(data.capacity);
    data.registrationOpen=fields.registrationOpen.checked;
  }
  return data;
}
$('#preview').onclick=()=>{
  if (!form.reportValidity()) return;
  const p={createdAt:new Date(),...readForm()};
  const sample=$('#sample');
  sample.replaceChildren(story(p));
  if (p.type==='event') sample.append(el('p',p.venue+' · '+p.capacity+' seats · '+(p.registrationOpen?'Registration open':'Registration closed')));
  $('#proof').showModal();
};
form.onsubmit=e=>{
  e.preventDefault();
  const data={...readForm(),published:e.submitter?.value==='publish'};
  if (editing?.published && !data.published && !confirm('Remove this entry from the public site and keep it as a draft?')) return;
  busy(e.submitter||$('#publish'),async()=>{
    form.inert=true;
    $('#cancel').disabled=true;
    try {
      await request(editing?'/'+editing.id:'',editing?'PUT':'POST',data);
      dirty=false;
      $('#finder').value='';
      form.reset();
      change('desk');
      await reload(data.published?'Published.':'Draft saved.');
    } finally {
      form.inert=false;
      $('#cancel').disabled=false;
    }
  });
};

async function showGuests(p) {
  const result=await request('/'+p.id+'/registrations','GET');
  roster=p;
  guests=result.registrations;
  $('#find-guest').value='';
  $('#roster-title').textContent=p.title;
  drawGuests();
  change('roster');
}
function drawGuests() {
  const term=$('#find-guest').value.trim().toLowerCase();
  const list=$('#guests');
  $('#counts').textContent=guests.filter(g=>g.checkedIn).length+' checked in · '+guests.length+' registered · '+roster.capacity+' seats';
  list.replaceChildren();
  for (const g of guests) {
    if (!(g.name+' '+g.email).toLowerCase().includes(term)) continue;
    const row=el('div',null,'fc-item');
    const person=el('div');
    person.append(el('strong',g.name),el('div',g.email));
    const event=roster;
    row.append(person,button(g.checkedIn?'Undo check-in':'Check in',async()=>{
      const {registration}=await request('/'+event.id+'/registrations/'+g.id,'PATCH',{checkedIn:!g.checkedIn});
      g.checkedIn=registration.checkedIn;
      if (event===roster) drawGuests();
    },g.checkedIn?'':'main'));
    list.append(row);
  }
  if (!list.childElementCount) list.append(el('p',term?'No matching attendees.':'Nobody has registered yet.'));
}
$('#find-guest').oninput=drawGuests;
$('#done').onclick=()=>{roster=undefined;guests=[];$('#guests').replaceChildren();change('desk');};
