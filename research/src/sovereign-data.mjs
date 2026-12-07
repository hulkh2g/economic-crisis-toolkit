import {hash} from './store.mjs';
import {sovereignWorksheet} from './sovereign-xlsx.mjs';
export const SOVEREIGN_SOURCE={edition:2026,start:1960,end:2025,url:'https://www.banqueducanada.ca/wp-content/uploads/2026/10/BoC-BoE-Database-2026.xlsx',page:'https://www.banqueducanada.ca/2026/10/document-analytique-personnel-2026-48/',unit:'百万美元',identity:'BoC–BoE 2026版年度违约余额及原表标记；不是法律违约起始日或概率'};
export const SOVEREIGN_KINDS={total:'主权违约余额',imf:'对IMF违约余额',ibrd:'对IBRD违约余额',ida:'对IDA违约余额',iadb:'对IADB违约余额',paris:'对巴黎俱乐部违约余额',china:'对中国债权人违约余额',official:'对其他官方债权人违约余额',bank:'外币银行贷款违约余额',bonds:'外币债券违约余额',private:'对其他私人债权人违约余额',local:'本币债务违约余额',arrears:'国内财政欠款存量（单列）'};
const kinds={'IMF':'imf','IBRD':'ibrd','IDA':'ida','IADB':'iadb','Paris Club':'paris','China':'china','Other official creditors':'official','FC bank loans':'bank','FC bonds':'bonds','Other private creditors':'private','LC debt':'local','Domestic arrears':'arrears'};
const column=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
const slug=name=>name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export function parseSovereignWorkbook(bytes,{strict=true}={}){
 const sheet=sovereignWorksheet(bytes),rows=sheet.rows,cell=(row,col)=>row.cells.get(col)?.value??null,head=rows[0];
 if(!head||cell(rows[1],'B')!=='Database of Sovereign Defaults'||!rows.some(r=>String(cell(r,'B')).includes('B. Sovereign Debt in default (US$ mil)')))throw new Error('不是已核实的BoC主权违约工作簿');
 const years=Array.from({length:66},(_,i)=>{const value=cell(head,column(i+3)),match=/^(\d{4})(p)?$/.exec(String(value));if(!match||Number(match[1])!==1960+i)throw new Error('主权数据年度/版本发生变化，需核对新版本');return {year:match[1],provisional:Boolean(match[2]),column:column(i+3)};});if(!years.at(-1).provisional)throw new Error('2025初步标记缺失');
 const revision=rows.find(r=>String(cell(r,'B')).startsWith('Last Update:'))?.cells.get('B').value;if(!revision)throw new Error('主权工作簿缺少修订说明');
 const read=(row)=>{
  const records=[],flags={};for(const y of years){const c=row.cells.get(y.column),v=c?.value??null,flag={};let value=v;
   if(typeof v==='string'&&/^\*{3,5}$/.test(v.trim())){value=null;flag.unknownReported=true;flag.sourceText=v;}else if(typeof v==='string'&&!v.trim()){value=null;flag.sourceMissing=true;flag.sourceText=v;}else if(v!==null&&(typeof v!=='number'||!Number.isFinite(v)))throw new Error('主权余额值无效 '+c?.cell);
   if(typeof v==='number'&&v<0)flag.negativeSourceValue=true;
   if(c?.red){flag.redSourceMark=true;if(v===0)flag.positiveBelowHalfMillion=true;}
   if(y.provisional)flag.provisional=true;if(v===null)flag.sourceMissing=true;if(c?.formula)flag.cachedFormula=true;
   records.push([y.year,value]);if(Object.keys(flag).length)flags[y.year]=flag;
  }return {records,flags,sourceRow:row.row};
 };
 const countries=[],unidentifiedIssuers=[],ids=new Set();let current=null;
 for(const row of rows){const number=cell(row,'A'),name=cell(row,'B');if(typeof number==='number'&&!(typeof name==='string'&&name.trim())){
  current={id:'unnamed-'+number,country:null,sourceCountry:name,sourceNumber:number,score:cell(row,'C'),sourceRow:row.row,series:{total:read(row)}};unidentifiedIssuers.push(current);
 }else if(typeof number==='number'&&typeof name==='string'){
  const country=name.trim(),id=slug(country),score=cell(row,'C');if(!id||ids.has(id)||(score!==null&&(!Number.isFinite(score)||score<1||score>4)))throw new Error('主权发行人身份或质量分数无效');ids.add(id);current={id,country,sourceCountry:name,sourceNumber:number,score,series:{total:read(row)}};countries.push(current);
 }else if(current&&typeof name==='string'&&/^\s*-\s*/.test(name)){
  const label=name.replace(/^\s*-\s*/,'').trim(),kind=kinds[label];if(!kind)throw new Error('出现未知债权类别 '+label);if(current.series[kind])throw new Error('重复债权类别 '+label+' '+current.country+' '+row.row);current.series[kind]=read(row);
 }}
 if(!countries.length||strict&&countries.length!==165)throw new Error('主权发行人范围发生变化，需核对新版本');
 const notes=rows.map(r=>cell(r,'B')).filter(v=>typeof v==='string');for(const anchor of ['p -- Provisional','Zeros highlighted in red (0) indicate positive values less','than $0.5 million'])if(!notes.some(n=>n.trim()===anchor))throw new Error('主权工作簿原始脚注缺失');
 return {edition:2026,frequency:'A',unit:'百万美元',firstYear:1960,lastYear:2025,provisionalYears:[2025],sheet:sheet.name,sourceRevision:revision,countries,unidentifiedIssuers};
}
export function sovereignDataRepository(store){
 store.db.exec(`CREATE TABLE IF NOT EXISTS sovereign_panel_snapshots(id INTEGER PRIMARY KEY,fetched_at TEXT NOT NULL,source_url TEXT NOT NULL,raw_hash TEXT NOT NULL REFERENCES raw_blobs(hash),data_hash TEXT NOT NULL,data_json TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sovereign_panel_fetches(id INTEGER PRIMARY KEY,fetched_at TEXT NOT NULL,source_url TEXT NOT NULL,status TEXT NOT NULL,snapshot_id INTEGER REFERENCES sovereign_panel_snapshots(id),run_id INTEGER REFERENCES runs(id),raw_hash TEXT REFERENCES raw_blobs(hash),error TEXT);`);
 const latest=()=>{const s=store.db.prepare('SELECT * FROM sovereign_panel_snapshots ORDER BY id DESC LIMIT 1').get();return s?{...s,data:JSON.parse(s.data_json)}:null;};
 const receipt=raw=>{if(raw===undefined)return null;const digest=hash(raw);store.db.prepare('INSERT OR IGNORE INTO raw_blobs(hash,body) VALUES(?,?)').run(digest,raw);return digest;};
 function save({raw,url=SOVEREIGN_SOURCE.url,fetchedAt=new Date().toISOString(),runId=null}){
  const rawHash=receipt(raw),data=parseSovereignWorkbook(raw),dataHash=hash(JSON.stringify(data)),prior=latest();if(prior)for(const c of prior.data.countries){const next=data.countries.find(n=>n.id===c.id);if(!next||next.sourceCountry!==c.sourceCountry)throw new Error('主权发行人缺失或名称变化，需核对');for(const [kind,s] of Object.entries(c.series)){const count=s.records.filter(r=>Number.isFinite(r[1])).length;if(!next.series[kind]||next.series[kind].records.filter(r=>Number.isFinite(r[1])).length<count*.9)throw new Error('主权历史大幅缩短，需核对');}}
  store.db.exec('BEGIN IMMEDIATE');try{let id=prior?.id,status='unchanged';if(prior?.data_hash!==dataHash){id=Number(store.db.prepare('INSERT INTO sovereign_panel_snapshots(fetched_at,source_url,raw_hash,data_hash,data_json) VALUES(?,?,?,?,?)').run(fetchedAt,url,rawHash,dataHash,JSON.stringify(data)).lastInsertRowid);status='updated';}store.db.prepare('INSERT INTO sovereign_panel_fetches(fetched_at,source_url,status,snapshot_id,run_id,raw_hash) VALUES(?,?,?,?,?,?)').run(fetchedAt,url,status,id,runId,rawHash);store.db.exec('COMMIT');return {id:'sovereign_panel',status,snapshotId:id,issuers:data.countries.length};}catch(error){store.db.exec('ROLLBACK');throw error;}
 }
 const failure=({raw,url=SOVEREIGN_SOURCE.url,fetchedAt,runId=null,error})=>store.db.prepare("INSERT INTO sovereign_panel_fetches(fetched_at,source_url,status,run_id,raw_hash,error) VALUES(?,?,'error',?,?,?)").run(fetchedAt,url,runId,receipt(raw),error);
 const status=()=>{const s=latest();return {source:SOVEREIGN_SOURCE,snapshot:s?{id:s.id,dataHash:s.data_hash,rawHash:s.raw_hash,fetchedAt:s.fetched_at,issuers:s.data.countries.length,sourceRevision:s.data.sourceRevision,lastYear:s.data.lastYear}:null,lastCheck:store.db.prepare('SELECT * FROM sovereign_panel_fetches ORDER BY id DESC LIMIT 1').get()||null};};
 return {latest,save,failure,status,hasData:()=>Boolean(store.db.prepare('SELECT id FROM sovereign_panel_snapshots LIMIT 1').get())};
}
export async function collectSovereignData(store,{fetcher=fetch,onStart=()=>{},onResult=()=>{},clock=()=>new Date().toISOString()}={}){
 const repo=sovereignDataRepository(store),runId=store.startRun('sovereign-panel'),results=[],fetchedAt=clock(),url=SOVEREIGN_SOURCE.url;onStart(runId);let raw;
 const timer=setInterval(()=>{try{store.touchRun(runId);}catch{}},15000);timer.unref();
 try{const r=await fetcher(url,{signal:AbortSignal.timeout(20000),headers:{'User-Agent':'PrivateEconomicResearch/1.0'}});if(!r.ok)throw new Error('Source HTTP '+r.status);if(r.url&&new URL(r.url).hostname!=='www.banqueducanada.ca')throw new Error('主权来源发生跨站跳转');raw=Buffer.from(await r.arrayBuffer());if(raw.length>15_000_000)throw new Error('主权工作簿过大');store.touchRun(runId);const result=repo.save({raw,url,fetchedAt,runId});results.push(result);onResult(result);
 }catch(error){repo.failure({raw,url,fetchedAt,runId,error:error.message});const result={id:'sovereign_panel',status:'error',error:error.message};results.push(result);onResult(result);
 }finally{clearInterval(timer);store.finishRun(runId,results);}return {runId,results};
}
