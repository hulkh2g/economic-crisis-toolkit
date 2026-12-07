import {randomBytes,scrypt as scryptCallback,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(scryptCallback),digest=s=>createHash('sha256').update(s).digest('hex');
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function createAuth(db,{secure=false,clock=Date.now}={}){
 db.exec(`CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,csrf TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS auth_limits(bucket TEXT PRIMARY KEY,window_start INTEGER NOT NULL,failures INTEGER NOT NULL,blocked_until INTEGER NOT NULL);`);
 const configured=()=>Boolean(db.prepare("SELECT value FROM settings WHERE key='password_hash'").get());
 async function setup(password,confirm){
  if(configured())throw new Error('Password already configured');
  if(typeof password!=='string'||password.length<12||password.length>256||password!==confirm)throw new Error('密码至少12个字符，两次输入需一致');
  const salt=randomBytes(24).toString('hex'),key=await scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
  // A concurrent setup cannot replace an established password.
  db.prepare("INSERT INTO settings(key,value) VALUES('password_hash',?)").run(JSON.stringify({salt,key:key.toString('hex'),N:32768}));
 }
 function limited(ip){const row=db.prepare('SELECT * FROM auth_limits WHERE bucket=?').get(digest(ip));return row?.blocked_until>clock();}
 function recordFailure(ip){
  const bucket=digest(ip),now=clock(),old=db.prepare('SELECT * FROM auth_limits WHERE bucket=?').get(bucket),current=old&&now-old.window_start<15*60*1000?old:{window_start:now,failures:0};
  const failures=current.failures+1;db.prepare('INSERT INTO auth_limits(bucket,window_start,failures,blocked_until) VALUES(?,?,?,?) ON CONFLICT(bucket) DO UPDATE SET window_start=excluded.window_start,failures=excluded.failures,blocked_until=excluded.blocked_until').run(bucket,current.window_start,failures,failures>=8?now+15*60*1000:0);
 }
 async function login(password,ip){
  if(limited(ip))return {limited:true};
  const stored=db.prepare("SELECT value FROM settings WHERE key='password_hash'").get();if(!stored)return {ok:false};
  const config=JSON.parse(stored.value),candidate=await scrypt(typeof password==='string'?password.slice(0,257):'',config.salt,64,{N:config.N,r:8,p:1,maxmem:64*1024*1024});
  if(!equal(candidate.toString('hex'),config.key)){recordFailure(ip);return {ok:false};}
  db.prepare('DELETE FROM auth_limits WHERE bucket=?').run(digest(ip));return {ok:true,...session()};
 }
 function session(){
  const token=randomBytes(48).toString('base64url'),csrf=randomBytes(24).toString('hex'),now=clock();db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(now);db.prepare('INSERT INTO sessions(hash,csrf,created_at,expires_at) VALUES(?,?,?,?)').run(digest(token),csrf,now,now+12*60*60*1000);
  return {token,csrf,cookie:`crisis_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${secure?'; Secure':''}`};
 }
 function read(cookie=''){
  const token=cookie.split(';').map(p=>p.trim()).find(p=>p.startsWith('crisis_session='))?.slice('crisis_session='.length);
  if(!token||!/^[A-Za-z0-9_-]{64}$/.test(token))return null;
  const row=db.prepare('SELECT * FROM sessions WHERE hash=? AND expires_at>?').get(digest(token),clock());return row?{...row,token}:null;
 }
 function csrf(session,header){return session&&equal(session.csrf,header);}
 function logout(session){if(session)db.prepare('DELETE FROM sessions WHERE hash=?').run(digest(session.token));return `crisis_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure?'; Secure':''}`;}
 return {configured,setup,login,session,read,csrf,logout};
}
