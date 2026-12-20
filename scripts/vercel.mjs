import {copyFile, readFile, writeFile} from 'node:fs/promises';
import './prepare.mjs';

await copyFile('finance/index.html','public/index.html');
if (process.argv.includes('--folder')) {
  // The dashboard accepts a static folder. Only include runtime routing rules.
  const {headers,rewrites} = JSON.parse(await readFile('vercel.json','utf8'));
  if (!rewrites?.length) throw Error('Configure the Render API before uploading.');
  await writeFile('public/vercel.json',JSON.stringify({headers,rewrites},null,2));
}
