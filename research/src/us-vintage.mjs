import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fitLogit,cumulative,scoreForecasts} from './model.mjs';
import {hazards,eventDiagnostics,monthIndex,monthDate} from './multisignal.mjs';
import {expansionPanel,expansionTraining,usInformationState,US_SPECS,US_EXPANSION_CODE_HASH} from './us-expansion.mjs';
import {vintageDates,VINTAGE_SOURCE_IDS,VINTAGE_ARCHIVE_START,VINTAGE_COLLECTION_CODE_HASH} from './model-vintages.mjs';
const digest=value=>createHash('sha256').update(value).digest('hex'),cyclesFile=new URL('../data/cycles.json',import.meta.url),horizons=[6,12,24];
export const US_VINTAGE_CODE_HASH=digest(readFileSync(new URL('./us-vintage.mjs',import.meta.url))+US_EXPANSION_CODE_HASH+VINTAGE_COLLECTION_CODE_HASH);
export const US_VINTAGE_SPEC={...US_SPECS.baseline,id:'us-vintage-input-hazard-research-1.0',sourceIds:['GS10','TB3MS','USREC'],refit:'每个信息月末重新拟合；当前月使用实际信息日',identity:'逐月ALFRED利率输入版本检验；周期标签仍来自当前核验目录',notes:[
 '每个历史信息点的当前输入和训练输入均取该日ALFRED档案，缺失不回退到最新修订值。',
 '单独按月重估；最新修订对照使用相同训练起点、结果、滞后、惩罚和重估频率，控制训练设计差异。',
 '训练标签仍来自当前USREC/NBER目录，并核对已知公告日和24个月标签缓冲；早期未知公告日仍有假设，不称为完整实时回测。',
 'GS10、TB3MS免费版本档案从1996-12-03起；早期及来源失败的月份留空，暂停期不连线或补0。',
 ...US_SPECS.baseline.notes.filter(n=>!n.includes('输入仍使用最新修订值'))
]};
export function vintageSpread(left,right,asof){
 if(left?.vintage_date!==asof||right?.vintage_date!==asof)return null;
 if([...left.records,...right.records].some(([date])=>date>asof))return null;
 const byDate=new Map(right.records);return left.records.map(([date,value])=>[date,Number.isFinite(value)&&Number.isFinite(byDate.get(date))?value-byDate.get(date):null]);
}
function latestSpread(left,right){const byDate=new Map(right.records);return left.records.map(([date,value])=>[date,Number.isFinite(value)&&Number.isFinite(byDate.get(date))?value-byDate.get(date):null]);}
const probabilities=(model,values)=>Object.fromEntries(cumulative(hazards(model,values)));
function fitTraining(training,m,date){
 if(training.origins.length<US_VINTAGE_SPEC.minTrainingOrigins||!training.samples.some(s=>s.y===1))return null;
 const model=fitLogit(training.samples,{ridge:US_VINTAGE_SPEC.ridge}),weight=training.samples.reduce((a,s)=>a+s.w,0);
 return {...model,fitMonth:m,fitDate:date,trainingOrigins:training.origins.length,unknownAnnouncementOrigins:training.unknownAnnouncementOrigins,trainLastOrigin:training.origins.at(-1).m,trainLastOutcome:Math.max(...training.samples.map(s=>s.outcomeMonth)),baselineHazard:training.samples.reduce((a,s)=>a+s.y*s.w,0)/weight};
}
export function runUSVintageResearch(store,{asof,dataset=JSON.parse(readFileSync(cyclesFile,'utf8'))}={}){
 const latest=US_VINTAGE_SPEC.sourceIds.map(id=>store.latest(id));if(latest.some(s=>!s))throw new Error('历史输入检验所需最新来源尚未齐备');
 const labelRecords=latest[2].records,latestPanel=expansionPanel([latestSpread(latest[0],latest[1])],labelRecords,asof,US_VINTAGE_SPEC),state=usInformationState(latestPanel,asof,dataset),forecasts=[],controls=[],withheld=[],inputArchive=[],models=[];
 const known=new Set(dataset.records.filter(r=>r.region==='US'&&r.type==='recession').map(r=>monthIndex(r.startPeriod))),unknown=[...latestPanel.onsets].filter(m=>!known.has(m));
 const latestOrigins=new Map(latestPanel.origins.map(o=>[o.m,o]));let current=null,availablePairs=0;
 for(const date of vintageDates(asof)){
  const m=monthIndex(date),information=usInformationState(latestPanel,date,dataset),pair=VINTAGE_SOURCE_IDS.map(id=>store.latest(id,date));
  const archive={date,sources:pair.map((s,i)=>({id:VINTAGE_SOURCE_IDS[i],snapshotId:s?.id||null,dataHash:s?.data_hash||null,vintageDate:s?.vintage_date||null,lastPeriod:s?.last_period||null,sourceUrl:s?.source_url||null})),status:'missing'};inputArchive.push(archive);
  const spread=vintageSpread(...pair,date);if(spread){availablePairs++;archive.status='available';}
  const pause=(reason,explanation)=>withheld.push({date,originMonth:m,reason,explanation,recognizedOngoingRecession:information.recognizedOngoingRecession});
  if(!information.mayForecast){pause(information.withheldReason,information.note);continue;}
  if(!spread){pause(date<VINTAGE_ARCHIVE_START?'before_archive':'missing_input_vintage',date<VINTAGE_ARCHIVE_START?'该日期早于两条利率的可得版本档案；不补用最新值。':'该日GS10或TB3MS历史版本尚未取得或校验失败；不补用最新值。');continue;}
  const panel=expansionPanel([spread],labelRecords,date,US_VINTAGE_SPEC),origin=panel.origins.find(o=>o.m===m),controlOrigin=latestOrigins.get(m);
  if(!origin||!controlOrigin){pause('missing_feature_period','历史版本中所需上月输入或同口径对照缺失；不使用更早月份顶替。');continue;}
  const training=expansionTraining(panel,m,US_VINTAGE_SPEC,dataset,date),candidate=fitTraining(training,m,date);
  if(!candidate){pause('insufficient_training','完整扩张训练样本不足。');continue;}
  if(training.origins.some(o=>!latestOrigins.has(o.m))){pause('missing_control_training','最新修订对照缺少对应训练起点，不能进行同样本比较。');continue;}
  const matched={...training,origins:training.origins.map(o=>latestOrigins.get(o.m)),samples:training.samples.map(s=>{const value=latestOrigins.get(s.origin).values[0];return {...s,x:[value,s.x[1],value*s.x[1]]};})},control=fitTraining(matched,m,date);
  const actual=Object.fromEntries(horizons.map(h=>[h,latestPanel.labels.get(m)===0&&m+h<=latestPanel.lastLabel&&!unknown.some(onset=>onset>m&&onset<=m+h)&&Array.from({length:h},(_,i)=>latestPanel.labels.has(m+i+1)).every(Boolean)?Number([...latestPanel.onsets].some(onset=>onset>m&&onset<=m+h)):null]));
  const common={date,originMonth:m,featurePeriod:origin.featurePeriod,actual,baseline:Object.fromEntries(cumulative(Array(24).fill(candidate.baselineHazard))),conditionalOnExpansion:true};
  const row={...common,values:origin.values,probabilities:probabilities(candidate,origin.values),inputVintageDate:date,inputSources:archive.sources,fitMonth:m,trainLastOutcome:candidate.trainLastOutcome};forecasts.push(row);controls.push({...common,probabilities:probabilities(control,controlOrigin.values)});models.push({date,candidate,control});
  archive.status='used';archive.trainingOrigins=candidate.trainingOrigins;
  if(date===asof){const reference=probabilities(candidate,[candidate.means[0]]);current={asof,windowStart:monthDate(m+1),informationPeriod:state.informationPeriod,featurePeriod:origin.featurePeriod,conditionalOnExpansion:true,probabilities:row.probabilities,referenceProbabilities:reference,model:candidate,features:[{...US_VINTAGE_SPEC.features[0],period:origin.featurePeriod,value:origin.values[0],reference:candidate.means[0],contribution:Object.fromEntries(horizons.map(h=>[h,row.probabilities[h]-reference[h]]))}],inputVintageDate:date};}
 }
 if(current){const prior=forecasts.find(f=>f.originMonth===monthIndex(asof)-1);if(prior){const before=probabilities(current.model,prior.values);current.change={previousOrigin:prior.date,previousProbabilities:prior.probabilities,inputContributions:[Object.fromEntries(horizons.map(h=>[h,current.probabilities[h]-before[h]]))],modelRefit:Object.fromEntries(horizons.map(h=>[h,before[h]-prior.probabilities[h]])),total:Object.fromEntries(horizons.map(h=>[h,current.probabilities[h]-prior.probabilities[h]])),identity:'相邻信息点各用自身ALFRED版本；输入变化包含新观察和修订，模型重估单列，暂停月份不跨越计算'};}}
 if(!current){const paused=withheld.find(r=>r.date===asof);if(paused){state.withheldReason=paused.reason;state.note=paused.explanation;}}
 const lastKnown=Math.min(latestPanel.lastLabel,monthIndex(asof)-1)-24,eligible=(rows,h)=>rows.filter(f=>f.originMonth+h<=lastKnown&&f.actual[h]!==null),reviews=Object.fromEntries(horizons.map(h=>[h,eventDiagnostics(eligible(forecasts,h),latestPanel.onsets,h,lastKnown)]));
 const evaluation={firstOrigin:eligible(forecasts,6)[0]?.date,lastOrigin:eligible(forecasts,6).at(-1)?.date,lastOriginByHorizon:Object.fromEntries(horizons.map(h=>[h,eligible(forecasts,h).at(-1)?.date])),independentOnsets:[...new Set(reviews[24].events.map(r=>r.onset))],complete24MonthEvents:reviews[24].events.filter(r=>r.completeWindow).length,metrics:Object.fromEntries(horizons.map(h=>[h,scoreForecasts(eligible(forecasts,h),h)])),controlsMetrics:Object.fromEntries(horizons.map(h=>[h,scoreForecasts(eligible(controls,h),h)])),eventReview:reviews,conditionalOnExpansion:true,withheldOrigins:withheld,nonPandemicMetrics:Object.fromEntries(horizons.map(h=>[h,scoreForecasts(eligible(forecasts,h).filter(f=>!(f.originMonth<monthIndex('2020-03-01')&&f.originMonth+h>=monthIndex('2020-03-01'))),h)])),directionChecks:current?[{id:'US_TERM_SPREAD',expectedSign:-1,consistentAtAllHorizons:horizons.every(h=>probabilities(current.model,[current.features[0].reference+current.model.scales[0]])[h]<=current.referenceProbabilities[h])}]:[]};
 const sources=latest.map((s,i)=>({id:US_VINTAGE_SPEC.sourceIds[i],snapshotId:s.id,dataHash:s.data_hash,fetchedAt:s.fetched_at,sourceUrl:s.source_url,identity:i===2?'当前事后周期标签，用于结果和公告约束':'仅用于最新修订对照'}));
 for(const s of inputArchive.at(-1)?.sources||[])if(s.snapshotId)sources.push({...s,id:s.id+'_ASOF',identity:'当前ALFRED输入版本'});
 sources.push({id:'NBER_ANNOUNCEMENT_CATALOG',snapshotId:null,dataHash:digest(JSON.stringify(dataset)),sourceUrl:'https://www.nber.org/research/business-cycle-dating/business-cycle-dating-committee-announcements'});
 const curve=[...forecasts.map(f=>({...f,status:'conditional_estimate'})),...withheld.map(f=>({...f,probabilities:null,status:'withheld'}))].sort((a,b)=>a.originMonth-b.originMonth);
 const report={schemaVersion:2,spec:US_VINTAGE_SPEC,codeHash:US_VINTAGE_CODE_HASH,asof,state,current,sources,models,forecasts,controls,curve,evaluation,inputArchive,inputVintageCoverage:{expectedDates:inputArchive.length,availablePairs,usedDates:forecasts.length,firstAvailable:inputArchive.find(r=>r.status!=='missing')?.date||null,archiveStarts:VINTAGE_ARCHIVE_START,completeInputArchive:availablePairs===inputArchive.length,labelVintagesVerified:false},comparisonIdentity:'相同训练起点、标签、滞后、惩罚及逐月重估；ALFRED版本输入对照最新修订输入，未与旧基准直接比较',release:{status:'research_only',formalProbabilityPublished:false,automaticallyPromoted:false,reasons:['仅检验ALFRED输入版本，不是完整实时标签回测。','独立验证衰退仅'+evaluation.independentOnsets.length+'次，不能证明概率可靠。','缺失或暂停期留空；新检验不会自动升级默认概率。']}};
 report.modelHash=digest(JSON.stringify({codeHash:report.codeHash,spec:report.spec,asof,sources,models,inputArchive,current,state}));return report;
}
