import {runResearchModel,MODEL_CODE_HASH} from './model.mjs';
import {today} from './time.mjs';
import {runMultiResearch,MULTI_SPEC,MULTI_CODE_HASH} from './multisignal.mjs';
import {runEuroResearch,EURO_SPEC,EURO_CODE_HASH,euroLabelHash} from './euro-model.mjs';
import {runUSExpansion,US_SPECS,US_EXPANSION_CODE_HASH,usLabelHash} from './us-expansion.mjs';
import {runUSVintageResearch,US_VINTAGE_SPEC,US_VINTAGE_CODE_HASH} from './us-vintage.mjs';
import {runUSConstantHazard,US_CONSTANT_SPEC,US_CONSTANT_CODE_HASH} from './us-constant-hazard.mjs';
import {runUSRealtime,US_REALTIME_SPEC,US_REALTIME_CODE_HASH,realtimeInputKey} from './us-realtime.mjs';
import {vintageInputKey} from './model-vintages.mjs';
import {runChinaResearch,CHINA_SPEC,CHINA_MODEL_CODE_HASH} from './china-model.mjs';
import {runBankGapResearch,BANK_MODEL_SPEC,BANK_MODEL_CODE_HASH,bankGapInputKey} from './bank-model.mjs';
import {runBankIntervalResearch,BANK_INTERVAL_SPEC,BANK_INTERVAL_CODE_HASH,bankIntervalInputKey} from './bank-interval.mjs';
import {runBankCreditResearch,BANK_CREDIT_SPEC,BANK_CREDIT_CODE_HASH,bankCreditInputKey} from './bank-credit-model.mjs';
import {runCreditPropertyResearch,CREDIT_PROPERTY_SPEC,CREDIT_PROPERTY_CODE_HASH,creditPropertyInputKey} from './bank-credit-property.mjs';
import {runJstWarning,JST_WARNING_SPEC,JST_WARNING_CODE_HASH,jstWarningInputKey} from './jst-warning.mjs';
import {runCurrencyResearch,CURRENCY_MODEL_SPEC,CURRENCY_MODEL_CODE_HASH,currencyInputKey} from './currency-model.mjs';
import {runExternalResearch,EXTERNAL_MODEL_SPEC,EXTERNAL_MODEL_CODE_HASH,externalInputKey} from './external-model.mjs';
import {cycleSourceAssessment} from './cycle-watch.mjs';
import {runSovereignResearch,SOVEREIGN_MODEL_SPEC,SOVEREIGN_MODEL_CODE_HASH,sovereignModelInputKey} from './sovereign-model.mjs';
export const modelDefinitions={
 jstwarning:{region:'JST_COUNTRIES',id:JST_WARNING_SPEC.id,sourceIds:[],codeHash:JST_WARNING_CODE_HASH,extraKey:jstWarningInputKey,run:runJstWarning},
 bankcreditproperty:{region:'GLOBAL_COUNTRIES',id:CREDIT_PROPERTY_SPEC.id,sourceIds:[],codeHash:CREDIT_PROPERTY_CODE_HASH,extraKey:creditPropertyInputKey,run:runCreditPropertyResearch},
 bankcredit:{region:'GLOBAL_COUNTRIES',id:BANK_CREDIT_SPEC.id,sourceIds:[],codeHash:BANK_CREDIT_CODE_HASH,extraKey:bankCreditInputKey,run:runBankCreditResearch},
 bankinterval:{region:'GLOBAL_COUNTRIES',id:BANK_INTERVAL_SPEC.id,sourceIds:[],codeHash:BANK_INTERVAL_CODE_HASH,extraKey:bankIntervalInputKey,run:runBankIntervalResearch},
 sovereign:{region:'GLOBAL_COUNTRIES',id:SOVEREIGN_MODEL_SPEC.id,sourceIds:[],codeHash:SOVEREIGN_MODEL_CODE_HASH,extraKey:sovereignModelInputKey,run:runSovereignResearch},
 external:{region:'GLOBAL_COUNTRIES',id:EXTERNAL_MODEL_SPEC.id,sourceIds:[],codeHash:EXTERNAL_MODEL_CODE_HASH,extraKey:externalInputKey,run:runExternalResearch},
 currency:{region:'GLOBAL_COUNTRIES',id:CURRENCY_MODEL_SPEC.id,sourceIds:[],codeHash:CURRENCY_MODEL_CODE_HASH,extraKey:currencyInputKey,run:runCurrencyResearch},
 bankgap:{region:'GLOBAL_COUNTRIES',id:BANK_MODEL_SPEC.id,sourceIds:[],codeHash:BANK_MODEL_CODE_HASH,extraKey:bankGapInputKey,run:runBankGapResearch},
 baseline:{region:'US',id:US_SPECS.baseline.id,sourceIds:US_SPECS.baseline.sourceIds,codeHash:US_EXPANSION_CODE_HASH,extraKey:usLabelHash,run:(store,options)=>runUSExpansion(store,{...options,kind:'baseline'})},
 constant:{region:'US',id:US_CONSTANT_SPEC.id,sourceIds:US_CONSTANT_SPEC.sourceIds,codeHash:US_CONSTANT_CODE_HASH,extraKey:usLabelHash,run:runUSConstantHazard},
 realtime:{region:'US',id:US_REALTIME_SPEC.id,sourceIds:['USREC'],codeHash:US_REALTIME_CODE_HASH,extraKey:(store,asof)=>usLabelHash()+':'+realtimeInputKey(store,asof),run:runUSRealtime},
 multisignal:{region:'US',id:US_SPECS.multisignal.id,sourceIds:US_SPECS.multisignal.sourceIds,codeHash:US_EXPANSION_CODE_HASH,extraKey:usLabelHash,run:(store,options)=>runUSExpansion(store,{...options,kind:'multisignal'})},
 vintage:{region:'US',id:US_VINTAGE_SPEC.id,sourceIds:US_VINTAGE_SPEC.sourceIds,codeHash:US_VINTAGE_CODE_HASH,extraKey:(store,asof)=>usLabelHash()+':'+vintageInputKey(store,asof),run:runUSVintageResearch},
 chinagrowth:{region:'CN',id:CHINA_SPEC.id,sourceIds:CHINA_SPEC.sourceIds,codeHash:CHINA_MODEL_CODE_HASH,run:runChinaResearch},
 baseline11:{region:'US',id:'us-onset-hazard-research-1.1',archivedOnly:true},
 multisignal10:{region:'US',id:'us-multisignal-hazard-research-1.0',archivedOnly:true},
 euroquarterly:{region:'EA',id:EURO_SPEC.id,sourceIds:EURO_SPEC.sourceIds,codeHash:EURO_CODE_HASH,extraKey:euroLabelHash,run:runEuroResearch}
};
export function researchRepository(store){
 store.db.exec('CREATE TABLE IF NOT EXISTS research_models(hash TEXT PRIMARY KEY,asof TEXT NOT NULL,created_at TEXT NOT NULL,source_key TEXT NOT NULL,report TEXT NOT NULL);CREATE INDEX IF NOT EXISTS research_models_lookup ON research_models(source_key,asof);');
 function latest(asof=today(),kind='baseline'){
  const definition=modelDefinitions[kind];if(!definition)throw new Error('未知研究模型');
  if(definition.archivedOnly){const row=store.db.prepare("SELECT report FROM research_models WHERE json_extract(report,'$.spec.id')=? ORDER BY created_at DESC LIMIT 1").get(definition.id);return row?{available:true,...JSON.parse(row.report),archivedOnly:true}:{available:false,reasons:['旧版本尚无本机留档，不重新计算已停用的口径。'],archivedOnly:true};}
  const sourceVerification=cycleSourceAssessment(store,definition.region);
  if(asof===today()&&sourceVerification.blocksNewResearch)return {available:false,sourceVerification,reasons:['官方周期或认定公告与已保存目录存在变化，暂停新的当期研究估计，等待逐项核实。旧报告仍可从实际留档及原报告查看。','在「数据 / 更新 → 周期认定核对」查看变化、来源原文及最近检查。']};
  const sourceKey=definition.codeHash+':'+definition.sourceIds.map(id=>store.latest(id)?.data_hash||'missing').join(':')+':'+(definition.extraKey?.(store,asof)||'');
  if(sourceKey.includes('missing'))return {available:false,reasons:['模型所需源数据尚未齐备']};
  const old=store.db.prepare('SELECT report FROM research_models WHERE source_key=? AND asof=? ORDER BY created_at DESC LIMIT 1').get(sourceKey,asof);if(old)return {available:true,...JSON.parse(old.report),sourceVerification};
  const report=definition.run(store,{asof});report.createdAt=new Date().toISOString();report.recordPurpose=asof===today()?'current_research':'historical_simulation';
  store.db.prepare('INSERT OR IGNORE INTO research_models(hash,asof,created_at,source_key,report) VALUES(?,?,?,?,?)').run(report.modelHash,asof,report.createdAt,sourceKey,JSON.stringify(report));return {available:true,...report,sourceVerification};
 }
 function history(kind='baseline',{includeHistorical=false,country=''}={}){
  const id=modelDefinitions[kind]?.id;if(!id)throw new Error('未知研究模型');
  return store.db.prepare("SELECT hash,asof,created_at,report FROM research_models WHERE json_extract(report,'$.spec.id')=? ORDER BY created_at DESC LIMIT 1000").all(id).flatMap(row=>{
   const report=JSON.parse(row.report);if(report.spec.id!==id)return [];
   const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(row.created_at)),purpose=report.recordPurpose||(row.asof===localDate?'current_research':'historical_simulation');if(!includeHistorical&&purpose!=='current_research')return [];
   if(country&&!report.countries?.some(c=>c.code===country))return [];
   const current=country?report.countries?.find(c=>c.code===country)?.current:report.current,hasEstimate=Boolean(current?.probabilities),state=country?current:report.state;
   return [{hash:row.hash,asof:row.asof,createdAt:row.created_at,purpose,modelId:report.spec.id,...(country?{country}:{}),probabilities:current?.probabilities||null,featurePeriod:current?.featurePeriod||current?.inputPeriod||null,status:hasEstimate?report.release.status:'withheld',state:state||null,identity:purpose==='historical_simulation'?'后来生成的历史信息日期模拟，不纳入当期实际风险走势':hasEstimate?'本机当期实际生成并保存的研究估计；不是正式概率发布':'本机当期实际保存的停报状态；不补造概率',codeHash:report.codeHash,sources:report.sources.map(s=>({id:s.id,dataHash:s.dataHash}))}];
  });
 }
 function saved(hash){if(!/^[a-f0-9]{64}$/.test(hash||''))return null;const row=store.db.prepare('SELECT report FROM research_models WHERE hash=?').get(hash);return row?JSON.parse(row.report):null;}
 return {latest,history,saved};
}
