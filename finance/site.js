// Club page extras: wing stages, motion switch, photo viewer. The page reads fine without this file.
(()=>{
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
document.documentElement.classList.add('has-js');

// Wing stages. Names come from roadmap-data.js; each wing has its own layout:
// rising candles, a case tree, a board of notes and a fan of posters.
const LAY={consulting:['Learn the basics','Solve the case','Tell the story'],product:['Understand','Decide','Deliver']};
const ART=['<circle cx="50" cy="50" r="38"/><circle cx="50" cy="50" r="24"/><circle cx="50" cy="50" r="9" class="f"/><path d="M56 44 88 12M76 12h12v12"/>',
 '<path d="M14 76 38 20 62 76M23 57h30"/><circle cx="76" cy="62" r="13"/><path d="M89 48v28"/><path d="M8 88h84" stroke-dasharray="3 4"/>',
 '<path d="M18 42v18l14 2 36 18V20L32 40z"/><path d="M32 62l6 22h10l-5-17M78 36q9 14 0 28M86 28q14 22 0 44"/>',
 '<path d="M30 14h54v54"/><path d="M22 23h53v53"/><rect x="12" y="32" width="54" height="54"/><path d="M18 78 34 56 45 69 52 61 61 78z" class="f"/>'];
$$('.path').forEach(el=>{
 const p=BOOK.find(b=>b.id===el.dataset.wing);if(!p)return;
 const mk=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x)e.textContent=x;return e};
 const items=p.stages.map((s,i)=>{const li=mk('li','st'),a=mk('a');li.style.setProperty('--i',i);a.href='roadmap.html#'+p.id+'-'+(i+1);
  const n=mk('b','',String(i+1)),t=mk('span','',s.t);a.append(n,' ',t);
  if(p.id==='marketing')n.insertAdjacentHTML('afterend','<svg viewBox="0 0 100 100" aria-hidden="true">'+(ART[i]||ART[0])+'</svg>');
  li.append(a);return li});
 const ol=mk('ol',LAY[p.id]?'groups':'flat'),names=LAY[p.id];
 if(names){const per=Math.ceil(items.length/names.length);
  names.forEach((n,g)=>{const li=mk('li','group'),sub=mk('ol');li.style.setProperty('--g',g);sub.start=g*per+1;sub.append(...items.slice(g*per,(g+1)*per));li.append(mk('h4','',n),sub);ol.append(li)})}
 else ol.append(...items);
 if(p.id==='consulting'){const t=mk('div','tree');t.append(mk('p','root','How do you crack a case?'));
  t.insertAdjacentHTML('beforeend','<svg class="lines" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true">'+[10,30,50].map((y,g)=>`<path d="M23 30C28 30 26 ${y} 31 ${y}"/>`+[-5,5].map(k=>`<path d="M54 ${y}C59 ${y} 57 ${y+k} 62 ${y+k}"/>`).join('')).join('')+'</svg>');
  t.append(ol);el.append(t)}
 else el.append(ol)});
// On phones each wing folds into a bar that opens with a tap
const panels=$$('.panel'),narrow=matchMedia('(max-width:860px)');
const fold=()=>panels.forEach(p=>{const h=p.querySelector('h3'),b=h.querySelector('button');
 if(narrow.matches&&!b){const n=document.createElement('button');n.type='button';n.textContent=h.textContent;n.setAttribute('aria-expanded','false');h.replaceChildren(n);p.classList.add('shut');
  n.addEventListener('click',()=>{const shut=p.classList.toggle('shut');n.setAttribute('aria-expanded',String(!shut));window.ScrollTrigger&&ScrollTrigger.refresh()})}
 else if(!narrow.matches&&b){h.textContent=b.textContent;p.classList.remove('shut')}});
fold();narrow.addEventListener('change',()=>{fold();window.ScrollTrigger&&ScrollTrigger.refresh()});
const openWing=()=>{const p=panels.find(p=>'#'+p.id===location.hash);if(p&&p.classList.contains('shut'))p.querySelector('h3 button').click()};
openWing();addEventListener('hashchange',openWing);
const root=document.documentElement;
// Photo viewer (PhotoSwipe)
if(window.PhotoSwipeLightbox){
 const box=new PhotoSwipeLightbox({gallery:'main',children:'a.zoom',pswpModule:PhotoSwipe,bgOpacity:.94,padding:{top:56,bottom:64,left:12,right:12},showHideAnimationType:(matchMedia('(prefers-reduced-motion:reduce)').matches)?'none':'zoom'});
 box.on('uiRegister',()=>box.pswp.ui.registerElement({name:'caption',order:9,isButton:false,appendTo:'root',onInit:(el,pswp)=>pswp.on('change',()=>{el.textContent=pswp.currSlide.data.element.dataset.caption})}));
 box.on('beforeOpen',()=>window.fcLenis&&fcLenis.stop());box.on('destroy',()=>window.fcLenis&&fcLenis.start());
 box.init();
}
})();

// Independently bobbing glass cubes; keep the reduced-motion composition still.
(() => {
  const field = document.querySelector('.cubes');
  const pause = document.getElementById('pause-scene');
  if (!field || !pause) return;
  const positions = [[52,23,31],[87,15,19],[92,64,35],[59,79,18],[47,59,13],[78,84,10],[63,11,12]];
  const mobile = matchMedia('(max-width:740px)');
  function layout() {
    const points = mobile.matches ? [[13,20,18],[69,12,10],[84,70,22],[12,75,10]] : positions;
    field.replaceChildren(...points.map(([x,y,size], i) => {
      const cube = document.createElement('div');
      cube.className = 'cube';
      cube.style.cssText = '--x:'+x+'%;--y:'+y+'%;--size:'+size+'px;--time:'+(6+i*.8)+'s;--offset:-'+(i*3.5)+'s;--tint:var('+(i%2?'--blue':'--green')+')';
      for (let face = 0; face < 6; face++) cube.append(document.createElement('i'));
      return cube;
    }));
  }
  layout();
  mobile.addEventListener('change', layout);
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  pause.hidden = false;
  pause.addEventListener('click', () => {
    const paused = document.documentElement.classList.toggle('paused');
    pause.setAttribute('aria-label', paused ? 'Resume animation' : 'Pause animation');
    pause.querySelector('path').setAttribute('d', paused ? 'M6 3v18l14-9z' : 'M6 4h4v16H6zM14 4h4v16h-4z');
  });
})();
