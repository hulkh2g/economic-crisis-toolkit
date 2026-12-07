import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
import {today} from './time.mjs';
const referenceBytes=readFileSync(new URL('../data/fiscal-country-reference.json',import.meta.url)),reference=JSON.parse(referenceBytes),countriesByCode=new Map(reference.countries.map(c=>[c.code,c])),names=new Intl.DisplayNames(['zh-Hans'],{type:'region'});
if(hash(readFileSync(new URL('../data/sources/'+reference.file,import.meta.url)))!==reference.sha256)throw new Error('银行年度经济体参考原文指纹不符');
export const BANK_HEALTH_SOURCES={
 npl:{indicator:'FB.AST.NPER.ZS',label:'银行不良贷款 / 贷款总额',unit:'贷款总额的%',definition:'不良贷款账面总额/贷款账面总额，不扣减损失准备或抵押品；不良包括逾期至少90天或被认为不太可能足额偿还的贷款。'},
 capital:{indicator:'FB.BNK.CAPA.ZS',label:'银行资本 / 总资产（WDI）',unit:'总资产的%',definition:'WDI当前说明为一级资本/总资产；不等于以风险加权资产为分母的监管资本充足率。各经济体历史覆盖与当前修订口径需分别阅读。'},
 privateCredit:{indicator:'FS.AST.PRVT.GD.ZS',label:'金融机构对私人部门信贷 / GDP（WDI）',unit:'GDP的%',historyStart:1960,definition:'金融机构向私人部门提供的贷款、非股权证券和贸易信贷等债权；部分国家包含公共企业。不是仅银行信贷、BIS总信贷缺口或实际信贷增长率；GDP分母、覆盖及历史修订会影响比值。'}
};
for(const spec of Object.values(BANK_HEALTH_SOURCES))spec.metadata='https://databank.worldbank.org/metadataglossary/world-development-indicators/series/'+spec.indicator;
export const BANK_HEALTH_DATA_CODE_HASH=hash(readFileSync(new URL('./bank-health-data.mjs',import.meta.url))+hash(referenceBytes));
export function bankHealthSourceUrl(kind,year){if(!Object.hasOwn(BANK_HEALTH_SOURCES,kind)||!Number.isInteger(year)||year<1995)throw new Error('银行年度来源选择无效');return 'https://api.worldbank.org/v2/country/all/indicator/'+BANK_HEALTH_SOURCES[kind].indicator+'?format=json&per_page='+(kind==='privateCredit'?30000:20000)+'&date='+(BANK_HEALTH_SOURCES[kind].historyStart||1995)+':'+year;}
export function parseBankHealth(raw,kind,{throughYear=Number(today().slice(0,4))-1}={}){
 if(!Number.isInteger(throughYear)||throughYear<1995)throw new Error('银行年度截止年份无效');
 if(!Object.hasOwn(BANK_HEALTH_SOURCES,kind))throw new Error('银行年度指标无效');const spec=BANK_HEALTH_SOURCES[kind];let payload;try{payload=JSON.parse(typeof raw==='string'?raw:Buffer.from(raw).toString('utf8'));}catch{throw new Error('银行年度响应不是有效JSON');}const meta=payload?.[0];
 if(!Array.isArray(payload)||payload.length!==2||meta?.page!==1||meta.pages!==1||meta.sourceid!=='2'||!Array.isArray(payload[1])||meta.total!==payload[1].length)throw new Error('银行年度数据必须是完整WDI响应，不能只接受部分分页');
 const countries={},excluded=new Set();for(const r of payload[1]){
  if(r.indicator?.id!==spec.indicator||!/^\d{4}$/.test(r.date)||(Number(r.date)<(spec.historyStart||1995)||Number(r.date)>throughYear)||!r.country?.id||r.value!==null&&!Number.isFinite(r.value))throw new Error('银行年度指标身份、年度或数值无效');
  const code=r.country.id,ref=countriesByCode.get(code);if(!ref){excluded.add(code);continue;}if(ref.iso3!==r.countryiso3code)throw new Error('银行年度ISO2/ISO3不符，不用其他国家或合计代替');
  const c=countries[code]||={label:names.of(code),sourceCountry:r.country.value,iso3:r.countryiso3code,records:[],flags:{}};if(c.iso3!==r.countryiso3code||c.sourceCountry!==r.country.value)throw new Error('银行年度经济体身份不一致');c.records.push([r.date,r.value]);if(r.value!==null&&r.value<0)c.flags[r.date]={negativeSourceValue:true};if(kind==='npl'&&r.value!==null&&(r.value<0||r.value>100))c.flags[r.date]={sourceValueNeedsReview:true};
 }
 for(const c of Object.values(countries)){c.records.sort((a,b)=>a[0].localeCompare(b[0]));const seen=new Set();for(const [year] of c.records){if(seen.has(year))throw new Error('银行年度数据期重复');seen.add(year);}}
 if(!Object.values(countries).some(c=>c.records.some(r=>r[1]!==null)))throw new Error('银行年度没有匹配的有效原值');
 return {kind,indicator:spec.indicator,frequency:'A',unit:spec.unit,sourceUpdated:meta.lastupdated||null,countries:Object.fromEntries(Object.entries(countries).sort(([a],[b])=>a.localeCompare(b))),excludedAreas:[...excluded].sort(),rawPositions:meta.total,identity:kind==='privateCredit'?'最新修订的WDI年度私人信贷比值；不是事件日值、真实发布版、BIS缺口或概率':'最新修订的WDI年度金融稳健指标；不是事件日值、首次发布版或概率'};
}
export function bankHealthRepository(store){
 store.db.exec(`CREATE TABLE IF NOT EXISTS bank_health_snapshots(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,fetched_at TEXT NOT NULL,source_url TEXT NOT NULL,raw_hash TEXT NOT NULL REFERENCES raw_blobs(hash),data_hash TEXT NOT NULL,data_json TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS bank_health_fetches(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,fetched_at TEXT NOT NULL,source_url TEXT NOT NULL,status TEXT NOT NULL,snapshot_id INTEGER REFERENCES bank_health_snapshots(id),run_id INTEGER REFERENCES runs(id),raw_hash TEXT REFERENCES raw_blobs(hash),error TEXT);`);
 const latest=kind=>{const s=store.db.prepare('SELECT * FROM bank_health_snapshots WHERE kind=? ORDER BY id DESC LIMIT 1').get(kind);return s?{...s,data:JSON.parse(s.data_json)}:null;};
 const receipt=raw=>{if(raw===undefined)return null;const key=hash(raw);store.db.prepare('INSERT OR IGNORE INTO raw_blobs(hash,body) VALUES(?,?)').run(key,raw);return key;};
 const save=({kind,raw,url,fetchedAt=new Date().toISOString(),runId=null})=>{
  const rawHash=receipt(raw),data=parseBankHealth(raw,kind,{throughYear:Number(fetchedAt.slice(0,4))-1}),dataHash=hash(JSON.stringify(data)),prior=latest(kind);if(prior)for(const [code,c] of Object.entries(prior.data.countries)){const next=data.countries[code];if(!next||next.iso3!==c.iso3||next.records.filter(r=>r[1]!==null).length<c.records.filter(r=>r[1]!==null).length*.9)throw new Error('银行年度历史缩短或经济体变化，保留旧档案待核对');}
  store.db.exec('BEGIN IMMEDIATE');try{let id=prior?.id,status='unchanged';if(prior?.data_hash!==dataHash){id=Number(store.db.prepare('INSERT INTO bank_health_snapshots(kind,fetched_at,source_url,raw_hash,data_hash,data_json) VALUES(?,?,?,?,?,?)').run(kind,fetchedAt,url,rawHash,dataHash,JSON.stringify(data)).lastInsertRowid);status='updated';}store.db.prepare('INSERT INTO bank_health_fetches(kind,fetched_at,source_url,status,snapshot_id,run_id,raw_hash) VALUES(?,?,?,?,?,?,?)').run(kind,fetchedAt,url,status,id,runId,rawHash);store.db.exec('COMMIT');return {id:'bank_health_'+kind,status,snapshotId:id,areas:Object.values(data.countries).filter(c=>c.records.some(r=>r[1]!==null)).length};}catch(e){store.db.exec('ROLLBACK');throw e;}
 };
 const failure=({kind,raw,url,fetchedAt,runId,error})=>store.db.prepare("INSERT INTO bank_health_fetches(kind,fetched_at,source_url,status,run_id,raw_hash,error) VALUES(?,?,?,'error',?,?,?)").run(kind,fetchedAt,url,runId,receipt(raw),error);
 const status=(kinds=['npl','capital'])=>Object.entries(BANK_HEALTH_SOURCES).filter(([kind])=>kinds.includes(kind)).map(([kind,spec])=>{const s=latest(kind);return {kind,...spec,snapshot:s?{id:s.id,dataHash:s.data_hash,rawHash:s.raw_hash,fetchedAt:s.fetched_at,sourceUpdated:s.data.sourceUpdated,areas:Object.entries(s.data.countries).filter(([,c])=>c.records.some(r=>r[1]!==null)).map(([code,c])=>({code,label:c.label,firstPeriod:c.records.find(r=>r[1]!==null)[0],lastPeriod:c.records.findLast(r=>r[1]!==null)[0],observations:c.records.filter(r=>r[1]!==null).length}))}:null,lastCheck:store.db.prepare('SELECT * FROM bank_health_fetches WHERE kind=? ORDER BY id DESC LIMIT 1').get(kind)||null};});
 return {latest,save,failure,status,hasData:()=>Boolean(store.db.prepare("SELECT id FROM bank_health_snapshots WHERE kind IN ('npl','capital') LIMIT 1").get())};
}
export async function collectBankHealth(store,{fetcher=fetch,onStart=()=>{},onResult=()=>{},clock=()=>new Date().toISOString(),kinds=['npl','capital']}={}){
 if(!Array.isArray(kinds)||!kinds.length||new Set(kinds).size!==kinds.length||kinds.some(k=>!Object.hasOwn(BANK_HEALTH_SOURCES,k)))throw new Error('银行年度采集来源无效');
 const repo=bankHealthRepository(store),runId=store.startRun('bank-health-panel'),results=[];onStart(runId);const timer=setInterval(()=>{try{store.touchRun(runId);}catch{}},15000);timer.unref();
 try{for(const kind of kinds){const fetchedAt=clock(),url=bankHealthSourceUrl(kind,Number(fetchedAt.slice(0,4))-1);let raw;
  try{const r=await fetcher(url,{signal:AbortSignal.timeout(20000),headers:{'User-Agent':'PrivateEconomicResearch/1.0'}});if(r.url&&new URL(r.url).origin!=='https://api.worldbank.org')throw new Error('银行年度来源跨站跳转');raw=Buffer.from(await r.arrayBuffer());if(raw.length>12_000_000)throw new Error('银行年度响应过大');if(!r.ok)throw new Error('Source HTTP '+r.status);store.touchRun(runId);const result=repo.save({kind,raw,url,fetchedAt,runId});results.push(result);onResult(result);
  }catch(e){repo.failure({kind,raw,url,fetchedAt,runId,error:e.message});const result={id:'bank_health_'+kind,status:'error',error:e.message};results.push(result);onResult(result);}
 }}finally{clearInterval(timer);store.finishRun(runId,results);}return {runId,results};
}
export const collectBankCredit=(store,options={})=>collectBankHealth(store,{...options,kinds:['privateCredit']});
