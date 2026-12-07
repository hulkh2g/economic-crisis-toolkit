import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
import {fiscalDataRepository,FISCAL_CODE_HASH} from './fiscal-data.mjs';
const populationBytes=readFileSync(new URL('../data/currency-universe.json',import.meta.url)),labelBytes=readFileSync(new URL('../data/currency.json',import.meta.url));
export const sovereignPopulation=JSON.parse(populationBytes).countries;
export const sovereignOnsets=JSON.parse(labelBytes).records.filter(r=>r.type==='sovereign_onset');
export const sovereignLabelHashes=()=>({onsets:hash(JSON.stringify(sovereignOnsets)),population:hash(populationBytes)});
export const SOVEREIGN_SAMPLE_SPEC={id:'sovereign-annual-sample-1.0',target:'LV2020新增主权起始年度',horizons:[12,24],horizonYears:{12:1,24:2},sixMonthStatus:'annual_labels_insufficient',inputLagYears:2,labelBufferYears:2,maxHorizonYears:2,postOnsetExclusionYears:2,trainFromYear:1970,validationFromYear:1995,minTrainingOrigins:240,minTrainingCountries:10,minTrainingCases:10,minTrainingOnsetYears:3,identity:'年末起点的最新修订历史研究；不是实时回测或违约存量状态判断'};
export const SOVEREIGN_SAMPLE_CODE_HASH=hash(readFileSync(new URL('./sovereign-sample.mjs',import.meta.url))+FISCAL_CODE_HASH);
export function sovereignAnnualLabels(records){const seen=new Set();return records.map(r=>{if(!Number.isInteger(r.startYear)||!r.id||seen.has(r.startYear))throw new Error('主权年度起始标签无效或重复');seen.add(r.startYear);return {id:r.id,country:r.country,onsetYear:r.startYear,originalPeriod:r.startPeriod||String(r.startYear),originalPrecision:r.precision};}).sort((a,b)=>a.onsetYear-b.onsetYear);}
export function sovereignOutcome(labels,year,horizonYears,lastLabel){
 if(!Number.isInteger(year)||![0,1,2].includes(horizonYears))throw new Error('主权研究需要年度起点与完整年度窗口');
 if(year>lastLabel||year+horizonYears>lastLabel)return {value:null,reason:'outcome_not_mature',eventIds:[]};
 if(labels.some(c=>year>=c.onsetYear&&year<=c.onsetYear+SOVEREIGN_SAMPLE_SPEC.postOnsetExclusionYears))return {value:null,reason:'research_post_onset_exclusion',eventIds:[]};
 const cases=labels.filter(c=>c.onsetYear>year&&c.onsetYear<=year+horizonYears);return {value:Number(cases.length>0),reason:null,eventIds:cases.map(c=>c.id)};
}
export function sovereignFiscalPanel(interest,records,population,{asof,lastLabel=2017}={}){
 const endYear=Number(asof.slice(0,4))-1,origins=[],countries=[],coverage=[],labels=new Map(),caseIndex=new Map();
 for(const c of population){const local=sovereignAnnualLabels(records.filter(r=>r.country===c.country));for(const e of local)caseIndex.set(e.id,{...e,code:c.code});
  const input=c.code&&interest[c.code],profile={code:c.code,country:c.country,label:input?.label||c.country,sourceRow:c.sourceRow,labelCount:local.length},rejected={};
  if(!c.code||!input){coverage.push({...profile,included:false,reason:!c.code?'unmatched_historical_entity':'missing_fiscal_country',origins:0});continue;}
  const values=new Map(input.records),valid=[];countries.push(profile);labels.set(c.code,local);
  for(let year=SOVEREIGN_SAMPLE_SPEC.trainFromYear;year<=endYear;year++){const period=String(year-SOVEREIGN_SAMPLE_SPEC.inputLagYears),raw=values.get(period);if(!Number.isFinite(raw)||raw<0){const reason=raw<0?'negative_fiscal_input':'missing_exact_fiscal_year';rejected[reason]=(rejected[reason]||0)+1;continue;}const row={code:c.code,year,inputYear:period,rawInterest:raw,values:[100*Math.log1p(raw/100)]};origins.push(row);valid.push(row);}
  coverage.push({...profile,included:true,origins:valid.length,firstOrigin:valid[0]?.year||null,lastOrigin:valid.at(-1)?.year||null,rejectedInputs:rejected});
 }
 origins.sort((a,b)=>a.year-b.year||a.code.localeCompare(b.code));return {origins,countries,coverage,labels,caseIndex,lastLabel,endYear};
}
export function sovereignTraining(panel,fitYear){const boundary=Math.min(panel.lastLabel,fitYear-SOVEREIGN_SAMPLE_SPEC.labelBufferYears);return panel.origins.flatMap(o=>{if(o.year+2>boundary)return [];const result=sovereignOutcome(panel.labels.get(o.code)||[],o.year,2,boundary);return result.value===null?[]:[{...o,...result,outcomeEnd:o.year+2}];});}
export function sovereignTrainingGate(panel,fitYear){
 const rows=sovereignTraining(panel,fitYear),caseIds=[...new Set(rows.flatMap(r=>r.eventIds))],years=[...new Set(caseIds.map(id=>panel.caseIndex.get(id).onsetYear))].sort(),counts={origins:rows.length,countries:new Set(rows.map(r=>r.code)).size,cases:caseIds.length,onsetYears:years.length},reasons=[];
 for(const [key,min] of [['origins',240],['countries',10],['cases',10],['onsetYears',3]])if(counts[key]<min)reasons.push(key);
 return {fitYear,maturityBoundary:Math.min(panel.lastLabel,fitYear-2),counts,caseIds,onsetYears:years,passed:reasons.length===0,reasons};
}
export function sovereignPanelFromStore(store,asof){const s=fiscalDataRepository(store).latest('interest');if(!s)throw new Error('主权模型所需财政付息数据尚未取得');return {snapshot:s,panel:sovereignFiscalPanel(s.data.countries,sovereignOnsets,sovereignPopulation,{asof})};}
