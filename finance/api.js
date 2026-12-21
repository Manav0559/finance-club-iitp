export const kinds = {blog:'Blog', writeup:'Write-up', report:'Report', event:'Event',roadmap:'Roadmap',material:'Study material',course:'Course'};
export const wings={club:'Club-wide',investing:'Investing',consulting:'Consulting',product:'Product Management',marketing:'Marketing & Design'};
export const studyTypes=['roadmap','course','material'];
export const formats=['pdf','ppt','pptx','docx','xlsx','csv','txt','jpg','png','zip','link'];
export const date = (value, time=false) => new Date(value).toLocaleString('en-IN', {
  timeZone:'Asia/Kolkata', day:'numeric', month:'short', year:'numeric',
  ...(time ? { hour:'numeric', minute:'2-digit', hour12:true } : {})
}) + (time ? ' IST' : '');

export async function api(path, {method='GET', data, token, file, receipt}={}) {
  let response, result;
  try {
    response = await fetch('/api/' + path, {
      method, cache:'no-store', redirect:'error', credentials:'same-origin',
      headers:{
        ...(data ? {'Content-Type':'application/json'} : {}),
        ...(file ? {'Content-Type':'application/octet-stream','X-File-Name':'entry-'+file.name.replace(/[^a-z0-9._ -]/gi,'_').slice(-125)}:{}),
        ...(receipt ? {'X-Receipt':receipt}:{}),
        ...(token ? {Authorization:'Bearer ' + token} : {})
      },
      body:file || (data ? JSON.stringify(data) : undefined),
      signal:AbortSignal.timeout(90000)
    });
    result = await response.json();
  } catch {
    throw new Error('Could not reach the club server. Check your connection and try again.');
  }
  if (!response.ok) {
    const error = new Error(result.error || 'The request failed. Please try again.');
    error.status = response.status;
    throw error;
  }
  return result;
}

export const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
export const $ = selector => document.querySelector(selector);
export const postURL = p => '/club.html?id=' + encodeURIComponent(p.id);
export function phase(p,now=Date.now()) {
  if(p.settings?.cancelled)return 'Cancelled';
  if(!p.startsAt)return 'Past';
  if(now<Date.parse(p.startsAt))return 'Upcoming';
  return now<(Date.parse(p.settings?.endsAt)||Date.parse(p.startsAt)+3600000)?'Running':'Past';
}
export function registrationOpen(p) {
  return p.registrationOpen && !p.settings?.cancelled && !(Date.now()<Date.parse(p.settings?.opens)) &&
    Date.now()<Date.parse(p.settings?.closes||p.startsAt) && p.registrationCount<p.capacity;
}
export function eventState(post) {
  if(phase(post)==='Cancelled')return 'Cancelled';
  if(phase(post)==='Past')return 'Past event';
  if (!post.registrationOpen || Date.now()>=Date.parse(post.settings?.closes||post.startsAt)) return 'Registration closed';
  if(Date.now()<Date.parse(post.settings?.opens))return 'Registration opens '+date(post.settings.opens,true);
  const seats = post.capacity - post.registrationCount;
  if(seats>0 && post.settings?.teamMax>1)return seats+' team slots left';
  return seats > 0 ? seats + (seats === 1 ? ' seat left' : ' seats left') : 'Fully booked';
}
export function card(p) {
  const link = el('a', null, 'fc-card');
  link.href = postURL(p);
  if (p.cover) {
    const image = el('img',null,'fc-cover');
    image.src = 'assets/'+p.cover;
    image.alt = '';
    link.append(image);
  }
  const meta = el('div',null,'fc-meta');
  meta.append(el('span',p.type==='event'?phase(p)+' · '+(p.settings?.kind||'Event'):kinds[p.type],'fc-tag'),el('span',p.dateLabel || date(p.startsAt || p.createdAt, !!p.startsAt)));
  const bottom = el('div',null,'fc-meta');
  bottom.append(el('span',p.startsAt ? eventState(p) : p.author),el('span','↗','fc-arrow'));
  link.append(meta,el('h3',p.title));
  if(p.wing)link.append(el('span',[wings[p.wing],p.settings?.mode||p.settings?.level,p.settings?.resultsPublished?'Results out':''].filter(Boolean).join(' · '),'fc-meta'));
  link.append(el('p',p.summary),bottom);
  return link;
}

export function story(p) {
  const article = el('article',null,'fc-story');
  article.append(el('div',kinds[p.type],'fc-label'),el('h1',p.title),
    el('div',p.author+'  ·  '+(p.dateLabel || date(p.startsAt || p.createdAt,!!p.startsAt)),'fc-byline'),
    el('p',p.summary,'fc-lead'));
  const s=p.settings||{};
  const info=[wings[p.wing],s.level,s.duration,s.kind,s.mode,p.startsAt?phase(p):null].filter(Boolean);
  if(info.length) article.append(el('div',info.join(' · '),'fc-label'));
  if(s.prerequisites)article.append(el('h2','Prerequisites'),el('p',s.prerequisites));
  if (p.photo) {
    const img = el('img');
    img.src = 'assets/'+p.photo+'-1600.webp';
    img.alt = p.alt;
    article.append(img);
  }
  for (const part of p.body.split(/\n\s*\n/)) {
    if (part.startsWith('## ')) article.append(el('h2',part.slice(3)));
    else article.append(el('p',part));
  }
  if(s.steps?.length) {
    article.append(el('h2',p.type==='event'?'Programme':'Study plan'));
    const steps=el('ol',null,'fc-steps');
    for(const row of s.steps){
      const item=el('li');
      item.append(el('strong',row.title));
      if(row.description)item.append(el('p',row.description));
      if(row.link) item.append(external(row.link,'Open resource ↗'));
      steps.append(item);
    }
    article.append(steps);
  }
  if (p.link && /^https:\/\//i.test(p.link)) {
    const link = el('a',p.type==='report'?'Open report ↗':'Open resource ↗','btn');
    link.href = p.link;
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
    article.append(link);
  }
  if(p.files?.resource)article.append(fileLink(p,'resource'));
  if(p.type==='event'){
    if(s.eligibility)article.append(el('h2','Who can join'),el('p',s.eligibility));
    if(s.contact)article.append(el('h2','Organiser contact'),el('p',s.contact));
    if(s.resultsPublished) {
      const results=el('div',null,'fc-pane outcome');
      results.append(el('h2','Results'),el('p',s.announcement));
      for(const person of p.winners||[])results.append(el('p','#'+person.place+'  ·  '+person.label));
      if(s.resultsLink)results.append(external(s.resultsLink,'Open results ↗'));
      if(p.files?.results)results.append(fileLink(p,'results'));
      article.append(results);
    }
  }
  return article;
}
export function external(url,label) {
  const a=el('a',label);
  if(/^https:\/\//i.test(url))a.href=url;
  a.target='_blank';
  a.rel='noopener noreferrer';
  return a;
}
function fileLink(p,slot){
  const a=el('a','Download '+p.files[slot].replace(/^entry-/,''),'btn');
  a.href='/api/posts/'+p.id+'/files/'+slot;
  return a;
}
