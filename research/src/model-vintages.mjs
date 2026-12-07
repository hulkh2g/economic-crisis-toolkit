import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {refresh} from './collect.mjs';
import {monthIndex} from './multisignal.mjs';
import {validDate} from './csv.mjs';
import {today} from './time.mjs';
export const VINTAGE_SOURCE_IDS=['GS10','TB3MS'];
export const VINTAGE_ARCHIVE_START='1996-12-03';
const digest=value=>createHash('sha256').update(value).digest('hex');
export const VINTAGE_COLLECTION_CODE_HASH=digest(readFileSync(new URL('./model-vintages.mjs',import.meta.url)));
export function vintageDates(asof,{from='1995-01-01'}={}){
 if(!validDate(asof)||!validDate(from)||from<'1995-01-01'||from>asof)throw new Error('历史版本日期范围无效');
 const result=[];for(let m=monthIndex(from);m<=monthIndex(asof);m++){
  const end=new Date(Date.UTC(Math.floor(m/12),m%12+1,0)).toISOString().slice(0,10);
  result.push(end>asof?asof:end);
 }return result;
}
export function vintageInputKey(store,asof){
 return digest(JSON.stringify(store.db.prepare("SELECT series_id,vintage_date,data_hash FROM snapshots WHERE series_id IN ('GS10','TB3MS') AND vintage_date<>'' AND vintage_date<=? ORDER BY series_id,vintage_date,id").all(asof)));
}
export function vintageSourceDay(asof,{now=new Date().toISOString()}={}){
 if(!validDate(asof)||!Number.isFinite(Date.parse(now)))throw new Error('版本请求日期或时钟无效');const sourceDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));return {requestedDate:asof,sourceCalendarDate:sourceDay,sourceTimeZone:'America/Chicago',archiveDate:asof<sourceDay?asof:sourceDay};
}
export function vintageAvailability(store,asof,{now}={}){
 const calendar=vintageSourceDay(asof,{now}),pairDate=store.db.prepare("SELECT a.vintage_date date FROM snapshots a JOIN snapshots b ON a.vintage_date=b.vintage_date AND b.series_id='TB3MS' AND b.valid_count>0 WHERE a.series_id='GS10' AND a.valid_count>0 AND a.vintage_date<>'' AND a.vintage_date<=? ORDER BY a.vintage_date DESC LIMIT 1").get(asof)?.date||null;
 return {...calendar,latestCompleteDate:pairDate,requestedDateComplete:pairDate===asof,sources:pairDate?VINTAGE_SOURCE_IDS.map(id=>{const s=store.latest(id,pairDate);return {id,snapshotId:s.id,vintageDate:s.vintage_date,dataHash:s.data_hash,sourceUrl:s.source_url,lastPeriod:s.last_period};}):[],identity:'已保存且成对取得的历史输入日期；较早日期的研究不是请求日期的当前概率'};
}
export async function collectModelVintages(store,catalog,{asof,from='1995-01-01',refreshFn=refresh,onStart=()=>{},onResult=()=>{},onProgress=()=>{},skipSaved=true,alignCurrentSourceDay=false,clock=()=>new Date().toISOString()}={}){
 if(asof>today())throw new Error('不能获取未来日期的历史版本');
 const originalDates=vintageDates(asof,{from}).filter(date=>date>=VINTAGE_ARCHIVE_START),calendar=vintageSourceDay(asof,{now:clock()}),dates=[...new Set(originalDates.map(date=>alignCurrentSourceDay&&date===asof?calendar.archiveDate:date))].filter(date=>date>=VINTAGE_ARCHIVE_START),results=[];let completed=0,lastRunId=null;
 for(const date of dates){
  const ids=VINTAGE_SOURCE_IDS.filter(id=>!skipSaved||!store.latest(id,date));
  if(ids.length){
   const result=await refreshFn(store,catalog,{ids,asof:date,through:asof,...(alignCurrentSourceDay?{runContext:{requestedDate:date===calendar.archiveDate?asof:date,archiveDate:date,sourceTimeZone:calendar.sourceTimeZone,sourceCalendarDate:calendar.sourceCalendarDate}}:{}),onStart,onResult:r=>{const row={...r,vintageDate:date};results.push(row);onResult(row);}});lastRunId=result.runId;
  }
  onProgress({completed:++completed,total:dates.length,date,requestedDate:date===calendar.archiveDate&&alignCurrentSourceDay?asof:date,sourceTimeZone:calendar.sourceTimeZone});
 }
 return {runId:lastRunId,results,completed,total:dates.length,...(alignCurrentSourceDay?calendar:{})};
}
