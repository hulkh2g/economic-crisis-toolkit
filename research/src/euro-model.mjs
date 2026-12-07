import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fitLogit,cumulative,scoreForecasts,MODEL_CODE_HASH} from './model.mjs';

const cyclesFile=new URL('../data/cycles.json',import.meta.url);
const digest=value=>createHash('sha256').update(value).digest('hex');
export const EURO_CODE_HASH=digest(readFileSync(new URL('./euro-model.mjs',import.meta.url))+MODEL_CODE_HASH);
export const euroLabelHash=()=>digest(readFileSync(cyclesFile));
export const quarterIndex=value=>Number(value.slice(0,4))*4+(value.includes('-Q')?Number(value.at(-1))-1:Math.floor((Number(value.slice(5,7))-1)/3));
export const quarterPeriod=q=>Math.floor(q/4)+'-Q'+(q%4+1);
export const quarterStart=q=>Math.floor(q/4)+'-'+String((q%4)*3+1).padStart(2,'0')+'-01';
export const quarterEnd=q=>new Date(Date.UTC(Math.floor(q/4),(q%4+1)*3,0)).toISOString().slice(0,10);
export const EURO_SPEC={id:'ea-esi-quarter-hazard-research-1.0',region:'EA',regionLabel:'欧元区',frequency:'Q',event:'CEPR欧元区新衰退首季',horizons:[6,12,24],horizonQuarters:{6:2,12:4,24:8},maxHorizonQuarters:8,inputLagQuarters:1,labelDelayQuarters:8,minTrainingOrigins:40,ridge:2,sourceIds:['EA21_ESI'],identity:'最新修订ESI、固定一季滞后与实际认定日约束的季度研究模拟',refit:'每年1月重新拟合，年内保持系数',features:[{id:'EA_ESI_Q_MEAN',sourceId:'EA21_ESI',label:'经济景气指数季度均值',unit:'指数（长期均值100）'},{id:'EA_ESI_Q_CHANGE',sourceId:'EA21_ESI',label:'景气季度均值变化',unit:'指数点'}],notes:[
 '以信息季度处于扩张为条件，预测后续2/4/8个完整季度的新衰退首季；不包含尚未结束的当前季度。不是从今天起精确滚动6/12/24个月。',
 '输入为上一完整季度的ESI均值及其相对前一季度变化，每季须有3个有效月；不填补缺失，不把月度景气观察当作衰退发生日。',
 'ESI为EA21固定组成口径；CEPR历史周期地域有组成变化，二者并非完全相同。指数水平及变化来自同一指标，不是两份独立证据。',
 '训练仅使用扩张起点、完整8季结果、额外8季标签滞后，并要求实际认定公告已经发布。1970—1993周期不在2003-09-22前作为已知标签使用。',
 '历史ESI采用最新修订值，其季调与长期标准化可能包含后来的信息；因此不是严格实时回测，也不是历史真实发布预测。',
 '只有少量独立衰退，固定30%提示阈值并非已验证行动线；不自动发布正式合格概率。'
]};

