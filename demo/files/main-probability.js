(function(){
  'use strict';
  const R=window.RiskCurves,day=86400000,horizons=[6,12,24],colors=['#4da3ff','#ffe04a','#f263d8'];
  const stamp=date=>Date.parse(date+'T00:00:00Z'),monthIndex=R.monthIndex;
  const percent=value=>Number.isFinite(value)?(value*100).toFixed(1)+'%':'—';
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function periodEnd(period,asof){
    const match=/^(\d{4})-Q([1-4])$/.exec(period||'');
    if(!match)return null;
    const date=new Date(Date.UTC(+match[1],+match[2]*3,0)).toISOString().slice(0,10);
    return date>asof?asof:date;
  }
  function pointsFrom(report,quarterly){
    const byDate=new Map();
    for(const row of report.curve||report.forecasts||[])if(row.date&&row.date<=report.asof)byDate.set(row.date,{...row,time:stamp(row.date)});
    for(const row of report.evaluation?.skippedOrigins||[]){
      const date=row.date||periodEnd(row.period,report.asof);
      if(date&&!byDate.has(date))byDate.set(date,{...row,date,time:stamp(date),probabilities:null,explanation:row.explanation||row.reason||'此信息期暂停估计'});
    }
    const rows=[...byDate.values()].filter(row=>Number.isFinite(row.time)).sort((a,b)=>a.time-b.time),result=[];
    for(const row of rows){
      const previous=result.at(-1);
      if(previous&&monthIndex(row.date)-monthIndex(previous.date)>(quarterly?3:1))result.push({date:new Date(previous.time+day).toISOString().slice(0,10),time:previous.time+day,probabilities:null,explanation:'研究记录缺档，未补值',gap:true});
      result.push(row);
    }
    return result;
  }
  window.createMainProbability=function({host,api,region,onLoad}){
    const quarterly=region==='EA',china=region==='CN',kind=china?'chinagrowth':quarterly?'euroquarterly':'baseline';
    const names=horizons.map(h=>quarterly?h/3+'季度':h+'个月');
    const header=document.createElement('div');header.className='main-probability-head';header.setAttribute('role','group');header.setAttribute('aria-label','概率研究图例');
    const heading=document.createElement('div');heading.className='main-probability-heading';
    const title=document.createElement('strong'),status=document.createElement('small');status.textContent='研究版 · 读取记录…';heading.append(title,status);
    const key=document.createElement('div');key.className='main-probability-key';header.append(heading,key);host.append(header);
    const toolbar=document.createElement('div');toolbar.className='risk-curve-controls';toolbar.setAttribute('aria-label','风险曲线跟踪方式');
    toolbar.innerHTML='<div class="risk-mode-buttons" role="group" aria-label="选择风险时间口径"><button type="button" data-risk-mode="rolling" aria-pressed="true" class="selected">滚动窗口</button><button type="button" data-risk-mode="fixed" aria-pressed="false" disabled>固定截止日</button></div><label class="risk-window-label">窗口<select id="riskWindow" aria-label="预警过程的观察窗口" disabled><option value="6">未来6个月</option><option value="12">未来12个月</option><option value="24">未来24个月</option></select></label><label class="risk-target-label" hidden>截止月<input id="riskTargetMonth" type="month" aria-label="固定截止月份"></label><button type="button" id="riskEpisodes" class="subtle" disabled>预警过程</button><span class="risk-curve-note" role="status" hidden></span>';
    const controls=host.closest('.workspace').querySelector('.controls');controls.insertBefore(toolbar,controls.firstChild);
    const rollingButton=toolbar.querySelector('[data-risk-mode="rolling"]'),fixedButton=toolbar.querySelector('[data-risk-mode="fixed"]'),windowSelect=toolbar.querySelector('#riskWindow'),targetInput=toolbar.querySelector('#riskTargetMonth'),targetLabel=toolbar.querySelector('.risk-target-label'),windowLabel=toolbar.querySelector('.risk-window-label'),episodeButton=toolbar.querySelector('#riskEpisodes'),note=toolbar.querySelector('.risk-curve-note');
    const preferenceKey='risk-curve:v1:'+region+':'+(new URLSearchParams(location.search).get('asof')||'current');
    let preference={};try{preference=JSON.parse(localStorage.getItem(preferenceKey)||'{}')||{};}catch{}
    const rememberedTarget=/^\d{4}-(0[1-9]|1[0-2])$/.test(preference.targetMonth||'')?preference.targetMonth:'';
    let report=null,points=[],phase='loading',error='',pane=null,mode=preference.mode==='fixed'&&rememberedTarget?'fixed':'rolling',horizon=[6,12,24].includes(preference.horizon)?preference.horizon:6,targetMonth=rememberedTarget,lastCursorRow=null,contextRow=null,contextRange=null,legend=[];
    targetInput.value=targetMonth;windowSelect.value=String(horizon);
    function remember(){try{localStorage.setItem(preferenceKey,JSON.stringify({mode,horizon,targetMonth,range:contextRange||preference.range}));}catch{}}
    const options=()=>({mode,horizon,targetMonth});
    function updateLegend(){
      title.textContent=mode==='fixed'?'截至 '+targetMonth.replace('-','.')+' 月底 · '+(china?'增长下行风险':'新衰退风险'):(china?'增长下行概率':'衰退概率')+' · 历史模拟';
      key.replaceChildren();
      legend=(mode==='fixed'?[{id:'main-risk-target',label:'固定截止日',color:colors[0]}]:horizons.map((h,i)=>({id:'main-risk'+h,label:names[i],color:colors[i]}))).map(item=>{
        const element=document.createElement('span'),swatch=document.createElement('i'),name=document.createElement('span'),value=document.createElement('b');swatch.style.background=item.color;name.textContent=item.label;value.textContent='—';element.append(swatch,name,value);key.append(element);return {...item,value};
      });
      rollingButton.classList.toggle('selected',mode==='rolling');fixedButton.classList.toggle('selected',mode==='fixed');rollingButton.setAttribute('aria-pressed',String(mode==='rolling'));fixedButton.setAttribute('aria-pressed',String(mode==='fixed'));targetLabel.hidden=mode!=='fixed';windowLabel.hidden=mode==='fixed';
    }
    function targetError(){return quarterly&&targetMonth&&(monthIndex(targetMonth)+1)%3?'欧元区请选择3、6、9或12月底':'';}
    function setMode(next){
      if(next==='fixed'&&!R.supportsFixed(report))return;
      if(next==='fixed'&&!targetMonth){const anchor=lastCursorRow||contextRow||points.filter(r=>r.probabilities).at(-1);if(!anchor)return;targetMonth=R.monthString(R.originMonth(report,anchor)+horizon);targetInput.value=targetMonth;}
      mode=next;remember();note.textContent=targetError();note.hidden=!note.textContent;updateLegend();onLoad();
    }
    rollingButton.onclick=()=>setMode('rolling');fixedButton.onclick=()=>setMode('fixed');
    windowSelect.onchange=()=>{horizon=Number(windowSelect.value);remember();onLoad();};
    targetInput.onchange=()=>{targetMonth=targetInput.value;remember();note.textContent=targetError()||(!targetMonth?'请选择截止月份':'');note.hidden=!note.textContent;updateLegend();onLoad();};
    function sample(time){
      if(!report||time>stamp(report.asof))return null;
      let lo=0,hi=points.length;while(lo<hi){const mid=(lo+hi)>>1;if(points[mid].time<=time)lo=mid+1;else hi=mid;}
      const row=points[lo-1];
      if(!row||monthIndex(new Date(time).toISOString().slice(0,10))-monthIndex(row.date)>(quarterly?3:1))return null;
      return row;
    }
    function clear(){legend.forEach(item=>item.value.textContent='—');}
    function episodeDialog(){
      const episodes=R.episodes(report,points,options()),label=mode==='fixed'?'截至 '+targetMonth+' 月底':quarterly?'未来 '+horizon/3+' 个完整季度':'未来 '+horizon+' 个月';
      const summary='<p>'+esc(label)+'。沿用原研究的30%分组线，同一段连续高于该线的记录合并为一轮；资料中断另行标记，当前结果仍为研究模拟。</p><p>“升级”和“缓解”表示这一轮内部曲线的方向；回落不代表风险已消失。分组次数不等于独立危机次数，高风险持续时间也保留。</p>';
      const rows=episodes.map(e=>'<tr><td><time>'+esc(e.start)+'</time><br>— '+esc(e.last)+'</td><td>'+e.highMonths+'个月'+(quarterly?'（'+e.highPeriods+'季）':'')+'</td><td>'+percent(e.peakProbability)+'<br>'+esc(e.peakDate)+'</td><td>'+esc(e.status)+(e.endedAt?'<br>'+esc(e.endedAt):'')+'</td><td>'+esc(e.outcome)+'</td></tr>');
      const history=episodes.map(e=>'<details class="risk-episode"><summary>'+esc(e.start)+' 开始 · '+esc(e.status)+'</summary><ol>'+e.stages.map(s=>'<li><time>'+esc(s.date)+'</time> · '+esc(s.type)+' · '+percent(s.probability)+'</li>').join('')+'</ol></details>').join('');
      const html=summary+(rows.length?'<div class="data-table-wrap"><table><thead><tr><th>同一轮预警</th><th>高风险持续</th><th>最高研究概率</th><th>跟踪状态</th><th>结果记录</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>'+history:'<p>当前口径没有跨越分组线的可用记录。</p>');
      window.TIMELINE_PREVIEW.openDialog('预警过程',html);
    }
    episodeButton.onclick=episodeDialog;
    updateLegend();
    async function load(){
      try{
        const asof=new URLSearchParams(location.search).get('asof')||'',query=new URLSearchParams({region,model:kind,...(asof?{asof}:{})});
        const result=await api('/api/model?'+query);
        if(!result.available)throw new Error((result.reasons||['模型所需数据不完整']).join('；'));
        report=result;points=pointsFrom(report,quarterly);phase='ready';
        status.textContent=china&&report.state?.labelStatus==='discontinued'?'研究版 · '+report.state.lastLabelPeriod+' 后暂停':'研究版 · 未通过可靠性验证';
        header.title='模型：'+report.spec.id+'；信息截止 '+report.asof+'。最新修订输入的历史模拟，不是当年实际发布的预测。'+(quarterly?'窗口从下一完整季度起算。':china?'这是增长下行研究，不是金融危机概率。':'以信息月份处于扩张为条件。');
        fixedButton.disabled=!R.supportsFixed(report);windowSelect.disabled=false;episodeButton.disabled=false;
        if(fixedButton.disabled&&mode==='fixed'){mode='rolling';updateLegend();}
        targetInput.min=points.find(r=>r.probabilities)?.date.slice(0,7)||'1900-01';targetInput.max=R.monthString(monthIndex(report.asof)+24);
      }catch(cause){phase='error';error=cause.message;status.textContent='研究版 · 概率记录未载入';header.title=error;}
      onLoad();
    }
    return {
      get report(){return report;},get points(){return points;},get phase(){return phase;},get pane(){return pane;},get mode(){return mode;},get targetMonth(){return targetMonth;},get horizon(){return horizon;},get preferredRange(){return mode==='fixed'&&Array.isArray(preference.range)&&preference.range.length===2&&preference.range.every(s=>/^\d{4}-\d{2}-\d{2}$/.test(s))?preference.range:null;},get activeId(){return mode==='fixed'?'main-risk-target':'main-risk'+horizon;},kind,names,colors,load,sample,clear,
      setContext(from,to){contextRow=points.filter(r=>r.time>=from&&r.time<=to&&r.probabilities).at(-1)||null;contextRange=[new Date(from).toISOString().slice(0,10),new Date(to).toISOString().slice(0,10)];if(phase==='ready'&&mode==='fixed')remember();},
      layout({left,right,top,height,width,axisIndex,row}){pane={left,right,top,height,width,axisIndex,row};header.style.left=left+'px';header.style.width=width-left-right+'px';header.style.top=top-(innerWidth<560?52:40)+'px';},
      series(axisIndex,markArea){
        const definitions=mode==='fixed'?[{id:'main-risk-target',label:'截至 '+targetMonth+' 月底',color:colors[0],h:horizon}]:horizons.map((h,i)=>({id:'main-risk'+h,label:names[i]+'研究估计',color:colors[i],h}));
        return definitions.map((item,i)=>({id:item.id,name:item.label,type:'line',xAxisIndex:axisIndex,yAxisIndex:axisIndex,smooth:false,connectNulls:false,showSymbol:false,tooltip:{show:false},lineStyle:{color:item.color,width:mode==='fixed'||item.h===horizon?2.1:1.5},itemStyle:{color:item.color},emphasis:{disabled:true},markArea:i===0?markArea:undefined,data:points.map(row=>{const r=mode==='fixed'?R.fixed(report,row,targetMonth):{available:Number.isFinite(row.probabilities?.[item.h]),probability:row.probabilities?.[item.h]};return [row.time,r.available?r.probability*100:null];})}));
      },
      emptyMessage(from,to){
        if(phase==='loading')return '读取概率记录…';
        if(phase==='error')return '概率暂不可用，详见下方“概率”';
        if(mode==='fixed'){
          if(targetError())return targetError();
          const visible=points.filter(r=>r.time>=from&&r.time<=to),risks=visible.map(r=>R.fixed(report,r,targetMonth));
          if(risks.some(r=>r.available))return '';
          if(risks.some(r=>r.reason==='已到截止月，结束本次跟踪'))return '已到截止月，结束本次跟踪';
          return risks.find(r=>r.reason)?.reason||'此区间无可用研究估计';
        }
        if(points.some(row=>row.time>=from&&row.time<=to&&horizons.some(h=>Number.isFinite(row.probabilities?.[h]))))return '';
        return china&&report.state?.labelStatus==='discontinued'&&monthIndex(new Date(from).toISOString().slice(0,10))>monthIndex(report.state.lastLabelPeriod)?'标签止于 '+report.state.lastLabelPeriod+'，之后暂停估计':'此区间无可用研究估计';
      },
      inspect(time,chart,geometry){
        const row=sample(time);if(row?.probabilities)lastCursorRow=row;
        return legend.map((item,i)=>{
          const h=horizons[i],risk=mode==='fixed'?R.fixed(report,row,targetMonth):row?R.probability(report,row,h):{available:false,reason:'该日期及此前无有效研究点'},raw=risk.probability,value=risk.available?raw*100:null,xy=value===null?[NaN,NaN]:chart.convertToPixel({xAxisIndex:pane.axisIndex,yAxisIndex:pane.axisIndex},[row.time,value]);
          item.value.textContent=risk.available?percent(raw):'—';
          const label=mode==='fixed'?'截至 '+targetMonth+' 月底':names[i]+'研究估计';
          const windowNote=mode==='fixed'&&risk.available?'；余下 '+risk.horizonMonths+' 个月':mode==='rolling'?'；未来 '+h+' 个月内':'';
          return {id:item.id,label,color:item.color,unit:'%',value,plotY:value,row:pane.row,axisMode:'tracks',x:xy[0],y:xy[1],visible:value!==null&&xy[0]>=geometry.left-1&&xy[0]<=geometry.width-geometry.right+1&&xy[1]>=pane.top-1&&xy[1]<=pane.top+pane.height+1,recordDate:row?.date||'',period:row?'研究信息日期 '+row.date+windowNote:'该日期及此前无有效研究点',formattedValue:value===null?'无估计':percent(raw),axisLabel:risk.available?percent(raw):'—',missingNote:risk.reason||row?.explanation||error||'该信息期没有研究估计',valueNote:mode==='fixed'||i===1?'历史模拟；不是当年实际发布的预测，尚未通过可靠性验证。':undefined};
        });
      }
    };
  };
})();
