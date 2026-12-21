import {createRequire} from 'node:module';
import {headers} from './qa/headers.mjs';

const require = createRequire(import.meta.url);
export default {
  poweredByHeader:false,
  ...(process.env.CLUB_AMPLIFY_BUILD==='1' ? {
    adapterPath:require.resolve('@aws-amplifygen3/adapter-nextjs'),
  } : {}),
  outputFileTracingIncludes:{'/api/**/*':['./backend/studio/**/*']},
  serverExternalPackages:['pg','@aws-amplifygen3/db-js'],
  async redirects() {
    return [{source:'/index.html',destination:'/',permanent:true}];
  },
  async headers() {
    return [{source:'/:path*',headers}];
  },
};
