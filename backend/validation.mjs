export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function fail(status, message) { throw new ApiError(status, message); }

export async function json(req, limit = 4096) {
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    fail(415, 'Send JSON.');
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
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString()); }
  catch { fail(400, 'Invalid JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Expected a JSON object.');
  return body;
}

function text(value, field, max) {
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
  if (!['blog','report','writeup','event'].includes(data.type)) fail(400, 'Invalid post type.');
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
