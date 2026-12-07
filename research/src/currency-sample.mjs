import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
import {fxDataRepository} from './fx-data.mjs';
const universeBytes=readFileSync(new URL('../data/currency-universe.json',import.meta.url)),directoryBytes=readFileSync(new URL('../data/currency.json',import.meta.url));
const universe=JSON.parse(universeBytes),directory=JSON.parse(directoryBytes);
export const CURRENCY_SAMPLE_SPEC={id:'currency-sample-qualification-1.0',target:'LV2020目录中新记录的货币危机起始月',inputLagMonths:2,reserveYearLag:2,changeMonths:12,horizons:[6,12,24],maxHorizonMonths:24,labelBufferMonths:24,postOnsetExclusionMonths:60,trainingFromYear:1990,validationFromYear:1995,minTrainingOrigins:2400,minTrainingCountries:10,minTrainingCases:10,minTrainingOnsetYears:3,excludedCurrencies:['EUR','XAF','XOF','XCD'],excludedAreas:['US','EC','SV','PA'],identity:'最新修订输入与事后LV2020起始标签的历史样本资格检查；不拟合概率',notes:['预测目标只指新的目录起始，不表示某国是否仍处于危机。','起始后60个月为研究排除期，避免把目录五年分隔区间当成普通负例；不是作者提供的危机持续期或恢复日。','只有年份的起始不分配月份；与该年相交的结果窗口及其后排除期保持未知。','输入固定滞后2个月；年度储备仅用信息年份减2年和减3年的变化，不把年度值变成月度原始观测。','这些可用性滞后是假设；没有逐次首次发布日期及原始版本，不构成实时回测。','EUR/XAF/XOF/XCD国家行全历史排除，以免在本版重复计算共同货币、回溯换算和合并储备；不能据此判断这些国家没有危机。','US美元基准、EC/SV/PA币制前后口径暂不纳入；未匹配、缺数据、来源断点均不得补正常或零。','固定训练门槛只判断能否尝试拟合，不能证明预测能力或校准质量。']};
export const CURRENCY_SAMPLE_CODE_HASH=hash(readFileSync(new URL('./currency-sample.mjs',import.meta.url),'utf8'));
export const currencyLabelHashes=()=>({currency:hash(directoryBytes),'currency-universe':hash(universeBytes)});
export function currencyMonth(period){const m=/^(\d{4})-(0[1-9]|1[0-2])(?:-\d{2})?$/.exec(period||'');if(!m)throw new Error('需要真实月份');return Number(m[1])*12+Number(m[2])-1;}
export const currencyPeriod=m=>Math.floor(m/12)+'-'+String(m%12+1).padStart(2,'0');
export function currencyLabels(records){return records.map(r=>{const strict=r.precision==='month'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(r.startPeriod||'')&&Number(r.startPeriod.slice(0,4))===r.startYear,onset=strict?currencyMonth(r.startPeriod):null;return {id:r.id,country:r.country,strict,onset,startMin:strict?onset:r.startYear*12,startMax:strict?onset:r.startYear*12+11,reason:strict?null:'year_only'};}).sort((a,b)=>a.startMin-b.startMin);}
export function currencyOutcome(labels,m,h,lastLabel){
 if(m>lastLabel||m+h>lastLabel)return {value:null,reason:'outcome_not_mature',eventIds:[]};
 if(labels.some(c=>m>=c.startMin&&m<=c.startMax+CURRENCY_SAMPLE_SPEC.postOnsetExclusionMonths))return {value:null,reason:'post_onset_exclusion',eventIds:[]};
 if(labels.some(c=>!c.strict&&c.startMax>m&&c.startMin<=m+h))return {value:null,reason:'uncertain_onset',eventIds:[]};
 const events=labels.filter(c=>c.strict&&c.onset>m&&c.onset<=m+h);return {value:Number(events.length>0),reason:null,eventIds:events.map(c=>c.id)};
}
export function currencyFeature(quotes,reserves,flags,m,kind='common'){
 if(!['quote','common'].includes(kind))throw new Error('未知货币样本');
 const t=m-CURRENCY_SAMPLE_SPEC.inputLagMonths,a=quotes.get(t),b=quotes.get(t-12);
 if(![a,b].every(v=>Number.isFinite(v)&&v>0))return {available:false,reason:'missing_exact_quote'};
 for(let k=t-12;k<=t;k++){const f=flags.get(k);if(f?.status==='B'||f?.preBreak)return {available:false,reason:'quote_source_break'};}
 if(a/b>100||a/b<.01)return {available:false,reason:'quote_scale_review'};
 const values=[100*Math.log(a/b)],base={available:true,values,quotePeriod:currencyPeriod(t),quoteReferencePeriod:currencyPeriod(t-12)};
 if(kind==='quote')return base;
 const year=Math.floor(m/12)-CURRENCY_SAMPLE_SPEC.reserveYearLag,now=reserves.get(String(year)),before=reserves.get(String(year-1));
 if(![now,before].every(v=>Number.isFinite(v)&&v>0))return {available:false,reason:'missing_exact_annual_reserves'};
 if(now/before>100||now/before<.01)return {available:false,reason:'reserve_scale_review'};
 return {...base,values:[...values,100*Math.log(now/before)],reservePeriod:String(year),reserveReferencePeriod:String(year-1)};
}
export function currencySamplePanel(monthly,reserves,records,population,{asof,lastLabel=2017*12+11,kind='common'}={}){
 const asofMonth=currencyMonth(asof),origins=[],labels=new Map(),caseIndex=new Map(),countries=[],coverage=[];
 for(const c of population){
  const quote=monthly[c.code],reserve=reserves[c.code],reasons=[];
  if(!c.code)reasons.push('unmatched_historical_entity');else if(CURRENCY_SAMPLE_SPEC.excludedAreas.includes(c.code))reasons.push(c.code==='US'?'usd_numeraire':'currency_regime_scope');
  if(!quote)reasons.push('missing_quote_area');else if(CURRENCY_SAMPLE_SPEC.excludedCurrencies.includes(quote.currency))reasons.push('common_currency_scope');
  const rows=currencyLabels(records.filter(r=>r.country===c.country));for(const r of rows)caseIndex.set(r.id,{...r,code:c.code,label:quote?.label||c.country});
  const base={code:c.code,country:c.country,label:quote?.label||c.country,currency:quote?.currency||null,sourceRow:c.sourceRow,labelCount:rows.length,monthLabels:rows.filter(r=>r.strict).length,yearOnlyLabels:rows.filter(r=>!r.strict).length};
  if(reasons.length){coverage.push({...base,included:false,reasons,inputOrigins:0,rejectedInputs:{}});continue;}
  countries.push(base);labels.set(c.code,rows);const q=new Map(quote.records.map(([p,v])=>[currencyMonth(p),v])),r=new Map(reserve?.records||[]),f=new Map(Object.entries(quote.flags||{}).map(([p,v])=>[currencyMonth(p),v])),countryOrigins=[],rejectedInputs={};
  for(let m=CURRENCY_SAMPLE_SPEC.trainingFromYear*12;m<=asofMonth;m++){const feature=currencyFeature(q,r,f,m,kind);if(feature.available){const row={m,code:c.code,...feature};origins.push(row);countryOrigins.push(row);}else rejectedInputs[feature.reason]=(rejectedInputs[feature.reason]||0)+1;}
  coverage.push({...base,included:true,reasons:[],inputOrigins:countryOrigins.length,firstInputOrigin:countryOrigins.length?currencyPeriod(countryOrigins[0].m):null,lastInputOrigin:countryOrigins.length?currencyPeriod(countryOrigins.at(-1).m):null,distinctReservePairs:new Set(countryOrigins.map(o=>o.reservePeriod).filter(Boolean)).size,rejectedInputs});
 }
 origins.sort((a,b)=>a.m-b.m||a.code.localeCompare(b.code));return {origins,labels,caseIndex,countries,coverage,lastLabel,asofMonth};
}
export function currencyTraining(panel,fitMonth){
 const limit=Math.min(panel.lastLabel,fitMonth-1-CURRENCY_SAMPLE_SPEC.labelBufferMonths),rows=[];
 for(const o of panel.origins){if(o.m+CURRENCY_SAMPLE_SPEC.maxHorizonMonths>limit)continue;const result=currencyOutcome(panel.labels.get(o.code)||[],o.m,CURRENCY_SAMPLE_SPEC.maxHorizonMonths,limit);if(result.value!==null)rows.push({...o,outcome:result.value,eventIds:result.eventIds,outcomeEnd:o.m+CURRENCY_SAMPLE_SPEC.maxHorizonMonths});}
 return rows;
}
export function currencyTrainingGate(panel,fitMonth){
 const rows=currencyTraining(panel,fitMonth),cases=[...new Set(rows.flatMap(o=>o.eventIds))],years=[...new Set(cases.map(id=>Math.floor(panel.caseIndex.get(id).onset/12)))].sort(),counts={origins:rows.length,countries:new Set(rows.map(o=>o.code)).size,cases:cases.length,onsetYears:years.length},reasons=[];
 for(const [name,min] of [['origins',CURRENCY_SAMPLE_SPEC.minTrainingOrigins],['countries',CURRENCY_SAMPLE_SPEC.minTrainingCountries],['cases',CURRENCY_SAMPLE_SPEC.minTrainingCases],['onsetYears',CURRENCY_SAMPLE_SPEC.minTrainingOnsetYears]])if(counts[name]<min)reasons.push(name);
 return {year:Math.floor(fitMonth/12),fitPeriod:currencyPeriod(fitMonth),maturityBoundary:currencyPeriod(Math.min(panel.lastLabel,fitMonth-1-CURRENCY_SAMPLE_SPEC.labelBufferMonths)),counts,caseIds:cases,onsetYears:years,passed:reasons.length===0,reasons};
}
export function qualifyCurrencySample(store,{asof}={}){
 const repo=fxDataRepository(store),snapshots=['monthly','reserves'].map(k=>repo.latest(k));if(snapshots.some(s=>!s))return {available:false,reasons:['月度汇率与年度储备两份档案尚未齐备'],spec:CURRENCY_SAMPLE_SPEC};
 const labelEnd=directory.manifest.coverage.lv2020End*12+11,asofMonth=currencyMonth(asof),maturityEnd=Math.min(labelEnd,asofMonth-1-CURRENCY_SAMPLE_SPEC.labelBufferMonths),records=directory.records.filter(r=>r.type==='currency'),samples=[];
 for(const kind of ['quote','common']){
  const panel=currencySamplePanel(snapshots[0].data.countries,snapshots[1].data.countries,records,universe.countries,{asof,lastLabel:labelEnd,kind}),annual=[];
  for(let year=1995;year<=Math.floor(asofMonth/12);year++)annual.push(currencyTrainingGate(panel,year*12));
  const metrics={};for(const h of [6,12,24]){
   const eligible=[],rejected={};let beforeGate=0;
   for(const o of panel.origins){if(o.m<1995*12)continue;const result=currencyOutcome(panel.labels.get(o.code),o.m,h,maturityEnd);if(result.value===null){rejected[result.reason]=(rejected[result.reason]||0)+1;continue;}beforeGate++;const gate=annual[Math.floor(o.m/12)-1995];if(!gate?.passed){rejected.insufficient_training=(rejected.insufficient_training||0)+1;continue;}eligible.push({...o,...result});}
   const ids=[...new Set(eligible.flatMap(o=>o.eventIds))],cases=ids.map(id=>panel.caseIndex.get(id)),years=[...new Set(cases.map(c=>Math.floor(c.onset/12)))].sort(),blocks=[];
   for(const year of years){const last=blocks.at(-1);if(last&&year<=last.at(-1)+1)last.push(year);else blocks.push([year]);}
   const positives=eligible.filter(o=>o.value===1).length;
   metrics[h]={n:eligible.length,eligibleBeforeTrainingGate:beforeGate,positiveOrigins:positives,negativeOrigins:eligible.length-positives,countries:new Set(eligible.map(o=>o.code)).size,firstOrigin:eligible.length?currencyPeriod(eligible[0].m):null,lastOrigin:eligible.length?currencyPeriod(eligible.at(-1).m):null,caseCount:ids.length,caseIds:ids,onsetYears:years,adjacentYearBlocks:blocks,rejected,hasBothOutcomeClasses:positives>0&&positives<eligible.length};
  }
  samples.push({kind,label:kind==='quote'?'滞后汇率同比对数变化':'同一汇率变化＋滞后年度储备变化',countryCoverage:panel.coverage,annualTraining:annual,firstQualifyingFit:annual.find(g=>g.passed)?.fitPeriod||null,metrics});
 }
 const sources=snapshots.map(s=>({kind:s.kind,snapshotId:s.id,dataHash:s.data_hash,rawHash:s.raw_hash,sourceUrl:s.source_url,fetchedAt:s.fetched_at})),labelHashes=currencyLabelHashes(),report={available:true,asof,spec:CURRENCY_SAMPLE_SPEC,codeHash:CURRENCY_SAMPLE_CODE_HASH,labelHashes,sources,population:universe.manifest,labelCoverageEnd:currencyPeriod(labelEnd),evaluationMaturityEnd:currencyPeriod(maturityEnd),labels:{total:records.length,withMonth:currencyLabels(records).filter(c=>c.strict).length,yearOnly:currencyLabels(records).filter(c=>!c.strict).length},samples,current:{probabilities:null,reason:asofMonth>labelEnd?'labels_not_current':'qualification_only'},release:{status:'sample_qualification_only',formalProbabilityPublished:false,predictiveModelImplemented:false},limits:['本检查没有训练或选择概率模型。门槛通过也不等于任何概率可以发布。','同一国家相邻月及重叠结果窗口相关；年度储备重复使用不增加独立年度观测。','同一年或相邻年案例可能属于同一共同冲击；不能将国家月份视作独立试验。','原始目录的缺项只表示未记录该定义的起始；年度筛查候选从未用作正负标签。','最新修订汇率/储备、当前国家匹配和事后标签仍可能带来修订与选择偏差。','2018年后没有续编标签，不能把后续月份当作负例或发布当前货币危机概率。']};
 report.reportHash=hash(JSON.stringify({asof,spec:report.spec,codeHash:report.codeHash,labelHashes,sources}));return report;
}
