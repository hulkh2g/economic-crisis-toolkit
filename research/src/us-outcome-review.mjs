import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
import {scoreForecasts,MODEL_CODE_HASH} from './model.mjs';
import {monthIndex,monthDate} from './multisignal.mjs';
const horizons=[6,12,24],supported=new Set(['us-onset-hazard-research-1.2','us-multisignal-hazard-research-1.1','us-vintage-input-hazard-research-1.0','us-constant-hazard-research-1.0','us-vintage-label-hazard-research-1.0']);
export const US_OUTCOME_REVIEW_METHOD={id:'us-completed-window-review-1.0',originalLabelBufferMonths:24,recentFrom:'2022-01-01',threshold:.3,probabilityRule:'Use the saved original forecasts and matched controls; no re-estimation or probability changes.',resultRule:'Score only complete windows with all saved monthly labels and a non-null original outcome; newest-label results remain provisional.'};
export const US_OUTCOME_REVIEW_CODE_HASH=hash(readFileSync(new URL('./us-outcome-review.mjs',import.meta.url))+MODEL_CODE_HASH);
const endMonth=m=>new Date(Date.UTC(Math.floor(m/12),m%12+1,0)).toISOString().slice(0,10);
const checkedProbabilities=p=>p&&horizons.every(h=>Number.isFinite(p[h])&&p[h]>=0&&p[h]<=1)&&p[6]<=p[12]&&p[12]<=p[24];
function metric(rows,h,controls){const result={...scoreForecasts(rows,h)};if(controls.size){const matched=rows.map(f=>controls.get(f.originMonth));result.control=scoreForecasts(matched,h);}return result;}
function falseSpells(rows,h){const spells=[];for(const f of rows.filter(f=>f.probabilities[h]>=.3&&f.actual[h]===0)){const previous=spells.at(-1);if(previous&&previous.lastMonth+1===f.originMonth){previous.end=f.date;previous.lastMonth=f.originMonth;previous.origins++;previous.peakProbability=Math.max(previous.peakProbability,f.probabilities[h]);}else spells.push({start:f.date,end:f.date,lastMonth:f.originMonth,origins:1,peakProbability:f.probabilities[h]});}return spells.map(({lastMonth,...s})=>s);}
export function reviewUSOutcomes(store,report,{dataset=JSON.parse(readFileSync(new URL('../data/cycles.json',import.meta.url),'utf8'))}={}){
 const common={reportHash:report?.modelHash||null,asof:report?.asof||null,method:US_OUTCOME_REVIEW_METHOD,codeHash:US_OUTCOME_REVIEW_CODE_HASH,formalProbabilityPublished:false,probabilitiesReestimated:false,latestLabelScoresProvisional:true};
 const unavailable=(reason,detail)=>({...common,available:false,reason,detail});
 if(!supported.has(report?.spec?.id)||report.schemaVersion!==2)return unavailable('unsupported_model','本检查仅适用于美国扩张条件研究的单利差、多指标、ALFRED输入及简化危险率版本；不借用这些结果评判其他地区或危机类型。');
 if(report.spec.labelDelayMonths!==24||JSON.stringify(report.spec.horizons)!==JSON.stringify(horizons))return unavailable('protocol_mismatch','原报告的标签缓冲或窗口定义不同，不能套用本检查。');
 const source=report.sources?.find(s=>s.id==='USREC'),catalogue=report.sources?.find(s=>s.id==='NBER_ANNOUNCEMENT_CATALOG');
 if(!catalogue||catalogue.dataHash!==hash(JSON.stringify(dataset)))return unavailable('label_catalogue_mismatch','原周期与公告目录版本不匹配，未使用后来目录改写原检验。');
 try{
  if(!Number.isSafeInteger(source?.snapshotId))throw Error('原报告缺少周期标签快照');
  const snapshot=store.db.prepare('SELECT * FROM snapshots WHERE id=?').get(source.snapshotId);if(!snapshot||snapshot.series_id!=='USREC'||snapshot.data_hash!==source.dataHash)throw Error('原周期快照身份或指纹不符');
  const records=store.db.prepare('SELECT period,value FROM observations WHERE snapshot_id=? ORDER BY period').all(snapshot.id).map(r=>[r.period,r.value]);if(hash(JSON.stringify(records))!==snapshot.data_hash)throw Error('周期观测与原数据指纹不符');
  const raw=store.db.prepare('SELECT body FROM raw_blobs WHERE hash=?').get(snapshot.raw_hash);if(!raw||hash(raw.body)!==snapshot.raw_hash)throw Error('原始周期文件缺失或指纹不符');
  if(records.some(([date,v])=>!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(date)||v!==null&&v!==0&&v!==1))throw Error('周期标签频率或取值无效');
  const labels=new Map(records.filter(([,v])=>v!==null).map(([d,v])=>[monthIndex(d),v]));if(!labels.size)throw Error('周期标签没有有效值');
  const lastLabel=Math.max(...labels.keys()),completeCutoff=Math.min(lastLabel,monthIndex(report.asof)-1),bufferedCutoff=completeCutoff-24,onsets=[...labels].filter(([m,v])=>v===1&&labels.get(m-1)===0).map(([m])=>m),known=new Set(dataset.records.filter(r=>r.region==='US'&&r.type==='recession').map(r=>monthIndex(r.startPeriod))),unknown=onsets.filter(m=>!known.has(m));
  const forecasts=[...report.forecasts].sort((a,b)=>a.originMonth-b.originMonth),seen=new Set(),controls=new Map((report.controls||[]).map(c=>[c.originMonth,c]));
  if((report.controls||[]).length!==controls.size)throw Error('对照中存在重复信息月份');
  for(const f of forecasts){if(seen.has(f.originMonth)||f.originMonth!==monthIndex(f.date)||f.date>report.asof||!checkedProbabilities(f.probabilities)||!checkedProbabilities(f.baseline)||horizons.some(h=>![null,0,1].includes(f.actual?.[h])))throw Error('原预测日期、累计概率或结果格式无效');seen.add(f.originMonth);if(controls.size){const c=controls.get(f.originMonth);if(!c||c.date!==f.date||!checkedProbabilities(c.probabilities)||horizons.some(h=>c.actual?.[h]!==f.actual[h]||c.baseline?.[h]!==f.baseline[h]))throw Error('候选与对照不是同一信息点和结果，停止比较');}}
  const windows={};
  for(const h of horizons){
   const classifications=new Map();for(const f of forecasts){let status,reason,outcome=null;
    if(f.originMonth+h>completeCutoff){status='window_incomplete';reason='预测窗口尚未走完，或原标签尚未覆盖至窗口末月';}
    else if(!Array.from({length:h+1},(_,k)=>labels.has(f.originMonth+k)).every(Boolean)){status='label_gap';reason='窗口或起始月份存在缺失标签';}
    else if(labels.get(f.originMonth)!==0){if(f.actual[h]!==null)throw Error('已处于事后衰退的起点被错误赋予可评分结果');status='origin_not_expansion';reason='按所用事后标签，起点已处于衰退，不纳入扩张条件评分';}
    else if(unknown.some(m=>m>f.originMonth&&m<=f.originMonth+h)){status='unverified_onset';reason='窗口内出现尚未核实的周期新起始';}
    else if(f.actual[h]===null){status='original_unscored';reason='原报告没有有效结果，保持空白，不补零';}
    else{outcome=Number(onsets.some(m=>m>f.originMonth&&m<=f.originMonth+h));if(outcome!==f.actual[h])throw Error('原报告结果与原周期标签不一致');status=f.originMonth+h<=bufferedCutoff?'buffered':'provisional';reason=status==='buffered'?'满足原24个月标签缓冲规则':'窗口已走完，但未满足原24个月标签缓冲；按保存标签作暂定评分';}
    classifications.set(f.originMonth,{status,reason,outcome});
   }
   const original=forecasts.filter(f=>classifications.get(f.originMonth).status==='buffered'),complete=forecasts.filter(f=>['buffered','provisional'].includes(classifications.get(f.originMonth).status)),added=complete.filter(f=>classifications.get(f.originMonth).status==='provisional'),recent=complete.filter(f=>f.date>=US_OUTCOME_REVIEW_METHOD.recentFrom),originalMetric=metric(original,h,controls),savedMetric=report.evaluation?.metrics?.[h];
   if(!savedMetric||originalMetric.n!==savedMetric.n||['brier','baseBrier','logLoss','positiveOrigins','alertOrigins','falseAlertOrigins','missedPositiveOrigins'].some(k=>originalMetric[k]!==savedMetric[k]&&(!Number.isFinite(originalMetric[k])||!Number.isFinite(savedMetric[k])||Math.abs(originalMetric[k]-savedMetric[k])>1e-12))||original.at(-1)?.date!==report.evaluation.lastOriginByHorizon?.[h])throw Error('原报告检验范围或分数无法按原规则复现');
   if(controls.size){const saved=report.evaluation.controlsMetrics?.[h];if(!saved||saved.n!==originalMetric.control.n||Math.abs(saved.brier-originalMetric.control.brier)>1e-12)throw Error('原同样本对照分数无法复现');}
   const scope=rows=>({metrics:metric(rows,h,controls),firstOrigin:rows[0]?.date||null,lastOrigin:rows.at(-1)?.date||null,falseAlertSpells:falseSpells(rows,h)}),recentRows=forecasts.filter(f=>f.date>=US_OUTCOME_REVIEW_METHOD.recentFrom).map(f=>{const c=classifications.get(f.originMonth),alert=f.probabilities[h]>=.3;return{date:f.date,informationMonth:f.date.slice(0,7),windowStart:monthDate(f.originMonth+1),windowEnd:endMonth(f.originMonth+h),featurePeriod:f.featurePeriod||null,spread:Number.isFinite(f.values?.[0])?f.values[0]:null,spreadInverted:Number.isFinite(f.values?.[0])?f.values[0]<0:null,probability:f.probabilities[h],baselineProbability:f.baseline[h],controlProbability:controls.get(f.originMonth)?.probabilities[h]??null,threshold:.3,alert,...c,falseAlert:c.outcome===null?null:alert&&c.outcome===0,probabilityIdentity:'原报告的研究模拟估计；不是当年实际发布预测'};});
   windows[h]={horizon:h,original:scope(original),completedWithSavedLabels:scope(complete),addedAfterBuffer:scope(added),since2022:scope(recent),originalMetricsReproduced:true,recentRows,excludedRecent:Object.fromEntries([...new Set(recentRows.filter(r=>r.outcome===null).map(r=>r.status))].map(s=>[s,recentRows.filter(r=>r.status===s).length]))};
  }
  const result={...common,available:true,modelId:report.spec.id,labelSource:{id:'USREC',snapshotId:snapshot.id,dataHash:snapshot.data_hash,rawHash:snapshot.raw_hash,fetchedAt:snapshot.fetched_at,lastPeriod:monthDate(lastLabel),sourceUrl:snapshot.source_url,downloadUrl:'/api/raw?snapshot='+snapshot.id},catalogueHash:catalogue.dataHash,completeOutcomeCutoff:monthDate(completeCutoff).slice(0,7),originalBufferedOutcomeCutoff:monthDate(bufferedCutoff).slice(0,7),windows,notes:['结果来自原报告保存的周期标签。近期0标签不等于NBER逐月正式确认经济扩张，也不保证以后不会修订。','只扩展结果窗口的审视范围，不重估或校准模型，不改变原报告的分数、曲线、阈值和当前概率。','2022年起是为检查近期倒挂信号预设的关注区间，不能当作独立随机验证样本；重叠月份也不是独立危机次数。','近期窗口若没有正例，只能观察误报与概率误差，不能据此检验危机命中率或把零概率当成可靠模型。','这些仍是原报告采用的研究模拟：最新修订输入或部分ALFRED输入版本，并非完整实时标签回测或当年真实公开预测。']};result.reviewHash=hash(JSON.stringify(result));return result;
 }catch(error){return unavailable('review_not_reproduced',error.message);}
}
