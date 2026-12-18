// Closing scene: a lecture hall made of candlesticks. The club logo is on the screen and the seats light up as the footer scrolls in.
import {Renderer,Camera,Transform,Program,Mesh,Box,Vec3} from 'ogl';
const vertex=`
precision highp float;
attribute vec3 position,normal;attribute vec4 cell;
uniform mat4 viewMatrix,projectionMatrix;uniform float uTime,uFill,uWick;uniform vec3 uMouse;
varying vec3 vN;varying float vY,vLogo,vLit,vDist,vTop,vNear;
void main(){
 vec3 q=position,w;vec3 n=normal;float logo=step(cell.z,-.5);
 if(logo>.5){w=vec3(cell.x,cell.y,-6.)+q*vec3(.6,.6,.5+.35*sin(uTime*.8+cell.x*.6+cell.y*.4))*(1.-uWick);vLit=0.;vNear=0.;vY=1.;vTop=step(.9,n.z);}
 else{
  float a=cell.y,r=cell.x;vec2 c=vec2(sin(a),cos(a))*r;
  float on=smoothstep(cell.w,cell.w+.06,uFill);
  float near=exp(-dot(c-uMouse.xy,c-uMouse.xy)*.16)*uMouse.z;
  float seat=.5+on*(1.+.3*sin(uTime*1.3+cell.w*40.))+near*1.7;
  float h=cell.z+seat;vec2 s=vec2(.5,.5);
  if(uWick>.5){s*=.1;h+=(.5+cell.w*1.1)*max(on,near);}
  q.xz*=s*2.*.7;q.y=(q.y+.5)*h;
  mat2 R=mat2(cos(a),-sin(a),sin(a),cos(a));q.xz=R*q.xz;n.xz=R*n.xz;
  w=vec3(c.x+q.x,q.y,c.y+q.z);vLit=max(on,near);vNear=near;vY=clamp((q.y-cell.z)/seat,0.,1.);vTop=step(.9,n.y);
 }
 vN=n;vLogo=logo;vec4 mv=viewMatrix*vec4(w,1.);vDist=length(w.xz);gl_Position=projectionMatrix*mv;
}`;
const fragment=`
precision highp float;varying vec3 vN;varying float vY,vLogo,vLit,vDist,vTop,vNear;
void main(){
 vec3 green=vec3(.29,.87,.5),blue=vec3(.22,.36,.8),bg=vec3(.008,.024,.09);
 vec3 tint=mix(blue*.5,green,vLit);
 float side=.4+.6*max(dot(vN,normalize(vec3(-.3,.3,-.9))),0.);
 vec3 c=mix(bg+tint*.5*vY*vY*side,tint,vTop*mix(.55,1.,vLit));
 float glow=exp(-vDist*.075);c+=vec3(.35,.45,.8)*glow*.35*(vTop*.7+side*.3);
 c+=green*vNear*.15;
 c=mix(c,bg,smoothstep(22.,38.,vDist)*.8);
 c=mix(c,mix(vec3(.45,.55,.9),vec3(.96,.98,1.),vTop),vLogo);
 gl_FragColor=vec4(c,1.);
}`;
export function hall(host,still){
 const root=document.documentElement;
 const renderer=new Renderer({dpr:Math.min(devicePixelRatio||1,innerWidth<700?1.5:1.75),antialias:true});
 const gl=renderer.gl;gl.clearColor(.008,.024,.09,1);host.append(gl.canvas);
 const camera=new Camera(gl,{fov:34,near:.5,far:160}),scene=new Transform(),list=[];
 for(let i=0;i<15;i++){const r=10.5+i*1.7,n=Math.floor(r*2.25/1.12),tier=.1+i*.4;
  for(let j=0;j<n;j++){const a=(j-(n-1)/2)*1.12/r;if(Math.abs(Math.abs(a)-.36)<.62/r)continue;list.push(r,a,tier,Math.random()*.86+.04)}}
 const on=(x,y)=>x<4||y>=12||(x>=8&&y>=4&&y<8);
 for(let x=0;x<16;x++)for(let y=0;y<16;y++)if(on(x,y))list.push((x-7.5)*.62,(y-7.5)*.62+5.9,-1,0);
 const cell=new Float32Array(list),u={uTime:{value:2},uFill:{value:still?.6:0},uMouse:{value:new Vec3()}};
 [0,1].forEach(k=>{const program=new Program(gl,{vertex,fragment,uniforms:{...u,uWick:{value:k}}});
  new Mesh(gl,{geometry:new Box(gl,{attributes:{cell:{instanced:1,size:4,data:cell}}}),program,frustumCulled:false}).setParent(scene)});
 const ptr={x:0,y:0,on:0},sm={x:0,y:0,on:0,gx:0,gz:20},v=new Vec3();let goal=still?.6:0,live=!still,last=0;
 const draw=()=>{const s=u.uFill.value,ph=host.clientWidth/host.clientHeight<1.15;
  camera.position.set(sm.x*3,(ph?24:19)-s*4+sm.y,(ph?66:54)-s*5);camera.lookAt([0,ph?3:-.9,0]);renderer.render({scene,camera})};
 const size=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.perspective({aspect:w/h});draw()};
 size();new ResizeObserver(size).observe(host);
 if(still)return;
 host.parentElement.addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;const r=host.getBoundingClientRect();ptr.x=(e.clientX-r.left)/r.width*2-1;ptr.y=1-(e.clientY-r.top)/r.height*2;ptr.on=1},{passive:true});
 host.parentElement.addEventListener('pointerleave',()=>{ptr.on=0});
 const loop=now=>{if(!live)return;requestAnimationFrame(loop);const dt=Math.min((now-last)/1000,.05),f=1-Math.exp(-dt*5);last=now;
  u.uTime.value+=dt;u.uFill.value+=(goal-u.uFill.value)*(1-Math.exp(-dt*3));for(const k of ['x','y','on'])sm[k]+=(ptr[k]-sm[k])*f;
  v.set(ptr.x,ptr.y,.5);camera.unproject(v);const c=camera.position,t=(5-c.y)/(v.y-c.y);
  if(t>0&&t<1e4){sm.gx+=(c.x+(v.x-c.x)*t-sm.gx)*f;sm.gz+=(c.z+(v.z-c.z)*t-sm.gz)*f}
  u.uMouse.value.set(sm.gx,sm.gz,sm.on);draw()};
 new IntersectionObserver(e=>{const now=e[0].isIntersecting;if(now&&!live||now&&!last){live=true;last=performance.now();requestAnimationFrame(loop)}else if(!now)live=false}).observe(host);
 if(!window.ScrollTrigger)goal=.6;
 window.fcHall={fill:p=>{goal=p*.66}};
 gl.canvas.addEventListener('webglcontextlost',()=>{live=false;root.classList.add('no-hall')});
}
