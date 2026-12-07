import {parseCsv} from './csv.mjs';
export const THAILAND_RESERVE_URL='https://app.bot.or.th/BTWS_STAT/statistics/BOTWEBSTAT.aspx?reportID=80&language=ENG';
export const THAILAND_RESERVE_SOURCES={thaiReserves:{label:'泰国央行月度储备与远期净头寸',unit:'百万美元',url:THAILAND_RESERVE_URL}};
export const THAILAND_RESERVE_NOTES=[
 'BOT EC_XT_030月末存量，原单位百万美元。总储备含黄金、SDR和IMF储备头寸；与WDI年度不含黄金储备分别展示。',
 '净储备为本表总储备加远期净头寸；负远期头寸表示净卖出承诺。该净额仍不等于扣除全部外债、受限资产等之后可自由动用的外汇，也不是危机概率。',
 '来源当前修订版，不代表1997年当时已经公布的版本。表页更新时间、采集时间与每个月首次发布日期分开；未取得逐月首次发布日期。',
 '2000-05起的月末观测跨越5月26日全部储备组成按市价计值的切换；2016-10起的储备范围、2024-03月末黄金纯度定义有来源注记，切换前断线。',
 '资料1993-01起，远期及净储备的早期n.a.保持缺失；不以零、插值或后来的头寸填补。'
];
const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const norm=s=>String(s).trim().replace(/\s+/g,' ');
function month(s){const m=/^([A-Z]{3}) (\d{4})$/.exec(norm(s));if(!m||!months.includes(m[1]))throw Error('BOT储备统计月无效');return m[2]+'-'+String(months.indexOf(m[1])+1).padStart(2,'0');}
export function parseThailandReserves(raw){
 const bundle=JSON.parse(String(raw));if(bundle.format!=='bot-reserves-http-1'||bundle.url!==THAILAND_RESERVE_URL||typeof bundle.landingHtml!=='string'||typeof bundle.csv!=='string')throw Error('BOT储备原始响应包无效');
 const html=norm(bundle.landingHtml);if(!html.includes('EC_XT_030')||!html.includes('From May 26, 2000')||!html.includes('Starting March 29, 2024')||!html.includes('Starting October 2016')||!html.includes('995/1,000'))throw Error('BOT储备口径注释变动，须重新核验');
 const rows=parseCsv(bundle.csv),header=rows.find(r=>r[0]===''&&r[1]===''&&r[2]&&/^[A-Z]{3} \d{4}$/.test(norm(r[2])));if(!rows[0]?.[0].includes('Bank of Thailand')||!rows[1]?.[0].includes('EC_XT_030 : International Reserves')||!header)throw Error('BOT储备CSV身份或表头无效');
 const periods=header.slice(2).map(month),sorted=[...periods].sort();if(new Set(periods).size!==periods.length||sorted[0]!=='1993-01'||sorted.some((p,i)=>i&&Number(p.slice(0,4))*12+Number(p.slice(5))-Number(sorted[i-1].slice(0,4))*12-Number(sorted[i-1].slice(5))!==1))throw Error('BOT储备历史截断、统计月重复或中间缺列');
 const selection=bundle.selection;if(selection?.drpPeriod!=='MTH'||selection.drpFromYear!=='1993xxxx'||selection.drpFromMonth!=='xxxx01xx'||!/^\d{4}xxxx$/.test(selection.drpToYear||'')||!/^xxxx(0[1-9]|1[0-2])xx$/.test(selection.drpToMonth||'')||sorted.at(-1)!==selection.drpToYear.slice(0,4)+'-'+selection.drpToMonth.slice(4,6))throw Error('BOT返回范围与请求的完整月度历史不一致');
 const all=new Map();for(const r of rows.filter(r=>/^\d+$/.test(r[0]))){if(all.has(r[0])||r.length!==header.length)throw Error('BOT储备原表行重复或错列');all.set(r[0],r);}
 if(norm(all.get('1')?.[1])!=='(Millions of US Dollars)'||norm(all.get('9')?.[1])!=='(Millions of Baht) 4/')throw Error('BOT储备币种或单位变动');
 const specs=[['records','6','Gross International Reserves'],['forwardRecords','7','Net Forward Position'],['netRecords','8','Net International Reserves']];
 const fields=Object.fromEntries(specs.map(([key,id,label])=>{const r=all.get(id);if(!r||norm(r[1])!==label)throw Error('BOT储备指标行身份不符');return [key,periods.map((p,i)=>{const s=r[i+2].trim();if(s==='n.a.'||s==='')return[p,null];if(!/^-?\d+(?:\.\d+)?$/.test(s))throw Error('BOT储备非数值单元格');return[p,Number(s)];}).sort((a,b)=>a[0].localeCompare(b[0]))];}));
 if(Object.values(fields).some(records=>!records.some(r=>Number.isFinite(r[1])))||fields.records.some(r=>r[1]!==null&&r[1]<0))throw Error('BOT储备字段无有效值或总额出现负余额');
 for(let i=0;i<fields.records.length;i++){const a=fields.records[i][1],b=fields.forwardRecords[i][1],c=fields.netRecords[i][1];if([a,b,c].every(Number.isFinite)&&Math.abs(a+b-c)>.021)throw Error('BOT净储备与总储备/远期头寸不一致');}
 const updated=rows.find(r=>r[0].startsWith('Last Updated : '))?.[0].slice(15);if(!updated||!/^\d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}$/.test(updated))throw Error('BOT表更新时间缺失');
 const flags={'2000-05':{methodChange:'5月26日起全部储备组成按市价计值；跨越口径切换，不将全部跳变解释为经济冲击。'},'2016-10':{methodChange:'来源注2：储备口径纳入新增SDR篮子货币。'},'2024-03':{methodChange:'3月29日起按IMF定义仅列纯度至少995/1000的黄金；不是黄金实际持有量等额变化。'}};
 return {kind:'thaiReserves',frequency:'M',periodConvention:'月末存量',unit:'百万美元',sourceUpdated:updated,sourceUpdatedTimezone:'Asia/Bangkok',sourcePublished:null,countries:{TH:{label:'泰国',...fields,flags}},notes:THAILAND_RESERVE_NOTES};
}
function attributes(tag){return Object.fromEntries([...tag.matchAll(/([\w$-]+)\s*=\s*"([^"]*)"/g)].map(m=>[m[1],m[2].replaceAll('&amp;','&').replaceAll('&quot;','"')]));}
function hiddenFields(html){const p=new URLSearchParams([...html.matchAll(/<input\b[^>]*>/gi)].map(m=>attributes(m[0])).filter(a=>a.type==='hidden'&&a.name).map(a=>[a.name,a.value||'']));if(!p.has('__VIEWSTATE'))throw Error('BOT公开表单校验字段缺失');return p;}
function selected(html,name){const select=[...html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)].find(m=>attributes(m[1]).name===name);if(!select)throw Error('BOT公开选择框缺失');const option=[...select[2].matchAll(/<option\b([^>]*)>/gi)].find(m=>/\bselected(?:\s|=|$)/i.test(m[1]));if(!option)throw Error('BOT最近统计期未给出');return attributes(option[1]).value;}
export async function fetchThailandReserveBundle(fetcher=fetch){
 let cookie='';
 async function request(options={},timeoutMs=18000){const r=await fetcher(THAILAND_RESERVE_URL,{...options,headers:{...options.headers,...(cookie?{Cookie:cookie}:{})},signal:AbortSignal.timeout(timeoutMs)});if(!r.ok)throw Error('BOT来源HTTP '+r.status);const cookies=r.headers.getSetCookie?.()||[];if(cookies.length)cookie=cookies.map(s=>s.split(';')[0]).join('; ');return r;}
 const landingHtml=await(await request()).text();if(landingHtml.length>1000000)throw Error('BOT起始表页过大');const toYear=selected(landingHtml,'drpToYear'),toMonth=selected(landingHtml,'drpToMonth');if(!/^\d{4}xxxx$/.test(toYear)||!/^xxxx(0[1-9]|1[0-2])xx$/.test(toMonth))throw Error('BOT最新统计期格式变动');
 const selection={drpPeriod:'MTH',drpFromYear:'1993xxxx',drpFromMonth:'xxxx01xx',drpToYear:toYear,drpToMonth:toMonth},params=hiddenFields(landingHtml);for(const[k,v]of Object.entries(selection))params.set(k,v);params.set('btnSubmit','Submit');
 const page=await(await request({method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:params},45000)).text();if(page.length>8000000)throw Error('BOT全历史表页过大');const exp=hiddenFields(page);for(const[k,v]of Object.entries(selection))exp.set(k,v);exp.set('imbExportText.x','9');exp.set('imbExportText.y','9');
 const response=await request({method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:exp});if(!/csv/i.test(response.headers.get('content-type')||''))throw Error('BOT导出未返回CSV');const csv=Buffer.from(await response.arrayBuffer()).toString('utf8');if(csv.length>2000000)throw Error('BOT储备CSV过大');const raw=JSON.stringify({format:'bot-reserves-http-1',url:THAILAND_RESERVE_URL,landingHtml,selection,csv});parseThailandReserves(raw);return raw;
}
