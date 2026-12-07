import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
import {bankHealthRepository,BANK_HEALTH_DATA_CODE_HASH} from './bank-health-data.mjs';
import {bankCountryLabels,bankTrainingGate,bankTraining,bankOutcome,bankQuarter,bankPeriod,BANK_SAMPLE_SPEC,BANK_SAMPLE_CODE_HASH} from './bank-sample.mjs';
import {bankCountries} from './bank-countries.mjs';
import {caseCountryCode} from './case-replay.mjs';
import {crisisDirectory} from './crises.mjs';
const {inputLagQuarters,changeQuarters,...commonRules}=BANK_SAMPLE_SPEC;
export const BANK_HEALTH_SAMPLE_SPEC={...commonRules,id:'bank-health-sample-qualification-1.0',inputLagYears:2,minTrainingAnnualInputs:240,identity:'WDI年度银行原值与当前IMF标签的样本检查；不拟合概率，不是真实实时回测'};
export const BANK_HEALTH_SAMPLE_CODE_HASH=hash(readFileSync(new URL('./bank-health-sample.mjs',import.meta.url))+readFileSync(new URL('./case-replay.mjs',import.meta.url))+readFileSync(new URL('../data/currency-universe.json',import.meta.url))+BANK_HEALTH_DATA_CODE_HASH+BANK_SAMPLE_CODE_HASH);
export function bankHealthPopulation(records){
 const reference=JSON.parse(readFileSync(new URL('../data/fiscal-country-reference.json',import.meta.url))).countries,codes=reference.map(c=>c.code),mapping=new Map([...new Set(records.map(r=>r.country))].map(name=>[name,caseCountryCode(name,codes)])),population=new Map(bankCountries.map(c=>[c.code,{...c,basis:'previous_bis_population'}]));
 for(const r of records){const code=mapping.get(r.country);if(code&&!population.has(code))population.set(code,{code,country:r.country,label:r.countryZh,basis:'matched_bank_catalogue_case'});}
 return {countries:[...population.values()].sort((a,b)=>a.code.localeCompare(b.code)),mapping,unmatched:records.filter(r=>!mapping.get(r.country)).map(r=>({id:r.id,country:r.country}))};
}
export function bankHealthPanel(npl,capital,records,{asof,lastLabel,kind='npl'}={}){
 if(!['npl','common'].includes(kind))throw new Error('银行年度样本类型无效');const population=bankHealthPopulation(records),labels=new Map(),caseIndex=new Map(),origins=[],countryCoverage=[];
 for(const c of population.countries){const rows=bankCountryLabels(records.filter(r=>population.mapping.get(r.country)===c.code));labels.set(c.code,rows);for(const r of rows)caseIndex.set(r.id,{...r,code:c.code,label:c.label});const n=new Map(npl[c.code]?.records||[]),cap=new Map(capital[c.code]?.records||[]),inputYears=new Set();let accepted=0,rejected=0;
  for(let q=1995*4;q<=bankQuarter(asof);q++){const inputYear=String(Math.floor(q/4)-2),a=n.get(inputYear),b=cap.get(inputYear);if(!Number.isFinite(a)||a<0||a>100||kind==='common'&&!Number.isFinite(b)){rejected++;continue;}origins.push({q,code:c.code,values:kind==='npl'?[a]:[a,b],inputYear});inputYears.add(inputYear);accepted++;}
  countryCoverage.push({...c,inputOrigins:accepted,distinctInputYears:inputYears.size,rejectedInputOrigins:rejected,firstInputYear:[...inputYears].sort()[0]||null,lastInputYear:[...inputYears].sort().at(-1)||null});
 }
 origins.sort((a,b)=>a.q-b.q||a.code.localeCompare(b.code));return {origins,labels,caseIndex,lastLabel,asofQuarter:bankQuarter(asof),countries:population.countries,countryCoverage,unmatched:population.unmatched};
}
export function bankHealthTrainingGate(panel,fitQuarter){
 const gate=bankTrainingGate(panel,fitQuarter),annualInputs=new Set(bankTraining(panel,fitQuarter).map(o=>o.code+':'+o.inputYear)).size,reasons=[...gate.reasons];if(annualInputs<BANK_HEALTH_SAMPLE_SPEC.minTrainingAnnualInputs)reasons.push('distinct_annual_inputs');return {...gate,counts:{...gate.counts,distinctAnnualInputs:annualInputs},passed:reasons.length===0,reasons};
}
export function qualifyBankHealth(store,{asof}={}){
 const repo=bankHealthRepository(store),saved=['npl','capital'].map(k=>repo.latest(k));if(saved.some(s=>!s))return {available:false,reasons:['银行年度两项原始档案尚未齐备']};
 const directory=crisisDirectory({from:1970,to:Number(asof.slice(0,4)),type:'banking'}),lastLabel=directory.manifest.coverage.imfEnd*4+3,maturityEnd=Math.min(lastLabel,bankQuarter(asof)-1-8),samples=[],caseRows=new Map();
 for(const kind of ['npl','common']){
  const panel=bankHealthPanel(saved[0].data.countries,saved[1].data.countries,directory.records,{asof,lastLabel,kind}),gates=[];
  for(let year=1995;year<=Number(asof.slice(0,4));year++)gates.push(bankHealthTrainingGate(panel,year*4));const byYear=new Map(gates.map(g=>[g.year,g]));
  const metrics=Object.fromEntries([6,12,24].map(h=>{const rows=panel.origins.flatMap(o=>{if(!byYear.get(Math.floor(o.q/4))?.passed)return [];const r=bankOutcome(panel.labels.get(o.code)||[],o.q,h/3,maturityEnd);return r.value===null?[]:[{...o,...r}];}),ids=[...new Set(rows.flatMap(r=>r.eventIds))],cases=ids.map(id=>{const c=panel.caseIndex.get(id);caseRows.set(id,c);const count=rows.filter(r=>r.eventIds.includes(id)).length;return {id,code:c.code,label:c.label,onset:bankPeriod(c.onset),availableOrigins:count,completeWindow:count===h/3};});return [h,{n:rows.length,distinctAnnualInputs:new Set(rows.map(o=>o.code+':'+o.inputYear)).size,positiveOrigins:rows.filter(r=>r.value===1).length,negativeOrigins:rows.filter(r=>r.value===0).length,firstOrigin:rows.length?bankPeriod(rows[0].q):null,lastOrigin:rows.length?bankPeriod(rows.at(-1).q):null,caseCount:cases.length,cases,onsetYears:[...new Set(cases.map(c=>Number(c.onset.slice(0,4))))].sort()}];}));
  samples.push({kind,label:kind==='npl'?'不良贷款比例':'不良贷款比例＋资本资产比',populationRows:panel.countries.length,firstQualifyingFit:gates.find(g=>g.passed)?.fitQuarter||null,annualTraining:gates,countryCoverage:panel.countryCoverage,unmatched:panel.unmatched,metrics});
 }
 const sources=saved.map(s=>({kind:s.kind,snapshotId:s.id,rawHash:s.raw_hash,dataHash:s.data_hash,url:s.source_url,fetchedAt:s.fetched_at})),labelHashes=Object.fromEntries(['crises','banking-months'].map(n=>[n,hash(readFileSync(new URL('../data/'+n+'.json',import.meta.url)))]));
 const report={available:true,asof,spec:BANK_HEALTH_SAMPLE_SPEC,codeHash:BANK_HEALTH_SAMPLE_CODE_HASH,sources,labelHashes,labelCoverageEnd:bankPeriod(lastLabel),evaluationMaturityEnd:bankPeriod(maturityEnd),samples,caseCount:caseRows.size,notes:['年度原值按信息年份减2年取值，仅为固定滞后假设，没有重建真实发布日期或历史版本。','季度起点可共用同一年度值，不增加原始观测；训练另要求至少240个不同经济体输入年份。','样本母体为原BIS核对经济体及可严格匹配的银行目录案例经济体；新增部分由病例入选，存在选择偏差，不是全球无偏样本。','原严格分类、月份、危机/恢复期、截断结束、未知起始和标签缓冲规则保留；未知不作负例。','银行不良贷款可能在危机发生后才明显上升，不能预设它是领先指标；通过样本门槛不证明预测有效。','两项数据均来自WDI转载的IMF金融稳健统计；不是两个独立风险来源。'],current:{probabilities:null,reason:bankQuarter(asof)>lastLabel?'labels_not_current':'qualification_only'},formalProbabilityPublished:false,predictiveModelImplemented:false};report.reportHash=hash(JSON.stringify({codeHash:report.codeHash,spec:report.spec,asof,sources,labelHashes}));return report;
}
