import {readFileSync} from 'node:fs';
import {sovereignWorksheet} from './sovereign-xlsx.mjs';
export const JST_METHOD=JSON.parse(readFileSync(new URL('../data/jst-methodology.json',import.meta.url)));
export const JST_SOURCE={kind:'jst',url:'https://www.macrohistory.net/app/download/9834512569/JSTdatasetR6.xlsx',label:'JST长期年度历史资料'};
export const JST_FIELDS=['gdp','tloans','hpnom','cpi','crisisJST','crisisJST_old'];
const column=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
export function parseJstRows(rows){
 if(rows.length<2)throw new Error('JST工作簿没有数据');const header=rows[0];
 if(new Set(header).size!==header.length)throw new Error('JST字段重复');const required=['year','country','iso',...JST_FIELDS];
 if(required.some(k=>!header.includes(k)))throw new Error('JST必需字段缺失');
 const indices=Object.fromEntries(required.map(k=>[k,header.indexOf(k)])),allowed=new Map(JST_METHOD.countries.map(c=>[c.iso3,c])),countries={},keys=new Set();
 for(const r of rows.slice(1)){
  const iso=r[indices.iso],spec=allowed.get(iso),year=r[indices.year];if(!spec||!Number.isInteger(year)||year<1870||year>new Date().getUTCFullYear())throw new Error('JST经济体或年份无效');
  const key=iso+'-'+year;if(keys.has(key))throw new Error('JST国家年重复');keys.add(key);
  const vals=JST_FIELDS.map(k=>{const v=r[indices[k]]??null;if(v!==null&&(typeof v!=='number'||!Number.isFinite(v)))throw new Error('JST数值无效 '+key+' '+k);if(k.startsWith('crisis')&&v!==null&&v!==0&&v!==1)throw new Error('JST危机标签须为0、1或缺失');return v;});
  (countries[spec.code]??={...spec,records:[]}).records.push([year,...vals]);
 }
 if(Object.keys(countries).length!==allowed.size)throw new Error('JST经济体缺失');
 const lastYear=Math.max(...Object.values(countries).flatMap(c=>c.records.map(r=>r[0])));
 for(const c of Object.values(countries)){c.records.sort((a,b)=>a[0]-b[0]);if(c.records[0][0]!==1870||lastYear<2020||c.records.length!==lastYear-1870+1||c.records.at(-1)[0]!==lastYear)throw new Error('JST国家年位置不完整；保留缺失值，不删除缺值行');}
 return {kind:'jst',sheet:'Sheet1',frequency:'A',fields:['year',...JST_FIELDS],positions:keys.size,countries:Object.fromEntries(Object.entries(countries).sort(([a],[b])=>a.localeCompare(b))),identity:JST_METHOD.identity};
}
export function parseJstPanel(bytes){
 const sheet=sovereignWorksheet(bytes);if(sheet.name!=='Sheet1')throw new Error('JST工作表名称变化，需要核对');
 const top=sheet.rows[0];if(!top)throw new Error('JST首行缺失');const width=top.cells.size;
 const rows=sheet.rows.map(r=>Array.from({length:width},(_,i)=>{const c=r.cells.get(column(i));if(c?.formula)throw new Error('JST原值出现公式，需要核对');return c?.value??null;}));
 return parseJstRows(rows);
}
export function jstValues(row){
 const [year,gdp,tloans,hpnom,cpi,crisisJST,crisisJST_old]=row;
 return {year,gdp,tloans,hpnom,cpi,crisisJST,crisisJST_old,creditGdp:Number.isFinite(gdp)&&gdp>0&&Number.isFinite(tloans)&&tloans>=0?100*tloans/gdp:null,realHousePrice:Number.isFinite(hpnom)&&hpnom>0&&Number.isFinite(cpi)&&cpi>0?100*hpnom/cpi:null};
}