export function quarterlySentiment(records){
 const grouped=new Map();
 for(const [date,value] of records){if(!Number.isFinite(value))continue;const q=quarterIndex(date);if(!grouped.has(q))grouped.set(q,new Map());grouped.get(q).set(date.slice(0,7),value);}
 const means=new Map([...grouped].filter(([,months])=>months.size===3).map(([q,months])=>[q,[...months.values()].reduce((a,b)=>a+b,0)/3]));
 return new Map([...means].filter(([q])=>means.has(q-1)).map(([q,mean])=>[q,[mean,mean-means.get(q-1)]]));
}
export function quarterLabels(dataset){
 const cycles=dataset.records.filter(r=>r.region==='EA'&&r.type==='recession'),last=quarterIndex(dataset.manifest.coverage.eaLastObservation),labels=new Map(),recognized=new Map();
 for(let q=1970*4;q<=last;q++){
  const recession=cycles.find(r=>q>=quarterIndex(r.startPeriod)&&q<=quarterIndex(r.endPeriod));labels.set(q,recession?1:0);
  const earlier=cycles.filter(r=>quarterIndex(r.endPeriod)<q).sort((a,b)=>quarterIndex(b.endPeriod)-quarterIndex(a.endPeriod))[0];
  const announcement=recession?recession.peakAnnouncement:earlier?earlier.troughAnnouncement:'2003-09-22';
  recognized.set(q,announcement?[announcement,'2003-09-22',quarterEnd(q)].sort().at(-1):null);
 }
 return {labels,recognized,cycles,lastLabel:last,onsets:new Set(cycles.map(r=>quarterIndex(r.startPeriod)))};
}
export function euroTraining(panel,fitQuarter){
 const cutoff=fitQuarter-1-EURO_SPEC.labelDelayQuarters,fitDate=quarterStart(fitQuarter);
 const origins=panel.origins.filter(o=>panel.labels.get(o.q)===0&&o.q+8<=Math.min(cutoff,panel.lastLabel)&&Array.from({length:9},(_,i)=>panel.labels.has(o.q+i)&&typeof panel.recognized.get(o.q+i)==='string'&&panel.recognized.get(o.q+i)<=fitDate).every(Boolean));
 const samples=[];for(const o of origins)for(let k=1;k<=8;k++){const y=Number(panel.onsets.has(o.q+k));samples.push({x:design(o.values,k),y,w:1/8,origin:o.q,outcomeQuarter:o.q+k});if(y)break;}
 return {origins,samples};
}
const design=(values,k)=>[...values,(k-4.5)/4,...values.map(v=>v*(k-4.5)/4)];
const sigmoid=value=>value>=0?1/(1+Math.exp(-value)):Math.exp(value)/(1+Math.exp(value));
export function quarterProbabilities(model,values){
 const hazards=Array.from({length:8},(_,i)=>{const x=design(values,i+1);return sigmoid(model.coefficients[0]+x.reduce((sum,v,j)=>sum+(v-model.means[j])/model.scales[j]*model.coefficients[j+1],0));});
 return Object.fromEntries(cumulative(hazards,[2,4,8]).map(([q,p])=>[q*3,p]));
}
export function quarterContributions(model,before,after){
 const a=quarterProbabilities(model,before),b=quarterProbabilities(model,[after[0],before[1]]),c=quarterProbabilities(model,[before[0],after[1]]),d=quarterProbabilities(model,after);
 return {before:a,after:d,contributions:[Object.fromEntries([6,12,24].map(h=>[h,((b[h]-a[h])+(d[h]-c[h]))/2])),Object.fromEntries([6,12,24].map(h=>[h,((c[h]-a[h])+(d[h]-b[h]))/2]))]};
}
function fitQuarterly(panel,q){
 const training=euroTraining(panel,q);if(training.origins.length<40)return {unavailable:'少于40个完整扩张训练起点'};
 if(!training.samples.some(r=>r.y===1))return {unavailable:'截至该时点尚无已认定且成熟的训练衰退起始'};
 const model=fitLogit(training.samples,{ridge:2});return {...model,fitQuarter:q,trainingOrigins:training.origins.length,trainLastOrigin:training.origins.at(-1).q,trainLastOutcome:Math.max(...training.samples.map(r=>r.outcomeQuarter)),baselineHazard:training.samples.reduce((s,r)=>s+r.y*r.w,0)/training.samples.reduce((s,r)=>s+r.w,0)};
}
function reviewEvents(rows,onsets,h,lastKnown){
 const quarters=h/3,eligible=rows.filter(r=>r.originQuarter+quarters<=lastKnown&&r.actual[h]!==null),threshold=.3;
 const events=[...onsets].sort((a,b)=>a-b).flatMap(q=>{const prior=eligible.filter(r=>r.originQuarter<q&&r.originQuarter+quarters>=q);if(!prior.length)return [];const first=prior.find(r=>r.probabilities[h]>=threshold);return [{onset:quarterPeriod(q),completeWindow:prior.length===quarters,observedOrigins:prior.length,detected:Boolean(first),firstAlert:first?.period||null,leadMonths:first?(q-first.originQuarter)*3:null,peakProbability:Math.max(...prior.map(r=>r.probabilities[h]))}];});
 const spells=[];for(const r of eligible.filter(r=>r.actual[h]===0&&r.probabilities[h]>=threshold)){const prior=spells.at(-1);if(prior&&prior.lastQuarter+1===r.originQuarter){prior.end=r.period;prior.lastQuarter=r.originQuarter;prior.origins++;prior.peakProbability=Math.max(prior.peakProbability,r.probabilities[h]);}else spells.push({start:r.period,end:r.period,lastQuarter:r.originQuarter,origins:1,peakProbability:r.probabilities[h]});}
 return {threshold,events,falseAlertSpells:spells.map(({lastQuarter,...r})=>r)};
}
export function runEuroResearch(store,{asof}={}){
 const snapshot=store.latest('EA21_ESI');if(!snapshot)throw new Error('欧元区景气数据尚未齐备');
 const raw=readFileSync(cyclesFile),dataset=JSON.parse(raw),cycle=quarterLabels(dataset),features=quarterlySentiment(snapshot.records),asofQ=quarterIndex(asof),origins=[];
 for(let q=Math.min(...features.keys())+1;q<=asofQ;q++)if(features.has(q-1))origins.push({q,period:quarterPeriod(q),date:q===asofQ?asof:quarterEnd(q),values:features.get(q-1),featurePeriod:quarterPeriod(q-1)});
 const panel={...cycle,origins},models=new Map(),forecasts=[],skipped=[];
 const fit=q=>{const year=Math.floor(q/4)*4;if(!models.has(year))models.set(year,fitQuarterly(panel,year));return models.get(year);};
 for(const o of origins.filter(o=>o.q>=1995*4)){
  if(cycle.cycles.some(r=>r.peakAnnouncement&&r.peakAnnouncement<=o.date&&(!r.troughAnnouncement||r.troughAnnouncement>o.date))){skipped.push({period:o.period,reason:'当时最近认定为衰退，谷底尚未公告；不生成新起始概率'});continue;}
  const model=fit(o.q);if(model.unavailable){skipped.push({period:o.period,reason:model.unavailable});continue;}
  const actual=Object.fromEntries([6,12,24].map(h=>[h,panel.labels.get(o.q)===0&&o.q+h/3<=panel.lastLabel?Number([...panel.onsets].some(q=>q>o.q&&q<=o.q+h/3)):null]));
  forecasts.push({date:o.date,period:o.period,originQuarter:o.q,values:o.values,featurePeriod:o.featurePeriod,probabilities:quarterProbabilities(model,o.values),baseline:Object.fromEntries(cumulative(Array(8).fill(model.baselineHazard),[2,4,8]).map(([q,p])=>[q*3,p])),actual,fitQuarter:model.fitQuarter,conditionalOnExpansion:true});
 }
 const lastKnown=Math.min(cycle.lastLabel,asofQ-1)-8,eligible=h=>forecasts.filter(r=>r.originQuarter+h/3<=lastKnown&&r.actual[h]!==null),metrics=Object.fromEntries([6,12,24].map(h=>[h,scoreForecasts(eligible(h),h)]));
 const eventReview=Object.fromEntries([6,12,24].map(h=>[h,reviewEvents(forecasts,cycle.onsets,h,lastKnown)]));
 const ongoing=cycle.cycles.find(r=>r.peakAnnouncement&&r.peakAnnouncement<=asof&&(!r.troughAnnouncement||r.troughAnnouncement>asof));
 const currentOrigin=forecasts.find(r=>r.originQuarter===asofQ);let current=null;
 if(currentOrigin&&!ongoing){
  const model=fit(asofQ),reference=model.means.slice(0,2),parts=quarterContributions(model,reference,currentOrigin.values);
  current={asof,informationPeriod:quarterPeriod(asofQ),windowStart:quarterStart(asofQ+1),windowStartPeriod:quarterPeriod(asofQ+1),featurePeriod:currentOrigin.featurePeriod,probabilities:currentOrigin.probabilities,referenceProbabilities:parts.before,model,conditionalOnExpansion:true,features:EURO_SPEC.features.map((f,i)=>({...f,value:currentOrigin.values[i],period:currentOrigin.featurePeriod,reference:reference[i],contribution:parts.contributions[i]}))};
  const previous=forecasts.find(r=>r.originQuarter===asofQ-1);if(previous){const change=quarterContributions(model,previous.values,currentOrigin.values);current.change={previousOrigin:previous.period,previousProbabilities:previous.probabilities,inputContributions:change.contributions,modelRefit:Object.fromEntries([6,12,24].map(h=>[h,change.before[h]-previous.probabilities[h]])),total:Object.fromEntries([6,12,24].map(h=>[h,current.probabilities[h]-previous.probabilities[h]])),identity:'同一最新修订版本内相邻信息季度比较，不是上一季度实际发布记录'};}
 }
 const e={firstOrigin:eligible(6)[0]?.period,lastOrigin:eligible(6).at(-1)?.period,lastOriginByHorizon:Object.fromEntries([6,12,24].map(h=>[h,eligible(h).at(-1)?.period])),independentOnsets:eventReview[24].events.map(r=>r.onset),complete24MonthEvents:eventReview[24].events.filter(r=>r.completeWindow).length,metrics,eventReview,excludedRecessionOrigins:forecasts.filter(r=>cycle.labels.get(r.originQuarter)===1).length,skippedOrigins:skipped,nonPandemicMetrics:Object.fromEntries([6,12,24].map(h=>[h,scoreForecasts(eligible(h).filter(r=>!(r.originQuarter<quarterIndex('2020-Q1')&&r.originQuarter+h/3>=quarterIndex('2020-Q1'))),h)]))};
 const sources=[{id:'EA21_ESI',snapshotId:snapshot.id,dataHash:snapshot.data_hash,fetchedAt:snapshot.fetched_at,sourceUrl:snapshot.source_url},{id:'CEPR_EA_RECESSIONS',snapshotId:null,dataHash:digest(raw),originalWorkbookHash:dataset.manifest.sources.cepr_ea.sha256,sourceUrl:dataset.manifest.sources.cepr_ea.url}];
 e.directionChecks=current?EURO_SPEC.features.map((f,i)=>{const before=current.features.map(f=>f.reference),after=[...before];after[i]+=current.model.scales[i];const a=quarterProbabilities(current.model,before),b=quarterProbabilities(current.model,after);return {id:f.id,expectedSign:-1,differences:Object.fromEntries([6,12,24].map(h=>[h,b[h]-a[h]])),consistentAtAllHorizons:[6,12,24].every(h=>b[h]<=a[h])};}):[];
 const report={spec:EURO_SPEC,codeHash:EURO_CODE_HASH,asof,sources,current,forecasts,models:[...models].map(([fitQuarter,model])=>({fitQuarter,...model})),state:{informationPeriod:quarterPeriod(asofQ),recognizedOngoingRecession:ongoing?.startPeriod||null,currentQuarterConfirmed:cycle.labels.has(asofQ)&&cycle.recognized.get(asofQ)<=asof,lastLabelPeriod:quarterPeriod(cycle.lastLabel),lastLabel:cycle.labels.get(cycle.lastLabel),note:ongoing?'委员会最近已认定衰退，谷底尚未公告；不生成同类新起始概率。':'当前季度是否已进入衰退未被本模型确认；概率以当前处于扩张为条件。'},evaluation:e,release:{status:'research_only',formalProbabilityPublished:false,reasons:['独立检验衰退仅'+e.independentOnsets.length+'次，不能证明概率稳定性。','季度标签不能支持逐月或逐日命中率；窗口为后续完整季度。','ESI使用最新修订值和固定滞后，仍有季调与标准化修订偏差。','拟合方向与预期不稳，当前结果仅作研究，不作为正式风险判断。']}};
 report.modelHash=digest(JSON.stringify({spec:EURO_SPEC,codeHash:EURO_CODE_HASH,asof,sources,current,models:report.models}));return report;
}
