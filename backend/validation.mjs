export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function fail(status, message) { throw new ApiError(status, message); }

export async function json(req, limit = 4096) {
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    fail(415, 'Send JSON.');
  let body;
  try { body = JSON.parse((await bytes(req,limit)).toString()); }
  catch(err) { if (err instanceof ApiError) throw err; fail(400, 'Invalid JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Expected a JSON object.');
  return body;
}
export async function bytes(req,limit) {
  const tooLarge = () => fail(413, 'Request too large.');
  if (+req.headers.get('content-length') > limit) tooLarge();
  const reader = req.body?.getReader();
  if (!reader) fail(400, 'Missing request.');
  let length = 0;
  const chunks = [];
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      reader.cancel().catch(() => {});
      tooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export function text(value, field, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value))
    fail(400, 'Enter ' + field + ' (up to ' + max + ' characters).');
  return value.trim();
}
export function bool(value) {
  if (typeof value !== 'boolean') fail(400, 'Expected true or false.');
  return value;
}

export function attendee(data) {
  const name = text(data.name,'your name',100);
  const email = text(data.email,'your email address',254).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'Enter a valid email address.');
  return [name, email];
}

export function postValues(data) {
  if (!['blog','report','writeup','event','course','material','roadmap'].includes(data.type)) fail(400, 'Invalid post type.');
  let link = null;
  if (data.link != null && data.link !== '') {
    const value = text(data.link,'a resource link',2048);
    let url;
    try { url = new URL(value); } catch {}
    if (!url || !/^https:\/\//i.test(value) || url.protocol !== 'https:' || url.username || url.password || url.href.length > 2048)
      fail(400, 'Use an HTTPS link without credentials.');
    link = url.href;
  }
  const values = [data.type, text(data.title,'a title',160), text(data.summary,'a summary',500),
    text(data.body,'the main text',30000), text(data.author,'an author',100), link, bool(data.published)];
  if (data.type !== 'event') return [...values, null, null, null, false];
  const {startsAt, capacity} = data;
  if (typeof startsAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(startsAt)
      || startsAt.startsWith('0000') || !Number.isFinite(Date.parse(startsAt))
      || new Date(startsAt).toISOString() !== startsAt.replace(/(:\d\d)Z$/, '$1.000Z'))
    fail(400, 'Choose a valid event date and time.');
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100000)
    fail(400, 'Set capacity between 1 and 100,000.');
  return [...values, startsAt, text(data.venue,'a venue',200), capacity, bool(data.registrationOpen)];
}
export const formats=['pdf','ppt','pptx','docx','xlsx','csv','txt','jpg','png','zip','link'];
export function wingId(id){
  if(!['club','investing','consulting','product','marketing'].includes(id))fail(400,'Select a valid wing.');
  return id;
}
function choice(value,options){
  if(!options.includes(value))fail(400,'Choose a valid option.');
  return value;
}
export const optional=(v,max=2000)=>v==null||v===''?'':text(v,'valid text',max);
export function https(v) {
  if(!v)return '';
  let url;
  try{url=new URL(text(v,'a link',2048));}catch{}
  if(!url || url.protocol!=='https:'||url.username||url.password||url.href.length>2048)
    fail(400,'Use a valid HTTPS link without credentials.');
  return url.href;
}
function moment(value) {
  if(!value)return null;
  const d=new Date(value);
  if(typeof value!=='string'|| !Number.isFinite(+d) || d.toISOString()!==value.replace(/(:\d\d)Z$/, '$1.000Z'))
    fail(400,'Choose a valid date and time.');
  return d.toISOString();
}
export function number(n,min,max) {
  if(!Number.isInteger(n)||n<min||n>max)fail(400,'Enter a whole number between '+min+' and '+max+'.');
  return n;
}
function rows(items) {
  if(!Array.isArray(items)||items.length>40)fail(400,'Use up to 40 steps.');
  return items.map(item=>({title:text(item?.title,'a step title',160),description:optional(item.description),link:https(item.link)}));
}
export function settings(data) {
  const s=data.settings??{};
  if(['roadmap','course','material'].includes(data.type)){
    return {level:choice(s.level??'All levels',['All levels','Beginner','Intermediate','Advanced']),
      duration:optional(s.duration,100),order:number(s.order??1,1,999),steps:rows(s.steps??[]),
      prerequisites:optional(s.prerequisites,500)};
  }
  if(data.type!=='event')return {};
  const start=Date.parse(data.startsAt);
  const endsAt=moment(s.endsAt)??new Date(start+3600000).toISOString();
  const opens=moment(s.opens),closes=moment(s.closes);
  if(Date.parse(endsAt)<=start)fail(400,'End time must be after the start.');
  if(Date.parse(closes)>Date.parse(endsAt)||Date.parse(opens)>=(Date.parse(closes)||start))
    fail(400,'Check registration dates. Registration must close by the event end.');
  const mode=choice(s.mode??'In person',['In person','Online','Hybrid']);
  const meeting=mode==='In person'?'':https(s.meeting);
  if(mode!=='In person'&&!meeting)fail(400,'Add the online meeting link.');
  const submit=bool(s.submit??false);
  const deadline=moment(s.deadline),from=moment(s.from);
  const allowed=Array.isArray(s.formats)?[...new Set(s.formats.map(v=>choice(v,formats)))]:[];
  if(submit && (!deadline||!allowed.length||Date.parse(from)>=Date.parse(deadline)))
    fail(400,'Choose submission formats and a deadline after the opening time.');
  const teamMin=number(s.teamMin??1,1,100);
  const teamMax=number(s.teamMax??1,teamMin,100);
  const announcement=optional(s.announcement,5000);
  const resultsPublished=bool(s.resultsPublished??false);
  if(resultsPublished&&!announcement)fail(400,'Add a results announcement before releasing results.');
  return {endsAt,opens,closes,mode,meeting,teamMin,teamMax,eligibility:optional(s.eligibility,500),
    contact:optional(s.contact,250),kind:choice(s.kind??'Event',['Event','Competition','Workshop','Meeting','Webinar','Talk','Quiz','Other']),
    cancelled:bool(s.cancelled??false),steps:rows(s.steps??[]),
    submit,deadline,from,formats:allowed,limit:number(s.limit??4,1,10),replace:bool(s.replace??false),
    guidelines:optional(s.guidelines,4000),announcement,resultsPublished,resultsLink:https(s.resultsLink)};
}
