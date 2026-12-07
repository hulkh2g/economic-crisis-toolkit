import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
import {bankCountries} from './bank-countries.mjs';
import {bankDataRepository} from './bank-data.mjs';
import {crisisDirectory} from './crises.mjs';
export const BANK_SAMPLE_SPEC={id:'banking-sample-qualification-1.0',inputLagQuarters:2,changeQuarters:4,horizonQuarters:{6:2,12:4,24:8},maxHorizonQuarters:8,labelBufferQuarters:8,recoveryBufferQuarters:8,trainFromYear:1970,validationFromYear:1995,minTrainingOrigins:240,minTrainingCountries:10,minTrainingCases:5,minTrainingOnsetYears:3,identity:'最新修订BIS输入与当前IMF标签的历史条件样本检查；不是实时回测，也不是概率模型'};
export const BANK_SAMPLE_CODE_HASH=hash(['bank-sample.mjs','bank-data.mjs','bank-countries.mjs','crises.mjs'].map(name=>readFileSync(new URL('./'+name,import.meta.url),'utf8')).join('\n'));
export function bankQuarter(value){
 const m=/^(\d{4})-(?:Q([1-4])|(0[1-9]|1[0-2])(?:-\d{2})?)$/.exec(value);if(!m)throw new Error('银行样本需要真实季度或月份');
 return Number(m[1])*4+(m[2]?Number(m[2])-1:Math.floor((Number(m[3])-1)/3));
}
export const bankPeriod=q=>Math.floor(q/4)+'-Q'+(q%4+1);
export function bankCountryLabels(records){
 return records.map(r=>{
  const conflict=Number.isInteger(r.alternativeStartYear)&&r.alternativeStartYear!==r.startYear;
  const strict=r.classification==='systemic'&&r.startPrecision==='month'&&/^\d{4}-\d{2}$/.test(r.startPeriod||'')&&Number(r.startPeriod.slice(0,4))===r.startYear&&!conflict;
  const startMin=strict?bankQuarter(r.startPeriod):Math.min(r.startYear,r.alternativeStartYear||r.startYear)*4,startMax=strict?startMin:Math.max(r.startYear,r.alternativeStartYear||r.startYear)*4+3;
  const end=Number.isInteger(r.endYear)?r.endYear*4+3:null;
  return {id:r.id,country:r.country,classification:r.classification,strict,startMin,startMax,onset:strict?startMin:null,end,truncated:Boolean(r.endTruncated)||end===null,reason:strict?null:conflict?'conflicting_year':r.classification!=='systemic'?'uncertain_classification':'year_only'};
 });
}
function originPhase(labels,q){
 for(const c of labels){
  if(q<c.startMin)continue;
  if(c.truncated&&(c.end===null||q>c.end))return 'uncertain_end';
  if(q<=c.end+BANK_SAMPLE_SPEC.recoveryBufferQuarters)return 'crisis_or_recovery';
 }
 return null;
}
export function bankOutcome(labels,q,h,lastLabel){
 const phase=originPhase(labels,q);if(phase)return {value:null,reason:phase,eventIds:[]};
 if(q+h>lastLabel)return {value:null,reason:'outcome_not_mature',eventIds:[]};
 if(labels.some(c=>!c.strict&&c.startMax>q&&c.startMin<=q+h))return {value:null,reason:'uncertain_onset',eventIds:[]};
 const events=labels.filter(c=>c.strict&&c.onset>q&&c.onset<=q+h);
 return {value:Number(events.length>0),reason:null,eventIds:events.map(c=>c.id)};
}
export function bankFeature(gap,dsr,q,kind){
 if(!['gap','common'].includes(kind))throw new Error('未知银行样本');
 const input=q-BANK_SAMPLE_SPEC.inputLagQuarters,g=gap?.get(input);if(!Number.isFinite(g))return null;
 if(kind==='gap')return {values:[g],inputQuarter:input};
 const now=dsr?.get(input),prior=dsr?.get(input-BANK_SAMPLE_SPEC.changeQuarters);if(!Number.isFinite(now)||!Number.isFinite(prior))return null;
 return {values:[g,now-prior],inputQuarter:input,changeReferenceQuarter:input-BANK_SAMPLE_SPEC.changeQuarters};
}
export function bankTraining(panel,fitQuarter){
 const limit=Math.min(panel.lastLabel,fitQuarter-1-BANK_SAMPLE_SPEC.labelBufferQuarters),rows=[];
 for(const o of panel.origins){
  if(o.q+BANK_SAMPLE_SPEC.maxHorizonQuarters>limit)continue;
  const outcome=bankOutcome(panel.labels.get(o.code)||[],o.q,BANK_SAMPLE_SPEC.maxHorizonQuarters,limit);
  if(outcome.value!==null)rows.push({...o,outcome:outcome.value,eventIds:outcome.eventIds,outcomeEnd:o.q+BANK_SAMPLE_SPEC.maxHorizonQuarters});
 }
 return rows;
}
export function bankTrainingGate(panel,fitQuarter,caseIndex=panel.caseIndex){
 const rows=bankTraining(panel,fitQuarter),countries=new Set(rows.map(r=>r.code)),cases=[...new Set(rows.flatMap(r=>r.eventIds))],years=[...new Set(cases.map(id=>Math.floor(caseIndex.get(id).onset/4)))].sort();
 const counts={origins:rows.length,countries:countries.size,cases:cases.length,onsetYears:years.length},reasons=[];
 for(const [name,minimum] of [['origins',BANK_SAMPLE_SPEC.minTrainingOrigins],['countries',BANK_SAMPLE_SPEC.minTrainingCountries],['cases',BANK_SAMPLE_SPEC.minTrainingCases],['onsetYears',BANK_SAMPLE_SPEC.minTrainingOnsetYears]])if(counts[name]<minimum)reasons.push(name);
 return {year:Math.floor(fitQuarter/4),fitQuarter:bankPeriod(fitQuarter),maturityBoundary:bankPeriod(Math.min(panel.lastLabel,fitQuarter-1-BANK_SAMPLE_SPEC.labelBufferQuarters)),counts,caseIds:cases,onsetYears:years,passed:reasons.length===0,reasons};
}
function yearBlocks(cases){
 const years=[...new Set(cases.map(c=>Math.floor(c.onset/4)))].sort(),blocks=[];
 for(const year of years){const last=blocks.at(-1);if(last&&year<=last.at(-1)+1)last.push(year);else blocks.push([year]);}
 return blocks.map(years=>({years,cases:cases.filter(c=>years.includes(Math.floor(c.onset/4))).map(c=>c.id)}));
}
export function bankSamplePanel(gap,dsr,records,{asof,lastLabel,kind='gap'}){
 const asofQuarter=bankQuarter(asof),labels=new Map(),caseIndex=new Map(),origins=[],countryCoverage=[];
 for(const c of bankCountries){
  const rows=bankCountryLabels(records.filter(r=>r.country===c.country));labels.set(c.code,rows);for(const r of rows)caseIndex.set(r.id,{...r,code:c.code,label:c.label});
  const g=new Map(gap[c.code]?.records.map(([d,v])=>[bankQuarter(d),v])||[]),d=new Map(dsr?.[c.code]?.records.map(([d,v])=>[bankQuarter(d),v])||[]),countryOrigins=[];
  for(let q=BANK_SAMPLE_SPEC.trainFromYear*4;q<=asofQuarter;q++){const f=bankFeature(g,d,q,kind);if(f){const row={q,code:c.code,...f};origins.push(row);countryOrigins.push(row);}}
  countryCoverage.push({code:c.code,label:c.label,inputOrigins:countryOrigins.length,firstOrigin:countryOrigins.length?bankPeriod(countryOrigins[0].q):null,lastOrigin:countryOrigins.length?bankPeriod(countryOrigins.at(-1).q):null});
 }
 origins.sort((a,b)=>a.q-b.q||a.code.localeCompare(b.code));return {origins,labels,caseIndex,lastLabel,asofQuarter,countryCoverage};
}
export function qualifyBankSample(store,{asof}={}){
 const asofQuarter=bankQuarter(asof),repo=bankDataRepository(store),snapshots=['gap','dsr'].map(kind=>repo.latest(kind));
 if(!snapshots[0]||!snapshots[1])return {available:false,reasons:['两组银行研究原始档案尚未齐备'],spec:BANK_SAMPLE_SPEC};
 const directory=crisisDirectory({from:BANK_SAMPLE_SPEC.trainFromYear,to:2026,type:'banking'}),lastLabel=directory.manifest.coverage.imfEnd*4+3,maturityEnd=Math.min(lastLabel,asofQuarter-1-BANK_SAMPLE_SPEC.labelBufferQuarters),samples=[];let caseIndex;
 for(const kind of ['gap','common']){
  const panel=bankSamplePanel(snapshots[0].data.countries,snapshots[1].data.countries,directory.records,{asof,lastLabel,kind}),{origins,labels,countryCoverage}=panel;caseIndex=panel.caseIndex;const annual=[];
  for(let year=BANK_SAMPLE_SPEC.validationFromYear;year<=Math.floor(asofQuarter/4);year++)annual.push(bankTrainingGate(panel,year*4));
  const metrics={};
  for(const [months,h] of Object.entries(BANK_SAMPLE_SPEC.horizonQuarters)){
   const eligible=[],rejected={},beforeGate=[];
   for(const o of origins){
    if(o.q<BANK_SAMPLE_SPEC.validationFromYear*4)continue;
    const outcome=bankOutcome(labels.get(o.code),o.q,h,maturityEnd);if(outcome.value===null){rejected[outcome.reason]=(rejected[outcome.reason]||0)+1;continue;}
    const row={...o,...outcome};beforeGate.push(row);const gate=annual[Math.floor(o.q/4)-BANK_SAMPLE_SPEC.validationFromYear];
    if(!gate?.passed){rejected.insufficient_training=(rejected.insufficient_training||0)+1;continue;}eligible.push(row);
   }
   const cases=[...new Set(eligible.flatMap(r=>r.eventIds))].map(id=>caseIndex.get(id)),positives=eligible.filter(r=>r.value===1).length;
   metrics[months]={horizonQuarters:h,eligibleBeforeTrainingGate:beforeGate.length,n:eligible.length,positiveOrigins:positives,negativeOrigins:eligible.length-positives,countries:new Set(eligible.map(r=>r.code)).size,firstOrigin:eligible.length?bankPeriod(eligible[0].q):null,lastOrigin:eligible.length?bankPeriod(eligible.at(-1).q):null,caseIds:cases.map(c=>c.id),caseCount:cases.length,onsetYears:[...new Set(cases.map(c=>Math.floor(c.onset/4)))].sort(),adjacentYearBlocks:yearBlocks(cases),rejected,hasBothOutcomeClasses:positives>0&&positives<eligible.length};
  }
  samples.push({kind,label:kind==='gap'?'信贷缺口单指标':'信贷缺口＋偿债率四季变化',countryCoverage,annualTraining:annual,firstQualifyingFit:annual.find(r=>r.passed)?.fitQuarter||null,metrics});
 }
 const sources=snapshots.map(s=>({kind:s.kind,snapshotId:s.id,dataHash:s.data_hash,rawHash:s.raw_hash,sourceUrl:s.source_url,fetchedAt:s.fetched_at})),labelHashes=Object.fromEntries(['crises','banking-months'].map(name=>[name,hash(readFileSync(new URL('../data/'+name+'.json',import.meta.url)))]));
 const cases=[...caseIndex.values()].map(c=>({id:c.id,code:c.code,label:c.label,classification:c.classification,strict:c.strict,onsetQuarter:c.strict?bankPeriod(c.onset):null,reason:c.reason,truncatedEnd:c.truncated}));
 const report={available:true,asof,spec:BANK_SAMPLE_SPEC,codeHash:BANK_SAMPLE_CODE_HASH,sources,labelHashes,labelCoverageEnd:bankPeriod(lastLabel),evaluationMaturityEnd:bankPeriod(maturityEnd),cases,samples,current:{probabilities:null,reason:asofQuarter>lastLabel?'labels_not_current':'qualification_only',note:'当前标签/状态未确认，本检查不拟合概率；不延用旧值。'},release:{status:'sample_qualification_only',formalProbabilityPublished:false,predictiveModelImplemented:false},limits:['年度训练资格仅表示样本可以进入拟合尝试，不等于模型有效。','国家季度与重叠窗口相互相关；国家案例、年份分组都不是独立全球危机次数。','结束端点截断后的起点保守排除，不表示该国一直处于危机。','最新修订输入、事后阶段条件与当前目录仍有前视偏差；固定两季度输入滞后/八季度标签缓冲不是真实发布日期核验。','没有2018年以后系统性银行危机正例的验证能力时，不能用连续负例证明准确。']};
 report.reportHash=hash(JSON.stringify({spec:report.spec,codeHash:report.codeHash,asof,sources,labelHashes}));return report;
}
