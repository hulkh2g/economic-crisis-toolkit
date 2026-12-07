import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fitLogit,cumulative,scoreForecasts,MODEL_CODE_HASH} from './model.mjs';
import {hazards,eventDiagnostics,monthIndex,monthDate,MULTI_CODE_HASH} from './multisignal.mjs';
import {chinaCycleContext,CHINA_CYCLE_CODE_HASH} from './china-cycle.mjs';
const digest=value=>createHash('sha256').update(value).digest('hex'),horizons=[6,12,24];
export const CHINA_MODEL_CODE_HASH=digest(readFileSync(new URL('./china-model.mjs',import.meta.url))+MODEL_CODE_HASH+MULTI_CODE_HASH+CHINA_CYCLE_CODE_HASH);
export const CHINA_SPEC={id:'cn-growth-downturn-hazard-research-1.0',region:'CN',event:'OECD增长下行周期新首月',horizons,maxHorizon:24,inputLagMonths:2,labelDelayMonths:24,minTrainingOrigins:60,ridge:2,sourceIds:['CHNLOLITOAASTSAM','CHNREC'],refit:'逐年扩展训练，每年1月拟合，年内保持系数',identity:'最新修订CLI与停止更新的历史增长周期标签研究；不是中国金融危机概率',features:[{id:'CN_CLI_LEVEL',sourceId:'CHNLOLITOAASTSAM',label:'综合领先指标水平',unit:'指数'},{id:'CN_CLI_3M_CHANGE',sourceId:'CHNLOLITOAASTSAM',label:'领先指标三个月变化',unit:'指数点'}],notes:[
 '预测以信息月份未处于增长下行为条件，从下一个自然月起6/12/24个月内出现新的下行首月；不是GDP负增长、银行危机或当前已经下行的概率。',
 'CHNREC编码的是OECD相对长期趋势的增长周期；峰值月排除，谷底月包括。数据已停更，末期2022-09，不把末段1值延续到今天，也不把末期当成已确认谷底。',
 '只有转变前一个月明确为0、当月为1才算新起始；初始1值、缺口后1值不能伪造新起始。',
 '输入为同一CLI的水平和三个月变化，固定滞后两个月；不把两项变换当成两个独立来源。当前使用最新修订值，不是当年真实数据版本。',
 '训练仅用事后非下行起点，要求24个月完整结果及额外24个月标签缓冲；过去具体公告日未完整取得，固定缓冲不能替代实际公告时间核验。',
 '历史曲线仍是条件研究估计；事后已处于下行的月份不评分。没有用事后阶段标签伪装成当时已经知道当前状态。',
 '固定最少60个完整起点、ridge=2和30%阈值，没有按本次分数调参。标签停止后暂停所有估计，缺失不补0、不连线。',
 '历史完整标签、最新修订输入与很少的独立下行周期不足以证明预测可靠；不自动成为正式概率。'
]};
const endOfMonth=m=>new Date(Date.UTC(Math.floor(m/12),m%12+1,0)).toISOString().slice(0,10);
export function chinaPanel(cliRecords,labelRecords,asof){
 const cli=new Map(cliRecords.filter(([,v])=>Number.isFinite(v)).map(([d,v])=>[monthIndex(d),v])),cycle=chinaCycleContext(labelRecords),origins=[];
 if(!cli.size||cycle.lastMonth===null)throw new Error('中国增长研究所需输入或标签没有有效观测');
 for(let m=Math.min(...cli.keys())+3+CHINA_SPEC.inputLagMonths;m<=monthIndex(asof);m++){
  const input=m-CHINA_SPEC.inputLagMonths,value=cli.get(input),prior=cli.get(input-3);
  if(Number.isFinite(value)&&Number.isFinite(prior))origins.push({m,date:monthDate(m),featurePeriod:monthDate(input),values:[value,value-prior]});
 }
 return {...cycle,origins};
}
export function chinaTraining(panel,fitMonth){
 const limit=Math.min(fitMonth-1-CHINA_SPEC.labelDelayMonths,panel.lastMonth),origins=panel.origins.filter(o=>panel.labels.get(o.m)===0&&o.m+24<=limit&&Array.from({length:25},(_,i)=>panel.labels.get(o.m+i)).every(v=>v===0||v===1));
 const samples=[];for(const o of origins)for(let k=1;k<=24;k++){const y=Number(panel.onsets.has(o.m+k)),time=(k-12.5)/12;samples.push({x:[...o.values,time,...o.values.map(v=>v*time)],y,w:1/24,origin:o.m,outcomeMonth:o.m+k});if(y)break;}
 return {origins,samples};
}
const probabilities=(model,values)=>Object.fromEntries(cumulative(hazards(model,values)));
export function chinaContributions(model,before,after){
 const a=probabilities(model,before),b=probabilities(model,[after[0],before[1]]),c=probabilities(model,[before[0],after[1]]),d=probabilities(model,after);
 return {before:a,after:d,contributions:[Object.fromEntries(horizons.map(h=>[h,((b[h]-a[h])+(d[h]-c[h]))/2])),Object.fromEntries(horizons.map(h=>[h,((c[h]-a[h])+(d[h]-b[h]))/2]))]};
}
export function runChinaResearch(store,{asof}={}){
 const snapshots=CHINA_SPEC.sourceIds.map(id=>store.latest(id));if(snapshots.some(s=>!s))throw new Error('中国增长研究所需来源尚未齐备');
 const panel=chinaPanel(snapshots[0].records,snapshots[1].records,asof),asofMonth=monthIndex(asof),fits=new Map(),forecasts=[],withheld=[];
 const getFit=m=>{const fitMonth=Math.floor(m/12)*12;if(!fits.has(fitMonth)){const t=chinaTraining(panel,fitMonth);let model=null;if(t.origins.length>=CHINA_SPEC.minTrainingOrigins&&t.samples.some(s=>s.y===1)){const fitted=fitLogit(t.samples,{ridge:CHINA_SPEC.ridge}),weight=t.samples.reduce((a,s)=>a+s.w,0);model={...fitted,fitMonth,trainingOrigins:t.origins.length,trainLastOrigin:t.origins.at(-1).m,trainLastOutcome:Math.max(...t.samples.map(s=>s.outcomeMonth)),baselineHazard:t.samples.reduce((a,s)=>a+s.y*s.w,0)/weight};}fits.set(fitMonth,model);}return fits.get(fitMonth);};
 const origins=new Map(panel.origins.map(o=>[o.m,o])),lastKnown=Math.min(panel.lastMonth,asofMonth-1-CHINA_SPEC.labelDelayMonths);
 for(let m=1995*12;m<=asofMonth;m++){
  const date=m===asofMonth?asof:endOfMonth(m),o=origins.get(m);let reason=null,explanation=null;
  if(m>panel.lastMonth){reason='labels_discontinued';explanation='历史增长下行标签仅到'+panel.lastPeriod+'且已停更，之后不生成概率，也不推断旧状态持续至今。';}
  else if(!o){reason='missing_input';explanation='所需领先指标的精确滞后月份缺失，不以其他月份顶替。';}
  const model=reason?null:getFit(m);if(!reason&&!model){reason='insufficient_training';explanation='完整非下行训练起点或正例不足，未生成估计。';}
  if(reason){withheld.push({date,originMonth:m,reason,explanation});continue;}
  const actual=Object.fromEntries(horizons.map(h=>[h,panel.labels.get(m)===0&&m+h<=lastKnown&&Array.from({length:h},(_,i)=>panel.labels.get(m+i+1)).every(v=>v===0||v===1)?Number([...panel.onsets].some(onset=>onset>m&&onset<=m+h)):null]));
  forecasts.push({date,originMonth:m,featurePeriod:o.featurePeriod,values:o.values,conditionalOnNonDownturn:true,probabilities:probabilities(model,o.values),actual,baseline:Object.fromEntries(cumulative(Array(24).fill(model.baselineHazard))),fitMonth:model.fitMonth,trainLastOutcome:model.trainLastOutcome});
 }
 const currentOrigin=forecasts.find(f=>f.originMonth===asofMonth),paused=withheld.find(f=>f.originMonth===asofMonth),state={lastLabelPeriod:panel.lastPeriod,labelStatus:'discontinued',lastLabelValue:panel.lastValue,currentMonthConfirmed:false,conditionalOnNonDownturn:true,lastValueDoesNotCarryForward:true,withheldReason:paused?.reason||null,note:paused?.explanation||'这是以信息月份未处于增长下行为条件的历史研究估计；当前阶段尚未确认。'};let current=null;
 if(currentOrigin){const model=getFit(asofMonth),reference=model.means.slice(0,2),parts=chinaContributions(model,reference,currentOrigin.values);current={asof,windowStart:monthDate(asofMonth+1),featurePeriod:currentOrigin.featurePeriod,conditionalOnNonDownturn:true,probabilities:currentOrigin.probabilities,referenceProbabilities:parts.before,model,features:CHINA_SPEC.features.map((f,i)=>({...f,period:currentOrigin.featurePeriod,value:currentOrigin.values[i],reference:reference[i],contribution:parts.contributions[i]}))};
  const prior=forecasts.find(f=>f.originMonth===asofMonth-1);if(prior){const p=chinaContributions(model,prior.values,currentOrigin.values);current.change={previousOrigin:prior.date,previousProbabilities:prior.probabilities,inputContributions:p.contributions,modelRefit:Object.fromEntries(horizons.map(h=>[h,p.before[h]-prior.probabilities[h]])),total:Object.fromEntries(horizons.map(h=>[h,current.probabilities[h]-prior.probabilities[h]])),identity:'同一最新修订CLI版本内相邻信息月份比较；模型重估单列，不跨越缺失月份，不是原来实际发布的预测'};}
 }
 const eligible=(h)=>forecasts.filter(f=>f.actual[h]!==null),eventReview=Object.fromEntries(horizons.map(h=>[h,eventDiagnostics(eligible(h),panel.onsets,h,lastKnown)]));
 const evaluation={firstOrigin:eligible(6)[0]?.date,lastOrigin:eligible(6).at(-1)?.date,lastOriginByHorizon:Object.fromEntries(horizons.map(h=>[h,eligible(h).at(-1)?.date])),independentOnsets:[...new Set(horizons.flatMap(h=>eventReview[h].events.map(e=>e.onset)))],complete24MonthEvents:eventReview[24].events.filter(e=>e.completeWindow).length,metrics:Object.fromEntries(horizons.map(h=>[h,scoreForecasts(eligible(h),h)])),eventReview,withheldOrigins:withheld,excludedDownturnOrigins:forecasts.filter(f=>panel.labels.get(f.originMonth)===1).length,conditionalOnNonDownturn:true,directionChecks:[]};
 const sources=snapshots.map((s,i)=>({id:CHINA_SPEC.sourceIds[i],snapshotId:s.id,dataHash:s.data_hash,fetchedAt:s.fetched_at,sourceUrl:s.source_url})),curve=[...forecasts.map(f=>({...f,status:'conditional_estimate'})),...withheld.map(f=>({...f,probabilities:null,status:'withheld'}))].sort((a,b)=>a.originMonth-b.originMonth);
 const report={schemaVersion:3,spec:CHINA_SPEC,codeHash:CHINA_MODEL_CODE_HASH,asof,state,current,forecasts,curve,sources,models:[...fits.values()].filter(Boolean),historicalPhases:panel.spells,evaluation,release:{status:'research_only',formalProbabilityPublished:false,automaticallyPromoted:false,reasons:['中国增长下行标签止于'+panel.lastPeriod+'，不能形成当前金融危机概率。','只有'+evaluation.independentOnsets.length+'次独立验证起始；最新修订CLI和假设滞后仍有前视与修订限制。','增长周期不等于金融危机，不把这些区间加入银行/货币/主权危机目录数量。']}};
 evaluation.outcomeSupportByHorizon=Object.fromEntries(horizons.map(h=>[h,{positive:evaluation.metrics[h].positiveOrigins||0,negative:evaluation.metrics[h].n-(evaluation.metrics[h].positiveOrigins||0)}]));
 report.release.reasons.push(horizons.filter(h=>evaluation.metrics[h].brier>evaluation.metrics[h].baseBrier).length+'个窗口的Brier误差高于恒定危险率基准；未通过这项对照。','负例不足的窗口不能检验误报率，不能用0次误报证明有效。');
 report.modelHash=digest(JSON.stringify({spec:CHINA_SPEC,codeHash:report.codeHash,asof,sources,models:report.models,current,state}));return report;
}
