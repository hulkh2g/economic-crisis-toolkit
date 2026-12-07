import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
import {fitLogit,cumulative,MODEL_CODE_HASH} from './model.mjs';
import {bankMetrics,BANK_MODEL_CODE_HASH} from './bank-model.mjs';
import {currencyHazardTraining,currencyFalseEpisodes,CURRENCY_MODEL_CODE_HASH} from './currency-model.mjs';
import {currencyMonth,currencyPeriod,currencyOutcome,currencyTrainingGate,currencyLabelHashes} from './currency-sample.mjs';
import {externalSamplePanel,EXTERNAL_SAMPLE_SPEC,EXTERNAL_CODE_HASH} from './external-risk.mjs';
import {fxDataRepository,FX_EXTERNAL_KINDS} from './fx-data.mjs';
const population=JSON.parse(readFileSync(new URL('../data/currency-universe.json',import.meta.url))),directory=JSON.parse(readFileSync(new URL('../data/currency.json',import.meta.url)));
const methodologyBytes=readFileSync(new URL('../data/external-methodology.json',import.meta.url)),methodology=JSON.parse(methodologyBytes),methodRaw=readFileSync(new URL('../data/external-definitions/'+methodology.file,import.meta.url));
if(hash(methodRaw)!==methodology.sha256)throw new Error('经常账户方法原文字节不符');
export const EXTERNAL_MODEL_SPEC={id:'currency-external-hazard-research-1.0',region:'GLOBAL_COUNTRIES',event:'LV2020目录新记录的货币危机起始月',sourceIds:[],horizons:[6,12,24],ridge:2,threshold:.1,sensitivityThresholds:[.05,.1,.3],sampleRules:EXTERNAL_SAMPLE_SPEC,identity:'四输入共同样本的最新修订历史研究；不是当年实际预测',features:[{id:'fx_log_change',label:'滞后汇率变化',unit:'100×对数比',expectedDirection:'higher_risk'},{id:'reserve_log_change',label:'滞后年度储备变化',unit:'100×对数比',expectedDirection:'lower_risk'},{id:'short_debt_reserves',label:'短债 / 含黄金储备',unit:'100×ln(1+原始%/100)',expectedDirection:'higher_risk'},{id:'current_account_gdp',label:'经常账户 / GDP',unit:'GDP的%',expectedDirection:'lower_risk'}],notes:[
 '四项输入与两项对照使用完全相同的训练起点、危险率暴露、1/24权重和评分月份；原两输入模型及其旧报告独立保留。',
 '固定规格：四输入、预测月序及各输入与月序交互；ridge=2；不按检验集调参数、变换、门槛或10%提示线。5%和30%仅作敏感性描述。',
 '每年1月扩展训练，完整24个月结果再留24个月标签缓冲；只采用既往训练样本的均值和标准差。各经济体共享跨国系数。',
 '汇率同比对数变化滞后2个月；年度储备变化、短债比、经常账户均用信息年份减2年。固定滞后不是首次发布日期核验，年度输入重复不增加独立年度观测。',
 '短债原始比值分母含黄金，模型固定使用100×ln(1+原始%/100)；图表和表格保留原始%，不与不含金储备混算。',
 '经常账户长档案不能认作全期统一BPM6：官方方法列第5或6版，另注BPM6数据从2005起。未核实逐国转换年份；2007年起信息月份单列评分，也不证明标准已统一。',
 '起始后60个月是研究排除期，不是恢复日；仅年份标签相关窗口未知。部分1997/98案例可覆盖，但不代表所有亚洲案例。',
 '逐项贡献采用精确Shapley分解；相邻月份的年度重估另列。计算分解不是经济事件的因果证据。',
 '最新修订、当前币种选择、事后标签与跨国重叠窗口仍限制可信度；共同冲击不作独立全球危机次数。',
 '2018年以后标签未知，当前暂停估计；研究比较不自动升级为正式概率，也不给下一次危机日期。'
]};
export const EXTERNAL_MODEL_CODE_HASH=hash(readFileSync(new URL('./external-model.mjs',import.meta.url),'utf8')+EXTERNAL_CODE_HASH+CURRENCY_MODEL_CODE_HASH+MODEL_CODE_HASH+BANK_MODEL_CODE_HASH+hash(methodologyBytes)+methodology.sha256);
export function externalInputKey(store){const repo=fxDataRepository(store);return FX_EXTERNAL_KINDS.map(k=>repo.latest(k)?.data_hash||'missing').join(':')+':'+hash(JSON.stringify(currencyLabelHashes()))+':'+methodology.sha256;}
const horizons=EXTERNAL_MODEL_SPEC.horizons,time=k=>(k-12.5)/12,sigmoid=z=>z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z));
export function externalDesign(values,k,kind='full'){
 if(!['full','pair','time'].includes(kind))throw new Error('未知外部融资模型对照');
 const x=kind==='time'?[]:values.slice(0,kind==='pair'?2:4);if(x.length!==(kind==='time'?0:kind==='pair'?2:4)||!x.every(Number.isFinite))throw new Error('模型输入缺失');return [...x,time(k),...x.map(v=>v*time(k))];
}
export function externalProbabilities(model,values,kind='full'){return Object.fromEntries(cumulative(Array.from({length:24},(_,i)=>{const x=externalDesign(values,i+1,kind);return sigmoid(model.coefficients[0]+x.reduce((z,v,j)=>z+(v-model.means[j])/model.scales[j]*model.coefficients[j+1],0));}),horizons));}
export function compactExternalSamples(exposures,kind='full'){const groups=new Map();for(const r of exposures){const x=externalDesign(r.values,r.k,kind),key=JSON.stringify([x,r.y]),old=groups.get(key);if(old)old.w+=r.w;else groups.set(key,{x,y:r.y,w:r.w});}return [...groups.values()];}
export function fitExternalPanel(panel,fitMonth){
 const gate=currencyTrainingGate(panel,fitMonth);if(!gate.passed)return {fitMonth,gate,model:null,reason:'insufficient_training'};
 const training=currencyHazardTraining(panel,fitMonth);try{
  const fitted={},compactedRows={};for(const kind of ['full','pair','time']){const samples=compactExternalSamples(training.exposures,kind);fitted[kind]=fitLogit(samples,{ridge:EXTERNAL_MODEL_SPEC.ridge});compactedRows[kind]=samples.length;}
  const weight=training.exposures.reduce((n,r)=>n+r.w,0),baselineHazard=training.exposures.reduce((n,r)=>n+r.y*r.w,0)/weight,reference=externalProbabilities(fitted.full,fitted.full.means.slice(0,4)),directionChecks=EXTERNAL_MODEL_SPEC.features.map((feature,j)=>{const values=fitted.full.means.slice(0,4);values[j]+=fitted.full.scales[j];const higher=externalProbabilities(fitted.full,values);return {id:feature.id,expectedDirection:feature.expectedDirection,byHorizon:Object.fromEntries(horizons.map(h=>[h,feature.expectedDirection==='higher_risk'?higher[h]>=reference[h]:higher[h]<=reference[h]]))};});
  return {fitMonth,gate,model:fitted.full,control:fitted.pair,timeControl:fitted.time,baselineHazard,trainingOrigins:training.origins.length,exposures:training.exposures.length,compactedRows,trainingFingerprint:training.fingerprint,matchedModels:['full','pair','time'],trainLastOrigin:training.origins.reduce((n,o)=>Math.max(n,o.m),-Infinity),trainLastOutcome:training.exposures.reduce((n,r)=>Math.max(n,r.outcomeMonth),-Infinity),inputRanges:[0,1,2,3].map(j=>training.origins.reduce(([lo,hi],o)=>[Math.min(lo,o.values[j]),Math.max(hi,o.values[j])],[Infinity,-Infinity])),directionChecks};
 }catch(error){return {fitMonth,gate,model:null,reason:'fit_failed',error:error.message};}
}
// Exact Shapley over changing inputs only: unchanged inputs are dummy players.
export function externalInputContributions(model,before,after){
 const changed=[0,1,2,3].filter(j=>before[j]!==after[j]),n=changed.length,results=Array.from({length:4},()=>Object.fromEntries(horizons.map(h=>[h,0]))),cache=new Map(),factorial=[1,1,2,6,24];
 const at=mask=>{if(!cache.has(mask))cache.set(mask,externalProbabilities(model,before.map((v,j)=>{const index=changed.indexOf(j);return index>=0&&(mask&(1<<index))?after[j]:v;})));return cache.get(mask);};
 for(let j=0;j<n;j++)for(let mask=0;mask<1<<n;mask++){if(mask&(1<<j))continue;let size=0;for(let k=0;k<n;k++)if(mask&(1<<k))size++;const weight=factorial[size]*factorial[n-size-1]/factorial[n],a=at(mask),b=at(mask|(1<<j));for(const h of horizons)results[changed[j]][h]+=weight*(b[h]-a[h]);}return results;
}
const scores=(rows,h,threshold=.1)=>{const m=bankMetrics(rows,h,threshold),valid=rows.filter(r=>r.probabilities&&r.actual[h]!==null);return {...m,timeControlBrier:valid.length?valid.reduce((s,r)=>s+(r.timeControl[h]-r.actual[h])**2,0)/valid.length:null};};
function eventReview(rows,panel,h){
 const events=[];for(const c of panel.caseIndex.values()){if(!c.strict||c.onset<1995*12)continue;const eligible=rows.filter(r=>r.code===c.code&&r.actual[h]===1&&r.eventIds[h].includes(c.id));if(!eligible.length)continue;const alerts=eligible.filter(r=>r.probabilities[h]>=.1),first=alerts[0];events.push({id:c.id,code:c.code,label:c.label,onset:currencyPeriod(c.onset),onsetMonth:c.onset,availableOrigins:eligible.length,completeWindow:eligible.length===h,detected:alerts.length>0,firstAlert:first?currencyPeriod(first.m):null,leadMonths:first?c.onset-first.m:null,maxProbability:Math.max(...eligible.map(r=>r.probabilities[h]))});}return {threshold:.1,events,detectedCases:events.filter(e=>e.detected).length,completeWindowCases:events.filter(e=>e.completeWindow).length,missedCompleteCases:events.filter(e=>e.completeWindow&&!e.detected).map(e=>e.id),falseEpisodes:currencyFalseEpisodes(rows,h)};
}
export function runExternalPanelResearch(panel,{asof,sources=[],labelHashes=currencyLabelHashes()}={}){
 const asofMonth=currencyMonth(asof),maturityEnd=Math.min(panel.lastLabel,asofMonth-25),fits=new Map(),originMap=new Map(panel.origins.map(o=>[o.code+':'+o.m,o])),forecasts=[],countries=[];
 const getFit=m=>{const t=Math.floor(m/12)*12;if(!fits.has(t))fits.set(t,fitExternalPanel(panel,t));return fits.get(t);};
 for(const c of panel.countries){
  const curve=[],labels=panel.labels.get(c.code)||[];
  for(let m=1995*12;m<=asofMonth;m++){
   const o=originMap.get(c.code+':'+m),phase=currencyOutcome(labels,m,0,panel.lastLabel),reasons=[];if(m>panel.lastLabel)reasons.push('labels_not_current');else if(phase.value===null)reasons.push(phase.reason);if(!o)reasons.push('missing_exact_input');
   const annual=String(Math.floor(m/12)-2),base={code:c.code,m,period:currencyPeriod(m),quotePeriod:o?.quotePeriod||currencyPeriod(m-2),quoteReferencePeriod:o?.quoteReferencePeriod||currencyPeriod(m-14),reservePeriod:o?.reservePeriod||annual,reserveReferencePeriod:o?.reserveReferencePeriod||String(Math.floor(m/12)-3),shortDebtPeriod:o?.shortDebtPeriod||annual,currentAccountPeriod:o?.currentAccountPeriod||annual,shortDebtRaw:o?.shortDebtRaw??null,currentAccountRaw:o?.currentAccountRaw??null,values:o?.values||null};
   const fit=reasons.length?null:getFit(m);if(fit&&!fit.model)reasons.push(fit.reason);if(reasons.length){curve.push({...base,status:'withheld',probabilities:null,reasons});continue;}
   const probabilities=externalProbabilities(fit.model,o.values),control=externalProbabilities(fit.control,o.values,'pair'),timeControl=externalProbabilities(fit.timeControl,o.values,'time'),baseline=Object.fromEntries(cumulative(Array(24).fill(fit.baselineHazard),horizons)),outcomes=Object.fromEntries(horizons.map(h=>[h,currencyOutcome(labels,m,h,maturityEnd)])),reference=fit.model.means.slice(0,4),referenceProbabilities=externalProbabilities(fit.model,reference),row={...base,status:'conditional_research',probabilities,control,timeControl,baseline,actual:Object.fromEntries(horizons.map(h=>[h,outcomes[h].value])),eventIds:Object.fromEntries(horizons.map(h=>[h,outcomes[h].eventIds])),fitMonth:fit.fitMonth,extrapolation:o.values.some((v,j)=>v<fit.inputRanges[j][0]||v>fit.inputRanges[j][1]),referenceProbabilities,referenceContributions:externalInputContributions(fit.model,reference,o.values)};
   const previous=curve.at(-1);if(previous?.probabilities&&previous.m===m-1){const prior=externalProbabilities(fit.model,previous.values);row.change={previousPeriod:previous.period,inputs:externalInputContributions(fit.model,previous.values,row.values),refit:Object.fromEntries(horizons.map(h=>[h,prior[h]-previous.probabilities[h]])),total:Object.fromEntries(horizons.map(h=>[h,probabilities[h]-previous.probabilities[h]]))};}curve.push(row);forecasts.push(row);
  }
  const latest=curve.at(-1);countries.push({...c,current:{asof,probabilities:latest?.probabilities||null,reasons:latest?.reasons||[],inputPeriod:latest?.quotePeriod,reservePeriod:latest?.reservePeriod},curve,cases:[...panel.caseIndex.values()].filter(r=>r.code===c.code).map(r=>({id:r.id,strict:r.strict,onsetMonth:r.onset,startMin:r.startMin,startMax:r.startMax})),metrics:Object.fromEntries(horizons.map(h=>[h,scores(curve,h)]))});
 }
 const pairRows=forecasts.map(r=>({...r,probabilities:r.control,control:r.timeControl})),allMetrics=Object.fromEntries(horizons.map(h=>[h,scores(forecasts,h)])),review=Object.fromEntries(horizons.map(h=>[h,eventReview(forecasts,panel,h)])),pairReview=Object.fromEntries(horizons.map(h=>[h,eventReview(pairRows,panel,h)])),years=[...new Set(review[24].events.map(e=>Math.floor(e.onsetMonth/12)))].sort();
 const controls=Object.fromEntries([['pair',pairRows],['time',forecasts.map(r=>({...r,probabilities:r.timeControl,control:r.control}))]].map(([kind,rows])=>[kind,Object.fromEntries(horizons.map(h=>[h,scores(rows,h)]))]));
 const byPeriod=[{id:'early',label:'1995—2006信息月份',from:1995*12,to:2007*12-1},{id:'later',label:'2007年起信息月份（经常账户统计年≥2005）',from:2007*12,to:Infinity}].map(p=>({id:p.id,label:p.label,metrics:Object.fromEntries(horizons.map(h=>{const rows=forecasts.filter(r=>r.m>=p.from&&r.m<=p.to);return [h,{full:scores(rows,h),pair:scores(rows.map(r=>({...r,probabilities:r.control,control:r.timeControl})),h)}];}))}));
 const withoutShock=(start,end)=>Object.fromEntries(horizons.map(h=>{const rows=forecasts.filter(r=>!(r.m<=end&&r.m+h>=start));return [h,{...scores(rows,h),pair:scores(rows.map(r=>({...r,probabilities:r.control,control:r.timeControl})),h)}];}));
 const evaluation={maturityEnd:currencyPeriod(maturityEnd),metrics:allMetrics,controls,eventReview:review,controlEventReview:pairReview,caseCount:review[24].events.length,onsetYears:years,independenceNote:'国家月份、重叠窗口及共同冲击相关；案例不是独立全球危机次数，没有独立试验置信区间。',thresholdSensitivity:Object.fromEntries(EXTERNAL_MODEL_SPEC.sensitivityThresholds.map(t=>[String(t),Object.fromEntries(horizons.map(h=>[h,{...scores(forecasts,h,t),detectedCases:review[h].events.filter(e=>e.maxProbability>=t).length,pairedControl:{...scores(pairRows,h,t),detectedCases:pairReview[h].events.filter(e=>e.maxProbability>=t).length}}]))])),byCountry:countries.map(c=>({code:c.code,label:c.label,metrics:c.metrics})),byPeriod,periodNote:'仅对同一批已生成的逐年历史估计分段评分，未重新训练或证明统一BPM6。',withoutGFC:withoutShock(2008*12,2009*12+11),withoutAsia:withoutShock(1997*12,1998*12+11),directionChecks:[...fits.values()].filter(f=>f.model).map(f=>({fitPeriod:currencyPeriod(f.fitMonth),features:f.directionChecks})),rejectedByReason:Object.fromEntries([...new Set(countries.flatMap(c=>c.curve.flatMap(r=>r.reasons||[])))].map(reason=>[reason,countries.reduce((n,c)=>n+c.curve.filter(r=>r.reasons?.includes(reason)).length,0)]))};
 const report={schemaVersion:1,spec:EXTERNAL_MODEL_SPEC,codeHash:EXTERNAL_MODEL_CODE_HASH,asof,sources,labelHashes,methodology,models:[...fits.values()],countries,evaluation,current:null,state:{lastLabelPeriod:currencyPeriod(panel.lastLabel),withheldReason:'no_global_aggregate'},release:{status:'research_only',formalProbabilityPublished:false,automaticallyPromoted:false,reasons:['修订偏差、发布日期假设、币种选择和统计标准转换尚未消除。','2018年以后标签缺失，当前停报。','同样本比较、拟合通过和计算贡献不等于可信当前概率或经济因果。']}};
 report.modelHash=hash(JSON.stringify({spec:report.spec,codeHash:report.codeHash,asof,sources,labelHashes,methodology,models:report.models}));return report;
}
export function runExternalResearch(store,{asof}={}){
 const repo=fxDataRepository(store),snapshots=FX_EXTERNAL_KINDS.map(k=>repo.latest(k));if(snapshots.some(s=>!s))throw new Error('外部融资四项档案尚未齐备');
 const panel=externalSamplePanel(...snapshots.map(s=>s.data.countries),directory.records.filter(r=>r.type==='currency'),population.countries,{asof});return runExternalPanelResearch(panel,{asof,sources:[...snapshots.map(s=>({id:s.kind,snapshotId:s.id,dataHash:s.data_hash,rawHash:s.raw_hash,sourceUrl:s.source_url,fetchedAt:s.fetched_at})),{id:'LV2020_CURRENCY_ONSETS',snapshotId:null,dataHash:hash(JSON.stringify(currencyLabelHashes())),sourceUrl:directory.manifest.sources.lv2020_onsets.url},{id:methodology.id,snapshotId:null,dataHash:methodology.sha256,sourceUrl:methodology.url}]});
}
