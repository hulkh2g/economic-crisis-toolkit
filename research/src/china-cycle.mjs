import {monthIndex,monthDate} from './multisignal.mjs';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
export const CHINA_CYCLE_CODE_HASH=createHash('sha256').update(readFileSync(new URL('./china-cycle.mjs',import.meta.url))).digest('hex');
export function chinaCycleContext(records){
 const rows=[...records].sort((a,b)=>a[0].localeCompare(b[0])),labels=new Map(),spells=[];let current=null,prior=null;
 for(const [date,value] of rows){
  if(value!==null&&value!==0&&value!==1)throw new Error('中国增长周期标签只允许0、1或缺失');
  const m=monthIndex(date);if(monthDate(m)!==date)throw new Error('中国增长周期必须保持原始月度日期');if(labels.has(m))throw new Error('中国增长周期标签月份重复');labels.set(m,value);
  const adjacent=prior&&prior.m+1===m;
  if(value===1){
   if(!current||!adjacent){if(current){current.endKnown=false;spells.push(current);}current={id:'cn-growth-'+date.slice(0,7),startPeriod:date.slice(0,7),endPeriod:date.slice(0,7),startKnown:Boolean(adjacent&&prior.value===0),endKnown:false};}
   current.endPeriod=date.slice(0,7);
  }else if(current){current.endKnown=Boolean(adjacent&&value===0);spells.push(current);current=null;}
  prior={m,value};
 }
 if(current)spells.push(current);
 const valid=rows.filter(([,v])=>v===0||v===1),onsets=new Set([...labels].filter(([m,v])=>v===1&&labels.get(m-1)===0).map(([m])=>m));
 return {labels,onsets,spells:spells.map(s=>({...s,kind:'growth_downturn',precision:'month',source:'https://fred.stlouisfed.org/series/CHNREC',note:!s.endKnown?'截至档案末端或缺口仍为1；末端不是已确认谷底，不推断之后持续或恢复。':!s.startKnown?'记录开始或缺口后已为1，起点不是已确认峰值。':'按来源月度标签识别的历史区间，非金融危机事件日。'})),firstPeriod:valid[0]?.[0]?.slice(0,7)||null,lastPeriod:valid.at(-1)?.[0]?.slice(0,7)||null,lastMonth:valid.length?monthIndex(valid.at(-1)[0]):null,lastValue:valid.at(-1)?.[1]??null,identity:'FRED对OECD增长周期转折点的历史编码；不是中国官方衰退或金融危机标签'};
}
export function chinaGrowthSpans(store){
 const records=store.latest('CHNREC')?.records;if(!records)return [];
 return chinaCycleContext(records).spells.filter(s=>s.endPeriod>='1995-01').map(s=>[s.startPeriod<'1995-01'?'1995-01-01':s.startPeriod+'-01',new Date(Date.UTC(Number(s.endPeriod.slice(0,4)),Number(s.endPeriod.slice(5,7)),0)).toISOString().slice(0,10)]);
}
