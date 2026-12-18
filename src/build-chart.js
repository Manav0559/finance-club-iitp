// Draws the Quant League chart into finance/index.html from src/quant-league-2024q4.txt (cumulative return by day of all 27 teams,
// read from https://www.quantconnect.com/league/2024-q4/ on 18 Dec 2026; each pair = base36 of (return%+50)*10, 1 Oct to 31 Dec 2024).
const fs=require('fs'),path=require('path');
const T=fs.readFileSync(path.join(__dirname,'quant-league-2024q4.txt'),'utf8').trim().split('\n').map(l=>{const [n,s]=l.split('|');return{n,d:s.match(/../g).map(p=>parseInt(p,36)/10-50)}});
if(T.length!==27||T.some(t=>t.d.length!==92)||Math.abs(T[0].d[91]-50.6)>.1||Math.abs(T[1].d[91]-30)>.1)throw Error('data check failed '+T.map(t=>t.d.length+':'+t.d.at(-1).toFixed(1)));
const W=1000,H=500,top=80,bot=-32,x=i=>+(i/91*W).toFixed(1),y=v=>+((top-v)/(top-bot)*H).toFixed(1),pc=v=>((top-v)/(top-bot)*100).toFixed(2)+'%';
const pts=t=>t.d.map((v,i)=>x(i)+','+y(v)).join(' ');
const low=Math.min(...T.flatMap(t=>t.d));console.log('lowest',low.toFixed(1));
const html=`<div class="race"><div class="plot"><div class="grid" aria-hidden="true">${[75,50,25,0,-25].map(v=>`<span style="top:${pc(v)}">${v>0?'+':v<0?'\u2212':''}${Math.abs(v)}%</span>`).join('')}</div>
<div class="lines" role="img" aria-label="Returns of all 27 teams from October to December 2024. The IIT Patna Finance Club pulls ahead in November, peaks near 75 per cent and finishes first at 50.63 per cent. RIT Tigers finish second at 30.04 per cent."><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><g class="rest">${T.slice(2).map(t=>`<polyline points="${pts(t)}"/>`).join('')}</g><polyline class="second" points="${pts(T[1])}"/><polygon class="fill" points="0,${y(0)} ${pts(T[0])} ${W},${y(0)}"/><polyline class="ours" points="${pts(T[0])}"/></svg></div>
<p class="tag us" style="top:${pc(T[0].d[91])}"><b>+50.63%</b> Finance Club, IIT Patna</p><p class="tag rit" style="top:${pc(T[1].d[91])}"><b>+30.04%</b> RIT Tigers</p></div>
<div class="months" aria-hidden="true"><span>October</span><span>November</span><span>December 2024</span></div></div>`;
const f=path.join(__dirname,'../finance/index.html');let h=fs.readFileSync(f,'utf8');const M=/<!--race-->[\s\S]*?<!--\/race-->/;if(!M.test(h))throw Error('marker missing');
fs.writeFileSync(f,h.replace(M,()=>'<!--race-->'+html+'<!--/race-->'));
