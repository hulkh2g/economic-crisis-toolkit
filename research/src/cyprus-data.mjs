import {parseCsv,parseEcb,parseEurostat,observationDate} from './csv.mjs';
export const CY_DEPOSIT_KEY='BSI.M.CY.N.A.L20.A.1.U2.2300.Z01.E';
export const CYPRUS_BANK_BACKGROUND='https://documents1.worldbank.org/curated/en/731351485375133455/pdf/112265-REVISED-PUBLIC-FinSAC-BRRD-CaseStudies.pdf';
const depositNote='塞浦路斯本国MFI（不含中央银行）负债端的月末存款余额；交易对手为欧元区居民非MFI、不含中央政府，不含所有非欧元区客户。全币种折合百万欧元，不能读作全为欧元计价合约。未季调；存量差包含交易、债务转股及其他调整，不能全部视作资金外逃或从中识别某项政策净影响。';
export const cyprusCatalog=[
 {id:'CY_DEPOSITS',caseId:'deposits',label:'塞浦路斯银行存款（欧元区居民非MFI）',group:'stress_flows',provider:'ecb',frequency:'M',unit:'百万欧元',seasonal:'非季调，月末存量',periodConvention:'月末存量',sourceKey:CY_DEPOSIT_KEY,sourceUnit:'EUR',sourceUnitMultiplier:'6',sourceDimensions:{FREQ:'M',REF_AREA:'CY',ADJUSTMENT:'N',BS_REP_SECTOR:'A',BS_ITEM:'L20',MATURITY_ORIG:'A',DATA_TYPE:'1',COUNT_AREA:'U2',BS_COUNT_SECTOR:'2300',CURRENCY_TRANS:'Z01',BS_SUFFIX:'E',COLLECTION:'E'},url:'https://data.ecb.europa.eu/data/datasets/BSI/'+CY_DEPOSIT_KEY,downloadUrl:'https://data-api.ecb.europa.eu/service/data/BSI/'+CY_DEPOSIT_KEY.slice(4)+'?format=csvdata',note:depositNote,readingNote:depositNote},
 ...[
  {id:'CY_UNRATE',caseId:'unemployment',label:'塞浦路斯失业率',group:'employment',frequency:'M',dataset:'une_rt_m',query:'sex=T&age=TOTAL&unit=PC_ACT&s_adj=SA&sinceTimePeriod=1995-01',sourceDimensions:{freq:'M',geo:'CY',sex:'T',age:'TOTAL',unit:'PC_ACT',s_adj:'SA'},seasonal:'季调',note:'塞浦路斯本国、男女合计、来源年龄TOTAL，失业占劳动力百分比，不是失业人数。整月统计值用于观察经济影响，不能当作事件日已知的单日值。'},
  {id:'CY_GDP_QOQ',caseId:'gdpQoq',label:'塞浦路斯实际GDP环比',group:'activity',frequency:'Q',dataset:'namq_10_gdp',query:'na_item=B1GQ&unit=CLV_PCH_PRE&s_adj=SCA&sinceTimePeriod=1995-Q1',sourceDimensions:{freq:'Q',geo:'CY',na_item:'B1GQ',unit:'CLV_PCH_PRE',s_adj:'SCA'},seasonal:'季调与日历调整，非年化',note:'塞浦路斯本国链式实际量相对上季变化，不是同比或年化值；整季统计用于事后确认经济影响，不预设为危机先行信号。'}
 ].map(({dataset,query,...s})=>({...s,provider:'eurostat',unit:'%',url:'https://ec.europa.eu/eurostat/databrowser/view/'+dataset+'/default/table',downloadUrl:'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/'+dataset+'?lang=EN&geo=CY&'+query}))
].map(s=>({...s,countryMacro:'CY',region:'EA',geography:'塞浦路斯本国（CY）；范围见指标定义，不是欧元区合计',role:'confirming',historyStart:'1995-01-01',active:true,vintageCandidate:false}));
export function parseCyprusData(raw,spec){
 if(!cyprusCatalog.some(s=>s.id===spec.id&&s.provider===spec.provider&&JSON.stringify(s.sourceDimensions)===JSON.stringify(spec.sourceDimensions)))throw Error('塞浦路斯指标身份无效');
 const flags={},observationSources={},sourceStatuses={};let parsed,sourceUpdated=null;
 if(spec.provider==='ecb'){
  parsed=parseEcb(String(raw),spec.sourceKey,{unit:'EUR',frequency:'M',unitMultiplier:'6',dimensions:spec.sourceDimensions});
  const rows=parseCsv(String(raw)),header=rows.shift(),column=key=>header.indexOf(key);
  for(const row of rows){const date=row[column('TIME_PERIOD')]+'-01',status=row[column('OBS_STATUS')]||'',before=row[column('OBS_PRE_BREAK')]||'',comment=row[column('OBS_COM')]||'',end=new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7)),0)).toISOString().slice(0,10);sourceStatuses[date]={status,before,comment};
   const methodChange=status.includes('B')||before?'ECB源标记断点/断点前值；不将口径改变解释成单日经济冲击。':null;
   const note=depositNote+(status&&status!=='A'?' 来源状态 '+status+'。':'')+(comment?' 来源注释 '+comment:'');
   flags[date]={status,note,...(methodChange?{methodChange}:{})};observationSources[date]={statisticalStatus:true,publicationDate:null,periodLabel:date.slice(0,7)+' 月末',periodEnd:end,url:spec.url,valueNote:note,...(methodChange?{methodChange}:{})};
  }
 }else{
  const j=typeof raw==='string'?JSON.parse(raw):raw;parsed=parseEurostat(j,spec.sourceDimensions);sourceUpdated=j.updated||null;const timePos=j.id.indexOf('time'),stride=j.size.slice(timePos+1).reduce((n,x)=>n*x,1);
  for(const [period,index]of Object.entries(j.dimension.time.category.index)){
   if(!(spec.frequency==='M'?/^\d{4}-(0[1-9]|1[0-2])$/:/^\d{4}-Q[1-4]$/).test(period))throw Error('塞浦路斯统计期频率不匹配');
   const status=j.status?.[index*stride];if(!status)continue;const date=observationDate(period),text=[String(status).includes('e')?'e：来源估计值':'',String(status).includes('p')?'p：来源初步值':'',String(status).includes('b')?'b：来源标记序列断点':''].filter(Boolean).join('；')||'来源状态 '+status;sourceStatuses[date]=String(status);flags[date]={status:String(status),note:text,...(String(status).includes('b')?{methodChange:'Eurostat来源标记b，具体编制变化需另查原注释。'}:{})};observationSources[date]={statisticalStatus:true,publicationDate:null,url:spec.url,valueNote:text+'；不是该观测的首次发布日期。'};
  }
 }
 return{...parsed,flags,observationSources,sourceUpdated,revisionIdentity:{source:spec.provider==='ecb'?'ECB Cyprus deposit stocks':'Eurostat Cyprus native macro',dimensions:spec.sourceDimensions,sourceStatuses}};
}
export function cyprusSnapshotDetails(store,snapshot,spec){
 if(spec.countryMacro!=='CY'||!snapshot?.raw_hash)return null;const raw=store.db.prepare('SELECT body FROM raw_blobs WHERE hash=?').get(snapshot.raw_hash);if(!raw)return null;
 const p=parseCyprusData(Buffer.from(raw.body).toString('utf8'),spec);return{...p,identity:{basis:'最新修订的塞浦路斯本国历史值；不是当时可见版本、事件当天值或概率'}};
}
export function cyprusCaseSeries(store,code){
 if(code!=='CY')return [];return cyprusCatalog.map((d,i)=>{const s=store.latest(d.id),details=s?cyprusSnapshotDetails(store,s,d):null,records=(s?.records||[]).map(([date,v])=>[d.frequency==='M'?date.slice(0,7):date,v]),valid=records.filter(r=>Number.isFinite(r[1])),flags=Object.fromEntries(Object.entries(details?.flags||{}).map(([p,v])=>[d.frequency==='M'?p.slice(0,7):p,v]));return{id:d.caseId,label:d.label,frequency:d.frequency,periodConvention:d.id==='CY_DEPOSITS'?'月末存量':d.frequency==='M'?'statistical_month':null,unit:d.unit,displayUnit:d.unit,scale:1,color:['#a57b44','#688d82','#6b82aa'][i],note:d.note,comparisonNote:d.note+(details?.sourceUpdated?' 数据集更新时间 '+details.sourceUpdated+'，不是各期首发日。':''),available:valid.length>0,firstPeriod:valid[0]?.[0]||null,lastPeriod:valid.at(-1)?.[0]||null,observations:valid.length,records,flags,source:s?{kind:'cyprus_native',family:'main',snapshotId:s.id,dataHash:s.data_hash,rawHash:s.raw_hash,fetchedAt:s.fetched_at,url:d.url,downloadUrl:'/api/raw?snapshot='+s.id}:null};});
}
