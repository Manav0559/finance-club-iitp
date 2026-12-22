import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestApp } from './test-helper.mjs';
import { headers } from '../qa/headers.mjs';

if (process.env.NODE_ENV === 'production') throw Error('Use the production server in production.');
const port = Number(process.env.PORT ?? 8787);
const origin = 'http://127.0.0.1:' + port;
const directory = new URL('./.data/', import.meta.url);
const login = new URL('login.json', directory);

async function localLogin() {
  if (process.env.DEV_PASSWORD) return {username:'master',password:process.env.DEV_PASSWORD};
  try {
    const account=JSON.parse(await readFile(login,'utf8'));
    if(account.username!=='master'){
      const updated={username:'master',password:account.password};
      await writeFile(login,JSON.stringify(updated,null,2),{mode:0o600});
      return updated;
    }
    return account;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    const account = {username:'master',password:randomBytes(24).toString('base64url')};
    await writeFile(login, JSON.stringify(account,null,2), {mode:0o600,flag:'wx'});
    return account;
  }
}

const server = createServer();
// Reserve the port first to avoid opening the same local database twice.
server.on('request',serve);
server.listen(port, '127.0.0.1');
await new Promise(resolve=>server.once('listening',resolve));
let app;
await mkdir(directory, {recursive:true,mode:0o700});
const path = process.env.DEV_DB_PATH || fileURLToPath(new URL('pg',directory));
app = await createTestApp({path,origin,registrationLimit:process.env.REGISTER_LIMIT,...await localLogin()});
const types = {
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.webp':'image/webp',
  '.avif':'image/avif','.ico':'image/x-icon'
};
async function serve(req,res) {
  for (const {key,value} of headers) res.setHeader(key,value);
  res.setHeader('Cache-Control','no-store');
  if (!app) return res.writeHead(503,{'Retry-After':'2'}).end('Starting the database. Reload in a moment.');
  try {
    if (req.headers.host !== '127.0.0.1:'+port && req.headers.host !== 'localhost:'+port)
      return res.writeHead(403).end();
    if (req.headers.host === 'localhost:'+port)
      return res.writeHead(307,{Location:origin+req.url}).end();
    const url = new URL(req.url,origin);
    if (url.origin !== origin) return res.writeHead(400).end();
    if (url.pathname.startsWith('/api/')) {
      const options = {method:req.method,headers:req.headers};
      if (!['GET','HEAD'].includes(req.method)) Object.assign(options,{body:req,duplex:'half'});
      const response = await app.fetch(new Request(url,options), req.socket.remoteAddress);
      return res.writeHead(response.status,Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
    }
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const type = types[extname(name)];
    if (!['GET','HEAD'].includes(req.method) || !type || !/^(?:(?:assets|vendor)\/)?[\w-][\w.-]*$/.test(name))
      return res.writeHead(404).end();
    const data = await readFile(new URL('../finance/'+name,import.meta.url));
    res.writeHead(200,{'Content-Type':type}).end(data);
  } catch (err) {
    res.writeHead(err.code === 'ENOENT' ? 404 : 500).end();
  }
}
console.log('Finance Club local preview: ' + origin);
if (!process.env.DEV_PASSWORD) console.log('Local editor credentials: ' + fileURLToPath(login));

async function stop() {
  await new Promise(resolve=>server.close(resolve));
  await app.close();
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
