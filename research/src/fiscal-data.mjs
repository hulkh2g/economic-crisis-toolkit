import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
const referenceBytes=readFileSync(new URL('../data/fiscal-country-reference.json',import.meta.url)),reference=JSON.parse(referenceBytes),countryReference=new Map(reference.countries.map(c=>[c.code,c]));
if(hash(readFileSync(new URL('../data/sources/'+reference.file,import.meta.url)))!==reference.sha256)throw new Error('财政国家参考原文字节不符');
export const FISCAL_CODE_HASH=hash(readFileSync(new URL('./fiscal-data.mjs',import.meta.url))+hash(referenceBytes));
const universe=JSON.parse(readFileSync(new URL('../data/currency-universe.json',import.meta.url))).countries.filter(c=>c.code),allowed=new Set(universe.map(c=>c.code)),labels=new Intl.DisplayNames(['zh-Hans'],{type:'region'});
export const FISCAL_SOURCES={interest:{indicator:'GC.XPN.INTP.RV.ZS',label:'政府付息 / 财政收入',unit:'财政收入的%',definition:'政府债务利息支出占收入比；多为中央或预算中央政府，跨国覆盖可能不同。',metadata:'https://databank.worldbank.org/metadataglossary/world-development-indicators/series/GC.XPN.INTP.RV.ZS'},debt:{indicator:'GC.DOD.TOTL.GD.ZS',label:'中央政府债务 / GDP',unit:'GDP的%',definition:'中央政府债务存量，通常按财政年末计量；不是一般政府或地方政府全部债务。',metadata:'https://databank.worldbank.org/metadataglossary/world-development-indicators/series/GC.DOD.TOTL.GD.ZS'}};
export function fiscalSourceUrl(kind,year){if(!FISCAL_SOURCES[kind])throw new Error('未知财政来源');return 'https://api.worldbank.org/v2/country/all/indicator/'+FISCAL_SOURCES[kind].indicator+'?format=json&per_page=20000&date=1970:'+year;}
export function parseFiscalPanel(raw,kind){
 const spec=FISCAL_SOURCES[kind];if(!spec)throw new Error('未知财政指标');const data=JSON.parse(raw),meta=data[0];if(!Array.isArray(data)||data.length!==2||meta?.page!==1||meta.pages!==1||meta.sourceid!=='2'||!Array.isArray(data[1])||meta.total!==data[1].length)throw new Error('财政响应必须为完整WDI数据，不能只保存部分分页');
 const countries={},excluded=new Set();for(const r of data[1]){
  if(r.indicator?.id!==spec.indicator||!/^\d{4}$/.test(r.date)||Number(r.date)<1970||!r.country?.id||r.value!==null&&!Number.isFinite(r.value))throw new Error('财政指标身份、年度或数值无效');
  const code=r.country.id;if(!allowed.has(code)){excluded.add(code);continue;}if(!countryReference.has(code)||countryReference.get(code).iso3!==r.countryiso3code)throw new Error('财政国家ISO2与ISO3身份不符，不能代用合计或其他国家');
  const c=countries[code]||={label:labels.of(code),sourceCountry:r.country.value,iso3:r.countryiso3code,records:[],flags:{}};if(c.iso3!==r.countryiso3code||c.sourceCountry!==r.country.value)throw new Error('财政国家身份在响应内变化');c.records.push([r.date,r.value]);if(r.value<0)c.flags[r.date]={negativeSourceValue:true};
 }
 for(const c of Object.values(countries)){const periods=new Set();c.records.sort((a,b)=>a[0].localeCompare(b[0]));for(const [p] of c.records){if(periods.has(p))throw new Error('财政年度重复');periods.add(p);}}
 if(!Object.keys(countries).length||!Object.values(countries).some(c=>c.records.some(r=>Number.isFinite(r[1]))))throw new Error('没有匹配的财政有效值');
 return {kind,indicator:spec.indicator,frequency:'A',unit:spec.unit,sourceUpdated:meta.lastupdated||null,countries:Object.fromEntries(Object.entries(countries).sort(([a],[b])=>a.localeCompare(b))),excludedAreas:[...excluded].sort(),scope:'LV2020原始国家行中明确匹配的ISO2经济体；不含世界或地区合计'};
}
export function fiscalDataRepository(store){
 store.db.exec(`CREATE TABLE IF NOT EXISTS fiscal_panel_snapshots(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,fetched_at TEXT NOT NULL,source_url TEXT NOT NULL,raw_hash TEXT NOT NULL REFERENCES raw_blobs(hash),data_hash TEXT NOT NULL,data_json TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS fiscal_panel_fetches(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,fetched_at TEXT NOT NULL,source_url TEXT NOT NULL,status TEXT NOT NULL,snapshot_id INTEGER REFERENCES fiscal_panel_snapshots(id),run_id INTEGER REFERENCES runs(id),raw_hash TEXT REFERENCES raw_blobs(hash),error TEXT);`);
 const latest=kind=>{const s=store.db.prepare('SELECT * FROM fiscal_panel_snapshots WHERE kind=? ORDER BY id DESC LIMIT 1').get(kind);return s?{...s,data:JSON.parse(s.data_json)}:null;};
 const receipt=raw=>{if(raw===undefined)return null;const h=hash(raw);store.db.prepare('INSERT OR IGNORE INTO raw_blobs(hash,body) VALUES(?,?)').run(h,raw);return h;};
 const save=({kind,raw,url,fetchedAt=new Date().toISOString(),runId=null})=>{
  const rawHash=receipt(raw),data=parseFiscalPanel(raw,kind),dataHash=hash(JSON.stringify(data)),prior=latest(kind);if(prior)for(const [code,c] of Object.entries(prior.data.countries)){const next=data.countries[code];if(!next||next.iso3!==c.iso3||next.records.filter(r=>r[1]!==null).length<c.records.filter(r=>r[1]!==null).length*.9)throw new Error('财政历史缩短或国家身份变化，保留旧档案待核对');}
  store.db.exec('BEGIN IMMEDIATE');try{let id=prior?.id,status='unchanged';if(prior?.data_hash!==dataHash){id=Number(store.db.prepare('INSERT INTO fiscal_panel_snapshots(kind,fetched_at,source_url,raw_hash,data_hash,data_json) VALUES(?,?,?,?,?,?)').run(kind,fetchedAt,url,rawHash,dataHash,JSON.stringify(data)).lastInsertRowid);status='updated';}store.db.prepare('INSERT INTO fiscal_panel_fetches(kind,fetched_at,source_url,status,snapshot_id,run_id,raw_hash) VALUES(?,?,?,?,?,?,?)').run(kind,fetchedAt,url,status,id,runId,rawHash);store.db.exec('COMMIT');return {id:'fiscal_panel_'+kind,status,snapshotId:id,areas:Object.keys(data.countries).length};}catch(error){store.db.exec('ROLLBACK');throw error;}
 };
 const failure=({kind,raw,url,fetchedAt,runId,error})=>store.db.prepare("INSERT INTO fiscal_panel_fetches(kind,fetched_at,source_url,status,run_id,raw_hash,error) VALUES(?,?,?,'error',?,?,?)").run(kind,fetchedAt,url,runId,receipt(raw),error);
 const status=()=>Object.entries(FISCAL_SOURCES).map(([kind,spec])=>{const s=latest(kind);return {kind,...spec,snapshot:s?{id:s.id,dataHash:s.data_hash,rawHash:s.raw_hash,fetchedAt:s.fetched_at,sourceUpdated:s.data.sourceUpdated,areas:Object.values(s.data.countries).filter(c=>c.records.some(r=>r[1]!==null)).length}:null,lastCheck:store.db.prepare('SELECT * FROM fiscal_panel_fetches WHERE kind=? ORDER BY id DESC LIMIT 1').get(kind)||null};});
 return {latest,save,failure,status,hasData:()=>Boolean(store.db.prepare('SELECT id FROM fiscal_panel_snapshots LIMIT 1').get())};
}
export async function collectFiscalData(store,{fetcher=fetch,onStart=()=>{},onResult=()=>{},clock=()=>new Date().toISOString()}={}){
 const repo=fiscalDataRepository(store),runId=store.startRun('fiscal-panel'),results=[];onStart(runId);const timer=setInterval(()=>{try{store.touchRun(runId);}catch{}},15000);timer.unref();
 try{for(const kind of Object.keys(FISCAL_SOURCES)){const fetchedAt=clock(),url=fiscalSourceUrl(kind,Number(fetchedAt.slice(0,4))-1);let raw;
  try{const r=await fetcher(url,{signal:AbortSignal.timeout(20000),headers:{'User-Agent':'PrivateEconomicResearch/1.0'}});if(r.url&&new URL(r.url).origin!=='https://api.worldbank.org')throw new Error('财政来源跨站跳转');raw=Buffer.from(await r.arrayBuffer());if(raw.length>12_000_000)throw new Error('财政来源响应过大');if(!r.ok)throw new Error('Source HTTP '+r.status);store.touchRun(runId);const result=repo.save({kind,raw,url,fetchedAt,runId});results.push(result);onResult(result);
  }catch(error){repo.failure({kind,raw,url,fetchedAt,runId,error:error.message});const result={id:'fiscal_panel_'+kind,status:'error',error:error.message};results.push(result);onResult(result);}
 }}finally{clearInterval(timer);store.finishRun(runId,results);}return {runId,results};
}
