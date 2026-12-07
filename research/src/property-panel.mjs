import {readFileSync} from 'node:fs';
import {parseCsv,observationDate,validateRecords} from './csv.mjs';
import {hash} from './store.mjs';
const reference=JSON.parse(readFileSync(new URL('../data/fiscal-country-reference.json',import.meta.url)));
if(hash(readFileSync(new URL('../data/sources/'+reference.file,import.meta.url)))!==reference.sha256)throw new Error('住宅价格经济体参考指纹不符');
const allowed=new Set(reference.countries.map(c=>c.code)),names=new Intl.DisplayNames(['zh-Hans'],{type:'region'});
export const PROPERTY_METHOD=JSON.parse(readFileSync(new URL('../data/property-methodology.json',import.meta.url)));
export const PROPERTY_SOURCES=Object.fromEntries([['propertyReal','R','实际住宅价格指数（BIS）'],['propertyNominal','N','名义住宅价格指数（BIS）']].map(([kind,value,label])=>[kind,{label,unit:'2010=100',value,url:'https://stats.bis.org/api/v1/data/WS_SPP/Q..'+value+'.628/all?format=csv'}]));
export function propertyLabel(code){return allowed.has(code)?names.of(code):null;}
export function parsePropertyPanel(text,kind){
 if(!Object.hasOwn(PROPERTY_SOURCES,kind))throw new Error('住宅价格类型无效');const spec=PROPERTY_SOURCES[kind],rows=parseCsv(text),header=rows.shift(),column=n=>{const i=header?.indexOf(n);if(i===undefined||i<0)throw new Error('BIS住宅价格缺少字段 '+n);return i;},fixed={FREQ:'Q',VALUE:spec.value,UNIT_MEASURE:'628',UNIT_MULT:'0'},dims=Object.entries(fixed).map(([n,v])=>[n,column(n),v]),area=column('REF_AREA'),time=column('TIME_PERIOD'),value=column('OBS_VALUE'),status=column('OBS_STATUS'),pre=column('OBS_PRE_BREAK'),byCountry=new Map(),excluded=new Set();
 for(const row of rows){
  if(row.length!==header.length)throw new Error('住宅价格CSV行结构无效');for(const [n,i,v] of dims)if(row[i]!==v)throw new Error('住宅价格维度不符 '+n);if(!/^\d{4}-Q[1-4]$/.test(row[time]))throw new Error('住宅价格须保留原季度');
  if(!allowed.has(row[area])){excluded.add(row[area]);continue;}const code=row[area],period=observationDate(row[time]),raw=row[value].trim(),v=raw===''||raw==='.'?null:Number(raw);if(v!==null&&(!Number.isFinite(v)||v<=0))throw new Error('住宅价格指数无效');
  if(!byCountry.has(code))byCountry.set(code,{label:propertyLabel(code),records:[],flags:{},comparisonNote:PROPERTY_METHOD.countries[code]?.note||'本经济体历史方法和地域可能变化；本版未完整编码该国的口径切换，请另读BIS原文。'});const c=byCountry.get(code);c.records.push([period,v]);c.flags[period]={status:row[status],...(row[pre]?{preBreak:row[pre]}:{}),...(PROPERTY_METHOD.countries[code]?.changes[row[time]]?{methodChange:PROPERTY_METHOD.countries[code].changes[row[time]]}:{})};
 }
 const countries=Object.fromEntries([...byCountry].sort(([a],[b])=>a.localeCompare(b)).map(([code,c])=>[code,{...c,records:validateRecords(c.records)}]));if(!Object.values(countries).some(c=>c.records.some(r=>r[1]!==null)))throw new Error('住宅价格没有匹配的有效原值');
 return {kind,frequency:'Q',unit:spec.unit,countries,excludedAreas:[...excluded].sort(),rawPositions:rows.length,geography:'严格ISO2匹配的BIS经济体；香港单列，4T/5R/XM/XW等合计不当作国家。',identity:'BIS最新修订季度住宅指数；不是事件日价格、全国统一覆盖、历史实时版本或危机概率'};
}
