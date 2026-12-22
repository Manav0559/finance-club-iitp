import {$,el,date} from '/api.js';

export function initInbox({request,button,notify,show}){
  const panel=$('#feedback');
  const filters={};
  let current=[];
  async function exportRows(){
    const res=await fetch('/api/admin/feedback/export',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ids:current.map(r=>r.number)})});
    if(!res.ok)throw Error('Export failed. Refresh the inbox and try again.');
    const link=el('a');
    link.href=URL.createObjectURL(await res.blob());
    link.download='club-feedback.xlsx';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  async function load(){
    const {url,enabled,rows,statuses,options}=await request('feedback');
    const heading=el('div',null,'fc-heading'),tools=el('div',null,'fc-row');
    const excel=button('Export Excel',exportRows);
    tools.append(button('Refresh',load),excel);
    heading.append(el('h1','Feedback'),tools);
    const invitation=el('div',null,'fc-pane'),actions=el('div',null,'fc-row');
    const box=el('input');
    box.readOnly=true;
    box.value=url;
    box.setAttribute('aria-label','Private link');
    box.hidden=true;
    async function change(action){
      if(action==='replace'&&!confirm('Replace the invitation? All previous links and QR codes will stop working.'))return;
      await request('feedback/link','POST',{action});
      await load();
    }
    if(enabled){
      const visit=el('a','Open form ↗');
      visit.href=url;
      visit.target='_blank';
      visit.rel='noreferrer';
      actions.append(button('Copy link',async()=>{
        try{await navigator.clipboard.writeText(url);notify('Private review link copied.');}
        catch{box.hidden=false;box.select();notify('Select and copy the invitation below.');}
      },'main'),visit);
    }
    actions.append(button(enabled?'Pause':'Resume',()=>change(enabled?'pause':'resume')),
      button('Replace link',()=>change('replace')));
    invitation.append(el('div',enabled?'Invitation active':'Responses paused','fc-label'),actions,box,
      el('small','Anyone with the complete link can send feedback. Only the master can read it. Replacing the link invalidates old QR codes.'));
    const search=el('input'),bar=el('div',null,'fc-row tools');
    search.type='search';
    search.placeholder='Search reports';
    search.setAttribute('aria-label',search.placeholder);
    search.value=filters.search||'';
    search.oninput=()=>{filters.search=search.value;draw();};
    bar.append(search);
    for(const [key,title,values] of [['status','All statuses',statuses],['page','All pages',options.page],
      ['device','All devices',options.device],['kind','All types',options.kind],['impact','All impacts',options.impact]]){
      const select=el('select');
      select.setAttribute('aria-label','Filter by '+key);
      select.add(new Option(title,''));
      values.forEach(v=>select.add(new Option(v,v)));
      select.value=filters[key]||'';
      select.onchange=()=>{filters[key]=select.value;draw();};
      bar.append(select);
    }
    const stats=el('p'),list=el('div');
    function draw(){
      current=rows.filter(r=>Object.entries(filters).every(([key,value])=>!value||(key==='search'?
        Object.values(r.details).join(' ').toLowerCase().includes(value.trim().toLowerCase()):
        value===(key==='status'?r.status:r.details[key]))));
      excel.disabled=!current.length;
      const avg=key=>(current.reduce((sum,r)=>sum+r.details[key],0)/current.length).toFixed(1);
      stats.textContent=current.length+' of '+rows.length+' reports'+(current.length?
        ' • Page '+avg('rating')+'/5 • Device experience '+avg('experience')+'/5':'');
      list.replaceChildren();
      if(!current.length)list.append(el('p',rows.length?'No reports match these filters.':'Share the invitation with reviewers. New reports will appear here when you refresh.','fc-pane'));
      for(const r of current){
        const d=r.details,card=el('article',null,'fc-pane'),row=el('div',null,'fc-row');
        card.append(el('div','#'+r.number+' · '+r.status+' · '+d.kind+' · '+d.impact,'fc-label'),
          el('h2',[d.page,d.location].filter(Boolean).join(' / ')),
          el('small',[date(r.created,true),d.name||'Anonymous',d.device,d.browser,d.theme].filter(Boolean).join(' · ')),
          el('small','Page '+d.rating+'/5 · Device '+d.experience+'/5'));
        for(const [title,value] of [['Steps',d.steps],['Expected',d.expected],[d.kind==='Bug'?'Actual':'Feedback',d.message]]){
          if(value)card.append(el('strong',title),el('p',value));
        }
        for(const status of statuses.filter(s=>s!==r.status)){
          row.append(button(status==='Resolved'?'Mark resolved':status==='New'?'Reopen':'In progress',async()=>{
            await request('feedback/'+r.number,'PATCH',{status});
            r.status=status;
            draw();
            notify('Report #'+r.number+' updated.');
          }));
        }
        if(r.attached){
          const file=el('a','Download screenshot');
          file.href='/api/admin/feedback/'+r.number+'/image';
          file.download='screenshot-'+r.number+'.jpg';
          row.append(file);
        }
        card.append(row);
        list.append(card);
      }
    }
    panel.replaceChildren(heading,invitation,bar,stats,list);
    draw();
    show('feedback');
  }
  return load;
}
