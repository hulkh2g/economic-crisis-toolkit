import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fitLogit,cumulative,scoreForecasts,MODEL_CODE_HASH} from './model.mjs';
import {claimsMonthlyYoY,hazards,decomposeInputs,eventDiagnostics,monthIndex,monthDate,MULTI_CODE_HASH,MULTI_SPEC} from './multisignal.mjs';
const cyclesFile=new URL('../data/cycles.json',import.meta.url),digest=value=>createHash('sha256').update(value).digest('hex');
export const US_EXPANSION_CODE_HASH=digest(readFileSync(new URL('./us-expansion.mjs',import.meta.url))+MODEL_CODE_HASH+MULTI_CODE_HASH);
export const usLabelHash=()=>digest(readFileSync(cyclesFile));
const spreadFeature={id:'US_TERM_SPREAD',label:'月均国债利差',unit:'百分点',sourceId:'US_TERM_SPREAD'};
const notes=[
 '以信息月份处于扩张为条件，预测下一个自然月起6/12/24个月内的新衰退首月；不是当前已衰退的概率。',
 '训练与结果检验仅使用事后标签为扩张的起点；不知道当时真实状态时生成的历史估计仍明确为条件估计。',
 '已核实的NBER峰值公告至谷底公告之间暂停新起始估计；谷底公告才恢复，并不表示经济直到公告日才恢复。',
 'USREC与已核实周期目录出现起始或区间冲突时暂停当前估计，等待核验；不能自行补造新公告日期。',
 '每个训练起点需要完整24个月结果、额外24个月标签缓冲；另核对已保存的实际峰谷公告日。1970年代等未知公告日仍采用明确的滞后假设，不称为完全实时标签。',
 '输入仍使用最新修订值和固定发布滞后，没有完整重建真实历史版本。月份0标签也不是NBER逐月发布的实时扩张确认。',
 '历史信息点按月末排列，当前点用实际信息日期；停报期间曲线留空，不用直线或0概率补齐。',
 '固定ridge=2和30%检验阈值，未因本次结果调参；少量独立衰退不足以证明概率可靠。'
];
export const US_SPECS={
 baseline:{id:'us-onset-hazard-research-1.2',region:'US',event:'以当前扩张为条件的NBER新衰退起始月',horizons:[6,12,24],maxHorizon:24,inputLagMonths:1,labelDelayMonths:24,minTrainingOrigins:180,ridge:2,sourceIds:['US_TERM_SPREAD','USREC'],features:[spreadFeature],refit:'每年1月；当前信息月另行拟合',identity:'最新修订数据、扩张条件与公告时间约束的历史研究模拟',notes},
 multisignal:{id:'us-multisignal-hazard-research-1.1',region:'US',event:'以当前扩张为条件的NBER新衰退起始月',horizons:[6,12,24],maxHorizon:24,inputLagMonths:2,labelDelayMonths:24,minTrainingOrigins:120,ridge:2,sourceIds:['US_TERM_SPREAD','US_EBP','ICSA','USREC'],features:MULTI_SPEC.features,refit:'每年1月；年内保持系数',identity:'最新修订数据、扩张条件与公告时间约束的历史研究模拟',notes:[...notes,'候选和利差对照使用相同的扩张起点、两个月滞后、公告约束和检验窗口；旧1.1基准不是这个对照。']}
};
const endOfMonth=m=>new Date(Date.UTC(Math.floor(m/12),m%12+1,0)).toISOString().slice(0,10);
const cyclesOf=dataset=>dataset.records.filter(r=>r.region==='US'&&r.type==='recession');
export function expansionPanel(inputs,labelRecords,asof,spec){
 const maps=inputs.map(records=>new Map(records.filter(([,v])=>Number.isFinite(v)).map(([date,value])=>[monthIndex(date),value]))),labels=new Map(labelRecords.filter(([,v])=>v===0||v===1).map(([date,value])=>[monthIndex(date),value]));
 if(maps.some(m=>!m.size)||!labels.size)throw new Error('模型输入或周期标签没有有效观测');
 const first=Math.max(...maps.map(map=>Math.min(...map.keys())))+spec.inputLagMonths,origins=[];
 for(let m=first;m<=monthIndex(asof);m++){const values=maps.map(map=>map.get(m-spec.inputLagMonths));if(values.every(Number.isFinite))origins.push({m,date:monthDate(m),values,featurePeriod:monthDate(m-spec.inputLagMonths)});}
 return {origins,labels,onsets:new Set([...labels].filter(([m,v])=>v===1&&labels.get(m-1)===0).map(([m])=>m)),firstLabel:Math.min(...labels.keys()),lastLabel:Math.max(...labels.keys())};
}
export function usInformationState(panel,asof,dataset){
 const cycles=cyclesOf(dataset),m=monthIndex(asof),known=new Set(cycles.map(r=>monthIndex(r.startPeriod))),conflicts=[];
 for(const onset of panel.onsets)if(onset<=m&&!known.has(onset))conflicts.push({period:monthDate(onset),reason:'USREC新增起始尚无核验后的公告记录'});
 for(const r of cycles){const start=monthIndex(r.startPeriod),end=monthIndex(r.endPeriod);if(start>m||start<panel.firstLabel||start>panel.lastLabel)continue;
  if(panel.labels.get(start)!==1||(end<=Math.min(m,panel.lastLabel)&&panel.labels.get(end)!==1)||(end+1<=Math.min(m,panel.lastLabel)&&panel.labels.get(end+1)===1))conflicts.push({period:r.startPeriod,reason:'USREC与已核实周期区间不一致'});
 }
 const ongoing=cycles.filter(r=>r.peakAnnouncement&&r.peakAnnouncement<=asof&&(!r.troughAnnouncement||r.troughAnnouncement>asof)).sort((a,b)=>b.startPeriod.localeCompare(a.startPeriod))[0];
 const reason=conflicts.length?'labels_need_review':ongoing?'recognized_without_trough':null;
 return {informationPeriod:monthDate(m).slice(0,7),recognizedOngoingRecession:ongoing?.startPeriod||null,peakAnnouncement:ongoing?.peakAnnouncement||null,troughAnnouncement:ongoing?.troughAnnouncement&&ongoing.troughAnnouncement<=asof?ongoing.troughAnnouncement:null,currentMonthConfirmed:false,conditionalOnExpansion:true,lastLabelPeriod:monthDate(panel.lastLabel).slice(0,7),conflicts,withheldReason:reason,mayForecast:!reason,note:conflicts.length?'周期标签与公告目录需核验，暂停当前新起始估计。':ongoing?'NBER已公布峰值，谷底尚未公告；暂停同类新衰退起始估计。这不表示实际经济一定仍处于衰退。':'当前月份是否已经进入衰退未被确认；概率以当前处于扩张为条件。'};
}
const design=(values,k)=>[...values,(k-12.5)/12,...values.map(v=>v*(k-12.5)/12)];
export function expansionTraining(panel,fitMonth,spec,dataset,fitDate=monthDate(fitMonth)){
 const cycles=cyclesOf(dataset),known=new Set(cycles.map(r=>monthIndex(r.startPeriod))),unverified=[...panel.onsets].filter(m=>!known.has(m)),limit=Math.min(fitMonth-1-spec.labelDelayMonths,panel.lastLabel),origins=[];let unknownAnnouncementOrigins=0;
 for(const o of panel.origins){
  if(panel.labels.get(o.m)!==0||o.m+24>limit||!Array.from({length:25},(_,i)=>panel.labels.has(o.m+i)).every(Boolean))continue;
  if(unverified.some(m=>m>o.m&&m<=o.m+24))continue;
  const originDate=endOfMonth(o.m);if(cycles.some(r=>r.peakAnnouncement&&r.peakAnnouncement<=originDate&&(!r.troughAnnouncement||r.troughAnnouncement>originDate)))continue;
  const relevant=cycles.filter(r=>monthIndex(r.startPeriod)<=o.m+24&&monthIndex(r.endPeriod)>=o.m);
  if(relevant.some(r=>r.peakAnnouncement&&r.peakAnnouncement>fitDate||monthIndex(r.endPeriod)<=o.m+24&&r.troughAnnouncement&&r.troughAnnouncement>fitDate))continue;
  if(relevant.some(r=>!r.peakAnnouncement||!r.troughAnnouncement))unknownAnnouncementOrigins++;origins.push(o);
 }
 const samples=[];for(const o of origins)for(let k=1;k<=24;k++){const y=Number(panel.onsets.has(o.m+k));samples.push({x:design(o.values,k),y,w:1/24,origin:o.m,outcomeMonth:o.m+k});if(y)break;}
 return {origins,samples,unknownAnnouncementOrigins};
}
const probability=(model,values)=>Object.fromEntries(cumulative(hazards(model,values)));
function fitAt(panel,m,spec,dataset,indices,date){
 const training=expansionTraining(panel,m,spec,dataset,date);if(training.origins.length<spec.minTrainingOrigins||!training.samples.some(s=>s.y===1))return null;
 const n=spec.features.length,selected=indices.length===n?training.samples:training.samples.map(s=>({...s,x:[...indices.map(i=>s.x[i]),s.x[n],...indices.map(i=>s.x[n+1+i])]}));
 const model=fitLogit(selected,{ridge:spec.ridge}),weight=selected.reduce((a,s)=>a+s.w,0);return {...model,fitMonth:m,fitDate:date,trainingOrigins:training.origins.length,unknownAnnouncementOrigins:training.unknownAnnouncementOrigins,trainLastOrigin:training.origins.at(-1).m,trainLastOutcome:Math.max(...selected.map(s=>s.outcomeMonth)),baselineHazard:selected.reduce((a,s)=>a+s.y*s.w,0)/weight};
}
function contributions(model,before,after){if(before.length===3)return decomposeInputs(model,before,after);const a=probability(model,before),b=probability(model,after);return {before:a,after:b,contributions:[Object.fromEntries([6,12,24].map(h=>[h,b[h]-a[h]]))]};}
export function runUSExpansion(store,{asof,kind='baseline',dataset=JSON.parse(readFileSync(cyclesFile,'utf8'))}={}){
 const spec=US_SPECS[kind];if(!spec)throw new Error('Unknown US research design');const snapshots=spec.sourceIds.map(id=>store.latest(id));if(snapshots.some(s=>!s))throw new Error('美国研究所需源数据尚未齐备');
 const inputRows=kind==='baseline'?[snapshots[0].records]:[snapshots[0].records,snapshots[1].records,claimsMonthlyYoY(snapshots[2].records)],panel=expansionPanel(inputRows,snapshots.at(-1).records,asof,spec),asofM=monthIndex(asof),state=usInformationState(panel,asof,dataset),fits=new Map(),forecasts=[],controls=[],withheld=[];
 const getFit=(m,date)=>{const fitMonth=kind==='baseline'&&m===asofM?m:Math.floor(m/12)*12,fitDate=kind==='baseline'&&m===asofM?date:monthDate(fitMonth),key=fitMonth+':'+fitDate;if(!fits.has(key))fits.set(key,{candidate:fitAt(panel,fitMonth,spec,dataset,spec.features.map((_,i)=>i),fitDate),control:kind==='multisignal'?fitAt(panel,fitMonth,spec,dataset,[0],fitDate):null});return fits.get(key);};
 const firstYear=kind==='baseline'?1985:1990,knownOnsets=new Set(cyclesOf(dataset).map(r=>monthIndex(r.startPeriod))),unverifiedOnsets=[...panel.onsets].filter(m=>!knownOnsets.has(m));
 for(const o of panel.origins.filter(o=>o.m>=firstYear*12)){
  const date=o.m===asofM?asof:endOfMonth(o.m),information=usInformationState(panel,date,dataset);
  if(!information.mayForecast){withheld.push({date,originMonth:o.m,reason:information.withheldReason,explanation:information.note,recognizedOngoingRecession:information.recognizedOngoingRecession});continue;}
  const models=getFit(o.m,date);if(!models.candidate||(kind==='multisignal'&&!models.control)){withheld.push({date,originMonth:o.m,reason:'insufficient_training',explanation:'完整扩张训练样本不足'});continue;}
  const actual=Object.fromEntries([6,12,24].map(h=>[h,panel.labels.get(o.m)===0&&o.m+h<=panel.lastLabel&&!unverifiedOnsets.some(m=>m>o.m&&m<=o.m+h)&&Array.from({length:h},(_,i)=>panel.labels.has(o.m+i+1)).every(Boolean)?Number([...panel.onsets].some(m=>m>o.m&&m<=o.m+h)):null]));
  const baseline=Object.fromEntries(cumulative(Array(24).fill(models.candidate.baselineHazard))),common={date,originMonth:o.m,featurePeriod:o.featurePeriod,actual,baseline,conditionalOnExpansion:true};
  forecasts.push({...common,values:o.values,probabilities:probability(models.candidate,o.values),fitMonth:models.candidate.fitMonth,trainLastOutcome:models.candidate.trainLastOutcome});if(models.control)controls.push({...common,probabilities:probability(models.control,[o.values[0]])});
 }
 const currentOrigin=forecasts.find(f=>f.originMonth===asofM);let current=null;
 if(currentOrigin&&state.mayForecast){
  const model=getFit(asofM,asof).candidate,reference=model.means.slice(0,spec.features.length),parts=contributions(model,reference,currentOrigin.values);
  current={asof,windowStart:monthDate(asofM+1),informationPeriod:state.informationPeriod,featurePeriod:currentOrigin.featurePeriod,conditionalOnExpansion:true,probabilities:currentOrigin.probabilities,referenceProbabilities:parts.before,model,features:spec.features.map((f,i)=>({...f,value:currentOrigin.values[i],period:currentOrigin.featurePeriod,reference:reference[i],contribution:parts.contributions[i]}))};
  const previous=forecasts.find(f=>f.originMonth===asofM-1);if(previous){const change=contributions(model,previous.values,currentOrigin.values);current.change={previousOrigin:previous.date,previousProbabilities:previous.probabilities,inputContributions:change.contributions,modelRefit:Object.fromEntries([6,12,24].map(h=>[h,change.before[h]-previous.probabilities[h]])),total:Object.fromEntries([6,12,24].map(h=>[h,current.probabilities[h]-previous.probabilities[h]])),identity:'同一最新修订数据版本内相邻信息月份比较；暂停月份不跨越计算，模型重估单列；不是上月实际发布记录'};}
 }
 if(!current&&!withheld.some(r=>r.originMonth===asofM)){state.withheldReason||='missing_input_or_training';state.note=state.mayForecast?'当前所需滞后输入或训练样本不足，未生成估计。':state.note;withheld.push({date:asof,originMonth:asofM,reason:state.withheldReason,explanation:state.note});}
 const lastKnown=Math.min(panel.lastLabel,asofM-1)-24,eligible=(rows,h)=>rows.filter(f=>f.originMonth+h<=lastKnown&&f.actual[h]!==null),metrics=Object.fromEntries([6,12,24].map(h=>[h,scoreForecasts(eligible(forecasts,h),h)])),eventReview=Object.fromEntries([6,12,24].map(h=>[h,eventDiagnostics(eligible(forecasts,h),panel.onsets,h,lastKnown)]));
 const evaluation={firstOrigin:eligible(forecasts,6)[0]?.date,lastOrigin:eligible(forecasts,6).at(-1)?.date,lastOriginByHorizon:Object.fromEntries([6,12,24].map(h=>[h,eligible(forecasts,h).at(-1)?.date])),independentOnsets:[...new Set(eventReview[24].events.map(e=>e.onset))],complete24MonthEvents:eventReview[24].events.filter(e=>e.completeWindow).length,metrics,eventReview,excludedRecessionOrigins:forecasts.filter(f=>panel.labels.get(f.originMonth)===1).length,withheldOrigins:withheld,conditionalOnExpansion:true,nonPandemicMetrics:Object.fromEntries([6,12,24].map(h=>[h,scoreForecasts(eligible(forecasts,h).filter(f=>!(f.originMonth<monthIndex('2020-03-01')&&f.originMonth+h>=monthIndex('2020-03-01'))),h)]))};
 if(kind==='multisignal')evaluation.controlsMetrics=Object.fromEntries([6,12,24].map(h=>[h,scoreForecasts(eligible(controls,h),h)]));
 evaluation.directionChecks=current?spec.features.map((f,i)=>{const before=current.features.map(f=>f.reference),after=[...before];after[i]+=current.model.scales[i];const a=probability(current.model,before),b=probability(current.model,after),expectedSign=i===0?-1:1;return {id:f.id,expectedSign,differences:Object.fromEntries([6,12,24].map(h=>[h,b[h]-a[h]])),consistentAtAllHorizons:[6,12,24].every(h=>(b[h]-a[h])*expectedSign>=0)};}):[];
 const sources=snapshots.map((s,i)=>({id:spec.sourceIds[i],snapshotId:s.id,dataHash:s.data_hash,parents:s.parents,fetchedAt:s.fetched_at,sourceUrl:s.source_url}));sources.push({id:'NBER_ANNOUNCEMENT_CATALOG',snapshotId:null,dataHash:digest(JSON.stringify(dataset)),sourceUrl:'https://www.nber.org/research/business-cycle-dating/business-cycle-dating-committee-announcements'});
 const curve=[...forecasts.map(f=>({...f,status:'conditional_estimate'})),...withheld.map(f=>({...f,probabilities:null,status:'withheld'}))].sort((a,b)=>a.originMonth-b.originMonth),report={schemaVersion:2,spec,codeHash:US_EXPANSION_CODE_HASH,asof,sources,current,state,forecasts,controls,curve,models:[...fits].map(([key,models])=>({key,...models})),evaluation,release:{status:'research_only',formalProbabilityPublished:false,automaticallyPromoted:false,reasons:['按扩张条件重新检验，历史已衰退月份不作为新起始正负样本。','独立检验衰退仅'+evaluation.independentOnsets.length+'次；新口径不等于预测能力已经验证。','最新修订输入、固定滞后和不完整的早期公告档案仍限制实时可靠性。']}};
 report.modelHash=digest(JSON.stringify({spec,codeHash:report.codeHash,asof,sources,models:report.models,current,state}));return report;
}
