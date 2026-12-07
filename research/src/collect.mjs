import {createUSHistoryCollector} from './us-history.mjs';
import {parseCsv,parseFred,parseEurostat,parseEcb,parseBis,calendarYoY,validDate} from './csv.mjs';
import {parseIrelandEurostat} from './ireland-data.mjs';
import {parseCyprusData} from './cyprus-data.mjs';
import {today} from './time.mjs';
import {collectNbsArchive,parseNbsArchive} from './nbs-release.mjs';
import {parseNyfed} from './nyfed-reference.mjs';
import {createNbsDatabaseCollector} from './nbs-database.mjs';
import {createChinaFinanceCollector} from './china-finance.mjs';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function sourceUrl(s,{asof=null,through=today()}={}){
 if(s.provider==='fred'){
  const url=new URL(asof?'https://alfred.stlouisfed.org/graph/alfredgraph.csv':'https://fred.stlouisfed.org/graph/fredgraph.csv');url.searchParams.set('id',s.sourceId);url.searchParams.set('cosd',s.historyStart||'1960-01-01');url.searchParams.set('coed',asof||through);if(asof)url.searchParams.set('vintage_date',asof);return url.href;
 }
 return s.downloadUrl;
}
function researchCsv(text,column){
 const rows=parseCsv(text),header=rows.shift().map(s=>s.trim().toLowerCase()),dateIndex=header.indexOf('date'),index=header.indexOf(column);
 if(dateIndex<0||index<0)throw new Error('Research CSV lacks requested column');
 return rows.map(row=>{const str=row[index]?.trim();return [row[dateIndex],str===''||str==='.'?null:Number(str)];});
}
async function request(url,fetcher){
 let last;
 for(let attempt=0;attempt<3;attempt++){
  try{
   const response=await fetcher(url,{signal:AbortSignal.timeout(18000),headers:{'User-Agent':'PrivateEconomicResearch/1.0 (public economic data research)','Accept':'text/csv, application/json;q=0.9, */*;q=0.1'}});
   if(!response.ok){if([429,502,503,504].includes(response.status)&&attempt<2){const retry=Math.min(30000,Math.max(500,Number(response.headers.get('retry-after')||0)*1000||500*(attempt+1)));await sleep(retry);continue;}const error=new Error('Source HTTP '+response.status);error.status=response.status;throw error;}
   const body=await response.text();if(body.length>30_000_000)throw new Error('Source payload too large');return body;
  }catch(e){if(e.status&&e.status<500&&e.status!==429)throw e;last=e;if(attempt<2)await sleep(500*(attempt+1));}
 }
 throw last;
}
export async function refresh(store,catalog,{ids=null,asof=null,through=today(),fetcher=fetch,clock=()=>new Date().toISOString(),concurrency=3,onStart=()=>{},onResult=()=>{},runContext=null}={}){
 if(!validDate(through)||(asof&&!validDate(asof)))throw new Error('Invalid information cutoff date');
 if(asof&&asof>through)throw new Error('Historical information date cannot be in future');
 const selected=ids?catalog.filter(s=>ids.includes(s.id)||catalog.some(d=>ids.includes(d.id)&&d.provider==='derived'&&d.inputs.includes(s.id))):catalog;
 const runId=store.startRun(asof?'historical:'+asof:'latest');const results=[];onStart(runId);if(runContext){const context={...runContext,id:'__source_date__',status:'context'};results.push(context);onResult(context);}
 const heartbeat=setInterval(()=>{try{store.touchRun(runId);}catch{}},15000);heartbeat.unref();
 const nbsSources=new Map(),nbsRequests=new Map(),nyfedSources=new Map(),collectNbsDatabase=createNbsDatabaseCollector({fetcher,catalog:catalog.filter(s=>s.provider==='nbs_database'),clock}),collectChinaFinance=createChinaFinanceCollector(store,{fetcher,clock}),collectUSHistory=createUSHistoryCollector({fetcher});
 const nbsRequest=url=>{if(!nbsRequests.has(url))nbsRequests.set(url,request(url,fetcher));return nbsRequests.get(url);};
 async function collectOne(s){
  const fetchedAt=clock();
  if(asof&&!s.vintageCandidate){const result={id:s.id,status:'unsupported',reason:'该序列尚未验证历史发布版本'};results.push(result);onResult(result);return;}
  const url=sourceUrl(s,{asof,through});
  try{
   let raw,records,identity;
   if(s.provider==='us_history_jst'){const source=await collectUSHistory(s);raw=source.raw;records=source.records;identity=source.identity;
   }else if(s.provider==='nbs_release'){
    if(!nbsSources.has(s.nbsCategory))nbsSources.set(s.nbsCategory,collectNbsArchive(store,s,{request:nbsRequest,through,clock}));
    const archive=await nbsSources.get(s.nbsCategory),parsed=parseNbsArchive(archive,s.sourceKey,{through});raw=JSON.stringify(archive);records=parsed.records;identity=parsed.identity;
   }else if(s.provider==='nbs_database'){
    const parsed=await collectNbsDatabase(s,through);raw=parsed.raw;records=parsed.records;identity=parsed.identity;
   }else if(s.provider==='china_finance'){
    const parsed=await collectChinaFinance(s,through);raw=parsed.raw;records=parsed.records;identity=parsed.identity;
   }else if(s.provider==='nyfed'){
    if(!nyfedSources.has(url))nyfedSources.set(url,request(url,fetcher).then(raw=>({raw,parsed:parseNyfed(raw,{through})})));
    const source=await nyfedSources.get(url);raw=source.raw;records=source.parsed.records[s.sourceKey];if(!records)throw new Error('纽约联储序列选择无效');identity={basis:source.parsed.identity,sourceKey:s.sourceKey,axis:'information_month',leadMonths:12};
   }else raw=await request(url,fetcher);
   if(s.provider==='fred'){records=parseFred(raw,s.sourceId,asof).records;if(s.sourceId==='USREC'&&records.some(([date,value])=>!date.endsWith('-01')||value!==null&&value!==0&&value!==1))throw new Error('USREC标签必须为月度0/1或缺失；已保留原有效版本');}
   else if(s.provider==='fed_ebp')records=researchCsv(raw,s.sourceId);
   else if(s.countryMacro==='CY'){const parsed=parseCyprusData(raw,s);records=parsed.records;identity=parsed.revisionIdentity;}
   else if(s.provider==='eurostat'){if(s.countryMacro==='IE'){const parsed=parseIrelandEurostat(JSON.parse(raw),s);records=parsed.records;identity=parsed.revisionIdentity;}else records=parseEurostat(JSON.parse(raw),s.sourceDimensions).records;}
   else if(s.provider==='ecb')records=parseEcb(raw,s.sourceKey,{unit:s.sourceUnit,frequency:s.frequency,unitMultiplier:s.sourceUnitMultiplier??null,dimensions:s.sourceDimensions||{}}).records;
   else if(s.provider==='bis')records=parseBis(raw,s.sourceDimensions).records;
   else if(!['nbs_release','nyfed','nbs_database','china_finance','us_history_jst'].includes(s.provider))throw new Error('Unknown source provider');
   records=records.filter(([date])=>date<=(asof||through)&&date>=(s.historyStart||'1960-01-01'));
   if(s.verifiedEnd&&records.some(([date])=>date>s.verifiedEnd))throw new Error('历史标签超出已核验截止日期，需要先核验来源定义：'+s.verifiedEnd);
   store.touchRun(runId);const stored=store.ingest({id:s.id,records,raw,url,identity,vintageDate:asof||'',fetchedAt,runId});
   const valid=records.filter(r=>r[1]!==null),result={id:s.id,...stored,first:valid[0]?.[0],last:valid.at(-1)?.[0]};results.push(result);onResult(result);
  }catch(e){const message=e.message+(e.cause?.code?' ('+e.cause.code+')':'');store.failure({id:s.id,vintageDate:asof||'',url,fetchedAt,error:message,runId});const result={id:s.id,status:'error',error:message};results.push(result);onResult(result);}
 }
 const queue=selected.filter(s=>s.provider!=='derived');let next=0;
 const worker=async()=>{while(next<queue.length){store.touchRun(runId);const s=queue[next++];await collectOne(s);await sleep(120);}};
 try{
  const completed=await Promise.allSettled(Array.from({length:Math.min(concurrency,queue.length)},worker));const rejected=completed.find(r=>r.status==='rejected');if(rejected)throw rejected.reason;
  for(const s of selected.filter(s=>s.provider==='derived')){
   const parents=s.inputs.map(id=>store.latest(id,asof||''));
   if(parents.some(p=>!p)){const result={id:s.id,status:'error',error:'Required source snapshot unavailable'};results.push(result);onResult(result);continue;}
   let records;
   if(s.transform==='yoy')records=calendarYoY(parents[0].records);
   else if(s.transform==='difference'){const right=new Map(parents[1].records);records=parents[0].records.map(([d,v])=>[d,Number.isFinite(v)&&Number.isFinite(right.get(d))?v-right.get(d):null]);}
   else if(s.transform==='ratio100'){const denominator=new Map(parents[1].records);records=parents[0].records.map(([d,v])=>[d,Number.isFinite(v)&&Number.isFinite(denominator.get(d))&&denominator.get(d)!==0?v/denominator.get(d)*100:null]);}
   else throw new Error('Unknown transform');
   const lineage=parents.map(p=>p.id),raw=JSON.stringify({transform:s.transform,parents:lineage,records}),url=s.url||'derived:'+s.inputs.join(',');
   try{store.touchRun(runId);const result={id:s.id,...store.ingest({id:s.id,raw,records,url,parents:lineage,vintageDate:asof||'',fetchedAt:clock(),runId})};results.push(result);onResult(result);}catch(e){store.failure({id:s.id,url,vintageDate:asof||'',fetchedAt:clock(),error:e.message,runId});const result={id:s.id,status:'error',error:e.message};results.push(result);onResult(result);}
  }
 }catch(e){results.push({id:'__run__',status:'error',error:e.message});throw e;}finally{clearInterval(heartbeat);store.finishRun(runId,results);}
 return {runId,results};
}
