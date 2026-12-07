import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
import {fitLogit,cumulative} from './model.mjs';
import {claimsMonthlyYoY,hazards,monthDate} from './multisignal.mjs';
import {expansionPanel,expansionTraining,US_EXPANSION_CODE_HASH} from './us-expansion.mjs';
import {vintageSpread,US_VINTAGE_CODE_HASH} from './us-vintage.mjs';
const horizons=[6,12,24],supported=new Set(['us-onset-hazard-research-1.2','us-multisignal-hazard-research-1.1','us-vintage-input-hazard-research-1.0']);
export const US_SENSITIVITY_METHOD={id:'us-training-episode-sensitivity-1.0',maxHorizonMonths:24,clusterGapMonths:24,originRemoval:'Remove the entire training origin when its 24-month result window contains an onset in the omitted cluster.',parameterRule:'Keep the original fixed ridge and feature design; re-estimate standardisation and coefficients on the retained origins.',interpretation:'参数对历史危机样本的敏感性；不是样本外命中率、置信区间或下一次危机日期。'};
const codeBytes=readFileSync(new URL('./us-sensitivity.mjs',import.meta.url));
export const US_SENSITIVITY_CODE_HASH=hash(Buffer.concat([codeBytes,Buffer.from(US_EXPANSION_CODE_HASH+US_VINTAGE_CODE_HASH)]));
export function trainingEpisodeClusters(training,gap=24){
 const onsets=[...new Set(training.samples.filter(s=>s.y===1).map(s=>s.outcomeMonth))].sort((a,b)=>a-b),groups=[];
 for(const onset of onsets){const last=groups.at(-1);if(last&&onset-last.at(-1)<=gap)last.push(onset);else groups.push([onset]);}return groups;
}
export function omitEpisodeOrigins(training,onsets,maxHorizon=24){
 const excluded=new Set(training.origins.filter(o=>onsets.some(m=>m>o.m&&m<=o.m+maxHorizon)).map(o=>o.m));
 return{origins:training.origins.filter(o=>!excluded.has(o.m)),samples:training.samples.filter(s=>!excluded.has(s.origin)),removedOrigins:excluded.size};
}
function savedSnapshot(store,meta,id){
 if(!meta||!Number.isSafeInteger(meta.snapshotId)||meta.snapshotId<=0)throw Error('原报告缺少'+id+'快照编号，不能借用最新值');
 const row=store.db.prepare('SELECT * FROM snapshots WHERE id=?').get(meta.snapshotId);if(!row||row.series_id!==id||row.data_hash!==meta.dataHash)throw Error(id+'原快照身份或指纹不符');
 const records=store.db.prepare('SELECT period,value FROM observations WHERE snapshot_id=? ORDER BY period').all(row.id).map(r=>[r.period,r.value]);
 if(hash(JSON.stringify(records))!==row.data_hash)throw Error(id+'原观测与数据指纹不符');
 return{...row,records};
}
const probabilities=(model,values)=>Object.fromEntries(cumulative(hazards(model,values)));
export function usTrainingSensitivity(store,report,{dataset=JSON.parse(readFileSync(new URL('../data/cycles.json',import.meta.url),'utf8'))}={}){
 const common={reportHash:report?.modelHash||null,asof:report?.asof||null,method:US_SENSITIVITY_METHOD,codeHash:US_SENSITIVITY_CODE_HASH,formalProbabilityPublished:false,notConfidenceInterval:true,notOutOfSampleValidation:true};
 const unavailable=(reason,detail)=>({...common,available:false,reason,detail});
 if(!supported.has(report?.spec?.id))return unavailable('unsupported_model','目前仅核对已保存的美国单利差、多指标及ALFRED输入研究版本，不替代其他模型。');
 if(!report.current?.model||!report.current?.probabilities)return unavailable('estimate_withheld','所选报告当时没有估计，保留停报状态，不重新补出概率。');
 const vintage=report.spec.id==='us-vintage-input-hazard-research-1.0',expectedCode=vintage?US_VINTAGE_CODE_HASH:US_EXPANSION_CODE_HASH;
 if(report.codeHash!==expectedCode)return unavailable('model_code_changed','原模型代码版本与当前重建代码不同，不能将重新计算冒充原报告。');
 const labelSource=report.sources?.find(s=>s.id==='NBER_ANNOUNCEMENT_CATALOG');
 if(!labelSource||labelSource.dataHash!==hash(JSON.stringify(dataset)))return unavailable('label_version_changed','原报告的周期与公告目录版本不可匹配，未用新标签替代。');
 try{
  const metadata=[];const load=(meta,id)=>{const s=savedSnapshot(store,meta,id);metadata.push({id,snapshotId:s.id,dataHash:s.data_hash,vintageDate:s.vintage_date,sourceUrl:s.source_url});return s;};
  const labels=load(report.sources.find(s=>s.id==='USREC'),'USREC');let inputs;
  if(vintage){const f=report.forecasts.find(f=>f.date===report.asof);if(!f?.inputSources)return unavailable('missing_vintage_sources','原报告所选时点的ALFRED输入档案缺失。');const l=load(f.inputSources.find(s=>s.id==='GS10'),'GS10'),r=load(f.inputSources.find(s=>s.id==='TB3MS'),'TB3MS'),spread=vintageSpread(l,r,report.asof);if(!spread)return unavailable('vintage_date_mismatch','原始ALFRED版本日期不符，未用最新数据补齐。');inputs=[spread];}
  else{const inputIds=report.spec.sourceIds.slice(0,-1),snapshots=inputIds.map(id=>load(report.sources.find(s=>s.id===id),id));inputs=report.spec.features.length===1?[snapshots[0].records]:[snapshots[0].records,snapshots[1].records,claimsMonthlyYoY(snapshots[2].records)];}
  const original=report.current.model,panel=expansionPanel(inputs,labels.records,report.asof,report.spec),training=expansionTraining(panel,original.fitMonth,report.spec,dataset,original.fitDate);
  if(training.origins.length!==original.trainingOrigins)return unavailable('training_not_reproduced','按原快照重建的训练起点数与原报告不同，停止敏感性拟合。');
  const full=fitLogit(training.samples,{ridge:report.spec.ridge}),values=report.current.features.map(f=>f.value),reproduced=probabilities(full,values),maxCoefficientDifference=Math.max(...full.coefficients.map((v,i)=>Math.abs(v-original.coefficients[i]))),maxProbabilityDifference=Math.max(...horizons.map(h=>Math.abs(reproduced[h]-report.current.probabilities[h])));
  if(!Number.isFinite(maxCoefficientDifference)||maxCoefficientDifference>1e-8||maxProbabilityDifference>1e-10)return unavailable('estimate_not_reproduced','原模型系数或概率不能在允许误差内重建，未展示新的敏感性概率。');
  const clusters=trainingEpisodeClusters(training),cases=clusters.map((onsets,i)=>{
   const subset=omitEpisodeOrigins(training,onsets),base={id:'episode-'+(i+1),onsets:onsets.map(monthDate),removedOrigins:subset.removedOrigins,remainingOrigins:subset.origins.length,remainingSamples:subset.samples.length};
   if(subset.origins.length<report.spec.minTrainingOrigins||!subset.samples.some(s=>s.y===1)||!subset.samples.some(s=>s.y===0))return{...base,status:'withheld',probabilities:null,reason:'剩余训练样本或结果变化不足，不补0或强制拟合。'};
   try{const model=fitLogit(subset.samples,{ridge:report.spec.ridge});return{...base,status:'estimated',probabilities:probabilities(model,values),coefficients:model.coefficients,means:model.means,scales:model.scales};}catch(e){return{...base,status:'withheld',probabilities:null,reason:'重新拟合未成功：'+e.message};}
  }),valid=cases.filter(c=>c.probabilities);
  const result={...common,available:true,modelId:report.spec.id,fitDate:original.fitDate,featurePeriod:report.current.featurePeriod,featureValues:values,sources:metadata,labelHash:labelSource.dataHash,trainingOrigins:training.origins.length,trainingSamples:training.samples.length,unknownAnnouncementOrigins:training.unknownAnnouncementOrigins,trainingLastOutcome:monthDate(original.trainLastOutcome),trainingOnsets:clusters.flat().map(monthDate),trainingEpisodeGroups:clusters.length,completedFits:valid.length,currentProbabilities:report.current.probabilities,reproduction:{passed:true,maxCoefficientDifference,maxProbabilityDifference},ranges:Object.fromEntries(horizons.map(h=>[h,valid.length?{min:Math.min(...valid.map(c=>c.probabilities[h])),max:Math.max(...valid.map(c=>c.probabilities[h])),fits:valid.length}:null])),cases,notes:['每次移除整组历史危机对应的训练起点，保留其余原始权重；24个月内相邻的衰退起始归为一组，以免重复删除共享的结果窗口。','只使用所选原报告的来源快照、训练日期、滞后、成熟结果和固定惩罚；不重新选择最优参数，也不改写原概率。','移除危机会同时改变事件频率与输入分布；结果仅说明参数和当前估计的样本敏感性，不能解释为危机独立因果贡献。','这些重拟合使用所选时点已有训练标签；它们不是把被移除危机作为测试集的样本外验证，也不是统计置信区间。','仍存在原报告已披露的历史修订、早期公告缺失及独立验证危机太少的问题，不自动成为合格预测。']};
  result.diagnosticHash=hash(JSON.stringify(result));return result;
 }catch(e){return unavailable('source_not_reproduced',e.message);}
}
