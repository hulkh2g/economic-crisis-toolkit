import {usHistoryCatalog} from './us-history.mjs';
import {historicalGdpReleases} from './nbs-release.mjs';
import {NYFED_REFERENCE} from './nyfed-reference.mjs';
import {yieldCatalog} from './sovereign-yields.mjs';
import {irelandMacroCatalog} from './ireland-data.mjs';
import {chinaPriceCatalog} from './china-price-catalog.mjs';
import {marketCatalog} from './market-catalog.mjs';
import {blsCatalog} from './bls-catalog.mjs';
import {cyprusCatalog} from './cyprus-data.mjs';
import {nbsDatabaseCatalog} from './nbs-database-catalog.mjs';
import {chinaFinanceCatalog} from './china-finance.mjs';
export const groups=[
 ['credit','信贷扩张'],['debt_service','偿债负担'],['property','房地产'],['sovereign','政府偿债'],['foreign_funding','外币融资'],['institutions','机构脆弱性'],['credit_premium','企业信用溢价'],['lending','贷款供给'],['rates_prices','利率与通胀'],['stress_flows','金融压力与资金流'],['orders','订单与经营'],['employment','就业先行'],['activity','实体经济确认']
].map(([id,label])=>({id,label,core:id!=='activity'}));
export const regions=[{id:'US',label:'美国'},{id:'CN',label:'中国'},{id:'EA',label:'欧洲（逐系列注明地域）'}];
const base={provider:'fred',seasonal:'见来源定义',active:true,vintageCandidate:true,definitionStatus:'source_catalogued',role:'indicator',historyStart:'1960-01-01'};
const fred=(id,label,group,frequency,unit,extra={})=>({...base,id,sourceId:id,label,group,frequency,unit,region:'US',geography:'美国',url:'https://fred.stlouisfed.org/series/'+id,...extra});
const derived=(id,label,group,frequency,unit,inputs,transform,extra={})=>({...base,id,label,group,frequency,unit,provider:'derived',region:'US',geography:'美国',inputs,transform,url:'https://fred.stlouisfed.org/series/'+inputs[0],...extra});
const ciss=(id,region,area,geography)=>({id,region,label:geography+'金融压力（ECB新CISS）',group:'stress_flows',frequency:'D',unit:'指数',provider:'ecb',sourceKey:'CISS.D.'+area+'.Z0Z.4F.EC.SS_CIN.IDX',sourceUnit:'PURE_NUMB',geography,seasonal:'市场指标综合',active:true,vintageCandidate:false,url:'https://data.ecb.europa.eu/data/datasets/CISS/CISS.D.'+area+'.Z0Z.4F.EC.SS_CIN.IDX',downloadUrl:'https://data-api.ecb.europa.eu/service/data/CISS/D.'+area+'.Z0Z.4F.EC.SS_CIN.IDX?format=csvdata&startPeriod=1994-01-01',note:'ECB新版CISS综合金融市场压力指数；不是危机发生概率，也不等同系统性银行危机标签。中国序列按日观察、每周更新；欧元区为可变成员组成口径。'});
const bis=(region,area,geography,type)=>{
 const gap=type==='gap',flow=gap?'WS_CREDIT_GAP':'WS_DSR',key='Q.'+area+(gap?'.P.A.C':'.P');
 return {id:region+(gap?'_CREDIT_GAP':'_DSR'),region,label:gap?'私人非金融部门信贷/GDP缺口':'私人非金融部门偿债率（BIS）',group:gap?'credit':'debt_service',frequency:'Q',unit:gap?'百分点':'%收入',provider:'bis',geography,seasonal:'不季调',active:true,vintageCandidate:false,sourceDimensions:{FREQ:'Q',BORROWERS_CTY:area,...(gap?{TC_BORROWERS:'P',TC_LENDERS:'A',CG_DTYPE:'C',COLLECTION:'E',UNIT_MEASURE:'770'}:{DSR_BORROWERS:'P',UNIT_MEASURE:'367'}),UNIT_MULT:'0'},url:'https://data.bis.org/topics/'+(gap?'CREDIT_GAPS':'DSR'),downloadUrl:'https://stats.bis.org/api/v1/data/'+flow+'/'+key+'/all?format=csv',note:gap?'信贷/GDP比率减去单边HP长期趋势，反映信贷偏离程度；不是当期信贷增长率，也不是危机概率。最新修订历史值不能当成实时历史版本。':'利息与本金摊还/收入的BIS估计，含固定剩余期限等假设；重点比较本国随时间的变化，不据绝对水平直接横比各国。不等同美国家庭部门TDSP。'};
};
export const catalog=[
 bis('US','US','美国','gap'),bis('US','US','美国','dsr'),bis('CN','CN','中国','gap'),bis('CN','CN','中国','dsr'),bis('EA','XM','BIS欧元区口径','gap'),
 ciss('US_CISS','US','US','美国'),
 ciss('CN_CISS','CN','CN','中国'),
 ciss('EA_CISS','EA','U2','欧元区'),
 ...[['EA21_ESI','BS-ESI-I','欧元区21国经济景气指数','指数（长期均值100）'],['EA21_INDUSTRY_CONFIDENCE','BS-ICI-BAL','欧元区21国工业信心','净差额·百分点'],['EA21_CONSUMER_CONFIDENCE','BS-CSMCI-BAL','欧元区21国消费者信心','净差额·百分点']].map(([id,indic,label,unit])=>({id,label,unit,group:'orders',region:'EA',geography:'EA21固定组成历史口径',frequency:'M',provider:'eurostat',url:'https://ec.europa.eu/eurostat/databrowser/view/ei_bssi_m_r2/default/table',downloadUrl:'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/ei_bssi_m_r2?lang=EN&geo=EA21&indic='+indic+'&s_adj=SA',sourceDimensions:{geo:'EA21',indic,s_adj:'SA',freq:'M'},seasonal:'季调',active:true,vintageCandidate:false,note:'欧洲委员会DG ECFIN企业和消费者调查；景气与信心不是危机发生概率。ESI及各分项有组成重叠，不能作为互相独立的证据重复计数。最新版本的季调与长期标准化会修订历史值。'})),
 fred('STLFSI4','金融压力指数','stress_flows','W','指数',{seasonal:'不季调',historyStart:'1993-01-01',note:'0附近是构造期平均压力，不是危机分界线；综合指数与其组成指标不作为独立证据重复加权。'}),
 fred('T10Y3M','10年减3个月国债利差','rates_prices','D','百分点',{seasonal:'不季调'}),
 fred('GS10','10年期国债收益率（月均）','rates_prices','M','%',{seasonal:'不季调'}),
 fred('TB3MS','3个月国库券利率（月均）','rates_prices','M','%',{seasonal:'不季调'}),
 derived('US_TERM_SPREAD','10年减3个月国债利差（月均）','rates_prices','M','百分点',['GS10','TB3MS'],'difference',{seasonal:'不季调',note:'GS10减TB3MS；TB3MS为贴现基础报价，与日度T10Y3M定义不完全相同。'}),
 fred('UNRATE','失业率','employment','M','%',{seasonal:'季调',role:'confirming'}),
 fred('INDPRO','工业生产指数','activity','M','2017=100',{seasonal:'季调'}),
 derived('INDPRO_YOY','工业产出同比','activity','M','%',['INDPRO'],'yoy',{seasonal:'季调指数计算'}),
 fred('QUSPAM770A','私人非金融部门信贷/GDP','credit','Q','%',{seasonal:'不季调',note:'BIS总私人非金融部门信贷，季度标签与实际可得日期不同。'}),
 fred('TDSP','家庭偿债支出/可支配收入','debt_service','Q','%',{seasonal:'季调',coverage:'家庭部门；不等同全私人部门BIS DSR',note:'当前方法有效历史起于2005年；2024Q2发布起改用信用局数据方法，不与旧法序列无说明拼接。'}),
 fred('USSTHPI','FHFA全交易房价指数','property','Q','1980Q1=100',{seasonal:'不季调'}),
 fred('HOUST','私人住宅新开工','property','M','千套·年率',{seasonal:'季调年率'}),
 fred('PERMIT','私人住宅建筑许可','property','M','千套·年率',{seasonal:'季调年率'}),
 fred('MSACSR','新建住房待售月数','property','M','月',{seasonal:'季调'}),
 fred('DRSFRMACBS','住宅抵押贷款拖欠率','institutions','Q','%',{seasonal:'季调'}),
 fred('FYOINT','联邦利息支出','sovereign','Y','百万美元',{seasonal:'不季调',periodConvention:'财政年末',note:'财政年度日期保持源文件年末日期，不能当成每一天的实际流量。'}),
 fred('FYFR','联邦财政收入','sovereign','Y','百万美元',{seasonal:'不季调',periodConvention:'财政年末'}),
 derived('US_INTEREST_REVENUE','联邦利息支出/收入','sovereign','Y','%',['FYOINT','FYFR'],'ratio100',{periodConvention:'财政年末',note:'同一财政年度两项流量之比，不等同政府总债务偿还额。'}),
 fred('DTWEXBGS','广义美元指数','foreign_funding','D','2006-01=100',{seasonal:'不季调',role:'context_proxy',coverage:'美元汇率背景，不能替代跨币种融资利差或直接偿债能力'}),
 fred('SOFR','有担保隔夜融资利率','foreign_funding','D','%',{seasonal:'不季调',role:'funding_rate',note:'美元有担保市场利率；不等同跨境美元融资成本。'}),
 fred('DRALACBS','全部贷款拖欠率','institutions','Q','%',{seasonal:'季调'}),
 fred('DPSACBW027SBOG','商业银行存款','stress_flows','W','十亿美元',{seasonal:'季调'}),
 {id:'US_EBP',sourceId:'ebp',label:'超额债券溢价 EBP',group:'credit_premium',region:'US',geography:'美国',frequency:'M',unit:'百分点',provider:'fed_ebp',url:'https://www.federalreserve.gov/econres/notes/feds-notes/updating-the-recession-risk-and-the-excess-bond-premium-20161006.html',downloadUrl:'https://www.federalreserve.gov/econres/notes/feds-notes/ebp_csv.csv',active:true,vintageCandidate:false,seasonal:'研究估计',note:'美联储研究序列；历史重估会变化，不能直接当作历史实时可得数值。'},
 fred('DRTSCILM','大中型企业贷款标准收紧净比例','lending','Q','%',{seasonal:'不季调',note:'SLOOS调查净比例；观测季度不等于调查公告日。'}),
 fred('FEDFUNDS','有效联邦基金利率','rates_prices','M','%',{seasonal:'不季调'}),
 fred('CPIAUCSL','消费者价格指数','rates_prices','M','1982—1984=100',{seasonal:'季调'}),
 derived('US_CPI_YOY','消费者价格同比','rates_prices','M','%',['CPIAUCSL'],'yoy',{seasonal:'季调指数计算'}),
 fred('AMTMNO','制造业新订单','orders','M','百万美元',{seasonal:'季调',note:'新订单金额，不是PMI扩散指数。'}),
 fred('NEWORDER','非国防资本品新订单（除飞机）','orders','M','百万美元',{seasonal:'季调'}),
 fred('ICSA','首次申请失业救济人数','employment','W','人',{seasonal:'季调'}),
 fred('CCSA','持续申请失业救济人数','employment','W','人',{seasonal:'季调'}),
 fred('AWHMAN','制造业每周平均工时','employment','M','小时',{seasonal:'季调'}),
 fred('TEMPHELPS','临时帮助服务就业','employment','M','千人',{seasonal:'季调'}),
 fred('GDPC1','实际GDP','activity','Q','十亿美元·2017价·年率',{seasonal:'季调年率'}),
 fred('USREC','NBER衰退月标记','activity','M','0或1',{seasonal:'不季调',role:'reference',note:'从峰值后第一个月起至谷底月为1；是事后认定标签，不是当时已经公布的危机信号。'}),
 fred('QCNPAM770A','私人非金融部门信贷/GDP','credit','Q','%',{region:'CN',geography:'中国',seasonal:'不季调'}),
 fred('QCNR628BIS','实际住宅价格指数','property','Q','2010=100',{region:'CN',geography:'中国',seasonal:'不季调',vintageCandidate:false}),
 fred('QCNN628BIS','名义住宅价格指数','property','Q','2010=100',{region:'CN',geography:'中国',seasonal:'不季调',vintageCandidate:false}),
 fred('DEXCHUS','人民币/美元汇率','foreign_funding','D','人民币/美元',{region:'CN',geography:'中国',seasonal:'不季调',role:'context_proxy',note:'汇率变动不直接等同于外币融资成本；历史汇率制度变化需要结合事件阅读。'}),
 fred('CHNCPIALLMINMEI','消费者价格指数（OECD）','rates_prices','M','2015=100',{region:'CN',geography:'中国',seasonal:'不季调'}),
 fred('CHNLOLITOAASTSAM','综合领先指标（OECD）','orders','M','指数（长期均值约100）',{region:'CN',geography:'中国',seasonal:'季调、振幅调整',historyStart:'1992-05-01',vintageCandidate:false,note:'OECD增长周期综合领先指标，长期均值约100；100不是危机阈值，也不是危机概率。历史标准化、季调和末端估计会修订，不能以最新版本冒充当时可得值。'}),
 fred('CHNREC','增长下行周期标记（已停更）','activity','M','0或1',{region:'CN',geography:'中国·OECD参考周期口径',seasonal:'不季调',historyStart:'1978-01-01',vintageCandidate:false,role:'reference',verifiedEnd:'2022-09-01',note:'FRED按OECD参考转折点编码的增长周期，峰值月排除、谷底月包括；不是GDP负增长或中国官方衰退认定，也不是银行危机。已停更至2022-09；末段无已知谷底，不能当作2022年已恢复或延伸为当前状态。'}),
 fred('CHNLORSGPRTSTSAM','参考GDP相对趋势（OECD，历史）','activity','M','指数（趋势约100）',{region:'CN',geography:'中国·OECD月度处理参考序列',seasonal:'季调、相对趋势',historyStart:'1978-01-01',vintageCandidate:false,role:'context_reference',note:'OECD处理的参考GDP相对趋势月度序列，不是国家统计局月度GDP，也不是领先指标CLI。当前来源末期2024-02，不能当作2026年现状；去趋势和末端估计会修订，不是历史实时版本。'}),
 fred('CHNBSCICP02STSAM','制造业信心净差额（OECD）','orders','M','净差额·百分点',{region:'CN',geography:'中国',seasonal:'季调',historyStart:'2000-02-01',vintageCandidate:false,note:'OECD制造业调查国家信心指标，单位为净差额；不是以50为荣枯线的PMI指数。与综合领先指标可能存在输入重叠，不作为互相独立证据重复加权。'}),
 ...[['CN_NBS_GDP_YOY','gdp_yoy','实际GDP当季同比'],['CN_NBS_GDP_QOQ','gdp_qoq','实际GDP季调环比']].map(([id,sourceKey,label])=>({id,sourceKey,label,group:'activity',region:'CN',geography:'中国大陆（国家统计局核算范围）',frequency:'Q',unit:'%',provider:'nbs_release',nbsCategory:'gdp',url:'https://www.stats.gov.cn/sj/zxfb/',downloadUrl:'https://www.stats.gov.cn/sj/zxfb/',seasonal:sourceKey==='gdp_qoq'?'季调，非年化':'不季调，当季同比',active:true,vintageCandidate:false,role:'confirming',historyStart:'1992-01-01',note:'从国家统计局最新季度核算发布的历史表直接读取；仅覆盖该表所列年份，不拼接旧发布冒充一致修订全史。每个观测标明该版发布日期与原文；不是在季度内某天已经知道的结果。'})),
 ...[['CN_NBS_PROPERTY_INVEST_YTD','property_investment_ytd','房地产开发投资累计同比'],['CN_NBS_PROPERTY_STARTS_YTD','property_starts_ytd','房屋新开工面积累计同比'],['CN_NBS_PROPERTY_SALES_AREA_YTD','property_sales_area_ytd','新建商品房销售面积累计同比'],['CN_NBS_PROPERTY_SALES_VALUE_YTD','property_sales_value_ytd','新建商品房销售额累计同比'],['CN_NBS_PROPERTY_FUNDS_YTD','property_funds_ytd','房地产企业到位资金累计同比'],['CN_NBS_PROPERTY_INVENTORY','property_inventory','商品房待售面积（月末）']].map(([id,sourceKey,label])=>({id,sourceKey,label,group:'property',region:'CN',geography:'中国大陆（国家统计局调查范围）',frequency:'M',unit:sourceKey==='property_inventory'?'万平方米':'%',provider:'nbs_release',nbsCategory:'property',url:'https://www.stats.gov.cn/sj/zxfb/',downloadUrl:'https://www.stats.gov.cn/sj/zxfb/',seasonal:'不季调',active:true,vintageCandidate:false,periodConvention:sourceKey==='property_inventory'?'月末存量':'年初至当月累计',note:sourceKey==='property_inventory'?'国家统计局月末待售面积存量，不是当月新增库存。仅显示实际取得的发布档案；历史尚未补齐，不以空白为零。':'国家统计局年初至当月累计同比，不是单月同比；1—2月合并发布，单独1月缺失不补值。历次公开发布档案逐点保留版本和来源，不等同一致修订全史；可比口径变化见各次原文。当前早期历史尚未补齐。'})),
 ...historicalGdpReleases.flatMap(release=>release.sourceKeys.map(sourceKey=>({id:'CN_NBS_GDP_'+(sourceKey==='gdp_yoy'?'YOY':'QOQ')+'_'+release.id,sourceKey,label:(sourceKey==='gdp_yoy'?'实际GDP当季同比':'实际GDP季调环比')+' · '+release.id+'发布版',group:'activity',region:'CN',geography:'中国大陆（国家统计局核算范围）',frequency:'Q',unit:'%',provider:'nbs_release',nbsCategory:'gdp-fixed-'+release.id,fixedHistoricalRelease:release.id,evidenceMetricId:sourceKey==='gdp_yoy'?'CN_NBS_GDP_YOY':'CN_NBS_GDP_QOQ',url:release.url,downloadUrl:release.url,seasonal:sourceKey==='gdp_qoq'?'季调，非年化':'不季调，当季同比',active:true,vintageCandidate:false,role:'context_reference',historyStart:release.firstYear+'-01-01',note:'国家统计局页面标注发布于'+release.publicationDate+'；本机事后取得的单份发布表，只覆盖'+release.firstYear+'—'+release.lastYear+'年本表列出的季度。不是当前统一修订全史，也不代表当时已在本机保存；与其他发布版分别展示，不拼接、不外推。'}))),
 fred('CHNPROINDMISMEI','工业生产指数（OECD）','activity','M','2015=100',{region:'CN',geography:'中国',seasonal:'季调',active:false,note:'该候选源返回404，尚未接通；中国工业数据需另行核实统计局来源。'}),
 fred('QXMPAM770A','欧元区私人非金融部门信贷/GDP','credit','Q','%',{region:'EA',geography:'BIS欧元区口径',seasonal:'不季调'}),
 fred('QXMR628BIS','欧元区实际住宅价格指数','property','Q','2010=100',{region:'EA',geography:'BIS欧元区口径',seasonal:'不季调',vintageCandidate:false}),
 fred('QXMN628BIS','欧元区名义住宅价格指数','property','Q','2010=100',{region:'EA',geography:'BIS欧元区口径',seasonal:'不季调',vintageCandidate:false}),
 fred('ECBDFR','欧洲央行存款便利利率','rates_prices','D','%',{region:'EA',geography:'欧洲央行适用成员',seasonal:'不季调'}),
 fred('DEXUSEU','美元/欧元汇率','foreign_funding','D','美元/欧元',{region:'EA',geography:'欧元',seasonal:'不季调',role:'context_proxy'}),
 {id:'EA21_UNRATE',label:'欧元区21国失业率',group:'employment',region:'EA',geography:'EA21固定组成历史口径',frequency:'M',unit:'%',provider:'eurostat',url:'https://ec.europa.eu/eurostat/databrowser/view/une_rt_m/default/table',downloadUrl:'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/une_rt_m?lang=EN&geo=EA21&sex=T&age=TOTAL&unit=PC_ACT&s_adj=SA',sourceDimensions:{freq:'M',geo:'EA21',sex:'T',age:'TOTAL',unit:'PC_ACT',s_adj:'SA'},seasonal:'季调',active:true,vintageCandidate:false,note:'实际非空观测决定最新期，不能取时间维度的最后一个空位置。'},
 {id:'EA20_INDPRO',label:'欧元区20国工业生产指数',group:'activity',region:'EA',geography:'EA20固定组成历史口径',frequency:'M',unit:'2021=100',provider:'eurostat',url:'https://ec.europa.eu/eurostat/databrowser/view/sts_inpr_m/default/table',downloadUrl:'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/sts_inpr_m?lang=EN&geo=EA20&nace_r2=B-D&unit=I21&s_adj=SCA&indic_bt=PRD&sinceTimePeriod=1994-01',sourceDimensions:{freq:'M',geo:'EA20',nace_r2:'B-D',unit:'I21',s_adj:'SCA',indic_bt:'PRD'},seasonal:'季调与日历调整',active:true,vintageCandidate:false,note:'采矿、制造、电力燃气（NACE B-D），不含建筑业。EA20不同于失业率EA21口径。原始档案保留来源估计/初步/修订状态。'},
 derived('EA20_INDPRO_YOY','欧元区20国工业产出同比','activity','M','%',['EA20_INDPRO'],'yoy',{region:'EA',geography:'EA20固定组成历史口径',seasonal:'季调与日历调整指数计算',vintageCandidate:false,url:'https://ec.europa.eu/eurostat/databrowser/view/sts_inpr_m/default/table',note:'按同一日历月指数计算同比，不是Eurostat仅日历调整口径的官方同比序列。'}),
 {id:'EA20_GDP_QOQ',label:'欧元区20国实际GDP环比',group:'activity',region:'EA',geography:'EA20固定组成历史口径',frequency:'Q',unit:'%',provider:'eurostat',url:'https://ec.europa.eu/eurostat/databrowser/view/namq_10_gdp/default/table',downloadUrl:'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/namq_10_gdp?lang=EN&geo=EA20&na_item=B1GQ&unit=CLV_PCH_PRE&s_adj=SCA&sinceTimePeriod=1994-Q1',sourceDimensions:{freq:'Q',geo:'EA20',na_item:'B1GQ',unit:'CLV_PCH_PRE',s_adj:'SCA'},seasonal:'季调与日历调整',active:true,vintageCandidate:false,role:'confirming',note:'链式实际量环比，非年化。连续两季负增长与CEPR的综合衰退认定不同。原始档案保留来源估计/初步/修订状态。'}
, ...[['NYFED_RECESSION_12M','纽约联储：12个月后处于衰退概率','%','probability'],['NYFED_TERM_SPREAD','纽约联储：10年减3个月债券等价利差','百分点','spread']].map(([id,label,unit,sourceKey])=>({id,label,unit,sourceKey,provider:'nyfed',group:'rates_prices',region:'US',geography:'美国',frequency:'M',historyStart:'1960-01-01',active:true,vintageCandidate:false,role:'context_reference',seasonal:'月均利差映射的外部研究',url:NYFED_REFERENCE.page,downloadUrl:NYFED_REFERENCE.csv,note:sourceKey==='probability'?'按信息月排列，对应12个月后的目标月处于衰退概率；不是未来12个月累计新起始或全球危机概率。纽约联储研究输出，非其官方预测；当前历史版本不是当年实时预测。':'同源10年国债收益率减3个月债券等价收益率，不与FRED贴现口径利差无说明拼接；输入与其概率输出不是独立证据。'})),
 ...yieldCatalog, ...irelandMacroCatalog, ...chinaPriceCatalog, ...marketCatalog, ...blsCatalog, ...cyprusCatalog
 ,...nbsDatabaseCatalog,...chinaFinanceCatalog,...usHistoryCatalog
].filter(s=>s.active!==false);
export function coverageMatrix(status){
 return regions.flatMap(region=>groups.filter(g=>g.core).map(group=>{const found=status.filter(s=>s.region===region.id&&s.group===group.id),connected=found.filter(s=>s.snapshot);return {region:region.id,regionLabel:region.label,group:group.id,groupLabel:group.label,status:connected.length?'partial':'missing',connected:connected.length,catalogued:found.length,series:found.map(s=>s.id),note:connected.length?'仅表示部分明确序列可用，不代表本组全部要素或实时覆盖完整':'尚无已验证的有效快照'};}));
}
