import {readFileSync} from 'node:fs';
import {sovereignDataRepository,SOVEREIGN_SOURCE,SOVEREIGN_KINDS} from './sovereign-data.mjs';
import {caseCountryCode} from './case-replay.mjs';
import {sovereignValueState} from '../public/files/sovereign-flags.js';
export {sovereignValueState} from '../public/files/sovereign-flags.js';
const directory=JSON.parse(readFileSync(new URL('../data/crises.json',import.meta.url))),onsets=JSON.parse(readFileSync(new URL('../data/currency.json',import.meta.url))).records.filter(r=>r.type==='sovereign_onset');
const names=new Map(directory.records.map(c=>[c.country,c.countryZh]));
export function sovereignLabelReview(data){
 const counts={},issues=[],origins=[];
 for(const c of data.countries){const flags=c.series.total.flags;let previous=null;
  for(const [year,value] of c.series.total.records){const state=sovereignValueState(value,flags[year]);counts[state]=(counts[state]||0)+1;
   if(['positive_below_half_million','source_unknown','negative_source_value'].includes(state))issues.push({country:c.country,issuer:c.id,year,value,state,sourceRow:c.series.total.sourceRow,flag:flags[year]});
   if(state==='positive_balance'&&(previous==='reported_zero'||previous===null))origins.push({country:c.country,issuer:c.id,year:Number(year),previousState:previous,classification:previous==='reported_zero'?'zero_to_positive_balance':'first_positive_without_known_previous',sourceRow:c.series.total.sourceRow});
   previous=state;
  }
 }
 return {totalIssuerYears:data.countries.length*(data.lastYear-data.firstYear+1),counts,issues,annualBalanceTransitions:origins,legalOnsetLabels:{source:'lv2020_onsets',throughYear:2017,total:onsets.length,monthly:onsets.filter(r=>r.precision==='month').length,yearOnly:onsets.filter(r=>r.precision==='year').length},unidentifiedIssuers:data.unidentifiedIssuers.map(c=>({id:c.id,sourceNumber:c.sourceNumber,sourceRow:c.sourceRow,reason:'原表未提供发行人名称；不归入上一国或推测为继承国。'})),isTrainingSample:false,formalProbabilityPublished:false,note:'余额由零变正只是待复核线索，不自动作为法律违约起始；原表空白、星号、红零和负值不当作正常负例。'};
}
export function sovereignResearchPayload(store,{issuer='argentina',asof}={}){
 const repo=sovereignDataRepository(store),s=repo.latest();if(!s)return {available:false,source:SOVEREIGN_SOURCE,status:repo.status(),reasons:['尚未取得经校验的BoC原始工作簿'],formalProbabilityPublished:false};
 const countries=s.data.countries.map(c=>({id:c.id,country:c.country,label:names.get(c.country)||c.country,code:caseCountryCode(c.country),score:c.score})),country=s.data.countries.find(c=>c.id===issuer);if(!country)throw new Error('主权发行人选择无效或不在原表范围');
 const own=names.get(country.country)||country.country,records=directory.records.filter(r=>r.type==='sovereign_stock'&&r.country===country.country),labels=onsets.filter(r=>r.country===country.country);
 return {available:true,asof,identity:SOVEREIGN_SOURCE.identity,source:SOVEREIGN_SOURCE,status:repo.status(),snapshot:{id:s.id,dataHash:s.data_hash,rawHash:s.raw_hash,fetchedAt:s.fetched_at,sourceRevision:s.data.sourceRevision,downloadUrl:'/api/sovereign-raw?snapshot='+s.id},countries,country:{...country,label:own,code:caseCountryCode(country.country)},series:Object.fromEntries(Object.entries(country.series).map(([id,series])=>[id,{...series,id,label:SOVEREIGN_KINDS[id],frequency:'A',unit:'百万美元',displayUnit:'十亿美元',scale:.001}])),directoryRecords:records.map(r=>({id:r.id,startYear:r.startYear,endYear:r.endYear,precision:r.precision,notes:r.notes})),onsetLabels:labels,labelReview:sovereignLabelReview(s.data),current:{probabilities:null,reason:'主权年度研究在“年度预警研究”中单独查看。年度余额不是新起始标签；2018年后LV标签未知，当前概率仍不发布。'},formalProbabilityPublished:false,cautions:['数据为2026版当前可得工作簿的原始数值及缓存公式结果，属于事后复盘；不是各历史年份当时已知版本。','总违约余额按原表定义，不是政府债务总额；国内财政欠款另列，不能再次加到原表总额上。','来源只列具备记录的发行人；未列国家不补零。历史实体与当前国家不自动合并。','年度标签没有精确日；图上年度锚点只用于定位，不代表该日发生、公布或余额达到此值。','质量分数1表示相对较高可靠性，4表示相对较低可靠性；是来源判断，不是危机概率或统计置信区间。','红色0可能代表小于50万美元的正余额；原数、红色标记及未知星号分别保留，负数保留待核验，不改为零。','2025为初步估计；固定2026版的后续修订由后台检查并保存，新年度版本需要核验后接入，未自动改写危机目录。']};
}
