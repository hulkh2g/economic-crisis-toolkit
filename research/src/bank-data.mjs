import {parseCsv,observationDate,validateRecords} from './csv.mjs';
import {hash} from './store.mjs';
import {bankCountries} from './bank-countries.mjs';
import {PROPERTY_SOURCES,parsePropertyPanel,propertyLabel} from './property-panel.mjs';
import {parseJstPanel} from './jst-panel.mjs';
import {parseJapanHistory,JAPAN_HISTORY_SOURCES} from './japan-history.mjs';
import {parseThailandReserves,fetchThailandReserveBundle,THAILAND_RESERVE_SOURCES} from './thailand-reserves.mjs';
const definitions={gap:{label:'私人非金融部门信贷/GDP缺口',unit:'百分点',url:'https://stats.bis.org/api/v1/data/WS_CREDIT_GAP/Q..P.A.C/all?format=csv',fixed:{FREQ:'Q',TC_BORROWERS:'P',TC_LENDERS:'A',CG_DTYPE:'C',COLLECTION:'E',UNIT_MEASURE:'770',UNIT_MULT:'0'}},dsr:{label:'私人非金融部门偿债率',unit:'%收入',url:'https://stats.bis.org/api/v1/data/WS_DSR/Q..P/all?format=csv',fixed:{FREQ:'Q',DSR_BORROWERS:'P',UNIT_MEASURE:'367',UNIT_MULT:'0'}}};
export function parseBankPanel(text,kind){
 if(kind==='japanHistory')return parseJapanHistory(text);
 if(kind==='thaiReserves')return parseThailandReserves(text);
 if(kind==='jst')return parseJstPanel(text);
 if(Object.hasOwn(PROPERTY_SOURCES,kind))return parsePropertyPanel(text,kind);
 const spec=definitions[kind];if(!spec)throw new Error('银行研究数据类型无效');
 const rows=parseCsv(text),header=rows.shift(),column=name=>{const i=header?.indexOf(name);if(i===undefined||i<0)throw new Error('BIS panel lacks '+name);return i;},dims=Object.entries(spec.fixed).map(([name,value])=>[name,column(name),value]),area=column('BORROWERS_CTY'),time=column('TIME_PERIOD'),value=column('OBS_VALUE'),status=column('OBS_STATUS'),allowed=new Set(bankCountries.map(c=>c.code)),byCountry=new Map(),flags=new Map(),excluded=new Set();
 for(const row of rows){
  if(row.length!==header.length)throw new Error('Malformed BIS panel row');for(const [name,i,v] of dims)if(row[i]!==v)throw new Error('Unexpected BIS panel dimension: '+name);
  if(!/^\d{4}-Q[1-4]$/.test(row[time]))throw new Error('BIS panel requires original quarterly periods');
  if(!allowed.has(row[area])){excluded.add(row[area]);continue;}
  if(!byCountry.has(row[area])){byCountry.set(row[area],[]);flags.set(row[area],[]);}const raw=row[value].trim();byCountry.get(row[area]).push([observationDate(row[time]),raw===''||raw==='.'?null:Number(raw)]);flags.get(row[area]).push([row[time],row[status]]);
 }
 const countries=Object.fromEntries([...byCountry.keys()].sort().map(code=>[code,{records:validateRecords(byCountry.get(code)),flags:flags.get(code).sort((a,b)=>a[0].localeCompare(b[0]))}]));
 if(!Object.keys(countries).length)throw new Error('BIS panel has no verified national observations');
 return {kind,unit:spec.unit,countries,excludedAreas:[...excluded].sort(),geography:'National economies only; aggregate XM and unmapped jurisdictions are excluded, never averaged into a regional probability.'};
}
export function bankDataRepository(store){
 store.db.exec(`CREATE TABLE IF NOT EXISTS bank_panel_snapshots(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,fetched_at TEXT NOT NULL,source_url TEXT NOT NULL,raw_hash TEXT NOT NULL REFERENCES raw_blobs(hash),data_hash TEXT NOT NULL,data_json TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS bank_panel_lookup ON bank_panel_snapshots(kind,id DESC);
 CREATE TABLE IF NOT EXISTS bank_panel_fetches(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,fetched_at TEXT NOT NULL,source_url TEXT NOT NULL,status TEXT NOT NULL,error TEXT,snapshot_id INTEGER,run_id INTEGER,raw_hash TEXT);`);
 if(!store.db.prepare('PRAGMA table_info(bank_panel_fetches)').all().some(c=>c.name==='raw_hash'))store.db.exec('ALTER TABLE bank_panel_fetches ADD COLUMN raw_hash TEXT');
 const latest=kind=>{const row=store.db.prepare('SELECT * FROM bank_panel_snapshots WHERE kind=? ORDER BY id DESC LIMIT 1').get(kind);return row?{...row,data:JSON.parse(row.data_json)}:null;};
 const save=({kind,raw,url,fetchedAt,runId})=>{
  const data=parseBankPanel(raw,kind),previous=latest(kind),dataHash=hash(JSON.stringify(data)),rawHash=hash(raw);
  if(previous)for(const [code,old] of Object.entries(previous.data.countries)){const next=data.countries[code];if(!next||next.records.length<old.records.length*.9)throw new Error('银行研究历史缩短或国家缺失，需要核验：'+code);}
  store.db.exec('BEGIN IMMEDIATE');try{
   store.db.prepare('INSERT OR IGNORE INTO raw_blobs(hash,body) VALUES(?,?)').run(rawHash,Buffer.from(raw));let snapshotId=previous?.id,status='unchanged';
   if(previous?.data_hash!==dataHash){snapshotId=Number(store.db.prepare('INSERT INTO bank_panel_snapshots(kind,fetched_at,source_url,raw_hash,data_hash,data_json) VALUES(?,?,?,?,?,?)').run(kind,fetchedAt,url,rawHash,dataHash,JSON.stringify(data)).lastInsertRowid);status='updated';}
   store.db.prepare('INSERT INTO bank_panel_fetches(kind,fetched_at,source_url,status,snapshot_id,run_id,raw_hash) VALUES(?,?,?,?,?,?,?)').run(kind,fetchedAt,url,status,snapshotId,runId,rawHash);store.db.exec('COMMIT');return {id:'bank_panel_'+kind,status,snapshotId,countries:Object.keys(data.countries).length};
  }catch(e){store.db.exec('ROLLBACK');throw e;}
 };
 const failure=({kind,url,error,runId,fetchedAt})=>store.db.prepare("INSERT INTO bank_panel_fetches(kind,fetched_at,source_url,status,error,run_id) VALUES(?,?,?,'error',?,?)").run(kind,fetchedAt,url,error,runId);
 const status=(kinds=['gap','dsr'])=>Object.entries({...definitions,...PROPERTY_SOURCES,...JAPAN_HISTORY_SOURCES,...THAILAND_RESERVE_SOURCES}).filter(([kind])=>kinds.includes(kind)).map(([kind,spec])=>{const saved=latest(kind),check=store.db.prepare('SELECT * FROM bank_panel_fetches WHERE kind=? ORDER BY id DESC LIMIT 1').get(kind);return {kind,label:spec.label,unit:spec.unit,snapshot:saved?{id:saved.id,fetchedAt:saved.fetched_at,sourceUrl:saved.source_url,dataHash:saved.data_hash,rawHash:saved.raw_hash,countries:Object.entries(saved.data.countries).map(([code,v])=>({code,label:bankCountries.find(c=>c.code===code)?.label||propertyLabel(code),firstPeriod:v.records.find(([,n])=>n!==null)?.[0],lastPeriod:v.records.findLast(([,n])=>n!==null)?.[0],observations:v.records.filter(([,n])=>n!==null).length})),excludedAreas:saved.data.excludedAreas}:null,lastCheck:check||null};});
 return {latest,save,failure,status};
}
export async function collectBankPanels(store,{fetcher=fetch,onStart=()=>{},onResult=()=>{},clock=()=>new Date().toISOString(),kinds=['gap','dsr']}={}){
 const sources={...definitions,...PROPERTY_SOURCES,...JAPAN_HISTORY_SOURCES,...THAILAND_RESERVE_SOURCES};if(!Array.isArray(kinds)||!kinds.length||new Set(kinds).size!==kinds.length||kinds.some(k=>!Object.hasOwn(sources,k)))throw new Error('BIS研究数据来源选择无效');
 const repo=bankDataRepository(store),runId=store.startRun('banking-panel'),results=[];onStart(runId);
 const heartbeat=setInterval(()=>{try{store.touchRun(runId);}catch{}},15000);heartbeat.unref();
 try{for(const kind of kinds){const spec=sources[kind];
  const fetchedAt=clock();try{let text,last;if(kind==='thaiReserves')text=await fetchThailandReserveBundle(fetcher);else for(let attempt=0;attempt<2;attempt++){try{const response=await fetcher(spec.url,{signal:AbortSignal.timeout(18000),headers:{'User-Agent':'PrivateEconomicResearch/1.0','Accept':'text/csv'}});if(!response.ok)throw new Error('Source HTTP '+response.status);text=kind==='japanHistory'?Buffer.from(await response.arrayBuffer()):await response.text();if(text.length>10000000)throw new Error('BIS panel too large');break;}catch(e){last=e;}}if(text===undefined)throw last;store.touchRun(runId);const result=repo.save({kind,raw:text,url:spec.url,fetchedAt,runId});results.push(result);onResult(result);
  }catch(e){repo.failure({kind,url:spec.url,fetchedAt,runId,error:e.message});const result={id:'bank_panel_'+kind,status:'error',error:e.message};results.push(result);onResult(result);}
 }}finally{clearInterval(heartbeat);store.finishRun(runId,results);}return {runId,results};
}
export const collectPropertyPanels=(store,options={})=>collectBankPanels(store,{...options,kinds:['propertyReal','propertyNominal']});

export const collectJapanHistoryPanels=(store,options={})=>collectBankPanels(store,{...options,kinds:['japanHistory']});

export const collectThailandReserves=(store,options={})=>collectBankPanels(store,{...options,kinds:['thaiReserves']});
