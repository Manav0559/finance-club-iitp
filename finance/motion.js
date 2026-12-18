// Scroll motion: GSAP ScrollTrigger + Lenis. Skipped for reduced motion; the page is complete without it.
(()=>{
const root=document.documentElement,$=s=>document.querySelector(s);
if(!window.gsap||!window.ScrollTrigger)return;
gsap.registerPlugin(ScrollTrigger,SplitText);
// Introduction: words light up, phrases fill with their wing's colour, and the drawing changes with them
function intro(){
 const say=$('.intro .say');if(!say)return;
 SplitText.create('.intro .say p',{type:'words',wordsClass:'w',ignore:'.hl',aria:'none'});
 const words=[...say.querySelectorAll('.w,.hl')].filter(w=>!w.parentElement.closest('.w'));
 gsap.matchMedia().add({wide:'(prefers-reduced-motion:no-preference) and (min-width:861px) and (min-height:560px)',slim:'(prefers-reduced-motion:no-preference) and (max-width:860px), (prefers-reduced-motion:no-preference) and (max-height:559.9px)'},m=>{
  const show=s=>window.fcIntro&&fcIntro(s),o={s:0};let at=0,k=0;
  const tl=gsap.timeline({onUpdate:()=>show(o.s),scrollTrigger:m.conditions.wide?{trigger:'.intro',start:'top 45%',end:'bottom bottom',scrub:.5}:{trigger:'.intro .shape',start:'top 70%',end:'top 130px',scrub:.5}});
  words.forEach(w=>{const h=w.matches('.hl')?w:w.querySelector('.hl'),end=/^come/.test(w.textContent);
   tl.fromTo(w,{opacity:.34},{opacity:1,duration:2,ease:'none',immediateRender:true},at);
   if(h){const ink=getComputedStyle(h).getPropertyValue('--ink').trim();tl.fromTo(h,{'--s':'0%',color:'#f1f5ff'},{'--s':'100%',color:ink,duration:3,ease:'none',immediateRender:true},at)}
   if(h||end){tl.to(o,{s:++k,duration:6,ease:'none'},at);at+=h?9:1}else at+=1});
  tl.to({},{duration:6});show(0);
  return()=>show(5)});
}
gsap.matchMedia().add('(prefers-reduced-motion:no-preference)',()=>{
 // Stages of a wing build themselves the first time they are seen
 root.classList.add('anim');
 const seen=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.closest('.panel').classList.add('go');seen.unobserve(e.target)}}),{threshold:.45});
 document.querySelectorAll('.path').forEach(p=>seen.observe(p));
 gsap.to({},{scrollTrigger:{trigger:'.hero',start:'top top',end:'bottom top',scrub:true,onUpdate:t=>window.fcScene&&fcScene.dive(t.progress)}});
 gsap.from('.hero h1,.hero .pitch',{y:40,opacity:0,duration:1.1,ease:'power3.out',stagger:.12,delay:.25});
 document.fonts.ready.then(()=>{
  document.querySelectorAll('.head h2,.intro h2,footer h2').forEach(h=>SplitText.create(h,{type:'lines',mask:'lines',autoSplit:true,onSplit:s=>{s.masks.forEach(m=>{m.style.padding='.1em .35em .14em';m.style.margin='-.1em -.35em -.14em'});return gsap.from(s.lines,{yPercent:115,duration:.95,ease:'power4.out',stagger:.09,scrollTrigger:{trigger:h,start:'top 88%',once:true}})}}));
  intro();ScrollTrigger.refresh()});
 gsap.fromTo('.race .lines',{clipPath:'inset(-5% 100% -5% 0%)'},{clipPath:'inset(-5% 0% -5% 0%)',ease:'none',scrollTrigger:{trigger:'.race',start:'top 78%',end:'bottom 88%',scrub:.5}});
 gsap.from('.race .tag',{opacity:0,x:-14,duration:.4,stagger:.1,scrollTrigger:{trigger:'.race',start:'bottom 92%',toggleActions:'play none none reverse'}});
 gsap.utils.toArray('.iqc figure img').forEach(i=>gsap.fromTo(i,{scale:1.16},{scale:1,ease:'none',scrollTrigger:{trigger:i.closest('figure'),start:'top bottom',end:'center 55%',scrub:true}}));
 gsap.utils.toArray('.wall img').forEach(i=>gsap.fromTo(i,{yPercent:-6,scale:1.14},{yPercent:6,scale:1.14,ease:'none',scrollTrigger:{trigger:i.closest('figure'),start:'top bottom',end:'bottom top',scrub:true}}));
 ScrollTrigger.create({trigger:'footer',start:'top 80%',end:'bottom bottom',onUpdate:s=>window.fcHall&&fcHall.fill(s.progress)});
 gsap.from('.ranks b',{yPercent:60,opacity:0,duration:.8,ease:'power3.out',stagger:.15,scrollTrigger:{trigger:'.ranks ol',start:'top 80%'}});
 gsap.from('.card dd',{innerText:100,snap:{innerText:1},duration:1.4,ease:'power2.out',scrollTrigger:{trigger:'.card',start:'top 75%',once:true}});
});
gsap.matchMedia().add('(prefers-reduced-motion:no-preference) and (min-width:861px) and (min-height:560px)',()=>{
 root.classList.add('fx');
 const lenis=window.fcLenis=new Lenis({autoRaf:false,lerp:.11});
 const raf=t=>lenis.raf(t*1000);lenis.on('scroll',ScrollTrigger.update);gsap.ticker.add(raf);gsap.ticker.lagSmoothing(0);
 const jump=e=>{const a=e.target.closest('a[href^="#"]');if(!a||e.metaKey||e.ctrlKey||e.defaultPrevented)return;const t=$(a.hash);if(!t)return;e.preventDefault();
  history.pushState(null,'',a.hash);t.tabIndex=-1;t.focus({preventScroll:true});lenis.scrollTo(t.getBoundingClientRect().top+scrollY-64,{duration:1.4})};
 document.addEventListener('click',jump);
 // Panels sink back as the next one covers them
 const panels=gsap.utils.toArray('.panel');
 if(matchMedia('(min-height:740px)').matches)panels.slice(0,-1).forEach((p,i)=>gsap.to(p,{scale:.93,ease:'none',scrollTrigger:{trigger:panels[i+1],start:'top bottom',end:'top 64px',scrub:true}}));
 // Each wing arrives with its own edge, which flattens as the panel settles
 panels.forEach(p=>gsap.fromTo(p,{'--k':1},{'--k':0,ease:'none',scrollTrigger:{trigger:p,start:'top bottom',end:'top 22%',scrub:true}}));
 // Guest names light up as they pass the middle of the screen; the photo eases in behind
 gsap.utils.toArray('.names li').forEach(l=>ScrollTrigger.create({trigger:l,start:'top 56%',end:'bottom 56%',toggleClass:{targets:l,className:'lit'}}));
 gsap.fromTo('.shot img',{scale:1.18},{scale:1,ease:'none',scrollTrigger:{trigger:'.guests',start:'top bottom',end:'bottom bottom',scrub:true}});
 // Vittarang moves sideways while the page scrolls down
 const fest=$('.fest'),track=$('.track'),run=()=>Math.max(0,track.scrollWidth-innerWidth);
 const size=()=>{fest.style.height=run()+innerHeight+'px'};size();
 ScrollTrigger.addEventListener('refreshInit',size);
 gsap.to(track,{x:()=>-run(),ease:'none',scrollTrigger:{trigger:fest,start:'top 64px',end:()=>'+='+run(),scrub:true,invalidateOnRefresh:true}});
 const focus=e=>{const r=e.target.getBoundingClientRect();$('.rail').scrollLeft=0;if(r.left<0||r.right>innerWidth){const at=r.left-gsap.getProperty(track,'x');
  lenis.scrollTo(fest.offsetTop-64+Math.min(run(),Math.max(0,at-innerWidth*.2)),{immediate:true})}};
 track.addEventListener('focusin',focus);
 return()=>{root.classList.remove('fx');document.removeEventListener('click',jump);fest.style.height='';track.removeEventListener('focusin',focus);ScrollTrigger.removeEventListener('refreshInit',size);gsap.ticker.remove(raf);lenis.destroy();window.fcLenis=null};
});
})();
