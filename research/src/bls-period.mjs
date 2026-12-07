import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
import {BLS_CONVENTION} from './bls-catalog.mjs';
const directory=new URL('../data/bls-evidence/',import.meta.url);
const manifest=()=>JSON.parse(readFileSync(new URL('manifest.json',directory),'utf8'));
// Only these editions have had their recall and response windows checked against the report.
const editions={
 '2008-10-01':{file:'oct2008.pdf',round:'2008年10月调查',reportDate:'2008-11-07',recall:'2008年第三季度',response:'2008-09-23 — 2008-10-07',pages:'1、3、5',original:{standards:65,demand:-26},drivers:{standards:'银行报告经济与企业前景转弱、市场融资受阻及资本与流动性约束推动标准收紧。',demand:'银行报告固定投资、并购和企业重组融资需求下降。'}},
 '2011-10-01':{file:'oct2011.pdf',round:'2011年10月调查',reportDate:'2011-10-06',recall:'2011年第三季度',response:'2011-09-05 — 2011-09-27',pages:'1、2',original:{standards:16,demand:-8},drivers:{standards:'银行报告主权债务紧张背景下融资条件和流动性管理受压，以及经济前景恶化。',demand:'原报告记录企业贷款需求由净增加转为净减少；具体因素需结合企业需求章节。'}},
 '2026-10-01':{file:'oct2026.html',round:'2026年10月调查',reportDate:'2026-10-27',recall:'2026年第三季度',response:'2026-09-21 — 2026-10-06',pages:null,original:{standards:9,demand:-6},drivers:{standards:'银行报告风险感知上升和风险容忍度下降推动企业贷款标准收紧。',demand:'原报告将企业贷款需求下降主要与较高利率联系；这是参调银行的调查解释。'}}
};
export function blsEvidence(name){
 const source=manifest().documents.find(s=>s.file===name);if(!source)return null;
 const bytes=readFileSync(new URL(name,directory));if(hash(bytes)!==source.sha256)throw Error('BLS原文指纹不符');return{...source,bytes};
}
export function blsSnapshotDetails(store,snapshot,spec){
 if(!spec.blsMetric)return null;
 const docs=manifest().documents;
 const observationSources=Object.fromEntries(snapshot.records.map(([date])=>{
  const edition=editions[date],q=Math.floor((Number(date.slice(5,7))-1)/3)+1,source=docs.find(s=>s.file===(edition?.file||'guide.pdf'));
  if(!source)throw Error('BLS口径证据未就绪');
  const periodLabel=date.slice(0,4)+'Q'+q+' 来源公布轮次'+(edition?' · '+edition.round:' · BLS调查');
  const coverage=edition?'原报告回顾'+edition.recall+'；问卷答复期 '+edition.response+'；报告发布 '+edition.reportDate+'。':'B3问卷回顾此前三个月；该轮精确回顾期、答复期及报告公布日尚未逐期核实，不机械改写为上一季度。';
  const reportNote=edition?'原报告列示本项 '+edition.original[spec.blsMetric]+'%（净差额，四舍五入）；当前修订历史数值另列，二者不强制相等。':'';
  return[date,{surveyRound:true,periodLabel,publicationDate:null,sourcePageDate:edition?.reportDate||null,reportPublicationDate:edition?.reportDate||null,recallPeriod:edition?.recall||null,responseWindow:edition?.response||null,originalReportedValue:edition?.original[spec.blsMetric]??null,sourcePages:edition?.pages||null,url:source.url,downloadUrl:'/api/bls-evidence?name='+source.file,sourceHash:source.sha256,coverage,valueNote:coverage+' '+reportNote+' 当前为ECB统一分母方法下的修订历史值；这份报告日期不作当前数值首次公布日。',reportedDrivers:edition?.drivers[spec.blsMetric]||null,reportNote,versionNote:'原报告只作调查时间与参调银行解释的证据，不能替代当前ECB修订数据版本。'}];
 }));
 return{periodConvention:BLS_CONVENTION,identity:{basis:'ECB BLS当前WFNET修订历史，公布轮次为来源季度标签；非逐期实时版本'},observationSources};
}
