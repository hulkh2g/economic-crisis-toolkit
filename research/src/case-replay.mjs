import {readFileSync} from 'node:fs';
import {japanCaseSeries} from './japan-case.mjs';
import {thailandCaseSeries} from './thailand-case.mjs';
import {yieldCaseSeries} from './sovereign-yields.mjs';
import {crisisDirectory} from './crises.mjs';
import {fxDataRepository} from './fx-data.mjs';
import {bankDataRepository} from './bank-data.mjs';
import {bankHealthRepository} from './bank-health-data.mjs';
import {PROPERTY_METHOD} from './property-panel.mjs';
import {irelandCaseSeries,irelandGdpContext} from './ireland-data.mjs';
import {cyprusCaseSeries} from './cyprus-data.mjs';
import {bankCountries} from './bank-countries.mjs';
import {eventEvidence} from './events.mjs';
import {fxEvents} from './fx-events.mjs';
const universe=JSON.parse(readFileSync(new URL('../data/currency-universe.json',import.meta.url))).countries;
const aliases={'Cabo Verde':'CV','China':'CN','North Macedonia':'MK','Türkiye':'TR','Rep. Of Congo (Brazzaville)':'CG','Dem. Rep. of Congo (Kinshasa)':'CD','The Gambia':'GM','eSwatini (Swaziland)':'SZ','Syria':'SY','St. Kitts & Nevis':'KN','Bosnia & Herzegovina':'BA'};
const historical=new Set(['Netherlands Antilles','Yugoslavia','USSR','Soviet Union','Serbia and Montenegro','Czechoslovakia']),references=new Set(['XM','WA','XW']);
export function caseCountryCode(country,codes=[]){
 if(country==='Euro area'||historical.has(country))return null;
 const names=new Map();const put=(name,code)=>{if(!name||!code||references.has(code))return;if(names.has(name)&&names.get(name)!==code)throw new Error('Country mapping collision: '+name);names.set(name,code);};
 for(const c of universe){put(c.country,c.code);put(c.sourceCountry,c.code);}for(const c of bankCountries)put(c.country,c.code);for(const [name,code] of Object.entries(aliases))put(name,code);
 const english=new Intl.DisplayNames(['en'],{type:'region'});for(const code of codes)if(/^[A-Z]{2}$/.test(code)&&!references.has(code)&&new Intl.Locale('und-'+code).region===code)put(english.of(code),code);
 return names.get(country)||null;
}
const definitions=[
 {id:'quote',kind:'longMonthly',family:'fx',label:'月末本币/美元报价',frequency:'M',unit:'本币/美元',scale:1,color:'#527ea9',note:'月末报价；不是事件当日价格。上升表示每美元的本币报价增加。'},
 {id:'reserves',kind:'longReserves',family:'fx',label:'国际储备（不含黄金）',frequency:'A',unit:'美元',displayUnit:'十亿美元',scale:1e-9,color:'#328a79',note:'年度原观测；图示锚点不表示具体日或当时已公布。'},
 {id:'gap',kind:'gap',family:'bank',label:'私人非金融部门信贷/GDP缺口',frequency:'Q',unit:'百分点',scale:1,color:'#b48c55',note:'信贷/GDP减单边HP长期趋势，不是信贷增长率；最新修订历史值。'},
 {id:'dsr',kind:'dsr',family:'bank',label:'私人非金融部门偿债率',frequency:'Q',unit:'%收入',scale:1,color:'#987183',note:'BIS本金摊还与利息支出/收入估计，适合本经济体随时间比较。'},
 {id:'shortDebt',kind:'shortDebt',family:'fx',label:'短期外债 / 含黄金总储备',frequency:'A',unit:'%',scale:1,color:'#c77d40',note:'世界银行原始比值，分母含黄金；不是下一年全部到期外债，也不是概率。'},
 {id:'currentAccount',kind:'currentAccount',family:'fx',label:'经常账户余额 / GDP',frequency:'A',unit:'GDP的%',scale:1,color:'#7d8b51',note:'居民口径，负值为逆差；长历史含不同统计标准，不称为统一BPM6。'},
 {id:'npl',kind:'npl',family:'bankhealth',label:'银行不良贷款 / 贷款总额',frequency:'A',unit:'贷款总额的%',scale:1,color:'#b46061',note:'WDI转载的IMF金融稳健统计，年度账面总额比，不扣损失准备；可能在危机后才上升，不预设为领先指标。'},
 {id:'capital',kind:'capital',family:'bankhealth',label:'银行资本 / 总资产（WDI）',frequency:'A',unit:'总资产的%',scale:1,color:'#628f8c',note:'来源当前定义为一级资本/总资产；不是风险加权资本充足率，最新修订年度值不代表事件日或当时已知信息。'},
 {id:'privateCredit',kind:'privateCredit',family:'bankhealth',label:'金融机构对私人部门信贷 / GDP（WDI）',frequency:'A',unit:'GDP的%',scale:1,color:'#987550',note:'金融机构债权包括部分非银行信贷，有些经济体含公共企业；不是仅银行信贷、BIS缺口或实际信贷增长。年度比值会受GDP分母与修订影响。'},
 {id:'propertyReal',kind:'propertyReal',family:'bank',label:'实际住宅价格指数（BIS）',frequency:'Q',unit:'2010=100',scale:1,color:'#8f7799',note:'名义房价经CPI平减，不代表全国每套住宅或可负担性；各国各自2010=100，不能用指数高低比较绝对房价。'},
 {id:'propertyNominal',kind:'propertyNominal',family:'bank',label:'名义住宅价格指数（BIS）',frequency:'Q',unit:'2010=100',scale:1,color:'#b38c68',note:'BIS选定季度房价；可能包含历史拼接及来源插值，不是事件日成交价或当前房屋估价。'}
];
function snapshots(store){const fx=fxDataRepository(store),bank=bankDataRepository(store),health=bankHealthRepository(store);return new Map(definitions.map(d=>[d.id,({fx,bank,bankhealth:health}[d.family]).latest(d.kind)||(d.id==='quote'?fx.latest('monthly'):d.id==='reserves'?fx.latest('reserves'):null)]));}
function summarize(d,s,code){const records=s?.data.countries[code]?.records||[],valid=records.filter(r=>Number.isFinite(r[1]));return {id:d.id,label:d.label,frequency:d.frequency,available:valid.length>0,firstPeriod:valid[0]?.[0]||null,lastPeriod:valid.at(-1)?.[0]||null,observations:valid.length};}
function targetFor(record,all,store){const codes=[...new Set([...all.values()].filter(Boolean).flatMap(s=>Object.keys(s.data.countries)))],code=caseCountryCode(record.country,codes),series=[...definitions.map(d=>summarize(d,all.get(d.id),code)),...[...yieldCaseSeries(store,code),...irelandCaseSeries(store,code),...japanCaseSeries(store,code),...thailandCaseSeries(store,code)].map(({id,label,frequency,available,firstPeriod,lastPeriod,observations})=>({id,label,frequency,available,firstPeriod,lastPeriod,observations}))];return {code,status:code?'matched':record.country==='Euro area'?'regional':'unmatched_historical_or_source_entity',available:series.some(s=>s.available),series};}
export function caseDataCoverage(store,records){const all=snapshots(store);return Object.fromEntries([...new Map(records.map(r=>[r.country,r])).values()].map(r=>[r.country,targetFor(r,all,store)]));}
export function caseReplay(store,id,{asof}={}){
 const directory=crisisDirectory({from:1995,to:Number(asof.slice(0,4))}),record=directory.records.find(r=>r.id===id);if(!record)return null;
 const all=snapshots(store),target=targetFor(record,all,store),series=definitions.map(d=>{const saved=all.get(d.id),country=saved?.data.countries[target.code],records=country?.records||[],source=saved?{kind:saved.kind,family:d.family,snapshotId:saved.id,dataHash:saved.data_hash,rawHash:saved.raw_hash,fetchedAt:saved.fetched_at,url:saved.source_url,downloadUrl:({fx:'/api/fx-raw',bank:'/api/banking-raw',bankhealth:'/api/bank-health-raw'}[d.family])+'?snapshot='+saved.id}:null;return {...d,displayUnit:d.displayUnit||d.unit,...summarize(d,saved,target.code),records,flags:country?.flags||{},source};});
 series.push(...yieldCaseSeries(store,target.code),...irelandCaseSeries(store,target.code),...cyprusCaseSeries(store,target.code),...japanCaseSeries(store,target.code),...thailandCaseSeries(store,target.code));
 const quote=all.get('quote')?.data.countries[target.code],currency=quote?.currency||null;if(currency)series[0].unit=series[0].displayUnit=currency+'/美元';
 const year=Number(asof.slice(0,4)),toYear=Math.min(year,(record.endYear||(record.onsetOnly?record.startYear+1:year))+1),fromYear=Math.max(1900,record.startYear-2),defaultRange=[fromYear+'-01-01',[asof,toYear+'-12-31'].sort()[0]],archives=eventEvidence().archives;
 const linked=(record.evidence?.eventIds||[]).map(id=>directory.eventIndex[id]).filter(Boolean).map(e=>{const link=e.crisisLinks.find(l=>l.id===record.id),saved=archives[e.source],background=archives[e.mechanismSource];return {...e,association:link.note,associationKind:link.relationship,downloadUrl:saved?.available?'/api/event-source?id='+saved.id:null,backgroundDownloadUrl:background?.available?'/api/event-source?id='+background.id:null};});
 const extra=target.code?fxEvents(target.code).filter(e=>!linked.some(known=>known.id===e.id)&&e.date>=defaultRange[0]&&e.date<=defaultRange[1]).map(e=>({id:'fx-'+e.id,date:e.date,title:e.title,short:e.title,kind:'政策应对',fact:e.fact,mechanism:e.relationship,sourceName:'汇率复盘核实的官方来源',source:e.sourceUrl,sourcePublished:e.sourcePublished,geography:'本经济体政策资料；不自动定义目录危机起始',association:'同一经济体所选年份中的政策资料，不据此认定是该条危机的起因。',associationKind:'same_area_context',downloadUrl:e.archive?.available?'/api/fx-event-source?id='+e.archive.id:null,backgroundDownloadUrl:null,verification:e.verification})):[];
 const cautions=['最新修订的原频率档案，用于事后复盘；不代表事件当日数值、首次公布日或当时可见版本。','起始标签的年/月/季度精度原样保留；淡色带只标该起始统计期，不表示整段危机持续期。','事件是该案例的资料或同经济体背景，未对每项指标建立净因果对应；未覆盖的波动保持未知。','经济体按既有明确匹配及ISO2名称关联，不构成国家边界或历史币制的完整重建。'];
 if(currency==='EUR')cautions.push('来源统一以EUR计价；入欧前的法郎、德拉克马等本币/美元报价除以固定转换率后回溯换算，不是当时的欧元交易价。入欧后成员共享欧元汇率，跨币制比较需另核对各国入欧时间。');
 else if(['XAF','XOF','XCD'].includes(currency))cautions.push('该报价属于共同货币体系，不能把各成员相同货币变化算成多次独立汇率危机。');
 if(currency==='USD')cautions.push('USD/USD为报价基准，不能反映美元自身的强弱；美元化经济体的其他风险不能由这条报价判断。');
 const contextSources=[];
 if(target.code==='TH'){
  const snap=bankDataRepository(store).latest('thaiReserves');if(snap)cautions.push(...snap.data.notes);
  for(const[url,title,published]of [['https://www.bot.or.th/content/dam/bot/documents/th/research-and-publications/reports/financial-institutions/SupervisionReport2000.pdf','泰国央行Supervision Report 2000 · PDF第16—19页：停业、保障、关闭与重组日期','事后报告；确切首次公开日未核实'],['https://www.frbsf.org/research-and-insights/publications/economic-letter/1997/11/lessons-from-thailand/','旧金山联储当时分析：借贷、汇率防卫及远期外汇义务；其中报道口径不替换BOT现修订值','1997-11-07']]){const s=archives[url];contextSources.push({title,url,published,downloadUrl:s?.available?'/api/event-source?id='+s.id:null});}
 }
 if(target.code==='JP'){
  const definitionUrl='https://www.fsa.go.jp/p_fsa/news/newse/news-e-717.html',definition=archives[definitionUrl];contextSources.push({title:'FSA 1998-07-17定义说明：FY1997新标准扩围；其中存款类机构合计不是本图银行范围',url:definitionUrl,published:'1998-07-17',downloadUrl:definition?.available?'/api/event-source?id='+definition.id:null});
  const history=bankDataRepository(store).latest('japanHistory');if(history){contextSources.push({title:'FSA 2000-07-28历史表：FY1992—1999风险管理贷款余额和年度处置损失；原始银行范围及定义见注2、3、6',url:history.source_url,published:'2000-07-28',downloadUrl:'/api/japan-history-raw?snapshot='+history.id});cautions.push(...history.data.notes);}
  for(const[url,title,published]of [['https://www.imes.boj.or.jp/research/papers/english/20-E-06.pdf','日银2020年事后研究 · PDF第70、72—75页：1997年机构失败、同业融资压力与政策应对','2020年5月（确切首次公开日未核实）'],['https://www.fsa.go.jp/news/newse/e20040130-1/04.pdf','FSA 2004年表4 · 与2000版为不同发布版和精度；本图未拼接其新增财年','2004-01-30'],['https://www.fsa.go.jp/en/regulated/npl/','FSA官方发布索引 · 核对旧表公开日；本次未自动接入最新发布值','当前页面，旧表所列发布日为2000-07-28']]){const saved=archives[url];contextSources.push({title,url,published,downloadUrl:saved?.available?'/api/event-source?id='+saved.id:null});}
  cautions.push('WDI日本不良贷款比率和资本比率的1997年缺失仍保留；FSA新增的是不同口径历史金额，单列且不补入WDI比例。','日本BIS房价在该阶段主要是住宅用地价格；坏账可能源自更早的资产价格与借贷变化，不能因1997年信贷或地价已回落就认定没有银行危机。');
 }

 if(series.some(s=>s.available&&s.id.startsWith('property'))){
  cautions.push(...PROPERTY_METHOD.notes);
  for(const s of series.filter(s=>s.id.startsWith('property')))s.comparisonNote=all.get(s.id)?.data.countries[target.code]?.comparisonNote||s.note;
  contextSources.push({title:'BIS选定住宅价格 · 定义及逐国编制来源；口径标记仅编码部分已核对变化，未构成完整断点目录。本机PDF下载超时，未保存原PDF。',url:PROPERTY_METHOD.source,published:PROPERTY_METHOD.sourceUpdated,downloadUrl:null});
 }
 if(target.code==='CY'){const url='https://documents1.worldbank.org/curated/en/731351485375133455/pdf/112265-REVISED-PUBLIC-FinSAC-BRRD-CaseStudies.pdf',saved=archives[url];contextSources.push({title:'世界银行FinSAC银行处置案例 · PDF第19—24页（印刷18—23页）；事后背景及时间线，确切首次公开日未核实',url,published:null,downloadUrl:saved?.available?'/api/event-source?id='+saved.id:null});cautions.push('ECB存款仅覆盖本国MFI对欧元区非MFI（不含中央政府）的负债，不等于本国全部存款，尤其不包括全部非欧元区客户。所有币种折欧元，并非全为欧元存款合约。','月末存款差包含提款、交易对手迁移、债务转股和其他调整，不能全部当作资金外逃；本次未取得对应交易流量分解。','银行危机目录从2011-06开始；2013年是本次核查的集中处置阶段，不是用3月事件重写危机起点。2013年主权余额和起始标签另列，银行债转股不会自动成为主权违约事件。');}
 if(target.code==='IE'){const background='https://www.centralbank.ie/docs/default-source/publications/quarterly-bulletins/qb-archive/2009/2009-no--2-economic-commentary.pdf',review=archives[background];contextSources.push({title:'爱尔兰央行2009年第2期季报 · PDF第1页（印刷7页）：地产/建筑、内外需及失业的当时分析；其中预测不当作后来实际值',url:background,published:'2009年4月（封面月份，确切首次公开日未核实）',downloadUrl:review?.available?'/api/event-source?id='+review.id:null});cautions.push('央行2009年评述将地产和建筑回落、内外需及金融压力列为产出收缩和失业上升的背景；这不是对各政策节点净效果的计量识别，也不把该文预测当作本图后来实际观测。');const saved=archives[irelandGdpContext];cautions.push('新增GDP与失业率均为爱尔兰本国确认指标，不是欧元区合计或政策当日已知信息；GDP易受跨国企业影响，不等同国内需求或居民收入。');contextSources.push({title:'CSO关于GDP、跨国企业和修正国内需求MDD的说明；仅作口径背景，本图没有MDD曲线',url:irelandGdpContext,published:'2026-09-04',downloadUrl:saved?.available?'/api/event-source?id='+saved.id:null});}
 if(target.code==='LB'){
  const url='https://www.imf.org/-/media/files/publications/cr/2023/english/1lbnea2023002.pdf',saved=archives[url];
  series[0].comparisonNote='黎巴嫩存在官方、Sayrafa与平行市场等不同汇率。本图月末报价不能替代平行市场价；官价平稳不代表没有危机。IMF报告仅核实官价于2023年2月由1507.5调至15000，不据此补造具体日节点。';
  series[1].comparisonNote='本图为世界银行年度不含黄金总储备；IMF报告另排除了受限制资产，口径不同，不能直接互换或当作每日可用储备。';
  cautions.push(series[0].comparisonNote,series[1].comparisonNote);
  contextSources.push({title:'IMF 2023年第四条磋商报告 · PDF第9—10页（印刷页5—6）；储备口径见PDF第4、36页',url,published:'2023-06-29',downloadUrl:saved?.available?'/api/event-source?id='+saved.id:null});
 }
 if(target.code==='AR'){
  series[0].comparisonNote='阿根廷2002年1月进入双重汇率阶段。本图BIS该月原值约0.9991 ARS/美元，报价适用范围尚待进一步核对，不能代表所有市场交易或替换成1.40。2月统一市场开市日与月末报价分开；报价平稳不能证明没有危机。';cautions.push(series[0].comparisonNote);
  const url='https://www.imf.org/external/np/ieo/2004/arg/eng/pdf/report.pdf',saved=archives[url];contextSources.push({title:'IMF独立评价办公室2004年报告 · PDF第21、63—64、107页（印刷页14、56—57、100）',url,published:'2004-07-29',downloadUrl:saved?.available?'/api/event-source?id='+saved.id:null});
 }
 if(target.code==='TR'){
  series[0].comparisonNote='本图保留BIS原始TRY单位。2001年央行报告使用改革前TL；2005年去六个零，100万旧TL换1新里拉。比较旧报告须先换算单位，不能把去零当作100万倍实际升值。';cautions.push(series[0].comparisonNote);
  for(const [url,title] of [['https://www.tcmb.gov.tr/wps/wcm/connect/4e54e67b-88e4-4d2a-b23d-7530762577c2/2001AR.pdf?MOD=AJPERES','土耳其央行2001年报 · PDF第30、105、119、124页；事后资料，确切公开日未核实'],['https://www3.tcmb.gov.tr/yillikrapor/2016/en/m-0-2.php','土耳其央行2016年报 · 2005年货币改革及去零单位说明，确切公开日未核实']]){const saved=archives[url];contextSources.push({title,url,published:null,downloadUrl:saved?.available?'/api/event-source?id='+saved.id:null});}
 }
 if(target.code==='LK'){
  series[0].comparisonNote='本图为BIS月末LKR/美元：上升表示每美元需要更多卢比。报价升幅与卢比美元价值跌幅的分母不同，不能视为同一百分比；3月7日公告所述230不替代月末原值。';
  series[1].comparisonNote='本图为世界银行年度不含黄金总储备。IMF报告另用“可用官方储备”评估进口及偿债能力，两者范围不同；不能互换，也不能从年度值推算事件当天可动用金额。';cautions.push(series[0].comparisonNote,series[1].comparisonNote);
  const url='https://www.imf.org/-/media/files/publications/cr/2023/english/1lkaea2023001.pdf',saved=archives[url];contextSources.push({title:'IMF国别报告23/116 · PDF第9页及注1（印刷页5）；全文文本已核对，本机PDF下载403，未做本地图像核对',url,published:'2023-03-20',downloadUrl:saved?.available?'/api/event-source?id='+saved.id:null});
 }
 if(target.code==='IS'){
  series[0].comparisonNote='IMF事后评价记载2008年10月外汇市场曾停止正常运作，随后有外汇配给与资本流动限制。本图保留BIS月末ISK/美元报价，不代表当日每笔交易能按该价成交，也不拼接境内外不同市场价格。';
  series[1].comparisonNote='本图为WDI年度不含黄金总储备，不能当作IMF项目净国际储备或事件当天可用外汇。融资支持可能补充总储备；年度总额增加不证明危机未发生或风险已经消失，也不能据此识别融资的净贡献。';
  series[5].comparisonNote='本图为WDI最新保存的年度经常账户/GDP档案。IMF2012年事后报告描述此前外部失衡，使用当时版本；两者并非统一修订口径，差异原因未逐项核实。经常账户不是资本流量，也不是银行负债总额。';cautions.push(series[0].comparisonNote,series[1].comparisonNote,series[5].comparisonNote);
  const url='https://www.imf.org/external/pubs/ft/scr/2012/cr1291.pdf',saved=archives[url];contextSources.push({title:'IMF事后评价12/91 · PDF第3—7页及第28页（总储备与项目净储备分别阅读）',url,published:'2012年4月（封面月份；确切首次公开日未核实）',downloadUrl:saved?.available?'/api/event-source?id='+saved.id:null});
 }
 if(!target.code)cautions.push(target.status==='regional'?'欧元区是区域记录，请用原目录的欧洲主图；不拼接世界银行同码低收入组。':'历史或来源实体尚无严格匹配，不自动并入继承国或借用相邻国家。');
 return {available:target.available,asof,record,target,series,currency,defaultRange,...(target.code==='CY'?{recommendedMetrics:['deposits','unemployment','gdpQoq']}:{}),...(target.code==='JP'?{recommendedMetrics:['gap','propertyReal','japanRiskLoans'],japanHistoryStatus:bankDataRepository(store).status(['japanHistory'])[0]}:{}),...(target.code==='TH'?{thaiReservesStatus:bankDataRepository(store).status(['thaiReserves'])[0]}:{}),events:[...linked,...extra].sort((a,b)=>a.date.localeCompare(b.date)),cautions,contextSources,identity:'本经济体原始指标与案例资料的历史复盘；不是实时版本或危机概率',formalProbabilityPublished:false};
}
