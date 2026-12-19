import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

// Pre-render the root as HTML. The deployment adapter puts public assets
// on the CDN, so the server does not need to resolve a rewrite to a file.
export const dynamic='force-static';

export async function GET() {
  const html=await readFile(join(process.cwd(),'finance','index.html'),'utf8');
  return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}});
}
