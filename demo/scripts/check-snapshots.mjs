import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const manifest=JSON.parse(await readFile(join(root,'snapshots/manifest.json'),'utf8'));
const descriptors=new Map([...Object.values(manifest.routes),...Object.values(manifest.reports)].map(row=>[row.file,row]));
const files=(await readdir(join(root,'snapshots'))).filter(name=>name.endsWith('.js'));
if(files.length!==descriptors.size)throw Error('Snapshot file count differs from index');
for(const name of files){
  const text=await readFile(join(root,'snapshots',name),'utf8');
  const wrapper=text.match(/export default "([A-Za-z0-9+/=]+)";\s*$/);
  if(!wrapper)throw Error('Unsupported data module: '+name);
  const body=gunzipSync(Buffer.from(wrapper[1],'base64'));
  JSON.parse(body.toString('utf8'));
  const expected=descriptors.get('snapshots/'+name);
  if(!expected||createHash('sha256').update(body).digest('hex')!==expected.sha256||body.length!==expected.uncompressedBytes)throw Error('Data digest mismatch: '+name);
}
console.log(JSON.stringify({verified:files.length,reports:Object.keys(manifest.reports).length,routes:Object.keys(manifest.routes).length,snapshotDate:manifest.snapshotDate}));
