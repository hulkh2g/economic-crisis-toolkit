'use strict';
window.openVintageArchive=async function(app,api,metadata,session,region,currentDate=''){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const [status,dates]=await Promise.all([api('/api/status'),api('/api/vintages')]);
 const candidates=metadata.series.filter(s=>s.region===region&&s.vintageCandidate);
 const initialIds=new Set(window.TIMELINE_PREVIEW.state.ids);
 const go=date=>location.assign('/?'+new URLSearchParams({region,asof:date}));
 app.openDialog('历史数据版本',`
  <p>输入日期，获取当时发布的历史版本。仅采集来源支持的指标，不以最新修订值补齐缺口。</p>
  <form id="vintageForm">
   <div class="vintage-date-row"><label for="vintageDate">当时的日期</label><input id="vintageDate" type="date" min="1995-01-01" max="${esc(status.asof)}" value="${esc(currentDate||'2020-05-08')}" required><button type="submit" ${candidates.length?'':'disabled'}>获取历史版本</button></div>
   <fieldset class="vintage-picks"><legend>选择指标 · ${esc(metadata.regions.find(r=>r.id===region)?.label)}</legend>
    ${candidates.length?candidates.map(s=>`<label><input type="checkbox" name="vintageId" value="${esc(s.id)}" ${initialIds.has(s.id)?'checked':''}><span>${esc(s.label)}<small>${esc(s.id)}</small></span></label>`).join(''):'<p>该地区尚无支持历史版本获取的指标。</p>'}
   </fieldset>
   <p class="source-detail">每个指标的可回溯范围不同。来源拒绝、未建档或版本校验失败会单独记录；日、周、月、季的观察日期与实际发布日期仍需区分。</p>
  </form>
  <div id="vintageProgress" role="status" aria-live="polite"></div>
  <div id="vintageResults" class="data-table-wrap"></div>
  <h3>已保存日期</h3><p class="source-detail">以下为跨地区档案日期；各地区的指标可用性不同。</p>
  <div class="saved-vintages">${dates.length?dates.map(d=>`<button data-vintage="${esc(d)}">${esc(d)}</button>`).join(''):'尚无已保存历史版本'}</div>`);
 const form=document.getElementById('vintageForm'),progress=document.getElementById('vintageProgress'),results=document.getElementById('vintageResults');
 const names=new Map(metadata.series.map(s=>[s.id,s.label]));
 document.querySelectorAll('[data-vintage]').forEach(b=>b.onclick=()=>go(b.dataset.vintage));
 let active=true;const dialog=document.getElementById('infoDialog');dialog.addEventListener('close',()=>active=false,{once:true});
 const present=()=>active&&document.getElementById('vintageForm')===form;
 function showResults(rows){
  results.innerHTML=rows.length?`<table class="coverage-table"><thead><tr><th>指标</th><th>获取结果</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(names.get(r.id)||r.id)}</td><td>${esc(({updated:'已保存',unchanged:'已核对，内容相同',unsupported:'来源暂不支持',error:'未取得'})[r.status]||r.status)}${r.error||r.reason?`<br><span class="source-detail">${esc(r.error||r.reason)}</span>`:''}</td></tr>`).join('')}</tbody></table>`:'';
 }
 async function track(runId,date){
  if(!present())return;
  try{
   const latest=await api('/api/status');if(!present())return;
   const run=latest.runs.find(r=>r.id===runId),running=latest.job?.runId===runId;
   const rows=running?latest.job.results:(run?.summary||[]);showResults(rows);
   if(run&&run.status!=='running'){
    const saved=rows.filter(r=>['updated','unchanged'].includes(r.status)).length;
    progress.textContent=`本次已取得 ${saved} 项；${rows.filter(r=>r.status==='error').length} 项未取得。${run.status==='interrupted'?'上次采集中断，已保留有效数据。':''}`;
    form.querySelector('button').disabled=false;
    if(saved){const button=document.createElement('button');button.type='button';button.textContent='查看 '+date+' 的版本';button.id='viewAcquiredVintage';button.onclick=()=>go(date);progress.append(' ',button);}
   }else{
    progress.textContent=`后台获取中，已处理 ${rows.length} 项。关闭此窗口后继续；可在“数据 / 更新”查看记录。`;
    setTimeout(()=>track(runId,date),1600);
   }
  }catch(error){if(present()){progress.textContent='暂时无法读取进度：'+error.message+'。可重新打开此窗口查看。';form.querySelector('button').disabled=false;}}
 }
 form.onsubmit=async event=>{
  event.preventDefault();const date=document.getElementById('vintageDate').value,ids=[...form.querySelectorAll('[name="vintageId"]:checked')].map(el=>el.value);
  if(!ids.length){progress.textContent='请至少选择一个指标。';return;}
  form.querySelector('button').disabled=true;progress.textContent='正在提交…';results.innerHTML='';
  try{const started=await api('/api/refresh',{method:'POST',headers:{'Content-Type':'application/json','x-csrf-token':session.csrf},body:JSON.stringify({asof:date,ids})});if(present())await track(started.runId,date);}
  catch(error){if(present()){progress.textContent=error.message;form.querySelector('button').disabled=false;}}
 };
 if(status.job?.asof&&status.job.ids.some(id=>candidates.some(s=>s.id===id))){form.querySelector('button').disabled=true;await track(status.job.runId,status.job.asof);}
};
