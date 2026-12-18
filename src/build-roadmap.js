// Puts the whole roadmap into roadmap.html as plain text for browsers without JavaScript.
// Run after editing finance/roadmap-data.js:  node src/build-roadmap.js
const fs=require('fs'),path=require('path'),dir=path.join(__dirname,'../finance/');
const BOOK=new Function(fs.readFileSync(dir+'roadmap-data.js','utf8')+';return BOOK')();
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
const list=a=>'<ul>'+a.map(x=>'<li>'+x+'</li>').join('')+'</ul>';
const text=BOOK.map(p=>`<section class="plain-page" id="${p.id}"><h1>${esc(p.title)}</h1><p class="lead">${esc(p.lead)}</p>`+(p.note?`<p class="note">${esc(p.note)}</p>`:'')+
 (p.cards?'<p>'+BOOK.filter(q=>q.stages).map(q=>`<a href="#${q.id}">${esc(q.title)}</a>`).join(', ')+'</p>':'')+
 (p.stages||[]).map((s,i)=>`<div class="stage" id="${p.id}-${i+1}"><h2>${p.id==='careers'?'':i+1+'. '}${esc(s.t)}</h2><p>${esc(s.why)}</p>${list(s.learn.map(esc))}`+(s.do?`<h3>Do</h3><p>${esc(s.do)}</p>`:'')+
 (s.res&&s.res.length?'<h3>Resources</h3>'+list(s.res.map(([l,u])=>u?`<a href="${u}">${esc(l)}</a>`:esc(l))):'')+'</div>').join('')+'</section>').join('\n');
const MARK=/<noscript>(?:(?!<noscript>)[\s\S])*<\/noscript><\/main>/;
const f=dir+'roadmap.html';let h=fs.readFileSync(f,'utf8');
if(!MARK.test(h))throw Error('noscript block not found in roadmap.html');
h=h.replace(MARK,()=>`<noscript>\n${text}\n</noscript></main>`);fs.writeFileSync(f,h);
console.log(BOOK.length+' pages written to roadmap.html');
