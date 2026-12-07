(function(){
 'use strict';
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const num=n=>Number.isFinite(n)?n.toFixed(4):'—',pct=n=>Number.isFinite(n)?(n*100).toFixed(1)+'%':'—';
 window.usConstantMethodHtml=report=>{
  const r=report.constantHazard;if(!r)return '';
  return '<details class="probability-method" id="constantHazardMethod"><summary>简化候选：固定设定与分时期比较</summary><p class="availability-warning">本候选是在已经看过近期误报后设计的事后模型比较，没有新的未触碰验证样本。部分误差降低不等于预测已经可靠；当前未升级为默认模型。</p><p>原模型4个系数，候选2个：保留截距与月均利差，去除未来月份趋势及交互；约束利差斜率≤0。假设未来各月的条件危险率q相同，累计概率为 P(h)=1−(1−q)的h次方。6/12/24个月由同一个q计算，没有设置概率上限。等月危险率是本工具的候选假设，并非纽约联储模型复刻。</p><p>规则在首次运行前保存于 '+esc(r.protocol.fixedAt)+'；这不是外部公开预注册。与原单利差1.2配对 '+r.pairedOrigins+' / '+r.expectedOrigins+' 个信息起点，使用相同快照、完整24月训练窗口、24月标签缓冲、公告暂停和原30%提示线。</p>'+
   (report.current?'<div class="data-table-wrap"><table class="coverage-table"><thead><tr><th>当前窗口</th><th>简化候选</th><th>原单利差1.2</th></tr></thead><tbody>'+[6,12,24].map(h=>'<tr><td>'+h+'个月</td><td>'+pct(report.current.probabilities[h])+'</td><td>'+pct(r.originalCurrentProbabilities?.[h])+'</td></tr>').join('')+'</tbody></table></div>':'<p>该信息日期仍按原规则暂停估计，不填入旧值或0概率。</p>')+
   '<h3>预先固定的时期划分 · 已走完窗口</h3><p class="source-detail">含原报告较新标签，评分仍为暂定。Brier误差越小越好；月度窗口相互重叠。空样本保留为空，没有正例的时期不能评估危机命中率。完整原检验和逐次危机复盘仍在下方。</p><div class="data-table-wrap"><table class="coverage-table"><thead><tr><th>信息起点时期</th><th>窗口</th><th>起点 / 正例</th><th>候选误差↓</th><th>原1.2误差↓</th><th>恒定危险率误差↓</th><th>误报 / 提示</th><th>未提示 / 正例</th></tr></thead><tbody>'+r.periodComparison.flatMap(p=>[6,12,24].map(h=>{const m=p.metrics[h].candidate,c=p.metrics[h].control;return '<tr><td>'+esc(p.from.slice(0,7))+' — '+esc(p.to?.slice(0,7)||'本报告末期')+'</td><td>'+h+'个月</td><td>'+m.n+' / '+(m.positiveOrigins??'—')+'</td><td>'+num(m.brier)+'</td><td>'+num(c.brier)+'</td><td>'+num(m.baseBrier)+'</td><td>'+(m.falseAlertOrigins??'—')+' / '+(m.alertOrigins??'—')+'</td><td>'+(m.missedPositiveOrigins??'—')+' / '+(m.positiveOrigins??'—')+'</td></tr>';})).join('')+'</tbody></table></div><div class="status-toolbar"><button id="downloadConstantProtocol">下载固定规则</button><button id="downloadConstantPeriods">导出分时期比较</button></div><p class="source-detail">原模型指纹 '+esc(r.originalModelHash)+'<br>候选规则指纹 '+esc(r.protocolHash)+'。原模型与旧报告保留，后台六小时检查新数据时分别留档。</p></details>';
 };
 window.bindUSConstantMethod=({report,download})=>{
  const r=report.constantHazard;if(!r)return;
  document.getElementById('downloadConstantProtocol').onclick=()=>download(JSON.stringify({protocol:r.protocol,protocolHash:r.protocolHash,reportHash:report.modelHash,originalModelHash:r.originalModelHash,newUntouchedValidation:false},null,2),'application/json','美国简化候选_固定规则.json');
  document.getElementById('downloadConstantPeriods').onclick=()=>{
   const rows=[['候选报告指纹','原模型指纹','规则指纹','信息日期','起点时期开始','起点时期结束','窗口月数','样本数','正例起点','候选Brier','原模型Brier','恒定危险率Brier','提示数','误报数','未提示正例','标签暂定','验证身份'],...r.periodComparison.flatMap(p=>[6,12,24].map(h=>{const m=p.metrics[h].candidate,c=p.metrics[h].control;return[report.modelHash,r.originalModelHash,r.protocolHash,report.asof,p.from,p.to,h,m.n,m.positiveOrigins,m.brier,c.brier,m.baseBrier,m.alertOrigins,m.falseAlertOrigins,m.missedPositiveOrigins,true,'已见历史上的事后比较；不是新独立验证'];}))],quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';download('\ufeff'+rows.map(row=>row.map(quote).join(',')).join('\r\n'),'text/csv;charset=utf-8','美国简化候选_分时期比较.csv');
  };
 };
})();
