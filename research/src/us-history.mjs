import {sovereignWorksheet} from './sovereign-xlsx.mjs';
import {JST_SOURCE,JST_METHOD} from './jst-panel.mjs';

const common={region:'US',geography:'美国',active:true,vintageCandidate:false,historyStart:'1900-01-01',role:'indicator',definitionStatus:'source_checked'};
const revision='独立长期档案，使用当前取得的历史修订值；不是当年实时发布版本。只保留实际起止期，不与原模型输入自动拼接。';
const fred=(id,sourceId,label,group,frequency,unit,note,extra={})=>({...common,id,sourceId,label,group,frequency,unit,provider:'fred',url:'https://fred.stlouisfed.org/series/'+sourceId,seasonal:'见指标说明',note:note+' '+revision,readingNote:note+' '+revision,...extra});
const derived=(id,label,group,frequency,unit,inputs,transform,note)=>({...common,id,label,group,frequency,unit,provider:'derived',rawFormat:'json',inputs,transform,url:'https://fred.stlouisfed.org/series/'+inputs[0].replace('US_HIST_',''),seasonal:'沿用原序列',note:note+' '+revision,readingNote:note+' '+revision});
const jstSpecs=[
  ['US_JST_GDP','名义GDP · 长期年度','activity','十亿美元','gdp','名义GDP，不是实际GDP增速或固定价GDP。'],
  ['US_JST_LOANS','私人部门贷款 · 长期年度','credit','十亿美元','tloans','非金融私人部门总贷款，按JST美国来源范围；不等同现代社融或广义总债务。'],
  ['US_JST_CREDIT_GDP','私人贷款/GDP · 长期年度','credit','%','creditGdp','100×私人部门贷款/名义GDP；不是BIS单边趋势信贷缺口。'],
  ['US_JST_HOUSE','住宅价格指数 · 长期年度','property','1990=100','hpnom','名义住宅价格指数，历史编制与覆盖见JST原说明。'],
  ['US_JST_REAL_HOUSE','实际住宅价格推算 · 长期年度','property','指数（源1990基期）','realHousePrice','100×名义房价指数/CPI，保留来源基期；不是与BIS2010基期季度房价拼接的序列。'],
  ['US_JST_CPI','消费者价格指数 · 长期年度','rates_prices','1990=100','cpi','年度消费者价格指数，与BLS月度CPI分别展示。'],
  ['US_JST_BANK_ONSET','银行危机首年 · JST历史','institutions','0或1','crisisJST','仅标JST系统性银行危机首年；0不表示危机已结束。不是NBER衰退、市场暴跌或实时风险信号。']
];
export const usHistoryCatalog=[
  fred('US_HIST_CALL','M1301AUSM156NNBR','拆借利率 · NBER平滑历史','rates_prices','M','%','1900—1934原档案；采用Macaulay 43项平滑，可能使用两侧信息，仅供历史背景，不作为实时预测输入。不是现代联邦基金利率。',{role:'context_reference',predictorEligibility:'context_only_smoothed'}),
  fred('US_HIST_CP','M13002US35620M156NNBR','纽约商业票据利率 · NBER历史','rates_prices','M','%','1900—1971原档案；1924年前后及1942年起票据期限/编制范围改变，已在已核实边界断线；不是现代同一评级同一期限商业票据。',{sourceBreakDates:['1924-01-01','1942-01-01']}),
  fred('US_HIST_USREC','USREC','NBER衰退月标记 · 长期历史','activity','M','0或1','峰值后首月至谷底月为1，事后标签；历史衰退与系统性银行危机分开。保留1854年以来来源以识别1900前已开始的区间。',{historyStart:'1854-12-01',role:'reference'}),
  fred('US_HIST_INDPRO','INDPRO','工业生产指数 · 长期历史','activity','M','2022=100','季调月度工业生产总指数；当前来源基期2022，实际起点1919-01。'),
  fred('US_HIST_CPI','CPIAUCNS','消费者价格指数 · 长期历史','rates_prices','M','1982—1984=100','BLS全城市消费者CPI-U，未季调，实际起点1913-01。'),
  fred('US_HIST_AAA','AAA','Aaa公司债收益率 · 长期历史','credit_premium','M','%','Moody’s Aaa已发行公司债月度收益率，未季调；实际起点1919-01，按来源许可用于私人研究。'),
  fred('US_HIST_BAA','BAA','Baa公司债收益率 · 长期历史','credit_premium','M','%','Moody’s Baa已发行公司债月度收益率，未季调；实际起点1919-01，按来源许可用于私人研究。'),
  fred('US_HIST_UNRATE','UNRATE','失业率 · 长期历史','employment','M','%','BLS季调失业率，实际起点1948-01；没有拼入早期估算或不同统计定义的失业率。'),
  fred('US_HIST_GS10','GS10','10年期国债收益率 · 长期历史','rates_prices','M','%','月均恒定期限国债收益率，未季调，实际起点1953-04。'),
  fred('US_HIST_TB3MS','TB3MS','3个月国库券利率 · 长期历史','rates_prices','M','%','月均二级市场国库券贴现利率，未季调，实际起点1934-01；不是现代SOFR。'),
  fred('US_HIST_GDPC1','GDPC1','实际GDP · 长期历史','activity','Q','十亿2017链式美元（年率）','BEA季调年率实际GDP水平，实际起点1947Q1；不是季度增长率。'),
  fred('US_HIST_M2','M2SL','M2余额 · 长期历史','credit','M','十亿美元','季调M2月度余额，实际起点1959-01；不等于早期货币定义，现代制度和统计变化按原来源阅读。'),
  derived('US_HIST_INDPRO_YOY','工业生产同比 · 长期历史','activity','M','%',['US_HIST_INDPRO'],'yoy','按相同日历月原指数计算同比，首12个月没有同比时留空。'),
  derived('US_HIST_CPI_YOY','CPI同比 · 长期历史','rates_prices','M','%',['US_HIST_CPI'],'yoy','按相同日历月未季调CPI计算同比，首12个月留空。'),
  derived('US_HIST_GDP_YOY','实际GDP同比 · 长期历史','activity','Q','%',['US_HIST_GDPC1'],'yoy','同一季度相对上年同季的实际GDP水平变化，不是季调环比年化。'),
  derived('US_HIST_BAA_AAA','Baa减Aaa信用利差 · 长期历史','credit_premium','M','百分点',['US_HIST_BAA','US_HIST_AAA'],'difference','同月两档公司债收益率之差；包含期限、流动性和样本差异，不是纯违约概率。'),
  derived('US_HIST_TERM_SPREAD','10年减3个月利差 · 长期历史','rates_prices','M','百分点',['US_HIST_GS10','US_HIST_TB3MS'],'difference','同月恒定期限国债收益率减国库券贴现利率；实际共同起点1953-04，早于此时不造值，不冒充1900年已有同一条收益率曲线。'),
  ...jstSpecs.map(([id,label,group,unit,sourceKey,note])=>({...common,id,label,group,unit,sourceKey,frequency:'Y',provider:'us_history_jst',url:JST_METHOD.sourcePage,downloadUrl:JST_SOURCE.url,rawFormat:'xlsx',seasonal:'年度历史编制值',periodConvention:'统计年（年度坐标不代表年初已知）',role:sourceKey==='crisisJST'?'reference':'indicator',note:note+' '+revision+' 年度资料实际止期由工作簿决定，不补成月度。来源JST R6，CC BY-NC-SA 4.0，私人非商业研究；历史断点尚未完整编码。',readingNote:note+' '+revision+' JST年度原值/推算，不是当年已知；美国GDP与贷款单位为十亿美元。许可CC BY-NC-SA 4.0。'}))
];
for(const s of usHistoryCatalog.filter(s=>s.provider==='derived')){const first=usHistoryCatalog.find(p=>p.id===s.inputs[0]);s.url=first.url;}

