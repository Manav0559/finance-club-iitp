import {api,$,kinds,wings,studyTypes,el,date,postURL,phase} from '/api.js';
import {initEditor} from './editor.js';
import {initPeople} from './people.js';

function notify(message='',error=false){
  const n=$('#notice');
  n.textContent=message;
  n.classList.toggle('fc-error',error);
  if(error)n.focus();
}
async function request(path,method='GET',data,file){
  try{return await api('admin/'+path,{method,data,file});}
  catch(error){
    if(error.status===401){window.onbeforeunload=null;location.replace('/api/studio');}
    throw error;
  }
}
async function busy(control,action){
  if(control.disabled)return;
  control.disabled=true;
  notify();
  try{await action();}
  catch(error){
    if($('#modal').open)$('#modal [role=alert]').textContent=error.message;
    else notify(error.message,true);
  }finally{control.disabled=false;}
}
function button(label,action,cls=''){
  const b=el('button',label,'btn '+cls);
  b.type='button';
  b.onclick=()=>busy(b,action);
  return b;
}
function show(panel){
  for(const node of ['desk','editor','roster','users'])$('#'+node).hidden=node!==panel;
  notify();
  window.scrollTo({top:0,behavior:'instant'});
}
let group='all',entries=[],editor,people,me;
const filters={all:()=>true,events:p=>p.type==='event',learn:p=>studyTypes.includes(p.type),
  posts:p=>['blog','report','writeup'].includes(p.type)};
function draw(){
  const match=$('#finder').value.toLowerCase().trim(),state=$('#state-filter').value;
  const rows=entries.filter(p=>filters[group]?.(p)&&(!$('#wing-filter').value||p.wing===$('#wing-filter').value));
  const live=rows.filter(p=>p.published);
  const stats=[['Published',live.length],['Drafts',rows.length-live.length],
    ['Running',live.filter(p=>p.type==='event'&&phase(p)==='Running').length],
    ['Registrations',rows.reduce((total,p)=>total+p.registrationCount,0)]];
  if(['learn','posts'].includes(group))stats.length=2;
  $('#stats').replaceChildren(...stats.map(([label,n])=>{
    const metric=el('div');
    metric.append(el('strong',n),el('span',label));
    return metric;
  }));
  const list=$('#entries');
  list.replaceChildren();
  for(const p of rows){
    const status=p.published?'Published':'Draft';
    const stage=p.type==='event'?phase(p):'';
    if(state && status!==state && stage!==state)continue;
    if(![p.title,p.author,kinds[p.type],p.settings.kind,wings[p.wing]].join(' ').toLowerCase().includes(match))continue;
    const row=el('div',null,'fc-item'),info=el('div');
    const description=[wings[p.wing],p.settings.kind||kinds[p.type],stage,status].filter(Boolean);
    info.append(el('div',description.join(' · '),'fc-label'),el('h2',p.title),
      el('small',p.startsAt?date(p.startsAt,true)+' · '+(p.settings.mode||'In person'):'Updated '+date(p.updatedAt)));
    const actions=el('div',null,'fc-row');
    if(p.published){
      const a=el('a','View ↗');a.href=postURL(p);a.target='_blank';a.rel='noopener';actions.append(a);
    }
    if(stage)actions.append(button('Attendance ('+p.registrationCount+')',()=>people.roster(p)));
    actions.append(button('Edit',()=>editor.open(p)),
      button('Duplicate',()=>editor.open(p,true)),
      button('Delete',async()=>{
        if(!confirm('Delete “'+p.title+'” permanently? This also deletes its attachments, registrations and submissions.'))return;
        await request('posts/'+p.id,'DELETE');
        await refresh('Entry deleted.');
      },'fc-danger'));
    row.append(info,actions);list.append(row);
  }
  if(!list.childElementCount){
    const empty=el('div',null,'fc-pane blank');
    const filtered=match||state||$('#wing-filter').value;
    empty.append(el('h2',filtered?'No matching entries':'Start your first entry'),
      el('p',filtered?'Change the search or filters to see more.':'Save a draft, preview it and publish when it’s ready.'));
    if(!filtered){
      const options={events:['event'],learn:studyTypes,posts:['blog','report','writeup'],all:['event','roadmap','course','blog']};
      const choices=el('div',null,'fc-row');
      for(const type of options[group]) choices.append(button('+ '+kinds[type],()=>editor.open({type})));
      empty.append(choices);
    }
    list.append(empty);
  }
}
function clearFilters(){
  for(const selector of ['#finder','#wing-filter','#state-filter'])$(selector).value='';
}
function setGroup(value){
  group=value;
  clearFilters();
  for(const b of document.querySelectorAll('#tabs button')){
    if(b.dataset.group===group){
      b.setAttribute('aria-current','page');$('#desk-title').textContent=b.textContent;
    }else b.removeAttribute('aria-current');
  }
}
async function refresh(message='',saved){
  entries=(await request('posts')).posts;
  if(saved){
    if(!filters[group]?.(saved))setGroup('all');
    clearFilters();
  }
  show('desk');draw();notify(message);
}
async function start(){
  me=await request('me');
  $('#role').textContent=me.wing?wings[me.wing]+' editor':'Master editor';
  $('#account').textContent=me.email;
  $('#wing-filter').add(new Option('All wings',''));
  for(const [key,name] of Object.entries(wings))$('#wing-filter').add(new Option(name,key));
  $('#wing-filter').hidden=!!me.wing;
  $('#wing-filter').disabled=!!me.wing;
  $('[data-group=users]').hidden=me.role!=='master';
  const ctx={me,notify,busy,button,show,request,refresh};
  editor=initEditor(ctx);
  people=initPeople(ctx);
  for(const item of document.querySelectorAll('#tabs button')){
    item.onclick=()=>busy(item,async()=>{
      if(!editor.discard())return;
      setGroup(item.dataset.group);
      if(group==='users')await people.accounts();
      else {show('desk');draw();}
    });
  }
  $('#logout').onclick=e=>busy(e.currentTarget,async()=>{
    if(!editor.discard())return;
    await api('logout',{method:'POST'});
    location.replace('/api/studio');
  });
  $('#create').onclick=()=>editor.open({type:group==='events'?'event':group==='learn'?'roadmap':'blog'});
  $('#refresh').onclick=e=>busy(e.currentTarget,()=>refresh());
  for(const selector of ['#finder','#wing-filter','#state-filter'])$(selector).oninput=draw;
  setGroup('all');
  await refresh();
  setInterval(()=>{
    if(!$('#desk').hidden && !$('#entries').contains(document.activeElement))draw();
  },60000);
}
addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
start().catch(error=>notify(error.message,true));
