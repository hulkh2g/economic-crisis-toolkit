const live=new URLSearchParams(location.search).get('view')==='live',base=window.SYSTEMIC_WARNING_REVIEW,head=document.querySelector('.review-head span'),toggle=document.getElementById('reviewViewSwitch');
toggle.textContent=live?'历史快照':'持续跟踪';toggle.href=live?'/files/systemic-warning-review.html':'/files/systemic-warning-review.html?view=live';
const pct=v=>(v*100).toFixed(1)+'%',time=s=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Singapore',dateStyle:'short',timeStyle:'short',hour12:false}).format(new Date(s));
let recordId=null,payload=null;
const request=async()=>{const r=await fetch('/api/systemic-warning');if(!r.ok)throw Error('研究记录读取失败');return r.json();};
function table(headers,rows){const t=document.createElement('table'),thead=t.createTHead(),tr=thead.insertRow();headers.forEach(h=>{const th=document.createElement('th');th.textContent=h;tr.append(th);});const body=t.createTBody();rows.forEach(values=>{const r=body.insertRow();values.forEach(v=>{const c=r.insertCell();if(v instanceof Node)c.append(v);else c.textContent=v??'—';});});return t;}
function sourceLink(source){const a=document.createElement(source.snapshotId||source.url?'a':'span');a.textContent=source.id;if(a.tagName==='A'){a.href=source.snapshotId?'/api/raw?snapshot='+source.snapshotId:source.url;a.target='_blank';a.rel='noopener';}return a;}
function detail(p){
 const area=document.getElementById('liveRecordDetails');area.hidden=false;const container=area.querySelector('.live-record-content');container.replaceChildren();
 const summary=document.createElement('p');summary.textContent='实际记录从 '+time(p.records[0].generatedAt)+' 开始。此前曲线为历史研究，新增记录之前的间隔月份为本次回算上下文；均未当作当时实际发布的预测。';container.append(summary);
 const wrap=document.createElement('div');wrap.className='live-table-wrap';wrap.append(table(['生成时间（新加坡）','信息月','6个月','12个月','24个月','记录'],p.records.slice(-30).reverse().map(r=>{const a=document.createElement('a');a.textContent='查看原记录';a.href='/api/systemic-warning-record?id='+encodeURIComponent(r.id);a.target='_blank';a.rel='noopener';return[time(r.generatedAt),r.informationMonth,...[6,12,24].map(h=>pct(r.probabilities[h])),a];})));container.append(wrap);
 const row=p.latest.row,names={term_spread:'国债期限利差',credit_spread:'Baa－Aaa信用利差',industrial_3m:'工业生产三月变化',payroll_3m:'非农就业三月变化',unemployment_3m:'失业率三月变化',ebp:'超额债券溢价',real_policy:'实际政策利率代理',mortgage_delinquency:'房贷拖欠率',equity_cape:'股票CAPE',equity_real_36m:'实际股价三年变化',credit_lag6:'六个月前的信用利差',payroll_lag6:'六个月前的就业三月增速',mortgage_lag12:'十二个月前的房贷拖欠率'};
 const caption=document.createElement('p');caption.textContent='本次读取的指标及比较输入；每年选中的模型使用其中一部分。季度数据可延续数月，信息月不等于原始观测期。';container.append(caption);
 const period=o=>o.end!==undefined&&o.end!==o.m?o.observationMonth.slice(0,4)+'Q'+(Math.floor(Number(o.observationMonth.slice(5))/3)+1):o.observationMonth;
 const currentMonth=Number(p.latest.informationMonth.slice(0,4))*12+Number(p.latest.informationMonth.slice(5,7))-1;
 const inputs=document.createElement('div');inputs.className='live-table-wrap';inputs.append(table(['输入','数值','来源期标签','按规则可用月','距本次信息月'],Object.entries(row.observations).map(([k,o])=>[names[k]||k,Number.isFinite(o.value)?o.value.toFixed(3):'缺失',period(o),o.availableMonth,o.end===undefined?'—':currentMonth-o.end+'个月'])));container.append(inputs);
 const quality=document.createElement('p');quality.textContent='股票原表最新到 '+p.latest.shillerQuality.lastWorkbookMonth+'；为避开估计及部分月数据，保守剔除最近两个月，实际使用到 '+p.latest.shillerQuality.lastAcceptedMonth+'。CAPE另按六个月滞后进入模型。';container.append(quality);
 const sources=document.createElement('div');sources.className='live-table-wrap';sources.append(table(['来源链接 / 已有指标原件','来源最新期标签','记录采用的来源检查时间','纳入输入资料'],p.latest.sources.map(s=>[sourceLink(s),s.lastObservation||p.latest.shillerQuality.lastAcceptedMonth,time(s.checkedAt),s.included?'是':'本次未使用'])));container.append(sources);
 const a=document.createElement('a');a.href='/api/systemic-warning?download=1';a.textContent='下载全部实际预测记录与当前输入信息';container.append(a);
}
function status(p){
 const label=p.latest?'记录生成 '+time(p.latest.generatedAt)+' · 条件研究值，未校准':'尚无实际记录';
 head.textContent=p.status.phase==='error'?'更新未完成 · '+label:label;
 head.title='最新检查：'+(p.status.lastAttemptAt?time(p.status.lastAttemptAt):'未运行')+'。'+(p.status.error||'服务器运行时每六小时检查。')+' 以当前仍处于扩张为条件，实时状态识别尚未验证；不表示当前经济安全。';
}
if(live){
 try{
  payload=await request();status(payload);
  if(payload.available){
   recordId=payload.latest.id;const extra=[...payload.latest.contextRows,payload.latest.row],by=new Map(base.metricRows.map(r=>[r.month,r]));extra.forEach(r=>by.set(r.month,{month:r.month,metrics:r.metrics}));
   let remembered=null;try{remembered=JSON.parse(sessionStorage.getItem('systemic-live-view')||'null');}catch{}
   window.SYSTEMIC_WARNING_REVIEW={...base,...payload.dataset,metricRows:[...by.values()].sort((a,b)=>a.month.localeCompare(b.month)),initialSelected:'recent',initialRange:remembered?.range};
   if(remembered?.finance)document.getElementById('financeMetric').value=remembered.finance;if(remembered?.labour)document.getElementById('labourMetric').value=remembered.labour;
   detail(payload);
   document.querySelector('[data-snapshot-note]').textContent='持续跟踪版：服务器运行时每六小时读取公开数据，检查并计算新记录；相同输入不重复生成预测。新结果以当前仍处扩张为条件，实时状态识别尚未验证，百分比未校准。下载失败或资料过期时保留旧记录并显示原因。';
  }else{head.textContent='尚无实际预测 · 下方显示2026-10历史快照';}
 }catch(e){head.textContent='实际记录读取失败 · 下方显示2026-10历史快照';head.title=e.message;}
}
await import('/files/systemic-warning-review.js');
if(live)setInterval(async()=>{try{const next=await request();status(next);if(next.latest?.id&&next.latest.id!==recordId){sessionStorage.setItem('systemic-live-view',JSON.stringify({range:window.SYSTEMIC_WARNING_REVIEW_API.range(),finance:document.getElementById('financeMetric').value,labour:document.getElementById('labourMetric').value}));location.reload();}}catch(e){head.textContent='记录检查暂不可用 · 已保留当前图表';head.title=e.message;}},60000);
