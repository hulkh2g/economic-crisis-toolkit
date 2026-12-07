import {resolve} from 'node:path';
import {catalog,coverageMatrix} from '../src/catalog.mjs';
import {openStore} from '../src/store.mjs';
import {refresh} from '../src/collect.mjs';
import {today} from '../src/time.mjs';
const options=Object.fromEntries(process.argv.slice(2).map(s=>{const i=s.indexOf('=');return [s.slice(2,i),s.slice(i+1)];}));
const store=openStore(resolve(options.db||'var/research.sqlite'));store.register(catalog);
try{
 const result=await refresh(store,catalog,{ids:options.ids?.split(','),asof:options.asof||null,through:options.through||today(),onResult:r=>console.log(JSON.stringify(r))});
 console.log(JSON.stringify({runId:result.runId,updated:result.results.filter(r=>r.status==='updated').length,errors:result.results.filter(r=>r.status==='error').length,coverage:coverageMatrix(store.status()).map(({region,group,status,connected})=>({region,group,status,connected}))}));
}finally{store.close();}
