import {ownerOps73} from "./vault73.mjs";
// Phone and Windows have independent device IDs, vaults, OTP challenges and sessions.
import {shared72} from './shared72.mjs';
// Keep enrolment, lockouts and the hard two-hour deadline authoritative in D1.
import {prepareStorage} from './accounts.mjs';
const schema=[
 "CREATE TABLE IF NOT EXISTS desk7_device (id INTEGER PRIMARY KEY CHECK(id=1), device TEXT NOT NULL, proof TEXT NOT NULL, fails INTEGER NOT NULL, session TEXT NOT NULL, expires INTEGER NOT NULL, vault TEXT NOT NULL)",
 "CREATE TABLE IF NOT EXISTS desk7_code (id INTEGER PRIMARY KEY CHECK(id=1), device TEXT NOT NULL, challenge TEXT NOT NULL, proof TEXT NOT NULL, tries INTEGER NOT NULL, expires INTEGER NOT NULL)",
 "CREATE TABLE IF NOT EXISTS desk7_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, activity TEXT NOT NULL, stamp TEXT NOT NULL)"
];
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const encoder=new TextEncoder();
const allowed=[...ownerOps73,'pull','register','settings','send','dispatch','retry','terms','share','cv','checkmail','download','assign','removeFile'];
export async function owner7({request,env,db,sql,digest,uid,need,email,json,op,d,directory,text}){
 const phone=request.headers.get('X-Desk-Platform')==='android';
 const original=sql;
 if(phone)sql=(query,...args)=>original(query.replace(/desk7_(device|code)\b/g,'desk72_phone_$1'),...args);
 const reject=(error,code=403)=>json({ok:false,error},code);
 const password=env.DESK_OWNER_PASSWORD, address=env.DESK_OWNER_EMAIL;
 if(!password||password.length<16||password.length>128||password!==password.trim()||[env.DESK_MASTER,env.DESK_OWNER_KEY,env.DESK_DIRECTORY_KEY,env.DESK_FILE_KEY].includes(password))return reject('Set DESK_OWNER_PASSWORD to a separate 16–128 character Worker secret.');
 if(!address)return reject('Set DESK_OWNER_EMAIL on the main Worker.');
 const device=request.headers.get('X-Desk-Device'), token=request.headers.get('Authorization').slice(7);
 if(!hex(device)||!(token==='start'||hex(token)))return reject('Use the installed Owner Desk 7.');
 const addr=email(address), now=Date.now(), stamp=new Date(now).toISOString();
 const audit=a=>sql('INSERT INTO desk7_log(activity,stamp) VALUES(?,?)',phone?'Android · '+a:a,stamp);
 const mac=await crypto.subtle.importKey('raw',encoder.encode(env.DESK_MASTER),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 async function proof(...items){
  const bytes=await crypto.subtle.sign('HMAC',mac,encoder.encode(JSON.stringify([phone?'owner72phone':'owner7',addr,password,device,...items])));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
 }
 const dev=await proof('enrolled'),ticket=()=>uid()+uid();
 async function rate(key,n,ms){
  const b=await digest('owner7|'+key+'|'+Math.floor(now/ms));
  const row=await sql('INSERT INTO limits VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count',b,now+2*ms).first();
  need(row.count<=n,'Too many attempts. Please wait before retrying.');
 }
 const publicOps=['pairStart','pairFinish','pinUnlock','deviceStatus'];
 if(publicOps.includes(op)){
  await rate(request.headers.get('CF-Connecting-IP')||'local',35,300000);
  await db.batch(schema.map(s=>sql(s)));
 }
 if(op==='deviceStatus'){
  const match=await sql('SELECT fails FROM desk7_device WHERE device=?',dev).first();
  return json({ok:true,platform:phone?'android':'windows',paired:!!match&&match.fails<5,disabled:!!match&&match.fails>=5});
 }
 if(op==='pairStart'){
  await rate('password|'+(request.headers.get('CF-Connecting-IP')||'local'),8,600000);
  const input=String(d.password||'');
  if(input.length>128||!crypto.subtle.timingSafeEqual(encoder.encode(await digest(input)),encoder.encode(await digest(password))))return reject('Check your owner password.');
  await rate('send',5,600000);
  await prepareStorage(db);
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0'), challenge=ticket();
  const c=await proof('challenge',challenge);
  await sql('INSERT OR REPLACE INTO desk7_code VALUES (1,?,?,?,0,?)',dev,c,await proof('code',challenge,code),now+300000).run();
  let ok=false;
  try{
   const res=await env.DESK_MAIL.fetch('https://mail.internal/send',{method:'POST',headers:{Authorization:'Bearer '+env.EMAIL_WORKER_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({
    to:addr,replyTo:addr,fromName:'AssurIntellec',subject:phone?'AssurIntellec | Authorise Android Owner Desk':'AssurIntellec | Authorise Owner Desk 7',
    body:'Your Owner Desk code is '+code+'. It expires in five minutes. Use this only to pair your own device or replace its MPIN. If unexpected, change your owner password in Cloudflare.',
    html:'<p>Authorise your '+(phone?'Android phone':'Windows PC')+' or replace its MPIN.</p><h2>'+code+'</h2><p>Valid for five minutes. Never share this code. If unexpected, change your owner password in Cloudflare.</p>'})});
   ok=res.ok&&(await res.json()).success;
  }catch{}
  if(!ok){await sql('DELETE FROM desk7_code WHERE challenge=?',c).run();return reject('Owner code delivery failed. Check DESK_MAIL and your private inbox.',503)}
  return json({ok:true,challenge});
 }
 if(op==='pairFinish'||op==='pinUnlock'){
  need(typeof d.pin==='string'&&/^[0-9]{6}$/.test(d.pin),'Enter a six-digit MPIN.');
  const pin=await proof('pin',d.pin), session=ticket(), sid=await proof('session',session), expires=now+7200000;
  if(op==='pairFinish'){
   need(hex(token)&&/^\d{8}$/.test(d.code),'Enter the eight-digit email code.');
   need(!/^(\d)\1{5}$|^(\d\d)\2{2}$|^(\d\d\d)\3$/.test(d.pin)&&!'0123456789012345'.includes(d.pin)&&!'9876543210987654'.includes(d.pin)&&!['121314','112233','123123','123321','654123'].includes(d.pin)&&!password.includes(d.pin),'Choose an MPIN without patterns or digits from the password.');
   const c=await proof('challenge',token), cp=await proof('code',token,d.code);
   const checked=await sql('UPDATE desk7_code SET tries=tries+1 WHERE device=? AND challenge=? AND tries<5 AND expires>? RETURNING proof',dev,c,now).first();
   if(!checked)return reject('Email code expired or attempts used. Start again.',401);
   if(checked.proof!==cp)return reject('Incorrect code. Check your latest owner email.');
   const batch=await db.batch([
    sql('DELETE FROM desk7_code WHERE device=? AND challenge=? AND proof=? AND expires>?',dev,c,cp,Date.now()),
    sql('INSERT INTO desk7_device SELECT 1,?,?,0,?,?,? WHERE changes()=1 ON CONFLICT(id) DO UPDATE SET device=excluded.device, proof=excluded.proof, fails=0, session=excluded.session, expires=excluded.expires',dev,pin,sid,expires,ticket())
   ]);
   if(batch[1].meta.changes!==1)return reject('This code was already used. Start again.',401);
   await audit(phone?'Phone authorised and MPIN set':'PC authorised and MPIN set').run();
  }else{
   const row=await sql("UPDATE desk7_device SET fails=CASE WHEN proof=? THEN 0 ELSE fails+1 END, session=CASE WHEN proof=? THEN ? WHEN fails>=4 THEN '' ELSE session END, expires=CASE WHEN proof=? THEN ? WHEN fails>=4 THEN 0 ELSE expires END WHERE device=? AND fails<5 RETURNING session, fails",pin,pin,sid,pin,expires,dev).first();
   if(!row||row.fails>=5)return reject('Enrol this device again with your password and email code.',401);
   if(row.session!==sid){await audit('Incorrect MPIN').run();return reject('Incorrect MPIN. '+(5-row.fails)+' attempts remaining.')}
   await audit('Unlocked with MPIN').run();
  }
  const state=await sql('SELECT vault FROM desk7_device WHERE session=? AND device=?',sid,dev).first();
  if(!state)return reject('Sign in again.',401);
  const config=await sql('SELECT data FROM settings WHERE id=1').first();
  need(config,'Initialise your website settings first.');
  const cfg=JSON.parse(config.data);
  const configFields=['ids','owner','reply','notice','rules','thanks','days','paused','open'];
  return json({ok:true,session,expires,serverTime:Date.now(),vault:state.vault,owner:addr,config:Object.fromEntries(configFields.map(k=>[k,cfg[k]]))});
 }
 const sid=await proof('session',token);
 const valid=await sql('SELECT expires FROM desk7_device WHERE device=? AND session=? AND expires>? AND fails<5',dev,sid,now).first();
 if(!valid||!hex(token))return reject('Session ended. Unlock with your MPIN.',401);
 if(op==='ownerLock'||op==='forgetDevice'){
  await sql("UPDATE desk7_device SET session='',expires=0,fails=CASE WHEN ?=1 THEN 5 ELSE fails END WHERE device=? AND session=?",op==='forgetDevice'?1:0,dev,sid).run();
  await audit(op==='forgetDevice'?'Device unpaired':'Desk locked').run();
  return json({ok:true});
 }
 if(op==='blockOther72'){
  const peer=phone?'desk7_':'desk72_phone_';
  const writes=schema.slice(0,2).map(q=>original(q.replace('desk7_',peer)));
  await db.batch(writes);await db.batch([original("UPDATE "+peer+"device SET fails=5,session='',expires=0 WHERE id=1"),original("DELETE FROM "+peer+"code"),audit(phone?'Windows unpaired remotely':'Android unpaired remotely')]);
  return json({ok:true})
 }
 if(op?.startsWith?.('share72'))return shared72({op,d,sql,db,uid,json,need,phone,now,audit});
 if(op==='priorNotes7'){
  need(Number.isSafeInteger(d.after)&&d.after>=0);
  if(!await sql("SELECT 1 FROM sqlite_master WHERE type='table' AND name='office_notes'").first())return json({ok:true,items:[]});
  const {results}=await sql("SELECT n.rowid AS pos,n.id,n.note,json_extract(r.data,'$.status') AS status FROM office_notes n JOIN requests r ON r.id=n.id WHERE n.rowid>? ORDER BY n.rowid LIMIT 100",d.after).all();
  return json({ok:true,items:results});
 }
 if(op==='securityLog')return json({ok:true,events:(await sql('SELECT activity,stamp FROM desk7_log ORDER BY seq DESC LIMIT 40').all()).results});
 if(op==='alive')return json({ok:true,expires:valid.expires,serverTime:now});
 if(['clientList','clientDetail','clientMap'].includes(op))return directory({op,d,sql,need,text,json,env,digest,request});
 if(!allowed.includes(op))return reject('Unavailable desktop operation.');
 if(op!=='pull')await audit('Requested '+op).run();
 return null;
}
