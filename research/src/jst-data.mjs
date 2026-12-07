import {readFileSync} from 'node:fs';
import {bankDataRepository} from './bank-data.mjs';
import {JST_METHOD,JST_SOURCE,jstValues} from './jst-panel.mjs';
import {crisisDirectory} from './crises.mjs';
import {hash} from './store.mjs';

export async function collectJst(store,{fetcher=fetch,clock=()=>new Date().toISOString(),onStart=()=>{},onResult=()=>{}}={}){
 const repo=bankDataRepository(store),runId=store.startRun('jst-history'),fetchedAt=clock();onStart(runId);let result;
 const heartbeat=setInterval(()=>{try{store.touchRun(runId);}catch{}},15000);heartbeat.unref();
 try{const response=await fetcher(JST_SOURCE.url,{signal:AbortSignal.timeout(25000),headers:{'User-Agent':'PrivateEconomicResearch/1.0','Accept':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}});if(!response.ok)throw new Error('JST来源 HTTP '+response.status);const length=Number(response.headers.get('content-length'));if(length>15_000_000)throw new Error('JST文件过大');
  const raw=Buffer.from(await response.arrayBuffer());if(raw.length>15_000_000)throw new Error('JST文件过大');store.touchRun(runId);result=repo.save({kind:'jst',raw,url:JST_SOURCE.url,fetchedAt,runId});
 }catch(e){repo.failure({kind:'jst',url:JST_SOURCE.url,error:e.message,runId,fetchedAt});result={id:'bank_panel_jst',status:'error',error:e.message};}
 finally{clearInterval(heartbeat);}
 onResult(result);store.finishRun(runId,[result]);return {runId,results:[result]};
}
export function jstEvidence(kind){const s=JST_METHOD.sources.find(s=>s.name===kind);if(!s)return null;const bytes=readFileSync(new URL('../data/jst-evidence/'+s.name,import.meta.url));if(hash(bytes)!==s.sha256)throw new Error('JST原文指纹不符');return {...s,bytes};}
export function jstArchive(store){
 const repo=bankDataRepository(store),snapshot=repo.latest('jst'),check=store.db.prepare("SELECT * FROM bank_panel_fetches WHERE kind='jst' ORDER BY id DESC LIMIT 1").get()||null;
 const base={available:Boolean(snapshot),method:JST_METHOD,lastCheck:check,formalProbabilityPublished:false,predictiveModelImplemented:false};if(!snapshot)return {...base,reasons:['尚未建立JST年度工作簿档案。']};
 const directory=crisisDirectory({from:1970,to:2020,type:'banking'}),byName=new Map();for(const r of directory.records.filter(r=>r.startYear>=1970&&r.startYear<=2020)){const key=r.country+'|'+r.startYear;if(!byName.has(key))byName.set(key,[]);byName.get(key).push(r);}
 const countries=Object.values(snapshot.data.countries).map(c=>{
  const rows=c.records.map(row=>{const v=jstValues(row),matches=byName.get(c.imfCountry+'|'+v.year)||[],imf=v.year<1970||v.year>2020?null:matches.some(r=>r.classification==='systemic')?1:matches.length?null:0;
   const narrativePages=JST_METHOD.narrativePages[c.iso3+'-'+v.year]||[];return {...v,imf,imfCases:matches.map(r=>({id:r.id,startYear:r.startYear,startPeriod:r.startPeriod||null,classification:r.classification})),jstOldChanged:v.crisisJST!==null&&v.crisisJST_old!==null&&v.crisisJST!==v.crisisJST_old,imfDiffers:imf!==null&&v.crisisJST!==null&&imf!==v.crisisJST,narrativePdfPages:v.crisisJST===1?narrativePages:[]};});
  return {...Object.fromEntries(Object.entries(c).filter(([k])=>k!=='records')),rows,coverage:Object.fromEntries(['gdp','tloans','hpnom','cpi','creditGdp','realHousePrice','crisisJST','crisisJST_old'].map(k=>{const valid=rows.filter(r=>r[k]!==null);return [k,{n:valid.length,first:valid[0]?.year||null,last:valid.at(-1)?.year||null}];})),onsets:rows.filter(r=>r.crisisJST===1).map(r=>r.year)};
 });
 const all=countries.flatMap(c=>c.rows.map(r=>({...r,code:c.code}))),compare=all.filter(r=>r.imf!==null&&r.crisisJST!==null),old=all.filter(r=>r.crisisJST!==null&&r.crisisJST_old!==null),source={snapshotId:snapshot.id,fetchedAt:snapshot.fetched_at,sourceUrl:snapshot.source_url,rawHash:snapshot.raw_hash,dataHash:snapshot.data_hash,downloadUrl:'/api/jst-raw?snapshot='+snapshot.id};
 const summaries={countries:countries.length,positions:all.length,firstYear:Math.min(...all.map(r=>r.year)),lastYear:Math.max(...all.map(r=>r.year)),jstOnsets:all.filter(r=>r.crisisJST===1).length,oldComparable:old.length,oldChanged:old.filter(r=>r.jstOldChanged).length,imfComparable:compare.length,imfSame:compare.filter(r=>!r.imfDiffers).length,imfDifferent:compare.filter(r=>r.imfDiffers).length,imfUncertain:all.filter(r=>r.year>=1970&&r.year<=2020&&r.imf===null).length};
 const versions=store.db.prepare("SELECT id,fetched_at,raw_hash,data_hash FROM bank_panel_snapshots WHERE kind='jst' ORDER BY id DESC").all();
 return {...base,source,summaries,countries,versions,comparisonCoverage:{from:1970,to:Math.min(2020,directory.manifest.coverage.imfEnd),imfLabelFileHash:hash(readFileSync(new URL('../data/crises.json',import.meta.url))),jstLabelDefinition:'银行危机首年；非持续期',imfDefinition:'既有IMF2026目录的严格系统性首年；带原文注记未强行当负例'},reportHash:hash(JSON.stringify({source,methodHash:hash(JSON.stringify(JST_METHOD)),summaries,labels:hash(readFileSync(new URL('../data/crises.json',import.meta.url)))}))};
}
