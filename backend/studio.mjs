import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fail} from './validation.mjs';

// Nothing under backend/studio is copied into Vercel's static output.
const assets=new Set(['access.js','desk.js','editor.js','people.js','management.js','studio.css','inbox.js']);
export async function studio(path,actor) {
  let name=path.slice('/api/studio/'.length);
  if(path==='/api/studio')name=!actor?'access.html':actor.mustChange?'change.html':'desk.html';
  else if(!assets.has(name))fail(404,'Not found.');
  if((!actor||actor.mustChange) && !['access.html','access.js','change.html'].includes(name))fail(401,'Sign in to continue.');
  return asset(name);
}
export async function asset(name) {
  const type=name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript';
  const body=await readFile(join(process.cwd(),'backend','studio',name));
  return new Response(body,{headers:{
    'Content-Type':type+'; charset=utf-8','X-Robots-Tag':'noindex, nofollow, noarchive',
    'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'
  }});
}
