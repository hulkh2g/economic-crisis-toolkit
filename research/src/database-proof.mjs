import {createHash} from 'node:crypto';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function valueFingerprint(value){
 if(ArrayBuffer.isView(value))return {type:'blob',bytes:value.byteLength,sha256:digest(Buffer.from(value.buffer,value.byteOffset,value.byteLength))};
 if(typeof value==='bigint')return {type:'integer',value:value.toString()};return value;
}
// Stream rows and hash BLOB bytes directly: encoding whole binary tables as JSON can exceed V8's string limit.
export function fingerprintTable(db,name){
 const hash=createHash('sha256');let rows=0;for(const row of db.prepare('SELECT * FROM "'+name.replaceAll('"','""')+'" ORDER BY rowid').iterate()){hash.update(JSON.stringify(Object.entries(row).map(([key,value])=>[key,valueFingerprint(value)]))+'\n');rows++;}return {rows,hash:hash.digest('hex')};
}
