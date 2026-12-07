import {backup,DatabaseSync} from 'node:sqlite';
import {mkdirSync,existsSync,readdirSync,renameSync,unlinkSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {today} from './time.mjs';
export function createBackups(store,{directory,retain=14,backupFn=backup}={}){
 let running=null;
 const get=key=>{try{return JSON.parse(store.db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value||'null');}catch{return null;}};
 const set=(key,value)=>store.db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,JSON.stringify(value));
 function status(){return {enabled:Boolean(directory),last:get('last_auto_backup'),lastError:get('last_auto_backup_error'),running:Boolean(running),retainedCopies:retain};}
 async function ensure({force=false}={}){
  if(!directory)return {status:'disabled'};if(running){const prior=running;await prior;return force?ensure({force:true}):prior;}
  const day=today(),name='auto-'+day+'.sqlite',folder=resolve(directory),target=join(folder,name),last=get('last_auto_backup');
  if(!force&&last?.day===day&&existsSync(target)&&!get('last_auto_backup_error'))return {...last,status:'unchanged'};
  running=(async()=>{
   mkdirSync(folder,{recursive:true});const temporary=target+'.pending';if(existsSync(temporary))unlinkSync(temporary);await backupFn(store.db,temporary);
   const check=new DatabaseSync(temporary,{readOnly:true});try{if(check.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw new Error('备份完整性检查未通过');}finally{check.close();}
   renameSync(temporary,target);const result={status:'saved',day,file:name,createdAt:new Date().toISOString(),integrity:'ok'};set('last_auto_backup',result);set('last_auto_backup_error',null);
   const files=readdirSync(folder).filter(n=>/^auto-\d{4}-\d{2}-\d{2}\.sqlite$/.test(n)).sort().reverse();for(const old of files.slice(retain))unlinkSync(join(folder,old));return result;
  })().catch(e=>{set('last_auto_backup_error',{at:new Date().toISOString(),message:e.message});return {status:'error',error:e.message};}).finally(()=>running=null);return running;
 }
 async function close(){if(running)await running;}
 return {ensure,status,close};
}
