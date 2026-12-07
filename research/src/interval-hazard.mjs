// Weighted discrete-time interval-censored likelihood. No latent date is an observed label.
const sigmoid=z=>z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z));
const softplus=z=>Math.max(z,0)+Math.log1p(Math.exp(-Math.abs(z)));
const dot=(x,b)=>x.reduce((n,v,i)=>n+v*b[i],0);
function solve(matrix,vector){const a=matrix.map((r,i)=>[...r,vector[i]]),n=vector.length;for(let j=0;j<n;j++){let p=j;for(let i=j+1;i<n;i++)if(Math.abs(a[i][j])>Math.abs(a[p][j]))p=i;[a[j],a[p]]=[a[p],a[j]];if(Math.abs(a[j][j])<1e-13)throw new Error('Interval likelihood matrix is singular');const d=a[j][j];for(let k=j;k<=n;k++)a[j][k]/=d;for(let i=0;i<n;i++)if(i!==j){const v=a[i][j];for(let k=j;k<=n;k++)a[i][k]-=v*a[j][k];}}return a.map(r=>r[n]);}
export function intervalLogProbability(hazards,{lower=null,upper=null,censor=hazards.length}={}){
 if(!hazards.length||hazards.some(p=>!Number.isFinite(p)||p<=0||p>=1))throw new Error('Interval hazards must be strictly between 0 and 1');
 if(lower===null){if(!Number.isInteger(censor)||censor<1||censor>hazards.length)throw new Error('Invalid right censor');return hazards.slice(0,censor).reduce((v,p)=>v+Math.log1p(-p),0);}
 if(!Number.isInteger(lower)||!Number.isInteger(upper)||lower<1||upper<lower||upper>hazards.length)throw new Error('Invalid event interval');
 const before=hazards.slice(0,lower-1).reduce((v,p)=>v+Math.log1p(-p),0),within=hazards.slice(lower-1,upper).reduce((v,p)=>v+Math.log1p(-p),0);return before+Math.log(-Math.expm1(within));
}
function prepare(observations,design){
 if(!observations.length)throw new Error('No interval observations');const dimension=design(observations[0].values,1).length,means=Array(dimension).fill(0),scales=Array(dimension).fill(0);let weight=0;
 for(const o of observations)if(o.lower!==null&&(!Number.isInteger(o.lower)||!Number.isInteger(o.upper)||o.lower<1||o.upper<o.lower))throw new Error('Invalid event interval');
 const rows=observations.map(o=>{const end=o.lower===null?o.censor:o.upper;if(!Number.isInteger(end)||end<1||!Number.isFinite(o.w)||o.w<=0)throw new Error('Invalid interval observation');const xs=Array.from({length:end},(_,i)=>design(o.values,i+1));if(xs.some(x=>x.length!==dimension||x.some(v=>!Number.isFinite(v))))throw new Error('Invalid interval features');for(const x of xs){weight+=o.w;x.forEach((v,j)=>means[j]+=v*o.w);}return {...o,xs};});
 means.forEach((v,j)=>means[j]=v/weight);for(const o of rows)for(const x of o.xs)x.forEach((v,j)=>scales[j]+=(v-means[j])**2*o.w/weight);scales.forEach((v,j)=>scales[j]=Math.sqrt(v)||1);
 return {rows:rows.map(o=>({...o,xs:o.xs.map(x=>[1,...x.map((v,j)=>(v-means[j])/scales[j])])})),means,scales};
}
function completeFit(expected,initial,ridge){
 let b=[...initial];const loss=bs=>expected.reduce((n,s)=>n+s.w*(softplus(dot(s.x,bs))-s.y*dot(s.x,bs)),0)+bs.slice(1).reduce((n,v)=>n+ridge*v*v/2,0);
 for(let it=0;it<60;it++){
  const g=Array(b.length).fill(0),h=Array.from({length:b.length},()=>Array(b.length).fill(0));
  for(const s of expected){const p=sigmoid(dot(s.x,b)),v=s.w*Math.max(p*(1-p),1e-12),r=s.w*(p-s.y);for(let i=0;i<b.length;i++){g[i]+=r*s.x[i];for(let j=0;j<b.length;j++)h[i][j]+=v*s.x[i]*s.x[j];}}
  for(let i=1;i<b.length;i++){g[i]+=ridge*b[i];h[i][i]+=ridge;}h[0][0]+=1e-10;const step=solve(h,g),before=loss(b);let rate=1,next;
  while(rate>=1/4096){next=b.map((v,i)=>v-rate*step[i]);if(loss(next)<=before+1e-10)break;rate/=2;}if(rate<1/4096)throw new Error('Interval M-step line search failed');b=next;
  if(Math.max(...step.map(v=>Math.abs(v*rate)))<1e-8)return b;
 }throw new Error('Interval M-step did not converge');
}
function logSurvival(z){return -softplus(z);}
function observedLoss(rows,b,ridge){return rows.reduce((n,o)=>{const zs=o.xs.map(x=>dot(x,b));let logp;if(o.lower===null)logp=zs.reduce((v,z)=>v+logSurvival(z),0);else{const before=zs.slice(0,o.lower-1).reduce((v,z)=>v+logSurvival(z),0),within=zs.slice(o.lower-1,o.upper).reduce((v,z)=>v+logSurvival(z),0);logp=before+Math.log(-Math.expm1(within));}return n-o.w*logp;},0)+b.slice(1).reduce((n,v)=>n+ridge*v*v/2,0);}
export function fitIntervalHazard(observations,design,{ridge=2,maxIterations=250,tolerance=1e-8}={}){
 if(!observations.some(o=>o.lower!==null)||!observations.some(o=>o.lower===null))throw new Error('Insufficient interval outcome variation');
 const {rows,means,scales}=prepare(observations,design),events=rows.filter(o=>o.lower!==null).reduce((n,o)=>n+o.w,0),exposure=rows.reduce((n,o)=>n+o.w*o.xs.length,0),p=Math.min(.5,Math.max(1e-6,events/exposure));let b=[Math.log(p/(1-p)),...means.map(()=>0)],previous=observedLoss(rows,b,ridge),losses=[previous];
 for(let iteration=0;iteration<maxIterations;iteration++){
  const expected=[];for(const o of rows){
   if(o.lower===null){for(const x of o.xs)expected.push({x,y:0,w:o.w});continue;}
   const logEvents=[];let logS=0;for(let k=0;k<o.upper;k++){const z=dot(o.xs[k],b);if(k>=o.lower-1)logEvents.push({k,logp:logS-softplus(-z)});logS+=logSurvival(z);}
   const max=Math.max(...logEvents.map(e=>e.logp)),weights=logEvents.map(e=>Math.exp(e.logp-max)),total=weights.reduce((n,v)=>n+v,0),posterior=weights.map(v=>v/total);let risk=1;
   for(let k=0;k<o.lower-1;k++)expected.push({x:o.xs[k],y:0,w:o.w});
   for(let j=0;j<posterior.length;j++){// Tail sum avoids catastrophic cancellation at the last possible quarter.
    risk=posterior.slice(j).reduce((n,v)=>n+v,0);if(risk>0)expected.push({x:o.xs[o.lower-1+j],y:posterior[j]/risk,w:o.w*risk});
   }
  }
  const next=completeFit(expected,b,ridge),loss=observedLoss(rows,next,ridge),delta=Math.max(...next.map((v,i)=>Math.abs(v-b[i])));if(!Number.isFinite(loss)||loss>previous+1e-7)throw new Error('Interval observed likelihood did not improve');losses.push(loss);b=next;
  if(delta<tolerance||Math.abs(previous-loss)<tolerance*Math.max(1,Math.abs(previous)))return {coefficients:b,means,scales,ridge,iterations:iteration+1,converged:true,observedLoss:loss,losses,observations:rows.length,eventIntervals:rows.filter(o=>o.lower!==null).length,uncertainEventIntervals:rows.filter(o=>o.lower!==null&&o.lower!==o.upper).length,standardization:'fixed observed-interval potential exposures; not re-estimated using EM posteriors'};
  previous=loss;
 }throw new Error('Interval EM did not converge');
}
