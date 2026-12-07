import{validDate,validateRecords}from'./csv.mjs';
import{nbsDatabaseDefinitions}from'./nbs-database-catalog.mjs';
import{createNbsPublicClient,NBS_DATABASE_BASE}from'./nbs-public-client.mjs';

export const NBS_DATABASE_FORMAT='nbs-public-database-archive-1';
const tidy=s=>String(s??'').replace(/\s+/g,'').replaceAll('（','(').replaceAll('）',')');
const metadataFields=['_id','catalogid','i_showname','du_name','ek','dp'];
const sourceMetadata=m=>Object.fromEntries([...metadataFields,'num_accuracy_value','i_annotation','daterange_sdate','daterange_edate'].map(k=>[k,m[k]??null]));
function checkMetadata(actual,reference){
 const expected={_id:reference.indicatorId,catalogid:reference.catalogId,i_showname:reference.name,du_name:reference.unit,ek:reference.ek,dp:reference.dp};
 if(!actual||metadataFields.some(k=>tidy(actual[k])!==tidy(expected[k])))throw Error('统计局指标身份、单位或口径发生变化：'+reference.name);
}
export function nbsDatabasePeriod(code,frequency){
 const suffix=frequency==='Q'?'SS':'MM',match=new RegExp('^(\\d{4})(\\d{2})'+suffix+'$').exec(code||'');
 if(!match)throw Error('统计局数据频率/期间编码不符');
 const year=Number(match[1]),n=Number(match[2]),month=frequency==='Q'?(n-1)*3+1:n;
 if(n<1||n>(frequency==='Q'?4:12)||year<1900||year>2100)throw Error('统计局数据期间无效');
 return year+'-'+String(month).padStart(2,'0')+'-01';
}
export function nbsDatabaseQuery(group,through){
 if(!validDate(through))throw Error('统计局查询截止日无效');
 const end=new Date(through+'T00:00:00Z');end.setUTCDate(1);end.setUTCMonth(end.getUTCMonth()-1);
 const lastMonth=end.getUTCFullYear()+String(end.getUTCMonth()+1).padStart(2,'0');
 const q=Math.floor(Number(through.slice(5,7))-1)/3,lastCompleteQuarter=Math.floor(q),quarterYear=lastCompleteQuarter?Number(through.slice(0,4)):Number(through.slice(0,4))-1,quarter=lastCompleteQuarter||4;
 const rootId=nbsDatabaseDefinitions.roots[group.frequency];
 return{cid:group.catalogId,indicatorIds:[...new Set(group.references.map(r=>r.indicatorId))],daCatalogId:'',das:[{text:'全国',value:'000000000000'}],showType:'1',dts:[group.frequency==='Q'?'199501SS-'+quarterYear+String(quarter).padStart(2,'0')+'SS':'199501MM-'+lastMonth+'MM'],rootId};
}
export function nbsDatabaseGroups(series=nbsDatabaseDefinitions.series){
 const groups=new Map();for(const s of series)for(const r of s.references){if(!groups.has(r.catalogId))groups.set(r.catalogId,{catalogId:r.catalogId,frequency:s.frequency,references:[]});const group=groups.get(r.catalogId);if(group.frequency!==s.frequency)throw Error('统计局目录混合数据频率');if(!group.references.some(v=>v.indicatorId===r.indicatorId))group.references.push(r);}
 return groups;
}
function numeric(value){if(value===null||value===undefined||value===''||value==='.'||value==='…'||value==='—')return null;if(typeof value==='number'){if(!Number.isFinite(value))throw Error('统计局数值无效');return value;}if(!/^[+-]?\d+(?:\.\d+)?$/.test(value))throw Error('统计局数值格式变化');return Number(value);}
function parsedResponse(source){let value;try{value=JSON.parse(source.raw);}catch{throw Error('统计局原始响应无法解析');}if(value.success!==true||!Array.isArray(value.data))throw Error('统计局原始查询未成功');return value.data;}
function pointSource(series,reference,date,metadata,source){
 const year=date.slice(0,4),month=Number(date.slice(5,7)),quarter=Math.floor((month-1)/3)+1,end=new Date(Date.UTC(Number(year),series.frequency==='Q'?quarter*3:month,0)).toISOString().slice(0,10),changes=series.breaks||[],combined=series.id==='CN_DB_SERVICE_YOY'&&month===2,cumulative=series.cumulative||combined;
 return{databaseSource:true,url:NBS_DATABASE_BASE+'/page.html#/pc/national/'+(series.frequency==='Q'?'quarterData':'monthData'),title:reference.name.trim(),publicationDate:null,periodStart:cumulative?year+'-01-01':date,periodEnd:end,periodLabel:series.frequency==='Q'?year+' 年 第 '+quarter+' 季度':cumulative?year+' 年 1—'+month+' 月累计':year+' 年 '+month+' 月',valueType:combined?'1—2月合并同比；不是2月单月同比':series.cumulative?'累计同比（非单月同比）':series.periodConvention||series.label,valueNote:['数据库当前版本；本期首次发布日期未重建。',combined?'来源标在2月，实际为1—2月合并发布；不能拆分成1月和2月单月值。':'',series.transform==='index_minus_100'?'涨跌幅按原表指数减100换算。':''].filter(Boolean).join(' '),catalogName:reference.catalogName,catalogId:reference.catalogId,indicatorId:reference.indicatorId,sourceUnit:reference.unit,sourceValue:null,transform:series.transform,...(changes.find(b=>b.period===date)?{methodChange:changes.find(b=>b.period===date).note}:{})};
}
export function parseNbsDatabaseArchive(input,series,{through='9999-12-31'}={}){
 const archive=typeof input==='string'?JSON.parse(input):input;
 if(archive?.format!==NBS_DATABASE_FORMAT||!validDate(archive.through)||!Array.isArray(archive.sources)||!archive.sources.length)throw Error('统计局数据库档案格式无效');
 const rows=new Map(),observationSources={},identities=[];
 for(const reference of series.references){
  const sources=archive.sources.filter(s=>s.catalogId===reference.catalogId);if(sources.length!==1)throw Error('统计局来源目录缺失或重复');const source=sources[0],query=source.dataRequest?.body;
  if(source.metadataRequest?.url!==NBS_DATABASE_BASE+'/publicrelease/web/external/new/queryIndicatorsByCid?cid='+reference.catalogId+'&dt=&name='||source.dataRequest?.url!==NBS_DATABASE_BASE+'/publicrelease/web/external/stream/esData'||query?.cid!==reference.catalogId||query.rootId!==nbsDatabaseDefinitions.roots[series.frequency]||!query.indicatorIds?.includes(reference.indicatorId)||query.das?.length!==1||query.das[0].value!=='000000000000'||query.showType!=='1')throw Error('统计局来源查询身份不符');
  if(query.daCatalogId!==''||query.dts?.length!==1||new Set(query.indicatorIds).size!==query.indicatorIds.length)throw Error('统计局查询维度不符');const bounds=query.dts[0].split('-');if(bounds.length!==2)throw Error('统计局查询时间范围无效');const lower=nbsDatabasePeriod(bounds[0],series.frequency),upper=nbsDatabasePeriod(bounds[1],series.frequency);
  const metadataResponse=JSON.parse(source.metadataRequest.raw);if(metadataResponse.success!==true||!Array.isArray(metadataResponse.data?.list))throw Error('统计局原始指标定义无效');
  const definitions=metadataResponse.data.list.filter(m=>m._id===reference.indicatorId);if(definitions.length!==1)throw Error('统计局指标定义缺失或重复');const metadata=definitions[0];checkMetadata(metadata,reference);identities.push({reference,metadata:sourceMetadata(metadata)});
  const periods=new Set();for(const row of parsedResponse(source.dataRequest)){
   const date=nbsDatabasePeriod(row.code,series.frequency);if(date<lower||date>upper)throw Error('统计局响应越过请求时间范围');if(periods.has(date))throw Error('统计局数据期重复');periods.add(date);if(!Array.isArray(row.values))throw Error('统计局数据行格式变化');
   const cells=row.values.filter(v=>v._id===reference.indicatorId);if(cells.length>1)throw Error('统计局同一指标/统计期重复');const cell=cells[0];let value=null;
   if(cell){checkMetadata(cell,reference);if(cell.da!=='000000000000'||tidy(cell.da_name)!=='全国')throw Error('统计局返回非全国数据');value=numeric(cell.value);}
   if((reference.from&&date<reference.from)||(reference.to&&date>reference.to)){if(value!==null)throw Error('统计局返回跨越已核对目录口径的值');continue;}
   if(date<(series.from||nbsDatabaseDefinitions.from)||series.to&&date>series.to||date>through)continue;
   if(value!==null){if(series.transform==='index_minus_100'){if(value<=0)throw Error('统计局价格/产出指数非正');value=Number((value-100).toFixed(reference.precision));}else if(series.transform!=='identity')throw Error('未知统计局数值变换');if(series.indexBounds&&(value<0||value>100))throw Error('PMI扩散指数超出0—100');}
   if(value!==null&&new Date(Date.UTC(Number(date.slice(0,4)),series.frequency==='Q'?Number(date.slice(5,7))+2:Number(date.slice(5,7)),0)).toISOString().slice(0,10)>archive.through)throw Error('统计局非空值属于尚未结束的统计期');
   if(rows.has(date))throw Error('统计局来源分段期间重叠，拒绝自动覆盖');rows.set(date,value);
   if(value!==null){observationSources[date]=pointSource(series,reference,date,metadata,source);observationSources[date].sourceValue=numeric(cell.value);}
  }
 }
 const records=validateRecords([...rows].sort(([a],[b])=>a.localeCompare(b)));
 for(const change of series.breaks||[]){const first=records.find(([date,value])=>date>=change.period&&value!==null);if(first&&records.some(([date,value])=>date<change.period&&value!==null))observationSources[first[0]].methodChange=change.note;}
 return{records,observationSources,identity:{basis:nbsDatabaseDefinitions.identity,methodVersion:nbsDatabaseDefinitions.version,transform:series.transform,segments:identities,breaks:series.breaks||[],observationSources}};
}
export function createNbsDatabaseCollector({fetcher=fetch,catalog=nbsDatabaseDefinitions.series,clock=()=>new Date().toISOString()}={}){
 const request=createNbsPublicClient({fetcher}),groups=nbsDatabaseGroups(catalog),pending=new Map(),checkedAt=clock();
 async function sourceFor(id,through){const key=id+':'+through;if(!pending.has(key))pending.set(key,(async()=>{const group=groups.get(id);if(!group)throw Error('统计局目录未注册');const metadataRequest=await request('/dg/website/publicrelease/web/external/new/queryIndicatorsByCid?cid='+id+'&dt=&name='),dataRequest=await request('/dg/website/publicrelease/web/external/stream/esData',nbsDatabaseQuery(group,through));return{catalogId:id,metadataRequest:{url:metadataRequest.url,raw:metadataRequest.raw},dataRequest:{url:dataRequest.url,body:dataRequest.body,raw:dataRequest.raw}};})());return pending.get(key);}
 return async function collect(series,through){const sources=[];for(const ref of series.references)if(!sources.some(s=>s.catalogId===ref.catalogId))sources.push(await sourceFor(ref.catalogId,through));const archive={format:NBS_DATABASE_FORMAT,through,checkedAt,sources},raw=JSON.stringify(archive),parsed=parseNbsDatabaseArchive(archive,series,{through});return{raw,...parsed};};
}
export function nbsDatabaseDetails(store,snapshot,series){const row=store.db.prepare('SELECT body FROM raw_blobs WHERE hash=?').get(snapshot.raw_hash);if(!row)throw Error('统计局数据库原文缺失');const parsed=parseNbsDatabaseArchive(Buffer.from(row.body).toString('utf8'),series);for(const source of Object.values(parsed.observationSources))source.downloadUrl='/api/raw?snapshot='+snapshot.id;parsed.readingNote=[series.readingNote||series.note||'',...[...new Set(parsed.identity.segments.map(s=>s.metadata.i_annotation).filter(Boolean))]].join(' ');return parsed;}
