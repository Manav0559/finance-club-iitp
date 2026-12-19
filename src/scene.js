// 3D candlestick market with the club logo rising out of it. Built into finance/scene.js:
//   pnpm exec esbuild src/scene.js --bundle --minify --outfile=finance/scene.js
import {Renderer,Camera,Transform,Program,Mesh,Box,Vec3} from 'ogl';
import {hall} from './hall.js';
const host=document.getElementById('scene'),root=document.documentElement;
const still=matchMedia('(prefers-reduced-motion:reduce)').matches;
const vertex=`
precision highp float;
attribute vec3 position,normal;attribute vec4 cell;
uniform mat4 viewMatrix,projectionMatrix;uniform float uTime,uIntro,uDive,uWick;uniform vec3 uMouse;
varying vec3 vN;varying float vY,vLogo,vUp,vDist,vTop,vGlow;
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float market(vec2 p,float t){return noise(p*.16+vec2(t*.22,t*.1))*3.4+noise(p*.5+vec2(-t*.3,t*.2))*1.3;}
void main(){
 vec2 p=cell.xy;float L=cell.z;
 float m=market(p,uTime),d=m-market(p,uTime-.35);
 float near=exp(-dot(p-uMouse.xy,p-uMouse.xy)*.045)*uMouse.z;
 float calm=smoothstep(8.,17.,max(abs(p.x),abs(p.y)));
 float base=.25+m*mix(.2,1.,calm)+near*2.6;
 float logoH=4.5+sin(uTime*.9+p.x*.35+p.y*.25)*.24+sin(uTime*(1.+cell.w)+cell.w*30.)*.18+near*1.4;
 float h=mix(base,logoH,L*(1.-uDive*.35));
 float wait=length(p)*.018;float grow=smoothstep(wait,wait+.45,uIntro);
 h*=grow;
 vec3 q=position;float w=mix(.78,.94,L);
 float wick=(.1+cell.w*.9)*(1.-L)*grow;
 if(uWick>.5){q.xz*=.09;q.y=(q.y+.5)*(h+wick);}else{q.xz*=w;q.y=(q.y+.5)*h;}
 vTop=step(.9,normal.y);vY=q.y/max(h,.001);vN=normal;vLogo=L;vUp=smoothstep(-.12,.12,d);vGlow=near;
 vec4 mv=viewMatrix*vec4(q.x+p.x,q.y,q.z+p.y,1.);vDist=-mv.z;gl_Position=projectionMatrix*mv;
}`;
const fragment=`
precision highp float;varying vec3 vN;varying float vY,vLogo,vUp,vDist,vTop,vGlow;uniform float uFogA,uFogB,uLight;
void main(){
 vec3 green=vec3(.18,.96,.78),blue=vec3(.17,.43,.96),bg=mix(vec3(.02,.047,.095),vec3(.96,.978,.99),uLight);
 vec3 tint=mix(blue,green,vUp);
 float side=.35+.65*max(dot(vN,normalize(vec3(-.55,.2,.8))),0.);
 vec3 body=mix(tint*.05,tint*.62,vY*vY)*side;
 vec3 c=mix(body,tint*.91,vTop); c=mix(c,mix(bg,tint,.3+vY*.42),uLight);
 vec3 ls=mix(vec3(.05,.09,.25),vec3(.58,.85,1.),vY)*side;
 ls=mix(ls,vec3(.15,.62,.57)*vY,uLight);
 c=mix(c,mix(ls,mix(vec3(.94,1.,1.),vec3(.035,.19,.32),uLight),vTop),vLogo);
 c+=tint*vGlow*.22;
 c=mix(c,bg,smoothstep(uFogA,uFogB,vDist)*(1.-vLogo*.7));
 gl_FragColor=vec4(c,1.);
}`;
function start(){
 const renderer=new Renderer({dpr:Math.min(devicePixelRatio||1,innerWidth<700?1.5:2),antialias:true,powerPreference:'high-performance'});
 const gl=renderer.gl;gl.clearColor(.008,.024,.09,1);host.append(gl.canvas);
 const camera=new Camera(gl,{fov:34,near:.1,far:160}),scene=new Transform();
 const W=76,D=64,cell=new Float32Array(W*D*4);let k=0;
 // Logo blocks, read off assets/logo.svg on a 16 by 16 grid
 const logo=(x,z)=>(x>=0&&x<4&&z>=0&&z<16)||(z>=0&&z<4&&x>=0&&x<16)||(x>=8&&x<16&&z>=8&&z<12);
 for(let x=0;x<W;x++)for(let z=0;z<D;z++){const lx=x-W/2+8,lz=z-D/2+8+6;cell.set([x-W/2+.5,z-D/2+6.5,logo(lx,lz)?1:0,Math.random()],k);k+=4}
 const uniforms={uTime:{value:3},uIntro:{value:still?1.6:.6},uLight:{value:0},uDive:{value:0},uMouse:{value:new Vec3(0,0,0)},uFogA:{value:34},uFogB:{value:74}};
 const make=w=>{const program=new Program(gl,{vertex,fragment,uniforms:{...uniforms,uWick:{value:w}}});
  const g=new Box(gl,{attributes:{cell:{instanced:1,size:4,data:cell}}});const m=new Mesh(gl,{geometry:g,program,frustumCulled:false});m.setParent(scene)};
 make(0);make(1);
 let phone=false;
 const size=()=>{const w=host.clientWidth,h=host.clientHeight;phone=w/h<1.42;renderer.setSize(w,h);camera.perspective({aspect:w/h});if(still||root.classList.contains("paused"))draw()};
 const ptr={x:0,y:0,on:0},sm={x:0,y:0,on:0,gx:0,gz:0},v=new Vec3();
 addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;const r=host.getBoundingClientRect();ptr.x=(e.clientX-r.left)/r.width*2-1;ptr.y=1-(e.clientY-r.top)/r.height*2;ptr.on=Math.abs(ptr.y)<1?1:0},{passive:true});
 let tap;host.parentElement.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch')return;const r=host.getBoundingClientRect();ptr.x=(e.clientX-r.left)/r.width*2-1;ptr.y=1-(e.clientY-r.top)/r.height*2;ptr.on=1;clearTimeout(tap);tap=setTimeout(()=>{ptr.on=0},1400)},{passive:true});
 const mix=(a,b,t)=>a+(b-a)*t;
 function draw(){
  const s=uniforms.uDive.value,e=s*s*(3-2*s);
  const from=phone?[-23,39,46]:[-19,31,37],look=[0,3,0];
  camera.position.set(mix(from[0],2,e)+sm.x*2.2,mix(from[1],5.5,e)+sm.y*1.2,mix(from[2],19,e));
  camera.lookAt([mix(look[0],2,e),mix(look[1],3.5,e),mix(look[2],-12,e)]);
  uniforms.uFogA.value=phone?54:39;uniforms.uFogB.value=phone?82:67;
  uniforms.uLight.value=root.dataset.theme==="light"?1:0;
  if(uniforms.uLight.value)gl.clearColor(.96,.978,.99,1);else gl.clearColor(.02,.047,.095,1);
  renderer.render({scene,camera});
 }
 size();new ResizeObserver(size).observe(host);
 new MutationObserver(draw).observe(root,{attributes:true,attributeFilter:["data-theme"]});
 if(still)return;
 let on=true,last=performance.now(),slow=0,frames=0;
 const loop=now=>{
  if(!on)return;requestAnimationFrame(loop);
  if(root.classList.contains("paused"))return;
  const dt=Math.min((now-last)/1000,.05),raw=now-last;last=now;
  if(frames<150){frames++;if(frames>30&&raw>30)slow++;if(slow>45&&renderer.dpr>1){renderer.dpr=1;size();slow=-1e9}}
  uniforms.uTime.value+=dt;uniforms.uIntro.value=Math.min(1.6,uniforms.uIntro.value+dt*1.8);
  const f=1-Math.exp(-dt*5);sm.x+=(ptr.x-sm.x)*f;sm.y+=(ptr.y-sm.y)*f;sm.on+=(ptr.on-sm.on)*f;
  v.set(ptr.x,ptr.y,.5);camera.unproject(v);const c=camera.position,t=(2-c.y)/(v.y-c.y);
  if(t>0&&t<1e4){const gx=c.x+(v.x-c.x)*t,gz=c.z+(v.z-c.z)*t;if(Math.abs(gx)<60&&Math.abs(gz)<60){sm.gx+=(gx-sm.gx)*f;sm.gz+=(gz-sm.gz)*f}}
  uniforms.uMouse.value.set(sm.gx,sm.gz,sm.on);draw();
 };
 new IntersectionObserver(e=>{const now=e[0].isIntersecting;if(now&&!on){on=true;last=performance.now();requestAnimationFrame(loop)}else on=now}).observe(host);
 requestAnimationFrame(loop);
 window.fcScene={dive:p=>{uniforms.uDive.value=p}};
 gl.canvas.addEventListener('webglcontextlost',()=>{on=false;root.classList.add('no-gl')});
}
try{start()}catch(e){root.classList.add('no-gl','no-hall')}
// The closing hall starts only when the reader gets near the end of the page
const end=document.getElementById('hall');
if(end)new IntersectionObserver((e,o)=>{if(e[0].isIntersecting){o.disconnect();try{hall(end,still)}catch(x){root.classList.add('no-hall')}}},{rootMargin:'1400px 0px'}).observe(end.parentElement);
