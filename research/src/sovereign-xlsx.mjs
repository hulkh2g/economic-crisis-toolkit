import {inflateRawSync} from 'node:zlib';

const entities=s=>s.replace(/&#(x[0-9a-f]+|\d+);|&(amp|lt|gt|quot|apos);/gi,(whole,n,name)=>n?String.fromCodePoint(parseInt(n.replace(/^x/i,''),/^x/i.test(n)?16:10)):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[name.toLowerCase()]);
const attributes=s=>Object.fromEntries([...s.matchAll(/([\w:]+)="([^"]*)"/g)].map(m=>[m[1],entities(m[2])]));
const text=s=>[...s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>entities(m[1])).join('');
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc(bytes){let n=0xffffffff;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0;}
export function sovereignZip(bytes){
 if(!Buffer.isBuffer(bytes))bytes=Buffer.from(bytes);if(bytes.length<22||bytes.length>15_000_000)throw new Error('主权工作簿文件大小无效');
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(bytes.readUInt32LE(i)===0x06054b50&&i+22+bytes.readUInt16LE(i+20)===bytes.length){end=i;break;}
 if(end<0||bytes.readUInt16LE(end+4)||bytes.readUInt16LE(end+6)||bytes.readUInt16LE(end+8)!==bytes.readUInt16LE(end+10))throw new Error('需要完整单卷XLSX文件');
 const count=bytes.readUInt16LE(end+10),directory=bytes.readUInt32LE(end+16),directoryEnd=directory+bytes.readUInt32LE(end+12);if(count>500||directoryEnd!==end)throw new Error('工作簿ZIP目录无效');
 let offset=directory,total=0;const entries=new Map();
 for(let i=0;i<count;i++){
  if(offset+46>directoryEnd||bytes.readUInt32LE(offset)!==0x02014b50)throw new Error('工作簿ZIP目录损坏');
  const flags=bytes.readUInt16LE(offset+8),method=bytes.readUInt16LE(offset+10),checksum=bytes.readUInt32LE(offset+16),size=bytes.readUInt32LE(offset+20),expanded=bytes.readUInt32LE(offset+24),nameSize=bytes.readUInt16LE(offset+28),extraSize=bytes.readUInt16LE(offset+30),commentSize=bytes.readUInt16LE(offset+32),local=bytes.readUInt32LE(offset+42),name=bytes.subarray(offset+46,offset+46+nameSize).toString('utf8');
  if(flags&1||![0,8].includes(method)||expanded>20_000_000||(total+=expanded)>60_000_000||local>=directory||entries.has(name)||/\.{2}|\\|^\//.test(name))throw new Error('工作簿ZIP结构不受支持');
  entries.set(name,{method,checksum,size,expanded,local});offset+=46+nameSize+extraSize+commentSize;
 }
 if(offset!==directoryEnd)throw new Error('工作簿ZIP目录长度不符');
 return name=>{
  const e=entries.get(name);if(!e)throw new Error('工作簿缺少 '+name);const p=e.local;
  if(p+30>directory||bytes.readUInt32LE(p)!==0x04034b50||bytes.readUInt16LE(p+8)!==e.method)throw new Error('工作簿ZIP条目损坏');
  const start=p+30+bytes.readUInt16LE(p+26)+bytes.readUInt16LE(p+28),finish=start+e.size;if(finish>directory)throw new Error('工作簿ZIP条目越界');
  const packed=bytes.subarray(start,finish),unpacked=e.method===8?inflateRawSync(packed,{maxOutputLength:20_000_000}):packed;
  if(unpacked.length!==e.expanded||crc(unpacked)!==e.checksum)throw new Error('工作簿ZIP校验失败');const xml=unpacked.toString('utf8');if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw new Error('不接受外部XML实体');return xml;
 };
}
export function sovereignWorksheet(bytes){
 const get=sovereignZip(bytes),workbook=get('xl/workbook.xml'),sheet=/<sheet\b([^>]*?)\/?\s*>/.exec(workbook),sheetInfo=attributes(sheet?.[1]||''),relations=get('xl/_rels/workbook.xml.rels'),relation=[...relations.matchAll(/<Relationship\b([^>]*?)\/?\s*>/g)].map(m=>attributes(m[1])).find(r=>r.Id===sheetInfo['r:id']);
 if(!sheetInfo.name||!relation||relation.TargetMode==='External')throw new Error('主权工作簿首表关系无效');
 const target=relation.Target.startsWith('/')?relation.Target.slice(1):'xl/'+relation.Target;if(!/^xl\/worksheets\/sheet\d+\.xml$/.test(target))throw new Error('主权工作表路径无效');
 const strings=[...get('xl/sharedStrings.xml').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m=>text(m[1])),styles=get('xl/styles.xml'),fonts=[...( /<fonts\b[^>]*>([\s\S]*?)<\/fonts>/.exec(styles)?.[1]||'').matchAll(/<font(?:\s[^>]*)?>([\s\S]*?)<\/font>/g)].map(m=>/<color\b[^>]*rgb="(?:FF|00)FF0000"/i.test(m[1])),styleFonts=[...(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1]||'').matchAll(/<xf\b([^>]*?)>/g)].map(m=>Number(attributes(m[1]).fontId||0));
 const rows=[];
 for(const m of get(target).matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)){
  const row=attributes(m[1]),cells=new Map();
  for(const c of m[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
   const a=attributes(c[1]),v=/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(c[2]||'')?.[1],column=/^([A-Z]+)\d+$/.exec(a.r||'')?.[1];if(!column||cells.has(column))throw new Error('工作簿单元格标识无效');
   if(a.t==='e')throw new Error('工作簿含公式错误 '+a.r);
   let value=v===undefined||v===''?null:a.t==='s'?strings[Number(v)]:a.t==='str'?entities(v):a.t==='b'?v==='1':Number(v);
   if(a.t==='inlineStr')value=text(c[2]||'');if(value===undefined||typeof value==='number'&&!Number.isFinite(value))throw new Error('工作簿单元格值无效 '+a.r);
   cells.set(column,{value,red:Boolean(fonts[styleFonts[Number(a.s||0)]]),cell:a.r,formula:/<f(?:\s|>)/.test(c[2]||'')});
  }
  rows.push({row:Number(row.r),cells});
 }
 return {name:sheetInfo.name,rows};
}
