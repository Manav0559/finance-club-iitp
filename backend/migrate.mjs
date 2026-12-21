import {readFile,readdir} from 'node:fs/promises';

export async function migrate(db) {
  const root=new URL('../migrations/',import.meta.url);
  for(const name of (await readdir(root)).filter(n=>n.endsWith('.sql')).sort()){
    const sql=await readFile(new URL(name,root),'utf8');
    if(db.exec) await db.exec(sql);
    else await db.query(sql);
  }
}
