import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fitLogit,cumulative,scoreForecasts,MODEL_CODE_HASH} from './model.mjs';

export const MULTI_SPEC={
 id:'us-multisignal-hazard-research-1.0',region:'US',event:'NBER新一轮衰退起始月',horizons:[6,12,24],
 maxHorizon:24,inputLagMonths:2,labelDelayMonths:24,minTrainingOrigins:120,ridge:2,
 refit:'每年1月；同一自然年内保持系数',identity:'最新修订数据与固定两个月滞后的历史研究模拟',
 features:[
  {id:'US_TERM_SPREAD',label:'月均国债利差',unit:'百分点',sourceId:'US_TERM_SPREAD'},
  {id:'US_EBP',label:'超额债券溢价',unit:'百分点',sourceId:'US_EBP'},
  {id:'ICSA_MONTHLY_YOY',label:'初请失业金月均同比',unit:'%',sourceId:'ICSA'}
 ],
 sourceIds:['US_TERM_SPREAD','US_EBP','ICSA','USREC'],
 notes:[
  '预测窗口从信息月份的下一个自然月起算；本月是否已经开始衰退不在该目标内。正在发生的衰退不重复计为新起始。',
  '全部输入固定滞后两个月。初请按每月不少于3个有效周取平均，再与上年同月比较。',
  '并未逐月重建真实发布日期与数据版本；历史修订偏差仍然存在。',
  '同口径利差对照使用完全相同的起点、滞后和训练范围；旧1.1模型不是这个对照。',
  '每个未来月危险率相乘得到6/12/24个月累计概率；模型内贡献不是经济因果。',
  '固定ridge=2与30%检验阈值，没有根据本次检验挑选最优值。',
  '独立衰退少，候选模型不会因某项指标改善就自动成为正式合格预测。'
 ]
};
export const MULTI_CODE_HASH=createHash('sha256').update(readFileSync(new URL('./multisignal.mjs',import.meta.url))).update(MODEL_CODE_HASH).digest('hex');
export const monthIndex=date=>Number(date.slice(0,4))*12+Number(date.slice(5,7))-1;
export const monthDate=index=>Math.floor(index/12)+'-'+String(index%12+1).padStart(2,'0')+'-01';
const weights=[1/3,1/6,1/3]; // s!(n-s-1)! / n!, n=3; selected below by subset size.

