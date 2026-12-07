import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
import {fitLogit,cumulative,MODEL_CODE_HASH} from './model.mjs';
import {BANK_SAMPLE_SPEC,BANK_SAMPLE_CODE_HASH,bankQuarter,bankPeriod,bankOutcome,bankTraining,bankTrainingGate,bankSamplePanel} from './bank-sample.mjs';
import {bankCountries} from './bank-countries.mjs';
import {bankDataRepository} from './bank-data.mjs';
import {crisisDirectory} from './crises.mjs';
export const BANK_MODEL_SPEC={id:'bank-gap-hazard-research-1.0',region:'GLOBAL_COUNTRIES',event:'IMF定义下新的系统性银行危机首季',horizons:[6,12,24],horizonQuarters:{6:2,12:4,24:8},sourceIds:[],ridge:2,threshold:.1,sensitivityThresholds:[.05,.1,.3],sampleRules:BANK_SAMPLE_SPEC,identity:'最新修订信贷缺口与当前IMF目录的跨国条件历史模拟；不是实时预测',notes:['各国使用自己的信贷缺口；共享跨国系数，不产生全球或欧元区平均概率。','窗口是下个完整季度起2/4/8季度，不是从今天精确滚动6/12/24个月。','以起点未处于危机或恢复期为条件；阶段来自当前事后目录，存在前视与修订偏差。','未知月份、争议分类、截断结束及缺失输入不补正常或零。','固定10%研究提示线及5%/30%敏感性，未用测试集选阈值；不是行动建议。','可验证国家案例集中于2007/08，不证明跨危机或跨国家泛化。']};
export const BANK_MODEL_CODE_HASH=hash(readFileSync(new URL('./bank-model.mjs',import.meta.url),'utf8')+MODEL_CODE_HASH+BANK_SAMPLE_CODE_HASH);
export const bankLabelHashes=()=>Object.fromEntries(['crises','banking-months'].map(name=>[name,hash(readFileSync(new URL('../data/'+name+'.json',import.meta.url)))]));
export function bankGapInputKey(store){return (bankDataRepository(store).latest('gap')?.data_hash||'missing')+':'+hash(JSON.stringify(bankLabelHashes()));}
const horizons=BANK_MODEL_SPEC.horizons,time=k=>(k-4.5)/4,design=(gap,k)=>[gap,time(k),gap*time(k)];
const sigmoid=z=>z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z));
const predict=(model,x)=>sigmoid(model.coefficients[0]+x.reduce((a,v,i)=>a+(v-model.means[i])/model.scales[i]*model.coefficients[i+1],0));
const quarterDate=q=>new Date(Date.UTC(Math.floor(q/4),(q%4+1)*3,0)).toISOString().slice(0,10);
export function bankProbabilities(model,gap,{control=false}={}){return Object.fromEntries(cumulative(Array.from({length:8},(_,i)=>predict(model,control?[time(i+1)]:design(gap,i+1))),[2,4,8]).map(([q,p])=>[q*3,p]));}
export function bankHazardTraining(panel,fitQuarter){
 const origins=bankTraining(panel,fitQuarter),samples=[],controls=[];
 for(const o of origins)for(let k=1;k<=8;k++){
  const event=(panel.labels.get(o.code)||[]).some(c=>c.strict&&c.onset===o.q+k),base={y:Number(event),w:1/8,origin:o.q,code:o.code,outcomeQuarter:o.q+k};
  samples.push({...base,x:design(o.values[0],k)});controls.push({...base,x:[time(k)]});if(event)break;
 }
 return {origins,samples,controls};
}
export function fitBankGap(panel,fitQuarter){
 const gate=bankTrainingGate(panel,fitQuarter);if(!gate.passed)return {fitQuarter,gate,model:null,reason:'insufficient_training'};
 const t=bankHazardTraining(panel,fitQuarter);try{
  const model=fitLogit(t.samples,{ridge:2}),control=fitLogit(t.controls,{ridge:2}),weight=t.samples.reduce((n,s)=>n+s.w,0),baselineHazard=t.samples.reduce((n,s)=>n+s.w*s.y,0)/weight;
  const mean=model.means[0],reference=bankProbabilities(model,mean),higher=bankProbabilities(model,mean+model.scales[0]);
  return {fitQuarter,gate,model,control,baselineHazard,trainingOrigins:t.origins.length,exposures:t.samples.length,trainLastOrigin:Math.max(...t.origins.map(o=>o.q)),trainLastOutcome:Math.max(...t.samples.map(s=>s.outcomeQuarter)),gapRange:[Math.min(...t.origins.map(o=>o.values[0])),Math.max(...t.origins.map(o=>o.values[0]))],trainingFingerprint:hash(JSON.stringify(t.samples)),matchedExposureFingerprint:hash(JSON.stringify(t.samples.map(({x,...s})=>s))),controlExposureFingerprint:hash(JSON.stringify(t.controls.map(({x,...s})=>s))),directionByHorizon:Object.fromEntries(horizons.map(h=>[h,higher[h]>=reference[h]]))};
 }catch(error){return {fitQuarter,gate,model:null,reason:'fit_failed',error:error.message};}
}
export function bankProbabilityChange(model,before,after){
 const priorInputAtNewFit=bankProbabilities(model,before.gap);
 return {input:Object.fromEntries(horizons.map(h=>[h,after.probabilities[h]-priorInputAtNewFit[h]])),refit:Object.fromEntries(horizons.map(h=>[h,priorInputAtNewFit[h]-before.probabilities[h]])),total:Object.fromEntries(horizons.map(h=>[h,after.probabilities[h]-before.probabilities[h]]))};
}
function auc(rows,h){
 const sorted=[...rows].sort((a,b)=>a.probabilities[h]-b.probabilities[h]),positives=sorted.filter(r=>r.actual[h]===1).length,negatives=sorted.length-positives;if(!positives||!negatives)return null;
 let sum=0;for(let i=0;i<sorted.length;){let j=i+1;while(j<sorted.length&&sorted[j].probabilities[h]===sorted[i].probabilities[h])j++;sum+=sorted.slice(i,j).filter(r=>r.actual[h]===1).length*(i+1+j)/2;i=j;}return (sum-positives*(positives+1)/2)/(positives*negatives);
}
export function bankMetrics(forecasts,h,threshold=BANK_MODEL_SPEC.threshold){
 const rows=forecasts.filter(r=>r.probabilities&&r.actual[h]!==null&&r.actual[h]!==undefined),n=rows.length;if(!n)return {n:0,auc:null,threshold,positiveOrigins:0,negativeOrigins:0};
 const positives=rows.filter(r=>r.actual[h]===1),alerts=rows.filter(r=>r.probabilities[h]>=threshold),brierFor=key=>rows.reduce((s,r)=>s+(r[key][h]-r.actual[h])**2,0)/n;
 const bins=[0,.01,.025,.05,.1,.2,.4,1],calibration=bins.slice(0,-1).map((from,i)=>{const to=bins[i+1],group=rows.filter(r=>r.probabilities[h]>=from&&(r.probabilities[h]<to||to===1));return {from,to,n:group.length,meanProbability:group.length?group.reduce((s,r)=>s+r.probabilities[h],0)/group.length:null,observedRate:group.length?group.reduce((s,r)=>s+r.actual[h],0)/group.length:null};});
 return {n,positiveOrigins:positives.length,negativeOrigins:n-positives.length,brier:brierFor('probabilities'),controlBrier:brierFor('control'),baseBrier:brierFor('baseline'),auc:auc(rows,h),logLoss:rows.reduce((s,r)=>{const p=Math.max(1e-9,Math.min(1-1e-9,r.probabilities[h]));return s-r.actual[h]*Math.log(p)-(1-r.actual[h])*Math.log(1-p);},0)/n,threshold,alertOrigins:alerts.length,falseAlertOrigins:alerts.filter(r=>r.actual[h]===0).length,missedPositiveOrigins:positives.filter(r=>r.probabilities[h]<threshold).length,calibration};
}
export function bankFalseEpisodes(rows,h,threshold=BANK_MODEL_SPEC.threshold){
 const episodes=[];for(const r of rows.filter(r=>r.probabilities&&r.actual[h]===0&&r.probabilities[h]>=threshold).sort((a,b)=>a.code.localeCompare(b.code)||a.q-b.q)){
  const prev=episodes.at(-1);if(prev&&prev.code===r.code&&prev.endQuarter+1===r.q){prev.endQuarter=r.q;prev.end=bankPeriod(r.q);prev.origins++;prev.maxProbability=Math.max(prev.maxProbability,r.probabilities[h]);}else episodes.push({code:r.code,start:bankPeriod(r.q),end:bankPeriod(r.q),startQuarter:r.q,endQuarter:r.q,origins:1,maxProbability:r.probabilities[h]});
 }return episodes;
}
function eventReview(rows,panel,h){
 const events=[],threshold=BANK_MODEL_SPEC.threshold,k=h/3;
 for(const c of panel.caseIndex.values()){
  if(!c.strict||c.onset<1995*4)continue;const eligible=rows.filter(r=>r.code===c.code&&r.actual[h]===1&&r.eventIds[h].includes(c.id));if(!eligible.length)continue;
  const alerts=eligible.filter(r=>r.probabilities[h]>=threshold),first=alerts[0];events.push({id:c.id,code:c.code,label:c.label,onset:bankPeriod(c.onset),onsetQuarter:c.onset,availableOrigins:eligible.length,completeWindow:eligible.length===k,detected:alerts.length>0,firstAlert:first?bankPeriod(first.q):null,leadQuarters:first?c.onset-first.q:null,maxProbability:Math.max(...eligible.map(r=>r.probabilities[h]))});
 }
 return {threshold,events,detectedCases:events.filter(e=>e.detected).length,completeWindowCases:events.filter(e=>e.completeWindow).length,missedCompleteCases:events.filter(e=>e.completeWindow&&!e.detected).map(e=>e.id),falseEpisodes:bankFalseEpisodes(rows,h)};
}
export function runBankPanelResearch(panel,{asof,sources,labelHashes}={}){
 const asofQuarter=bankQuarter(asof),maturityEnd=Math.min(panel.lastLabel,asofQuarter-1-8),fits=new Map(),origins=new Map(panel.origins.map(r=>[r.code+':'+r.q,r])),countries=[],forecasts=[];
 const getFit=q=>{const fitQuarter=Math.floor(q/4)*4;if(!fits.has(fitQuarter))fits.set(fitQuarter,fitBankGap(panel,fitQuarter));return fits.get(fitQuarter);};
 for(const c of bankCountries){
  const curve=[];for(let q=1995*4;q<=asofQuarter;q++){
   const origin=origins.get(c.code+':'+q),labels=panel.labels.get(c.code)||[],phase=bankOutcome(labels,q,0,panel.lastLabel),reasons=[];
   if(q>panel.lastLabel)reasons.push('labels_not_current');else if(phase.value===null)reasons.push(phase.reason);
   if(!origin)reasons.push('missing_exact_input');
   const fit=reasons.length?null:getFit(q);if(fit&&!fit.model)reasons.push(fit.reason);
   const base={code:c.code,q,period:bankPeriod(q),date:q===asofQuarter?asof:quarterDate(q),inputQuarter:q-2,inputPeriod:bankPeriod(q-2),gap:origin?.values[0]??null};
   if(reasons.length){curve.push({...base,probabilities:null,status:'withheld',reasons});continue;}
   const probabilities=bankProbabilities(fit.model,origin.values[0]),control=bankProbabilities(fit.control,origin.values[0],{control:true}),baseline=Object.fromEntries(cumulative(Array(8).fill(fit.baselineHazard),[2,4,8]).map(([k,p])=>[k*3,p])),outcomes=Object.fromEntries(horizons.map(h=>[h,bankOutcome(labels,q,h/3,maturityEnd)]));
   const row={...base,status:'conditional_research',probabilities,control,baseline,referenceProbabilities:bankProbabilities(fit.model,fit.model.means[0]),actual:Object.fromEntries(horizons.map(h=>[h,outcomes[h].value])),eventIds:Object.fromEntries(horizons.map(h=>[h,outcomes[h].eventIds])),unscoredReasons:Object.fromEntries(horizons.map(h=>[h,outcomes[h].reason])),fitQuarter:fit.fitQuarter,trainLastOutcome:fit.trainLastOutcome,extrapolation:origin.values[0]<fit.gapRange[0]||origin.values[0]>fit.gapRange[1]};
   const previous=curve.at(-1);if(previous?.probabilities&&previous.q===q-1)row.change={previousPeriod:previous.period,...bankProbabilityChange(fit.model,previous,row)};
   curve.push(row);forecasts.push(row);
  }
  const latest=curve.at(-1),current={asof,probabilities:latest.probabilities,reasons:latest.reasons||[],inputPeriod:latest.inputPeriod,conditionalOnNormalOrigin:true};
  countries.push({code:c.code,label:c.label,country:c.country,current,curve,cases:[...panel.caseIndex.values()].filter(r=>r.code===c.code).map(r=>({id:r.id,strict:r.strict,onsetQuarter:r.onset,classification:r.classification,truncatedEnd:r.truncated})),metrics:Object.fromEntries(horizons.map(h=>[h,bankMetrics(curve,h)]))});
 }
 const metrics=Object.fromEntries(horizons.map(h=>[h,bankMetrics(forecasts,h)])),review=Object.fromEntries(horizons.map(h=>[h,eventReview(forecasts,panel,h)])),onsetYears=[...new Set(review[24].events.map(e=>Math.floor(e.onsetQuarter/4)))].sort();
 const evaluation={maturityEnd:bankPeriod(maturityEnd),metrics,eventReview:review,caseCount:review[24].events.length,onsetYears,independenceNote:'国家案例不是独立全球危机。起始年份相邻或相同的案例可能属于同一共同冲击，不能以国家季度数构造独立试验置信区间。',thresholdSensitivity:Object.fromEntries(BANK_MODEL_SPEC.sensitivityThresholds.map(t=>[String(t),Object.fromEntries(horizons.map(h=>[h,{...bankMetrics(forecasts,h,t),detectedCases:review[h].events.filter(e=>e.maxProbability>=t).length}]))])),withoutGFC:Object.fromEntries(horizons.map(h=>[h,bankMetrics(forecasts.filter(r=>!(r.q<2009*4&&r.q+h/3>=2007*4)),h)])),byCountry:countries.map(c=>({code:c.code,label:c.label,metrics:c.metrics})),directionChecks:[...fits.values()].filter(f=>f.model).map(f=>({fitQuarter:bankPeriod(f.fitQuarter),...f.directionByHorizon})),rejectedByReason:Object.fromEntries([...new Set(countries.flatMap(c=>c.curve.flatMap(r=>r.reasons||[])))].map(reason=>[reason,countries.reduce((n,c)=>n+c.curve.filter(r=>r.reasons?.includes(reason)).length,0)]))};
 const report={schemaVersion:1,spec:BANK_MODEL_SPEC,codeHash:BANK_MODEL_CODE_HASH,asof,sources,labelHashes,models:[...fits.values()],countries,evaluation,current:null,state:{lastLabelPeriod:bankPeriod(panel.lastLabel),withheldReason:'no_global_aggregate',note:'本报告按国家提供条件历史曲线，不生成全球平均概率；各国当前状态见countries。'},release:{status:'research_only',formalProbabilityPublished:false,automaticallyPromoted:false,reasons:['验证案例的起始年份为'+onsetYears.join('、')+'，共同冲击不足以证明跨危机稳定性。','当前标签/状态和精确滞后输入未齐备时按国家留空，不沿用旧值。','最新修订数据、事后条件和固定缓冲不构成真实实时回测。','门槛或运行测试通过不等于概率校准合格，未发布可信危机日期。']}};
 report.modelHash=hash(JSON.stringify({spec:report.spec,codeHash:report.codeHash,asof,sources,labelHashes,models:report.models}));return report;
}
export function runBankGapResearch(store,{asof}={}){
 const snapshot=bankDataRepository(store).latest('gap');if(!snapshot)throw new Error('银行信贷缺口原始档案尚未齐备');
 const directory=crisisDirectory({from:1970,type:'banking'}),labelHashes=bankLabelHashes(),panel=bankSamplePanel(snapshot.data.countries,{},directory.records,{asof,lastLabel:directory.manifest.coverage.imfEnd*4+3});
 return runBankPanelResearch(panel,{asof,labelHashes,sources:[{id:'BIS_GAP_PANEL',snapshotId:snapshot.id,dataHash:snapshot.data_hash,rawHash:snapshot.raw_hash,sourceUrl:snapshot.source_url,fetchedAt:snapshot.fetched_at},{id:'IMF_BANK_LABELS',snapshotId:null,dataHash:hash(JSON.stringify(labelHashes)),sourceUrl:directory.manifest.sources.imf_2026.url}]});
}
