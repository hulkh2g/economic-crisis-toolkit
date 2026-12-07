import {readFileSync} from 'node:fs';
import {hash} from './store.mjs';
const directory=new URL('../data/sloos-evidence/',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('manifest.json',directory),'utf8'));
export const SLOOS_CONVENTION='SLOOS调查轮次';
const editions={
 '2008-10-01':{file:'oct2008.html',label:'2008年10月调查',pageUpdatedAt:'2008-11-03',coverage:'问卷询问过去三个月的变化；银行10月2日起收到问卷，10月16日截止答复。不能把结果读成完整第四季度。'},
 '2026-10-01':{file:'oct2026.html',label:'2026年10月调查',pageUpdatedAt:'2026-11-02',coverage:'问卷回顾过去三个月，原文称通常对应2026年第三季度；9月21日发出，10月5日截止答复。不能把结果读成完整第四季度。'}
};
export function sloosEvidence(name){const source=manifest.find(s=>s.file===name);if(!source)return null;const bytes=readFileSync(new URL(name,directory));if(hash(bytes)!==source.sha256)throw Error('SLOOS时间口径原文指纹不符');return{...source,bytes};}
export function sloosSnapshotDetails(store,snapshot,spec){
 if(spec.id!=='DRTSCILM')return null;
 const observationSources=Object.fromEntries(snapshot.records.map(([date])=>{
  const edition=editions[date],source=manifest.find(s=>s.file===(edition?.file||'index.html')),q=Math.floor((Number(date.slice(5,7))-1)/3)+1;
  const label=date.slice(0,4)+'年第'+q+'季度来源标签 · '+(edition?.label||'SLOOS调查轮次');
  return[date,{surveyRound:true,periodLabel:label,publicationDate:null,sourcePageDate:edition?.pageUpdatedAt||null,url:source.url,downloadUrl:'/api/sloos-evidence?name='+source.file,sourceHash:source.sha256,coverage:edition?.coverage||'通常回顾调查前几个月；此轮实际问卷覆盖期、调查月份和公布日尚未逐期核实，不机械平移成上一季。',valueNote:edition?edition.label+'；原文页标注更新 '+edition.pageUpdatedAt+'，不是此FRED修订值的首次公布日。':'SLOOS调查轮次，不是完整季度统计值；此轮公布日与确切覆盖期未核实。'}];
 }));
 return{periodConvention:SLOOS_CONVENTION,identity:{basis:'FRED原始季度标签及数值；调查时间口径另引美联储原文，不是实时公布记录'},observationSources};
}
