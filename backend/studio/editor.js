import {$,formats,kinds,wings,studyTypes,el,story} from '/api.js';

const dates=['startsAt','endsAt','opens','closes','from','deadline'];
const inputs=['type','wing','author','title','summary','body','link','startsAt','capacity','venue','registrationOpen'];
const eventOptions=['kind','mode','meeting','contact','eligibility','cancelled','teamMin','teamMax','guidelines',
  'submit','replace','limit','resultsPublished','resultsLink','announcement',...dates.slice(1)];
const learning=['level','prerequisites','duration','order'];
const ist=time=>new Date(Date.parse(time)+330*60000).toISOString().slice(0,16);

export function initEditor({me,button,show,request,refresh,busy}){
  const form=$('#edit'), fields=form.elements;
  let editing,dirty=false;
  const touch=()=>{dirty=true;};
  form.oninput=touch;
  window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true;}};
  function discard(){
    if(dirty&&!confirm('Discard unsaved changes?'))return false;
    dirty=false;
    return true;
  }
  for(const [key,name] of Object.entries(kinds))fields.type.add(new Option(name,key));
  for(const [key,name] of Object.entries(wings)){
    if(me.role==='master'||me.grants[key]==='edit')fields.wing.add(new Option(name,key));
  }
  for(const fmt of formats){
    const label=el('label',null,'fc-check'),box=el('input');
    box.type='checkbox';box.value=fmt;box.defaultChecked=fmt==='pdf';
    label.append(box,fmt.toUpperCase());$('#formats').append(label);
  }
  function toggle(selector,on){
    const box=$(selector);
    box.hidden=!on;
    for(const field of box.querySelectorAll('input,select,textarea,button'))field.disabled=!on;
  }
  function update(){
    const event=fields.type.value==='event',study=studyTypes.includes(fields.type.value);
    toggle('#event',event);
    toggle('#learning',study);
    toggle('#step-box',study||event);
    toggle('#meeting',event&&fields.mode.value!=='In person');
    toggle('#submission-options',event&&fields.submit.checked);
    fields.venue.required=event&&fields.mode.value!=='Online';
    fields.venue.closest('label').hidden=event&&fields.mode.value==='Online';
    fields.announcement.required=event&&fields.resultsPublished.checked;
    for(const key of ['teamMin','teamMax'])fields[key].disabled=!event||!!editing?.registrationCount;
    $('#step-label').textContent=event?'Rounds & programme':'Lessons & resources';
  }
  for(const name of ['type','mode','submit','resultsPublished'])fields[name].onchange=update;
  fields.startsAt.oninput=()=>{
    if(!fields.endsAt.value&&fields.startsAt.value)fields.endsAt.value=ist(new Date(Date.parse(fields.startsAt.value+'+05:30')+3600000).toISOString());
  };
  function step(row={}){
    const box=el('div',null,'lesson block');
    box.innerHTML='<label>Step title<input maxlength="160" required></label><label>Description or schedule<textarea maxlength="2000" rows="2"></textarea></label><label>Resource link<input type="url" pattern="https://.+" placeholder="https://"></label>';
    const [title,description,link]=box.querySelectorAll('input,textarea');
    title.value=row.title||'';description.value=row.description||'';link.value=row.link||'';
    const actions=el('div',null,'fc-row');
    actions.append(button('Move up',()=>{box.previousElementSibling?.before(box);touch();}),
      button('Move down',()=>{box.nextElementSibling?.after(box);touch();}),
      button('Remove',()=>{box.remove();touch();},'fc-danger'));
    box.append(actions);
    $('#steps').append(box);
  }
  $('#add-step').onclick=()=>{step();touch();$('#steps .lesson:last-child input').focus();};
  function fileField(slot,name){
    const area=$('#'+slot+'-upload');
    area.className='block';
    const label=el('label',slot==='results'?'Results file (optional)':'Material, brief or report (optional)');
    const field=el('input');
    field.id=slot+'-file';field.type='file';
    field.accept=formats.filter(f=>f!=='link').map(f=>'.'+f).join(',');
    label.append(field,el('small','Up to 10 MiB · '+field.accept.replaceAll(',',' ')));
    area.replaceChildren(label);
    if(name){
      const remove=el('label',null,'fc-check'),box=el('input');
      box.id=slot+'-remove';box.type='checkbox';
      remove.append(box,'Move '+name.replace(/^entry-/,'')+' to trash for 14 days');area.append(remove);
    }
  }
  function open(p={},duplicate=false){
    form.reset();
    editing=duplicate?null:(p.id?p:null);
    const s=p.settings||{};
    fields.wing.disabled=me.role!=='master'&&(!!editing||fields.wing.options.length===1);
    const values={...p,...s,wing:p.wing||fields.wing.options[0]?.value};
    for(const key of [...inputs,...eventOptions,...learning]){
      const value=values[key];
      if(value==null)continue;
      if(fields[key].type==='checkbox')fields[key].checked=value;
      else fields[key].value=dates.includes(key)?ist(value):value;
    }
    if(p.startsAt&&!s.endsAt)fields.endsAt.value=ist(new Date(Date.parse(p.startsAt)+3600000).toISOString());
    if(duplicate){
      fields.title.value=('Copy of '+p.title).slice(0,160);
      fields.registrationOpen.checked=fields.resultsPublished.checked=fields.cancelled.checked=false;
      fields.resultsLink.value=fields.announcement.value='';
    }
    fields.type.disabled=!!editing?.registrationCount;
    for(const box of document.querySelectorAll('#formats input'))box.checked=(s.formats?.length?s.formats:['pdf']).includes(box.value);
    $('#steps').replaceChildren();
    for(const row of s.steps||[])step(row);
    for(const slot of ['resource','results'])fileField(slot,editing?.files?.[slot]);
    $('#editor-title').textContent=editing?.hidden?'Edit hidden entry':editing?'Edit entry':duplicate?'Duplicate entry':'New entry';
    $('#publish').textContent=editing?.published?'Save changes':'Publish';
    $('#draft').textContent=editing?.published?'Move to drafts':'Save draft';
    update();dirty=false;show('editor');
  }
  function value(name){
    const input=fields[name];
    if(input.type==='checkbox')return input.checked;
    if(input.type==='number')return input.valueAsNumber;
    if(dates.includes(name))return input.value?new Date(input.value+'+05:30').toISOString():null;
    return input.value.trim();
  }
  function read(){
    const data=Object.fromEntries(inputs.map(name=>[name,value(name)]));
    if(editing)data.updatedAt=editing.updatedAt;
    const options=data.type==='event'?eventOptions:studyTypes.includes(data.type)?learning:[];
    const s=data.settings=Object.fromEntries(options.map(name=>[name,value(name)]));
    if(data.type==='event'){
      if(s.mode==='Online')data.venue='Online';
      s.formats=Array.from(document.querySelectorAll('#formats input:checked'),b=>b.value);
    }
    if(options.length)s.steps=Array.from(document.querySelectorAll('#steps .lesson'),box=>{
      const [title,description,link]=Array.from(box.querySelectorAll('input,textarea'),field=>field.value.trim());
      return {title,description,link};
    });
    return data;
  }
  $('#preview').onclick=()=>{
    if(!form.reportValidity())return;
    const p={createdAt:new Date(),...read()};
    const article=story(p);
    if(p.startsAt)article.append(el('p',p.venue+' · '+p.capacity+' slots · '+(p.registrationOpen?'Registration enabled':'Registration closed')));
    $('#sample').replaceChildren(article);$('#proof').showModal();
  };
  $('#cancel').onclick=()=>{if(discard())show('desk');};
  form.onsubmit=e=>{
    e.preventDefault();
    const data=read(),publish=e.submitter?.value==='publish';
    if(!publish&&editing?.published&&!confirm('Move this entry to drafts and hide it from visitors?'))return;
    busy(e.submitter||$('#publish'),async()=>{
      const uploads=[];
      for(const slot of data.type==='event'?['resource','results']:['resource']){
        const file=$('#'+slot+'-file').files[0];
        if(file?.size>10*1024*1024)throw Error('Files can be at most 10 MiB.');
        if(file||$('#'+slot+'-remove')?.checked)uploads.push({slot,file});
      }
      $('#panes').inert=true;$('#rail').inert=true;$('#logout').disabled=true;
      try{
        // With file changes, stage privately before releasing the new content.
        const first=await request('posts'+(editing?'/'+editing.id:''),editing?'PUT':'POST',
          {...data,published:publish&&!uploads.length});
        editing=first.post;
        if(uploads.length){
          try{
            for(const {slot,file} of uploads)
              await request('posts/'+editing.id+'/files/'+slot,file?'PUT':'DELETE',undefined,file);
            if(publish)editing=(await request('posts/'+editing.id,'PUT',{...data,updatedAt:editing.updatedAt,published:true})).post;
          }catch(error){
            throw Error('Saved as a private draft. '+error.message+' Correct the file and save again.');
          }
        }
        dirty=false;
        await refresh(editing.hidden?'Saved. This entry is still hidden.':publish?'Published.':'Draft saved.',editing);
      }finally{$('#panes').inert=false;$('#rail').inert=false;$('#logout').disabled=false;}
    });
  };
  return {open,discard};
}
