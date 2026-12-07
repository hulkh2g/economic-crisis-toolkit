import {calendarYoY} from './csv.mjs';
import {today} from './time.mjs';
import {cycleSpans} from './crises.mjs';
import {nbsSnapshotDetails} from './nbs-release.mjs';
import {chinaGrowthSpans} from './china-cycle.mjs';
import {nyfedDetails} from './nyfed-reference.mjs';
import {irelandSnapshotDetails} from './ireland-data.mjs';
import {sloosSnapshotDetails} from './sloos-period.mjs';
import {blsSnapshotDetails} from './bls-period.mjs';
import {cyprusSnapshotDetails} from './cyprus-data.mjs';
import {nbsDatabaseDetails} from './nbs-database.mjs';
import {chinaFinanceDetails} from './china-finance.mjs';
const frequencies={D:'日度',W:'周度',M:'月度',Q:'季度',Y:'年度'};
function recessionSpans(store){
 const records=(store.latest('US_HIST_USREC')||store.latest('USREC'))?.records||[],spans=[];let start=null,last=null;
 for(const [date,value] of records){if(date<'1854-12-01')continue;if(value===1){if(!start)start=date;last=date;}else if(start){const end=new Date(Date.UTC(Number(last.slice(0,4)),Number(last.slice(5,7)),0)).toISOString().slice(0,10);spans.push([start,end]);start=null;}}
 if(start){const end=new Date(Date.UTC(Number(last.slice(0,4)),Number(last.slice(5,7)),0)).toISOString().slice(0,10);spans.push([start,end]);}return spans;
}
export function resolveSnapshot(store,s,asof=''){
 const direct=store.latest(s.id,asof);if(direct)return direct;
 if(s.provider==='derived'){
  const parents=s.inputs.map(id=>store.latest(id,asof));if(parents.some(p=>!p))return null;
  let records;
  if(s.transform==='yoy')records=calendarYoY(parents[0].records);
  else if(s.transform==='difference'){const right=new Map(parents[1].records);records=parents[0].records.map(([d,v])=>[d,Number.isFinite(v)&&Number.isFinite(right.get(d))?v-right.get(d):null]);}
  else {const right=new Map(parents[1].records);records=parents[0].records.map(([d,v])=>[d,Number.isFinite(v)&&Number.isFinite(right.get(d))&&right.get(d)!==0?v/right.get(d)*100:null]);}
  return {id:null,records,parents:parents.map(p=>p.id),fetched_at:parents.map(p=>p.fetched_at).sort().at(-1),source_url:s.url,vintage_date:asof};
 }
 return null;
}
export function chartPayload(store,catalog,{region='US',asof='',from=null,to=null}={}){
 const series={},unavailable=[];const palette=['#dc754f','#b79648','#329681','#5a83cd','#9b6d60','#678b9d','#a07b44','#768a59'];
 for(const s of catalog.filter(s=>s.region===region)){
  const snapshot=resolveSnapshot(store,s,asof);if(!snapshot){unavailable.push({id:s.id,label:s.label,group:s.group,reason:asof?'尚无该时点经过验证的历史版本':'尚无有效快照'});continue;}
  const records=snapshot.records.filter(r=>r[0]>=(region==='US'?'1899-01-01':'1994-01-01')&&r[0]<=(asof||today())),valid=records.filter(r=>r[1]!==null);if(!valid.length){unavailable.push({id:s.id,label:s.label,group:s.group,reason:'所选范围没有有效观察'});continue;}
  const details=s.provider==='nbs_release'?nbsSnapshotDetails(store,snapshot,s):s.provider==='nbs_database'?nbsDatabaseDetails(store,snapshot,s):s.provider==='china_finance'?chinaFinanceDetails(store,snapshot,s):s.provider==='nyfed'?nyfedDetails(store,snapshot,s):s.blsMetric?blsSnapshotDetails(store,snapshot,s):s.countryMacro==='CY'?cyprusSnapshotDetails(store,snapshot,s):s.id==='DRTSCILM'?sloosSnapshotDetails(store,snapshot,s):irelandSnapshotDetails(store,snapshot,s);
  series[s.id]={label:s.label,fullLabel:s.label+' · '+s.geography,unit:s.unit,frequency:frequencies[s.frequency],frequencyCode:s.frequency,color:palette[Object.keys(series).length%palette.length],hint:s.note||s.coverage||'按该指标自身定义及原始频率阅读。',source:s.url,records,group:s.group,region:s.region,geography:s.geography,seasonal:s.seasonal,snapshotId:snapshot.id,parents:snapshot.parents,fetchedAt:snapshot.fetched_at,periodConvention:details?.periodConvention||s.periodConvention||null,role:s.role||'indicator',...(s.sourceBreakDates?{sourceBreakDates:s.sourceBreakDates}:{}),...((details?.readingNote||s.readingNote)?{readingNote:details?.readingNote||s.readingNote}:{}),...(s.evidenceMetricId?{evidenceMetricId:s.evidenceMetricId}:{}),...(details?{observationSources:details.observationSources,dataIdentity:details.identity.basis}:{})};
  if(s.fixedHistoricalRelease){series[s.id].historicalRelease=s.fixedHistoricalRelease;series[s.id].evidenceMetricId=s.sourceKey==='gdp_yoy'?'CN_NBS_GDP_YOY':'CN_NBS_GDP_QOQ';}
 }
 const desired={US:['STLFSI4','T10Y3M','UNRATE','INDPRO_YOY'],CN:['CN_CISS','QCNPAM770A','QCNR628BIS','DEXCHUS'],EA:['EA_CISS','EA21_UNRATE','ECBDFR','QXMR628BIS']}[region]||[];
 const defaultIds=desired.filter(id=>series[id]);
 return {asof:asof||today(),identity:asof?'截至 '+asof+' 已取得的历史版本':'最新可用数据快照（口径见各指标）',region,minDate:region==='US'?'1900-01-01':'1995-01-01',expandedCatalog:true,series,unavailable,defaultIds:defaultIds.length?defaultIds:Object.keys(series).filter(id=>!['reference','context_reference'].includes(series[id].role)).slice(0,4),viewRange:from&&to?[from,to]:null,recessions:region==='CN'?chinaGrowthSpans(store):region==='US'?recessionSpans(store):cycleSpans(region),...(region==='CN'?{shadingNote:'淡色阴影为最新保存的OECD增长下行历史区间，非中国官方衰退或金融危机。标签止于2022-09，末段在档案边界截断；不表示已恢复或持续到今天，也不代表当时已公布。'}:{})};
}
