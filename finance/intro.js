// Introduction drawing: the same 36 blocks become a candlestick chart, a case tree, a product board,
// three posters and, at the end, the club logo. fcIntro(s) draws state s (0 to 5, fractions in between).
(()=>{
const host=document.querySelector('.shape');if(!host)return;
const cv=document.createElement('canvas'),c=cv.getContext('2d');if(!c)return;host.append(cv);
const G=[74,222,128],B=[122,168,255],W=[238,242,251],N=[38,74,190],D=[8,18,49],M=[34,48,98];
const R=(x,y,w,h,col,r=.8,a=0)=>({x:x+w/2,y:y+h/2,w,h,col,r,a}); // x,y is the top left corner
const states=[];
// 0: a loose grid
states.push(Array.from({length:36},(_,i)=>R(11+i%6*14,4+(i/6|0)*14,6,6,M,1.4)));
// 1: twelve candles, each a body and two wicks
{const o=[62,55,58,47,51,40,44,33,36,24,28,14],s=[];
 o.forEach((y,i)=>{const up=i%2==1||i==0,h=up?17:11,x=1+i*8.3,col=up?G:B;s.push(R(x,y,6,h,col,.9),R(x+2.6,y-5,.9,5.4,col,.4),R(x+2.6,y+h-.4,.9,5,col,.4))});states.push(s)}
// 2: a question, three branches, six answers
{const s=[],l=(x,y,w,h)=>s.push(R(x,y,w,h,B,.3)),t=.9;
 l(22,42-t/2,7,t);l(29-t/2,14-t/2,t,56+t);[14,42,70].forEach(y=>{l(29,y-t/2,6,t);l(57,y-t/2,5,t);l(62-t/2,y-7-t/2,t,14+t);l(62,y-7-t/2,6,t);l(62,y+7-t/2,6,t)});
 s.push(R(0,33,23,18,W,2));[14,42,70].forEach(y=>s.push(R(34,y-6,24,12,B,1.6)));
 [7,21,35,49,63,77].forEach(y=>s.push(R(67,y-5,33,10,N,1.6)));[7,21,35,49,63,77].forEach(y=>s.push(R(71,y-.8,18,1.6,W,.8)));
 [14,42,70].forEach(y=>s.push(R(39,y-.8,14,1.6,D,.8)));states.push(s.slice(0,36))}
// 3: a board with three columns of notes
{const s=[],cols=[B,G,W];[0,1,2].forEach(i=>s.push(R(i*34.5,0,31,84,[16,28,66],2.4)));[0,1,2].forEach(i=>s.push(R(i*34.5+4,5,13,2.2,W,1)));
 const n=[[0,0],[0,1],[0,2],[1,0],[1,1],[2,0],[2,1],[1,2],[2,2]];
 n.forEach(([i,j])=>s.push(R(i*34.5+3.5,12+j*23.5,24,20,cols[i],1.2,((i+j)%2?1:-1)*.035)));
 n.forEach(([i,j])=>{const x=i*34.5+7,y=12+j*23.5;s.push(R(x,y+5,14,1.8,D,.8),R(x,y+9.5,9,1.8,D,.8))});
 while(s.length<36)s.push(R((s.length-33)*34.5+22,14.5+(s.length%3)*23.5,3,3,D,1.5));states.push(s)}
// 4: a fan of three posters
{const s=[];[[17,44,-.13,G,D,W],[50,40,.03,W,N,G],[83,45,.15,N,W,G]].forEach(([px,py,a,bg,ink,dot],k)=>{
 const q=(x,y,w,h,col,r)=>{const ca=Math.cos(a),sa=Math.sin(a),cx=x+w/2,cy=y+h/2;s.push({x:px+cx*ca-cy*sa,y:py+cx*sa+cy*ca,w,h,col,r,a})};
 q(-15.5,-32,31,64,bg,1.6);q(-10,-26,20,20,dot,10);q(-5,-21,10,10,ink,5);q(-11.5,2,23,3.4,ink,.6);q(-11.5,7.4,16,3.4,ink,.6);
 for(let i=0;i<6;i++)q(-11.5+i*4,27-[4,7,5,10,8,13][(i+k)%6],2.8,[4,7,5,10,8,13][(i+k)%6],ink,.4);q(-11.5,28.2,23,.9,ink,.3)});states.push(s)}
// 5: the club logo, nine squares of four blocks
{const s=[],u=20.4,x0=9.2,y0=1.2;[[0,0],[1,0],[2,0],[3,0],[0,1],[0,2],[0,3],[2,2.1],[3,2.1]].forEach(([i,j])=>{for(let k=0;k<4;k++)s.push(R(x0+i*u+k%2*u/2,y0+j*u+(k>>1)*u/2,u/2-.55,u/2-.55,W,.5))});states.push(s)}
let cur=5,k=1;
const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2,mix=(a,b,t)=>a+(b-a)*t;
function draw(){
 const s=Math.max(0,Math.min(5,cur)),n=Math.min(4,Math.floor(s)),f=s-n,A=states[n],Z=states[n+1];
 c.setTransform(k,0,0,k,0,0);c.clearRect(0,0,116,100);c.translate(8,8);
 for(let i=0;i<36;i++){const a=A[i],z=Z[i],t=ease(Math.max(0,Math.min(1,f*1.45-i/36*.45))),w=mix(a.w,z.w,t),h=mix(a.h,z.h,t);
  c.save();c.translate(mix(a.x,z.x,t),mix(a.y,z.y,t)-Math.sin(t*Math.PI)*4);c.rotate(mix(a.a,z.a,t)+Math.sin(t*Math.PI)*(i%2?.3:-.3));
  c.fillStyle=`rgb(${a.col.map((v,j)=>mix(v,z.col[j],t)|0)})`;c.beginPath();c.roundRect(-w/2,-h/2,w,h,Math.min(mix(a.r,z.r,t),w/2,h/2));c.fill();c.restore()}}
const size=()=>{const w=host.clientWidth;if(!w)return;k=w/116*Math.min(2,devicePixelRatio||1);cv.width=Math.round(116*k);cv.height=Math.round(100*k);draw()};
window.fcIntro=s=>{if(s!==cur){cur=s;draw()}};
new ResizeObserver(size).observe(host);size();
})();
