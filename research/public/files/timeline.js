(() => {
  'use strict';
  const D = window.TIMELINE_DATA;
  const theme=window.MACRO_THEME;
  const maxIndicators=D.useRiskMonitor?D.defaultIds.length:theme.maxIndicators;
  const E = window.TIMELINE_EVENTS;
  const evidenceId=id=>D.series[id]?.evidenceMetricId||id;
  const $ = id => document.getElementById(id);
  const day = 86400000;
  const stamp = s => Date.parse(s + 'T00:00:00Z');
  const iso = t => new Date(t).toISOString().slice(0,10);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = (v, n=2) => Number.isFinite(v) ? v.toFixed(n) : '无数据';
  const axisNumber=v=>Number.isFinite(v)?new Intl.NumberFormat('en-US',{maximumFractionDigits:Math.abs(v)>=100?0:Math.abs(v)>=1?2:3}).format(v):'';
  const axisPadding=({min,max})=>Number.isFinite(min)&&Number.isFinite(max)?Math.max((max-min)*.08,Math.abs(max)*.005,.000001):null;
  const globalMin = stamp(D.minDate||'1995-01-01'), globalMax = stamp(D.asof);
  const presets = { dotcom:['1999-01-01','2003-12-31'], gfc:['2007-01-01','2010-12-31'], covid:['2019-01-01','2021-12-31'], svb:['2022-01-01','2024-06-30'], all:[iso(globalMin),D.asof], panic1907:['1905-01-01','1909-12-31'], depression:['1928-01-01','1934-12-31'] };
  if(D.viewRange)presets.custom=D.viewRange;
  const initial=D.viewRange||((D.asof<'2010-12-31'||D.region!=='US')?[iso(globalMin),D.asof]:presets.gfc);
  const state = { ids:(D.defaultIds||Object.keys(D.series)).slice(0,maxIndicators), colors:{}, mode:'overlay', from:stamp(initial[0]), to:stamp(initial[1]), preset:D.viewRange?'custom':initial===presets.gfc?'gfc':'all', pin:false, point:null, eventId:null, brush:false, zoomTimer:null, hoverKey:'' };
  state.basePreset=state.preset;
  for(const id of ['dateFrom','dateTo']){$(id).min=iso(globalMin);$(id).max=D.asof;}
  document.querySelectorAll('[data-preset]').forEach(b=>{if(!D.useRiskMonitor&&['panic1907','depression'].includes(b.dataset.preset))b.hidden=D.region!=='US'||!D.series.US_HIST_CP;if(!D.useRiskMonitor&&b.dataset.preset==='dotcom')b.hidden=D.region!=='US'||!['NASDAQCOM','VIXCLS'].every(id=>D.series[id]);if(b.dataset.preset!=='all'&&stamp(presets[b.dataset.preset][0])>globalMax)b.disabled=true;});
  const palette={STLFSI4:'#dc754f',T10Y3M:'#b79648',UNRATE:'#329681',INDPRO:'#5a83cd'};
  for(const [id,color] of Object.entries(palette))if(D.series[id])D.series[id].color=color;
  if(D.series.INDPRO_YOY)D.series.INDPRO_YOY.color=palette.INDPRO;
  function plotDate(s,date){if(s.monitorReadings)return date;if(['年初至当月累计','月末存量','月末交易日'].includes(s.periodConvention))return s.observationSources?.[date]?.periodEnd||date.slice(0,7)+'-15';if(s.frequency==='月度')return date.slice(0,7)+'-15';if(s.frequency==='季度'){const month=Math.floor((Number(date.slice(5,7))-1)/3)*3+2;return date.slice(0,4)+'-'+String(month).padStart(2,'0')+'-15';}return date;}
  const processed = {};
  for (const [id,s] of Object.entries(D.series)) processed[id] = s.records.map(([date,value],i) => ({ date, value, i, t:stamp(plotDate(s,date)) }));
  const chart = echarts.init($('timelineChart'), null, {renderer:'canvas'});
  const inspector=window.createChartInspector($('timelineChart'));
  const monitorId=window.US_RISK_MONITOR.changeId;
  const probability=D.useRiskMonitor?null:window.createMainProbability({host:$('timelineChart'),api:window.APP_API,region:D.region,onLoad:()=>buildChart()});
  const riskRail=probability||window.US_RISK_MONITOR.createRail($('timelineChart'),D.series[monitorId],processed[monitorId]);
  if(!D.viewRange&&probability?.preferredRange){
    const [from,to]=probability.preferredRange.map(stamp),a=Math.max(globalMin,from),b=Math.min(globalMax,to);
    if(Number.isFinite(a)&&Number.isFinite(b)&&a<b){state.from=a;state.to=b;state.preset='custom';state.basePreset='custom';presets.custom=[iso(a),iso(b)];}
  }
  $('timelineChart').addEventListener('wheel',e=>e.preventDefault(),{passive:false});
  function openDetail(){if(!$('detailDrawer').open)$('detailDrawer').showModal();}
  $('closeDrawer').onclick=()=>$('detailDrawer').close();
  $('detailButton').onclick=openDetail;
  function updateLegend(t){
    document.querySelectorAll('[data-legend-value]').forEach(el=>{const p=nearest(el.dataset.legendValue,t);el.textContent=p?fmt(p.value):'—';});
  }
  const {isReference,eventRole,eventMetrics}=window.EVENT_EVIDENCE;
  const timelineEvents=()=>E.filter(e=>!isReference(e)).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const shownEvents = () => timelineEvents().filter(e => stamp(e.date)>=state.from && stamp(e.date)<=state.to);
  const rows = () => state.ids.map(id => ({id, ...D.series[id]}));
  const visibleRecords = id => processed[id].filter(p => p.t >= state.from && p.t <= state.to);
  function updateMonitorLegend(){
    for(const id of state.ids){
      const newest=visibleRecords(id).findLast(point=>Number.isFinite(point.value));
      const badge=document.querySelector(`[data-legend-value="${id}"]`);
      badge.textContent=newest?fmt(newest.value):'—';
      badge.title=newest?period(id,newest):'该区间无观测';
    }
  }
  function nearest(id, t) {
    const data = processed[id];if(!data)return null;
    const s = D.series[id];
    if(s.monitorReadings)return window.US_RISK_MONITOR.sample(data,t);
    if (s.frequency === '月度') return data.find(p => p.date.slice(0,7) === iso(t).slice(0,7)) || null;
    if (s.frequency === '季度') return data.find(p=>p.date.slice(0,4)===iso(t).slice(0,4)&&Math.floor((Number(p.date.slice(5,7))-1)/3)===Math.floor((new Date(t).getUTCMonth())/3))||null;
    if (s.frequency === '年度') return data.find(p=>p.date.slice(0,4)===iso(t).slice(0,4))||null;
    let lo=0, hi=data.length;
    while(lo<hi){const m=(lo+hi)>>1;if(data[m].t<t)lo=m+1;else hi=m;}
    const candidates=[data[lo-1],data[lo]].filter(Boolean);
    const p=candidates.sort((a,b)=>Math.abs(a.t-t)-Math.abs(b.t-t))[0];
    return p && Math.abs(p.t-t) <= (s.frequency==='周度'?6:4)*day ? p : null;
  }
  function inspectionSample(id,t,event){
    const s=D.series[id];
    if(event&&['日度','周度'].includes(s.frequency))return processed[id].find(p=>p.t>=t&&p.t<=t+(s.frequency==='周度'?7:4)*day&&Number.isFinite(p.value))||nearest(id,t);
    const p=nearest(id,t);
    if(Number.isFinite(p?.value)||['月度','季度','年度'].includes(s.frequency))return p;
    return processed[id].filter(p=>Number.isFinite(p.value)&&Math.abs(p.t-t)<=(s.frequency==='周度'?6:4)*day).sort((a,b)=>Math.abs(a.t-t)-Math.abs(b.t-t))[0]||null;
  }
  function renderInspection(t,activeId,event=null,anchor=null){
    const geometry=state.geometry;
    if(!geometry||t<state.from||t>state.to){inspector.clear();return;}
    const points=state.ids.map(id=>{
      const s=D.series[id],p=inspectionSample(id,t,event),row=state.mode==='tracks'?state.ids.indexOf(id):0,stats=state.plotStats[id];
      const value=Number.isFinite(p?.value)?p.value:null;
      const plotY=value===null?null:state.mode==='tracks'?value:stats.sd?(value-stats.mean)/stats.sd:0;
      const xy=value===null?[null,null]:chart.convertToPixel({xAxisIndex:row,yAxisIndex:row},[p.t,plotY]);
      const bounds=geometry.rows[row];
      const visible=value!==null&&xy[0]>=geometry.left-1&&xy[0]<=geometry.width-geometry.right+1&&xy[1]>=bounds.top-1&&xy[1]<=bounds.bottom+1;
      const el=document.querySelector(`[data-legend-value="${id}"]`);if(el){el.textContent=value===null?'—':fmt(value);el.title=p?period(id,p):'无对应观测';}
      const monitor=p?s.monitorReadings?.[p.date]:null;
      return {id,label:s.label,unit:s.unit,color:s.color,value,plotY,row,x:xy[0],y:xy[1],visible,recordDate:p?.date||'',recordTime:p?.t,period:p?period(id,p):'',publicationDate:p?s.observationSources?.[p.date]?.publicationDate:null,
        valueNote:monitor?.note||s.observationSources?.[p?.date]?.valueNote||(p&&s.modelInput&&s.versionDate?`原始档案版本 ${s.versionDate}`:undefined),
        formattedValue:monitor&&value!==null?window.US_RISK_MONITOR.valueText(s,value):undefined,
        missingNote:s.monitorReadings?'该月未取得完整监测资料':undefined};

    });
    points.push(...riskRail.inspect(t,chart,geometry));
    const activePoint=D.series[activeId]?inspectionSample(activeId,t,event):null;
    const events=event?[event]:activePoint?related(activeId,activePoint):[];
    state.inspection={time:t,activeId,eventId:event?.id||null,points,locked:state.pin};
    inspector.render({geometry,points,mode:state.mode,activeId,locked:state.pin,event,time:t,timeLabel:iso(t),cursorX:chart.convertToPixel({xAxisIndex:0},t),events:events.map(e=>({...e,role:eventRole(e)})),anchor});
  }
  function related(id,p) {
    return timelineEvents().filter(e=>window.EVENT_EVIDENCE.relatedToPoint(e,evidenceId(id),D.series[id],p.date));
  }
  function evidenceDetails(event,id){const link=window.EVENT_EVIDENCE.metricLink(event,evidenceId(id)),saved=window.EVENT_SOURCE_ARCHIVES?.[event.source],background=window.EVENT_SOURCE_ARCHIVES?.[event.mechanismSource];return `${event.geography?`<p class="source-detail">适用地域：${esc(event.geography)}</p>`:''}<p class="source-detail">${esc(window.EVENT_EVIDENCE.sourceTiming(event))}</p>${link?`<p class="source-detail">与本指标的关系：${esc(link.explanation)}</p>`:''}${saved?.available?`<a class="source-link" href="/api/event-source?id=${esc(saved.id)}" download>下载本机保存的原文 ↧</a>`:saved?'<p class="source-detail">本机尚未取得这份原文档案，保留官方来源链接。</p>':''}${background?.available?`<a class="source-link" href="/api/event-source?id=${esc(background.id)}" download>下载传导背景原文 ↧</a>`:''}`;}
  function referenceNotes(id,p){
    const metric=evidenceId(id),records=E.filter(e=>isReference(e)&&e.metrics.includes(metric)&&(e.metricPeriod?.[metric]===p.date.slice(0,7)||e.date.slice(0,7)===p.date.slice(0,7)));
    return records.length?`<details class="reference-notes"><summary>发布与认定资料 · 不作为该段变化原因</summary>${records.map(e=>`<article data-reference="${e.id}"><time>${e.date} · ${e.kind}</time><h4>${e.title}</h4><p>${e.fact}</p><p>${e.mechanism}</p><a class="source-link" href="${e.source}" target="_blank" rel="noreferrer">${e.sourceName} ↗</a>${evidenceDetails(e,id)}</article>`).join('')}</details>`:'';
  }
  function period(id,p) {
    const monitor=D.series[id].monitorReadings?.[p.date];if(monitor)return p.date+' 月末 · '+monitor.status;
    const published=D.series[id].observationSources?.[p.date];if(published?.periodLabel)return published.periodLabel;
    const f=D.series[id].frequency;
    if(D.series[id].periodConvention==='市场日收盘')return p.date+' 收盘';
    if(f==='季度')return p.date.slice(0,4)+' 年 第 '+(Math.floor((Number(p.date.slice(5,7))-1)/3)+1)+' 季度';
    if(f==='年度')return p.date.slice(0,4)+' '+(D.series[id].periodConvention||'年度');
    return f==='月度' ? p.date.slice(0,7).replace('-',' 年 ')+' 月' : f==='周度' ? p.date+' 结束的周' : p.date;
  }
  function relation(e,id,p) {
    return window.EVENT_EVIDENCE.relationText(e,evidenceId(id),D.series[id],p.date);
  }
  function notice(text) {
    $('notice').textContent=text;$('notice').classList.add('show');
    clearTimeout(notice.timer);notice.timer=setTimeout(()=>$('notice').classList.remove('show'),3500);
  }
  function release() { state.pin=false;state.eventId=null;state.hoverKey='';state.lastTipKey='';state.inspection=null;inspector.clear();riskRail.clear();$('releasePin').hidden=true;$('hoverState').textContent='';renderStrip(); }
  function renderDetail(id,p,forcedEvent=null) {
    if(!p){
      if(forcedEvent){const e=forcedEvent;state.point=null;$('pointDetail').innerHTML=`<div class="detail-date">${esc(e.date)} · ${esc(eventRole(e))}</div><h3>${esc(e.title)}</h3><p class="availability-warning">该事件附近未取得所选指标的有效观测。保留事件及证据，不用其他日期或版本冒充。</p><p>${esc(e.fact)}</p><a class="source-link" href="${esc(e.source)}" target="_blank" rel="noreferrer">${esc(e.sourceName)} ↗</a><div class="mechanism"><span>可能的传导 · 研究解释</span><p>${esc(e.mechanism)}</p></div>`;}
      if(forcedEvent)$('pointDetail').insertAdjacentHTML('beforeend',evidenceDetails(forcedEvent,id));return;
    }
    state.point={id,p};
    updateLegend(p.t);
    const s=D.series[id], previous=processed[id][p.i-1],published=s.observationSources?.[p.date];
    const monitor=s.monitorReadings?.[p.date];
    if(monitor){
      const value=Number.isFinite(p.value)?window.US_RISK_MONITOR.valueText(s,p.value):'资料不足';
      $('pointDetail').innerHTML=`<div class="detail-topline"><span>${state.pin?'已固定':'随曲线查看'}</span><span class="detail-badge">月度 · ${esc(monitor.status)}</span></div><div class="detail-date">${esc(period(id,p))}</div><div class="detail-series"><i class="series-dot" style="--series-color:${s.color}"></i>${esc(s.label)}</div><div class="detail-value" style="color:${s.color}">${esc(value)}</div><p class="detail-hint">${esc(s.hint)}</p><p class="frequency-note">${esc(monitor.note)}</p><a class="source-link" href="${esc(s.source)}" target="_blank" rel="noreferrer">监测数据档案 ↗</a><button class="detail-action" id="focusPoint">围绕这个时间放大</button>`;
      $('focusPoint').onclick=()=>{setRange(Math.max(globalMin,p.t-120*day),Math.min(globalMax,p.t+120*day),null,false);if($('detailDrawer').open)$('detailDrawer').close();};
      return;
    }
    const ev=forcedEvent ? [forcedEvent,...related(id,p).filter(e=>e.id!==forcedEvent.id)] : related(id,p);
    const valid=Number.isFinite(p.value);
    const delta=valid && Number.isFinite(previous?.value)?p.value-previous.value:null;
    const unit=s.unit==='%'?'百分点':s.unit;
    const frequencyNote=s.periodConvention==='市场日收盘'?'美国市场日收盘值，不是盘中或该日零点已知的报价；非交易日不补值。事件竖线和实际观测点的日期分别保留。':s.periodConvention==='BLS调查公布轮次'?'这是BLS公布轮次的季度来源标签，B3回顾此前三个月，不是标签整季。图点在季度中部仅作示意，不是公布日或当日值；具体回顾期和问卷时间按原文核对。':s.periodConvention==='SLOOS调查轮次'?'这是SLOOS调查轮次的季度来源标签，不是整季统计值。调查通常回顾此前几个月，实际覆盖期和日期须逐轮核对；图点在季度中部仅作示意，不是发布日。':s.periodConvention==='年初至当月累计'?'这是年初至当月的累计同比，按统计期末月份排列；相邻点的差不是单月增量，也不是单月同比变化。':s.periodConvention==='月末交易日'?'这是当月最后交易日的利率，图点按月末位置示意；不是月均值，具体交易日未重建。':s.periodConvention==='月末存量'?'这是统计月末存量，不是整月流量，也不是月中某天的库存。':s.frequency==='季度'?'这是整季统计值，曲线放在季度中部；不是事件当天的数值或当天可见信息。':s.frequency==='年度'?'这是年度统计值，位置保留来源的年度标签；不是该日的实际流量。':s.frequency==='月度'?'这是整月统计值，曲线按月中位置排列；不是该日值，也不代表事件当天已经公布。':s.frequency==='周度'?'这是周度指标，日期是来源周度标签；与邻近事件对照，不代表事件当天的单日值。':'日度观测；非交易日不补值。遇到休市，取附近实际观测日并显示原日期。';
    $('pointDetail').innerHTML=`<div class="detail-topline"><span>${state.pin?'已固定 · 可查看来源':'随曲线查看'}</span><span class="detail-badge">${s.frequency} · ${esc(s.modelInput?s.dataIdentity:D.identity)}</span></div><div class="detail-date">${period(id,p)}</div><div class="detail-series"><i class="series-dot" style="--series-color:${s.color}"></i>${s.label}</div><div class="detail-value" style="color:${s.color}">${fmt(p.value)}<small>${s.unit}</small></div><p class="detail-change">${delta===null?'前期不可比较':`较上${s.frequency==='月度'?'月':s.frequency==='季度'?'季度':s.frequency==='年度'?'年度':s.frequency==='周度'?'周':'一观测日'} ${delta>0?'+':''}${fmt(delta)} ${unit}`}</p><p class="detail-hint">${s.hint}</p><p class="frequency-note">${frequencyNote}</p><a class="source-link" href="${s.source||'https://fred.stlouisfed.org/series/'+id}" target="_blank" rel="noreferrer">指标原始数据 ↗</a><div class="section-line"></div><div class="detail-section-title"><h3>相关风险与政策事件</h3><span>${ev.length} 项资料</span></div>${ev.length?`<div class="related-events">${ev.map(e=>`<article class="related-event" data-related="${e.id}"><div class="event-date"><time>${e.date}</time><span class="event-relation">${relation(e,id,p)}</span></div><h4>${e.title}</h4><p>${e.fact}</p><a class="source-link" href="${e.source}" target="_blank" rel="noreferrer">${e.sourceName} ↗</a><div class="mechanism"><span>${e.kind==='数据发布'||e.kind==='事后认定'?'怎样理解这个节点':'可能的传导 · 研究解释'}</span><p>${e.mechanism}</p>${e.mechanismSource?`<a class="source-link" target="_blank" rel="noreferrer" href="${e.mechanismSource}">传导背景资料 ↗</a>`:''}</div></article>`).join('')}</div>`:'<div class="empty-event">尚无已核实事件。<br>该日期附近没有收录与此指标相关的资料，不能据此认为当天没有发生重要事件。</div>'}${referenceNotes(id,p)}<button class="detail-action" id="focusPoint">围绕这个时间放大</button>`;
    for(const event of ev)$('pointDetail').querySelector(`[data-related="${event.id}"]`)?.insertAdjacentHTML('beforeend',evidenceDetails(event,id));
    if(published&&!published.referenceOutput&&!published.statisticalStatus&&!published.surveyRound){
      $('pointDetail').querySelector('.detail-badge').textContent=s.frequency+' · '+s.dataIdentity;
      const source=$('pointDetail').querySelector('a.source-link');source.href=published.url;source.textContent=published.databaseSource?'统计局公开数据库 · 首次发布日期未重建 ↗':published.officialTableSource?'官方原表 · 首次发布日期未重建 ↗':'此版发布：'+published.publicationDate+' · 原文 ↗';
      const note=document.createElement('p');note.className='frequency-note';note.textContent=published.valueType+'；统计期 '+published.periodStart+' — '+published.periodEnd+'。'+(published.databaseSource||published.officialTableSource?'所用档案版本，采集时间不是首次发布日期。':'该发布日期属于本版，早期数值可能曾以其他版本公布。')+(published.valueNote?' '+published.valueNote:'')+(published.databaseSource||published.officialTableSource?' 来源原数值：'+published.sourceValue+' '+published.sourceUnit+(published.transform==='index_minus_100'?'；图中涨跌幅=来源原数值−100。':'。'):'')+(published.methodChange?' 口径切换：'+published.methodChange:'');source.before(note);
      if(published.downloadUrl){const archive=document.createElement('a');archive.className='source-link';archive.href=published.downloadUrl;archive.download='';archive.textContent=published.databaseSource?'下载原始查询与指标定义':published.officialTableSource?'下载所用官方原表档案':'下载此期统计局原文';source.after(archive);}
      if(s.periodConvention==='年初至当月累计'&&delta!==null)$('pointDetail').querySelector('.detail-change').textContent=`较前一发布期 ${delta>0?'+':''}${fmt(delta)} 个百分点（累计同比之差）`;
    }
    if(published?.surveyRound){$('pointDetail').querySelector('.detail-badge').textContent='调查轮次 · '+s.dataIdentity;$('pointDetail').querySelector('.frequency-note').textContent=frequencyNote+' '+published.coverage;const source=$('pointDetail').querySelector('a.source-link');source.href=published.url;source.textContent='调查时间口径原文 ↗';const note=document.createElement('p');note.className='frequency-note';note.textContent=published.valueNote+' '+(published.versionNote||'该原文仅作调查时间说明，不替代此处FRED数据版本。');source.before(note);const archive=document.createElement('a');archive.className='source-link';archive.href=published.downloadUrl;archive.download='';archive.textContent='下载已核对的调查原文';source.after(archive);if(delta!==null)$('pointDetail').querySelector('.detail-change').textContent='较前一来源调查记录 '+(delta>0?'+':'')+fmt(delta)+' 个百分点；不代表收紧银行占比的增长率。';}
    if(s.periodConvention==='BLS调查公布轮次'&&published){const box=$('pointDetail'),source=box.querySelector('a.source-link'),data=document.createElement('a');data.className='source-link';data.href=s.source;data.target='_blank';data.rel='noreferrer';data.textContent='当前ECB修订原始数据 ↗';source.before(data);if(published.reportedDrivers){const drivers=document.createElement('p');drivers.className='frequency-note';drivers.textContent='参调银行报告的背景：'+published.reportedDrivers+' 这是调查回答与官方报告的解释，未识别每个事件的独立因果效应。'+(published.sourcePages?' 原报告页 '+published.sourcePages+'。':'');source.before(drivers);}if(delta!==null)box.querySelector('.detail-change').textContent='较前一来源调查记录 '+(delta>0?'+':'')+fmt(delta)+' 个百分点（净差额之差，非贷款增速）。';}
    if(published?.statisticalStatus){$('pointDetail').querySelector('.detail-badge').textContent=s.frequency+' · '+s.dataIdentity;$('pointDetail').querySelector('.frequency-note').textContent=published.valueNote+' '+frequencyNote;}
    if(published?.referenceOutput){$('pointDetail').querySelector('.detail-badge').textContent=s.frequency+' · 外部研究参考';const source=$('pointDetail').querySelector('a.source-link');source.href=published.url;source.textContent='纽约联储原始CSV · 首次公布日未核实 ↗';$('pointDetail').querySelector('.frequency-note').textContent=published.valueNote+' 图上X为原信息月的示意位置，不是公布日或当日值；目标月份单独保留。';}
    $('focusPoint').onclick=()=>{setRange(Math.max(globalMin,p.t-120*day),Math.min(globalMax,p.t+120*day),null,false);if($('detailDrawer').open)$('detailDrawer').close();};
  }
  function hoverPoint(id,p,pin=false) {
    if(!p || (state.pin&&!pin)) return;
    const key=id+p.date+pin;
    if(state.hoverKey===key) return;
    state.hoverKey=key;state.eventId=null;
    if(pin){state.pin=true;$('releasePin').hidden=false;renderStrip();}
    renderDetail(id,p);
    $('hoverState').textContent=pin?`已固定 ${period(id,p)} · ${D.series[id].label}`:`${period(id,p)} · ${D.series[id].label} · 点击可固定详情`;
  }
  function selectEvent(id,open=false) {
    const e=E.find(x=>x.id===id);if(!e||isReference(e))return;
    const metric=state.ids.find(k=>eventMetrics(e).includes(evidenceId(k)))||eventMetrics(e).find(k=>D.series[k])||state.ids[0];
    if(!metric){state.pin=true;state.eventId=id;$('releasePin').hidden=false;renderDetail(null,null,e);renderStrip();renderInspection(stamp(e.date),null,e);if(open)openDetail();return;}
    if(!D.useRiskMonitor&&!state.ids.includes(metric)&&state.ids.length<maxIndicators){state.ids.push(metric);renderChoices();buildChart();}
    const target=stamp(e.date);
    if(target<state.from||target>state.to){const span=Math.max(60*day,state.to-state.from);setRange(Math.max(globalMin,target-span/2),Math.min(globalMax,target+span/2));}
    const dataTimes=state.ids.map(k=>inspectionSample(k,target,e)?.t).filter(Number.isFinite);
    const low=Math.min(target,...dataTimes),high=Math.max(target,...dataTimes);
    if(low<state.from||high>state.to)setRange(Math.max(globalMin,Math.min(state.from,low-7*day)),Math.min(globalMax,Math.max(state.to,high+7*day)));
    const p=inspectionSample(metric,target,e);
    state.pin=true;state.eventId=id;state.hoverKey='';$('releasePin').hidden=false;
    renderDetail(metric,p,e);renderStrip();
    $('hoverState').textContent=`已固定事件：${e.date} · ${eventRole(e)} · ${e.title}`;
    renderInspection(target,metric,e);
    if(open)openDetail();
  }
  function applySeriesColors(){state.colors=theme.assignColors(state.ids,state.colors);for(const id of state.ids)D.series[id].color=state.colors[id];}
  function renderChoices() {
    applySeriesColors();
    $('indicatorChoices').innerHTML=state.ids.map(id=>{const s=D.series[id];return `<label class="indicator-choice" style="--series-color:${s.color}" title="显示或隐藏${esc(s.label)}"><input type="checkbox" value="${id}" checked><span class="series-dot"></span><span>${esc(s.label)}</span><span class="legend-value" data-legend-value="${id}">—</span></label>`;}).join('')+'<button id="moreIndicators" class="subtle">指标 ＋</button>';
    $('moreIndicators').onclick=showPicker;
    if(state.point)updateLegend(state.point.p.t);
  }
  function showPicker(){
    const groups=window.APP_CATALOG.groups;
    let draftColors={...state.colors};
    const pickerStatus=D.useRiskMonitor
      ? (D.monitorInputCutoff?`${D.monitorInputCutoff} 档案 · ${D.defaultIds.length} 项模型指标`:'模型原始数据档案暂未载入')
      : `${D.identity} · 可用 ${Object.keys(D.series).length} 条`;
    openDialog('选择指标',`<div class="picker-tools"><input id="indicatorSearch" type="search" placeholder="搜索指标或来源编号" aria-label="搜索指标"><div class="picker-limit"><span id="pickerSelectionCount" role="status" aria-live="polite"></span><span id="pickerSelectionHelp"></span></div><p id="pickerSelectionError" class="picker-error" role="alert" hidden></p></div><p class="data-status">${esc(pickerStatus)}。数据期和单位在各指标下分别列出。</p>${D.unavailable.length?`<p class="availability-warning">${D.unavailable.length} 条指标缺少本版本数据，不以其他版本补齐。</p>`:''}<div id="pickerItems">${groups.map(g=>{const entries=Object.entries(D.series).filter(([id,s])=>s.group===g.id),missing=D.unavailable.filter(s=>s.group===g.id);return entries.length||missing.length?`<section class="picker-group"><h3>${esc(g.label)}</h3>${entries.map(([id,s])=>`<label class="picker-item" data-search="${esc(s.label+' '+id)}"><input type="checkbox" data-pick="${id}" ${state.ids.includes(id)?'checked':''}><span><i class="picker-swatch" aria-hidden="true" hidden></i>${esc(s.label)}<small>${esc(id)} · ${esc(s.frequency)} · ${esc(s.unit)} · ${esc(s.geography)}</small></span></label>`).join('')}${missing.map(s=>`<label class="picker-item unavailable" data-search="${esc(s.label+' '+s.id)}"><input disabled type="checkbox"><span>${esc(s.label)}<small>${esc(s.reason)}</small></span></label>`).join('')}</section>`:'';}).join('')}</div><div class="picker-actions"><button id="applyIndicators">应用选择</button></div>`);
    const selectedIds=()=>[...$('pickerItems').querySelectorAll('[data-pick]:checked')].map(el=>el.dataset.pick);
    function updatePicker(){
      const ids=selectedIds(),full=ids.length>=maxIndicators;
      draftColors=theme.assignColors(ids,draftColors);
      $('pickerSelectionCount').textContent=`已选 ${ids.length} / ${maxIndicators}`;
      $('pickerSelectionHelp').textContent=D.useRiskMonitor?'勾选要显示的指标。':full?'已达上限，先取消一个再添加。':`最多同时显示 ${maxIndicators} 个指标。`;
      $('applyIndicators').disabled=!ids.length;
      $('pickerSelectionError').hidden=true;
      $('pickerItems').querySelectorAll('[data-pick]').forEach(input=>{
        const label=input.closest('.picker-item'),swatch=label.querySelector('.picker-swatch');
        input.disabled=full&&!input.checked;label.classList.toggle('selection-limit',input.disabled);
        swatch.hidden=!input.checked;swatch.style.backgroundColor=input.checked?draftColors[input.dataset.pick]:'';
        input.style.accentColor=input.checked?draftColors[input.dataset.pick]:'';
      });
    }
    $('pickerItems').onchange=updatePicker;
    $('indicatorSearch').oninput=e=>document.querySelectorAll('[data-search]').forEach(el=>{el.hidden=!el.dataset.search.toLowerCase().includes(e.target.value.toLowerCase());});
    $('applyIndicators').onclick=()=>{const ids=selectedIds();if(!ids.length||ids.length>maxIndicators){$('pickerSelectionError').textContent=!ids.length?'至少选择一个有数据的指标。':`最多同时显示 ${maxIndicators} 个指标，请取消多余选择。`;$('pickerSelectionError').hidden=false;return;}state.ids=ids;state.colors=draftColors;state.point=null;release();renderChoices();buildChart();$('infoDialog').close();};
    updatePicker();
  }
  function renderStrip() {
    const events=shownEvents();
    $('eventCount').textContent=`${events.length} 个节点`;
    $('eventStrip').innerHTML=events.length?events.map(e=>`<button class="event-button ${state.eventId===e.id?'active':''}" data-event="${e.id}"><time>${e.date}</time><span class="event-type">${eventRole(e)}</span>${e.short}</button>`).join(''):'<p class="no-events">这段时间尚未录入已核实的事件。可在事件目录中查看资料覆盖。</p>';
  }
  function rangeLabels() {
    $('dateFrom').value=iso(state.from);$('dateTo').value=iso(state.to);
    $('chartTitle').textContent=`${iso(state.from).replaceAll('-','.')} — ${iso(state.to).replaceAll('-','.')}`;
    document.querySelectorAll('[data-preset]').forEach(b=>b.classList.toggle('selected',b.dataset.preset===state.preset));
    document.querySelector('.custom-dates > summary').title=`当前范围：${iso(state.from)} — ${iso(state.to)}`;
  }
  function buildChart() {
    applySeriesColors();
    riskRail.setContext(state.from,state.to);
    const list=rows(), count=state.mode==='tracks'?Math.max(1,list.length):1;
    state.plotData={};state.plotStats={};
    const mobile=innerWidth<560;
    const viewportHeight=Math.max(mobile?350:430,innerHeight-(mobile?278:204));
    const left=mobile?66:80,right=mobile?12:24,top=mobile?82:44,gap=34,laneHeight=30,bottom=52;
    const riskHeight=mobile?100:112,riskHeader=mobile?52:40,riskReserve=riskHeader+riskHeight+34;
    const height=state.mode==='overlay'?Math.max(viewportHeight,top+bottom+laneHeight+18+riskReserve+200):Math.max(viewportHeight,list.length*(mobile?130:122)+112)+riskReserve;
    $('timelineChart').style.height=height+'px';chart.resize();
    const rowHeight=(height-top-bottom-laneHeight-gap*(count-1)-18-riskReserve)/count;
    const riskTop=top+riskHeader,indicatorTop=top+riskReserve;
    const grids=[],xAxes=[],yAxes=[],series=[],graphics=[];
    const visibleEvents=shownEvents();
    const span=state.to-state.from;
    const axis = i => ({type:'time',gridIndex:i,min:globalMin,max:globalMax,boundaryGap:false,axisLine:{show:true,lineStyle:{color:theme.line}},axisTick:{show:false},axisLabel:{show:false,color:theme.axis,fontSize:mobile?10:11,margin:12,hideOverlap:true,formatter:value=>span>6*365*day?String(new Date(value).getUTCFullYear()):span>120*day?iso(value).slice(0,7):iso(value).slice(5)},splitNumber:mobile?4:8,splitLine:{show:false},axisPointer:{show:true,label:{show:false}}});
    const recessionArea={silent:true,label:{show:false},itemStyle:{color:theme.band,borderColor:theme.bandEdge,borderWidth:1,borderType:'dashed'},data:D.recessions.map(([a,b])=>[{xAxis:stamp(a)},{xAxis:stamp(b)+day}])};
    for(let i=0;i<count;i++){
      const y=indicatorTop+i*(rowHeight+gap);
      grids.push({left,right,top:y,height:rowHeight});const nativeAxis=axis(i);xAxes.push({...nativeAxis,axisLabel:{...nativeAxis.axisLabel,show:i===count-1}});
      yAxes.push({type:'value',gridIndex:i,scale:true,min:e=>axisPadding(e)===null?null:e.min-axisPadding(e),max:e=>axisPadding(e)===null?null:e.max+axisPadding(e),splitNumber:4,axisLine:{show:false},axisTick:{show:false},axisLabel:{color:theme.axis,fontSize:mobile?10:11,margin:12,formatter:axisNumber},splitLine:{show:true,lineStyle:{color:theme.grid,type:'solid'}},axisPointer:{show:false}});
      if(state.mode==='tracks'){
        const s=list[i];graphics.push({type:'text',left,top:y-23,silent:true,style:{text:`${s.label}  ·  ${s.unit} / ${s.frequency}`,fill:s.color,font:'500 12px Microsoft YaHei, sans-serif'}});
      }else graphics.push({type:'text',left,top:y-17,silent:true,style:{text:D.monitorInputCutoff?`模型原始数据 · ${D.monitorInputCutoff} 档案 · Z叠加`:'相对变化 · 本段均值 = 0',fill:theme.muted,font:'11px Microsoft YaHei, sans-serif'}});
    }
    // Label only the first track; the same historical interval shades every track.
    if(list.length)D.recessions.forEach(([a,b],index)=>{
      const start=Math.max(stamp(a),state.from),end=Math.min(stamp(b)+day,state.to);if(end<=start)return;
      const available=(chart.getWidth()-left-right)*(end-start)/span;
      const censored=D.region==='CN'&&b==='2022-09-30';
      const name=D.region==='CN'?(censored?'增长下行（截断）':'增长下行'):'衰退区间';
      const minWidth=name.length*(mobile?10:11)+16;if(available<minWidth)return;
      const dates=a.slice(0,7).replace('-','.')+'—'+b.slice(0,7).replace('-','.');
      const showDates=available>=(mobile?140:165),text=name+(showDates?'\n'+dates:'');
      graphics.push({id:'phase-label-'+index,type:'text',silent:true,z:4,left:left+(chart.getWidth()-left-right)*(start-state.from)/span+5,top:indicatorTop+6,style:{text,fill:theme.bandText,backgroundColor:theme.bandLabel,padding:[4,6],borderRadius:3,font:(mobile?'10':'11')+'px Microsoft YaHei, sans-serif',lineHeight:16,width:Math.max(1,available-24),overflow:'truncate'}});
    });
    list.forEach((s,i)=>{
      const row=state.mode==='tracks'?i:0;
      const visible=visibleRecords(s.id).filter(p=>Number.isFinite(p.value));
      const mean=visible.reduce((a,p)=>a+p.value,0)/(visible.length||1);
      const sd=Math.sqrt(visible.reduce((a,p)=>a+(p.value-mean)**2,0)/(visible.length||1));
      const points=processed[s.id].flatMap(p=>{const point={value:[p.t,state.mode==='tracks'?p.value:(!Number.isFinite(p.value)?null:sd?(p.value-mean)/sd:0)],original:p,metricId:s.id};return (s.observationSources?.[p.date]?.methodChange||s.sourceBreakDates?.includes(p.date))?[{value:[p.t-1,null],original:p,metricId:s.id},point]:[point];});
      state.plotData[s.id]=points;state.plotStats[s.id]={mean,sd};
      const current=s.monitorReadings&&points.findLast(p=>s.monitorReadings[p.original.date]?.actual&&p.value[0]>=state.from&&p.value[0]<=state.to&&Number.isFinite(p.value[1]));
      const markPoint=current?{silent:true,symbol:'circle',symbolSize:7,label:{show:false},itemStyle:{color:s.color},data:[{coord:current.value}]}:undefined;
      series.push({id:s.id,markPoint,name:s.label,type:'line',xAxisIndex:row,yAxisIndex:row,data:points,tooltip:{show:false},smooth:false,connectNulls:false,showSymbol:points.filter(p=>Number.isFinite(p.value[1])).length<3,symbolSize:6,lineStyle:{color:s.color,width:2},itemStyle:{color:s.color},emphasis:{focus:'none',lineStyle:{width:2.6}},animation:false,markArea:(state.mode==='tracks'||i===0)?recessionArea:undefined,markLine:{silent:true,symbol:'none',label:{show:false},lineStyle:{color:theme.line,type:'dotted',width:.7,opacity:.4},data:[...visibleEvents.map(e=>({xAxis:stamp(e.date)})),{yAxis:0,lineStyle:{color:theme.zero,type:'solid',opacity:.8}}]}});
    });
    grids.push({left,right,top:riskTop,height:riskHeight});
    xAxes.push(axis(count));
    const riskScale=D.useRiskMonitor?{scale:false,splitNumber:3}:{min:0,max:100,interval:50};
    yAxes.push({type:'value',gridIndex:count,...riskScale,axisLabel:{color:theme.axis,fontSize:mobile?9:10,formatter:D.useRiskMonitor?axisNumber:'{value}%',margin:12},axisLine:{show:false},axisTick:{show:false},splitLine:{lineStyle:{color:theme.grid}}});
    riskRail.layout({left,right,top:riskTop,height:riskHeight,width:chart.getWidth(),axisIndex:count,row:count});
    series.push(...riskRail.series(count,recessionArea));
    const riskEmpty=riskRail.emptyMessage(state.from,state.to);
    if(riskEmpty)graphics.push({id:'main-probability-empty',type:'text',silent:true,left:left+8,top:riskTop+riskHeight/2-8,style:{text:riskEmpty,fill:theme.muted,font:(mobile?'10':'11')+'px Microsoft YaHei, sans-serif',width:chart.getWidth()-left-right-16,overflow:'break'}});
    const laneTop=indicatorTop+count*rowHeight+(count-1)*gap+28;
    grids.push({left,right,top:laneTop,height:laneHeight});xAxes.push({...axis(count+1),axisLabel:{show:false},axisLine:{show:false},splitLine:{show:false}});yAxes.push({type:'value',gridIndex:count+1,min:-.7,max:2.7,show:false});
    graphics.push({type:'text',left:mobile?2:8,top:laneTop+7,silent:true,style:{text:'事件',fill:theme.muted,font:'10px Microsoft YaHei, sans-serif'}});
    series.push({id:'events',type:'scatter',xAxisIndex:count+1,yAxisIndex:count+1,symbol:'circle',symbolSize:15,itemStyle:{color:theme.event,borderColor:theme.background,borderWidth:1},data:timelineEvents().map((e,i)=>({value:[stamp(e.date),i%3],eventId:e.id,name:e.short,eventNumber:i+1})),label:{show:true,position:'inside',fontSize:7,color:'#fff',formatter:p=>p.data.eventNumber},emphasis:{itemStyle:{color:theme.eventActive}},z:8});
    const allAxes=xAxes.map((_,i)=>i);
    chart.setOption({backgroundColor:theme.background,animation:false,useUTC:true,textStyle:{fontFamily:'Microsoft YaHei, sans-serif'},grid:grids,xAxis:xAxes,yAxis:yAxes,graphic:graphics,axisPointer:{link:[{xAxisIndex:'all'}]},tooltip:{trigger:'item',confine:true,transitionDuration:0,backgroundColor:theme.surface,borderColor:theme.line,padding:[10,13],extraCssText:'box-shadow:0 6px 25px #1232;border-radius:5px;pointer-events:none;',formatter:p=>{
      if(p.data?.eventId){const e=E.find(x=>x.id===p.data.eventId);return `<div class="tip"><time>${e.date}</time><strong>${e.title}</strong><small>点击事件，查看经过与原始资料</small></div>`;}
      if(!p.data?.original)return '';
      const id=p.data.metricId,point=p.data.original,s=D.series[id],ev=related(id,point);
      hoverPoint(id,point);
      return `<div class="tip"><time>${period(id,point)}</time><strong style="color:${s.color}">${s.label} · ${fmt(point.value)} ${s.unit}</strong><small>${s.frequency} · ${esc(D.identity)}</small><div class="tip-events">${ev.length?ev.slice(0,3).map(e=>`${e.date} · ${eventRole(e)} · ${e.title}`).join('<br>'):'尚无已核实事件'}</div><small>点击固定详情，查看来源与可能的传导</small></div>`;
    }},toolbox:{show:false,feature:{dataZoom:{yAxisIndex:'none'}}},dataZoom:[{type:'inside',xAxisIndex:allAxes,filterMode:'filter',startValue:state.from,endValue:state.to,rangeMode:['value','value'],zoomOnMouseWheel:true,moveOnMouseMove:false,moveOnMouseWheel:false,minValueSpan:7*day,preventDefaultMouseMove:true},{type:'slider',xAxisIndex:allAxes,filterMode:'filter',bottom:9,height:18,startValue:state.from,endValue:state.to,rangeMode:['value','value'],showDetail:false,brushSelect:false,borderColor:theme.line,backgroundColor:theme.slider,fillerColor:theme.sliderFill,handleStyle:{color:'#263d59',borderColor:'#6b88aa'},dataBackground:{lineStyle:{color:'#526781'},areaStyle:{color:'#283b53'}}}],series},true);
    state.geometry={left,right,width:chart.getWidth(),height:chart.getHeight(),rows:grids.slice(0,count+1).map(g=>({top:g.top,bottom:g.top+g.height}))};
    rangeLabels();renderStrip();state.brush=false;$('brushZoom').classList.remove('selected');$('brushZoom').setAttribute('aria-pressed','false');
    if(D.useRiskMonitor&&!state.pin)updateMonitorLegend();
    if(state.inspection&&state.pin){const old=state.inspection;renderInspection(old.time,old.activeId?.startsWith('main-risk')?riskRail.activeId:old.activeId,E.find(e=>e.id===old.eventId)||null);}else inspector.clear();
    document.querySelector('.empty-chart')?.remove();if(!list.length){const empty=document.createElement('div');empty.className='empty-chart';empty.textContent=D.useRiskMonitor?'模型原始数据档案暂未载入。':'该地区在这个日期尚无已验证历史版本。可切回最新修订，或查看数据档案中的覆盖情况。';document.querySelector('.research-body').append(empty);}
  }
  function setRange(from,to,preset=null,clearPin=true) {
    clearTimeout(state.zoomTimer);state.from=Math.max(globalMin,Math.min(globalMax-7*day,from));state.to=Math.min(globalMax,Math.max(state.from+7*day,to));state.preset=preset;
    if(preset)state.basePreset=preset;
    if(clearPin)release();
    buildChart();
  }
  function pointAt(event) {
    const x=event.offsetX,y=event.offsetY;
    const riskPane=riskRail.pane;
    if(riskPane&&chart.containPixel({gridIndex:riskPane.axisIndex},[x,y]))return {risk:true,t:Math.round(chart.convertFromPixel({xAxisIndex:riskPane.axisIndex},x)/day)*day};
    const nativeRows=state.mode==='tracks'?state.ids.length:1;
    for(let row=0;row<nativeRows;row++){
      if(!chart.containPixel({gridIndex:row},[x,y]))continue;
      const t=Math.round(chart.convertFromPixel({xAxisIndex:row},x)/day)*day;
      const id=state.mode==='tracks'?state.ids[row]:state.ids.reduce((best,k)=>{
        const p=nearest(k,t);if(!p||!Number.isFinite(p.value))return best;
        const stats=state.plotStats[k],value=stats.sd?(p.value-stats.mean)/stats.sd:0;
        const pixel=chart.convertToPixel({xAxisIndex:0,yAxisIndex:0},[p.t,value]);
        const distance=Math.abs(pixel[1]-y);
        return !best||distance<best.distance?{id:k,distance}:best;
      },null)?.id;
      if(!id)return null;const p=nearest(id,t);return p?{id,p,t}:null;
    }
    return null;
  }
  function inspectHit(hit,event,pin=false){
    const id=hit.risk?riskRail.activeId:hit.id;
    const point=hit.risk?(D.useRiskMonitor?nearest(id,hit.t):null):hit.p;
    if(point)hoverPoint(id,point,pin);
    else if(hit.risk&&pin){
      state.pin=true;state.eventId=null;$('releasePin').hidden=false;renderStrip();
      if(D.useRiskMonitor)$('pointDetail').textContent='该时段暂无可查的风险变化记录。';
    }
    renderInspection(hit.t,id,null,{x:event.offsetX,y:event.offsetY});
  }
  chart.getZr().on('mousemove',e=>{
    if(state.pin)return;
    const hit=pointAt(e);
    if(hit)inspectHit(hit,e);
    else {inspector.clear();riskRail.clear();}
  });
  chart.getZr().on('globalout',()=>{if(!state.pin){inspector.clear();riskRail.clear();}state.lastTipKey='';});
  chart.getZr().on('click',e=>{const hit=pointAt(e);if(hit)inspectHit(hit,e,true);});
  chart.on('click',p=>{if(p.data?.eventId)selectEvent(p.data.eventId);});
  chart.on('datazoom',event=>{
    const option=chart.getOption();const axis=option.xAxis[0];const z=event.batch?.[0]||event;
    const from=z.startValue??option.dataZoom[0].startValue??(globalMin+(globalMax-globalMin)*(z.start??0)/100);
    const to=z.endValue??option.dataZoom[0].endValue??(globalMin+(globalMax-globalMin)*(z.end??100)/100);
    clearTimeout(state.zoomTimer);state.zoomTimer=setTimeout(()=>setRange(from,to,null),220);
  });
  $('indicatorChoices').addEventListener('change',e=>{
    const selected=[...$('indicatorChoices').querySelectorAll('input:checked')].map(x=>x.value);
    if(!selected.length){e.target.checked=true;notice('至少保留一个指标。');return;}
    state.ids=selected;release();renderChoices();buildChart();
    if(state.point&&!selected.includes(state.point.id)){const p=nearest(selected[0],state.point.p.t);if(p)renderDetail(selected[0],p);}
  });
  document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{state.mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('selected',x===b));buildChart();});
  document.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{
    const key=b.dataset.preset;if(!D.useRiskMonitor&&['panic1907','depression'].includes(key)){state.point=null;state.ids=(key==='panic1907'?['US_HIST_CP','US_JST_CREDIT_GDP','US_JST_GDP','US_JST_REAL_HOUSE']:['US_HIST_BAA_AAA','US_HIST_INDPRO_YOY','US_JST_CREDIT_GDP','US_JST_REAL_HOUSE']).filter(id=>D.series[id]);state.mode='tracks';document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('selected',x.dataset.mode==='tracks'));renderChoices();}if(!D.useRiskMonitor&&key==='dotcom'){state.ids=['NASDAQCOM','VIXCLS','UNRATE','INDPRO_YOY'].filter(id=>D.series[id]);state.mode='tracks';document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('selected',x.dataset.mode==='tracks'));renderChoices();}setRange(stamp(presets[key][0]),stamp(presets[key][1]),key);
    const initial={dotcom:'us-fed-cut-2001',gfc:'lehman',covid:'covidrate',svb:'svb'}[key];
    if(initial){const event=E.find(e=>e.id===initial);if(event){const id=state.ids.find(k=>eventMetrics(event).includes(evidenceId(k)))||state.ids[0];const p=nearest(id,stamp(event.date));if(p)renderDetail(id,p,event);}}else {const referenceDate={panic1907:'1907-10-01',depression:'1929-10-01'}[key]||'1999-06-15';const p=nearest(state.ids[0],stamp(referenceDate));if(p)renderDetail(state.ids[0],p);}
  });
  $('eventStrip').onclick=e=>{const b=e.target.closest('[data-event]');if(b)selectEvent(b.dataset.event);};
  $('applyRange').onclick=()=>{
    const from=stamp($('dateFrom').value),to=stamp($('dateTo').value);
    const error=!Number.isFinite(from)||!Number.isFinite(to)?'请选择完整的日期。':from>to?'开始日期不能晚于结束日期。':from<globalMin||to>globalMax?`请选择 ${iso(globalMin)} 至 ${D.asof} 范围。`:to-from<7*day?'请至少选择 7 天，便于查看不同频率指标。':'';
    $('dateError').textContent=error;if(!error)setRange(from,to);
  };
  $('resetRange').onclick=()=>{const key=state.basePreset;setRange(stamp(presets[key][0]),stamp(presets[key][1]),key);};
  $('zoomIn').onclick=()=>{const margin=(state.to-state.from)/4;if(state.to-state.from>14*day)setRange(state.from+margin,state.to-margin);};
  $('zoomOut').onclick=()=>{const margin=(state.to-state.from)/2;setRange(state.from-margin,state.to+margin);};
  $('brushZoom').onclick=()=>{state.brush=!state.brush;$('brushZoom').classList.toggle('selected',state.brush);$('brushZoom').setAttribute('aria-pressed',String(state.brush));chart.dispatchAction({type:'takeGlobalCursor',key:'dataZoomSelect',dataZoomSelectActive:state.brush});if(state.brush)notice('在图中拖出一个时间区间，即可放大。');};
  $('releasePin').onclick=release;
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('detailDrawer').open&&!$('infoDialog').open)release();});
  function openDialog(title,body){$('dialogTitle').textContent=title;$('dialogBody').innerHTML=body;$('infoDialog').showModal();}
  if(D.useRiskMonitor){
    $('guideButton').onclick=()=>openDialog('图表说明',`<p>上方曲线表示成因压力近三个月变化，单位是点。每个读数使用该月末可见的资料。</p><p>${D.monitorInputCutoff?`下方 ${D.defaultIds.length} 项指标来自 ${D.monitorInputCutoff} 留存的原始档案。`:'模型原始数据档案暂未载入。'}横轴按各指标自己的观测期定位，悬停可看原值和档案版本。</p><p>「Z叠加」按当前区间的均值和标准差缩放各指标，便于对照走势。「原值」按指标分行，显示各自的原始单位。两种模式均与上方曲线共用时间轴。</p>`);
  }else{
    $('guideButton').onclick=()=>openDialog('图表说明',`<p><strong>当前范围：</strong>${iso(state.from)} — ${iso(state.to)}。精确日期也可在日期控件及数据表中读取。</p><p><strong>显示方式：</strong>${state.mode==='tracks'?'原始单位，按指标分行，共用时间轴。':'Z分数叠加。每项指标按当前区间均值和标准差转换；纵轴标签显示Z分数，悬停框同时显示原值与图上Y值。缩放会重新计算。'}该图不是危机概率，也没有把各指标统一为“越高越危险”。</p><p><strong>交叉线：</strong>竖线定位查看日期或事件日期，横线对应各指标的图上Y值。圆点落在真实观测点上；日、周、月数据使用各自的数据期，未将周值或整月值当作事件当日值。每项指标的X数据期在悬停框内标明。</p><p><strong>背景标记：</strong>${D.shadingNote?esc(D.shadingNote):'淡色阴影为本地区衰退的事后认定区间（若有）。'}编号圆点是事件日期。滚轮可双向缩放，时间条可拖动，点击曲线或事件固定交叉线；“详情”查看来源，Esc或“取消固定”继续跟随鼠标。</p><p><strong>历史口径：</strong>${esc(D.identity)}，资料截止 ${D.asof}。最新值不是历史实时值；历史版本仅展示已核验的来源版本，不补用最新修订值。事件按日期、指标及明确的背景区间关联，同期变化不等于因果。数据发布与事后认定单独作为资料保留。</p><p><strong>当前范围：</strong>${Object.keys(D.series).length} 条本地区有效序列及部分核实事件。没有节点不代表没有事件。数据档案显示每条序列的实际末期、失败与更新记录。密码访问、后台自动采集已接入本地服务；全球目录与事件解释仍在扩充，概率已有美欧衰退与中国增长下行的历史研究，均未合格；中国当前概率因标签停更暂缺。本版按用户选择先在本机使用。</p>`);
  }
  $('closeDialog').onclick=()=>$('infoDialog').close();
  $('infoDialog').addEventListener('click',e=>{if(e.target===$('infoDialog')&&e.clientX<e.target.getBoundingClientRect().left)$('infoDialog').close();});
  function tableRows(){return state.ids.flatMap(id=>visibleRecords(id).map(p=>({id,p}))).sort((a,b)=>a.p.date.localeCompare(b.p.date)||a.id.localeCompare(b.id));}
  $('tableButton').onclick=()=>{
    const data=tableRows(),hasSurveys=state.ids.some(id=>['SLOOS调查轮次','BLS调查公布轮次'].includes(D.series[id].periodConvention)),hasSources=state.ids.some(id=>D.series[id].observationSources),hasStatuses=state.ids.some(id=>Object.values(D.series[id].observationSources||{}).some(s=>s.statisticalStatus));
    const readingNotes=state.ids.filter(id=>D.series[id].readingNote).map(id=>`<p class="source-detail"><strong>${esc(D.series[id].label)}：</strong>${esc(D.series[id].readingNote)}</p>`).join('');
    const notesBlock=readingNotes?`<details class="table-reading-notes"><summary>指标口径与来源说明 · ${state.ids.length} 项</summary>${readingNotes}</details>`:'';
    openDialog('当前图表的数据明细',`${notesBlock}<p>各行保留指标自己的频率和统计期。当前表格和导出均跟随图表范围，显示原始单位。${hasSurveys?'调查指标按来源公布轮次排列，不是完整季度；回顾期、调查期和报告日期见各行。报告日期不作当前修订数值首次公布日，未核实的日期留空。':hasStatuses?'来源状态保留估计、初步及断点标记；不是各期首次公布日。':hasSources?'数据库及年度表未重建各期首次发布日期，采集时间不是公布日。“此版发布”若有日期，只代表所用版本；累计同比不是单月同比。':''}</p><div class="table-tools"><span>${iso(state.from)} — ${iso(state.to)} · ${data.length} 条观测</span><button id="downloadCsv">导出 CSV</button></div><div class="data-table-wrap"><table><thead><tr><th>数据期</th><th>指标</th><th>原值</th><th>单位</th><th>频率</th>${hasSources?`<th>${hasSurveys?'时间口径 / 来源':hasStatuses?'来源状态 / 来源':'此版发布 / 来源'}</th>`:''}</tr></thead><tbody>${data.map(({id,p})=>{const source=D.series[id].observationSources?.[p.date];return `<tr><td>${period(id,p)}</td><td>${D.series[id].label}</td><td>${fmt(p.value,4)}</td><td>${D.series[id].unit}</td><td>${D.series[id].frequency}</td>${hasSources?`<td>${source?`<a href="${esc(source.url)}" target="_blank" rel="noreferrer">${esc(source.surveyRound||source.statisticalStatus?source.valueNote:source.publicationDate||'未核实')} ↗</a>`:'未取得'}</td>`:''}</tr>`;}).join('')}</tbody></table></div>`);
    $('downloadCsv').onclick=()=>{
      const quote=v=>'"'+String(v).replaceAll('"','""')+'"';
      const databaseSources=state.ids.some(id=>Object.values(D.series[id].observationSources||{}).some(s=>s.databaseSource));
      const csv='\ufeff'+[['数据期','指标','原值','单位','频率','数据版本','此版发布日期','来源','来源状态说明',...(databaseSources?['来源原数值','来源单位','换算规则','来源指标ID','来源目录ID']:[])],...data.map(({id,p})=>{const s=D.series[id],source=s.observationSources?.[p.date];return [period(id,p),s.label,p.value??'',s.unit,s.frequency,s.dataIdentity||D.identity,source?.publicationDate||'',source?.url||s.source,source?.valueNote||s.readingNote||'',...(databaseSources?[source?.sourceValue??'',source?.sourceUnit||'',source?.transform==='index_minus_100'?'来源原数值−100':source?.transform==='identity'?'原值':'',source?.indicatorId||'',source?.catalogId||'']:[])];})].map(r=>r.map(quote).join(',')).join('\r\n');
      const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`经济指标_${iso(state.from)}_${iso(state.to)}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
    };
  };
  let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{buildChart();if(state.eventId)selectEvent(state.eventId);},130);});
  renderChoices();buildChart();
  if(D.useRiskMonitor){
    const p=processed[monitorId]&&visibleRecords(monitorId).findLast(point=>Number.isFinite(point.value));
    if(p)renderDetail(monitorId,p);
    updateMonitorLegend();
  }else if(state.ids.length){const id=state.ids[0],p=nearest(id,stamp(D.region==='US'?'2008-09-19':D.asof));if(p)renderDetail(id,p);}
  window.TIMELINE_PREVIEW={chart,state,probability,riskRail,nearest,related,selectEvent,setRange,hoverPoint,openDialog};
  probability?.load();
})();
