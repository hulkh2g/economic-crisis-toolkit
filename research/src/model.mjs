import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
export const MODEL_CODE_HASH=createHash('sha256').update(readFileSync(new URL('./model.mjs',import.meta.url))).digest('hex');
const sigmoid=x=>x>=0?1/(1+Math.exp(-x)):Math.exp(x)/(1+Math.exp(x));
export const MODEL_SPEC={id:'us-onset-hazard-research-1.1',region:'US',event:'NBER新一轮衰退起始月',horizons:[6,12,24],maxHorizon:24,inputLagMonths:1,labelDelayMonths:24,refit:'每年1月；当前月另行估计',ridge:2,featureIds:['US_TERM_SPREAD'],identity:'最新修订数据加固定滞后的历史研究模拟',notes:['不是历史真实预测，也不是全球系统性金融危机概率。','第一版仅使用月均国债利差，其他已接入指标目前用于复盘，不等于已经纳入概率模型。','每个起点预测未来24个月首次出现新衰退起始月；正在进行的衰退不重复算成新起始。','月均利差滞后1个月，训练标签额外延后24个月；这只是信息滞后假设，未消除历史数据修订影响。','各月条件危险率相乘生成累计概率，6/12/24个月自然保持递增。','按年份扩展训练、仅用过去样本估计均值与标准差；每个训练起点的全部24个月结果必须已成熟。','检验各窗口分别保留已成熟的完整结果，不因24个月窗口尚未成熟就丢掉可检验的6或12个月结果。','样本包含的独立衰退次数少，疫情等外生冲击可能漏报，尚未达到正式风险概率的发布条件。']};
const monthIndex=date=>Number(date.slice(0,4))*12+Number(date.slice(5,7))-1;
const period=index=>Math.floor(index/12)+'-'+String(index%12+1).padStart(2,'0')+'-01';
function solve(matrix,vector){const n=vector.length,a=matrix.map((r,i)=>[...r,vector[i]]);for(let j=0;j<n;j++){let p=j;for(let i=j+1;i<n;i++)if(Math.abs(a[i][j])>Math.abs(a[p][j]))p=i;[a[p],a[j]]=[a[j],a[p]];if(Math.abs(a[j][j])<1e-12)throw new Error('Model matrix is singular');const d=a[j][j];for(let k=j;k<=n;k++)a[j][k]/=d;for(let i=0;i<n;i++)if(i!==j){const f=a[i][j];for(let k=j;k<=n;k++)a[i][k]-=f*a[j][k];}}return a.map(r=>r[n]);}
export function fitLogit(samples,{ridge=2}={}){
 if(!samples.length||!samples.some(s=>s.y===1)||!samples.some(s=>s.y===0))throw new Error('Insufficient outcome variation');
 const dimension=samples[0].x.length,weight=samples.reduce((a,s)=>a+s.w,0),means=Array(dimension).fill(0),scales=Array(dimension).fill(0);
 samples.forEach(s=>s.x.forEach((v,i)=>means[i]+=v*s.w/weight));samples.forEach(s=>s.x.forEach((v,i)=>scales[i]+=(v-means[i])**2*s.w/weight));scales.forEach((v,i)=>scales[i]=Math.sqrt(v)||1);
 const data=samples.map(s=>({...s,x:[1,...s.x.map((v,i)=>(v-means[i])/scales[i])]}));
 const base=data.reduce((a,s)=>a+s.y*s.w,0)/weight;let coefficients=[Math.log(base/(1-base)),...Array(dimension).fill(0)],converged=false,iteration=0;
 const loss=b=>data.reduce((a,s)=>{const z=s.x.reduce((v,x,i)=>v+x*b[i],0);return a+s.w*(Math.max(z,0)-s.y*z+Math.log1p(Math.exp(-Math.abs(z))));},0)+b.slice(1).reduce((a,v)=>a+ridge*v*v/2,0);
 for(;iteration<60;iteration++){
  const g=Array(dimension+1).fill(0),h=Array.from({length:dimension+1},()=>Array(dimension+1).fill(0));
  for(const s of data){const p=sigmoid(s.x.reduce((v,x,i)=>v+x*coefficients[i],0)),curvature=Math.max(p*(1-p),1e-10);for(let i=0;i<g.length;i++){g[i]+=s.w*(p-s.y)*s.x[i];for(let j=0;j<g.length;j++)h[i][j]+=s.w*curvature*s.x[i]*s.x[j];}}
  for(let i=1;i<g.length;i++){g[i]+=ridge*coefficients[i];h[i][i]+=ridge;}
  h[0][0]+=1e-9;const delta=solve(h,g),before=loss(coefficients);let rate=1,next;
  do{next=coefficients.map((v,i)=>v-rate*delta[i]);if(loss(next)<=before+1e-9)break;rate/=2;}while(rate>1/1024);
  coefficients=next;if(Math.max(...delta.map(v=>Math.abs(v*rate)))<1e-7){converged=true;break;}
 }
 if(!converged)throw new Error('Logistic fit did not converge');return {coefficients,means,scales,iterations:iteration+1,sampleWeight:weight,ridge};
}
const features=(spread,k)=>[spread,(k-12.5)/12,spread*(k-12.5)/12];
export function predictHazards(model,spread){return Array.from({length:24},(_,i)=>{const x=features(spread,i+1);return sigmoid(model.coefficients[0]+x.reduce((a,v,j)=>a+(v-model.means[j])/model.scales[j]*model.coefficients[j+1],0));});}
export function cumulative(hazards,horizons=[6,12,24]){let survival=1;return hazards.flatMap((p,i)=>{if(!Number.isFinite(p)||p<0||p>1)throw new Error('Invalid hazard');survival*=1-p;return horizons.includes(i+1)?[[i+1,1-survival]]:[];});}
export function makePanel(spreadRecords,recessionRecords){
 const spreads=new Map(spreadRecords.map(([d,v])=>[monthIndex(d),v])),labels=new Map(recessionRecords.map(([d,v])=>[monthIndex(d),v]));
 const onsets=new Set([...labels].filter(([m,v])=>v===1&&labels.get(m-1)===0).map(([m])=>m));
 const lastLabel=Math.max(...[...labels].filter(([m,v])=>v===0||v===1).map(([m])=>m));
 const origins=[...spreads.keys()].sort((a,b)=>a-b).map(m=>({m,spread:spreads.get(m-1),date:period(m)})).filter(o=>Number.isFinite(o.spread));return {origins,labels,onsets,lastLabel};
}
export function trainingSamples(panel,fitMonth,spec=MODEL_SPEC){
 const origins=panel.origins.filter(o=>o.m+spec.maxHorizon<=Math.min(fitMonth-spec.labelDelayMonths,panel.lastLabel)&&Array.from({length:spec.maxHorizon+1},(_,k)=>panel.labels.get(o.m+k)).every(v=>v===0||v===1));
 const samples=[];for(const o of origins){for(let k=1;k<=spec.maxHorizon;k++){if(!panel.labels.has(o.m+k))break;const y=panel.onsets.has(o.m+k)?1:0;samples.push({x:features(o.spread,k),y,w:1/spec.maxHorizon,origin:o.m,outcomeMonth:o.m+k});if(y)break;}}
 return {origins,samples};
}
export function scoreForecasts(forecasts,horizon){
 const scored=forecasts.filter(f=>f.actual[horizon]!==null),n=scored.length;if(!n)return {n:0};
 const brier=scored.reduce((a,f)=>a+(f.probabilities[horizon]-f.actual[horizon])**2,0)/n;
 const baseBrier=scored.reduce((a,f)=>a+(f.baseline[horizon]-f.actual[horizon])**2,0)/n;
 const logLoss=scored.reduce((a,f)=>{const p=Math.max(1e-9,Math.min(1-1e-9,f.probabilities[horizon]));return a-f.actual[horizon]*Math.log(p)-(1-f.actual[horizon])*Math.log(1-p);},0)/n;
 const calibration=Array.from({length:5},(_,i)=>{const rows=scored.filter(f=>Math.min(4,Math.floor(f.probabilities[horizon]*5))===i);return {from:i/5,to:(i+1)/5,n:rows.length,meanProbability:rows.length?rows.reduce((a,f)=>a+f.probabilities[horizon],0)/rows.length:null,observedRate:rows.length?rows.reduce((a,f)=>a+f.actual[horizon],0)/rows.length:null};});
 const threshold=.3,alerts=scored.filter(f=>f.probabilities[horizon]>=threshold);return {n,brier,baseBrier,brierSkill:1-brier/baseBrier,logLoss,positiveOrigins:scored.filter(f=>f.actual[horizon]===1).length,threshold,alertOrigins:alerts.length,falseAlertOrigins:alerts.filter(f=>f.actual[horizon]===0).length,missedPositiveOrigins:scored.filter(f=>f.actual[horizon]===1&&f.probabilities[horizon]<threshold).length,calibration};
}
export function runResearchModel(store,{asof}={}){
 const ids=['US_TERM_SPREAD','USREC'],snapshots=ids.map(id=>store.latest(id));if(snapshots.some(s=>!s))throw new Error('Model source snapshots unavailable');
 const panel=makePanel(snapshots[0].records,snapshots[1].records),asofMonth=monthIndex(asof),models=new Map(),forecasts=[];let current=null;
 const fit=fitMonth=>{const training=trainingSamples(panel,fitMonth);if(training.origins.length<180)return null;const model=fitLogit(training.samples,{ridge:MODEL_SPEC.ridge});const positive=training.samples.reduce((a,s)=>a+s.y*s.w,0),weight=training.samples.reduce((a,s)=>a+s.w,0);return {...model,fitMonth,trainLastOrigin:training.origins.at(-1)?.m,trainLastOutcome:Math.max(...training.samples.map(s=>s.outcomeMonth)),baselineHazard:positive/weight,trainingOrigins:training.origins.length};};
 for(const o of panel.origins.filter(o=>o.m>=1985*12&&o.m<=asofMonth)){
  const fitMonth=Math.floor(o.m/12)*12;if(!models.has(fitMonth))models.set(fitMonth,fit(fitMonth));const model=models.get(fitMonth);if(!model)continue;
  const probabilities=Object.fromEntries(cumulative(predictHazards(model,o.spread))),baseline=Object.fromEntries(cumulative(Array(24).fill(model.baselineHazard))),actual={};
  for(const h of MODEL_SPEC.horizons)actual[h]=o.m+h<=panel.lastLabel?Number([...panel.onsets].some(m=>m>o.m&&m<=o.m+h)):null;
  forecasts.push({date:o.date,originMonth:o.m,spread:o.spread,probabilities,baseline,actual,fitMonth:model.fitMonth,trainLastOrigin:model.trainLastOrigin,trainLastOutcome:model.trainLastOutcome});
 }
 // Actual information date is separate from the monthly historical-simulation grid.
 const spread=new Map(snapshots[0].records.map(([d,v])=>[monthIndex(d),v])).get(asofMonth-1);if(Number.isFinite(spread)){const model=fit(asofMonth);if(model)current={asof,spread,featurePeriod:period(asofMonth-1),probabilities:Object.fromEntries(cumulative(predictHazards(model,spread))),model};}
 if(current){
  const reference=current.model.means[0],referenceProbabilities=Object.fromEntries(cumulative(predictHazards(current.model,reference)));
  current.windowStart=period(asofMonth+1);current.referenceProbabilities=referenceProbabilities;
  current.features=[{id:'US_TERM_SPREAD',label:'月均国债利差',unit:'百分点',sourceId:'US_TERM_SPREAD',value:current.spread,period:current.featurePeriod,reference,contribution:Object.fromEntries(MODEL_SPEC.horizons.map(h=>[h,current.probabilities[h]-referenceProbabilities[h]]))}];
  const previous=forecasts.find(f=>f.originMonth===asofMonth-1);
  if(previous){const reestimated=Object.fromEntries(cumulative(predictHazards(current.model,previous.spread)));current.change={previousOrigin:previous.date,previousProbabilities:previous.probabilities,inputContributions:[Object.fromEntries(MODEL_SPEC.horizons.map(h=>[h,current.probabilities[h]-reestimated[h]]))],modelRefit:Object.fromEntries(MODEL_SPEC.horizons.map(h=>[h,reestimated[h]-previous.probabilities[h]])),total:Object.fromEntries(MODEL_SPEC.horizons.map(h=>[h,current.probabilities[h]-previous.probabilities[h]])),identity:'同一最新修订版本内的相邻信息月份比较；当前月另行拟合，模型重估单列；不是上月实际发布记录'};}
 }
 const evaluationEnd=panel.lastLabel-MODEL_SPEC.labelDelayMonths,eligibleFor=h=>forecasts.filter(f=>f.originMonth+h<=evaluationEnd),metrics=Object.fromEntries(MODEL_SPEC.horizons.map(h=>[h,scoreForecasts(eligibleFor(h),h)]));
 const eligible=eligibleFor(6),distinctOnsets=[...panel.onsets].filter(m=>eligibleFor(24).some(f=>m>f.originMonth&&m<=f.originMonth+24));
 const nonPandemicMetrics=Object.fromEntries(MODEL_SPEC.horizons.map(h=>[h,scoreForecasts(eligibleFor(h).filter(f=>!((f.originMonth<2020*12+2)&&(f.originMonth+h>=2020*12+2))),h)]));
 const sources=snapshots.map((s,i)=>({id:ids[i],snapshotId:s.id,dataHash:s.data_hash,fetchedAt:s.fetched_at,sourceUrl:s.source_url}));
 const report={spec:MODEL_SPEC,codeHash:MODEL_CODE_HASH,asof,sources,models:[...models.values()].filter(Boolean),forecasts,current,evaluation:{firstOrigin:eligible[0]?.date,lastOrigin:eligible.at(-1)?.date,lastOriginByHorizon:Object.fromEntries(MODEL_SPEC.horizons.map(h=>[h,eligibleFor(h).at(-1)?.date])),independentOnsets:distinctOnsets.map(period),metrics,nonPandemicMetrics},release:{status:'research_only',formalProbabilityPublished:false,reasons:['验证期独立衰退起始事件只有'+distinctOnsets.length+'次，样本不足以证明跨危机稳定性。','输入使用最新修订值与固定发布滞后，尚非逐月历史版本检验。','目前只覆盖美国衰退，其他地区与银行/货币/主权危机概率尚未完成。']}};
 report.modelHash=createHash('sha256').update(JSON.stringify({spec:report.spec,codeHash:MODEL_CODE_HASH,asof,sources,models:report.models,current:report.current})).digest('hex');return report;
}
