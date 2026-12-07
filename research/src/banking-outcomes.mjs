import{readFileSync,existsSync}from'node:fs';
import{hash}from'./store.mjs';
const root=new URL('../data/',import.meta.url),dataset=JSON.parse(readFileSync(new URL('crises.json',root),'utf8')),provenance=JSON.parse(readFileSync(new URL('banking-outcomes-provenance.json',root),'utf8')),records=dataset.records.filter(r=>r.type==='banking'),byId=new Map(records.map(r=>[r.id,r])),cellsById=new Map(provenance.records.map(r=>[r.id,r]));
export const BANKING_OUTCOME_METHODS=[
 {id:'outputLossPctTrendGDP',label:'累计产出损失',unit:'一年度趋势GDP的%',column:'E',status:'verified',window:'起始年T至T+3，共4年',definition:'实际产出与危机前趋势的累计差距；不是某一年GDP下降幅度。趋势使用危机前最多20年、至少4年的年度实际GDP，按原文HP滤波及趋势增长率外推。',caution:'反映同期多种冲击，不能全归因于银行危机；趋势估计影响结果。近年源版可能含估计或预测。',pdfPages:[21,31]},
 {id:'fiscalCostPctGDP',label:'财政成本总额',unit:'GDP的%',column:'F',status:'verified',window:'危机开始后的相关实际支出累计',definition:'直接用于稳定和重组金融部门的财政支出，每年除以当年名义GDP后加总。',caution:'未兑现的担保承诺不是已经发生的支出；本项不等于全部经济损失。',pdfPages:[18,31]},
 {id:'fiscalCostNetPctGDP',label:'财政成本净额（源表）',unit:'GDP的%',column:'G',status:'verified',window:'源表已记录支出及回收的汇总',definition:'原表有回收资料时列示的净额，与财政成本总额分别读取。',caution:'未核实所有案例有统一的最终结算日；缺失不等于没有回收，负值不自动解释为最终收益。',pdfPages:[8]},
 {id:'fiscalCostPctAssets',label:'财政成本 / 金融部门资产',unit:'金融部门资产的%',column:'H',status:'partial',window:'危机汇总，未逐例核实资产分母时点',definition:'同一原表采用金融体系资产作为分母的成本比率。',caution:'与GDP口径的财政成本分母不同；源版未为本列统一说明资产基期，不能直接相加。',pdfPages:[7]},
 {id:'peakLiquidityPct',label:'流动性支持峰值比率',unit:'存款及非居民负债的%',column:'I',status:'verified',window:'危机期间峰值，具体峰值日期未记录',definition:'央行对存款类银行的债权及适用的财政流动性支持，与存款和非居民负债之比的峰值。',caution:'不是GDP的百分比、财政损失或原表下一列“流动性支持”的同义值。',pdfPages:[7,8,31]},
 {id:'liquiditySupportPct',label:'流动性支持（原表另列）',unit:'存款及非居民负债的%',column:'J',status:'partial',window:'本列与峰值列的差额基准待核',definition:'原表另列的支持比率，脚注3给出的分母与峰值比率相同。',caution:'源版未明确说明本列与峰值列的计算差别；不推定为二者差额、新增流量或财政成本。',pdfPages:[31]},
 {id:'peakNPLPct',label:'不良贷款率峰值',unit:'贷款总额的%',column:'K',status:'verified',window:'整轮危机的峰值，具体年份/日期未记录',definition:'危机相关阶段最高的不良贷款占贷款总额比率。',caution:'峰值可能晚于危机开始多年；各国定义及监管宽容不同，不能移到危机首日充当当日读数。',pdfPages:[19,31]},
 {id:'publicDebtIncreasePctGDP',label:'公共债务变化（原表L列）',unit:'原表数值，单位/窗口待核',column:'L',status:'unverified',window:'2026版未清晰重述本列计算窗口',definition:'保留档案L列原数值，不为它补造一致的变化窗口或百分比单位。',caution:'本列标题注5与工作簿脚注内容不对应；不将旧版定义直接套到新版全部案例，也不作为可靠比较或预测输入。',pdfPages:[]}
];
const methods=new Map(BANKING_OUTCOME_METHODS.map(m=>[m.id,m]));
if(records.length!==164||cellsById.size!==164)throw Error('银行危机量化档案条数不符');
// The source-only distribution omits the third-party archive. If supplied locally,
// retain the original strict digest check and report whether that check was possible.
const sourceArchiveURL=new URL('sources/'+provenance.source.archiveFile,root),sourceArchiveAvailable=existsSync(sourceArchiveURL);
if(sourceArchiveAvailable&&hash(readFileSync(sourceArchiveURL))!==provenance.source.archiveHash)throw Error('银行危机原始工作簿指纹不符');
for(const r of records){const p=cellsById.get(r.id);if(!p||p.sourceRow!==r.sourceRow||p.startYear!==r.startYear||p.country!==r.country)throw Error('银行危机单元格与案例身份不符');for(const m of BANKING_OUTCOME_METHODS){const c=p.cells[m.id],expected=r.metrics[m.id];if(c?.cell!==m.column+r.sourceRow||((c.sourceType==='numeric'?c.sourceValue:null)!==expected))throw Error('银行危机原表数值不符：'+r.id+' '+m.id);}}
export function bankingOutcomeEvidence(id){
 const record=byId.get(id);if(!record)return null;const p=cellsById.get(id),forecastsPossible=record.startYear>=2022;
 const fields=BANKING_OUTCOME_METHODS.map(m=>({...m,value:record.metrics[m.id],sourceValue:p.cells[m.id].sourceValue,sourceCell:p.cells[m.id].cell,sourceType:p.cells[m.id].sourceType,window:m.id==='outputLossPctTrendGDP'?record.startYear+'—'+(record.startYear+3)+'（T至T+3）':m.window,...(m.id==='outputLossPctTrendGDP'?{sourceForecastComponent:forecastsPossible,sourceVintage:record.startYear>=2013?'2025年秋季WEO输入版':'沿用Laeven–Valencia 2020版历史估计'}:{})}));
 return {id:record.id,country:record.country,countryZh:record.countryZh,startYear:record.startYear,endYear:record.endYear,sourceEnd:record.sourceEnd,classification:record.classification,sourceCountry:record.sourceCountry,notes:record.notes,fields,source:{...dataset.manifest.sources.imf_2026,workbook:provenance.source.workbook,workbookHash:provenance.source.workbookHash,sheet:record.sourceSheet,row:record.sourceRow,footnoteCell:'A166',paperDownload:'/api/crisis-source?id=imf_2026_pdf'},summary:{provided:fields.filter(f=>f.value!==null).length,total:fields.length,definitionsFullyVerified:fields.filter(f=>f.status==='verified').length,sourceForecastComponent:forecastsPossible},identity:'2026版整轮银行危机汇总；不是发生当日观测、净因果效应或实时预测',currentSourcePolicy:'本页读取已核对的2026版历史档案；主图定时更新不重写本版汇总',formalProbabilityPublished:false};
}
export function bankingOutcomesReport(id=null){if(id)return {...bankingOutcomeEvidence(id),sourceArchiveAvailable,sourceArchiveVerified:sourceArchiveAvailable};return {identity:'同一2026版银行危机原表，含边界与注记条目，不等于独立全球危机次数',records:records.map(r=>bankingOutcomeEvidence(r.id)),sourceArchiveHash:provenance.source.archiveHash,sourceArchiveAvailable,sourceArchiveVerified:sourceArchiveAvailable,positions:1312,provided:provenance.nonNull,complete:false,formalProbabilityPublished:false};}
export function bankingOutcomesCsv(id=null){
 const selected=id?[bankingOutcomeEvidence(id)]:records.map(r=>bankingOutcomeEvidence(r.id));if(selected.some(r=>!r))return null;
 const header=['目录ID','经济体','原表经济体','起始年份标签','结束原文','原分类','指标字段','指标','数值','单位','窗口','口径状态','源单元格','源原值','源值状态','工作簿','工作表','原表行','原ZIP指纹','原工作簿指纹','含估计或预测','输入版本','身份','说明'];
 const rows=selected.flatMap(r=>r.fields.map(f=>[r.id,r.country,r.sourceCountry,r.startYear,r.sourceEnd,r.classification,f.id,f.label,f.value??'',f.unit,f.window,f.status,f.sourceCell,f.sourceValue??'',f.sourceType,r.source.workbook,r.source.sheet,r.source.row,r.source.sha256,r.source.workbookHash,f.sourceForecastComponent===true?'可能包含':f.id==='outputLossPctTrendGDP'?'本窗口早于该版当年':'不适用',f.sourceVintage||'',r.identity,f.caution]));
 const quote=v=>'"'+String(v).replaceAll('"','""')+'"';return '\ufeff'+[header,...rows].map(r=>r.map(quote).join(',')).join('\r\n');
}
