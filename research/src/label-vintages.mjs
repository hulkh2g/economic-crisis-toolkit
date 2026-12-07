import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
import {parseFred,validDate} from './csv.mjs';
import {refresh} from './collect.mjs';
import {vintageDates,vintageSourceDay} from './model-vintages.mjs';
import {today} from './time.mjs';
export const LABEL_ARCHIVE_START='2014-09-18';
export const LABEL_VINTAGE_METHOD={id:'usrec-archived-labels-1.0',archiveStart:LABEL_ARCHIVE_START,source:'https://alfred.stlouisfed.org/series/downloaddata?seid=USREC',criticalDates:['2008-11-30','2008-12-01','2020-06-07','2020-06-08','2021-07-19','2021-07-20','2021-07-21'],notes:['公开版本列表的最早日期不等于原指标历史起点。','版本表头须与请求日相同；后来版本裁到过去不算历史版本。','归档0/1反映当时来源编码，不是NBER逐月实时确认；公告日与来源修订日分别保留。']};
export const LABEL_VINTAGE_CODE_HASH=hash(readFileSync(new URL('./label-vintages.mjs',import.meta.url)));
export function checkedVintage(store,snapshot,id,date){
 if(!snapshot||snapshot.series_id!==id||snapshot.vintage_date!==date)throw Error(id+' 缺少同日版本');
 if(hash(JSON.stringify(snapshot.records))!==snapshot.data_hash)throw Error(id+' 版本观测指纹不符');
 const row=store.db.prepare('SELECT body FROM raw_blobs WHERE hash=?').get(snapshot.raw_hash);if(!row||hash(row.body)!==snapshot.raw_hash)throw Error(id+' 原文缺失或指纹不符');
 const parsed=parseFred(Buffer.from(row.body).toString('utf8'),id,date).records.filter(([d])=>d>='1960-01-01');
 if(JSON.stringify(parsed)!==JSON.stringify(snapshot.records))throw Error(id+' 原文与保存观测不一致');
 if(id==='USREC'&&parsed.some(([d,v])=>!d.endsWith('-01')||v!==null&&v!==0&&v!==1))throw Error('周期标签不是月度0/1或空值');
 return snapshot;
}
export function labelVintageKey(store,asof){return hash(JSON.stringify(store.db.prepare("SELECT id,vintage_date,data_hash,raw_hash FROM snapshots WHERE series_id='USREC' AND vintage_date<>'' AND vintage_date<=? ORDER BY vintage_date,id").all(asof)));}
export function realtimeAvailability(store,asof,{now}={}){
 const calendar=vintageSourceDay(asof,{now}),candidates=store.db.prepare("SELECT DISTINCT a.vintage_date date FROM snapshots a JOIN snapshots b ON b.series_id='TB3MS' AND b.vintage_date=a.vintage_date AND b.valid_count>0 JOIN snapshots c ON c.series_id='USREC' AND c.vintage_date=a.vintage_date AND c.valid_count>0 WHERE a.series_id='GS10' AND a.valid_count>0 AND a.vintage_date<>'' AND a.vintage_date<=? ORDER BY a.vintage_date DESC").all(asof),rejectedArchives=[];let date=null;
 for(const candidate of candidates){try{for(const id of ['GS10','TB3MS','USREC'])checkedVintage(store,store.latest(id,candidate.date),id,candidate.date);date=candidate.date;break;}catch(error){rejectedArchives.push({date:candidate.date,error:error.message});}}
 const sources=date?['GS10','TB3MS','USREC'].map(id=>{const s=store.latest(id,date);return{id,snapshotId:s.id,vintageDate:s.vintage_date,dataHash:s.data_hash,sourceUrl:s.source_url,lastPeriod:s.last_period};}):[];
 return{...calendar,latestCompleteDate:date,requestedDateComplete:date===asof,sources,rejectedArchives,labelArchiveStarts:LABEL_ARCHIVE_START,identity:'经过原文与观测核验的同日利率及训练标签档案；不是NBER确认当月状态'};
}
export async function collectLabelVintages(store,catalog,{asof,from='1995-01-01',skipSaved=true,alignCurrentSourceDay=false,clock=()=>new Date().toISOString(),refreshFn=refresh,onStart=()=>{},onResult=()=>{},onProgress=()=>{},includeCriticalDates=true}={}){
 if(!validDate(asof)||asof>today())throw Error('周期版本截止日期无效');
 const calendar=vintageSourceDay(asof,{now:clock()}),last=alignCurrentSourceDay?calendar.archiveDate:asof;
 const dates=[...new Set([...vintageDates(asof,{from}).map(d=>d===asof&&alignCurrentSourceDay?last:d),...(includeCriticalDates?LABEL_VINTAGE_METHOD.criticalDates.filter(d=>d>=from&&d<=last):[])])].filter(d=>d>=LABEL_ARCHIVE_START&&d<=last).sort(),results=[];let runId=null,completed=0;
 for(const date of dates){
  if(!skipSaved||!store.latest('USREC',date)){const result=await refreshFn(store,catalog,{ids:['USREC'],asof:date,through:asof,runContext:{requestedDate:date===last?asof:date,archiveDate:date,labelArchiveStarts:LABEL_ARCHIVE_START,sourceTimeZone:calendar.sourceTimeZone},onStart,onResult:r=>{const row={...r,vintageDate:date};results.push(row);onResult(row);}});runId=result.runId;}
  onProgress({completed:++completed,total:dates.length,date,requestedDate:asof});
 }
 return{runId,results,completed,total:dates.length,...calendar,labelArchiveStarts:LABEL_ARCHIVE_START};
}
