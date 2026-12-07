import {marketAssociations,additionalMarketMetrics} from './market-associations.js';
export const eventMetrics=event=>[...new Set([...event.metrics,...additionalMarketMetrics(event)])];
const day=86400000,stamp=s=>Date.parse(s+'T00:00:00Z'),iso=t=>new Date(t).toISOString().slice(0,10);
const surveyRound=series=>['SLOOS调查轮次','BLS调查公布轮次'].includes(series.periodConvention);
export const isReference=event=>['数据发布','事后认定'].includes(event.kind);
export function eventRole(event){return ({'政策应对':'政策应对','政策调整':'政策调整','政策公告':'政策公告','政策实施':'政策实施','政策沟通':'政策沟通','制度调整':'制度变动','公共卫生限制':'活动限制','主权风险':'主权风险','债务重组':'债务重组','市场结构变化':'市场结构变化','偿付中断':'偿付中断（风险实现）','偿付恢复':'偿付恢复','融资支付':'融资支付','汇率压力':'汇率压力','外部冲击':'外部冲击','风险处置':'风险处置','金融机构':'机构风险/处置','风险披露':'风险披露（非风险起点）','数据发布':'数据发布','事后认定':'事后认定'})[event.kind]||'风险事件';}
export function metricLink(event,id){return marketAssociations[event.id]?.[id]||event.metricLinks?.[id]||event.metricLinks?.[id==='INDPRO_YOY'?'INDPRO':id];}
const months=(event,id)=>event.contextPeriods?.[id]||event.contextPeriods?.[id==='INDPRO_YOY'?'INDPRO':id]||[];
export function observationPeriod(series,date){
 const year=Number(date.slice(0,4)),month=Number(date.slice(5,7)),endOfMonth=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10),f=series.frequencyCode||({'月度':'M','季度':'Q','年度':'Y','周度':'W','日度':'D'})[series.frequency]||series.frequency;
 if(f==='Q'){const q=Math.floor((month-1)/3);return {start:`${year}-${String(q*3+1).padStart(2,'0')}-01`,end:new Date(Date.UTC(year,(q+1)*3,0)).toISOString().slice(0,10),frequency:f};}
 if(f==='M')return {start:series.periodConvention==='年初至当月累计'?year+'-01-01':date.slice(0,7)+'-01',end:endOfMonth,frequency:f};
 if(f==='Y')return series.periodConvention==='财政年末'?{start:iso(Date.UTC(year-1,month-1,Number(date.slice(8,10)))+day),end:date,frequency:f}:{start:year+'-01-01',end:year+'-12-31',frequency:f};
 if(f==='W')return {start:iso(stamp(date)-6*day),end:date,frequency:f};
 return {start:date,end:date,frequency:f||'D'};
}
export function relatedToPoint(event,id,series,date){
 if(isReference(event)||!(eventMetrics(event).includes(id)||(id==='INDPRO_YOY'&&event.metrics.includes('INDPRO'))))return false;
 if(months(event,id).includes(date.slice(0,7)))return true;
 if(surveyRound(series))return false;
 const p=observationPeriod(series,date);
 return ['M','Q','Y'].includes(p.frequency)?event.date>=p.start&&event.date<=p.end:Math.abs(stamp(event.date)-stamp(date))<=(p.frequency==='W'?7:3)*day;
}
export function relationText(event,id,series,date){
 if(isReference(event))return event.kind==='数据发布'?'该期数据的发布资料（非变化原因）':'事后认定资料（非变化原因）';
 if(surveyRound(series))return '政策资料对照 · 调查覆盖期需按原文核对，不据季度标签认定因果';
 const link=metricLink(event,id);if(link?.relationship==='mechanical')return '直接对应指标规则';
 if(link?.relationship==='reported')return '来源明确提及的背景';
 const p=observationPeriod(series,date),role=eventRole(event);
 if(event.date<p.start)return role+' · 此前背景';
 if(event.date>p.end)return role+' · 此后事件（不解释此前变化）';
 if(series.periodConvention==='年初至当月累计')return role+' · 累计统计期内背景';
 return role+' · '+({M:'同月背景',Q:'同季度背景（事后对照）',Y:'同数据年度背景（事后对照）',W:'同周背景',D:'同日背景'})[p.frequency];
}
export function sourceTiming(event){
 if(event.sourcePublished&&event.sourcePublished>event.date)return `事后资料：此版本发布于 ${event.sourcePublished}${event.sourceOriginalDate?'，原文落款 '+event.sourceOriginalDate:''}；不能视为事件当日已公开的这份资料。`;
 if(event.sourcePublished&&event.sourcePublished<event.date)return `事先公布的安排：资料发布于 ${event.sourcePublished}${event.sourceOriginalDate?'，原文落款 '+event.sourceOriginalDate:''}；事件日期按文件列明的实施或起息日期。`;
 if(event.sourcePublished)return '当日资料：发布于 '+event.sourcePublished+'。';
 return event.sourceTiming==='retrospective'?'事后复盘资料；确切首次发布日期尚未核实。':'这份资料的确切首次发布日期尚未核实。';
}
export function validateEvents(events){
 const ids=new Set(),date=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(stamp(s))&&iso(stamp(s))===s;
 for(const event of events){
  if(!/^[a-z0-9-]+$/.test(event.id)||ids.has(event.id)||!date(event.date))throw new Error('Invalid or duplicate event identity: '+event.id);ids.add(event.id);
  for(const key of ['title','short','kind','fact','sourceName','mechanism'])if(typeof event[key]!=='string'||!event[key].trim())throw new Error('Event lacks '+key+': '+event.id);
  const caseScope=/^[A-Z]{2}$/.test(event.caseCountryCode||'')&&event.caseMetricLinks&&Object.keys(event.caseMetricLinks).length>0;
  const national=caseScope&&Array.isArray(event.regions)&&event.regions.length===0;
  if(!Array.isArray(event.metrics)||(!event.metrics.length&&!national)||new Set(event.metrics).size!==event.metrics.length)throw new Error('Invalid event metrics: '+event.id);
  for(const [id,link] of Object.entries(event.caseMetricLinks||{}))if(!caseScope||!['deposits','quote','reserves','gap','dsr','shortDebt','currentAccount','npl','capital','longYield','yieldSpread','privateCredit','propertyReal','propertyNominal','unemployment','gdpQoq','japanRiskLoans','japanDisposalLoss','thaiGrossReserves','thaiForward','thaiNetReserves'].includes(id)||!['background','reported'].includes(link.relationship)||!link.explanation)throw new Error('Invalid national metric evidence: '+event.id+' '+id);
  if(!['https:'].includes(new URL(event.source).protocol))throw new Error('Invalid event source');
  if(event.sourcePublished&&!date(event.sourcePublished))throw new Error('Invalid event source publication date');
  for(const [id,link] of Object.entries(event.metricLinks||{}))if(!event.metrics.includes(id)||!['background','reported','mechanical','publication'].includes(link.relationship)||!link.explanation)throw new Error('Invalid metric evidence: '+event.id+' '+id);
  if(event.evidenceVersion===1&&(!event.geography||!event.verifiedAt||!date(event.verifiedAt)))throw new Error('New event lacks evidence metadata');
  for(const link of event.crisisLinks||[])if(!link.id||!link.note||!['policy_response','event_within_episode','preceding_context','external_context'].includes(link.relationship))throw new Error('Invalid crisis association');
 }
 return events;
}
