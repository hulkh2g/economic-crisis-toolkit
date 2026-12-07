(function(){
 'use strict';
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const pct=n=>Number.isFinite(n)?(n*100).toFixed(1)+'%':'—',num=n=>Number.isFinite(n)?n.toFixed(4):'—';
 window.usOutcomeReviewPanel=report=>report.spec.region==='US'&&!report.archivedOnly?'<details class="probability-method" id="usOutcomeReview"><summary>近期倒挂信号：检验截止与误报核查</summary><div id="usOutcomeReviewBody"><p>原检验另有24个月标签缓冲，近期已经走完的结果可能尚未纳入。展开后，按原报告保存的概率与周期标签补充核查。</p></div></details>':'';
 window.bindUSOutcomeReview=function({report,mode,api,download,isActive}){
  const panel=document.getElementById('usOutcomeReview'),body=document.getElementById('usOutcomeReviewBody');if(!panel||!body)return;
  const present=()=>isActive()&&body.isConnected;
  async function load(){
   if(body.dataset.loaded)return;body.dataset.loaded='loading';body.innerHTML='<p role="status">核对原报告、原周期标签及已走完的结果窗口…</p>';
   try{
    const result=await api('/api/us-outcome-review?hash='+encodeURIComponent(report.modelHash));if(!present())return;body.dataset.loaded='done';
    if(!result.available){body.innerHTML='<p class="availability-warning">'+esc(result.detail)+'</p><p>本次未补造评分或概率。</p>';return;}
    const scopes=[['original','原报告 · 保留24月缓冲'],['completedWithSavedLabels','所有已走完窗口 · 含暂定标签'],['addedAfterBuffer','原缓冲后新增部分 · 暂定'],['since2022','2022年起的已走完窗口 · 暂定']];
    const controlName=report.labelVintageCoverage?'同输入最新标签对照':report.constantHazard?'原单利差1.2':report.inputArchive?'最新修订输入对照':'同样本利差对照';
    body.innerHTML='<p class="availability-warning">较新的评分仍为暂定：原报告保存的近期0标签不等于NBER逐月正式确认经济扩张。没有正例的区间只能观察误报与误差，不能评判危机命中率。</p>'+
     '<p>信息日期 '+esc(result.asof)+'；保存的周期标签末月 '+esc(result.labelSource.lastPeriod.slice(0,7))+'。原检验的结果截止 '+esc(result.originalBufferedOutcomeCutoff)+'；补充核查的结果截止 '+esc(result.completeOutcomeCutoff)+'。每个预测窗口须完整走完，故可评分的信息起点比结果截止更早。</p>'+
     '<div class="data-table-wrap"><table class="coverage-table"><thead><tr><th>窗口</th><th>原检验最后信息点</th><th>补评最后信息点</th><th>原 / 补评Brier误差↓</th><th>补评恒定危险率误差↓</th></tr></thead><tbody>'+[6,12,24].map(h=>{const w=result.windows[h];return '<tr><td>'+h+'个月</td><td>'+esc(w.original.lastOrigin||'无')+'</td><td>'+esc(w.completedWithSavedLabels.lastOrigin||'无')+'</td><td>'+num(w.original.metrics.brier)+' / '+num(w.completedWithSavedLabels.metrics.brier)+'</td><td>'+num(w.completedWithSavedLabels.metrics.baseBrier)+'</td></tr>';}).join('')+'</tbody></table></div>'+
     '<p class="source-detail">Brier为概率与0/1结果的平方误差，越小越好；对照沿用原训练的恒定危险率。这里只重审原概率的后续结果，不重新拟合、不改30%提示阈值，不覆盖原检验分数。历史研究模拟也不等于当年实际发布的预测。</p>'+
     '<div class="probability-toolbar"><label>查看窗口<select id="outcomeReviewHorizon"><option value="6">6个月</option><option value="12">12个月</option><option value="24" selected>24个月</option></select></label></div><div id="outcomeReviewWindow"></div>'+
     '<p class="source-detail">原标签快照 '+result.labelSource.snapshotId+' · 获取时间 '+esc(result.labelSource.fetchedAt)+' · <a href="'+esc(result.labelSource.downloadUrl)+'">下载原标签文件</a> · <a href="'+esc(result.labelSource.sourceUrl)+'" target="_blank" rel="noreferrer">来源</a>。原报告 '+esc(result.reportHash.slice(0,16))+'…；核查 '+esc(result.reviewHash.slice(0,16))+'…</p>'+
     '<div class="status-toolbar"><button id="downloadOutcomeReviewJson">下载完整核查</button><button id="downloadOutcomeReviewCsv">导出近期逐月表格</button></div>';
    function renderWindow(){
     const h=Number(document.getElementById('outcomeReviewHorizon').value),w=result.windows[h],m=w.since2022.metrics;
     document.getElementById('outcomeReviewWindow').innerHTML='<div class="data-table-wrap"><table class="coverage-table"><thead><tr><th>评分范围 / 信息起点</th><th>起点数 / 正例</th><th>Brier误差↓</th>'+(w.original.metrics.control?'<th>'+controlName+'误差↓</th>':'')+'<th>恒定危险率误差↓</th><th>误报 / 提示起点</th></tr></thead><tbody>'+scopes.map(([key,label])=>{const s=w[key],v=s.metrics;return '<tr data-outcome-scope="'+key+'"><td>'+label+'<br>'+esc(s.firstOrigin||'无')+' — '+esc(s.lastOrigin||'无')+'</td><td>'+v.n+' / '+(v.positiveOrigins??'—')+'</td><td>'+num(v.brier)+'</td>'+(w.original.metrics.control?'<td>'+num(v.control?.brier)+'</td>':'')+'<td>'+num(v.baseBrier)+'</td><td>'+(v.falseAlertOrigins??'—')+' / '+(v.alertOrigins??'—')+'</td></tr>';}).join('')+'</tbody></table></div>'+
      '<p class="availability-warning">2022年起，'+h+'个月窗口可评分 '+m.n+' 个信息起点，其中 '+(m.positiveOrigins??0)+' 个正例；按30%线产生 '+(m.alertOrigins??0)+' 个提示，其中 '+(m.falseAlertOrigins??0)+' 个按保存标签暂记为误报。相邻重叠月份不是独立危机次数。未走完及缺标签的窗口保留为未评分，不计作未发生。</p>'+
      '<h3>2022年起的连续误报区间 · 暂定</h3>'+(w.since2022.falseAlertSpells.length?'<div class="data-table-wrap"><table class="coverage-table"><thead><tr><th>信息日期区间</th><th>连续月份数</th><th>最高估计</th></tr></thead><tbody>'+w.since2022.falseAlertSpells.map(s=>'<tr><td>'+esc(s.start)+' — '+esc(s.end)+'</td><td>'+s.origins+'</td><td>'+pct(s.peakProbability)+'</td></tr>').join('')+'</tbody></table></div>':'<p>该范围没有满足定义的连续误报；这不代表模型可靠。</p>')+
      '<h3>逐月原估计与后续结果</h3><p class="source-detail">利差按实际输入统计期显示，负数标为倒挂，不把月均值解释为某天读数。'+(mode==='simulation'?'可定位到上方原研究曲线查看概率和输入的XY坐标。':'当前为本机实际留档曲线；切回“历史研究模拟”后才能定位这些模拟信息点。')+'</p>'+
      '<div class="data-table-wrap"><table class="coverage-table"><thead><tr><th>信息日期 / 后续窗口</th><th>月均利差 / 输入期</th><th>原估计 / 恒定危险率</th>'+(w.original.metrics.control?'<th>'+controlName+'</th>':'')+'<th>按保存标签的结果 / 评分状态</th><th>原曲线</th></tr></thead><tbody>'+w.recentRows.map(r=>'<tr data-outcome-date="'+esc(r.date)+'"><td>'+esc(r.date)+'<br>'+esc(r.windowStart.slice(0,7))+' — '+esc(r.windowEnd.slice(0,7))+'</td><td>'+num(r.spread)+' 点'+(r.spreadInverted?' · 倒挂':'')+'<br>'+esc(r.featurePeriod?.slice(0,7)||'未保存')+'</td><td>'+pct(r.probability)+' / '+pct(r.baselineProbability)+'</td>'+(w.original.metrics.control?'<td>'+pct(r.controlProbability)+'</td>':'')+'<td>'+(r.outcome===null?'未评分':r.outcome===1?'出现新衰退起始':r.falseAlert?'暂记误报':'未出现新起始 · 未提示')+'<br>'+esc(r.reason)+'</td><td><button data-outcome-locate="'+esc(r.date)+'" '+(mode==='simulation'?'':'disabled')+'>定位</button></td></tr>').join('')+'</tbody></table></div>';
     document.querySelectorAll('[data-outcome-locate]').forEach(button=>button.onclick=()=>{if(mode!=='simulation'||!present())return;window.PROBABILITY_TIMELINE?.select(Date.parse(button.dataset.outcomeLocate+'T00:00:00Z'));document.getElementById('probabilityStage').scrollIntoView({block:'start'});});
    }
    renderWindow();document.getElementById('outcomeReviewHorizon').onchange=renderWindow;
    document.getElementById('downloadOutcomeReviewJson').onclick=()=>download(JSON.stringify(result,null,2),'application/json','美国概率_近期误报核查_'+result.asof+'.json');
    document.getElementById('downloadOutcomeReviewCsv').onclick=()=>{
     const head=['原报告指纹','核查指纹','方法','报告信息日期','标签快照','标签数据指纹','标签原文指纹','标签原文下载','原结果截止','补评结果截止','窗口月数','信息日期','窗口开始','窗口结束','输入统计期','月均利差','利差倒挂','原估计','原恒定危险率估计','同样本对照估计','提示阈值','达到提示线','结果','误报','评分状态','说明','身份','近期标签仍为暂定'];
     const rows=[head,...[6,12,24].flatMap(h=>result.windows[h].recentRows.map(r=>[result.reportHash,result.reviewHash,result.method.id,result.asof,result.labelSource.snapshotId,result.labelSource.dataHash,result.labelSource.rawHash,result.labelSource.downloadUrl,result.originalBufferedOutcomeCutoff,result.completeOutcomeCutoff,h,r.date,r.windowStart,r.windowEnd,r.featurePeriod,r.spread,r.spreadInverted,r.probability,r.baselineProbability,r.controlProbability,r.threshold,r.alert,r.outcome,r.falseAlert,r.status,r.reason,r.probabilityIdentity,true]))];
     const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';download('\ufeff'+rows.map(r=>r.map(quote).join(',')).join('\r\n'),'text/csv;charset=utf-8','美国概率_近期逐月核查_'+result.asof+'.csv');
    };
   }catch(error){if(present()){delete body.dataset.loaded;body.innerHTML='<p>'+esc(error.message)+'</p><p>可收起后重新展开。未补造评分。</p>';}}
  }
  panel.addEventListener('toggle',()=>{if(panel.open)load();});
 };
})();
