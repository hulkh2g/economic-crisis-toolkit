import {readFileSync,existsSync} from 'node:fs';
import {crisisEvidence,eventEvidence} from './events.mjs';
const datasets=['crises','cycles','currency'].map(name=>new URL('../data/'+name+'.json',import.meta.url)).filter(file=>existsSync(file)).map(file=>JSON.parse(readFileSync(file,'utf8')));
const dataset={manifest:{generatedAt:datasets.map(d=>d.manifest.generatedAt).sort().at(-1),coverage:Object.assign({},...datasets.map(d=>d.manifest.coverage)),sources:Object.assign({},...datasets.map(d=>d.manifest.sources))},records:datasets.flatMap(d=>d.records).map(record=>record.country==='Türkiye'?{...record,countryZh:'土耳其'}:record)};
const monthFile=new URL('../data/banking-months.json',import.meta.url),monthData=existsSync(monthFile)?JSON.parse(readFileSync(monthFile,'utf8')):{records:[]},monthsById=new Map(monthData.records.map(r=>[r.id,r]));
if(monthData.source){dataset.manifest.sources.imf_2026_pdf=monthData.source;dataset.manifest.coverage.verifiedBankingStartMonths=monthData.records.length;}
export function crisisDirectory({from=1995,to=2026,type='',search=''}={}){
 if(!Number.isInteger(from)||!Number.isInteger(to)||from>to)throw new Error('Invalid year range');
 const q=search.trim().toLowerCase();
 const records=dataset.records.filter(r=>r.startYear<=to&&(r.onsetOnly?r.startYear:(r.endYear||dataset.manifest.sources[r.source]?.coverageEndYear||dataset.manifest.coverage.imfEnd))>=from&&(!type||r.type===type)&&(!q||(r.country+' '+r.countryZh+' '+r.startYear+' '+(monthsById.get(r.id)?.startPeriod||'')).toLowerCase().includes(q))).map(record=>{const evidence=crisisEvidence(record.id),month=monthsById.get(record.id);return {...record,...(month&&month.startYear===record.startYear?{startPeriod:month.startPeriod,startPrecision:'month',endPrecision:'year',onsetEvidence:month}:{}),evidence:{status:evidence.status,complete:false,eventCount:evidence.eventCount,eventIds:evidence.events.map(e=>e.id)}};});
 return {manifest:dataset.manifest,records,eventIndex:Object.fromEntries(eventEvidence().events.map(event=>[event.id,event])),evidenceCoverage:{linkedRecords:records.filter(r=>r.evidence.eventCount).length,totalRecords:records.length,complete:false}};
}
export function crisisSource(id){return dataset.manifest.sources[id]||null;}
export function cycleSpans(region){
 const endDate=(period,precision)=>{const year=Number(period.slice(0,4)),month=precision==='quarter'?Number(period.at(-1))*3:Number(period.slice(5,7));return new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);};
 const startDate=(period,precision)=>period.slice(0,4)+'-'+String(precision==='quarter'?(Number(period.at(-1))-1)*3+1:Number(period.slice(5,7))).padStart(2,'0')+'-01';
 return dataset.records.filter(r=>r.type==='recession'&&r.region===region&&r.endYear>=1995).map(r=>[startDate(r.startPeriod,r.precision),endDate(r.endPeriod,r.precision)]);
}
