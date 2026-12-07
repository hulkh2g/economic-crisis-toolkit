import {readFileSync} from 'node:fs';
import {parseCsv,validDate,validateRecords} from './csv.mjs';
import {hash} from './store.mjs';
import {today} from './time.mjs';
import {cycleSpans} from './crises.mjs';
export const NYFED_REFERENCE={csv:'https://www.newyorkfed.org/medialibrary/media/research/capital_markets/yield/assets/data/yield.csv',page:'https://www.newyorkfed.org/research/capital_markets/ycfaq.html',probabilityId:'NYFED_RECESSION_12M',spreadId:'NYFED_TERM_SPREAD',identity:'纽约联储当前文件的外部研究输出；按输入月排列，目标月后移12个月；非历史实时预测或本站模型'};
export const NYFED_COLUMNS=['Date','10 Year Treasury Yield','3 Month Treasury Yield','3 Month Treasury Yield (Bond Equivalent Basis)','Spread','Rec_prob','NBER_Rec'];
const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const monthIndex=p=>Number(p.slice(0,4))*12+Number(p.slice(5,7))-1;
export const nyfedMonth=m=>Math.floor(m/12)+'-'+String(m%12+1).padStart(2,'0');
export function nyfedDate(text){
 let year,month,day,m=/^(\d{1,2})-([A-Z][a-z]{2})-(\d{2})$/.exec(text);if(m){year=Number(m[3])<59?2000+Number(m[3]):1900+Number(m[3]);month=months.indexOf(m[2])+1;day=Number(m[1]);}else if(m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text)){year=Number(m[3]);month=Number(m[1]);day=Number(m[2]);}else throw new Error('纽约联储日期格式变化，需核对');
 const date=String(year)+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0'),lastDay=new Date(Date.UTC(year,month,0)).getUTCDate();if(!validDate(date)||(lastDay!==day&&!(month===2&&day===28&&lastDay===29)))throw new Error('纽约联储日期须为有效月度标签（源表闰年2月仍用28日）');return date;
}
export function parseNyfed(text,{through=today()}={}){
 if(!validDate(through))throw new Error('纽约联储截止日期无效');const rows=parseCsv(text),header=rows.shift();if(JSON.stringify(header)!==JSON.stringify(NYFED_COLUMNS))throw new Error('纽约联储CSV字段变化，保留旧版本待核对');const rawRows=[],seen=new Set(),current=monthIndex(through);
 const number=s=>s===''?null:/^-?\d+(?:\.\d+)?$/.test(s)&&Number.isFinite(Number(s))?Number(s):(()=>{throw new Error('纽约联储数值格式无效');})();
 for(let i=0;i<rows.length;i++){
  const r=rows[i];if(r.length!==7)throw new Error('纽约联储CSV行长度无效');const sourceDate=nyfedDate(r[0]),period=sourceDate.slice(0,7),m=monthIndex(period);if(seen.has(period)||m>current+12||m<1959*12)throw new Error('纽约联储重复月份或日期越界');seen.add(period);
  const yields=r.slice(1,5).map(number),rec=r[5]===''?null:/^\d+(?:\.\d+)?%$/.test(r[5])?Number(r[5].slice(0,-1)):NaN,nber=number(r[6]);if(rec!==null&&(!Number.isFinite(rec)||rec<0||rec>100)||nber!==null&&![0,1].includes(nber))throw new Error('纽约联储概率/周期编码无效');
  if(yields.some(v=>v!==null)&&(yields.some(v=>v===null)||m>current))throw new Error('纽约联储利率行不完整或超过当前信息月');if(m>current&&nber!==null)throw new Error('纽约联储未来目标月不得带已实现周期编码');
  if(yields[0]!==null&&Math.abs((yields[0]-yields[2])-yields[3])>.016)throw new Error('纽约联储利差与债券等价口径不符');
  rawRows.push({sourceRow:i+2,sourceDate,period,m,tenYear:yields[0],billDiscount:yields[1],billBondEquivalent:yields[2],spread:yields[3],probabilityPercent:rec,nber,rawProbability:r[5]});
 }
 rawRows.sort((a,b)=>a.m-b.m);for(let i=1;i<rawRows.length;i++)if(rawRows[i].m!==rawRows[i-1].m+1)throw new Error('纽约联储月份中断，不补造缺失行');if(!rawRows.length)throw new Error('纽约联储原表为空');
 const byMonth=new Map(rawRows.map(r=>[r.m,r])),forecastRows=rawRows.filter(r=>r.probabilityPercent!==null&&r.m-12<=current).map(r=>{const inputMonth=r.m-12,input=byMonth.get(inputMonth);return {infoPeriod:nyfedMonth(inputMonth),infoDate:nyfedMonth(inputMonth)+'-01',targetPeriod:r.period,targetSourceDate:r.sourceDate,probabilityPercent:r.probabilityPercent,rawProbability:r.rawProbability,probabilitySourceRow:r.sourceRow,inputSourceRow:input?.sourceRow??null,spread:input?.spread??null,tenYear:input?.tenYear??null,billDiscount:input?.billDiscount??null,billBondEquivalent:input?.billBondEquivalent??null};});
 const records={probability:validateRecords(forecastRows.map(r=>[r.infoDate,r.probabilityPercent])),spread:validateRecords(rawRows.filter(r=>r.m<=current).map(r=>[r.period+'-01',r.spread]))};
 if(!forecastRows.length)throw new Error('纽约联储没有可用概率');const lastInput=rawRows.findLast(r=>r.spread!==null);if(!lastInput||forecastRows.at(-1).infoPeriod!==lastInput.period)throw new Error('纽约联储最新目标月与输入月未保持12个月间隔，保留旧版待核对');return {rawRows,forecastRows,records,firstSourcePeriod:rawRows[0].period,lastSourcePeriod:rawRows.at(-1).period,latest:forecastRows.at(-1),identity:NYFED_REFERENCE.identity};
}
function sourceSnapshot(store,id){const snapshot=store.latest(id);if(!snapshot)return null;const raw=store.db.prepare('SELECT body FROM raw_blobs WHERE hash=?').get(snapshot.raw_hash)?.body;if(!raw||hash(raw)!==snapshot.raw_hash)throw new Error('纽约联储原始快照指纹不符');return {snapshot,raw:Buffer.from(raw).toString('utf8')};}
export function nyfedDetails(store,snapshot,s){
 const raw=store.db.prepare('SELECT body FROM raw_blobs WHERE hash=?').get(snapshot.raw_hash)?.body;if(!raw)throw new Error('纽约联储原文缺失');const parsed=parseNyfed(Buffer.from(raw).toString('utf8'),{through:snapshot.fetched_at.slice(0,10)}),probability=s.id===NYFED_REFERENCE.probabilityId;
 return {identity:{basis:NYFED_REFERENCE.identity},observationSources:Object.fromEntries((probability?parsed.forecastRows:parsed.rawRows.filter(r=>r.spread!==null)).map(r=>{const date=probability?r.infoDate:r.period+'-01',info=probability?r.infoPeriod:r.period,target=probability?r.targetPeriod:nyfedMonth(r.m+12);return [date,{periodLabel:probability?'信息月 '+info+' → 目标月 '+target:info+'月 · 纽约联储输入利差',referenceOutput:true,publicationDate:null,url:NYFED_REFERENCE.csv,sourceRow:probability?r.probabilitySourceRow:r.sourceRow,forecastTargetPeriod:probability?target:null,valueNote:probability?'12个月后该月处于衰退的外部估计；非未来12个月累计新起始概率。':'同源债券等价利差，不与来源概率视为两份独立证据。'}];}))};
}
export function nyfedReferencePayload(store){
 const source=sourceSnapshot(store,NYFED_REFERENCE.probabilityId),spread=sourceSnapshot(store,NYFED_REFERENCE.spreadId);if(!source)return {available:false,reasons:['纽约联储参考尚无有效原始档案']};const parsed=parseNyfed(source.raw,{through:today()}),sameVersion=spread?.snapshot.raw_hash===source.snapshot.raw_hash,rows=parsed.forecastRows;
 const lastCheck=store.db.prepare("SELECT status,fetched_at,error FROM fetches WHERE series_id=? AND vintage_date='' ORDER BY id DESC LIMIT 1").get(NYFED_REFERENCE.probabilityId)||null;
 const manifest=JSON.parse(readFileSync(new URL('../data/nyfed-evidence/manifest.json',import.meta.url))),review={capturedAt:manifest.capturedAt,matchesCurrentSnapshot:manifest.sources.find(s=>s.kind==='csv')?.sha256===source.snapshot.raw_hash,referencePdfUpdated:manifest.reviewedReleaseDate,infoPeriod:manifest.reviewedInfoPeriod,targetPeriod:manifest.reviewedTargetPeriod,assets:manifest.sources.map(s=>({kind:s.kind,file:s.file,url:s.url,downloadUrl:'/api/nyfed-evidence?kind='+s.kind}))};
 return {available:true,asof:today(),identity:NYFED_REFERENCE.identity,source:{snapshotId:source.snapshot.id,rawHash:source.snapshot.raw_hash,dataHash:source.snapshot.data_hash,fetchedAt:source.snapshot.fetched_at,url:NYFED_REFERENCE.csv,page:NYFED_REFERENCE.page},lastCheck,rows,latest:rows.at(-1),review,recessions:cycleSpans('US'),sameInputSnapshot:true,catalogSpreadSameVersion:sameVersion,notes:['这是12个月后目标月份处于美国衰退的研究估计；不是累计新起始或全球金融危机概率。','CSV的概率行日期是目标月，本区减12个月作为信息月显示；原始行号与目标日期保留。','当前历史文件含用1959—2009年资料估计的参数与修订输入，不是当年实时预测。','纽约联储说明此研究估计不是其机构、联储系统或FOMC的官方预测。','来源CSV以百分数保留两位小数，不补造更高精度。统计期、采集时间与首次公布时间不同。','同源利差与其映射出的概率不是两份独立证据，未加入本站模型。'],formalProbabilityPublished:false,externalReference:true};
}
export function nyfedEvidence(kind){
 if(!['csv','xls','chart','method','page'].includes(kind))return null;const manifest=JSON.parse(readFileSync(new URL('../data/nyfed-evidence/manifest.json',import.meta.url))),source=manifest.sources.find(s=>s.kind===kind);if(!source||!/^[-a-z0-9_]+\.(?:csv|xls|pdf|html)$/.test(source.file))return null;const bytes=readFileSync(new URL('../data/nyfed-evidence/'+source.file,import.meta.url));if(hash(bytes)!==source.sha256)throw new Error('纽约联储核对原文指纹不符');return {...source,bytes,capturedAt:manifest.capturedAt};
}