export function parseUSJst(bytes){
  const sheet=sovereignWorksheet(bytes);if(sheet.name!=='Sheet1')throw Error('JST工作表名称变化');
  const header=new Map([...sheet.rows[0].cells].map(([column,cell])=>[cell.value,column])),required=['year','iso','gdp','tloans','hpnom','cpi','crisisJST'];
  if(required.some(name=>!header.has(name)))throw Error('JST美国历史必需字段缺失');
  const records=[],seen=new Set();
  for(const row of sheet.rows.slice(1)){
    if(row.cells.get(header.get('iso'))?.value!=='USA')continue;
    const get=name=>{const cell=row.cells.get(header.get(name));if(cell?.formula)throw Error('JST原值出现公式');const value=cell?.value??null;if(value!==null&&(typeof value!=='number'||!Number.isFinite(value)))throw Error('JST原值类型错误');return value;};
    const year=get('year');if(!Number.isInteger(year)||year<1870||year>new Date().getUTCFullYear()||seen.has(year))throw Error('JST美国年份错误');seen.add(year);
    const values=Object.fromEntries(required.filter(name=>!['year','iso'].includes(name)).map(name=>[name,get(name)]));
    if(values.crisisJST!==null&&values.crisisJST!==0&&values.crisisJST!==1)throw Error('JST危机首年必须为0/1或缺失');
    records.push({year,...values,creditGdp:Number.isFinite(values.gdp)&&values.gdp>0&&Number.isFinite(values.tloans)?100*values.tloans/values.gdp:null,realHousePrice:Number.isFinite(values.hpnom)&&Number.isFinite(values.cpi)&&values.cpi>0?100*values.hpnom/values.cpi:null});
  }
  records.sort((a,b)=>a.year-b.year);if(records[0]?.year!==1870||records.at(-1)?.year<2020||records.some((row,i)=>row.year!==1870+i))throw Error('JST美国年度位置缺失');
  return Object.fromEntries(jstSpecs.map(([id,,,,key])=>[id,records.map(row=>[row.year+'-01-01',row[key]])]));
}
export function createUSHistoryCollector({fetcher=fetch}={}){
  let request;
  return async spec=>{
    request??=(async()=>{const response=await fetcher(JST_SOURCE.url,{signal:AbortSignal.timeout(25000)});if(!response.ok)throw Error('JST历史源 HTTP '+response.status);const raw=Buffer.from(await response.arrayBuffer());if(raw.length>15_000_000)throw Error('JST历史源文件过大');return {raw,records:parseUSJst(raw)};})();
    const source=await request;if(!source.records[spec.id])throw Error('美国年度指标选择错误');
    return {raw:source.raw,records:source.records[spec.id],identity:{basis:'JST R6美国年度独立历史档案',sourceKey:spec.sourceKey,license:'CC BY-NC-SA 4.0',yearIsNotPublicationDate:true}};
  };
}
