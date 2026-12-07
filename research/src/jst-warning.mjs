import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
import {bankDataRepository} from './bank-data.mjs';
import {JST_METHOD,jstValues} from './jst-panel.mjs';
import {fitLogit,cumulative,MODEL_CODE_HASH} from './model.mjs';
import {bankMetrics,BANK_MODEL_CODE_HASH} from './bank-model.mjs';

export const JST_WARNING_SPEC={id:'jst-annual-warning-research-1.0',horizons:[12,24],inputLagYears:2,maxHorizonYears:2,labelBufferYears:2,creditChangeYears:5,houseChangeYears:3,validationFrom:1995,trainingStarts:[1870,1950],minOrigins:240,minCountries:10,minCases:5,minOnsetYears:3,ridge:2,threshold:.1,sensitivityThresholds:[.05,.1,.3],identity:'JST现版事后首年标签与最新修订年度输入的扩展训练历史研究；不是实时预测',notes:['信息年Y是Y年年初，输入末年为Y−2；12/24月长度分别指Y、Y至Y+1完整历年，不给出六个月概率。','目标仅为窗口内出现JST银行危机首年标签；没有完整持续期，未以“起点正常”为条件。','主训练保留1870年以来可用位置，1950年以来重新训练版本作为预先指定的年代检查，不按成绩选择。','结果两年完整后再留两年缓冲，训练末结果年不晚于拟合年−3；标准化仅使用该次训练暴露。','既有历史已被多个候选研究，按时间验证不是从未看过的外部前瞻试验。','历史编制、国界、战争、城市/全国覆盖和拼接断点尚未完全编码；两年滞后不等于已核实的首次公布日。','JST源止于2020，不补后续负例；当前输入缺失或标签过期时保留空白，不拿旧输入冒充当前状态。','10%提示线及5%/30%敏感性预先固定；多个国家和重叠窗口不是独立全球危机次数。']};
const H=JST_WARNING_SPEC.horizons,protocol=readFileSync(new URL('../docs/JST_WARNING_PROTOCOL.md',import.meta.url));
export const JST_WARNING_CODE_HASH=hash(readFileSync(new URL('./jst-warning.mjs',import.meta.url))+MODEL_CODE_HASH+BANK_MODEL_CODE_HASH+hash(protocol)+hash(JSON.stringify(JST_METHOD)));
export function jstWarningInputKey(store){return (bankDataRepository(store).latest('jst')?.data_hash||'missing')+':'+hash(protocol);}
export function jstWarningFeature(rows,year){
 const last=year-2,credit=Array.from({length:6},(_,i)=>rows.get(last-5+i)),house=Array.from({length:4},(_,i)=>rows.get(last-3+i));
 if(credit.some(r=>!r||r.creditGdp===null))return {available:false,reason:'missing_six_credit_years'};
 if(house.some(r=>!r||r.realHousePrice===null))return {available:false,reason:'missing_four_house_years'};
 return {available:true,values:[credit.at(-1).creditGdp-credit[0].creditGdp,(house.at(-1).realHousePrice/house[0].realHousePrice-1)*100],inputYear:last,creditBaseYear:last-5,houseBaseYear:last-3};
}
export function jstWarningPanel(data,{asof}={}){
 const asofYear=Number(asof.slice(0,4)),countries=Object.values(data.countries).map(c=>({...Object.fromEntries(Object.entries(c).filter(([k])=>k!=='records')),rows:c.records.map(jstValues)})),maps=new Map(countries.map(c=>[c.code,new Map(c.rows.map(r=>[r.year,r]))])),lastLabel=Math.max(...countries.flatMap(c=>c.rows.filter(r=>r.crisisJST!==null).map(r=>r.year))),origins=[],rejected={},cases=[];
 for(const c of countries){const rows=maps.get(c.code);for(const r of c.rows)if(r.crisisJST===1)cases.push({id:'jst-'+c.code+'-'+r.year,code:c.code,label:c.label,year:r.year,narrativePdfPages:JST_METHOD.narrativePages[c.iso3+'-'+r.year]||[]});
  for(let year=1870;year<=asofYear;year++){const f=jstWarningFeature(rows,year);if(!f.available){rejected[f.reason]=(rejected[f.reason]||0)+1;continue;}origins.push({code:c.code,year,...f});}
 }
 origins.sort((a,b)=>a.year-b.year||a.code.localeCompare(b.code));return {countries,maps,origins,cases,lastLabel,asofYear,rejected};
}
export function jstWarningOutcome(panel,code,year,horizon,lastYear){
 const years=Array.from({length:horizon},(_,i)=>year+i);if(years.at(-1)>lastYear)return {value:null,eventIds:[],reason:'outcome_not_mature'};
 const rows=panel.maps.get(code),labels=years.map(y=>rows.get(y)?.crisisJST);if(labels.some(v=>v!==0&&v!==1))return {value:null,eventIds:[],reason:'missing_label'};
 const events=years.filter((y,i)=>labels[i]===1);return {value:events.length?1:0,eventIds:events.map(y=>'jst-'+code+'-'+y),firstEventYear:events[0]??null,reason:null};
}
export function jstWarningTraining(panel,fitYear,fromYear=1870){
 const maturityEnd=Math.min(panel.lastLabel,fitYear-3),origins=panel.origins.filter(o=>o.year>=fromYear&&o.year+1<=maturityEnd&&jstWarningOutcome(panel,o.code,o.year,2,maturityEnd).value!==null),samples=[];
 for(const o of origins)for(let k=1;k<=2;k++){const year=o.year+k-1,y=panel.maps.get(o.code).get(year).crisisJST;samples.push({code:o.code,origin:o.year,outcomeYear:year,k,values:o.values,y,w:.5});if(y)break;}
 const positive=samples.filter(s=>s.y===1),caseIds=[...new Set(positive.map(s=>'jst-'+s.code+'-'+s.outcomeYear))],onsetYears=[...new Set(positive.map(s=>s.outcomeYear))].sort((a,b)=>a-b),counts={origins:origins.length,countries:new Set(origins.map(o=>o.code)).size,cases:caseIds.length,onsetYears:onsetYears.length},minimum={origins:240,countries:10,cases:5,onsetYears:3},reasons=Object.keys(minimum).filter(k=>counts[k]<minimum[k]);
 return {origins,samples,gate:{passed:!reasons.length,reasons,counts,caseIds,onsetYears,fitYear,fromYear,maturityEnd},lastOutcome:samples.length?Math.max(...samples.map(s=>s.outcomeYear)):null};
}
const design=(values,k,kind='joint')=>kind==='joint'?[...values,k-1.5]:kind==='credit'?[values[0],k-1.5]:kind==='property'?[values[1],k-1.5]:kind==='time'?[k-1.5]:[];
export function fitJstWarning(panel,year,fromYear){
 const t=jstWarningTraining(panel,year,fromYear),common={fitYear:year,fromYear,gate:t.gate,trainLastOutcome:t.lastOutcome,trainingFingerprint:hash(JSON.stringify(t.samples)),model:null};if(!t.gate.passed)return {...common,reason:'insufficient_training'};
 try{const fits=Object.fromEntries(['joint','credit','property','time','constant'].map(kind=>[kind,fitLogit(t.samples.map(s=>({...s,x:design(s.values,s.k,kind)})),{ridge:2})]));return {...common,model:fits.joint,controls:{credit:fits.credit,property:fits.property,time:fits.time,constant:fits.constant},inputRanges:[0,1].map(i=>[Math.min(...t.origins.map(o=>o.values[i])),Math.max(...t.origins.map(o=>o.values[i]))]),exposures:t.samples.length,matchedExposureFingerprints:Object.fromEntries(Object.keys(fits).map(k=>[k,hash(JSON.stringify(t.samples.map(({values,...s})=>s)))]))};}
 catch(e){return {...common,reason:'fit_failed',error:e.message};}
}
export function jstWarningProbabilities(model,values,kind='joint'){
 const sigmoid=z=>z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z));return Object.fromEntries(cumulative([1,2].map(k=>{const x=design(values,k,kind);return sigmoid(model.coefficients[0]+x.reduce((s,v,i)=>s+(v-model.means[i])/model.scales[i]*model.coefficients[i+1],0));}),[1,2]).map(([h,p])=>[h*12,p]));
}
export function jstWarningContributions(model,before,after){
 const start=jstWarningProbabilities(model,before),end=jstWarningProbabilities(model,after),first=jstWarningProbabilities(model,[after[0],before[1]]),second=jstWarningProbabilities(model,[before[0],after[1]]);return [0,1].map(i=>Object.fromEntries(H.map(h=>[h,i===0?((first[h]-start[h])+(end[h]-second[h]))/2:((second[h]-start[h])+(end[h]-first[h]))/2])));
}
function metrics(rows,h){const result=bankMetrics(rows,h),alternatives={};for(const [kind,key] of [['credit','control'],['property','propertyControl'],['time','timeControl'],['constant','baseline']])alternatives[kind]=bankMetrics(rows.map(r=>({...r,probabilities:r[key]})),h);return {...result,alternatives};}
function review(rows,panel,h,threshold){
 const eligible=rows.filter(r=>r.actual[h]!==null),events=panel.cases.filter(e=>e.year>=1995&&eligible.some(r=>r.year<=e.year&&r.year+h/12-1>=e.year)).map(e=>{const eligibleRows=eligible.filter(r=>r.eventIds[h].includes(e.id)),alerts=eligibleRows.filter(r=>r.probabilities[h]>=threshold);return {...e,eligibleOrigins:eligibleRows.length,detected:Boolean(alerts.length),firstAlertYear:alerts.length?Math.min(...alerts.map(r=>r.year)):null,maxProbability:eligibleRows.length?Math.max(...eligibleRows.map(r=>r.probabilities[h])):null};}),covered=events.filter(e=>e.eligibleOrigins),falseRows=eligible.filter(r=>r.probabilities[h]>=threshold&&r.actual[h]===0).sort((a,b)=>a.code.localeCompare(b.code)||a.year-b.year),episodes=[];
 for(const r of falseRows){const prior=episodes.at(-1);if(prior&&prior.code===r.code&&prior.end+1===r.year){prior.end=r.year;prior.origins++;prior.maximum=Math.max(prior.maximum,r.probabilities[h]);}else episodes.push({code:r.code,start:r.year,end:r.year,origins:1,maximum:r.probabilities[h]});}
 return {threshold,caseCount:covered.length,detectedCases:covered.filter(e=>e.detected).length,missedCases:covered.filter(e=>!e.detected).length,onsetYears:[...new Set(covered.map(e=>e.year))].sort((a,b)=>a-b),events,falseAlertEpisodes:episodes,positiveOrigins:eligible.filter(r=>r.actual[h]===1).length};
}
export function runJstWarningPanel(panel,{asof,source}={}){
 const index=new Map(panel.origins.map(o=>[o.code+':'+o.year,o])),maturityEnd=Math.min(panel.lastLabel,panel.asofYear-3),variants=[];
 for(const fromYear of [1870,1950]){const fits=new Map(),all=[];const getFit=y=>{if(!fits.has(y))fits.set(y,fitJstWarning(panel,y,fromYear));return fits.get(y);};
  const countries=panel.countries.map(c=>{const curve=[];for(let year=1995;year<=panel.asofYear;year++){const o=index.get(c.code+':'+year),reasons=[],fit=o?getFit(year):null;if(!o)reasons.push('missing_exact_inputs');if(fit&&!fit.model)reasons.push(fit.reason);const base={code:c.code,year,period:String(year),inputYear:year-2,creditBaseYear:year-7,houseBaseYear:year-5,values:o?.values||null,probabilities:null,reasons};if(reasons.length){curve.push(base);continue;}
    const outcomes=Object.fromEntries(H.map(h=>[h,jstWarningOutcome(panel,c.code,year,h/12,maturityEnd)])),row={...base,fitYear:year,probabilities:jstWarningProbabilities(fit.model,o.values),control:jstWarningProbabilities(fit.controls.credit,o.values,'credit'),propertyControl:jstWarningProbabilities(fit.controls.property,o.values,'property'),timeControl:jstWarningProbabilities(fit.controls.time,o.values,'time'),baseline:jstWarningProbabilities(fit.controls.constant,o.values,'constant'),actual:Object.fromEntries(H.map(h=>[h,outcomes[h].value])),eventIds:Object.fromEntries(H.map(h=>[h,outcomes[h].eventIds])),unscoredReasons:Object.fromEntries(H.map(h=>[h,outcomes[h].reason])),trainLastOutcome:fit.trainLastOutcome,extrapolation:o.values.some((v,i)=>v<fit.inputRanges[i][0]||v>fit.inputRanges[i][1])};row.contributions=jstWarningContributions(fit.model,fit.model.means.slice(0,2),o.values);const prior=curve.at(-1);if(prior?.probabilities&&prior.year+1===year){const atNewFit=jstWarningProbabilities(fit.model,prior.values);row.change={previousYear:prior.year,inputContributions:jstWarningContributions(fit.model,prior.values,o.values),refit:Object.fromEntries(H.map(h=>[h,atNewFit[h]-prior.probabilities[h]])),total:Object.fromEntries(H.map(h=>[h,row.probabilities[h]-prior.probabilities[h]]))};}curve.push(row);all.push(row);
   }const last=curve.at(-1),currentReasons=[...(last?.reasons||[])];if(panel.lastLabel<panel.asofYear-1)currentReasons.push('labels_not_current');return {code:c.code,label:c.label,iso3:c.iso3,curve,current:{asof,probabilities:null,reasons:[...new Set([...currentReasons,'research_only'])],inputYear:panel.asofYear-2},cases:panel.cases.filter(e=>e.code===c.code),metrics:Object.fromEntries(H.map(h=>[h,metrics(curve.filter(r=>r.probabilities),h)]))};});
  const without=all.map(r=>({...r,actual:Object.fromEntries(H.map(h=>[h,r.year<=2008&&r.year+h/12-1>=2007?null:r.actual[h]]))})),evaluation={maturityEnd,lastLabel:panel.lastLabel,metrics:Object.fromEntries(H.map(h=>[h,metrics(all,h)])),without2007_08:Object.fromEntries(H.map(h=>[h,metrics(without,h)])),review:Object.fromEntries(H.map(h=>[h,review(all,panel,h,.1)])),sensitivity:Object.fromEntries([.05,.3].map(t=>[t,Object.fromEntries(H.map(h=>[h,review(all,panel,h,t)]))]))};
  variants.push({id:'from'+fromYear,fromYear,countries,models:[...fits.values()].sort((a,b)=>a.fitYear-b.fitYear),evaluation,firstQualifyingFit:[...fits.values()].find(f=>f.model)?.fitYear||null});
 }
 const report={spec:JST_WARNING_SPEC,codeHash:JST_WARNING_CODE_HASH,asof,sources:[source],protocolHash:hash(protocol),sourceMethod:JST_METHOD,inputCoverage:{countries:panel.countries.length,jointOrigins:panel.origins.length,firstInput:panel.origins[0]?.inputYear||null,lastInput:panel.origins.at(-1)?.inputYear||null,rejected:panel.rejected},evaluationMaturityEnd:maturityEnd,variants,countries:variants[0].countries.map(c=>({code:c.code,label:c.label,current:c.current})),current:{probabilities:null,reason:'research_only_and_current_source_stale'},release:{status:'research_only',formalProbabilityPublished:false,predictiveModelImplemented:true,reasons:['这份资料仅到2020年，不能产生当前输入或延伸后续负例。','仅为最新修订和事后标签的按时间研究，首次发布版本、全部口径断点与外部前瞻校准尚缺。','现代验证案例集中在1997、2007/08；多国共同冲击不能证明跨危机稳定性。']}};
 report.modelHash=hash(JSON.stringify({spec:report.spec,codeHash:report.codeHash,asof,sources:report.sources,protocolHash:report.protocolHash}));return report;
}
export function runJstWarning(store,{asof}={}){
 const s=bankDataRepository(store).latest('jst');if(!s)throw new Error('JST原始档案尚缺');return runJstWarningPanel(jstWarningPanel(s.data,{asof}),{asof,source:{id:'JST_R6',snapshotId:s.id,dataHash:s.data_hash,rawHash:s.raw_hash,fetchedAt:s.fetched_at,sourceUrl:s.source_url,downloadUrl:'/api/jst-raw?snapshot='+s.id}});
}
