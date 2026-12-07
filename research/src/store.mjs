import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {validateRecords} from './csv.mjs';
export const hash=value=>createHash('sha256').update(value).digest('hex');
const liveInstances=new Set();
export function openStore(file){
 const instance=randomUUID();
 if(file!==':memory:')mkdirSync(dirname(file),{recursive:true});
 const db=new DatabaseSync(file);liveInstances.add(instance);db.exec(`PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=10000;
 CREATE TABLE IF NOT EXISTS series(id TEXT PRIMARY KEY,metadata TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS raw_blobs(hash TEXT PRIMARY KEY,body BLOB NOT NULL);
 CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY,started_at TEXT NOT NULL,finished_at TEXT,status TEXT NOT NULL,kind TEXT NOT NULL,summary TEXT);
 CREATE TABLE IF NOT EXISTS snapshots(id INTEGER PRIMARY KEY,series_id TEXT NOT NULL REFERENCES series(id),vintage_date TEXT NOT NULL DEFAULT '',fetched_at TEXT NOT NULL,source_url TEXT NOT NULL,raw_hash TEXT REFERENCES raw_blobs(hash),data_hash TEXT NOT NULL,count INTEGER NOT NULL,valid_count INTEGER NOT NULL,first_period TEXT,last_period TEXT,parents TEXT NOT NULL DEFAULT '[]');
 CREATE INDEX IF NOT EXISTS snapshots_lookup ON snapshots(series_id,vintage_date,id DESC);
 CREATE TABLE IF NOT EXISTS observations(snapshot_id INTEGER NOT NULL REFERENCES snapshots(id),period TEXT NOT NULL,value REAL,PRIMARY KEY(snapshot_id,period));
 CREATE TABLE IF NOT EXISTS fetches(id INTEGER PRIMARY KEY,series_id TEXT NOT NULL REFERENCES series(id),vintage_date TEXT NOT NULL DEFAULT '',fetched_at TEXT NOT NULL,status TEXT NOT NULL,source_url TEXT NOT NULL,error TEXT,raw_hash TEXT REFERENCES raw_blobs(hash),snapshot_id INTEGER REFERENCES snapshots(id),run_id INTEGER REFERENCES runs(id));
 CREATE INDEX IF NOT EXISTS fetches_lookup ON fetches(series_id,vintage_date,id DESC);
 CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 `);
 const latestRow=db.prepare('SELECT * FROM snapshots WHERE series_id=? AND vintage_date=? ORDER BY id DESC LIMIT 1');
 const getRecords=db.prepare('SELECT period,value FROM observations WHERE snapshot_id=? ORDER BY period');
 function register(catalog){const stmt=db.prepare('INSERT INTO series(id,metadata) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET metadata=excluded.metadata');for(const s of catalog)stmt.run(s.id,JSON.stringify(s));db.prepare("INSERT INTO settings(key,value) VALUES('active_catalog',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(catalog.map(s=>s.id)));}
 function log({id,vintageDate='',fetchedAt,url,status,error=null,rawHash=null,snapshotId=null,runId=null}){
  db.prepare('INSERT INTO fetches(series_id,vintage_date,fetched_at,status,source_url,error,raw_hash,snapshot_id,run_id) VALUES(?,?,?,?,?,?,?,?,?)').run(id,vintageDate||'',fetchedAt,status,url,error,rawHash,snapshotId,runId);
 }
 function ingest(input){
  const {id,raw,url,fetchedAt=new Date().toISOString(),vintageDate='',parents=[],runId=null}=input;
  const records=validateRecords(input.records),valid=records.filter(r=>r[1]!==null),rawBytes=Buffer.isBuffer(raw)?raw:Buffer.from(String(raw));
  const dataHash=hash(JSON.stringify(input.identity?{records,identity:input.identity}:records)),rawHash=hash(rawBytes);
  db.exec('BEGIN IMMEDIATE');
  try{
   const previous=latestRow.get(id,vintageDate||'');
   if(previous&&records.length<previous.count*.9)throw new Error('History shortened by more than 10%; source change requires review');
   db.prepare('INSERT OR IGNORE INTO raw_blobs(hash,body) VALUES(?,?)').run(rawHash,rawBytes);
   if(previous?.data_hash===dataHash){log({id,vintageDate,fetchedAt,url,status:'unchanged',rawHash,snapshotId:previous.id,runId});db.exec('COMMIT');return {status:'unchanged',snapshotId:previous.id,count:previous.valid_count};}
   const change=db.prepare('INSERT INTO snapshots(series_id,vintage_date,fetched_at,source_url,raw_hash,data_hash,count,valid_count,first_period,last_period,parents) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id,vintageDate||'',fetchedAt,url,rawHash,dataHash,records.length,valid.length,valid[0][0],valid.at(-1)[0],JSON.stringify(parents));
   const snapshotId=Number(change.lastInsertRowid),stmt=db.prepare('INSERT INTO observations(snapshot_id,period,value) VALUES(?,?,?)');for(const [date,value] of records)stmt.run(snapshotId,date,value);
   log({id,vintageDate,fetchedAt,url,status:'updated',rawHash,snapshotId,runId});db.exec('COMMIT');return {status:'updated',snapshotId,count:valid.length};
  }catch(e){db.exec('ROLLBACK');throw e;}
 }
 function failure(input){log({...input,status:'error',fetchedAt:input.fetchedAt||new Date().toISOString()});}
 function latest(id,vintageDate=''){const snapshot=latestRow.get(id,vintageDate||'');return snapshot?{...snapshot,parents:JSON.parse(snapshot.parents),records:getRecords.all(snapshot.id).map(r=>[r.period,r.value])}:null;}
 function history(id){return db.prepare('SELECT id,series_id,vintage_date,fetched_at,data_hash,count,valid_count,first_period,last_period,source_url FROM snapshots WHERE series_id=? ORDER BY id DESC').all(id);}
 function status(){const active=new Set(JSON.parse(db.prepare("SELECT value FROM settings WHERE key='active_catalog'").get()?.value||'[]'));return db.prepare('SELECT * FROM series ORDER BY id').all().filter(s=>active.has(s.id)).map(s=>{const snapshot=latestRow.get(s.id,''),check=db.prepare("SELECT status,fetched_at,error,run_id FROM fetches WHERE series_id=? AND vintage_date='' ORDER BY id DESC LIMIT 1").get(s.id);return {...JSON.parse(s.metadata),snapshot:snapshot?{id:snapshot.id,fetchedAt:snapshot.fetched_at,count:snapshot.valid_count,firstPeriod:snapshot.first_period,lastPeriod:snapshot.last_period}:null,lastCheck:check||null};});}
 function ownerAlive(owner){if(!owner||Date.now()-owner.updatedAt>120000)return false;if(owner.pid===process.pid)return liveInstances.has(owner.instance);try{process.kill(owner.pid,0);return true;}catch(e){return e.code==='EPERM';}}
 function reconcileRuns(){
  let recovered=0;for(const row of db.prepare("SELECT id FROM runs WHERE status='running'").all()){
   const saved=db.prepare('SELECT value FROM settings WHERE key=?').get('run_owner:'+row.id);let owner;try{owner=JSON.parse(saved?.value||'null');}catch{}
   if(ownerAlive(owner))continue;
   db.prepare("UPDATE runs SET status='interrupted',finished_at=?,summary=? WHERE id=?").run(new Date().toISOString(),JSON.stringify([{id:'__run__',status:'error',error:'上次采集未正常结束，已保留最后有效数据；可重新采集。'}]),row.id);db.prepare('DELETE FROM settings WHERE key=?').run('run_owner:'+row.id);recovered++;
  }return recovered;
 }
 function hasActiveRun(){return db.prepare("SELECT id FROM runs WHERE status='running'").all().some(row=>{const saved=db.prepare('SELECT value FROM settings WHERE key=?').get('run_owner:'+row.id);try{return ownerAlive(JSON.parse(saved?.value||'null'));}catch{return false;}});}
 function touchRun(id,create=false){
  if(!create){const run=db.prepare('SELECT status FROM runs WHERE id=?').get(id),owner=db.prepare('SELECT value FROM settings WHERE key=?').get('run_owner:'+id);if(run?.status!=='running'||!owner||JSON.parse(owner.value).instance!==instance)throw new Error('采集任务已失效，拒绝覆盖当前数据');}
  db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('run_owner:'+id,JSON.stringify({pid:process.pid,instance,updatedAt:Date.now()}));
 }
 function startRun(kind){
  db.exec('BEGIN IMMEDIATE');try{reconcileRuns();if(hasActiveRun())throw new Error('已有采集任务正在运行');const id=Number(db.prepare("INSERT INTO runs(started_at,status,kind) VALUES(?,'running',?)").run(new Date().toISOString(),kind).lastInsertRowid);touchRun(id,true);db.exec('COMMIT');return id;}catch(e){db.exec('ROLLBACK');throw e;}
 }
 function finishRun(id,results){const failed=results.filter(r=>r.status==='error').length;db.prepare("UPDATE runs SET finished_at=?,status=?,summary=? WHERE id=? AND status='running'").run(new Date().toISOString(),failed?'partial_error':'success',JSON.stringify(results),id);db.prepare('DELETE FROM settings WHERE key=?').run('run_owner:'+id);}
 function runs(){return db.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT 100').all().map(r=>({...r,summary:r.summary?JSON.parse(r.summary):null}));}
 return {file,db,register,ingest,failure,latest,history,status,startRun,touchRun,hasActiveRun,reconcileRuns,finishRun,runs,close:()=>{liveInstances.delete(instance);db.close();}};
}
