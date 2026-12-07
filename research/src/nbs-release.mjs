import {validDate,validateRecords} from './csv.mjs';

const directory='https://www.stats.gov.cn/sj/zxfb/';
const format='nbs-public-releases-1';
export const historicalGdpReleases=Object.freeze([
 {id:'2015',url:'https://www.stats.gov.cn/sj/zxfb/202302/t20230203_1898897.html',title:'国家统计局关于公布季度国内生产总值核算数据主要修订结果的公告',publicationDate:'2015-09-09',category:'gdp_2015_reform',sourceKeys:['gdp_yoy'],firstYear:1992,lastYear:2015,lastQuarter:2},
 {id:'2017',url:'https://www.stats.gov.cn/sj/zxfb/202302/t20230203_1899403.html',title:'2016年4季度和全年我国GDP初步核算结果',publicationDate:'2017-01-21',category:'gdp',sourceKeys:['gdp_yoy','gdp_qoq'],firstYear:2011,lastYear:2016,lastQuarter:4},
 {id:'2022',url:'https://www.stats.gov.cn/sj/zxfb/202302/t20230203_1901345.html',title:'2021年四季度和全年国内生产总值（GDP）初步核算结果',publicationDate:'2022-01-18',category:'gdp',sourceKeys:['gdp_yoy','gdp_qoq'],firstYear:2016,lastYear:2021,lastQuarter:4}
]);
const compact=html=>String(html).replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<style\b[\s\S]*?<\/style>/gi,'').replace(/<[^>]*>/g,'').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n)=>String.fromCodePoint(n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n))).replace(/&(?:nbsp|ensp|emsp|thinsp);/gi,' ').replace(/&quot;/g,'"').replace(/&apos;|&#39;/g,"'").replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,'');
function attributes(tag){return Object.fromEntries([...tag.matchAll(/([\w-]+)\s*=\s*(["'])([\s\S]*?)\2/g)].map(m=>[m[1].toLowerCase(),m[3]]));}
function sourceUrl(url){const u=new URL(url);if(u.origin!=='https://www.stats.gov.cn'||!/^\/sj\/zxfb\/\d{6}\/t\d{8}_\d+\.html$/.test(u.pathname)||u.search||u.hash)throw new Error('Unexpected NBS article URL');return u.href;}
function metadata(document){
 sourceUrl(document.url);const meta=Object.fromEntries([...document.html.matchAll(/<meta\b[^>]*>/gi)].map(m=>attributes(m[0])).filter(a=>a.name).map(a=>[a.name.toLowerCase(),a.content]));
 let title=compact(meta.articletitle||''),publicationDate=(meta.pubdate||'').slice(0,10).replaceAll('/','-');
 // Older public articles omit meta tags but retain an explicit article heading and date.
 const visibleTitles=[...new Set([...document.html.matchAll(/<div\b[^>]*class=["']detail-title["'][^>]*>\s*<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m=>compact(m[1])).filter(Boolean))];
 const visibleDates=[...new Set([...document.html.matchAll(/<div\b[^>]*class=["']detail-title-des["'][^>]*>[\s\S]*?<p\b[^>]*>\s*(\d{4}\/\d{2}\/\d{2})\s+\d{2}:\d{2}/gi)].map(m=>m[1].replaceAll('/','-')))];
 const known=historicalGdpReleases.find(s=>s.url===document.url);
 if((!title||!validDate(publicationDate))&&!known){
  const pageTitle=compact(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(document.html)?.[1]||'').replace(/-国家统计局$/,'');
  if(visibleTitles.length!==1||visibleDates.length!==1||pageTitle!==visibleTitles[0]||title&&title!==visibleTitles[0]||publicationDate&&publicationDate!==visibleDates[0])throw new Error('统计局访问校验页或旧版标题/发布日期缺失、冲突；未覆盖有效数据。');
  title=visibleTitles[0];publicationDate=visibleDates[0];
 }
 if(known){const visibleTitle=compact(/<div\b[^>]*class=["']detail-title["'][^>]*>\s*<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(document.html)?.[1]||''),visibleDate=/<div\b[^>]*class=["']detail-title-des["'][^>]*>[\s\S]*?<p\b[^>]*>\s*(\d{4}\/\d{2}\/\d{2})\s+\d{2}:\d{2}/i.exec(document.html)?.[1]?.replaceAll('/','-');if(visibleTitle!==compact(known.title)||visibleDate!==known.publicationDate||title&&title!==visibleTitle||publicationDate&&publicationDate!==visibleDate)throw new Error('历史GDP发布标题或页面标注日期变化，保留此前档案');title=visibleTitle;publicationDate=visibleDate;}
 if(!title||!validDate(publicationDate))throw new Error('统计局返回访问校验页或缺少发布元数据；未覆盖上次有效数据。');
 return {title,publicationDate,url:document.url};
}
function tables(html){return [...html.matchAll(/<table\b[\s\S]*?<\/table>/gi)].map(m=>[...m[0].matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map(r=>[...r[0].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c=>compact(c[1]))));}
function number(raw){if(raw===''||raw==='—'||raw==='…'||raw==='--')return null;if(!/^[+-]?\d+(?:\.\d+)?$/.test(raw))throw new Error('Unexpected NBS numeric cell');return Number(raw);}
function oneTable(candidates){const unique=[...new Map(candidates.map(t=>[JSON.stringify(t),t])).values()];if(unique.length!==1)throw new Error('NBS table is absent or ambiguous');return unique[0];}
const quarterEnd=(year,q)=>new Date(Date.UTC(year,q*3,0)).toISOString().slice(0,10);
function gdpReform2015(document,sourceKey){
 const meta=metadata(document);if(sourceKey!=='gdp_yoy'||meta.publicationDate!=='2015-09-09')throw new Error('2015修订表只提供当季同比，不提供季调环比');
 const table=oneTable(tables(document.html).filter(t=>t.some(r=>JSON.stringify(r)===JSON.stringify(['','GDP绝对额（亿元）','比上年同期增长（%）']))&&t.some(r=>JSON.stringify(r)===JSON.stringify(['1季度','2季度','3季度','4季度','全年','1季度','2季度','3季度','4季度','全年']))&&t.some(r=>r.join('').includes('增长速度按不变价计算')))),records=[],observationSources={};
 for(const row of table.filter(r=>/^\d{4}$/.test(r[0]))){if(row.length!==11)throw new Error('2015修订表列数变化');const year=Number(row[0]);for(let q=1;q<=4;q++){const date=year+'-'+String((q-1)*3+1).padStart(2,'0')+'-01',value=number(row[5+q]),periodEnd=quarterEnd(year,q);if(value!==null&&periodEnd>meta.publicationDate)throw new Error('GDP历史表包含尚未结束的季度');records.push([date,value]);if(value!==null)observationSources[date]={...meta,periodStart:date,periodEnd,periodLabel:`${year} 年 第 ${q} 季度`,valueType:'当季实际GDP同比（2015年分季核算修订表）'};}}
 return {records:validateRecords(records),observationSources,meta};
}
function gdp(document,sourceKey){
 const meta=metadata(document);if(!/^\d{4}年.*(?:国内生产总值|GDP).*核算结果$/.test(meta.title))throw new Error('Unexpected NBS GDP release title');
 const caption=sourceKey==='gdp_yoy'?'同比增长速度为与上年同期对比':'环比增长速度为经季节调整';
 const table=oneTable(tables(document.html).filter(t=>t.some(r=>r.join('').includes(caption))&&t.some(r=>JSON.stringify(r)===JSON.stringify(['年份','1季度','2季度','3季度','4季度']))));
 const records=[],observationSources={};
 for(const row of table.filter(r=>/^\d{4}$/.test(r[0]))){
  if(row.length!==5)throw new Error('Unexpected NBS quarterly table width');
  for(let q=1;q<=4;q++){
   const year=Number(row[0]),date=`${year}-${String((q-1)*3+1).padStart(2,'0')}-01`,value=number(row[q]),periodEnd=quarterEnd(year,q);
   if(value!==null&&periodEnd>meta.publicationDate)throw new Error('NBS GDP observation precedes quarter completion');
   records.push([date,value]);if(value!==null)observationSources[date]={...meta,periodStart:date,periodEnd,periodLabel:`${year} 年 第 ${q} 季度`,valueType:sourceKey==='gdp_yoy'?'当季实际GDP同比':'季调实际GDP环比（非年化）'};
  }
 }
 if(records.filter(r=>r[1]!==null).length<4)throw new Error('NBS GDP history is unexpectedly short');
 return {records:validateRecords(records),observationSources,meta};
}
const propertyRows={
 property_investment_ytd:/^房地产开发投资[（(]亿元[）)]$/,
 property_starts_ytd:/^房屋新开工面积[（(]万平方米[）)]$/,
 property_sales_area_ytd:/^(?:新建)?商品房销售面积[（(]万平方米[）)]$/,
 property_sales_value_ytd:/^(?:新建)?商品房销售额[（(]亿元[）)]$/,
 property_funds_ytd:/^房地产开发企业(?:本年)?到位资金[（(]亿元[）)]$/,
 property_inventory:/^(?:新建)?商品房待售面积[（(]万平方米[）)]$/
};
function property(document,sourceKey){
 const meta=metadata(document),match=meta.title.match(/^(\d{4})年(?:(?:1[—–－-](\d{1,2})月份)|(上半年))?全国房地产(?:市场基本情况|开发投资)/);
 if(!match)throw new Error('Unsupported NBS property reporting period');
 const year=Number(match[1]),month=match[2]?Number(match[2]):match[3]?6:12;if(month<2||month>12)throw new Error('Invalid NBS property cumulative month');
 const table=oneTable(tables(document.html).filter(t=>t.some(r=>r[0]==='指标'&&r[1]==='绝对量'&&/^(同比增长|比上年增长)[（(]%[）)]$/.test(r[2]))&&t.some(r=>propertyRows.property_investment_ytd.test(r[0]))));
 const row=table.find(r=>propertyRows[sourceKey]?.test(r[0]));if(!row||row.length!==3)throw new Error('Requested NBS property row unavailable');
 const date=`${year}-${String(month).padStart(2,'0')}-01`,periodEnd=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10),inventory=sourceKey==='property_inventory',value=number(row[inventory?1:2]);
 if(periodEnd>meta.publicationDate)throw new Error('NBS property release precedes reporting period completion');
 return {date,value,source:{...meta,periodStart:inventory?periodEnd:`${year}-01-01`,periodEnd,periodLabel:inventory?`${year} 年 ${month} 月末`:`${year} 年 1—${month} 月累计`,valueType:inventory?'月末库存存量':'累计同比（非单月同比）'}};
}
function cpi(document,sourceKey){
 const meta=metadata(document),match=meta.title.match(/^(\d{4})年(\d{1,2})月份居民消费价格/);if(!match||!['cpi_yoy','cpi_mom'].includes(sourceKey))throw new Error('Unexpected NBS CPI identity');
 const year=Number(match[1]),month=Number(match[2]);if(month<1||month>12)throw new Error('Invalid CPI month');
 const table=oneTable(tables(document.html).filter(t=>t.some(r=>r[1]==='环比涨跌幅（%）'&&r[2]==='同比涨跌幅（%）')&&t.some(r=>r[0]==='居民消费价格'))),matches=table.filter(r=>r[0]==='居民消费价格');if(matches.length!==1||![3,4].includes(matches[0].length))throw new Error('CPI main row changed');
 const date=year+'-'+String(month).padStart(2,'0')+'-01',periodEnd=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10),value=number(matches[0][sourceKey==='cpi_mom'?1:2]);if(periodEnd>meta.publicationDate)throw new Error('CPI release precedes reporting month completion');
 const body=compact(document.html),basisMatches=[...body.matchAll(/(\d{4})年1月起[^。]{0,80}?CPI[^。]{0,40}?以(\d{4})年为基期/g),...body.matchAll(/(\d{4})年1月开始编制和发布以(\d{4})年为基期的CPI/g)],bases=[...new Map(basisMatches.map(m=>[m[1]+':'+m[2],{fromYear:Number(m[1]),baseYear:Number(m[2])}])).values()];if(bases.length>1||bases[0]?.fromYear>year)throw new Error('CPI base-period statement needs review');const basis=bases[0]||null;
 return{date,value,source:{...meta,periodStart:date,periodEnd,periodLabel:`${year} 年 ${month} 月`,valueType:sourceKey==='cpi_yoy'?'当月CPI同比（非年初累计同比）':'当月CPI环比（不季调、非年化）',basis,valueNote:basis?`原文说明${basis.fromYear}年起采用${basis.baseYear}基期，分类、样本及权数调整；不能把口径变化全当作经济冲击。`:'历次发布值，分类、权数及可比范围以此期原文附注为准。',...(basis&&date===basis.fromYear+'-01-01'?{methodChange:`${basis.fromYear}年起CPI改用${basis.baseYear}基期，分类、样本和权数调整。`}:{})}};
}
export function makeNbsArchive(category,documents){return {format,category,documents};}
export function parseNbsArchive(input,sourceKey,{through='9999-12-31'}={}){
 const archive=typeof input==='string'?JSON.parse(input):input;
 if(archive?.format!==format||!['gdp','property','gdp_2015_reform','cpi'].includes(archive.category)||!Array.isArray(archive.documents)||!archive.documents.length)throw new Error('Invalid NBS release archive');
 const historical=archive.historicalRelease?historicalGdpReleases.find(s=>s.id===archive.historicalRelease):null;
 if(archive.historicalRelease&&(!historical||archive.documents.length!==1||archive.documents[0].url!==historical.url||archive.category!==historical.category||!historical.sourceKeys.includes(sourceKey)))throw new Error('历史GDP发布身份不匹配');
 if(archive.category==='gdp_2015_reform'&&!historical)throw new Error('2015修订表缺少固定发布身份');
 const documents=archive.documents.map(document=>({document,meta:metadata(document)})).filter(x=>x.meta.publicationDate<=through).sort((a,b)=>a.meta.publicationDate.localeCompare(b.meta.publicationDate)||a.meta.url.localeCompare(b.meta.url));
 if(!documents.length)throw new Error('No NBS release was published by the information cutoff');
 let records,observationSources;
 if(archive.category==='gdp'||archive.category==='gdp_2015_reform'){
  if(!['gdp_yoy','gdp_qoq'].includes(sourceKey))throw new Error('Unexpected NBS GDP source key');
  ({records,observationSources}=archive.category==='gdp_2015_reform'?gdpReform2015(documents.at(-1).document,sourceKey):gdp(documents.at(-1).document,sourceKey));
  if(historical){const nonempty=records.filter(r=>r[1]!==null),expectedCount=(historical.lastYear-historical.firstYear)*4+historical.lastQuarter,expectedLast=historical.lastYear+'-'+String((historical.lastQuarter-1)*3+1).padStart(2,'0')+'-01';if(nonempty.length!==expectedCount||nonempty[0][0]!==historical.firstYear+'-01-01'||nonempty.at(-1)[0]!==expectedLast)throw new Error('历史GDP表的已核验覆盖范围变化');}
 }else{
  if(archive.category==='cpi'?!['cpi_yoy','cpi_mom'].includes(sourceKey):!propertyRows[sourceKey])throw new Error('Unexpected NBS monthly source key');
  const observations=new Map();for(const {document} of documents){const p=archive.category==='cpi'?cpi(document,sourceKey):property(document,sourceKey),prior=observations.get(p.date);if(archive.category==='cpi'&&prior?.source.publicationDate===p.source.publicationDate&&prior.value!==p.value)throw new Error('Conflicting CPI values on the same publication date');observations.set(p.date,p);}
  const sorted=[...observations.keys()].sort();records=[];observationSources={};
  for(let date=sorted[0];date<=sorted.at(-1);){const p=observations.get(date);records.push([date,p?.value??null]);if(p?.value!==null&&p)observationSources[date]=p.source;const d=new Date(date+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);date=d.toISOString().slice(0,10);}
 }
 records=validateRecords(records.filter(r=>r[0]<=through));
 return {records,observationSources,identity:{basis:historical?`${historical.publicationDate}发布表；本机事后取得，不是当前统一修订历史或当时本机留档`:archive.category==='gdp'?'单次公开发布中的历史表；仅本表覆盖期':'历次公开发布值档案；非一致修订全史',observationSources},latestRelease:documents.at(-1).meta};
}
export function nbsSnapshotDetails(store,snapshot,series){
 const row=store.db.prepare('SELECT body FROM raw_blobs WHERE hash=?').get(snapshot.raw_hash);if(!row)throw new Error('NBS raw archive unavailable');
 const parsed=parseNbsArchive(Buffer.from(row.body).toString('utf8'),series.sourceKey);if(series.nbsCategory==='cpi')for(const[period,source]of Object.entries(parsed.observationSources))source.downloadUrl='/api/nbs-cpi-source?snapshot='+snapshot.id+'&period='+period;return parsed;
}
export function nbsCpiSourceDocument(store,snapshotId,period){
 const row=store.db.prepare('SELECT s.*,b.body FROM snapshots s JOIN raw_blobs b ON b.hash=s.raw_hash WHERE s.id=?').get(snapshotId);if(!row||!['CN_NBS_CPI_YOY','CN_NBS_CPI_MOM'].includes(row.series_id))return null;const archive=JSON.parse(Buffer.from(row.body).toString('utf8')),parsed=parseNbsArchive(archive,row.series_id.endsWith('_YOY')?'cpi_yoy':'cpi_mom'),source=parsed.observationSources[period];if(!source)return null;const document=archive.documents.filter(d=>d.url===source.url).at(-1);return document?{html:document.html,source}:null;
}
export async function collectNbsArchive(store,series,{request,through,clock}){
 if(series.fixedHistoricalRelease){const fixed=historicalGdpReleases.find(s=>s.id===series.fixedHistoricalRelease);if(!fixed||!fixed.sourceKeys.includes(series.sourceKey)||fixed.publicationDate>through)throw new Error('历史GDP发布配置或截止日期无效');const document={url:fixed.url,html:await request(fixed.url),fetchedAt:clock()},archive={...makeNbsArchive(fixed.category,[document]),historicalRelease:fixed.id};parseNbsArchive(archive,series.sourceKey,{through});return archive;}
 let release;
 for(let page=0;page<6&&!release;page++){
  const url=directory+(page?'index_'+page+'.html':''),html=await request(url),links=[];
  for(const match of html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/gi)){
   const a=attributes(match[0].slice(0,match[0].indexOf('>')+1));if(!a.href||!a.title)continue;
   const title=compact(a.title),wanted=series.nbsCategory==='gdp'?/^\d{4}年.*国内生产总值.*核算结果$/.test(title):series.nbsCategory==='cpi'?/^\d{4}年\d{1,2}月份居民消费价格/.test(title):/^\d{4}年(?:(?:1[—–－-]\d{1,2}月份)|上半年)?全国房地产(?:市场基本情况|开发投资)/.test(title);
   if(!wanted)continue;let href;try{href=sourceUrl(new URL(a.href,url).href);}catch{continue;}
   const date=href.match(/\/t(\d{4})(\d{2})(\d{2})_/).slice(1).join('-');if(date<=through)links.push(href);
  }
  release=links[0];
 }
 if(!release)throw new Error('统计局发布目录未找到可核验的新发布；可能返回访问校验页。');
 const html=await request(release),document={url:release,html,fetchedAt:clock()},meta=metadata(document);
 if(meta.publicationDate>through)throw new Error('NBS release exceeds information cutoff');
 let documents=[];const previous=store.latest(series.id);
 if(previous){
  const saved=store.db.prepare('SELECT body FROM raw_blobs WHERE hash=?').get(previous.raw_hash),archive=JSON.parse(Buffer.from(saved.body).toString('utf8'));if(archive.format!==format)throw new Error('Unexpected prior NBS archive');
  const last=parseNbsArchive(archive,series.sourceKey).latestRelease;if(meta.publicationDate<last.publicationDate)throw new Error('NBS directory returned an older release; retained latest verified version');
  if(['property','cpi'].includes(series.nbsCategory))documents=archive.documents.filter(d=>d.url!==release);
 }
 documents.push(document);const archive=makeNbsArchive(series.nbsCategory,documents);
 // Validate the actual indicator before sharing this source with other series.
 parseNbsArchive(archive,series.sourceKey,{through});return archive;
}
