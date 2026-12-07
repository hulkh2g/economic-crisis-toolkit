import {readFileSync,writeFileSync,mkdirSync,readdirSync,existsSync,renameSync,unlinkSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import vm from 'node:vm';
import {parseFred} from './csv.mjs';
import {today} from './time.mjs';

const project=resolve(fileURLToPath(new URL('..',import.meta.url))),digest=v=>createHash('sha256').update(v).digest('hex');
const read=p=>JSON.parse(readFileSync(p,'utf8')),json=v=>JSON.stringify(v),month=s=>Number(s.slice(0,4))*12+Number(s.slice(5,7))-1,ym=m=>Math.floor(m/12)+'-'+String(m%12+1).padStart(2,'0');
const sourceIds={GS10:'US_HIST_GS10',TB3MS:'US_HIST_TB3MS',AAA:'US_HIST_AAA',BAA:'US_HIST_BAA',INDPRO:'US_HIST_INDPRO',UNRATE:'US_HIST_UNRATE',CPI:'US_HIST_CPI',FEDFUNDS:'FEDFUNDS',US_EBP:'US_EBP',MORTGAGE:'DRSFRMACBS'};
const bookFile='https://shillerdata.com/';
function once(path,bytes){try{writeFileSync(path,bytes,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;if(!readFileSync(path).equals(Buffer.from(bytes)))throw Error('已存档内容校验失败');}}
function atomic(path,value){const tmp=path+'.'+randomUUID()+'.pending';writeFileSync(tmp,json(value));renameSync(tmp,path);}
export function runInference(python,input){return new Promise((resolve,reject)=>{const child=execFile(python,[join(project,'src/systemic-inference.py')],{windowsHide:true,timeout:25000,maxBuffer:20_000_000},(error,out,stderr)=>{if(error){reject(Error(stderr.trim()||error.message));return;}try{resolve(JSON.parse(out));}catch{reject(Error('模型计算响应无法读取'));}});child.stdin.on('error',()=>{});child.stdin.end(json(input));});}
async function download(url,fetcher){const response=await fetcher(url,{signal:AbortSignal.timeout(25000),headers:{'User-Agent':'PrivateEconomicResearch/1.0'}});if(!response.ok)throw Error('公开来源 HTTP '+response.status);const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length>8_000_000)throw Error('公开来源文件超出预期');return bytes;}
export function shillerDownloadURL(html){
 const links=[...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map(m=>m[1].replace(/&amp;/g,'&'));
 const url=links.map(s=>{try{return new URL(s,bookFile);}catch{return null;}}).find(u=>u?.protocol==='https:'&&u.hostname==='img1.wsimg.com'&&/\/ie_data\.xls$/i.test(u.pathname));
 if(!url)throw Error('Shiller官方下载链接发生变化，需要核对来源');return url.href;
}
export function createSystemicLive(store,{directory=store.file&&store.file!==':memory:'?resolve(dirname(store.file),'systemic-live'):null,fetcher=fetch,clock=()=>new Date().toISOString(),date=today,worker=runInference,packPath=join(project,'data/systemic-warning/model-pack.json'),pythonExecutable=null}={}){
 const enabled=Boolean(directory);let running=null;
 const runtimeFile=join(project,'var/systemic-runtime.json');
 const python=pythonExecutable||process.env.SYSTEMIC_PYTHON||(existsSync(runtimeFile)?read(runtimeFile).pythonExecutable:null);
 const engineBox={exports:{}};vm.runInNewContext(readFileSync(join(project,'public/files/systemic-warning-engine.js'),'utf8'),{module:engineBox,exports:engineBox.exports});const engine=engineBox.exports;
 function files(){return !enabled||!existsSync(join(directory,'records'))?[]:readdirSync(join(directory,'records')).filter(n=>/^\d{8}T\d{9}Z-[a-f0-9]{16}\.json$/.test(n)).sort();}
 function history(){let previous=null;return files().map(n=>{const record=read(join(directory,'records',n));const {recordHash,...payload}=record;if(digest(json(payload))!==recordHash||record.previousRecordHash!==previous)throw Error('预测记录或前后关联校验失败');previous=recordHash;return record;});}
 function status(){return enabled&&existsSync(join(directory,'status.json'))?read(join(directory,'status.json')):{enabled,phase:enabled?'not_started':'disabled',latestRecordId:null};}
 function payload(){
  const records=history(),last=records.at(-1)||null,pack=read(packPath),state=status();
  return {available:Boolean(last),researchOnly:true,probabilityCalibrated:false,conditionalOnExpansion:true,liveStateDetectionValidated:false,asof:date(),status:state,latest:last,records:records.map(r=>({id:r.id,recordHash:r.recordHash,generatedAt:r.generatedAt,informationMonth:r.informationMonth,probabilities:r.row.probabilities,activeAlert:r.row.activeAlert,status:r.row.status,modelYear:r.row.fitYear})),dataset:last?{asof:last.informationMonth,rows:[...pack.historicalRows,...last.contextRows,last.row],thresholdFits:pack.thresholdFits,liveRecordId:last.id,generatedAt:last.generatedAt}:null};
 }
 function sourceData(now){
  const statuses=new Map(store.status().map(s=>[s.id,s])),roots={},sources=[],required=['GS10','TB3MS','AAA','BAA','INDPRO','UNRATE'];
  for(const [key,id] of Object.entries(sourceIds)){
   const snapshot=store.latest(id),meta=statuses.get(id),check=meta?.lastCheck,checkedAt=check?.fetched_at||snapshot?.fetched_at;
   const fresh=checkedAt&&Date.parse(now)-Date.parse(checkedAt)<=48*3600_000&&Date.parse(now)>=Date.parse(checkedAt)&&check?.status!=='error';
   if(required.includes(key)&&(!snapshot||!fresh))throw Error(id+' 来源缺失、检查失败或超过48小时未核实');
   roots[key]=snapshot&&fresh?snapshot.records:[];
   sources.push({id,canonical:key,snapshotId:snapshot?.id||null,dataHash:snapshot?.data_hash||null,rawHash:snapshot?.raw_hash||null,checkedAt:checkedAt||null,checkStatus:check?.status||'unavailable',lastObservation:snapshot?.last_period||null,included:Boolean(snapshot&&fresh)});
  }return {roots,sources};
 }
 async function perform(){
  if(!enabled)return {status:'disabled'};
  for(const folder of ['records','sources','inputs','checks'])mkdirSync(join(directory,folder),{recursive:true});
  const lock=join(directory,'refresh.lock');
  if(existsSync(lock)){
   const owner=read(lock);let alive=true;try{process.kill(owner.pid,0);}catch(e){if(e.code==='ESRCH')alive=false;}
   if(alive)throw Error('已有系统性预警检查在运行');renameSync(lock,lock+'.abandoned-'+randomUUID());
  }
  once(lock,json({pid:process.pid,at:clock()}));
  const generatedAt=clock(),asof=date(),attemptId=generatedAt.replace(/[-:.]/g,'')+'-'+randomUUID().slice(0,8);let previousStatus=status();
  atomic(join(directory,'status.json'),{...previousStatus,enabled:true,phase:'running',lastAttemptAt:generatedAt});
  try{
   const pack=read(packPath),year=Number(asof.slice(0,4));if(!pack.validModelYears.includes(year))throw Error('当前年度模型尚未核验，暂停新增概率；旧记录仍可查看');
   if(!python)throw Error('未找到已配置的数据读取运行库，保留已有预测');
   const {roots,sources}=sourceData(generatedAt);
   const stockRequest=(async()=>{const html=await download(bookFile,fetcher),url=shillerDownloadURL(html.toString('utf8')),raw=await download(url,fetcher);if(!raw.subarray(0,8).equals(Buffer.from('d0cf11e0a1b11ae1','hex')))throw Error('Shiller来源不是预期XLS原件');return {raw,url,pageHash:digest(html)};})();
   const employmentURL='https://fred.stlouisfed.org/graph/fredgraph.csv?id=PAYEMS&cosd=1939-01-01&coed='+asof;
   const fetched=await Promise.allSettled([stockRequest,download(employmentURL,fetcher)]);const failed=fetched.find(r=>r.status==='rejected');if(failed)throw failed.reason;
   const stock=fetched[0].value,payroll=fetched[1].value,parsed=parseFred(payroll.toString('utf8'),'PAYEMS').records;
   if(parsed.filter(([,v])=>Number.isFinite(v)).length<600)throw Error('非农就业历史响应不完整');
   roots.PAYEMS=parsed;
   const stockPath=join(directory,'sources',digest(stock.raw)+'.xls');once(stockPath,stock.raw);once(join(directory,'sources',digest(payroll)+'.csv'),payroll);
   sources.push({id:'SHILLER',url:stock.url,rawHash:digest(stock.raw),sourcePageHash:stock.pageHash,checkedAt:generatedAt,included:true},{id:'PAYEMS',url:employmentURL,rawHash:digest(payroll),checkedAt:generatedAt,lastObservation:parsed.at(-1)[0],included:true});
   const months=Array.from({length:month(asof)-month(pack.frozenHistoryEnds)},(_,i)=>ym(month(pack.frozenHistoryEnds)+i+1));
   if(months.length<1)throw Error('当前信息月尚未超过冻结研究期，不能回填为前瞻预测');
   const input={pack,roots,shillerPath:stockPath,months,asof},inferred=await worker(python,input),valid=inferred.rows.filter(r=>r.available);
   const current=valid.find(r=>r.month===asof.slice(0,7));if(!current)throw Error('当前信息月所需指标缺失或已过期，暂停新增概率');
   const prospective=valid.map(r=>({...r,recordKind:r.month===current.month?'recorded_forecast':'reconstructed_context',generatedAt}));
   // No current/future recession label is read here. All new rows remain explicitly conditional on expansion.
   const replay=engine.replay([...pack.historicalRows,...prospective],pack.thresholdFits),latest=replay.at(-1),context=replay.slice(pack.historicalRows.length,-1);
   const inputPayload={roots,sources,quality:inferred.shillerQuality,asof,modelPackHash:digest(readFileSync(packPath))},inputHash=digest(json(inputPayload));
   once(join(directory,'inputs',inputHash+'.json'),json(inputPayload));
   const identity=digest(json({modelPackHash:inputPayload.modelPackHash,informationMonth:current.month,values:current.values,metrics:current.metrics,observations:current.observations,sourceData:sources.map(s=>[s.id,s.dataHash||s.rawHash])}));
   const records=history(),prior=records.at(-1);if(prior&&generatedAt<prior.generatedAt)throw Error('系统时间早于已有预测记录，暂停追加');const same=prior?.identity===identity?prior:null;let record=same;
   if(!same){
    const id=generatedAt.replace(/[-:.]/g,'')+'-'+identity.slice(0,16);
    const body={id,generatedAt,informationMonth:current.month,identity,inputHash,modelPackHash:inputPayload.modelPackHash,probabilityProtocolHash:pack.probabilityProtocolHash,decisionProtocolHash:pack.decisionProtocolHash,previousRecordHash:records.at(-1)?.recordHash||null,row:latest,contextRows:context,sources,shillerQuality:inferred.shillerQuality,researchOnly:true,probabilityCalibrated:false,conditionalOnExpansion:true};
    record={...body,recordHash:digest(json(body))};once(join(directory,'records',id+'.json'),json(record));
   }
   const result={enabled:true,phase:'ready',lastAttemptAt:generatedAt,lastSuccessfulCheckAt:generatedAt,latestRecordId:record.id,latestGeneratedAt:record.generatedAt,informationMonth:record.informationMonth,unchanged:Boolean(same),error:null,requiresRunningServer:true};
   atomic(join(directory,'status.json'),result);once(join(directory,'checks',attemptId+'.json'),json(result));return result;
  }catch(e){const result={...previousStatus,enabled:true,phase:'error',lastAttemptAt:generatedAt,error:e.message,keptLastValidRecord:true};atomic(join(directory,'status.json'),result);once(join(directory,'checks',attemptId+'.json'),json(result));return result;
  }finally{if(existsSync(lock)&&read(lock).pid===process.pid)unlinkSync(lock);}
 }
 function refresh(){if(running)return running;running=perform().finally(()=>{running=null;});return running;}
 return {enabled,refresh,payload,status,history,async close(){if(running)await running;}};
}