export function claimsMonthlyYoY(records){
 const grouped=new Map();
 for(const [date,value] of records){if(!Number.isFinite(value))continue;const m=monthIndex(date);if(!grouped.has(m))grouped.set(m,[]);grouped.get(m).push(value);}
 const means=new Map([...grouped].filter(([,values])=>values.length>=3).map(([m,values])=>[m,values.reduce((a,b)=>a+b,0)/values.length]));
 return [...means].sort((a,b)=>a[0]-b[0]).map(([m,value])=>[monthDate(m),Number.isFinite(means.get(m-12))&&means.get(m-12)>0?(value/means.get(m-12)-1)*100:null]);
}
const design=(values,k)=>[...values,(k-12.5)/12,...values.map(v=>v*(k-12.5)/12)];
const sigmoid=z=>z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z));
export function hazards(model,values){
 return Array.from({length:24},(_,i)=>{const x=design(values,i+1);return sigmoid(model.coefficients[0]+x.reduce((sum,v,j)=>sum+(v-model.means[j])/model.scales[j]*model.coefficients[j+1],0));});
}
const probabilities=(model,values)=>Object.fromEntries(cumulative(hazards(model,values)));
export function decomposeInputs(model,before,after){
 if(before.length!==3||after.length!==3)throw new Error('Three inputs are required');
 const subsets=Array.from({length:8},(_,mask)=>probabilities(model,after.map((v,i)=>mask&(1<<i)?v:before[i])));
 const contributions=after.map((_,i)=>Object.fromEntries([6,12,24].map(h=>{
  let value=0;for(let mask=0;mask<8;mask++)if(!(mask&(1<<i))){const size=mask.toString(2).replaceAll('0','').length;value+=weights[size]*(subsets[mask|(1<<i)][h]-subsets[mask][h]);}
  return [h,value];
 })));
 return {before:subsets[0],after:subsets[7],contributions};
}
export function multiPanel(inputs,labelRecords,asof){
 const maps=inputs.map(rows=>new Map(rows.filter(([,v])=>Number.isFinite(v)).map(([date,value])=>[monthIndex(date),value])));
 const labels=new Map(labelRecords.filter(([,v])=>v===0||v===1).map(([date,value])=>[monthIndex(date),value]));
 const onsets=new Set([...labels].filter(([m,v])=>v===1&&labels.get(m-1)===0).map(([m])=>m));
 const first=Math.max(...maps.map(m=>Math.min(...m.keys())))+MULTI_SPEC.inputLagMonths,last=monthIndex(asof);
 const origins=[];for(let m=first;m<=last;m++){const values=maps.map(map=>map.get(m-MULTI_SPEC.inputLagMonths));if(values.every(Number.isFinite))origins.push({m,date:monthDate(m),values,featurePeriod:monthDate(m-MULTI_SPEC.inputLagMonths)});}
 return {origins,labels,onsets,lastLabel:Math.max(...labels.keys())};
}
export function multiTraining(panel,fitMonth,featureIndices=[0,1,2]){
 const limit=Math.min(fitMonth-MULTI_SPEC.labelDelayMonths,panel.lastLabel),origins=panel.origins.filter(o=>o.m+24<=limit&&Array.from({length:25},(_,i)=>panel.labels.has(o.m+i)).every(Boolean));
 const samples=[];for(const o of origins)for(let k=1;k<=24;k++){const y=Number(panel.onsets.has(o.m+k));samples.push({x:design(featureIndices.map(i=>o.values[i]),k),y,w:1/24,origin:o.m,outcomeMonth:o.m+k});if(y)break;}
 return {origins,samples};
}
function fitAt(panel,fitMonth,indices){
 const training=multiTraining(panel,fitMonth,indices);if(training.origins.length<MULTI_SPEC.minTrainingOrigins)return null;
 const model=fitLogit(training.samples,{ridge:MULTI_SPEC.ridge});
 return {...model,fitMonth,trainingOrigins:training.origins.length,featureIndices:indices,trainLastOrigin:training.origins.at(-1).m,trainLastOutcome:Math.max(...training.samples.map(s=>s.outcomeMonth)),baselineHazard:training.samples.reduce((s,r)=>s+r.y*r.w,0)/training.samples.reduce((s,r)=>s+r.w,0)};
}
export function eventDiagnostics(forecasts,onsets,horizon,lastKnown){
 const rows=forecasts.filter(f=>f.originMonth+horizon<=lastKnown),threshold=.3;
 const events=[...onsets].sort((a,b)=>a-b).flatMap(m=>{
  const prior=rows.filter(f=>f.originMonth<m&&f.originMonth+horizon>=m);if(!prior.length)return [];
  const alerts=prior.filter(f=>f.probabilities[horizon]>=threshold),first=alerts[0];
  return [{onset:monthDate(m),completeWindow:prior.length===horizon,observedOrigins:prior.length,detected:alerts.length>0,firstAlert:first?.date||null,leadMonths:first?m-first.originMonth:null,peakProbability:Math.max(...prior.map(f=>f.probabilities[horizon]))}];
 });
 const falseSpells=[];for(const f of rows.filter(f=>f.probabilities[horizon]>=threshold&&f.actual[horizon]===0)){
  const prior=falseSpells.at(-1);if(prior&&prior.lastMonth+1===f.originMonth){prior.end=f.date;prior.lastMonth=f.originMonth;prior.origins++;prior.peakProbability=Math.max(prior.peakProbability,f.probabilities[horizon]);}
  else falseSpells.push({start:f.date,end:f.date,lastMonth:f.originMonth,origins:1,peakProbability:f.probabilities[horizon]});
 }
 return {threshold,events,falseAlertSpells:falseSpells.map(({lastMonth,...r})=>r)};
}
export function runMultiResearch(store,{asof}={}){
 const snapshots=MULTI_SPEC.sourceIds.map(id=>store.latest(id));if(snapshots.some(s=>!s))throw new Error('多指标模型所需数据不完整');
 const panel=multiPanel([snapshots[0].records,snapshots[1].records,claimsMonthlyYoY(snapshots[2].records)],snapshots[3].records,asof);
 const fits=new Map(),forecasts=[],controls=[];const getFit=m=>{const year=Math.floor(m/12)*12;if(!fits.has(year))fits.set(year,{candidate:fitAt(panel,year,[0,1,2]),control:fitAt(panel,year,[0])});return fits.get(year);};
 for(const o of panel.origins.filter(o=>o.m>=1990*12)){
  const models=getFit(o.m);if(!models.candidate||!models.control)continue;
  const actual=Object.fromEntries([6,12,24].map(h=>[h,o.m+h<=panel.lastLabel&&Array.from({length:h},(_,i)=>panel.labels.has(o.m+i+1)).every(Boolean)?Number([...panel.onsets].some(m=>m>o.m&&m<=o.m+h)):null]));
  const baseline=Object.fromEntries(cumulative(Array(24).fill(models.candidate.baselineHazard)));
  forecasts.push({date:o.date,originMonth:o.m,values:o.values,featurePeriod:o.featurePeriod,probabilities:probabilities(models.candidate,o.values),baseline,actual,fitMonth:models.candidate.fitMonth});
  controls.push({date:o.date,originMonth:o.m,probabilities:probabilities(models.control,[o.values[0]]),baseline,actual});
 }
 const lastKnown=panel.lastLabel-24,eligible=h=>forecasts.filter(f=>f.originMonth+h<=lastKnown),metrics=Object.fromEntries([6,12,24].map(h=>[h,scoreForecasts(eligible(h),h)]));
 const controlsMetrics=Object.fromEntries([6,12,24].map(h=>[h,scoreForecasts(controls.filter(f=>f.originMonth+h<=lastKnown),h)]));
 const eventReview=Object.fromEntries([6,12,24].map(h=>[h,eventDiagnostics(forecasts,panel.onsets,h,lastKnown)]));
 const onsetDates=[...new Set(eventReview[24].events.map(e=>e.onset))];
 const currentOrigin=forecasts.find(f=>f.originMonth===monthIndex(asof));let current=null;
 if(currentOrigin){
  const model=getFit(currentOrigin.originMonth).candidate,reference=model.means.slice(0,3),decomposition=decomposeInputs(model,reference,currentOrigin.values);
  current={asof,windowStart:monthDate(currentOrigin.originMonth+1),featurePeriod:currentOrigin.featurePeriod,probabilities:currentOrigin.probabilities,features:MULTI_SPEC.features.map((feature,i)=>({...feature,value:currentOrigin.values[i],period:currentOrigin.featurePeriod,reference:reference[i],contribution:decomposition.contributions[i]})),referenceProbabilities:decomposition.before,model};
  const previous=forecasts.find(f=>f.originMonth===currentOrigin.originMonth-1);
  if(previous){const changes=decomposeInputs(model,previous.values,currentOrigin.values),reestimated=changes.before;current.change={previousOrigin:previous.date,previousProbabilities:previous.probabilities,inputContributions:changes.contributions,modelRefit:Object.fromEntries([6,12,24].map(h=>[h,reestimated[h]-previous.probabilities[h]])),total:Object.fromEntries([6,12,24].map(h=>[h,currentOrigin.probabilities[h]-previous.probabilities[h]])),identity:'同一最新修订数据版本内的相邻信息月份比较；不是上月真实发布记录'};}
 }
 const sources=snapshots.map((s,i)=>({id:MULTI_SPEC.sourceIds[i],snapshotId:s.id,dataHash:s.data_hash,parents:s.parents,fetchedAt:s.fetched_at,sourceUrl:s.source_url}));
 const directionChecks=current?MULTI_SPEC.features.map((feature,i)=>{
  const before=current.features.map(f=>f.reference),after=[...before];after[i]+=current.model.scales[i];const p=probabilities(current.model,before),shifted=probabilities(current.model,after),expectedSign=i===0?-1:1;
  return {id:feature.id,expectedSign,shift:current.model.scales[i],differences:Object.fromEntries([6,12,24].map(h=>[h,shifted[h]-p[h]])),consistentAtAllHorizons:[6,12,24].every(h=>(shifted[h]-p[h])*expectedSign>=0)};
 }):[];
 const report={spec:MULTI_SPEC,codeHash:MULTI_CODE_HASH,asof,sources,current,forecasts,controls,models:[...fits].map(([fitMonth,models])=>({fitMonth,...models})),evaluation:{firstOrigin:eligible(6)[0]?.date,lastOrigin:eligible(6).at(-1)?.date,lastOriginByHorizon:Object.fromEntries([6,12,24].map(h=>[h,eligible(h).at(-1)?.date])),independentOnsets:onsetDates,complete24MonthEvents:eventReview[24].events.filter(e=>e.completeWindow).length,metrics,controlsMetrics,eventReview,directionChecks,nonPandemicMetrics:Object.fromEntries([6,12,24].map(h=>[h,scoreForecasts(eligible(h).filter(f=>!(f.originMonth<2020*12+2&&f.originMonth+h>=2020*12+2)),h)]))},release:{status:'research_only',formalProbabilityPublished:false,automaticallyPromoted:false,reasons:['独立衰退起始仅'+onsetDates.length+'次，其中24个月观察窗口完整的有'+eventReview[24].events.filter(e=>e.completeWindow).length+'次。','历史数据为最新修订版本，固定两个月滞后不能替代真实历史可见数据。','这是预先固定的候选方案；结果未经独立的新样本确认，不自动发布为正式概率。']}};
 report.modelHash=createHash('sha256').update(JSON.stringify({spec:MULTI_SPEC,codeHash:MULTI_CODE_HASH,asof,sources: sources.map(({fetchedAt,...s})=>s),models:report.models,current})).digest('hex');return report;
}
