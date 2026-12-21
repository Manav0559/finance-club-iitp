import {api,$,el,date,external,eventState,phase,registrationOpen} from './api.js';

export function showEvent(p){
  const s=p.settings||{},endpoint='posts/'+p.id+'/';
  const form=$('#join'),booking=$('#booking');
  booking.hidden=false;
  const where=$('#where');
  where.textContent=[p.venue,date(p.startsAt,true),s.endsAt?'to '+date(s.endsAt,true):''].filter(Boolean).join(' · ');
  const details=el('div');
  if(s.meeting&&!s.cancelled)details.append(external(s.meeting,'Join online ↗'));
  if(s.teamMax>1){
    $('#team').hidden=false;
    form.elements.team.disabled=form.elements.members.disabled=false;
    form.elements.members.min=s.teamMin;form.elements.members.max=s.teamMax;
    details.append(el('p','Team of '+s.teamMin+'–'+s.teamMax+' · Register once as team lead.'));
  }
  if(p.registrationOpen && !s.cancelled)details.append(el('p','Registration closes '+date(s.closes||p.startsAt,true)));
  where.after(details);
  let joined=false;
  function update(){
    if(!joined){
      $('#status').textContent=eventState(p);
      form.hidden=!registrationOpen(p);
    }
    const collect=s.submit&&!s.cancelled&&!(Date.now()<Date.parse(s.from))&&Date.now()<Date.parse(s.deadline);
    $('#delivery').hidden=!s.submit&&!s.resultsPublished;
    $('#send').hidden=!collect;
    if(s.submit){
      $('#rules').textContent=[s.cancelled?'Cancelled':collect?'Accepting submissions':Date.now()>=Date.parse(s.deadline)?'Submissions closed':'Opens '+date(s.from,true),
        'Deadline '+date(s.deadline,true),s.formats.join(', ').toUpperCase(),
        'Up to '+s.limit+' MiB',s.replace?'Replacements allowed before review and deadline':'One submission per registration'].join(' · ');
    }else $('#rules').textContent='If you submitted work, use your private registration code to check your feedback.';
  }
  update();setInterval(update,20000);
  const code=$('#code'),response=$('#response');
  form.onsubmit=async e=>{
    e.preventDefault();
    const submit=form.querySelector('button');submit.disabled=true;
    $('#result').textContent='Saving your registration…';
    try{
      const data=Object.fromEntries(new FormData(form));
      if(data.members)data.members=Number(data.members);
      const result=await api(endpoint+'register',{method:'POST',data});
      joined=true;form.hidden=true;form.reset();
      $('#status').textContent='You’re registered';
      $('#result').textContent='Your name is on the attendance list.';
      if(result.receipt){
        $('#receipt').hidden=false;
        $('#receipt code').textContent=code.value=result.receipt;
        $('#copy-code').onclick=async()=>{
          try{await navigator.clipboard.writeText(result.receipt);$('#copy-code').textContent='Copied';}
          catch{$('#result').textContent='Select and copy the code below.';}
        };
      }
    }catch(error){$('#result').textContent=error.message;}
    finally{submit.disabled=false;}
  };
  if(s.submit){
    const files=s.formats.filter(f=>f!=='link');
    $('#file-choice').hidden=!files.length;
    $('#url-choice').hidden=!s.formats.includes('link');
    $('#send').elements.work.accept=files.map(f=>'.'+f).join(',');
    $('#guidelines').textContent=s.guidelines||'';
  }
  async function act(button,send=false){
    const receipt=code.value.trim();
    response.replaceChildren();
    if(!receipt){response.textContent='Enter your private code first.';code.focus();return;}
    button.disabled=true;response.textContent=send?'Sending…':'Checking…';
    try{
      if(send){
        const fields=$('#send').elements;
        const file=fields.work.files[0],link=fields.link.value.trim();
        if(!!file===!!link)throw Error('Choose one file or one link.');
        if(file?.size>s.limit*1024*1024)throw Error('File exceeds '+s.limit+' MiB.');
        await api(endpoint+'submit',{method:'POST',receipt,file,data:link?{link}:undefined});
        $('#send').reset();
        response.textContent='Submission received. Keep your private code to check results.';
      }else{
        const r=await api(endpoint+'check',{method:'POST',receipt});
        if(!r.submitted){response.textContent='No work submitted yet.';return;}
        response.replaceChildren(el('strong','Received '+date(r.submittedAt,true)),el('p',r.href||r.filename?.replace(/^entry-/,'')));
        const review=r.review;
        if(review && review.status!=='Pending'){
          response.append(el('h3',review.status),el('p',[review.place?'Rank '+review.place:'',review.score!=null?'Score '+review.score+' / 100':''].filter(Boolean).join(' · ')),el('p',review.feedback));
        }else response.append(el('p','Your result is not available yet.'));
      }
    }catch(error){response.textContent=error.message;}
    finally{button.disabled=false;}
  }
  code.oninput=()=>response.replaceChildren();
  $('#check').onclick=e=>act(e.currentTarget);
  $('#send').onsubmit=e=>{e.preventDefault();act(e.currentTarget.querySelector('button'),true);};
}
