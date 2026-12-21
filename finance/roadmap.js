(()=>{
const side=document.getElementById('side'),doc=document.getElementById('doc'),menu=document.querySelector('.menu'),toc=document.getElementById('toc'),find=document.getElementById('find'),hits=document.getElementById('hits');
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
const track=p=>p.stages&&p.id!=='careers';
const list=a=>'<ul>'+a.map(x=>'<li>'+x+'</li>').join('')+'</ul>';
function stage(p,s,i){const k=p.id+'-'+(i+1);
 return `<section class="stage" id="${k}"><h2>${track(p)?(i+1)+'. ':''}${esc(s.t)}</h2><p>${esc(s.why)}</p>`+
 (track(p)?'<h3>Learn</h3>':'')+list(s.learn.map(esc))+(s.do?`<h3>Do</h3><p style="margin-top:0">${esc(s.do)}</p>`:'')+
 (s.res&&s.res.length?'<h3>Resources</h3>'+list(s.res.map(([l,u])=>u?`<a href="${u}">${esc(l)}</a>`:esc(l))):'')+'</section>'}
let shown=0;
function render(){
 const h=location.hash.slice(1),id=h.split('-')[0];let n=BOOK.findIndex(p=>p.id===id);if(n<0)n=0;const p=BOOK[n];
 toc.innerHTML=BOOK.map(q=>`<a href="#${q.id}" ${q===p?'aria-current="page"':''}>${esc(q.title)}</a>`+(q===p&&q.stages?'<div class="sub">'+q.stages.map((s,i)=>`<a href="#${q.id}-${i+1}">${esc(s.t)}</a>`).join('')+'</div>':'')).join('');
 const current=Array.from(toc.querySelectorAll('.sub a')).find(link=>link.hash===location.hash);
 if(current)current.setAttribute('aria-current','location');
 const n0=p.stages?p.stages.length:0;
 let b=`<div class="banner ${track(p)?p.id:'plain'}"><h1>${esc(p.title)}</h1><p class="lead">${esc(p.lead)}</p>`+(track(p)?`<nav class="candles" aria-label="Stages">${p.stages.map((s,i)=>`<a href="#${p.id}-${i+1}" title="${esc(s.t)}" aria-label="Stage ${i+1}: ${esc(s.t)}" style="--h:${Math.round(26+(i+(i%2?.5:0))*(58/n0))};--i:${i}">${i+1}</a>`).join('')}</nav>`:'')+'</div>';
 if(p.cards)b+='<p>Choose a wing to see the skills, exercises and resources for each stage.</p><div class="cards">'+BOOK.filter(track).map(q=>`<a class="${q.id}" href="#${q.id}"><strong>${esc(q.title)}</strong><span>${q.stages.length} stages</span><svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 19 19 5M5 5h14v14"/></svg></a>`).join('')+'</div><p>Not sure which one? Try stage 1 of two wings, then come to a 101 session.</p><div class="note">This roadmap is a draft, and the wing coordinators are still reviewing it. It is based on club session plans and guides; the exercises, links and career notes are new. It is for learning and is not investment advice.</div>';
 if(p.note)b+=`<div class="note">${esc(p.note)}</div>`;
 if(p.stages)b+=p.stages.map((s,i)=>stage(p,s,i)).join('');
 const a=BOOK[n-1],z=BOOK[n+1];b+='<div class="pn">'+(a?`<a href="#${a.id}">← ${esc(a.title)}</a>`:'<span></span>')+(z?`<a href="#${z.id}">${esc(z.title)} →</a>`:'')+'</div>';
 doc.innerHTML=b;
 if(track(p)||p.cards){const slot=document.createElement('div');slot.id='wing-library';doc.querySelector('.banner').after(slot);window.dispatchEvent(new Event('club-track'));}document.title=p.title+' | Roadmap | Finance Club, IIT Patna';
 side.classList.remove('open');menu.setAttribute('aria-expanded','false');
 const t=h.includes('-')&&document.getElementById(h);t?t.scrollIntoView():window.scrollTo(0,0);
 if(shown){const f=(t||doc).querySelector('h1,h2');if(f){f.tabIndex=-1;f.focus({preventScroll:true})}}shown=1;
}
const index=BOOK.filter(p=>p.stages).flatMap(p=>p.stages.map((s,i)=>({h:p.id+'-'+(i+1),t:s.t,p:p.title,x:[p.title,s.t,s.why,...s.learn,s.do||'',...(s.res||[]).map(r=>r[0])].join(' ').toLowerCase()})));
find.addEventListener('input',()=>{const q=find.value.trim().toLowerCase();toc.hidden=!!q;
 if(!q){hits.innerHTML='';return}
 const w=q.split(/\s+/),f=index.filter(r=>w.every(t=>r.x.includes(t)));
 hits.innerHTML=f.length?f.map(r=>`<a href="#${r.h}">${esc(r.t)}<small>${esc(r.p)}</small></a>`).join(''):'<p>No stage mentions that. Try a shorter word.</p>'});
side.addEventListener('click',e=>{
 const link=e.target.closest('a');
 if(!link)return;
 find.value='';toc.hidden=false;
 side.classList.remove('open');menu.setAttribute('aria-expanded','false');
 if(link.hash===location.hash){e.preventDefault();render()}
 if(hits.contains(link))requestAnimationFrame(()=>{hits.innerHTML=''});
});
menu.addEventListener('click',()=>menu.setAttribute('aria-expanded',side.classList.toggle('open')));
addEventListener('hashchange',render);render();
})();
