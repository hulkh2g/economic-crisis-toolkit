const day=86400000,iso=t=>new Date(t).toISOString().slice(0,10);
export function casePeriod(period,frequency,convention=null){
 const year=Number(period.slice(0,4));let start,end,label;
 if(!/^\d{4}/.test(period))throw new Error('Invalid original period');
 if(frequency==='A'){if(!/^\d{4}$/.test(period))throw new Error('Invalid annual period');if(convention==='日本财年（翌年3月末）'){start=Date.UTC(year,3,1);end=Date.UTC(year+1,3,1)-day;label='FY'+period+'（'+(year+1)+'-03-31期末）';}else{start=Date.UTC(year,0,1);end=Date.UTC(year+1,0,1)-day;label=period+'年度';}}
 else if(frequency==='M'){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))throw new Error('Invalid monthly period');const month=Number(period.slice(5,7))-1;start=Date.UTC(year,month,1);end=Date.UTC(year,month+1,1)-day;label=period+(convention==='statistical_month'?'月度':'月末');}
 else if(frequency==='Q'){if(!/^\d{4}-(01|04|07|10)-01$/.test(period))throw new Error('Invalid quarter');const month=Number(period.slice(5,7))-1;start=Date.UTC(year,month,1);end=Date.UTC(year,month+3,1)-day;label=year+'年第'+(month/3+1)+'季度';}
 else throw new Error('Unknown original frequency');
 return {start,end,t:convention==='日本财年（翌年3月末）'||frequency==='M'&&convention!=='statistical_month'?end:Math.round((start+end)/2/day)*day,label,startDate:iso(start),endDate:iso(end)};
}
export function caseSample(series,time){
 const date=iso(time),year=date.slice(0,4),month=Number(date.slice(5,7)),period=series.frequency==='A'?(series.periodConvention==='日本财年（翌年3月末）'?String(Number(year)-(month<=3?1:0)):year):series.frequency==='M'?date.slice(0,7):year+'-'+String(Math.floor((month-1)/3)*3+1).padStart(2,'0')+'-01',record=series.records.find(r=>r[0]===period),p=casePeriod(period,series.frequency,series.periodConvention);
 return {...p,period,value:Number.isFinite(record?.[1])?record[1]:null};
}
export function caseOnset(record){
 const p=record.startPeriod||String(record.startYear);if(/^\d{4}-Q[1-4]$/.test(p))return casePeriod(p.slice(0,4)+'-'+String((Number(p.at(-1))-1)*3+1).padStart(2,'0')+'-01','Q');
 if(/^\d{4}-\d{2}$/.test(p))return casePeriod(p,'M');return casePeriod(String(record.startYear),'A');
}
export function caseFlag(series,period){if(!Array.isArray(series.flags))return series.flags?.[period]||null;const p=casePeriod(period,series.frequency),date=new Date(p.start),key=date.getUTCFullYear()+'-Q'+(Math.floor(date.getUTCMonth()/3)+1),value=series.flags.find(r=>r[0]===key)?.[1];return value?{status:value}:null;}
export function caseContextEvents(events,series,time){const p=caseSample(series,time);return events.filter(e=>!['数据发布','事后认定'].includes(e.kind)&&(!e.caseMetricLinks||Boolean(e.caseMetricLinks[series.id]))&&Date.parse(e.date+'T00:00:00Z')>=p.start&&Date.parse(e.date+'T00:00:00Z')<=p.end);}
