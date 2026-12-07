export function parseCsv(input){
 const text=String(input).replace(/^\ufeff/,'');const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else quoted=false;}else field+=c;continue;}
  if(c==='"'){if(field)throw new Error('Unexpected quote in CSV');quoted=true;}
  else if(c===','){row.push(field);field='';}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(v=>v!==''))rows.push(row);row=[];field='';}
  else field+=c;
 }
 if(quoted)throw new Error('Unterminated CSV quoted field');
 if(field||row.length){row.push(field);if(row.some(v=>v!==''))rows.push(row);}
 return rows;
}
export function validDate(date){return /^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;}
export function validateRecords(records){
 const dates=new Set();let valid=0;
 for(const [date,value] of records){if(!validDate(date))throw new Error('Invalid observation date: '+date);if(dates.has(date))throw new Error('Duplicate observation date: '+date);dates.add(date);if(value!==null){if(!Number.isFinite(value))throw new Error('Invalid observation value');valid++;}}
 if(!valid)throw new Error('No valid observations');
 return [...records].sort((a,b)=>a[0].localeCompare(b[0]));
}
export function parseFred(text,sourceId,vintageDate=null){
 const rows=parseCsv(text),expected=sourceId+(vintageDate?'_'+vintageDate.replaceAll('-',''):'');
 if(!rows.length||!['observation_date','DATE'].includes(rows[0][0])||rows[0][1]!==expected||rows[0].length!==2)throw new Error('Unexpected source columns: expected '+expected);
 const dates=new Set();const records=rows.slice(1).map(row=>{
  if(row.length!==2||!validDate(row[0]))throw new Error('Malformed observation row');
  const date=row[0],str=row[1].trim();if(dates.has(date))throw new Error('Duplicate date');dates.add(date);
  if(vintageDate&&date>vintageDate)throw new Error('Observation extends beyond historical information date');
  const value=str===''||str==='.'?null:Number(str);if(value!==null&&!Number.isFinite(value))throw new Error('Invalid numeric observation');
  return [date,value];
 });
 return {column:expected,records:records.sort((a,b)=>a[0].localeCompare(b[0]))};
}
export function calendarYoY(records){
 const byMonth=new Map(records.map(([date,value])=>[date.slice(0,7),value]));
 return records.map(([date,value])=>{const last=`${Number(date.slice(0,4))-1}${date.slice(4,7)}`,prior=byMonth.get(last);return [date,value!==null&&Number.isFinite(value)&&Number.isFinite(prior)&&prior!==0?(value/prior-1)*100:null];});
}
export function observationDate(period){
 if(/^\d{4}-Q[1-4]$/.test(period))return period.slice(0,4)+'-'+String((Number(period.at(-1))-1)*3+1).padStart(2,'0')+'-01';
 if(/^\d{4}-\d{2}$/.test(period)&&validDate(period+'-01'))return period+'-01';
 if(/^\d{4}$/.test(period))return period+'-01-01';
 if(validDate(period))return period;
 throw new Error('Unsupported observation period: '+period);
}
export function parseEurostat(json,expected={}){
 const timeIndex=json?.dimension?.time?.category?.index;if(!timeIndex||!json.value)throw new Error('Eurostat response lacks time or values');
 for(const [dimension,value] of Object.entries(expected)){const keys=Object.keys(json.dimension[dimension]?.category?.index||{});if(keys.length!==1||keys[0]!==value)throw new Error('Unexpected Eurostat dimension: '+dimension);}
 const timePos=json.id.indexOf('time'),multiplier=json.size.slice(timePos+1).reduce((a,b)=>a*b,1);
 if(timePos<0)throw new Error('Eurostat time dimension is absent');
 if(json.size.filter((_,i)=>i!==timePos).some(v=>v!==1))throw new Error('Eurostat query must select one value for each non-time dimension');
 const records=Object.entries(timeIndex).map(([period,index])=>{const raw=json.value[index*multiplier];if(raw!==undefined&&raw!==null&&(typeof raw!=='number'||!Number.isFinite(raw)))throw new Error('Invalid Eurostat observation value');return [observationDate(period),raw??null];});
 return {records:validateRecords(records),column:json.label||'Eurostat'};
}
export function parseBis(text,expected){
 const rows=parseCsv(text),header=rows.shift(),column=name=>{const index=header?.indexOf(name);if(index===undefined||index<0)throw new Error('BIS response lacks '+name);return index;};
 const dimensions=Object.entries(expected).map(([name,value])=>[name,column(name),value]),time=column('TIME_PERIOD'),value=column('OBS_VALUE');
 const records=rows.map(row=>{
  if(row.length!==header.length)throw new Error('Malformed BIS row');
  for(const [name,index,expectedValue] of dimensions)if(row[index]!==expectedValue)throw new Error('Unexpected BIS dimension: '+name);
  const raw=row[value]?.trim();if(raw===undefined)throw new Error('BIS observation value absent');
  return [observationDate(row[time]),raw===''||raw==='.'?null:Number(raw)];
 });return {records:validateRecords(records)};
}
export function parseEcb(text,seriesKey,{unit=null,frequency=null,unitMultiplier=null,dimensions={}}={}){
 const rows=parseCsv(text),header=rows.shift(),column=name=>{const i=header?.indexOf(name);if(i===undefined||i<0)throw new Error('ECB response lacks '+name);return i;};
 const key=column('KEY'),time=column('TIME_PERIOD'),value=column('OBS_VALUE'),unitIndex=unit?column('UNIT'):-1,freqIndex=frequency?column('FREQ'):-1,statusIndex=header.indexOf('OBS_STATUS'),multiplierIndex=unitMultiplier!==null?column('UNIT_MULT'):-1;
 const checkedDimensions=Object.entries(dimensions).map(([name,expected])=>[name,column(name),expected]);
 const flags={};const records=rows.map(row=>{
  if(row.length!==header.length)throw new Error('Malformed ECB row');
  for(const [name,index,expected] of checkedDimensions)if(row[index]!==expected)throw new Error('Unexpected ECB dimension: '+name);
  if(row[key]!==seriesKey)throw new Error('Unexpected ECB series key');
  if(unit&&row[unitIndex]!==unit)throw new Error('Unexpected ECB unit');
  if(frequency&&row[freqIndex]!==frequency)throw new Error('Unexpected ECB frequency');
  if(unitMultiplier!==null&&row[multiplierIndex]!==unitMultiplier)throw new Error('Unexpected ECB unit multiplier');
  if(frequency==='M'&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(row[time]))throw new Error('Unsupported ECB monthly label');
  if(frequency==='Q'&&!/^\d{4}-Q[1-4]$/.test(row[time]))throw new Error('Unsupported ECB quarterly label');
  const original=row[time],date=frequency==='M'?original+'-01':frequency==='Q'?observationDate(original):original,raw=row[value]?.trim();if(!validDate(date))throw new Error('Unsupported ECB observation period');
  if(statusIndex>=0&&row[statusIndex])flags[date]=row[statusIndex];
  return [date,raw===''||raw==='.'?null:Number(raw)];
 });return {records:validateRecords(records),flags,column:seriesKey};
}
