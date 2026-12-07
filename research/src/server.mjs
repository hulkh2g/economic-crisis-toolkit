import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync,existsSync,realpathSync} from 'node:fs';
import {resolve,sep,extname,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openStore,hash} from './store.mjs';
import {catalog,groups,regions,coverageMatrix} from './catalog.mjs';
import {createAuth} from './auth.mjs';
import {sovereignDataRepository,collectSovereignData} from './sovereign-data.mjs';
import {fiscalDataRepository,collectFiscalData,FISCAL_SOURCES} from './fiscal-data.mjs';
import {sovereignPopulation} from './sovereign-sample.mjs';
import {sovereignResearchPayload} from './sovereign-research.mjs';
import {chartPayload,resolveSnapshot} from './payload.mjs';
import {refresh} from './collect.mjs';
import {validDate} from './csv.mjs';
import {today} from './time.mjs';
import {createSystemicLive} from './systemic-live.mjs';
import {crisisDirectory,crisisSource} from './crises.mjs';
import {bankingOutcomesReport,bankingOutcomesCsv} from './banking-outcomes.mjs';
import {researchRepository,modelDefinitions} from './research.mjs';
import {createBackups} from './backups.mjs';
import {eventEvidence,eventSource} from './events.mjs';
import {collectModelVintages,vintageAvailability} from './model-vintages.mjs';
import {collectLabelVintages,realtimeAvailability} from './label-vintages.mjs';
import {bankDataRepository,collectBankPanels,collectPropertyPanels} from './bank-data.mjs';
import {PROPERTY_METHOD} from './property-panel.mjs';
import {qualifyBankPropertySample} from './bank-property-sample.mjs';
import {collectJst,jstArchive,jstEvidence} from './jst-data.mjs';
import {JST_METHOD} from './jst-panel.mjs';
import {collectJapanHistoryPanels,collectThailandReserves} from './bank-data.mjs';
import {bankHealthRepository,collectBankHealth,collectBankCredit,BANK_HEALTH_SOURCES} from './bank-health-data.mjs';
import {qualifyBankHealth} from './bank-health-sample.mjs';
import {qualifyBankSample} from './bank-sample.mjs';
import {fxLabelComparison} from './fx-label-check.mjs';
import {bankCountries} from './bank-countries.mjs';
import {nyfedReferencePayload,nyfedEvidence} from './nyfed-reference.mjs';
import {bankCreditEvidence} from './bank-credit-evidence.mjs';
import {fxDataRepository,collectFxPanels,screenFxYears,fxChart,fxRawFormat} from './fx-data.mjs';
import {externalRiskPayload,qualifyExternalSample,externalDefinitionBytes} from './external-risk.mjs';
import {fxEvents,fxEventSource} from './fx-events.mjs';
import {qualifyCurrencySample} from './currency-sample.mjs';
import {caseDataCoverage,caseReplay,caseCountryCode} from './case-replay.mjs';
import {sloosEvidence} from './sloos-period.mjs';
import {blsEvidence} from './bls-period.mjs';
import {usTrainingSensitivity} from './us-sensitivity.mjs';
import {reviewUSOutcomes} from './us-outcome-review.mjs';
import {nbsCpiSourceDocument} from './nbs-release.mjs';
import {officialNewsRepository,collectOfficialNews} from './official-news.mjs';
import {cycleWatchRepository,collectCycleSources,cycleSourceAssessment} from './cycle-watch.mjs';
const project=resolve(fileURLToPath(new URL('..',import.meta.url)));
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
const loopback=ip=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(ip);
async function body(req){
 if(!(req.headers['content-type']||'').startsWith('application/json'))throw new Error('JSON request required');
 let size=0;const parts=[];for await(const chunk of req){size+=chunk.length;if(size>16384)throw new Error('Request too large');parts.push(chunk);}return JSON.parse(Buffer.concat(parts).toString('utf8')||'{}');
}
export function makeServer({store=openStore(resolve(project,'var/research.sqlite')),publicDir=resolve(project,'public'),siteOrigin='',scheduler=true,refreshFn=refresh,systemicLiveFactory=createSystemicLive,bankingRefreshFn=collectBankPanels,fxRefreshFn=collectFxPanels,newsRefreshFn=collectOfficialNews,cycleRefreshFn=collectCycleSources,sovereignRefreshFn=collectSovereignData,fiscalRefreshFn=collectFiscalData,bankHealthRefreshFn=collectBankHealth,bankCreditRefreshFn=collectBankCredit,propertyRefreshFn=collectPropertyPanels,japanHistoryRefreshFn=collectJapanHistoryPanels,thailandReservesRefreshFn=collectThailandReserves,jstRefreshFn=collectJst,updateIntervalMs=6*60*60*1000,initialDelayMs=null,backupDirectory=store.file&&store.file!==':memory:'?resolve(dirname(store.file),'backups'):null}={}){
 if(siteOrigin&&new URL(siteOrigin).origin!==siteOrigin)throw new Error('SITE_ORIGIN必须是完整站点来源，不含末尾斜杠或路径');
 if(updateIntervalMs<50)throw new Error('Invalid scheduler interval');
 store.register(catalog);const auth=createAuth(store.db,{secure:siteOrigin.startsWith('https://')});const research=researchRepository(store);
 const localPasswordBypass=!siteOrigin&&store.db.prepare("SELECT value FROM settings WHERE key='local_password_bypass'").get()?.value==='true';
 const localTestSession={csrf:randomBytes(24).toString('hex'),expires_at:null};
 const systemicLive=systemicLiveFactory(store);
 store.reconcileRuns();const backups=createBackups(store,{directory:backupDirectory}),bankData=bankDataRepository(store),bankHealth=bankHealthRepository(store),fxData=fxDataRepository(store),news=officialNewsRepository(store),cycleWatch=cycleWatchRepository(store),sovereignData=sovereignDataRepository(store),fiscalData=fiscalDataRepository(store);
 let origin=siteOrigin,job=null,timer=null,initialTimer=null;const root=existsSync(publicDir)?realpathSync(publicDir):resolve(publicDir);
 function headers(res){res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");res.setHeader('Cache-Control','no-store');}
 function json(res,status,value){headers(res);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}
 function redirect(res,path){headers(res);res.writeHead(303,{Location:path});res.end();}
 function loginDestination(url){try{const next=new URL(url.searchParams.get('next')||'/',origin);return next.origin===origin&&next.pathname==='/'?'/'+next.search:'/';}catch{return '/';}}
 const authLocation=(path,next)=>path+(next==='/'?'':'?next='+encodeURIComponent(next));
 function file(res,path){if(!existsSync(path)){json(res,404,{error:'文件不存在'});return;}headers(res);res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(readFileSync(path));}
 function startJob(options={}){
  if(job||store.hasActiveRun())return null;
  const current={startedAt:new Date().toISOString(),asof:options.asof||'',ids:options.ids||[],modelVintages:Boolean(options.modelVintages),labelVintages:Boolean(options.labelVintages),bankPanels:Boolean(options.bankPanels),fxPanels:Boolean(options.fxPanels),officialNews:Boolean(options.officialNews),cycleSources:Boolean(options.cycleSources),sovereignPanels:Boolean(options.sovereignPanels),fiscalPanels:Boolean(options.fiscalPanels),bankHealthPanels:Boolean(options.bankHealthPanels),progress:null,results:[],done:false};job=current;
  const observe={onStart:id=>current.runId=id,onResult:r=>current.results.push(r)};
  const task=options.systemicWarning?systemicLive.refresh():options.labelVintages?collectLabelVintages(store,catalog,{asof:options.asof||today(),refreshFn,alignCurrentSourceDay:true,...observe,onProgress:p=>current.progress=p}):options.japanHistoryPanels?japanHistoryRefreshFn(store,{...observe}):options.thailandReserves?thailandReservesRefreshFn(store,{...observe}):options.jstPanels?jstRefreshFn(store,{...observe}):options.propertyPanels?propertyRefreshFn(store,{...observe}):options.bankHealthPanels?(options.bankCreditOnly?bankCreditRefreshFn:bankHealthRefreshFn)(store,{...observe}):options.fiscalPanels?fiscalRefreshFn(store,{...observe}):options.sovereignPanels?sovereignRefreshFn(store,{...observe}):options.cycleSources?cycleRefreshFn(store,{...observe}):options.officialNews?newsRefreshFn(store,{...observe}):options.fxPanels?fxRefreshFn(store,{...observe}):options.bankPanels?bankingRefreshFn(store,{...observe}):options.modelVintages?collectModelVintages(store,catalog,{asof:options.asof||today(),refreshFn,...observe,onProgress:p=>current.progress=p}):refreshFn(store,catalog,{...options,through:today(),...observe});
  current.promise=task.then(async r=>{if(options.systemicWarning){current.systemicWarning=r;if(r.phase==='error')current.error=r.error;current.done=true;return;}current.runId=r.runId;
   if(options.labelVintages){await backups.ensure();current.done=true;return;}
   if(!options.thailandReserves&&!options.japanHistoryPanels&&!options.jstPanels&&!options.bankHealthPanels&&!options.propertyPanels){
   if(!options.fiscalPanels&&!options.sovereignPanels&&!options.cycleSources&&!options.officialNews&&!options.asof&&!options.modelVintages&&!options.bankPanels&&!options.fxPanels&&store.latest('GS10')&&store.latest('TB3MS'))await collectModelVintages(store,catalog,{asof:today(),from:today(),skipSaved:false,alignCurrentSourceDay:true,refreshFn,...observe});
   if(options.scheduled&&store.latest('USREC'))await collectLabelVintages(store,catalog,{asof:today(),from:today(),skipSaved:false,alignCurrentSourceDay:true,refreshFn,...observe});
   if(!options.fiscalPanels&&!options.sovereignPanels&&!options.cycleSources&&!options.officialNews&&!options.asof&&!options.bankPanels&&!options.modelVintages&&!options.fxPanels&&bankData.latest('gap'))await bankingRefreshFn(store,{...observe});
   if(!options.fiscalPanels&&!options.sovereignPanels&&!options.cycleSources&&!options.officialNews&&!options.asof&&!options.bankPanels&&!options.modelVintages&&!options.fxPanels&&fxData.hasData())await fxRefreshFn(store,{...observe});
   if(options.scheduled&&fiscalData.hasData())await fiscalRefreshFn(store,{...observe});
   if(options.scheduled&&sovereignData.hasData())await sovereignRefreshFn(store,{...observe});
   if(options.scheduled)await newsRefreshFn(store,{...observe});
   if(options.scheduled)await cycleRefreshFn(store,{...observe});
   if(options.scheduled&&bankHealth.latest('privateCredit'))await bankCreditRefreshFn(store,{...observe});
   if(options.scheduled&&(bankData.latest('propertyReal')||bankData.latest('propertyNominal')))await propertyRefreshFn(store,{...observe});
   if(options.bankCreditOnly)try{research.latest(undefined,'bankcredit');}catch(e){current.modelError='bankcredit: '+e.message;}
   if(!options.fiscalPanels&&!options.sovereignPanels&&!options.cycleSources&&!options.officialNews&&!options.fxPanels&&(!options.asof||options.modelVintages))for(const kind of Object.keys(modelDefinitions).filter(k=>!modelDefinitions[k].archivedOnly&&k!=='jstwarning'))try{research.latest(options.modelVintages?options.asof:undefined,kind);}catch(e){current.modelError=(current.modelError||'')+kind+': '+e.message+'; ';}
   if(options.fiscalPanels)try{research.latest(undefined,'sovereign');}catch(e){current.modelError='sovereign: '+e.message;}
   if(options.fxPanels)for(const kind of ['currency','external'])try{research.latest(undefined,kind);}catch(e){current.modelError=(current.modelError||'')+kind+': '+e.message+'; ';}
   }
   if(options.scheduled&&bankHealth.hasData())await bankHealthRefreshFn(store,{...observe});
   if(options.scheduled&&bankData.latest('japanHistory'))await japanHistoryRefreshFn(store,{...observe});
   if(options.scheduled&&bankData.latest('thaiReserves'))await thailandReservesRefreshFn(store,{...observe});
   if(options.scheduled&&bankData.latest('jst'))await jstRefreshFn(store,{...observe});
   if((options.scheduled||options.jstPanels)&&bankData.latest('jst'))try{research.latest(undefined,'jstwarning');}catch(e){current.modelError=(current.modelError||'')+'jstwarning: '+e.message;}
   if((options.propertyPanels||options.bankHealthPanels)&&bankHealth.latest('privateCredit')&&bankData.latest('propertyReal'))try{research.latest(undefined,'bankcreditproperty');}catch(e){current.modelError=(current.modelError||'')+'bankcreditproperty: '+e.message;}
   if(options.scheduled)current.systemicWarning=await systemicLive.refresh();
   await backups.ensure();current.done=true;}).catch(e=>{current.error=e.message;current.done=true;}).finally(()=>{if(job===current)job=null;});
  return current;
 }
 const server=createServer(async(req,res)=>{
  try{
   if(req.headers.host!==new URL(origin).host){json(res,421,{error:'Host不匹配'});return;}
   const url=new URL(req.url,origin),path=url.pathname;
   const unsafe=!['GET','HEAD'].includes(req.method);if(unsafe&&req.headers.origin!==origin){json(res,403,{error:'请求来源不匹配'});return;}
   const passwordFree=localPasswordBypass&&loopback(req.socket.remoteAddress);
   const session=passwordFree?localTestSession:auth.read(req.headers.cookie||'');
   if(path==='/api/setup'&&req.method==='POST'){
    if(passwordFree||auth.configured()||siteOrigin||!loopback(req.socket.remoteAddress)){json(res,403,{error:'首次设密只允许未配置的本地站点'});return;}
    const input=await body(req);await auth.setup(input.password,input.confirm);await backups.ensure({force:true});const s=auth.session();res.setHeader('Set-Cookie',s.cookie);json(res,200,{ok:true});return;
   }
   if(path==='/api/login'&&req.method==='POST'){
    const input=await body(req),result=await auth.login(input.password,req.socket.remoteAddress);if(!result.ok){json(res,result.limited?429:401,{error:result.limited?'尝试过多，请稍后再试':'密码不正确'});return;}res.setHeader('Set-Cookie',result.cookie);json(res,200,{ok:true});return;
   }
   if(path==='/setup'||path==='/login'){
    const next=loginDestination(url);if(session){redirect(res,next);return;}if(path==='/setup'&&auth.configured()){redirect(res,authLocation('/login',next));return;}if(path==='/login'&&!auth.configured()){redirect(res,authLocation('/setup',next));return;}file(res,resolve(root,'auth.html'));return;
   }
   if(path==='/auth.js'||path==='/auth.css'){file(res,resolve(root,path.slice(1)));return;}
   if(!session){if(path.startsWith('/api/'))json(res,401,{error:'请先登录'});else redirect(res,authLocation(auth.configured()?'/login':'/setup',path==='/'?'/'+url.search:'/'));return;}
   if(unsafe&&!auth.csrf(session,req.headers['x-csrf-token'])){json(res,403,{error:'会话校验失败，请重新加载页面'});return;}
   if(path==='/api/session'){json(res,200,{csrf:session.csrf,expiresAt:session.expires_at,passwordRequired:!passwordFree});return;}
   if(path==='/api/logout'&&req.method==='POST'){if(!passwordFree)res.setHeader('Set-Cookie',auth.logout(session));json(res,200,{ok:true});return;}
   if(path==='/api/catalog'){json(res,200,{groups,regions,series:store.status(),coverage:coverageMatrix(store.status())});return;}
   if(path==='/api/fx-data'){json(res,200,{datasets:fxData.status(),events:fxEvents(),screen:screenFxYears(fxData.latest('annual')?.data,fxData.latest('monthly')?.data,{asof:today()})});return;}
   if(path==='/api/fx-label-check'){const asof=url.searchParams.get('asof')||today();if(!validDate(asof)||asof>today()||asof<'1995-01-01'){json(res,400,{error:'核对日期须在1995年至今天之间'});return;}if(url.searchParams.get('download')==='1')res.setHeader('Content-Disposition','attachment; filename="bis-lv-label-comparison.json"');json(res,200,fxLabelComparison(store,{asof}));return;}
   if(path==='/api/currency-sample'){const report=qualifyCurrencySample(store,{asof:today()});if(url.searchParams.get('download')==='1')res.setHeader('Content-Disposition','attachment; filename="currency-sample-qualification.json"');json(res,200,report);return;}
   if(path==='/api/external-risk'){const area=url.searchParams.get('area');if(!/^[A-Z]{2}$/.test(area||'')||!fxData.latest('monthly')?.data.countries[area]){json(res,400,{error:'经济体选择无效'});return;}json(res,200,externalRiskPayload(store,area,{asof:today()}));return;}
   if(path==='/api/external-sample'){const report=qualifyExternalSample(store,{asof:today()});if(url.searchParams.get('download')==='1')res.setHeader('Content-Disposition','attachment; filename="external-input-sample.json"');json(res,200,report);return;}
   if(path==='/api/external-definition'){const id=url.searchParams.get('id'),method=id==='BN.CAB.XOKA.GD.ZS_METHODS'?JSON.parse(readFileSync(resolve(project,'data/external-methodology.json'))):null,bytes=method?readFileSync(resolve(project,'data/external-definitions',method.file)):externalDefinitionBytes(id);if(!bytes){json(res,404,{error:'没有已核对的指标定义原文'});return;}headers(res);res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="external-definition.json"'});res.end(bytes);return;}
   if(path==='/api/currency-research'||path==='/api/currency-history'){
    const kind=url.searchParams.get('model')||'currency';if(!['currency','external'].includes(kind)){json(res,400,{error:'模型选择无效'});return;}
    const asof=url.searchParams.get('asof')||undefined,country=url.searchParams.get('country')||'TR';if(!/^[A-Z]{2}$/.test(country)){json(res,400,{error:'经济体选择无效'});return;}if(asof&&(!validDate(asof)||asof>today()||asof<'1995-01-01')){json(res,400,{error:'研究信息日期须在1995年至今天之间'});return;}
    const report=research.latest(asof,kind);if(!report.available){json(res,200,report);return;}const selected=report.countries.find(c=>c.code===country);if(!selected){json(res,400,{error:'该经济体尚未纳入本版货币模型，详见历史样本资格'});return;}
    if(path==='/api/currency-history'){json(res,200,research.history(kind,{country}));return;}
    if(url.searchParams.get('download')==='1'){res.setHeader('Content-Disposition','attachment; filename="'+kind+'-research.json"');json(res,200,report);return;}
    const {countries,models,...metadata}=report;json(res,200,{...metadata,countries:countries.map(({curve,...c})=>c),models:models.map(({model,control,timeControl,...m})=>({...m,modelAvailable:Boolean(model)})),country:selected});return;
   }
   if(path==='/api/fx-chart'){const area=url.searchParams.get('area');if(!/^[A-Z]{2}$/.test(area||'')||!fxData.latest('monthly')?.data.countries[area]){json(res,400,{error:'经济体选择无效或尚无档案'});return;}json(res,200,{...fxChart(store,area,{asof:today()}),events:fxEvents(area)});return;}
   if(path==='/api/fx-refresh'&&req.method==='POST'){const started=startJob({fxPanels:true});json(res,started?202:409,{ok:Boolean(started),message:started?'已启动汇率与储备数据检查':'已有采集任务正在运行'});return;}
   if(path==='/api/fx-raw'){const id=url.searchParams.get('snapshot');if(!/^\d+$/.test(id||'')){json(res,400,{error:'档案编号无效'});return;}const row=store.db.prepare('SELECT s.kind,b.body FROM fx_panel_snapshots s JOIN raw_blobs b ON b.hash=s.raw_hash WHERE s.id=?').get(Number(id));if(!row){json(res,404,{error:'档案不存在'});return;}headers(res);res.writeHead(200,{'Content-Type':fxRawFormat(row.kind)==='json'?'application/json; charset=utf-8':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="fx-'+row.kind+(fxRawFormat(row.kind)==='json'?'.json':'.csv')+'"'});res.end(row.body);return;}
   if(path==='/api/fx-event-source'){const source=fxEventSource(url.searchParams.get('id'));if(!source||!/^[a-f0-9]{20}\.(html|pdf)$/.test(source.file)){json(res,404,{error:'尚无可下载的已核对原文档案'});return;}headers(res);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+source.file+'"'});res.end(readFileSync(resolve(project,'data/fx-event-sources',source.file)));return;}
   if(path==='/api/bank-health-data'){json(res,200,{asof:today(),datasets:bankHealth.status(),identity:'WDI年度银行原值；不是概率，年度观测不补成日值'});return;}
   if(path==='/api/bank-health-chart'){const area=url.searchParams.get('area'),saved=['npl','capital'].map(k=>bankHealth.latest(k));if(!/^[A-Z]{2}$/.test(area||'')||!saved.some(s=>s?.data.countries[area]?.records.some(r=>r[1]!==null))){json(res,400,{error:'经济体选择无效或尚无有效档案'});return;}const codes=[...new Set(saved.filter(Boolean).flatMap(s=>Object.keys(s.data.countries)))],series=Object.fromEntries(['npl','capital'].map((kind,i)=>{const s=saved[i];return [kind,{id:kind,...BANK_HEALTH_SOURCES[kind],frequency:'A',records:s?.data.countries[area]?.records||[],flags:s?.data.countries[area]?.flags||{},source:s?{snapshotId:s.id,rawHash:s.raw_hash,dataHash:s.data_hash,fetchedAt:s.fetched_at,url:s.source_url,downloadUrl:'/api/bank-health-raw?snapshot='+s.id}:null}];})),cases=crisisDirectory({type:'banking'}).records.filter(r=>caseCountryCode(r.country,codes)===area).map(r=>({id:r.id,onset:r.startPeriod||String(r.startYear),year:r.startYear,classification:r.classification}));json(res,200,{asof:today(),area,label:saved.find(s=>s?.data.countries[area])?.data.countries[area].label,series,cases,identity:'最新修订年度原值；不是概率、事件当日值或当时可见版'});return;}
   if(path==='/api/bank-health-sample'){const asof=url.searchParams.get('asof')||today();if(!validDate(asof)||asof<'1995-01-01'||asof>today()){json(res,400,{error:'研究日期须在1995年至今天之间'});return;}const report=qualifyBankHealth(store,{asof});if(url.searchParams.get('download')==='1')res.setHeader('Content-Disposition','attachment; filename="bank-health-sample.json"');json(res,200,report);return;}
   if(path==='/api/bank-health-raw'){const id=url.searchParams.get('snapshot');if(!/^\d+$/.test(id||'')){json(res,400,{error:'档案编号无效'});return;}const row=store.db.prepare('SELECT s.kind,b.body FROM bank_health_snapshots s JOIN raw_blobs b ON b.hash=s.raw_hash WHERE s.id=?').get(Number(id));if(!row){json(res,404,{error:'银行年度原文不存在'});return;}headers(res);res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="bank-health-'+row.kind+'.json"'});res.end(row.body);return;}
   if(path==='/api/bank-credit-evidence'){const s=bankCreditEvidence(url.searchParams.get('kind'));if(!s){json(res,400,{error:'定义原文选择无效'});return;}headers(res);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+s.file+'"'});res.end(s.bytes);return;}
   if(path==='/api/bank-credit-data'){json(res,200,{asof:today(),datasets:bankHealth.status(['privateCredit'])});return;}
   if(path==='/api/bank-credit-refresh'&&req.method==='POST'){const started=startJob({bankHealthPanels:true,bankCreditOnly:true});json(res,started?202:409,{ok:Boolean(started)});return;}
   if(path==='/api/bank-credit-property-research'){
    const asof=url.searchParams.get('asof')||today(),country=url.searchParams.get('country')||'US';if(!validDate(asof)||asof<'1995-01-01'||asof>today()||!/^[A-Z]{2}$/.test(country)){json(res,400,{error:'信息日期或经济体无效'});return;}const report=research.latest(asof,'bankcreditproperty');if(!report.available){json(res,200,report);return;}const selected=report.countries.find(c=>c.code===country);if(!selected){json(res,400,{error:'经济体不在本版固定母体内'});return;}if(url.searchParams.get('download')==='1'){json(res,200,report);return;}const {countries,models,...rest}=report;json(res,200,{...rest,countries:countries.map(({curve,rawInputs,...c})=>c),models:models.map(({model,control,propertyControl,timeControl,constant,...f})=>({...f,modelAvailable:Boolean(model)})),country:selected});return;
   }
   if(path==='/api/bank-credit-research'){

    const asof=url.searchParams.get('asof')||today(),country=url.searchParams.get('country')||'US';if(!validDate(asof)||asof<'1995-01-01'||asof>today()||!/^[A-Z]{2}$/.test(country)){json(res,400,{error:'信息日期或经济体无效'});return;}const report=research.latest(asof,'bankcredit');if(!report.available){json(res,200,report);return;}const selected=report.countries.find(c=>c.code===country);if(!selected){json(res,400,{error:'经济体不在本版固定母体内'});return;}if(url.searchParams.get('download')==='1'){json(res,200,report);return;}const {countries,models,...rest}=report;json(res,200,{...rest,countries:countries.map(({curve,...c})=>c),models:models.map(({model,control,timeControl,...f})=>({...f,modelAvailable:Boolean(model)})),country:selected});return;
   }
   if(path==='/api/bank-health-refresh'&&req.method==='POST'){const started=startJob({bankHealthPanels:true});json(res,started?202:409,{ok:Boolean(started),message:started?'已启动银行年度数据检查':'已有采集任务正在运行'});return;}
   if(path==='/api/bank-health-definition'){const kind=url.searchParams.get('kind'),format=url.searchParams.get('format')||'html';if(!Object.hasOwn(BANK_HEALTH_SOURCES,kind)||!['html','json'].includes(format)){json(res,400,{error:'口径资料选择无效'});return;}const manifest=JSON.parse(readFileSync(resolve(project,'data/bank-health-methodology.json'))),source=manifest.sources.find(s=>s.kind===kind&&s.format===format);if(!source||!/^bank-health-[a-z-]+\.(html|json)$/.test(source.file)){json(res,404,{error:'口径原文尚未取得'});return;}const bytes=readFileSync(resolve(project,'data/bank-health-definitions',source.file));if(hash(bytes)!==source.sha256)throw new Error('银行口径原文指纹不符');headers(res);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+source.file+'"'});res.end(bytes);return;}
   if(path==='/api/nyfed-reference'){json(res,200,nyfedReferencePayload(store));return;}
   if(path==='/api/nyfed-evidence'){const source=nyfedEvidence(url.searchParams.get('kind'));if(!source){json(res,400,{error:'参考原文选择无效'});return;}headers(res);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+source.file+'"'});res.end(source.bytes);return;}
   if(path==='/api/property-sample'){const asof=url.searchParams.get('asof')||today();if(!validDate(asof)||asof<'1995-01-01'||asof>today()){json(res,400,{error:'样本信息日期须在1995年至今天之间'});return;}const report=qualifyBankPropertySample(store,{asof});if(url.searchParams.get('download')==='1'){res.setHeader('Content-Disposition','attachment; filename="bank-property-sample.json"');json(res,200,report);}else{const {inputRows,...summary}=report;json(res,200,summary);}return;}
   if(path==='/api/jst-warning-protocol'){const bytes=readFileSync(resolve(project,'docs/JST_WARNING_PROTOCOL.md'));headers(res);res.writeHead(200,{'Content-Type':'text/markdown; charset=utf-8','Content-Disposition':'attachment; filename="jst-warning-protocol.md"'});res.end(bytes);return;}
   if(path==='/api/jst-warning'){const asof=url.searchParams.get('asof')||today(),country=url.searchParams.get('country')||'US';if(!validDate(asof)||asof<'1995-01-01'||asof>today()||!JST_METHOD.countries.some(c=>c.code===country)){json(res,400,{error:'日期或经济体不在本研究范围内'});return;}const report=research.latest(asof,'jstwarning');if(!report.available){json(res,200,report);return;}if(url.searchParams.get('download')==='1'){res.setHeader('Content-Disposition','attachment; filename="jst-annual-warning.json"');json(res,200,report);return;}json(res,200,{...report,variants:report.variants.map(v=>({...v,countries:undefined,country:v.countries.find(c=>c.code===country),models:v.models.map(({model,controls,...m})=>({...m,modelAvailable:Boolean(model)}))}))});return;}
   if(path==='/api/thailand-reserves'){json(res,200,{dataset:bankData.status(['thaiReserves'])[0]});return;}
   if(path==='/api/thailand-reserves-refresh'&&req.method==='POST'){const started=startJob({thailandReserves:true});json(res,started?202:409,{ok:Boolean(started)});return;}
   if(path==='/api/thailand-reserves-raw'){const id=url.searchParams.get('snapshot'),format=url.searchParams.get('format')||'bundle';if(!/^\d+$/.test(id||'')||!['bundle','csv'].includes(format)){json(res,400,{error:'档案或格式无效'});return;}const row=store.db.prepare("SELECT b.body FROM bank_panel_snapshots s JOIN raw_blobs b ON b.hash=s.raw_hash WHERE s.id=? AND s.kind='thaiReserves'").get(Number(id));if(!row){json(res,404,{error:'泰国储备档案不存在'});return;}headers(res);res.writeHead(200,{'Content-Type':format==='csv'?'text/csv; charset=utf-8':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="bot-reserves.'+(format==='csv'?'csv':'json')+'"'});res.end(format==='csv'?JSON.parse(Buffer.from(row.body).toString('utf8')).csv:row.body);return;}
   if(path==='/api/japan-history'){
const saved=bankData.latest('japanHistory');json(res,200,{available:Boolean(saved),dataset:bankData.status(['japanHistory'])[0],data:saved?.data||null});return;}
   if(path==='/api/japan-history-refresh'&&req.method==='POST'){const started=startJob({japanHistoryPanels:true});json(res,started?202:409,{ok:Boolean(started)});return;}
   if(path==='/api/japan-history-raw'){const id=url.searchParams.get('snapshot');if(!/^\d+$/.test(id||'')){json(res,400,{error:'档案编号无效'});return;}const row=store.db.prepare("SELECT b.body FROM bank_panel_snapshots s JOIN raw_blobs b ON b.hash=s.raw_hash WHERE s.id=? AND s.kind='japanHistory'").get(Number(id));if(!row){json(res,404,{error:'日本历史原表档案不存在'});return;}headers(res);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Disposition':'attachment; filename="fsa-history-20000728.html"'});res.end(row.body);return;}
   if(path==='/api/jst-data'){const report=jstArchive(store);if(url.searchParams.get('download')==='1')res.setHeader('Content-Disposition','attachment; filename="jst-annual-archive.json"');json(res,200,report);return;}
   if(path==='/api/jst-refresh'&&req.method==='POST'){const started=startJob({jstPanels:true});json(res,started?202:409,{ok:Boolean(started)});return;}
   if(path==='/api/jst-evidence'){const s=jstEvidence(url.searchParams.get('kind'));if(!s){json(res,400,{error:'JST原文选择无效'});return;}const inline=url.searchParams.get('view')==='1'&&s.name.endsWith('.pdf');headers(res);res.writeHead(200,{'Content-Type':inline?'application/pdf':'application/octet-stream','Content-Disposition':(inline?'inline':'attachment')+'; filename="'+s.name+'"'});res.end(s.bytes);return;}
   if(path==='/api/jst-raw'){const id=url.searchParams.get('snapshot');if(!/^\d+$/.test(id||'')){json(res,400,{error:'档案编号无效'});return;}const r=store.db.prepare("SELECT b.body FROM bank_panel_snapshots s JOIN raw_blobs b ON b.hash=s.raw_hash WHERE s.id=? AND s.kind='jst'").get(Number(id));if(!r){json(res,404,{error:'JST原始工作簿不存在'});return;}headers(res);res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="JSTdatasetR6.xlsx"'});res.end(r.body);return;}
   if(path==='/api/property-data'){const datasets=bankData.status(['propertyReal','propertyNominal']),codes=[...new Set(datasets.flatMap(d=>d.snapshot?.countries.map(c=>c.code)||[]))],cases=crisisDirectory({from:1995,to:Number(today().slice(0,4))}).records.flatMap(r=>{const code=caseCountryCode(r.country,codes);return codes.includes(code)?[{code,id:r.id,start:r.startPeriod||String(r.startYear),label:r.typeLabel}]:[];});json(res,200,{asof:today(),datasets,cases,method:PROPERTY_METHOD,formalProbabilityPublished:false});return;}
   if(path==='/api/property-refresh'&&req.method==='POST'){const started=startJob({propertyPanels:true});json(res,started?202:409,{ok:Boolean(started)});return;}
   if(path==='/api/banking-data'){json(res,200,bankData.status());return;}
   if(path==='/api/banking-history'){const country=url.searchParams.get('country'),kind=url.searchParams.get('model')||'bankgap';if(!bankCountries.some(c=>c.code===country)||!['bankgap','bankinterval'].includes(kind)){json(res,400,{error:'国家或模型选择无效'});return;}json(res,200,research.history(kind,{country}));return;}
   if(path==='/api/banking-research'){
    const asof=url.searchParams.get('asof')||undefined;if(asof&&(!validDate(asof)||asof>today()||asof<'1995-01-01')){json(res,400,{error:'研究信息日期须在1995年至今天之间'});return;}
    const kind=url.searchParams.get('model')||'bankgap';if(!['bankgap','bankinterval'].includes(kind)){json(res,400,{error:'银行研究模型选择无效'});return;}const report=research.latest(asof,kind);if(url.searchParams.get('download')==='1')res.setHeader('Content-Disposition','attachment; filename="'+kind+'-research.json"');json(res,200,report);return;
   }
   if(path==='/api/banking-sample'){const report=qualifyBankSample(store,{asof:today()});if(url.searchParams.get('download')==='1')res.setHeader('Content-Disposition','attachment; filename="banking-sample-qualification.json"');json(res,200,report);return;}
   if(path==='/api/banking-raw'){
    const id=url.searchParams.get('snapshot');if(!/^\d+$/.test(id||'')){json(res,400,{error:'档案编号无效'});return;}
    const row=store.db.prepare('SELECT b.body,s.kind FROM bank_panel_snapshots s JOIN raw_blobs b ON b.hash=s.raw_hash WHERE s.id=?').get(Number(id));if(!row){json(res,404,{error:'银行研究原始档案不存在'});return;}if(row.kind==='japanHistory'){redirect(res,'/api/japan-history-raw?snapshot='+id);return;}if(row.kind==='thaiReserves'){redirect(res,'/api/thailand-reserves-raw?snapshot='+id+'&format=csv');return;}headers(res);res.writeHead(200,{'Content-Type':row.kind==='jst'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="'+(row.kind==='jst'?'JSTdatasetR6.xlsx':'bis-banking-'+row.kind+'.csv')+'"'});res.end(row.body);return;
   }
   if(path==='/api/banking-refresh'&&req.method==='POST'){const started=startJob({bankPanels:true});json(res,started?202:409,{ok:Boolean(started),message:started?'已启动银行研究数据检查':'已有采集任务正在运行'});return;}
   if(path==='/api/official-news'){
    const key=url.searchParams.get('id');if(key){const item=/^[a-f0-9]{64}$/.test(key)?news.detail(key):null;json(res,item?200:404,item||{error:'没有这条公告资料'});return;}
    const region=url.searchParams.get('region')||'',search=url.searchParams.get('search')||'';if(!['','US','CN','EA'].includes(region)||search.length>200){json(res,400,{error:'筛选条件无效'});return;}
    json(res,200,{sources:news.status(),items:news.list({region,search}),job:job?{officialNews:job.officialNews,startedAt:job.startedAt,runId:job.runId}:null,running:Boolean(job)||store.hasActiveRun(),identity:'官方发布的待核实资料；不是已认定事件或指标变化原因',complete:false});return;
   }
   if(path==='/api/official-news-refresh'&&req.method==='POST'){const started=startJob({officialNews:true});json(res,started?202:409,{ok:Boolean(started),message:started?'已开始检查官方订阅与分批补存原文；可关闭网页，后台继续。':'已有采集任务正在运行'});return;}
   if(path==='/api/cycle-sources'){const source=url.searchParams.get('source');if(source){const checks=cycleWatch.history(source);json(res,checks?200:404,checks?{checks}:{error:'没有这个周期来源'});return;}json(res,200,{sources:cycleWatch.status(),assessments:['US','EA'].map(r=>cycleSourceAssessment(store,r)),running:Boolean(job)||store.hasActiveRun(),intervalMs:updateIntervalMs,changesApplied:false});return;}
   if(path==='/api/cycle-sources-refresh'&&req.method==='POST'){const started=startJob({cycleSources:true});json(res,started?202:409,{ok:Boolean(started),message:started?'已开始核对官方周期与认定公告；可关闭网页，后台继续。':'已有采集任务正在运行'});return;}
   if(path==='/api/cycle-source-raw'){const raw=cycleWatch.raw(url.searchParams.get('id'));if(!raw){json(res,404,{error:'没有这份周期原始响应'});return;}headers(res);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="cycle-source-'+raw.id+'.html"'});res.end(raw.body);return;}
   if(path==='/api/official-news-raw'){
    const kind=url.searchParams.get('kind'),raw=news.raw(kind,url.searchParams.get('id'));if(!raw){json(res,404,{error:'没有这份原始响应档案'});return;}
    headers(res);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="official-'+kind+'-'+raw.id+(kind==='feed'?'.xml':'.html')+'"'});res.end(raw.body);return;
   }
   if(path==='/api/fiscal-data'){json(res,200,{sources:fiscalData.status(),running:Boolean(job)||store.hasActiveRun()});return;}
   if(path==='/api/fiscal-refresh'&&req.method==='POST'){const started=startJob({fiscalPanels:true});json(res,started?202:409,{ok:Boolean(started),message:started?'已开始财政数据检查；历史研究重新计算后另存，不覆盖旧报告。':'已有采集任务正在运行'});return;}
   if(path==='/api/fiscal-raw'){
    const id=url.searchParams.get('snapshot');if(!/^\d+$/.test(id||'')){json(res,400,{error:'财政档案编号无效'});return;}const r=store.db.prepare('SELECT s.kind,b.body FROM fiscal_panel_snapshots s JOIN raw_blobs b ON b.hash=s.raw_hash WHERE s.id=?').get(Number(id));if(!r){json(res,404,{error:'尚无财政原始档案'});return;}headers(res);res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="fiscal-'+r.kind+'.json"'});res.end(r.body);return;
   }
   if(path==='/api/sovereign-annual'||path==='/api/sovereign-annual-history'){
    const code=url.searchParams.get('country')||'AR';if(!sovereignPopulation.some(c=>c.code===code)){json(res,400,{error:'年度主权研究国家无效'});return;}
    if(path.endsWith('-history')){json(res,200,research.history('sovereign',{country:code}));return;}
    const info=url.searchParams.get('asof')||today();if(!validDate(info)||info>today()||info<'1995-01-01'){json(res,400,{error:'年度研究日期无效'});return;}const report=research.latest(info,'sovereign');
    if(url.searchParams.get('download')==='1'){res.setHeader('Content-Disposition','attachment; filename="sovereign-annual-research.json"');json(res,200,report);return;}
    const sources=fiscalData.status(),fiscal=Object.fromEntries(['interest','debt'].map(kind=>{const s=fiscalData.latest(kind),c=s?.data.countries[code];return [kind,{...FISCAL_SOURCES[kind],frequency:'A',records:c?.records||[],flags:c?.flags||{},source:s?{id:s.id,dataHash:s.data_hash,rawHash:s.raw_hash,fetchedAt:s.fetched_at,url:s.source_url,downloadUrl:'/api/fiscal-raw?snapshot='+s.id}:null}];}));
    json(res,200,{...report,selectedCountry:code,countries:report.countries?.map(c=>({code:c.code,country:c.country,label:c.label,current:c.current})),country:report.countries?.find(c=>c.code===code)||null,fiscal,sourcesStatus:sources});return;
   }
   if(path==='/api/sovereign-data'){json(res,200,{...sovereignData.status(),running:Boolean(job)||store.hasActiveRun()});return;}
   if(path==='/api/sovereign-research'){
    const issuer=url.searchParams.get('issuer')||'argentina';if(!/^[a-z0-9-]{1,80}$/.test(issuer)){json(res,400,{error:'发行人选择无效'});return;}
    let payload;try{payload=sovereignResearchPayload(store,{issuer,asof:today()});}catch(error){json(res,400,{error:error.message});return;}
    if(url.searchParams.get('download')==='1')res.setHeader('Content-Disposition','attachment; filename="sovereign-label-review.json"');json(res,200,payload);return;
   }
   if(path==='/api/sovereign-refresh'&&req.method==='POST'){const started=startJob({sovereignPanels:true});json(res,started?202:409,{ok:Boolean(started),message:started?'已开始核对BoC原始工作簿，关闭网页后继续。':'已有采集任务正在运行'});return;}
   if(path==='/api/sovereign-method'){
    const info=JSON.parse(readFileSync(resolve(project,'data/sovereign-method-review.json'),'utf8')),bytes=readFileSync(resolve(project,'data/sources/boc-method-2026.pdf'));if(hash(bytes)!==info.sha256)throw new Error('官方方法原文字节校验失败');headers(res);res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="boc-sovereign-method.pdf"'});res.end(bytes);return;
   }
   if(path==='/api/sovereign-raw'){
    const id=url.searchParams.get('snapshot');if(!/^\d+$/.test(id||'')){json(res,400,{error:'档案编号无效'});return;}
    const raw=store.db.prepare('SELECT b.body FROM sovereign_panel_snapshots s JOIN raw_blobs b ON b.hash=s.raw_hash WHERE s.id=?').get(Number(id));if(!raw){json(res,404,{error:'没有这份主权原始档案'});return;}headers(res);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="boc-sovereign-2026.xlsx"'});res.end(raw.body);return;
   }
   if(path==='/api/nbs-cpi-source'){const id=url.searchParams.get('snapshot'),period=url.searchParams.get('period');if(!/^\d+$/.test(id||'')||!validDate(period)){json(res,400,{error:'原文快照或统计期无效'});return;}const original=nbsCpiSourceDocument(store,Number(id),period);if(!original){json(res,404,{error:'该快照未收录此期CPI原文'});return;}headers(res);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Disposition':'attachment; filename="nbs-cpi-'+period+'.html"'});res.end(original.html);return;}
   if(path==='/api/bls-evidence'){const source=blsEvidence(url.searchParams.get('name'));if(!source){json(res,404,{error:'调查时间口径原文不存在'});return;}headers(res);res.writeHead(200,{'Content-Type':source.file.endsWith('.pdf')?'application/pdf':'text/html; charset=utf-8','Content-Disposition':'attachment; filename="bls-'+source.file+'"'});res.end(source.bytes);return;}
   if(path==='/api/sloos-evidence'){const source=sloosEvidence(url.searchParams.get('name'));if(!source){json(res,404,{error:'调查时间口径原文不存在'});return;}headers(res);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Disposition':'attachment; filename="sloos-'+source.file+'"'});res.end(source.bytes);return;}
   if(path==='/api/event-evidence'){const data=eventEvidence();json(res,200,{coverage:data.coverage,archives:data.archives});return;}
   if(path==='/api/event-source'){
    const source=eventSource(url.searchParams.get('id'));if(!source||!/^[a-f0-9]{20}\.(html|pdf)$/.test(source.file)){json(res,404,{error:'该资料尚无核验后的本机原文档案'});return;}
    const bytes=readFileSync(resolve(project,'data/event-sources',source.file));headers(res);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+source.file+'"'});res.end(bytes);return;
   }
   if(['/api/model','/api/model-history'].includes(path)&&url.searchParams.has('model')&&!Object.hasOwn(modelDefinitions,url.searchParams.get('model'))){json(res,400,{error:'模型选择无效'});return;}
   if(path==='/api/model'){
    const region=url.searchParams.get('region')||'US';if(!regions.some(r=>r.id===region)){json(res,400,{error:'地区选择无效'});return;}
    const kind=url.searchParams.get('model')||(region==='CN'?'chinagrowth':region==='EA'?'euroquarterly':'baseline');
    if(modelDefinitions[kind].region!==region){json(res,400,{error:'该模型不适用于所选地区'});return;}
    const informationDate=url.searchParams.get('asof')||undefined;if(informationDate&&(!validDate(informationDate)||informationDate>today()||informationDate<'1995-01-01')){json(res,400,{error:'研究信息日期须在1995年至今天之间'});return;}
    json(res,200,research.latest(informationDate,kind));return;
   }
   if(path==='/api/model-history'){const country=url.searchParams.get('country')||'';if(country&&!/^[A-Z]{2}$/.test(country)){json(res,400,{error:'经济体代码无效'});return;}json(res,200,research.history(url.searchParams.get('model')||'baseline',{country}));return;}
   if(path==='/api/us-model-sensitivity'){const key=url.searchParams.get('hash');if(!/^[a-f0-9]{64}$/.test(key||'')){json(res,400,{error:'需要明确的原报告指纹'});return;}const report=research.saved(key);if(!report){json(res,404,{error:'该次留档不存在'});return;}json(res,200,usTrainingSensitivity(store,report));return;}
   if(path==='/api/us-outcome-review'){const key=url.searchParams.get('hash');if(!/^[a-f0-9]{64}$/.test(key||'')){json(res,400,{error:'需要明确的原报告指纹'});return;}const report=research.saved(key);if(!report){json(res,404,{error:'该次留档不存在'});return;}json(res,200,reviewUSOutcomes(store,report));return;}
   if(path==='/api/model-report'){const report=research.saved(url.searchParams.get('hash'));json(res,report?200:404,report||{error:'该次留档不存在'});return;}
   if(path==='/api/systemic-warning'){if(url.searchParams.get('download')==='1')res.setHeader('Content-Disposition','attachment; filename="us-systemic-live-records.json"');json(res,200,systemicLive.payload());return;}
   if(path==='/api/systemic-warning-record'){const id=url.searchParams.get('id');if(!/^\d{8}T\d{9}Z-[a-f0-9]{16}$/.test(id||'')){json(res,400,{error:'预测记录编号无效'});return;}const record=systemicLive.history().find(r=>r.id===id);json(res,record?200:404,record||{error:'没有这条预测记录'});return;}
   if(path==='/api/systemic-warning-refresh'&&req.method==='POST'){const started=startJob({systemicWarning:true});json(res,started?202:409,{ok:Boolean(started),message:started?'已启动系统性危机研究记录检查':'已有采集任务正在运行'});return;}
   if(path==='/api/status'){json(res,200,{asof:today(),systemicWarning:systemicLive.status(),job:job?{runId:job.runId,startedAt:job.startedAt,asof:job.asof,ids:job.ids,modelVintages:job.modelVintages,labelVintages:job.labelVintages,bankPanels:job.bankPanels,progress:job.progress,results:job.results}:null,runs:store.runs(),series:store.status(),coverage:coverageMatrix(store.status()),backups:backups.status(),scheduler:{enabled:scheduler,intervalMs:updateIntervalMs,requiresRunningServer:true}});return;}
   if(path==='/api/realtime-availability'){const asof=url.searchParams.get('asof')||today();if(!validDate(asof)||asof<'1995-01-01'||asof>today()){json(res,400,{error:'版本信息日期无效'});return;}json(res,200,realtimeAvailability(store,asof));return;}
   if(path==='/api/label-archive-evidence'){if(url.searchParams.get('download')==='1'){headers(res);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="USREC-vintage-list.html"'});res.end(readFileSync(resolve(project,'data/label-vintages/USREC-vintage-list.html')));}else json(res,200,JSON.parse(readFileSync(resolve(project,'data/us-label-archive-evidence.json'),'utf8')));return;}
   if(path==='/api/label-vintages'&&req.method==='POST'){const input=await body(req),asof=input.asof||today();if(!validDate(asof)||asof<'1995-01-01'||asof>today()){json(res,400,{error:'标签版本截止日期无效'});return;}const started=startJob({labelVintages:true,asof});json(res,started?202:409,{ok:Boolean(started),message:started?'已启动周期标签版本采集，可关闭网页':'已有采集任务正在运行'});return;}
   if(path==='/api/model-vintage-availability'){
    const asof=url.searchParams.get('asof')||today();if(!validDate(asof)||asof<'1995-01-01'||asof>today()){json(res,400,{error:'版本信息日期须在1995年至今天之间'});return;}json(res,200,vintageAvailability(store,asof));return;
   }
   if(path==='/api/model-vintages'&&req.method==='POST'){
    const input=await body(req),asof=input.asof||today();if(!validDate(asof)||asof>today()||asof<'1995-01-01'){json(res,400,{error:'历史版本截止日期须在1995年至今天之间'});return;}
    const started=startJob({modelVintages:true,asof});json(res,started?202:409,{ok:Boolean(started),message:started?'已开始补齐ALFRED模型输入，可关闭网页，后台继续采集。':'已有采集任务正在运行'});return;
   }
   if(path==='/api/refresh'&&req.method==='POST'){
    const input=await body(req);if(input.asof&&(!validDate(input.asof)||input.asof>today())){json(res,400,{error:'历史日期无效'});return;}
    const ids=input.ids||catalog.filter(s=>!input.region||s.region===input.region).map(s=>s.id);if(!Array.isArray(ids)||!ids.length||ids.some(id=>!catalog.some(s=>s.id===id))){json(res,400,{error:'指标选择无效'});return;}
    const started=startJob({ids,asof:input.asof||null});json(res,started?202:409,{ok:Boolean(started),runId:started?.runId,message:started?'已启动后台采集':'已有任务正在运行'});return;
   }
   const asof=url.searchParams.get('asof')||'';if(asof&&(!validDate(asof)||asof>today())){json(res,400,{error:'历史日期无效'});return;}
   if(path==='/api/chart'){
    const region=url.searchParams.get('region')||'US';if(!regions.some(r=>r.id===region)){json(res,400,{error:'地区无效'});return;}
    const from=url.searchParams.get('from'),to=url.searchParams.get('to');if((from||to)&&(!validDate(from)||!validDate(to)||from<(region==='US'?'1900-01-01':'1995-01-01')||from>=to)){json(res,400,{error:'图表日期范围无效'});return;}
    json(res,200,chartPayload(store,catalog,{region,asof,from:url.searchParams.get('from'),to:url.searchParams.get('to')}));return;
   }
   if(path==='/api/series'){
    const s=catalog.find(s=>s.id===url.searchParams.get('id'));if(!s){json(res,404,{error:'没有该指标'});return;}const snapshot=resolveSnapshot(store,s,asof);json(res,snapshot?200:404,{metadata:s,snapshot});return;
   }
   if(path==='/api/vintages'){json(res,200,store.db.prepare("SELECT DISTINCT vintage_date FROM snapshots WHERE vintage_date<>'' ORDER BY vintage_date DESC").all().map(r=>r.vintage_date));return;}
   if(path==='/api/case-replay'){const id=url.searchParams.get('id')||'',payload=caseReplay(store,id,{asof:today()});json(res,payload?200:404,payload||{error:'没有这条危机目录记录'});return;}
   if(path==='/api/banking-outcomes'){const id=url.searchParams.get('id'),format=url.searchParams.get('format')||'json';if(!['json','csv'].includes(format)){json(res,400,{error:'导出格式无效'});return;}const report=bankingOutcomesReport(id);if(!report){json(res,404,{error:'该银行危机没有本版原表记录'});return;}if(format==='csv'){headers(res);res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="banking-outcomes-'+(id||'all-164')+'.csv"'});res.end(bankingOutcomesCsv(id));}else json(res,200,report);return;}
   if(path==='/api/crises'){
const data=crisisDirectory({from:Number(url.searchParams.get('from')||1995),to:Number(url.searchParams.get('to')||today().slice(0,4)),type:url.searchParams.get('type')||'',search:url.searchParams.get('search')||''});json(res,200,{...data,countryCoverage:caseDataCoverage(store,data.records)});return;}
   if(path==='/api/crisis-source'){
    const source=crisisSource(url.searchParams.get('id'));if(!source){json(res,404,{error:'来源不存在'});return;}
    const bytes=readFileSync(resolve(project,'data/sources',source.file));headers(res);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+source.file+'"'});res.end(bytes);return;
   }
   if(path==='/api/history'){json(res,200,store.history(url.searchParams.get('id')||''));return;}
   if(path==='/api/raw'){
    const raw=store.db.prepare('SELECT b.body,s.series_id FROM snapshots s JOIN raw_blobs b ON b.hash=s.raw_hash WHERE s.id=?').get(Number(url.searchParams.get('snapshot')));if(!raw){json(res,404,{error:'原始档案不存在'});return;}const definition=catalog.find(s=>s.id===raw.series_id),provider=definition?.provider,isXlsx=definition?.rawFormat==='xlsx',isJson=definition?.rawFormat==='json'||['nbs_database','china_finance'].includes(provider);headers(res);res.writeHead(200,{'Content-Type':isXlsx?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':isJson?'application/json; charset=utf-8':'application/octet-stream','Content-Disposition':'attachment; filename="source-snapshot.'+(isXlsx?'xlsx':isJson?'json':'csv')+'"'});res.end(raw.body);return;
   }
   if(path.startsWith('/api/')){json(res,404,{error:'接口不存在'});return;}
   let decoded;try{decoded=decodeURIComponent(path);}catch{json(res,400,{error:'路径无效'});return;}
   const target=resolve(root,decoded==='/'?'index.html':'.'+decoded);if(target!==root&&!target.toLowerCase().startsWith((root+sep).toLowerCase())){json(res,403,{error:'禁止访问'});return;}
   if(!mime[extname(target)]){json(res,404,{error:'文件不存在'});return;}
   if(existsSync(target)&&!realpathSync(target).toLowerCase().startsWith((root+sep).toLowerCase())){json(res,403,{error:'禁止访问'});return;}file(res,target);
  }catch(e){json(res,400,{error:e.message==='密码至少12个字符，两次输入需一致'?e.message:'请求未完成，请检查输入或查看更新状态'});}
 });
 server.on('listening',()=>{
  if(!origin){const address=server.address();origin='http://127.0.0.1:'+address.port;}
  if(scheduler){
   backups.ensure();
   const latest=store.runs().find(r=>r.kind==='latest');
   const delay=initialDelayMs??(latest?Math.max(50,Math.min(updateIntervalMs,Date.parse(latest.started_at)+updateIntervalMs-Date.now())):10000);
   initialTimer=setTimeout(()=>{startJob({scheduled:true});timer=setInterval(()=>startJob({scheduled:true}),updateIntervalMs);},delay);
  }
 });
 return {server,store,auth,backups,get origin(){return origin;},startJob,async close(){clearTimeout(timer);clearTimeout(initialTimer);if(server.listening)await new Promise(resolve=>server.close(resolve));if(job)await job.promise;await systemicLive.close();await backups.close();store.close();}};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const app=makeServer({store:openStore(process.env.DATABASE_PATH||resolve(project,'var/research.sqlite')),siteOrigin:process.env.SITE_ORIGIN||''});const port=Number(process.env.PORT||8787),host=process.env.HOST||'127.0.0.1';app.server.listen(port,host,()=>console.log(JSON.stringify({type:'private-site-started',url:app.origin,configured:app.auth.configured(),scheduler:true})));let stopping=false;const stop=()=>{if(stopping)return;stopping=true;app.close().then(()=>process.exit(0));};process.on('SIGINT',stop);process.on('SIGTERM',stop);
}
