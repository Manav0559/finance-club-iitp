import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {createApp} from './api.mjs';

const {PORT=10000, DATABASE_URL, ALLOWED_ORIGIN, ADMIN_EMAIL, ADMIN_PASSWORD_HASH} = process.env;
if (!DATABASE_URL || !ALLOWED_ORIGIN || (process.env.RENDER && !ALLOWED_ORIGIN.startsWith('https://')))
  throw Error('Set DATABASE_URL and the HTTPS ALLOWED_ORIGIN.');
const db = new pg.Pool({connectionString:DATABASE_URL, max:4, connectionTimeoutMillis:8000});
db.on('error', () => console.error('Database connection interrupted'));
const handle = createApp(db, process.env, {readOnly: !ADMIN_EMAIL && !ADMIN_PASSWORD_HASH});

// This initial migration is idempotent. Complete it before accepting traffic.
try {
  await db.query(await readFile(new URL('../migrations/20261219093000_club.sql',import.meta.url),'utf8'));
} catch (error) {
  console.error('Database setup failed', error.code);
  process.exit(1);
}
const server = createServer(async (req,res) => {
  res.setHeader('Cache-Control','no-store');
  try {
    if (req.url === '/healthz' && req.method === 'GET') {
      await db.query('SELECT 1 FROM club.posts LIMIT 1');
      return res.writeHead(200,{'Content-Type':'application/json'}).end('{"ok":true}');
    }
    if (!req.url.startsWith('/api/')) return res.writeHead(404).end();
    const options = {method:req.method,headers:req.headers};
    if (!['GET','HEAD'].includes(req.method)) Object.assign(options,{body:req,duplex:'half'});
    const request = new Request(ALLOWED_ORIGIN + req.url, options);
    // Do not trust client-controlled forwarding headers across two proxies.
    const response = await handle(request);
    res.writeHead(response.status,Object.fromEntries(response.headers)).end(await response.text());
  } catch {
    res.writeHead(503,{'Content-Type':'application/json'}).end('{"error":"Club service unavailable."}');
  }
});
server.listen(Number(PORT),process.env.RENDER ? '0.0.0.0' : '127.0.0.1',()=>console.log('Club API listening',server.address().port));
process.once('SIGTERM',()=>server.close(()=>db.end()));
