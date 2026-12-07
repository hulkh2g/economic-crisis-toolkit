(function(){
 'use strict';
 const day=86400000,horizons=[6,12,24],colors=['#329681','#5a83cd','#dc754f'],inputColors=['#6c78ae','#bc8650','#629ba6'];
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const number=n=>Number.isFinite(n)?n.toFixed(3):'—',percent=n=>Number.isFinite(n)?(n*100).toFixed(2)+'%':'暂停估计';
 const stamp=s=>Date.parse(s),date=t=>new Date(t).toISOString().slice(0,10);
 function anchor(period){
  const q=/^(\d{4})-Q([1-4])$/.exec(period||'');
  if(q)return Date.UTC(+q[1],(+q[2]-1)*3+1,15);
  return /^\d{4}-\d{2}(?:-\d{2})?$/.test(period||'')?Date.parse(period.slice(0,7)+'-15T00:00:00Z'):NaN;
 }
 function rows(report){return [...(report.curve||report.forecasts||[])].sort((a,b)=>stamp(a.date)-stamp(b.date));}
 function atOrBefore(points,time){let lo=0,hi=points.length;while(lo<hi){const mid=(lo+hi)>>1;if(stamp(points[mid].date)<=time)lo=mid+1;else hi=mid;}return lo?points[lo-1]:null;}
 function inputs(report,points){
  return (report.spec.features||[]).map((f,i)=>{
   const data=[];let gap=false,lastInput=null;
   for(const p of points){const x=anchor(p.featurePeriod),y=p.values?.[i];if(!Number.isFinite(x)||!Number.isFinite(y)){gap=true;continue;}
    const interval=/Q/.test(p.featurePeriod)?100*day:35*day;
    if((gap||lastInput!==null&&x-lastInput>interval)&&data.length)data.push({value:[x-1,null]});gap=false;lastInput=x;
    data.push({value:[x,y],informationDate:p.date,featurePeriod:p.featurePeriod,inputVintageDate:p.inputVintageDate||null});
   }
   return {...f,color:inputColors[i%inputColors.length],data};
  });
 }
 window.PROBABILITY_TRACE={anchor,rows,atOrBefore,inputs};
 window.createProbabilityTimeline=function({report,archive,mode,quarterly,events,api}){
  const stage=document.getElementById('probabilityStage'),element=document.getElementById('probabilityChart'),inputElement=document.getElementById('probabilityInputs'),detail=document.getElementById('probabilityTraceDetail'),toolbar=document.getElementById('probabilityTraceTools');
  const chart=echarts.init(element),simulation=mode==='simulation',points=simulation?rows(report):archive.filter(r=>r.codeHash===report.codeHash).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).map(r=>({...r,date:r.createdAt})),features=simulation?inputs(report,points):[];
  const hasInputs=features.some(f=>f.data.length),inputChart=hasInputs?echarts.init(inputElement):null,inspector=window.createChartInspector(stage),vintage=Boolean(report.inputArchive);
  window.PROBABILITY_CHART=chart;window.PROBABILITY_INPUT_CHART=inputChart;
  inputElement.hidden=!hasInputs;
  let alive=true,locked=false,selection=null,fetchId=0,syncing=false,selectedRisk={},guidesVisible=false;
  const savedReports=new Map(),ticks=points.map(p=>stamp(p.date)),extent=ticks.length?[Math.min(...ticks),Math.max(...ticks)]:[stamp(report.asof)-day,stamp(report.asof)];
  for(const f of features)for(const p of f.data)extent[0]=Math.min(extent[0],p.value[0]);
  const min=extent[0]-(simulation?0:day),max=extent[1]+(simulation?0:day),initialStart=simulation?Math.max(min,Math.min(stamp('1995-01-01'),max-day)):min;
  let zoom={startValue:initialStart,endValue:max};
  const names=horizons.map(h=>quarterly?h/3+'季度':h+'个月');
  const availableEvents=events.filter(e=>stamp(e.date)<=stamp(report.asof)).sort((a,b)=>a.date.localeCompare(b.date));
  toolbar.innerHTML=`<label>日期<input id="probabilityTraceDate" type="date" min="${date(min)}" max="${date(max)}" value="${report.asof}"></label>${simulation?`<label>事件<select id="probabilityTraceEvent"><option value="">选择历史事件…</option>${availableEvents.map(e=>`<option value="${esc(e.id)}">${esc(e.date)} · ${esc(e.short||e.title)} · ${esc(e.kind)}</option>`).join('')}</select></label>`:''}<button id="probabilityTraceReset" type="button">全部时间</button><button id="probabilityTraceRelease" type="button" hidden>取消固定</button>`;
  const dateInput=document.getElementById('probabilityTraceDate'),eventInput=document.getElementById('probabilityTraceEvent'),release=document.getElementById('probabilityTraceRelease');
  const timeAxis=()=>({type:'time',min,max,splitNumber:simulation?5:3,axisLabel:{hideOverlap:true,formatter:simulation?{year:'{yyyy}',month:'{yyyy}-{MM}',day:'{MM}-{dd}',hour:'{MM}-{dd}',minute:'{HH}:{mm}',second:'{HH}:{mm}:{ss}'}:'{MM}-{dd}\n{HH}:{mm}'},axisLine:{lineStyle:{color:'#dce3eb'}},axisTick:{show:false}});
  chart.setOption({animation:false,useUTC:true,grid:{left:58,right:16,top:36,bottom:70},legend:{top:2,data:names},tooltip:{show:false},xAxis:timeAxis(),yAxis:{type:'value',min:0,max:100,axisLabel:{formatter:'{value}%'},splitLine:{lineStyle:{color:'#edf0f5'}}},dataZoom:[{type:'inside',filterMode:'none',...zoom},{type:'slider',bottom:12,height:18,filterMode:'none',...zoom}],series:horizons.map((h,i)=>({name:names[i],type:'line',connectNulls:false,showSymbol:!simulation,symbolSize:7,lineStyle:{width:1.8},color:colors[i],data:points.map(f=>[f.date,Number.isFinite(f.probabilities?.[h])?f.probabilities[h]*100:null])}))});
  function plotInputs(){
   if(!inputChart)return;
   const height=features.length*144+38;inputElement.style.height=height+'px';inputChart.resize();
   inputChart.setOption({animation:false,useUTC:true,grid:features.map((f,i)=>({left:58,right:16,top:i*144+28,height:103})),title:features.map((f,i)=>({text:f.label+' · '+f.unit,left:60,top:i*144+5,textStyle:{fontSize:10,fontWeight:400,color:f.color}})),tooltip:{show:false},xAxis:features.map((f,i)=>({...timeAxis(),gridIndex:i,axisLabel:{...timeAxis().axisLabel,show:i===features.length-1}})),yAxis:features.map((f,i)=>({type:'value',gridIndex:i,scale:true,splitNumber:3,axisLabel:{fontSize:9,hideOverlap:true,formatter:v=>Number(v).toFixed(Math.abs(v)<10?2:1)},splitLine:{lineStyle:{color:'#edf0f5'}}})),dataZoom:[{type:'inside',xAxisIndex:features.map((_,i)=>i),filterMode:'filter',...zoom}],series:features.map((f,i)=>({name:f.label,type:vintage?'scatter':'line',xAxisIndex:i,yAxisIndex:i,connectNulls:false,showSymbol:vintage,symbolSize:vintage?4:5,lineStyle:{width:1.5},color:f.color,data:f.data}))});
  }
  plotInputs();
  function geometry(){
   const top=element.getBoundingClientRect().top-stage.getBoundingClientRect().top,inputTop=inputElement.getBoundingClientRect().top-stage.getBoundingClientRect().top;
   return {width:stage.clientWidth,height:stage.clientHeight,left:58,right:16,rows:[{top:top+36,bottom:top+element.clientHeight-70},...features.map((_,i)=>({top:inputTop+i*144+28,bottom:inputTop+i*144+131}))]};
  }
  function point(id,row,label,color,unit,value,sourceDate,x,period,sourceChart,index,g){
   const xy=Number.isFinite(value)&&Number.isFinite(x)?sourceChart.convertToPixel({xAxisIndex:index,yAxisIndex:index},[x,value]):[NaN,NaN],y=xy[1]+(row?inputElement:element).getBoundingClientRect().top-stage.getBoundingClientRect().top;
   return {id,row,label,color,unit,value:Number.isFinite(value)?value:null,plotY:value,recordDate:sourceDate||'',period:period||'本报告该起点未提供输入',x:xy[0],y,visible:Number.isFinite(value)&&xy[0]>=g.left-.5&&xy[0]<=g.width-g.right+.5&&y>=g.rows[row].top-.5&&y<=g.rows[row].bottom+.5};
  }
  function draw(){
   if(!selection||!alive)return;
   const {time,row,event}=selection,g=geometry(),cursorX=chart.convertToPixel({xAxisIndex:0},time),inspected=[];
   horizons.forEach((h,i)=>{if(selectedRisk[names[i]]===false)return;const p=point('risk'+h,0,names[i]+'研究估计',colors[i],'%',Number.isFinite(row?.probabilities?.[h])?row.probabilities[h]*100:null,row?.date,stamp(row?.date),row?.date,chart,0,g);p.formattedValue=percent(row?.probabilities?.[h]);p.axisLabel=p.formattedValue;p.missingNote=row?.explanation||'此信息点没有研究估计';inspected.push(p);});
   if(inputChart)features.forEach((f,i)=>{const p=point(f.id,i+1,f.label,f.color,f.unit,row?.values?.[i],row?.featurePeriod,anchor(row?.featurePeriod),row?.featurePeriod,inputChart,i,g);if(p.value===null){p.formattedValue='本报告未提供';p.missingNote='不从其他报告或主图补值';}p.valueNote=vintage?'该信息点自身版本'+(row?.inputVintageDate?' · '+row.inputVintageDate:''):'统计期坐标；不是当日值或已核实发布日期';inspected.push(p);});
   inspector.render({geometry:g,points:inspected,mode:'tracks',activeId:'risk12',locked,event,time,timeLabel:simulation?date(time):new Date(time).toISOString().replace('T',' ').slice(0,19)+' UTC',timeTitle:simulation?'查看日期':'生成时间',cursorX,events:[],eventNote:event?'时间对照不代表该事件造成模型变化。':row?.explanation||'概率按信息日期，输入按所属统计期定位。',footerLabel:locked?'已固定 · 取消固定可继续移动':'点击固定 · 下方查看输入及来源',anchor:{x:cursorX,y:g.rows[0].top+20}});
   trace.state={time,row,event,locked,points:inspected,zoom:{...zoom}};
   if(!guidesVisible)inspector.clear();
  }
  function sourceList(r,row,feature){
   const sources=row?.inputSources?.length?row.inputSources:(r.sources||[]).filter(s=>s.id===feature.sourceId||s.id===feature.id);
   return sources.length?sources.map(s=>`${s.sourceUrl?`<a href="${esc(s.sourceUrl)}" target="_blank" rel="noreferrer">${esc(s.id)}</a>`:esc(s.id)}${s.snapshotId!==undefined&&s.snapshotId!==null?' · 快照 '+esc(s.snapshotId):''}${s.vintageDate?' · 版本 '+esc(s.vintageDate):''}`).join('<br>'):'来源映射未记录；请查该份完整报告';
  }
  function table(r,row){
   const fs=r.spec.features||[];
   if(!fs.length)return '<p class="source-detail">此旧版报告未提供结构化输入，不推算或补用新版输入。</p>';
   if(!row?.values?.some(Number.isFinite))return '<p class="source-detail">本报告该起点未提供或未使用输入；不代表原始来源一定没有数据，不用主图最新值补齐。</p>';
   return `<div class="data-table-wrap"><table class="coverage-table probability-input-table"><thead><tr><th>模型输入</th><th>数据期 / 数值</th><th>该报告来源</th></tr></thead><tbody>${fs.map((f,i)=>`<tr><td>${esc(f.label)}</td><td>${esc(row.featurePeriod||'未记录')}<br>${number(row.values?.[i])} ${esc(f.unit)}</td><td>${sourceList(r,row,f)}</td></tr>`).join('')}</tbody></table></div>${row.labelSource?`<p class="source-detail" id="probabilityLabelSource">训练标签版本 ${esc(row.labelSource.vintageDate)}；该版本最后统计月 ${esc(row.labelSource.lastPeriod.slice(0,7))} · <a href="/api/raw?snapshot=${row.labelSource.snapshotId}">下载该点训练标签原文</a>。公告日与来源修订日分别处理。</p>`:''}${row.inputVintageDate?`<p class="source-detail">输入版本 ${esc(row.inputVintageDate)}；同一统计期在不同信息日的版本分别保留，散点不连接成单一修订曲线。</p>`:'<p class="source-detail">最新修订输入与固定滞后；这些数据不证明当年该日已经可见。</p>'}`;
  }
  function describe(r,row,isSaved=false){
   const previous=row&&atOrBefore(points,stamp(row.date)-1),deltas=previous&&horizons.map(h=>Number.isFinite(row.probabilities?.[h])&&Number.isFinite(previous.probabilities?.[h])?`${names[horizons.indexOf(h)]} ${row.probabilities[h]-previous.probabilities[h]>=0?'+':''}${((row.probabilities[h]-previous.probabilities[h])*100).toFixed(2)}个百分点`:null).filter(Boolean),event=selection.event;
   detail.innerHTML=`<p class="probability-point-title">${event?`事件 ${esc(event.date)} · ${esc(event.title)}<br>`:''}${isSaved?'本机生成时间 '+esc(selection.row.date)+'<br>':''}研究信息日期：${esc(row?.date||'此日期及此前没有本报告研究点')}${locked?' · 已固定':''}</p>${row?`<p class="source-detail">${horizons.map((h,i)=>names[i]+' '+percent(row.probabilities?.[h])).join(' · ')}${row.explanation?'<br>'+esc(row.explanation):''}</p>`:''}${!isSaved&&deltas?.length?`<p class="source-detail">相对前一研究点 ${esc(previous.date)}：${esc(deltas.join(' · '))}${row.fitMonth!==previous.fitMonth||row.fitQuarter!==previous.fitQuarter?'；跨越模型重估期':''}。这是估计差值，未逐点分解指标贡献或事件净影响。</p>`:''}${table(r,row)}${isSaved?`<p class="source-detail">输入读取自所选原报告 ${esc(selection.row.hash)}，信息日期 ${esc(r.asof)}；未借用当前报告。</p>`:''}${event?`<div class="probability-event-context"><p>${esc(event.kind)} · ${esc(event.fact)}</p><p class="source-detail">${esc(window.EVENT_EVIDENCE?.sourceTiming(event)||'资料首次发布日期请核对原文。')}<br>事件用于时间对照，不能据此认定概率或指标的因果关系。</p><a href="${esc(event.source)}" target="_blank" rel="noreferrer">${esc(event.sourceName)} ↗</a></div>`:''}`;
  }
  async function showDetails(){
   const id=++fetchId,row=selection.row;
   if(simulation){describe(report,row);return;}
   if(!row){detail.innerHTML='<p class="source-detail">该时间及此前没有本机实际留档。</p>';return;}
   detail.innerHTML='<p class="source-detail">读取所选留档的原报告输入…</p>';
   try{let saved=savedReports.get(row.hash);if(!saved){saved=await api('/api/model-report?hash='+encodeURIComponent(row.hash));savedReports.set(row.hash,saved);}if(!alive||fetchId!==id)return;const origin=rows(saved).find(p=>p.date===saved.asof);describe(saved,origin,true);}
   catch(error){if(alive&&fetchId===id)detail.textContent='该份原报告未读取成功：'+error.message+'；未用当前输入替代。';}
  }
  function set(time,event=null,pin=false){
   if(!Number.isFinite(time))return;
   guidesVisible=true;locked=pin;selection={time,row:atOrBefore(points,time),event};release.hidden=!locked;dateInput.value=date(time);if(eventInput)eventInput.value=event?.id||'';draw();showDetails();
  }
  function moveTo(time,event=null){
   const current=chart.getOption().dataZoom[0],visibleMin=current.startValue??min,visibleMax=current.endValue??max;
   if(event||time<visibleMin||time>visibleMax)applyZoom({startValue:Math.max(min,time-365*day),endValue:Math.min(max,time+365*day)});
   set(time,event,true);
  }
  function applyZoom(next){zoom=next;syncing=true;chart.dispatchAction({type:'dataZoom',...zoom});inputChart?.dispatchAction({type:'dataZoom',...zoom});syncing=false;draw();}
  const handlers=[];
  function syncedZoom(source,target){if(syncing)return;const z=source.getOption().dataZoom[0];zoom={start:z.start,end:z.end};syncing=true;target?.dispatchAction({type:'dataZoom',...zoom});syncing=false;draw();}
  chart.on('datazoom',()=>syncedZoom(chart,inputChart));inputChart?.on('datazoom',()=>syncedZoom(inputChart,chart));
  for(const c of [chart,inputChart].filter(Boolean)){
   const pointer=e=>{const xy=[e.offsetX,e.offsetY],g=c===chart?{top:36,bottom:element.clientHeight-70}:{top:28,bottom:inputElement.clientHeight-10};if(locked||xy[0]<58||xy[0]>c.getWidth()-16||xy[1]<g.top||xy[1]>g.bottom)return;const t=c.convertFromPixel({xAxisIndex:0},xy[0]);set(Math.round(t));};
   const click=e=>{if(locked)return;pointer(e);if(selection){locked=true;release.hidden=false;draw();showDetails();}};
   c.getZr().on('mousemove',pointer);c.getZr().on('click',click);handlers.push(()=>{c.getZr().off('mousemove',pointer);c.getZr().off('click',click);});
  }
  chart.on('legendselectchanged',e=>{selectedRisk=e.selected;draw();});
  dateInput.onchange=()=>{if(dateInput.value&&dateInput.checkValidity())moveTo(simulation?stamp(dateInput.value):Math.min(max,stamp(dateInput.value)+day-1));};
  if(eventInput)eventInput.onchange=()=>{const event=availableEvents.find(e=>e.id===eventInput.value);if(event)moveTo(stamp(event.date),event);};
  release.onclick=()=>{locked=false;release.hidden=true;draw();showDetails();};
  document.getElementById('probabilityTraceReset').onclick=()=>applyZoom({startValue:min,endValue:max});
  const trace={chart,inputChart,state:null,select:moveTo,dispose:()=>{alive=false;++fetchId;observer.disconnect();handlers.forEach(f=>f());inspector.clear();chart.dispose();inputChart?.dispose();if(window.PROBABILITY_CHART===chart)window.PROBABILITY_CHART=null;if(window.PROBABILITY_INPUT_CHART===inputChart)window.PROBABILITY_INPUT_CHART=null;if(window.PROBABILITY_TIMELINE===trace)window.PROBABILITY_TIMELINE=null;}};
  const observer=new ResizeObserver(()=>{chart.resize();inputChart?.resize();draw();});observer.observe(stage);
  window.PROBABILITY_TIMELINE=trace;
  set(points.length?stamp(points.at(-1).date):stamp(report.asof));
  guidesVisible=false;inspector.clear();
  return trace;
 };
})();
