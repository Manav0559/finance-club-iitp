import {api,card,studyTypes,el,phase,wings} from './api.js';

let items=[];
function refresh(){
  const slot=document.querySelector('#wing-library');
  if(!slot)return;
  slot.replaceChildren();
  const wing=location.hash.slice(1).split('-')[0];
  const isWing=wing!=='club'&&Object.hasOwn(wings,wing);
  const rows=items.filter(p=>!isWing||p.wing===wing||p.wing==='club');
  const resources=rows.filter(p=>studyTypes.includes(p.type)).sort((a,b)=>a.settings.order-b.settings.order);
  const events=rows.filter(p=>p.type==='event'&&['Upcoming','Running'].includes(phase(p))).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt));
  for(const [label,list] of [['Roadmaps & study materials',resources],['Workshops, meetings & events',events]]){
    if(!list.length)continue;
    const grid=el('div',null,'fc-grid');
    grid.append(...list.map(card));
    slot.append(el('h2',label),grid);
  }
}
addEventListener('club-track',refresh);
api('posts').then(({posts})=>{items=posts;refresh();}).catch(()=>{
  // The original learning stages remain available while the API wakes.
});
