(() => {
 'use strict';
 const nativeFetch=window.fetch.bind(window),nativeOpen=window.open.bind(window);
 const root=new URL('../',document.currentScript.src);
 const cache=new Map();let manifest;
 const ready=nativeFetch(new URL('snapshots/manifest.json',root)).then(async response=>{
  if(!response.ok)throw Error('展示数据索引未能载入');
  manifest=await response.json();window.READ_ONLY_SNAPSHOT=manifest;return manifest;
 });
 const copy=value=>structuredClone(value);
 function keyOf(value){const url=new URL(value,location.href);for(const field of ['asof','download','view'])url.searchParams.delete(field);url.searchParams.sort();return url.pathname+(url.searchParams.size?'?'+url.searchParams:'');}
 async function load(descriptor){
  if(!descriptor)throw Error('本次只读快照没有这项结果');
  if(!cache.has(descriptor.file))cache.set(descriptor.file,(async()=>{
   const encoded=(await import(new URL(descriptor.file,root).href)).default;
   const bytes=Uint8Array.from(atob(encoded),character=>character.charCodeAt(0));
   if(typeof DecompressionStream==='undefined')throw Error('请使用支持压缩数据读取的现代浏览器，例如 Chrome 或 Edge');
   return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  })());
  return cache.get(descriptor.file);
 }
 async function model(kind){const data=await ready;const hash=data.modelKinds[kind];if(!hash)return {available:false,reasons:['本次只读快照没有该模型的已保存结果']};return {available:true,...await load(data.reports[hash])};}
 function summaries(report,country){
  const own=country?report.countries?.find(item=>item.code===country):null;
  if(country&&!own)return [];
  const current=own?.current||report.current,state=own?.current||report.state;
  const purpose=report.recordPurpose||'current_research';if(purpose!=='current_research')return [];
  return [{hash:report.modelHash,asof:report.asof,createdAt:report.createdAt,purpose,modelId:report.spec.id,...(country?{country}:{}),probabilities:current?.probabilities||null,featurePeriod:current?.featurePeriod||current?.inputPeriod||null,status:current?.probabilities?report.release.status:'withheld',state:state||null,identity:'已保存的研究结果快照；展示版不重新计算',codeHash:report.codeHash,sources:(report.sources||[]).map(item=>({id:item.id,dataHash:item.dataHash}))}];
 }
 function stripModels(models,fields){return (models||[]).map(value=>{const row={...value,modelAvailable:Boolean(value.model)};for(const key of fields)delete row[key];return row;});}
 async function resolveApi(value){
  const data=await ready,url=new URL(value,location.href),path=url.pathname,query=url.searchParams;
  const asof=query.get('asof');
  if(asof&&asof!==data.snapshotDate)throw Error('这是 '+data.snapshotDate+' 的只读快照，不查询或计算其他信息日期');
  if(path==='/api/session')return {csrf:'read-only',expiresAt:null,passwordRequired:false};
  if(path==='/api/vintages')return [];
  if(path==='/api/model-report'){const descriptor=data.reports[query.get('hash')];return copy(await load(descriptor));}
  if(path==='/api/model')return model(query.get('model')||(query.get('region')==='CN'?'chinagrowth':query.get('region')==='EA'?'euroquarterly':'baseline'));
  if(path==='/api/model-history'||path==='/api/currency-history'||path==='/api/banking-history'||path==='/api/sovereign-annual-history'){
   const kind=path==='/api/sovereign-annual-history'?'sovereign':query.get('model')||(path==='/api/currency-history'?'currency':path==='/api/banking-history'?'bankgap':'baseline');
   const report=await model(kind);return report.available?summaries(report,query.get('country')):[];
  }
  if(path==='/api/currency-research'||path==='/api/bank-credit-research'||path==='/api/bank-credit-property-research'){
   const kind=path==='/api/currency-research'?(query.get('model')||'currency'):path==='/api/bank-credit-research'?'bankcredit':'bankcreditproperty';
   const report=await model(kind);if(!report.available||query.get('download')==='1')return report;
   const code=query.get('country')||(path==='/api/currency-research'?'TR':'US'),country=report.countries?.find(item=>item.code===code);
   if(!country)throw Error('该经济体没有保存在本次模型结果中');
   const {countries,models,...metadata}=report;
   return {...metadata,countries:countries.map(item=>{const row={...item};delete row.curve;if(kind==='bankcreditproperty')delete row.rawInputs;return row;}),models:stripModels(models,['model','control','timeControl','propertyControl','constant']),country};
  }
  if(path==='/api/banking-research')return model(query.get('model')||'bankgap');
  if(path==='/api/jst-warning'){
   const report=await model('jstwarning');if(!report.available||query.get('download')==='1')return report;
   const country=query.get('country')||'US';
   return {...report,variants:(report.variants||[]).map(variant=>({...variant,countries:undefined,country:variant.countries?.find(item=>item.code===country),models:stripModels(variant.models,['model','controls'])}))};
  }
  if(path==='/api/chart'){
   const chart=copy(await load(data.routes['/api/chart?region='+(query.get('region')||'US')]));
   if(query.get('from')&&query.get('to'))chart.viewRange=[query.get('from'),query.get('to')];return chart;
  }
  if(path==='/api/crises'){
   const result=copy(await load(data.routes['/api/crises?from=1800&to=2026']));
   const from=Number(query.get('from')||1995),to=Number(query.get('to')||data.snapshotDate.slice(0,4)),type=query.get('type')||'',term=(query.get('search')||'').trim().toLowerCase();
   result.records=result.records.filter(row=>row.startYear<=to&&(row.onsetOnly?row.startYear:row.endYear||2026)>=from&&(!type||row.type===type)&&(!term||(row.country+' '+row.countryZh+' '+row.startYear+' '+(row.startPeriod||'')).toLowerCase().includes(term)));
   result.evidenceCoverage={...result.evidenceCoverage,totalRecords:result.records.length,linkedRecords:result.records.filter(row=>row.evidence?.eventCount).length};return result;
  }
  if(path==='/api/systemic-warning-record'){const records=await load(data.routes['/api/systemic-warning']);if(records.latest?.id===query.get('id'))return records.latest;throw Error('本次只读快照未附带这份单独记录');}
  if(path==='/api/us-model-sensitivity'||path==='/api/us-outcome-review')throw Error('只读展示版不执行重新拟合或额外计算，请在本机研究版操作');
  const exact=data.routes[keyOf(url)];if(exact)return copy(await load(exact));
  if(path==='/api/official-news'){
   const result=copy(await load(data.routes[path]));return result;
  }
  const base=data.routes[path];if(base)return copy(await load(base));
  if(data.sourceLinks[keyOf(url)])throw Error('原始资料留在本机归档；请使用页面的官方来源链接查看原文');
  throw Error('这项操作未包含在只读展示快照中');
 }
 window.fetch=async(input,options={})=>{
  const value=typeof input==='string'||input instanceof URL?String(input):input.url;
  const url=new URL(value,location.href);if(!url.pathname.startsWith('/api/'))return nativeFetch(input,options);
  const method=(options.method||(input instanceof Request?input.method:'GET')).toUpperCase();
  try{
   if(method!=='GET'&&method!=='HEAD')throw Error('只读展示版不能采集、更新或写入数据');
   return new Response(JSON.stringify(await resolveApi(url)),{status:200,headers:{'content-type':'application/json; charset=utf-8'}});
  }catch(error){return new Response(JSON.stringify({error:error.message,readOnly:true}),{status:400,headers:{'content-type':'application/json; charset=utf-8'}});}
 };
 const sourceLink=value=>{try{return manifest?.sourceLinks[keyOf(value)]||null;}catch{return null;}};
 window.open=(value,...args)=>{
  const target=sourceLink(value);if(target)return nativeOpen(target,...args);
  try{if(new URL(value,location.href).pathname.startsWith('/api/')){
   window.TIMELINE_PREVIEW?.openDialog('只读展示','<p>原始附件保留在本机归档。请使用页面中的官方来源链接查看原文；展示版不提供后台文件接口。</p>');return null;
  }}catch{}
  return nativeOpen(value,...args);
 };
 document.addEventListener('click',async event=>{
  const anchor=event.target.closest('a[href]');if(!anchor)return;
  const url=new URL(anchor.href,location.href);if(!url.pathname.startsWith('/api/'))return;
  event.preventDefault();
  const target=sourceLink(url);if(target){nativeOpen(target,'_blank','noopener,noreferrer');return;}
  try{const response=await window.fetch(url);if(!response.ok){const error=await response.json();throw Error(error.error);}const blob=await response.blob(),link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=anchor.download||'经济危机预测_快照.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);}catch(error){window.TIMELINE_PREVIEW?.openDialog('只读展示',`<p>${String(error.message).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}</p>`);}
 },true);
 const blockedIds=new Set(['refreshNow','collectModelVintages','openVintageArchiveButton','creditRefresh','creditSeed','annualRefresh','annualFirstRefresh','japanRefresh','thaiRefresh','fxRefresh','jstRefresh','bankRefresh','propertyRefresh','healthRefresh','officialNewsRefresh','cycleSourcesRefresh']);
 const writingText=/^(立即检查|开始采集|开始补齐|重新采集|更新数据|检查新数据|重新计算|获取其他日期|采集历史版本|刷新原始数据|保存新版本|核对最新来源)/;
 function markControls(){
  for(const option of document.querySelectorAll('option[value="__acquire__"]'))option.remove();
  for(const button of document.querySelectorAll('button')){
   if(blockedIds.has(button.id)||/(refresh|seed|collect|acquire)/i.test(button.id)||writingText.test(button.textContent.trim())){button.disabled=true;button.title='只读展示版不采集或重新计算；数据在本机更新后再发布';button.dataset.readOnlyDisabled='true';}
  }
 }
 document.addEventListener('DOMContentLoaded',async()=>{
  const data=await ready;
  const bar=document.createElement('header');bar.className='read-only-bar';
  bar.innerHTML='<strong>经济危机预测 <span>只读展示版</span></strong><small>数据快照 '+data.snapshotDate+' · 不自动更新</small>';
  document.body.prepend(bar);markControls();
  new MutationObserver(markControls).observe(document.body,{childList:true,subtree:true});
 });
 window.READ_ONLY_API={ready,resolve:resolveApi};
})();
