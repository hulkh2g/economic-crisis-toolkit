import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {hash} from './store.mjs';
import {fitLogit,cumulative,MODEL_CODE_HASH} from './model.mjs';
import {bankMetrics,BANK_MODEL_CODE_HASH} from './bank-model.mjs';
import {CURRENCY_SAMPLE_SPEC,CURRENCY_SAMPLE_CODE_HASH,currencyMonth,currencyPeriod,currencyOutcome,currencySamplePanel,currencyTraining,currencyTrainingGate,currencyLabelHashes} from './currency-sample.mjs';
import {fxDataRepository} from './fx-data.mjs';
const population=JSON.parse(readFileSync(new URL('../data/currency-universe.json',import.meta.url))),directory=JSON.parse(readFileSync(new URL('../data/currency.json',import.meta.url)));
export const CURRENCY_MODEL_SPEC={id:'currency-fx-reserves-hazard-research-1.0',region:'GLOBAL_COUNTRIES',event:'LV2020目录新记录的货币危机起始月',sourceIds:[],horizons:[6,12,24],ridge:2,threshold:.1,sensitivityThresholds:[.05,.1,.3],sampleRules:CURRENCY_SAMPLE_SPEC,identity:'最新修订输入、事后起始标签与固定信息滞后的跨国历史研究；不是当年实际预测',features:[{id:'fx_log_change',label:'滞后汇率变化',unit:'100×对数比',expectedDirection:'higher_risk'},{id:'reserve_log_change',label:'滞后年度储备变化',unit:'100×对数比',expectedDirection:'lower_risk'}],notes:['各经济体使用自己的输入，共享跨国系数；不生成全球平均或欧元区平均概率。','后续6/12/24个完整自然月的新目录起始，既不表示当前是否已在危机，也不预测精确发生日。','训练为每年1月扩展样本；使用完整24个月结果与额外24个月标签缓冲，门槛固定，不按检验结果调参。','汇率单项对照、仅含预测月序的对照和恒定危险率使用同一批训练起点与危险率暴露，按同一验证样本评分。','年度储备变化一年内重复使用不增加独立观测，国别与重叠窗口相关；共同冲击不能当成多轮独立全球危机。','起始后60个月是研究排除期，不是作者给出的危机持续期或恢复日期；只有年份的标签相交窗口保留未知。','固定10%研究提示线、5%/30%敏感性只作描述，未用验证结果挑选阈值。','2018年后没有续编标签，当前不生成概率；未知、断点、来源缺失不补0或沿用旧值。','完整历史版本与发布日期未重建，当前币种取样存在选择偏差，拟合与运行检查通过不等于概率校准合格。']};
export const CURRENCY_MODEL_CODE_HASH=hash(readFileSync(new URL('./currency-model.mjs',import.meta.url),'utf8')+CURRENCY_SAMPLE_CODE_HASH+MODEL_CODE_HASH+BANK_MODEL_CODE_HASH);
export function currencyInputKey(store){const repo=fxDataRepository(store);return ['monthly','reserves'].map(k=>repo.latest(k)?.data_hash||'missing').join(':')+':'+hash(JSON.stringify(currencyLabelHashes()));}
const horizons=CURRENCY_MODEL_SPEC.horizons,time=k=>(k-12.5)/12,sigmoid=z=>z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z));
export function currencyDesign(values,k,kind='full'){
 if(kind==='time')return [time(k)];
 if(kind==='quote')return [values[0],time(k),values[0]*time(k)];
 if(kind!=='full')throw new Error('未知货币模型对照');return [values[0],values[1],time(k),values[0]*time(k),values[1]*time(k)];
}
export function currencyProbabilities(model,values,kind='full'){
 return Object.fromEntries(cumulative(Array.from({length:24},(_,i)=>{const x=currencyDesign(values,i+1,kind);return sigmoid(model.coefficients[0]+x.reduce((z,v,j)=>z+(v-model.means[j])/model.scales[j]*model.coefficients[j+1],0));}),horizons));
}
export function currencyHazardTraining(panel,fitMonth){
 const origins=currencyTraining(panel,fitMonth),exposures=[],fingerprint=createHash('sha256');
 for(const o of origins)for(let k=1;k<=24;k++){
  const y=Number((panel.labels.get(o.code)||[]).some(c=>c.strict&&c.onset===o.m+k)),row={code:o.code,origin:o.m,outcomeMonth:o.m+k,k,y,w:1/24,values:o.values};exposures.push(row);fingerprint.update(JSON.stringify(row)+'\n');if(y)break;
 }
 return {origins,exposures,fingerprint:fingerprint.digest('hex')};
}
// Group only identical x AND y. Summing their weights preserves the Bernoulli objective exactly.
export function compactCurrencySamples(exposures,kind='full'){
 const groups=new Map();for(const r of exposures){const x=currencyDesign(r.values,r.k,kind),key=JSON.stringify([x,r.y]),old=groups.get(key);if(old)old.w+=r.w;else groups.set(key,{x,y:r.y,w:r.w});}return [...groups.values()];
}
export function fitCurrencyPanel(panel,fitMonth){
 const gate=currencyTrainingGate(panel,fitMonth);if(!gate.passed)return {fitMonth,gate,model:null,reason:'insufficient_training'};
 const training=currencyHazardTraining(panel,fitMonth);try{
  const models={},compactedRows={};for(const kind of ['full','quote','time']){const samples=compactCurrencySamples(training.exposures,kind);models[kind]=fitLogit(samples,{ridge:CURRENCY_MODEL_SPEC.ridge});compactedRows[kind]=samples.length;}
  const total=training.exposures.reduce((n,r)=>n+r.w,0),baselineHazard=training.exposures.reduce((n,r)=>n+r.y*r.w,0)/total,reference=currencyProbabilities(models.full,models.full.means.slice(0,2));
  const directionChecks=CURRENCY_MODEL_SPEC.features.map((feature,j)=>{const values=models.full.means.slice(0,2);values[j]+=models.full.scales[j];const higher=currencyProbabilities(models.full,values);return {id:feature.id,expectedDirection:feature.expectedDirection,byHorizon:Object.fromEntries(horizons.map(h=>[h,feature.expectedDirection==='higher_risk'?higher[h]>=reference[h]:higher[h]<=reference[h]]))};});
  return {fitMonth,gate,model:models.full,control:models.quote,timeControl:models.time,baselineHazard,trainingOrigins:training.origins.length,exposures:training.exposures.length,compactedRows,trainingFingerprint:training.fingerprint,matchedModels:['full','quote','time'],trainLastOrigin:training.origins.reduce((n,o)=>Math.max(n,o.m),-Infinity),trainLastOutcome:training.exposures.reduce((n,r)=>Math.max(n,r.outcomeMonth),-Infinity),inputRanges:[0,1].map(j=>training.origins.reduce(([lo,hi],o)=>[Math.min(lo,o.values[j]),Math.max(hi,o.values[j])],[Infinity,-Infinity])),directionChecks};
 }catch(error){return {fitMonth,gate,model:null,reason:'fit_failed',error:error.message};}
}
export function currencyInputContributions(model,before,after){
 const base=currencyProbabilities(model,before),next=currencyProbabilities(model,after),a=currencyProbabilities(model,[after[0],before[1]]),b=currencyProbabilities(model,[before[0],after[1]]);
 return [Object.fromEntries(horizons.map(h=>[h,((a[h]-base[h])+(next[h]-b[h]))/2])),Object.fromEntries(horizons.map(h=>[h,((b[h]-base[h])+(next[h]-a[h]))/2]))];
}
export function currencyProbabilityChange(model,before,after){
 const oldAtNewFit=currencyProbabilities(model,before.values);return {inputs:currencyInputContributions(model,before.values,after.values),refit:Object.fromEntries(horizons.map(h=>[h,oldAtNewFit[h]-before.probabilities[h]])),total:Object.fromEntries(horizons.map(h=>[h,after.probabilities[h]-before.probabilities[h]]))};
}
export function currencyFalseEpisodes(rows,h,threshold=CURRENCY_MODEL_SPEC.threshold){
 const episodes=[];for(const r of rows.filter(r=>r.probabilities&&r.actual[h]===0&&r.probabilities[h]>=threshold).sort((a,b)=>a.code.localeCompare(b.code)||a.m-b.m)){
  const previous=episodes.at(-1);if(previous&&previous.code===r.code&&previous.endMonth+1===r.m){previous.endMonth=r.m;previous.end=currencyPeriod(r.m);previous.origins++;previous.maxProbability=Math.max(previous.maxProbability,r.probabilities[h]);}else episodes.push({code:r.code,start:currencyPeriod(r.m),end:currencyPeriod(r.m),startMonth:r.m,endMonth:r.m,origins:1,maxProbability:r.probabilities[h]});
 }return episodes;
}
function eventReview(rows,panel,h){
 const events=[];for(const c of panel.caseIndex.values()){
  if(!c.strict||c.onset<1995*12)continue;const eligible=rows.filter(r=>r.code===c.code&&r.actual[h]===1&&r.eventIds[h].includes(c.id));if(!eligible.length)continue;const alerts=eligible.filter(r=>r.probabilities[h]>=CURRENCY_MODEL_SPEC.threshold),first=alerts[0];
  events.push({id:c.id,code:c.code,label:c.label,onset:currencyPeriod(c.onset),onsetMonth:c.onset,availableOrigins:eligible.length,completeWindow:eligible.length===h,detected:alerts.length>0,firstAlert:first?currencyPeriod(first.m):null,leadMonths:first?c.onset-first.m:null,maxProbability:Math.max(...eligible.map(r=>r.probabilities[h]))});
 }return {threshold:CURRENCY_MODEL_SPEC.threshold,events,detectedCases:events.filter(e=>e.detected).length,completeWindowCases:events.filter(e=>e.completeWindow).length,missedCompleteCases:events.filter(e=>e.completeWindow&&!e.detected).map(e=>e.id),falseEpisodes:currencyFalseEpisodes(rows,h)};
}
const metrics=(rows,h,threshold=CURRENCY_MODEL_SPEC.threshold)=>({...bankMetrics(rows,h,threshold),timeControlBrier:rows.some(r=>r.actual[h]!==null)?rows.filter(r=>r.actual[h]!==null).reduce((n,r)=>n+(r.timeControl[h]-r.actual[h])**2,0)/rows.filter(r=>r.actual[h]!==null).length:null});
export function runCurrencyPanelResearch(panel,{asof,sources=[],labelHashes=currencyLabelHashes()}={}){
 const asofMonth=currencyMonth(asof),maturityEnd=Math.min(panel.lastLabel,asofMonth-1-CURRENCY_SAMPLE_SPEC.labelBufferMonths),fits=new Map(),originMap=new Map(panel.origins.map(o=>[o.code+':'+o.m,o])),forecasts=[],countries=[];
 const getFit=m=>{const fitMonth=Math.floor(m/12)*12;if(!fits.has(fitMonth))fits.set(fitMonth,fitCurrencyPanel(panel,fitMonth));return fits.get(fitMonth);};
 for(const c of panel.countries){
  const curve=[],labels=panel.labels.get(c.code)||[];for(let m=1995*12;m<=asofMonth;m++){
   const origin=originMap.get(c.code+':'+m),phase=currencyOutcome(labels,m,0,panel.lastLabel),reasons=[];
   if(m>panel.lastLabel)reasons.push('labels_not_current');else if(phase.value===null)reasons.push(phase.reason);if(!origin)reasons.push('missing_exact_input');
   const base={code:c.code,m,period:currencyPeriod(m),quotePeriod:origin?.quotePeriod||currencyPeriod(m-2),quoteReferencePeriod:origin?.quoteReferencePeriod||currencyPeriod(m-14),reservePeriod:origin?.reservePeriod||String(Math.floor(m/12)-2),reserveReferencePeriod:origin?.reserveReferencePeriod||String(Math.floor(m/12)-3),values:origin?.values||null};
   const fit=reasons.length?null:getFit(m);if(fit&&!fit.model)reasons.push(fit.reason);if(reasons.length){curve.push({...base,probabilities:null,status:'withheld',reasons});continue;}
   const probabilities=currencyProbabilities(fit.model,origin.values),control=currencyProbabilities(fit.control,origin.values,'quote'),timeControl=currencyProbabilities(fit.timeControl,origin.values,'time'),baseline=Object.fromEntries(cumulative(Array(24).fill(fit.baselineHazard),horizons)),outcomes=Object.fromEntries(horizons.map(h=>[h,currencyOutcome(labels,m,h,maturityEnd)]));
   const reference=fit.model.means.slice(0,2),row={...base,status:'conditional_research',probabilities,control,timeControl,baseline,referenceProbabilities:currencyProbabilities(fit.model,reference),referenceContributions:currencyInputContributions(fit.model,reference,origin.values),actual:Object.fromEntries(horizons.map(h=>[h,outcomes[h].value])),eventIds:Object.fromEntries(horizons.map(h=>[h,outcomes[h].eventIds])),unscoredReasons:Object.fromEntries(horizons.map(h=>[h,outcomes[h].reason])),fitMonth:fit.fitMonth,trainLastOutcome:fit.trainLastOutcome,extrapolation:origin.values.some((v,j)=>v<fit.inputRanges[j][0]||v>fit.inputRanges[j][1])};
   const previous=curve.at(-1);if(previous?.probabilities&&previous.m===m-1)row.change={previousPeriod:previous.period,...currencyProbabilityChange(fit.model,previous,row)};curve.push(row);forecasts.push(row);
  }
  const latest=curve.at(-1);countries.push({...c,current:{asof,probabilities:latest?.probabilities||null,reasons:latest?.reasons||[],inputPeriod:latest?.quotePeriod,reservePeriod:latest?.reservePeriod},curve,cases:[...panel.caseIndex.values()].filter(r=>r.code===c.code).map(r=>({id:r.id,strict:r.strict,onsetMonth:r.onset,startMin:r.startMin,startMax:r.startMax})),metrics:Object.fromEntries(horizons.map(h=>[h,metrics(curve.filter(r=>r.probabilities),h)]))});
 }
 const scores=Object.fromEntries(horizons.map(h=>[h,metrics(forecasts,h)])),review=Object.fromEntries(horizons.map(h=>[h,eventReview(forecasts,panel,h)])),years=[...new Set(review[24].events.map(e=>Math.floor(e.onsetMonth/12)))].sort(),blocks=[];
 for(const year of years){const last=blocks.at(-1);if(last&&year<=last.at(-1)+1)last.push(year);else blocks.push([year]);}
 const controls=Object.fromEntries(['quote','time'].map(kind=>[kind,Object.fromEntries(horizons.map(h=>[h,bankMetrics(forecasts.map(r=>({...r,probabilities:r[kind==='quote'?'control':'timeControl'],control:r.timeControl})),h,CURRENCY_MODEL_SPEC.threshold)]))]));
 const evaluation={maturityEnd:currencyPeriod(maturityEnd),metrics:scores,controls,eventReview:review,caseCount:review[24].events.length,onsetYears:years,adjacentYearBlocks:blocks,independenceNote:'国家月份、重叠窗口、同年/相邻年案例均相关；年份分组也不代表独立全球危机，未给出独立试验置信区间。',thresholdSensitivity:Object.fromEntries(CURRENCY_MODEL_SPEC.sensitivityThresholds.map(t=>[String(t),Object.fromEntries(horizons.map(h=>[h,{...metrics(forecasts,h,t),detectedCases:review[h].events.filter(e=>e.maxProbability>=t).length}]))])),byCountry:countries.map(c=>({code:c.code,label:c.label,metrics:c.metrics})),byOnsetBlock:blocks.map(years=>({years,caseIds:review[24].events.filter(e=>years.includes(Math.floor(e.onsetMonth/12))).map(e=>e.id)})),withoutGFC:Object.fromEntries(horizons.map(h=>[h,metrics(forecasts.filter(r=>!(r.m<=2009*12+11&&r.m+h>=2008*12)),h)])),directionChecks:[...fits.values()].filter(f=>f.model).map(f=>({fitPeriod:currencyPeriod(f.fitMonth),features:f.directionChecks})),rejectedByReason:Object.fromEntries([...new Set(countries.flatMap(c=>c.curve.flatMap(r=>r.reasons||[])))].map(reason=>[reason,countries.reduce((n,c)=>n+c.curve.filter(r=>r.reasons?.includes(reason)).length,0)]))};
 const report={schemaVersion:1,spec:CURRENCY_MODEL_SPEC,codeHash:CURRENCY_MODEL_CODE_HASH,asof,sources,labelHashes,models:[...fits.values()],countries,evaluation,current:null,state:{lastLabelPeriod:currencyPeriod(panel.lastLabel),withheldReason:'no_global_aggregate',note:'按经济体查看历史研究，当前标签不足，不生成全球或现时危机日期。'},release:{status:'research_only',formalProbabilityPublished:false,automaticallyPromoted:false,reasons:['最新修订输入、滞后假设、当前币种取样和事后标签未消除前视/修订偏差。','2018年以后标签缺失，不能检验近期事件或生成当前货币危机概率。','模型对照、校准、阈值和方向检验供审阅，不自动升级；重叠起点不作独立验证次数。']}};
 report.modelHash=hash(JSON.stringify({spec:report.spec,codeHash:report.codeHash,asof,sources,labelHashes,models:report.models}));return report;
}
export function runCurrencyResearch(store,{asof}={}){
 const repo=fxDataRepository(store),snapshots=['monthly','reserves'].map(k=>repo.latest(k));if(snapshots.some(s=>!s))throw new Error('货币研究所需月度汇率或年度储备档案缺失');
 const panel=currencySamplePanel(snapshots[0].data.countries,snapshots[1].data.countries,directory.records.filter(r=>r.type==='currency'),population.countries,{asof,lastLabel:directory.manifest.coverage.lv2020End*12+11,kind:'common'}),labelHashes=currencyLabelHashes();
 return runCurrencyPanelResearch(panel,{asof,labelHashes,sources:[...snapshots.map(s=>({id:s.kind==='monthly'?'BIS_FX_MONTHLY':'WDI_RESERVES_ANNUAL',snapshotId:s.id,dataHash:s.data_hash,rawHash:s.raw_hash,sourceUrl:s.source_url,fetchedAt:s.fetched_at})),{id:'LV2020_CURRENCY_ONSETS',snapshotId:null,dataHash:hash(JSON.stringify(labelHashes)),sourceUrl:directory.manifest.sources.lv2020_onsets.url}]});
}
