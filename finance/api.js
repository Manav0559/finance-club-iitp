export const kinds = {blog:'Blog', writeup:'Write-up', report:'Report', event:'Event'};
export const date = (value, time=false) => new Date(value).toLocaleString('en-IN', {
  timeZone:'Asia/Kolkata', day:'numeric', month:'short', year:'numeric',
  ...(time ? { hour:'numeric', minute:'2-digit', hour12:true } : {})
}) + (time ? ' IST' : '');

export async function api(path, {method='GET', data, token}={}) {
  let response, result;
  try {
    response = await fetch('/api/' + path, {
      method, cache:'no-store', redirect:'error', credentials:'omit',
      headers:{
        ...(data ? {'Content-Type':'application/json'} : {}),
        ...(token ? {Authorization:'Bearer ' + token} : {})
      },
      body:data ? JSON.stringify(data) : undefined,
      signal:AbortSignal.timeout(25000)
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
export const postURL = p => 'club.html?id=' + encodeURIComponent(p.id);
export function eventState(post) {
  if (new Date(post.startsAt) <= new Date()) return 'Past event';
  if (!post.registrationOpen) return 'Registration closed';
  const seats = post.capacity - post.registrationCount;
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
  meta.append(el('span',kinds[p.type],'fc-tag'),el('span',p.dateLabel || date(p.startsAt || p.createdAt, !!p.startsAt)));
  const bottom = el('div',null,'fc-meta');
  bottom.append(el('span',p.startsAt ? eventState(p) : p.author),el('span','↗','fc-arrow'));
  link.append(meta, el('h3',p.title), el('p',p.summary), bottom);
  return link;
}

export function story(p) {
  const article = el('article',null,'fc-story');
  article.append(el('div',kinds[p.type],'fc-label'),el('h1',p.title),
    el('div',p.author+'  ·  '+(p.dateLabel || date(p.startsAt || p.createdAt,!!p.startsAt)),'fc-byline'),
    el('p',p.summary,'fc-lead'));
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
  if (p.link && /^https:\/\//i.test(p.link)) {
    const link = el('a',p.type==='report'?'Open report ↗':'Open resource ↗','btn');
    link.href = p.link;
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
    article.append(link);
  }
  return article;
}
