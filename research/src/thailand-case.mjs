import {bankDataRepository} from './bank-data.mjs';
export function thailandCaseSeries(store,code){
 if(code!=='TH')return [];const saved=bankDataRepository(store).latest('thaiReserves'),data=saved?.data,c=data?.countries.TH;
 return [{id:'thaiGrossReserves',key:'records',label:'总国际储备（BOT月末，含黄金）',color:'#328a79',note:'总额含黄金、SDR和IMF储备头寸。'},{id:'thaiForward',key:'forwardRecords',label:'远期外汇净头寸（BOT月末）',color:'#bc8650',note:'保留正负号；负值为净卖出外汇头寸，不是已经到账或流出的现货。'},{id:'thaiNetReserves',key:'netRecords',label:'净国际储备（BOT月末）',color:'#816ca5',note:'来源净额为总储备加远期净头寸，不等于扣除全部负债或受限资产后的可自由动用外汇。'}].map(d=>{
  const records=c?.[d.key]||[],valid=records.filter(r=>Number.isFinite(r[1])),source=saved?{kind:'thaiReserves',family:'bank',snapshotId:saved.id,dataHash:saved.data_hash,rawHash:saved.raw_hash,fetchedAt:saved.fetched_at,url:saved.source_url,downloadUrl:'/api/thailand-reserves-raw?snapshot='+saved.id+'&format=csv',published:null,updated:data.sourceUpdated}:null;
  return {...d,frequency:'M',periodConvention:'月末存量',unit:'百万美元',displayUnit:'十亿美元',scale:.001,records,flags:c?.flags||{},source,available:valid.length>0,firstPeriod:valid[0]?.[0]||null,lastPeriod:valid.at(-1)?.[0]||null,observations:valid.length,comparisonNote:d.note+' 当前修订历史版，不是当时可见资料；原月末点不移到事件日。表页更新 '+(data?.sourceUpdated||'未取得')+'（Asia/Bangkok），未核实各月首次公开日。'};
 });
}
