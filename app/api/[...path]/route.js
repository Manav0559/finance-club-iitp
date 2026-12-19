import pg from 'pg';
import {isIP} from 'node:net';
import {createDatabaseConnector} from '@aws-amplifygen3/db-js';
import {createApp} from '../../../backend/api.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
let service;

async function connect() {
  const env=process.env;
  const amplify=!!env.AMPLIFY_BACKEND_BRANCH_ARN;
  const origin=env.ALLOWED_ORIGIN || env.AMPLIFY_APP_URL;
  if (!amplify && !origin) throw Error('Missing web origin');
  if (amplify && origin && !origin.startsWith('https://')) throw Error('Expected HTTPS');
  if (!amplify && !env.DATABASE_URL) throw Error('Missing database');
  const settings=amplify ? await createDatabaseConnector().pgConfig() : {connectionString:env.DATABASE_URL};
  const pool=new pg.Pool({
    ...settings,max:3,connectionTimeoutMillis:12000,idleTimeoutMillis:15000,maxLifetimeSeconds:2700
  });
  pool.on('error',()=>console.error('PostgreSQL connection interrupted'));
  if (origin) return createApp(pool,{...env,ALLOWED_ORIGIN:new URL(origin).origin});
  // Preview deployments have a unique URL and no AMPLIFY_APP_URL. Bind
  // each request to its own HTTPS host, never to the supplied Origin.
  return (request,ip)=>{
    const host=request.headers.get('host');
    if (!host || !/^[a-z0-9.-]+$/i.test(host)) throw Error('Missing preview hostname');
    return createApp(pool,{...env,ALLOWED_ORIGIN:'https://'+host.toLowerCase()})(request,ip);
  };
}

async function route(request) {
  try {
    service ??= connect().catch(error=>{service=undefined; throw error;});
    const handle=await service;
    // Only use the last hop supplied by the hosting proxy. Local Next tests
    // and absent proxy data share a rate bucket.
    const remote=process.env.AMPLIFY_BACKEND_BRANCH_ARN
      ? request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() : null;
    return await handle(request,remote && isIP(remote) ? remote : '127.0.0.1');
  } catch {
    console.error('Club API unavailable. Check environment and database configuration.');
    return Response.json({error:'The club service is temporarily unavailable.'},{
      status:503,headers:{'Cache-Control':'no-store'}
    });
  }
}
export {route as GET,route as POST,route as PUT,route as DELETE,route as PATCH,route as OPTIONS};
