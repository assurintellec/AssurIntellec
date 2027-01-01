import {home73,portal73,policy73,readFile73,put73,release73,bytes73,base73} from './vault73.mjs';
import {passwordProblem} from './desk/password-policy.js';
import {expireDeskData,additions,already,conflictSQL,inProgress,mobile,position,mailKey,confirmMobile,notifyActivation} from './desk-identity.mjs';
// Version 5.2. Client authentication, mobile challenge and document access stay on the same origin.
export const tables=[
 'CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,data TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS pending(token TEXT PRIMARY KEY,email TEXT UNIQUE,proof TEXT,profile TEXT,expires INTEGER,attempts INTEGER,sent INTEGER)',
 'CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,client TEXT,expires INTEGER)',
 'CREATE TABLE IF NOT EXISTS papers(id TEXT PRIMARY KEY,client TEXT,kind TEXT,data TEXT)',
 'CREATE INDEX IF NOT EXISTS papers_owner ON papers(client)',
 'CREATE INDEX IF NOT EXISTS accounts_mail ON accounts(email)',
 'CREATE TABLE IF NOT EXISTS limits(bucket TEXT PRIMARY KEY,count INTEGER,expires INTEGER)',
 'CREATE TABLE IF NOT EXISTS credentials(client TEXT PRIMARY KEY,password_hash TEXT NOT NULL,totp_cipher TEXT,totp_enabled INTEGER NOT NULL DEFAULT 0,last_step INTEGER NOT NULL DEFAULT 0,updated INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS phone_challenges(id TEXT PRIMARY KEY,client TEXT NOT NULL,phone TEXT NOT NULL,code_hash TEXT NOT NULL,poll_hash TEXT NOT NULL,expires INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,verified INTEGER NOT NULL DEFAULT 0)',
 'CREATE INDEX IF NOT EXISTS phone_challenges_poll ON phone_challenges(poll_hash)',
 'CREATE TABLE IF NOT EXISTS auth_challenges(token TEXT PRIMARY KEY,client TEXT NOT NULL,kind TEXT NOT NULL,secret TEXT,expires INTEGER NOT NULL,created INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0)',
 'CREATE TABLE IF NOT EXISTS password_resets(token TEXT PRIMARY KEY,client TEXT NOT NULL,expires INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS recovery_codes(client TEXT NOT NULL,code_hash TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(client,code_hash))',
 ...additions
];
// v5.2. A v4 database may have valid clients and settings but none of the
// v5 auxiliary tables. Only install missing objects from the shipped DDL.
// Never create replacement accounts, credential or application data stores.
const definitions=tables.map(ddl=>{
 const [,unique,type,name]=ddl.match(/^CREATE (UNIQUE )?(TABLE|INDEX) IF NOT EXISTS (\w+)/);
 return {ddl,unique:!!unique,type:type.toLowerCase(),name}
});
const catalogQuery='SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name IN ('+
 definitions.map(({name})=>"'"+name+"'").join(',')+')';
function schemaProblem(issue){
 return Object.assign(new Error('Desk database needs review.'),{deskIssue:issue})
}
function diagnostic(e){
 if(e?.deskIssue)return e.deskIssue;
 const detail=String(e?.message||'')+' '+String(e?.cause?.message||'');
 if(/unique constraint failed.*desk_(email|phone)_once/i.test(detail))return 'legacy-duplicate';
 if(/unique constraint|SQLITE_CONSTRAINT/i.test(detail))return 'constraint';
 if(/malformed JSON/i.test(detail))return 'invalid-profile-json';
 if(/no such table/i.test(detail))return 'missing-table';
 if(/no such column|has no column|columns but/i.test(detail))return 'column-mismatch';
 if(/SQLITE_FULL|quota|storage limit|size limit|disk is full/i.test(detail))return 'storage-limit';
 if(/SQLITE_AUTH|read.only|not authorized/i.test(detail))return 'permissions';
 if(/overloaded|timed? ?out|SQLITE_BUSY|network|temporarily unavailable/i.test(detail))return 'unavailable';
 if(/syntax error|parser stack overflow/i.test(detail))return 'sql';
 return 'database'
}
// SQLite removes IF NOT EXISTS from the stored definition. Preserve quoted
// values while ignoring harmless layout differences outside SQL literals.
function canonicalIndex(sql){
 return String(sql).replace(/\bIF\s+NOT\s+EXISTS\s+/i,'').replace(/'(?:''|[^'])*'|[^']+/g,
  part=>part.startsWith("'")?part:part.replace(/\s+/g,'').toLowerCase()).replace(/;$/,'')
}
export async function prepareStorage(db,registration=false){
 const {results}=await db.prepare(catalogQuery).all();
 const found=new Map(results.map(row=>[row.name,row]));
 for(const name of ['accounts','credentials']){
  if(found.get(name)?.type!=='table')throw schemaProblem('missing-'+name);
 }
 const missingTables=[],indexes=[];
 for(const {ddl,unique,type,name} of definitions){
  if(unique&&!registration)continue;
  const entry=found.get(name);
  if(entry){
   if(entry.type!==type)throw schemaProblem('unexpected-object');
   if(unique&&(entry.tbl_name!=='accounts'||canonicalIndex(entry.sql)!==canonicalIndex(ddl)))
    throw schemaProblem('unexpected-index');
   continue
  }
  if(type==='table'){
   if(!['pending','limits','sessions','phone_challenges','auth_challenges','password_resets','desktop_proofs','desk_joins','desk_live'].includes(name))
    throw schemaProblem('missing-'+name);
   missingTables.push(ddl);
  }else indexes.push(ddl);
 }
 if(!missingTables.length&&!indexes.length)return;
 // Fixed names only. D1 commits each batch together. IF NOT EXISTS allows
 // two first requests to arrive concurrently. A uniqueness conflict leaves
 // historical accounts unchanged and prevents a new signup from continuing.
 if(missingTables.length)await db.batch(missingTables.map(s=>db.prepare(s)));
 if(indexes.length)await db.batch(indexes.map(s=>db.prepare(s)));
 console.info(JSON.stringify({event:'desk-storage',outcome:'prepared',tables:missingTables.length,indexes:indexes.length}));
}

const dayMs=86400000,MB=1048576;
const encode=new TextEncoder();
function to64(b){let s='';for(let i=0;i<b.length;i+=16384)s+=String.fromCharCode(...b.subarray(i,i+16384));return btoa(s)}
function from64(s){return Uint8Array.from(atob(s),x=>x.charCodeAt(0))}
function minute(ms){
 const s=new Date(ms+19800000).toISOString();
 return 'AI-'+s.slice(8,10)+s.slice(5,7)+s.slice(0,4)+s.slice(11,13)+s.slice(14,16)+'-'
}
const files=['pdf','jpg','png','docx'];
function fileType(b){
 const match=(...ns)=>ns.every((n,i)=>b[i]===n);
 if(match(37,80,68,70,45))return 'pdf';
 if(match(255,216,255))return 'jpg';
 if(match(137,80,78,71,13,10,26,10))return 'png';
 if(match(80,75,3,4)){
 const t=new TextDecoder('latin1').decode(b);
 if(t.includes('word/document.xml')&&t.includes('[Content_Types].xml')&&!/vbaProject|activeX|embeddings\//i.test(t))return 'docx'
 }
 return ''
}
function otp(){
 let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0]}while(n>=4294000000);
 return String(n%1000000).padStart(6,'0')
}

const HEX=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const UNHEX=s=>Uint8Array.from(String(s).match(/.{2}/g)||[],x=>parseInt(x,16));
const safeEqual=(a,b)=>{a=String(a);b=String(b);if(a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0};
// Derivation stays inside the Worker project. Keep existing credential format,
// UTF-8 encoding, random 16-byte salt and the full 600,000 PBKDF2 rounds.
async function passwordBits(env,password,salt){
 const bytes=encode.encode(password);
 try{
  // Spread independent computations across a small bounded pool. No client identifiers.
  const lane=crypto.getRandomValues(new Uint8Array(1))[0]%16;
  const ns=env.DESK_PASSWORD;
  const stub=ns.get(ns.idFromName('desk-password-v1-'+lane));
  const bits=await stub.derive(bytes,salt);
  if(!(bits instanceof Uint8Array)||bits.byteLength!==32)throw new Error('Invalid password service reply');
  return bits;
 }finally{bytes.fill(0)}
}
async function hashPassword(env,password){
 const salt=crypto.getRandomValues(new Uint8Array(16));
 const bits=await passwordBits(env,password,salt);
 try{return 'pbkdf2-sha256$600000$'+HEX(salt)+'$'+HEX(bits)}
 finally{bits.fill(0)}
}
async function checkPassword(env,password,stored){
 const [scheme,iterations,saltHex,hashHex,...extra]=String(stored||'').split('$');
 if(scheme!=='pbkdf2-sha256'||iterations!=='600000'||extra.length||!/^[a-f0-9]{32}$/.test(saltHex||'')||!/^[a-f0-9]{64}$/.test(hashHex||''))return false;
 const bits=await passwordBits(env,password,UNHEX(saltHex));
 try{return crypto.subtle.timingSafeEqual(bits,UNHEX(hashHex))}
 finally{bits.fill(0)}
}
function base32Encode(bytes){const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,value=0,out='';for(const b of bytes){value=(value<<8)|b;bits+=8;while(bits>=5){out+=chars[(value>>>(bits-5))&31];bits-=5}}if(bits)out+=chars[(value<<(5-bits))&31];return out}
function base32Decode(s){const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,value=0,out=[];for(const c of s.replace(/=+$/,'').toUpperCase()){const n=chars.indexOf(c);if(n<0)throw new Error('Invalid authenticator secret');value=(value<<5)|n;bits+=5;if(bits>=8){out.push((value>>>(bits-8))&255);bits-=8}}return new Uint8Array(out)}
async function totpAt(secret,step){
 const key=await crypto.subtle.importKey('raw',base32Decode(secret),{name:'HMAC',hash:'SHA-1'},false,['sign']);
 const msg=new Uint8Array(8);let n=BigInt(step);for(let i=7;i>=0;i--){msg[i]=Number(n&255n);n>>=8n}
 const mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,msg));const offset=mac[mac.length-1]&15;
 const value=((mac[offset]&127)<<24)|(mac[offset+1]<<16)|(mac[offset+2]<<8)|mac[offset+3];
 return String(value%1000000).padStart(6,'0')
}
async function verifyTOTP(secret,code,lastStep=0){
 if(!/^\d{6}$/.test(String(code||'')))return 0;
 const current=Math.floor(Date.now()/30000);
 for(const step of [current,current-1,current+1])if(step>lastStep&&safeEqual(await totpAt(secret,step),code))return step;
 return 0
}
async function encryptTOTP(secret,clientId,env){
 const raw=UNHEX(env.DESK_MASTER||'');if(raw.length!==32)throw new Error('The authentication encryption key is not configured.');
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);const iv=crypto.getRandomValues(new Uint8Array(12));
 const c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode.encode('totp:'+clientId)},key,encode.encode(secret)));
 const out=new Uint8Array(iv.length+c.length);out.set(iv);out.set(c,iv.length);return to64(out)
}
async function decryptTOTP(stored,clientId,env){
 const raw=UNHEX(env.DESK_MASTER||'');if(raw.length!==32)throw new Error('The authentication encryption key is not configured.');
 const packed=from64(stored),key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
 return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:packed.subarray(0,12),additionalData:encode.encode('totp:'+clientId)},key,packed.subarray(12)))
}
const normalizePhone=s=>String(s||'').replace(/\D/g,'');
async function makePhoneChallenge(profile,env,sql,stamp,digest,uid){
 const phone=normalizePhone(profile.phone),waPhone=normalizePhone(env.WA_BUSINESS_PHONE);if(!env.WA_BUSINESS_PHONE||!/^\d{10,15}$/.test(waPhone)||!/^\d{10,15}$/.test(phone))return {configured:false,phoneVerified:false};
 await sql('DELETE FROM phone_challenges WHERE client=? AND verified=0',profile.id).run();
 const code=uid().slice(0,16).toUpperCase(),pollToken=uid()+uid(),challengeId=uid();
 await sql('INSERT INTO phone_challenges(id,client,phone,code_hash,poll_hash,expires,attempts,verified) VALUES(?,?,?,?,?,?,0,0)',challengeId,profile.id,phone,await digest('WA:'+code+env.DESK_MASTER),await digest(pollToken),stamp+5*60*1000).run();
 return {configured:true,code,pollToken,whatsappPhone:waPhone,whatsappUrl:'https://wa.me/'+waPhone+'?text='+encodeURIComponent('VERIFY '+code),expiresAt:new Date(stamp+5*60*1000).toISOString()}
}
export async function accounts(o){
 const {op,d,env,request,owner,cfg,sql,db,event,need,text,email,digest,uid,json,version,challenge,now,url,deliver}=o;
 const stamp=Date.now(),session=(request.headers.get('cookie')||'').match(/(?:^|;\s*)__Host-desk=([a-f0-9]{64})(?:;|$)/)?.[1]||'';
 function result(body,token='',age=0){
  const r=json({ok:true,...body});
  r.headers.set('Set-Cookie','__Host-desk='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age);
  return r
 }
 const getProfile=async row=>{
  if(!row)return null;
  const profile={...JSON.parse(row.data),id:row.id,email:row.email};
  delete profile.password;delete profile.passwordHash;delete profile.password_hash;
  return profile
 };
 const obtain=async id=>getProfile(await sql('SELECT * FROM accounts WHERE id=?',id).first());
 // Only fixed event categories and a client reference go to the desktop.
 const security=(client,action)=>event('account-security',{client,event:action,at:now()});
 // Redeem exactly one challenge and create the session in one transaction. A
 // simultaneous reset, authenticator or recovery submission must not issue a second session.
 async function completeAuth(row,action,apply) {
  const key=uid()+uid(),expires=stamp+4*3600000,client=row.client;
  const statements=[apply,
    sql('DELETE FROM auth_challenges WHERE token=? AND changes()=1',row.token),
    sql('INSERT INTO sessions SELECT ?,?,? WHERE changes()=1',await digest(key),client,expires),
    sql("INSERT INTO events(kind,item) SELECT 'account-security',? WHERE changes()=1",JSON.stringify({client,event:action,at:now()}))];
  const extra={};
  if(action==='enrolled'){
   extra.recoveryCodes=Array.from({length:10},()=>uid().slice(0,16).toUpperCase().match(/.{4}/g).join('-'));
   const sessionHash=await digest(key);
   statements.push(sql('DELETE FROM recovery_codes WHERE client=? AND EXISTS (SELECT 1 FROM sessions WHERE token=?)',client,sessionHash));
   for(const code of extra.recoveryCodes){
    statements.push(sql('INSERT INTO recovery_codes SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM sessions WHERE token=?)',client,await digest('RECOVERY:'+client+':'+code),stamp,sessionHash));
   }
  }else if(action==='recovery_login')extra.recoveryUsed=true;
  const out=await db.batch(statements);
  need(out[2].meta.changes===1,'Verification has expired or was already used. Sign in again.');
  return result({profile:await obtain(client),...extra},key,14400)
 }
 async function current(){
  const row=session?await sql('SELECT a.* FROM sessions s JOIN accounts a ON a.id=s.client WHERE s.token=? AND s.expires>?',await digest(session),stamp).first():null;
  need(row,'Please sign in to your client account.');
  const profile=await getProfile(row),cred=await sql('SELECT totp_enabled FROM credentials WHERE client=?',profile.id).first();
  need(cred&&cred.totp_enabled===1&&profile.phoneVerified===true,'Please complete account security setup before continuing.');
  return profile
 }
 const ready=!!env.DESK_FILES&&/^[a-fA-F0-9]{64}$/.test(env.DESK_FILE_KEY||'');
 function enforcePassword(password,profile){
  const message=passwordProblem(password,profile);need(!message,message)
 }
 async function limit(scope,identifier,max) {
  const key=await digest(scope+':'+identifier+':'+Math.floor(stamp/3600000));
  const row=await sql('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count',key,stamp+3600000).first();
  need(row&&row.count<=max,'Too many requests. Try again later.')
 }
 const ipAddress=request.headers.get('CF-Connecting-IP')||'local';
 const cleanup=()=>expireDeskData(db,stamp);
 const duplicate=()=>json({ok:false,code:'ALREADY_REGISTERED',error:already},409);
 let desktopLocation;

 async function requireTurnstile(){
  if(op!=='desktopVerify'&&typeof challenge==='string'&&/^desktop:[a-f0-9]{32}$/.test(challenge)){
   const purpose=op==='begin'?d.mode:op;
   const row=await sql('DELETE FROM desktop_proofs WHERE token=? AND purpose=? AND expires>? RETURNING position',await digest(challenge.slice(8)),purpose,stamp).first();
   need(row,'Repeat the desktop security check. The code is invalid, expired or already used.');
   desktopLocation=JSON.parse(row.position);
   return
  }
  need(typeof challenge==='string'&&challenge.length>0&&challenge.length<2049,'Please complete verification.');
  const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.DESK_TURNSTILE_SECRET,response:challenge,remoteip:request.headers.get('CF-Connecting-IP')||''})});
  const v=await response.json();need(v.success&&v.hostname==='www.assurintellec.in'&&v.action==='desk','Please retry verification.')
 }
 if(op==='desktopVerify'&&!owner){
  need(['join','login','passwordLogin','passwordResetStart'].includes(d.purpose));
  await requireTurnstile();
  const pin=d.purpose==='join'?position(d,need,stamp):{};
  if(d.purpose==='join')need(cfg.open==='Yes'&&d.consent===true&&d.version===version,'Confirm the current location notice.');
  await prepareStorage(db);
  await limit('desktop',ipAddress,40);
  const code=uid();
  await db.batch([sql('DELETE FROM desktop_proofs WHERE expires<=?',stamp),sql('INSERT INTO desktop_proofs VALUES(?,?,?,?)',await digest(code),d.purpose,JSON.stringify(pin),stamp+180000)]);
  return json({ok:true,code})
 }
 async function startPhone(profile){
  if(profile.policyVersion!==5&&/^(?:in|india|)$/i.test(profile.country||'')){
   profile={...profile,phone:mobile(profile.phone,true)||profile.phone};
  }
  need(/^\d{10,15}$/.test(normalizePhone(env.WA_BUSINESS_PHONE))&&env.DESK_MASTER&&/^[a-f0-9]{64}$/i.test(env.DESK_MASTER),'WhatsApp mobile verification is not configured. Please contact AssurIntellec.');
  need(/^\d{10,15}$/.test(normalizePhone(profile.phone)),'The registered mobile number is missing a valid country code. Contact AssurIntellec to update it.');
  return makePhoneChallenge(profile,env,sql,stamp,digest,uid)
 }
 async function newAuthChallenge(profile,kind,passwordHash){
  await sql('DELETE FROM auth_challenges WHERE expires<=?',stamp).run();
  const token=uid()+uid();
  const result=await sql('INSERT INTO auth_challenges(token,client,kind,secret,expires,created,attempts) SELECT ?,?,?,NULL,?,?,0 WHERE EXISTS (SELECT 1 FROM credentials WHERE client=? AND password_hash=?)',await digest(token),profile.id,kind,stamp+10*60*1000,stamp,profile.id,passwordHash).run();
  need(result.meta.changes===1,'Sign in with your current password.');
  return token
 }
 const authRow=async(token,kind)=>{
  need(typeof token==='string'&&/^[a-f0-9]{64}$/.test(token),'Your verification session has expired. Sign in again.');
  return sql('SELECT * FROM auth_challenges WHERE token=? AND kind=? AND expires>? AND attempts<5',await digest(token),kind,stamp).first()
 };
 if(op==='begin'&&!owner){
  // A reference connects the customer's screen to a private, redacted Worker log.
  const reference=uid().slice(0,12);
  function report(outcome,diagnosis){console.info(JSON.stringify({event:'desk-email',reference,outcome,...diagnosis}))}
  function accepted(outcome){report(outcome);return json({ok:true,reference})}
  let stage='input',step='schema';
  try{
   const mail=email(d.email);need(['join','login'].includes(d.mode));stage='security-check';await requireTurnstile();
   stage='registration-details';
   let profile=null;
   if(d.mode==='join'){
    // A temporary allow-list keeps new registrations restricted during a staged rollout.
    if(env.DESK_PILOT_EMAIL) need(mail===String(env.DESK_PILOT_EMAIL).trim().toLowerCase(),'New accounts are limited to the trial address during setup.');
    need((env.WA_APP_SECRET&&env.WA_WEBHOOK_VERIFY_TOKEN)||(env.ENGAGE_WEBHOOK_SECRET&&env.ENGAGE_PHONE_NUMBER_ID&&normalizePhone(env.WA_BUSINESS_PHONE)==='917600666436'),'Mobile verification is not configured yet.');
    need(cfg.open==='Yes'&&d.consent===true&&d.version===version,'Check the current privacy notice and registration status.');
    need(d.password===d.confirmPassword,'Passwords do not match.');
    need(/^\d{10,15}$/.test(normalizePhone(env.WA_BUSINESS_PHONE)),'WhatsApp mobile verification is not configured yet. Please contact AssurIntellec.');
    profile={};for(const [k,l] of Object.entries({name:95,company:140,phone:30,address:220,city:95,state:90,postal:16,country:75}))profile[k]=text(d[k],l,true);
    profile.phone=mobile(profile.phone,d.phoneFormat!=='international'&&/^(?:india|in)$/i.test(profile.country));
    need(profile.phone,'Enter a valid mobile number with its international country code.');
    Object.assign(profile,position(desktopLocation||d,need,stamp));
    profile.policyVersion=5;
    profile.notice=cfg.notice;profile.consentAt=now();profile.created=profile.consentAt;
   }
   stage='database';
   await prepareStorage(db,d.mode==='join');
   step='expire';
   await cleanup();
   step='rate-limits';
   await limit('join-ip',ipAddress,40);
   await limit('join-mail',mail,6);
   step='account-lookup';
   const existing=await sql('SELECT * FROM accounts WHERE '+mailKey+'=?',mail).first();
   if(profile){
    await limit('join-phone',profile.phone,6);
    if(existing||await sql(conflictSQL,mail,profile.phone).first())return duplicate();
    need(!await sql('SELECT id FROM desk_joins WHERE (email=? OR phone=?) AND expires>?',mail,profile.phone,stamp).first(),inProgress);
    enforcePassword(d.password,{...profile,email:mail});
    stage='password';
    profile.passwordHash=await hashPassword(env,d.password);
    stage='database';
   }
   if(existing&&d.mode==='login'){
    const cred=await sql('SELECT client FROM credentials WHERE client=?',existing.id).first();
    if(cred)need(false,'Use your password and authenticator code to sign in.');
    need(/^\d{10,15}$/.test(normalizePhone(env.WA_BUSINESS_PHONE)),'WhatsApp mobile verification is not configured yet.');
    // An unverified email must never become a lookup for a legacy client's personal details.
    const msg=passwordProblem(d.password,{email:mail});need(!msg,msg);
    const legacy=await getProfile(existing);
    const privateProblem=passwordProblem(d.password,legacy);
    stage='password';
    profile={upgradePasswordHash:await hashPassword(env,d.password),policyVersion:5,privateProblem};
    stage='database';
   }
   if(!profile&&!existing)return accepted('no-upgrade');
   const token=uid()+uid(),code=otp(),hash=await digest(token),proof=await digest(token+code+env.DESK_MASTER);
   const joining=d.mode==='join';
   const phone=profile.phone||'';
   // A parallel request can finish hashing after the first duplicate check.
   step='pending-email';
   const claim=await sql(`INSERT INTO pending(token,email,proof,profile,expires,attempts,sent) SELECT ?,?,?,?,?,0,?
     WHERE ?=0 OR (NOT EXISTS (${conflictSQL}) AND
       NOT EXISTS (SELECT 1 FROM desk_joins WHERE email=? OR phone=?) AND
       NOT EXISTS (SELECT 1 FROM pending WHERE email<>? AND expires>? AND json_extract(nullif(profile,''),'$.phone')=?))
     ON CONFLICT(email) DO UPDATE SET token=excluded.token,proof=excluded.proof,
     profile=excluded.profile,expires=excluded.expires,attempts=0,sent=excluded.sent WHERE pending.sent<=?`,
     hash,mail,proof,JSON.stringify(profile),stamp+900000,stamp,joining?1:0,mail,phone,mail,phone,mail,stamp,phone,stamp-60000).run();
   if(!claim.meta.changes){
    if(joining&&await sql(conflictSQL,mail,phone).first())return duplicate();
    need(false,'Verification is already in progress. Check the latest email or wait before trying again.')
   }
   const requested=['hire','apply'].includes(d.route)?'?form='+d.route:/^[0-6]$/.test(d.division)?'?group='+d.division:'';
   const link=url+requested+'#verify='+token;
   const body='Open this link and enter the six-digit code within 15 minutes.\n\n'+link+'\n\nCode '+code+'\n\nIf you did not request this email, ignore it. Never share the link or code.';
   stage='mail-service';
   const controller=new AbortController();
   const timer=setTimeout(()=>controller.abort(),25000);
   let failure='mail-unreachable';
   try{
    const res=await env.DESK_MAIL.fetch('https://mail.internal/send',{method:'POST',signal:controller.signal,headers:{Authorization:'Bearer '+env.EMAIL_WORKER_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({to:mail,subject:'AssurIntellec | Verify your email',body,html:'<h2>AssurIntellec</h2><p><a href="'+link+'">Verify email and continue</a></p><p>Use this six-digit code within 15 minutes.</p><h1>'+code+'</h1><p>Ignore this message if you did not request it. Never share your code or link.</p>',fromName:'AssurIntellec',replyTo:cfg.reply})});
    failure='mail-http-'+res.status;
    if(res.ok){
     failure='mail-unconfirmed';
     const response=await res.json();
     if(response?.success===true)return accepted('accepted-by-mail-service')
    }
   }catch{
    if(controller.signal.aborted)failure='mail-timeout'
   }finally{clearTimeout(timer)}
   report(failure);
   // A missing confirmation may follow actual SMTP acceptance. Let that link
   // work until its normal expiry or replacement. Never touch a newer request.
   try{
    const failed=/^mail-http-[45]/.test(failure);
    const query=failed?'DELETE FROM pending WHERE token=? AND email=?':'UPDATE pending SET sent=0 WHERE token=? AND email=?';
    await sql(query,hash,mail).run()
   }
   catch{report('cleanup-failed')}
   return json({ok:false,reference,error:'The mail service did not confirm the email. Check your inbox before trying again. If this continues, contact support.'},503)
  }catch(err){
   const reason=err?.safe?'validation':stage;
   const issue=reason==='database'?diagnostic(err):null;
   report(reason==='password'&&!env.DESK_PASSWORD?'password-binding-missing':reason+'-failed',issue?{step,issue}:undefined);
   const messages={
    'security-check':'The security check is unavailable. Refresh and try again.',
    database:issue==='legacy-duplicate'||issue==='unexpected-index'
      ?'New registrations are paused while existing account records are reviewed. Please contact support.'
      :'Registration could not be saved. Please contact support with this reference.',
    password:'Password setup could not finish. Please contact support.',
    'mail-service':'Could not confirm email delivery. Check your inbox before trying again.'
   };
   const error=err?.safe?err.message:messages[reason]||'Could not start email verification. Please contact support.';
   return json({ok:false,reference,error},err?.safe?400:503)
  }
 }
 if(op==='verify'&&!owner){
  const bad='Invalid or expired code. Request a fresh email after five unsuccessful attempts.';
  need(/^[a-f0-9]{64}$/.test(d.token)&&/^\d{6}$/.test(d.code),bad);
  const hash=await digest(d.token),proof=await digest(d.token+d.code+env.DESK_MASTER);
  const row=await sql('UPDATE pending SET attempts=attempts+1 WHERE token=? AND expires>? AND attempts<5 RETURNING *',hash,stamp).first();need(row&&row.proof===proof,bad);
  // Check storage before consuming an otherwise usable email verification.
  await prepareStorage(db,!!row.profile&&!JSON.parse(row.profile).upgradePasswordHash);
  const consumed=await sql('DELETE FROM pending WHERE token=? AND proof=? AND expires>? RETURNING email',hash,proof,stamp).first();need(consumed,bad);
  let phoneChallenge=null;
  if(row.profile){
   const p=JSON.parse(row.profile);
   need(p.policyVersion===5,'This registration link predates the security update. Please start again.');
   if(p.upgradePasswordHash){
    need(!p.privateProblem,p.privateProblem);
    const account=await sql('SELECT * FROM accounts WHERE '+mailKey+'=?',row.email).first();need(account,'Account unavailable.');
    const existingCred=await sql('SELECT client FROM credentials WHERE client=?',account.id).first();need(!existingCred,'This account has already been upgraded.');
    await sql('INSERT INTO credentials(client,password_hash,totp_cipher,totp_enabled,last_step,updated) VALUES(?,?,NULL,0,0,?)',account.id,p.upgradePasswordHash,stamp).run();
    const profile=await getProfile(account);if(!profile.phoneVerified)phoneChallenge=await startPhone(profile)
   }else{
    need(cfg.open==='Yes'&&p.notice===cfg.notice,'Registration changed. Please start again.');
    const passwordHash=p.passwordHash;delete p.passwordHash;
    need(passwordHash&&p.location==='Device'&&p.phone===mobile(p.phone),'Please start registration again.');
    p.verifiedAt=new Date(stamp).toISOString();
    const prefix=minute(stamp);
    const staged=await db.batch([
      sql('DELETE FROM desk_joins WHERE expires<=?',stamp),
      sql(`INSERT OR IGNORE INTO desk_joins(id,email,phone,profile,password_hash,expires)
        SELECT ?||printf('%03d',1+coalesce((SELECT max(CAST(substr(id,?) AS INTEGER)) FROM
          (SELECT id FROM accounts WHERE id LIKE ? UNION ALL SELECT id FROM desk_joins WHERE id LIKE ?)),0)),?,?,?,?,?
        WHERE NOT EXISTS (${conflictSQL}) RETURNING id`,
        prefix,prefix.length+1,prefix+'%',prefix+'%',row.email,p.phone,JSON.stringify(p),passwordHash,stamp+300000,row.email,p.phone)
    ]);
    const id=staged[1].results[0]?.id;
    if(!id&&await sql(conflictSQL,row.email,p.phone).first())return duplicate();
    need(id,inProgress);
    phoneChallenge=await startPhone({...p,id});
   }
  }else{
   const account=await sql('SELECT * FROM accounts WHERE '+mailKey+'=?',row.email).first();need(account,bad);
   const cred=await sql('SELECT client FROM credentials WHERE client=?',account.id).first();need(false,cred?'Use password and authenticator login.':'This account needs a security upgrade. Request a fresh sign-in link and create a password.')
  }
  if(phoneChallenge)return json({ok:true,phoneChallenge,notice:'Email verified. Complete WhatsApp mobile verification to continue.'});
  return json({ok:true,notice:'Verification completed. Please sign in.'})
 }
 if(op==='phoneStatus'&&!owner){
  need(typeof d.pollToken==='string'&&/^[a-f0-9]{64}$/.test(d.pollToken),'Verification session expired.');
  const poll=await sql('SELECT client,expires,verified FROM phone_challenges WHERE poll_hash=?',await digest(d.pollToken)).first();if(!poll)return json({ok:true,verified:false,expired:true});
  const profile=await obtain(poll.client);return json({ok:true,verified:!!poll.verified&&profile?.phoneVerified===true,expired:poll.expires<=stamp})
 }
 if(op==='passwordLogin'&&!owner){
  const mail=email(d.email);need(typeof d.password==='string'&&d.password.length>0&&d.password.length<=128,'Check your password.');await requireTurnstile();
  await limit('login-ip',ipAddress,25);
  await limit('login-mail',mail,8);
  const account=await sql('SELECT * FROM accounts WHERE '+mailKey+'=?',mail).first();const profile=await getProfile(account);const cred=account?await sql('SELECT * FROM credentials WHERE client=?',account.id).first():null;
  const valid=await checkPassword(env,String(d.password||''),cred?.password_hash||'pbkdf2-sha256$600000$00000000000000000000000000000000$'+('0'.repeat(64)));
  if(account&&cred&&!valid)await security(account.id,'password_failed').run();
  need(account&&cred&&valid,'Email or password is incorrect.');
  await prepareStorage(db);
  if(profile.phoneVerified!==true){const phoneChallenge=await startPhone(profile);return json({ok:true,needsPhone:true,phoneChallenge})}
  const kind=cred.totp_enabled===1?'totp':'setup',authToken=await newAuthChallenge(profile,kind,cred.password_hash);
  return json({ok:true,authToken,needsTotp:kind==='totp',needsSetup:kind==='setup',profile:{id:profile.id,name:profile.name,email:profile.email}})
 }
 if(op==='totpStart'&&!owner){
  const row=await authRow(d.authToken,'setup');need(row,'Authenticator setup expired. Sign in again.');
  let secret='';if(row.secret){secret=await decryptTOTP(row.secret,row.client,env)}else{secret=base32Encode(crypto.getRandomValues(new Uint8Array(20)));const cipher=await encryptTOTP(secret,row.client,env);await sql('UPDATE auth_challenges SET secret=? WHERE token=?',cipher,row.token).run()}
  const profile=await obtain(row.client);const otpauth='otpauth://totp/'+encodeURIComponent('AssurIntellec:'+profile.email)+'?secret='+secret+'&issuer=AssurIntellec&algorithm=SHA1&digits=6&period=30';
  return json({ok:true,secret,otpauth,account:profile.email})
 }
 if(op==='totpEnable'&&!owner){
  const row=await authRow(d.authToken,'setup');need(row?.secret,'Authenticator setup expired. Sign in again.');
  const secret=await decryptTOTP(row.secret,row.client,env),step=await verifyTOTP(secret,d.code,0);if(!step){await sql('UPDATE auth_challenges SET attempts=attempts+1 WHERE token=?',row.token).run();const a=await sql('SELECT attempts FROM auth_challenges WHERE token=?',row.token).first();if(!a||a.attempts>=5)await sql('DELETE FROM auth_challenges WHERE token=?',row.token).run();await security(row.client,'setup_failed').run();need(false,'Invalid authenticator code. Start sign-in again after five unsuccessful attempts.')} 
  return completeAuth(row,'enrolled',sql("UPDATE credentials SET totp_cipher=?,totp_enabled=1,last_step=?,updated=? WHERE client=? AND totp_enabled=0 AND EXISTS (SELECT 1 FROM auth_challenges WHERE token=? AND client=? AND expires>? AND attempts<5)",row.secret,step,stamp,row.client,row.token,row.client,Date.now()));
 }
 if(op==='totpVerify'&&!owner){
  const row=await authRow(d.authToken,'totp');need(row,'Authenticator challenge expired. Sign in again.');
  const cred=await sql('SELECT * FROM credentials WHERE client=? AND totp_enabled=1',row.client).first();need(cred?.totp_cipher,'Authenticator is not configured.');
  const secret=await decryptTOTP(cred.totp_cipher,row.client,env),step=await verifyTOTP(secret,d.code,cred.last_step);if(!step){await sql('UPDATE auth_challenges SET attempts=attempts+1 WHERE token=?',row.token).run();const a=await sql('SELECT attempts FROM auth_challenges WHERE token=?',row.token).first();if(!a||a.attempts>=5)await sql('DELETE FROM auth_challenges WHERE token=?',row.token).run();await security(row.client,'totp_failed').run();need(false,'Invalid authenticator code. Try again or use a recovery code.')}
  return completeAuth(row,'login',sql("UPDATE credentials SET last_step=?,updated=? WHERE client=? AND last_step<? AND EXISTS (SELECT 1 FROM auth_challenges WHERE token=? AND client=? AND expires>? AND attempts<5)",step,stamp,row.client,step,row.token,row.client,Date.now()));
 }
 if(op==='recoveryVerify'&&!owner){
  const row=await authRow(d.authToken,'totp');need(row,'Authenticator challenge expired. Sign in again.');
  const code=String(d.code||'').toUpperCase().replace(/\s/g,'');need(/^[A-F0-9]{4}(-[A-F0-9]{4}){3}$/.test(code),'Enter one of your unused recovery codes.');
  const codeHash=await digest('RECOVERY:'+row.client+':'+code),saved=await sql('SELECT client FROM recovery_codes WHERE client=? AND code_hash=?',row.client,codeHash).first();
  if(!saved){await sql('UPDATE auth_challenges SET attempts=attempts+1 WHERE token=?',row.token).run();const a=await sql('SELECT attempts FROM auth_challenges WHERE token=?',row.token).first();if(!a||a.attempts>=5)await sql('DELETE FROM auth_challenges WHERE token=?',row.token).run();await security(row.client,'recovery_failed').run();need(false,'Recovery code invalid or already used.')}
  return completeAuth(row,'recovery_login',sql("DELETE FROM recovery_codes WHERE client=? AND code_hash=? AND EXISTS (SELECT 1 FROM auth_challenges WHERE token=? AND client=? AND expires>? AND attempts<5)",row.client,codeHash,row.token,row.client,Date.now()));
 }
 if(op==='passwordResetStart'&&!owner){
  await requireTurnstile();const mail=email(d.email);
  await limit('reset-ip',ipAddress,15);
  await limit('reset-mail',mail,4);
  const account=await sql('SELECT * FROM accounts WHERE '+mailKey+'=?',mail).first();
  const cred=account?await sql('SELECT client FROM credentials WHERE client=?',account.id).first():null;
  if(account&&cred){const token=uid()+uid();await db.batch([sql('DELETE FROM password_resets WHERE client=?',account.id),sql('INSERT INTO password_resets VALUES(?,?,?)',await digest(token),account.id,stamp+20*60*1000)]);const link=url+'#reset='+token;await env.DESK_MAIL.fetch('https://mail.internal/send',{method:'POST',headers:{Authorization:'Bearer '+env.EMAIL_WORKER_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({to:mail,subject:'AssurIntellec | Password reset',body:'Use this one-time link within 20 minutes:\n'+link+'\nIf you did not request this, ignore this email.',html:'<h2>AssurIntellec password reset</h2><p><a href="'+link+'">Reset password</a></p><p>This link expires in 20 minutes and can only be used once.</p>',fromName:'AssurIntellec',replyTo:cfg.reply})})}
  return json({ok:true,notice:'If the account exists, a password reset email has been sent.'})
 }
 if(op==='passwordResetFinish'&&!owner){
  need(/^[a-f0-9]{64}$/.test(d.token)&&typeof d.password==='string'&&d.password.length>=15&&d.password.length<=128,'Use a password of at least 15 characters.');
  const row=await sql('SELECT * FROM password_resets WHERE token=? AND expires>? ',await digest(d.token),stamp).first();need(row,'Password reset link is invalid or expired.');
  const stored=await obtain(row.client);need(stored,'The reset link is no longer valid.');
  enforcePassword(d.password,stored);
  const previous=await sql('SELECT password_hash FROM credentials WHERE client=?',row.client).first();
  need(previous,'The reset link is no longer valid.');
  need(!await checkPassword(env,d.password,previous.password_hash),'Choose a password different from your current password.');
  const hash=await hashPassword(env,d.password);
  const tokenHash=await digest(d.token);
  const guard=' AND EXISTS (SELECT 1 FROM password_resets WHERE token=? AND expires>?)';
  await prepareStorage(db);
  const resetTime=Date.now();
  const applied=await db.batch([
   sql('UPDATE credentials SET password_hash=?,updated=? WHERE client=?'+guard,hash,stamp,row.client,tokenHash,resetTime),
   ...['desk_live','sessions','auth_challenges'].map(t=>sql('DELETE FROM '+t+' WHERE client=?'+guard,row.client,tokenHash,resetTime)),
   sql('DELETE FROM password_resets WHERE token=? AND expires>?',tokenHash,resetTime),
   sql("INSERT INTO events(kind,item) SELECT 'account-security',? WHERE changes()=1",JSON.stringify({client:row.client,event:'password_reset',at:now()}))
  ]);
  need(applied[0].meta.changes===1,'Password reset link is invalid or expired.');
  return result({notice:'Password updated. Sign in with your new password and authenticator.'})
 }
 if(op==='shareLocation'&&!owner){
   const profile=await current(),key=await digest(session);
   if(d.stop===true){
    await sql('DELETE FROM desk_live WHERE session=?',key).run();return json({ok:true})
   }
   need(d.consent===true,'Confirm live sharing.');
   const fix=position(d,need,stamp,45000);
   await limit('live',profile.id,300);
   const saved=await sql(`INSERT INTO desk_live SELECT ?,?,?,? WHERE EXISTS
     (SELECT 1 FROM sessions WHERE token=? AND expires>?)
     ON CONFLICT(client) DO UPDATE SET position=excluded.position,session=excluded.session,expires=excluded.expires`,
     profile.id,key,JSON.stringify(fix),stamp+60000,key,stamp).run();
   need(saved.meta.changes===1,'Your session has expired.');
   return json({ok:true})
 }
 if(op==='logoutAll'&&!owner){
   const profile=await current();
   await db.batch([sql('DELETE FROM desk_live WHERE client=?',profile.id),sql('DELETE FROM sessions WHERE client=?',profile.id),sql('DELETE FROM auth_challenges WHERE client=?',profile.id),security(profile.id,'logout_all')]);
   return result({})
 }
 if(op==='logout'&&!owner){if(session){
    await sql('DELETE FROM desk_live WHERE session=?',await digest(session)).run();
    const ended=await sql('DELETE FROM sessions WHERE token=? RETURNING client,expires',await digest(session)).first();
    if(ended&&ended.expires>stamp)await security(ended.client,'logout').run()
   }return result({})}
 const reply73=await portal73(o,current,obtain);if(reply73)return reply73;
 if(['consult','apply','hire'].includes(op)&&!owner)return {user:await current()};
 if(op==='sessionStatus'&&!owner)return json({ok:true,client:(await current()).id});
 if(op==='me'&&!owner){
  const profile=await current(),papers=(await sql('SELECT data FROM papers WHERE client=? ORDER BY rowid DESC',profile.id).all()).results.map(r=>JSON.parse(r.data)).filter(r=>r.status!=='Removed');
  const requests=(await sql("SELECT id,json_extract(data,'$.service') AS service,json_extract(data,'$.created') AS created FROM requests WHERE json_extract(data,'$.clientId')=? ORDER BY rowid DESC LIMIT 100",profile.id).all()).results;
  const {expires}=await sql('SELECT expires FROM sessions WHERE token=?',await digest(session)).first();
  return json({ok:true,profile,papers,requests,...await home73(sql,profile.id),sessionExpires:expires,storage:ready,paused:env.DESK_UPLOAD_PAUSE==='ON',ids:cfg.ids==='Yes'})
 }
 if(!['publishFile73','assign','upload','download','removeFile'].includes(op))return null;
 need(ready,'Document storage is unavailable. Contact the administrator.');
 const aid=owner?null:await current();
 let item=null;
 if(op!=='publishFile73'&&op!=='assign'&&!(op==='upload'&&['Document','Masked Aadhaar','ID card'].includes(d.kind))){
  const row=await sql('SELECT data,client FROM papers WHERE id=?',text(d.id,80,true)).first();
  need(row,'File unavailable.');item=JSON.parse(row.data);
  need(item.id===d.id&&row.client===item.clientId&&item.status!=='Removed'&&(owner||item.clientId===aid.id),'File unavailable.')
 }
 if(op==='download'){
  return json({ok:true,bytes:base73(await readFile73(o,item)),ext:item.ext})
 }
 if(op==='removeFile'){
  need(owner||['Document','Return','Masked Aadhaar','ID card'].includes(item.kind),'Only the office may withdraw this document.');
  need(item.kind!=='CV','Use the retention procedure for linked CVs.');
  item.status='Removed';item.removed=now();
  const changes=await db.batch([sql("UPDATE papers SET data=? WHERE id=? AND json_extract(data,'$.status')!='Removed'",JSON.stringify(item),item.id),event('paper',item)]);
  if(changes[0].meta.changes){
   await env.DESK_FILES.delete('private/'+item.id);
   await release73(sql,Number(item.size)+28)
  }
  return json({ok:true})
 }
 const m={id:uid(),created:now(),status:'Available',name:'',kind:'',limit:'1',types:'pdf,jpg,png'};
 let profile;
 if(op==='publishFile73'){
  need(owner&&['Invoice','Quotation','Payment receipt','Office document'].includes(d.kind),'Choose a publication type.');
  profile=await obtain(d.clientId);need(profile,'Verify the account first.');
  m.kind=d.kind;m.name=text(d.name,90,true);m.limit='10';m.types='pdf';
  need(/^[a-f0-9]{32}$/.test(d.id),'Invalid document reference.');m.id=d.id;
  need(!(await sql('SELECT id FROM papers WHERE id=?',m.id).first()),'This file has already been published.');
 }else if(op==='assign'){
  need(owner&&/^[a-f0-9]{32}$/.test(d.id));profile=await obtain(d.clientId);need(profile,'Verify the account first.');
  m.id=d.id;m.name=text(d.name,90,true);m.kind='Form';m.types=text(d.types,50,true);m.limit=text(d.limit,3,true);
  need(m.types.split(',').every(t=>files.includes(t))&&/^([1-9]|10)$/.test(m.limit));
  need(!(await sql('SELECT id FROM papers WHERE id=?',m.id).first()),'This form was already issued. Sync the desk.');
 }else{
  need(!owner&&d.consent===true,'Confirm the file belongs to you.');
  profile=aid;
  const policy=await policy73(sql,aid.id);
  need(!policy.blocked,'Uploads are disabled for this account. Contact the office.');
  if(item){
   need(item.kind==='Form');m.parent=item.id;m.name=item.name;m.kind='Return';m.limit=item.limit;m.types=item.types
  }else if(d.kind==='Document'){
   need(policy.enabled,'Ask the office to enable document uploads first.');
   m.kind='Document';m.name=text(d.name,120,true);m.limit=String(policy.mb)
  }else{need(cfg.ids==='Yes');m.kind=d.kind;m.name=m.kind}
  if(policy.enabled)m.limit=String(Math.min(policy.mb,+m.limit));
  const count=await sql("SELECT COUNT(*) AS n FROM papers WHERE client=? AND kind IN ('Document','Return','Masked Aadhaar','ID card') AND json_extract(data,'$.status')!='Removed'",profile.id).first();
  need(count.n<50,'Contact the office to review your existing uploads first.')
 }
 m.clientId=profile.id;m.ext=text(d.ext,5,true);
 const cap=m.kind==='Form'?10:Number(m.limit);
 need((m.kind==='Form'?['pdf']:m.types.split(',')).includes(m.ext)&&typeof d.bytes==='string'&&d.bytes.length<=Math.ceil(cap*MB/3)*4,'Check file type and size.');
 const b=bytes73(d.bytes);
 need(b.length>8&&b.length<=cap*MB&&fileType(b)===m.ext,'Check the file contents, format or size.');
 m.size=String(b.length);
 await put73(o,m,b);
 if(op==='publishFile73')return json({ok:true,id:m.id});
 const out=m.kind==='Form';
 try{await deliver({id:'file_'+m.id,ref:m.clientId,contact:out?profile.email:cfg.owner,subject:out?'AssurIntellec | New form available':'Client upload received · '+m.clientId,body:out?'Your personalised form is ready. Sign in and open My documents to download it.\n'+url:'A new upload is available in the client profile. Review it in Consulting Desk.'},'owner')}catch{}
 return json({ok:true,id:m.id})
}

// Meta WhatsApp Cloud API webhook for customer-initiated mobile verification.
export async function handleWhatsAppWebhook(request,env){
 const url=new URL(request.url);
 if(request.method==='GET'){
  const mode=url.searchParams.get('hub.mode'),token=url.searchParams.get('hub.verify_token'),challenge=url.searchParams.get('hub.challenge');
  if(mode==='subscribe'&&token&&token===env.WA_WEBHOOK_VERIFY_TOKEN&&challenge)return new Response(challenge,{status:200,headers:{'content-type':'text/plain','cache-control':'no-store'}});
  return new Response('Forbidden',{status:403});
 }
 if(request.method!=='POST')return new Response('Method not allowed',{status:405});
 if(!env.DESK_DB||!env.DESK_MASTER||!/^[a-f0-9]{64}$/i.test(env.DESK_MASTER)||!env.WA_APP_SECRET)return new Response('Webhook unavailable',{status:503});
 const raw=await request.text();if(raw.length>1024*1024)return new Response('Payload too large',{status:413});
 const signature=request.headers.get('x-hub-signature-256')||'';
 const key=await crypto.subtle.importKey('raw',encode.encode(env.WA_APP_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,encode.encode(raw)));
 const expected='sha256='+HEX(mac);if(!safeEqual(signature,expected))return new Response('Invalid signature',{status:401});
 let payload;try{payload=JSON.parse(raw)}catch{return new Response('Invalid JSON',{status:400})}
 const db=env.DESK_DB,sql=(s,...args)=>db.prepare(s).bind(...args),digest=async s=>HEX(new Uint8Array(await crypto.subtle.digest('SHA-256',encode.encode(s))));
 const messages=[];
 for(const entry of payload.entry||[])for(const change of entry.changes||[]){
  const receiver=normalizePhone(change.value?.metadata?.display_phone_number);
  if(change.field!=='messages'||!receiver||receiver!==normalizePhone(env.WA_BUSINESS_PHONE))continue;
  for(const msg of change.value?.messages||[])messages.push(msg)
 }
 for(const msg of messages){
  if(msg.type!=='text'||!msg.from||typeof msg.text?.body!=='string')continue;
  const match=msg.text.body.trim().match(/^VERIFY\s+([A-F0-9]{16})$/i);if(!match)continue;
  const from=String(msg.from).replace(/\D/g,'');if(!/^\d{10,15}$/.test(from))continue;
  const bucket=await digest('WA-SENDER:'+from+Math.floor(Date.now()/60000));
  const rate=await sql('INSERT INTO limits(bucket,count,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1,expires=excluded.expires RETURNING count',bucket,Date.now()+120000).first();
  if(!rate||rate.count>30)continue;
  const codeHash=await digest('WA:'+match[1].toUpperCase()+env.DESK_MASTER);
  const activated=await confirmMobile(env,from,codeHash);
  await notifyActivation(env,activated);
 }
 return new Response('EVENT_RECEIVED',{status:200,headers:{'content-type':'text/plain','cache-control':'no-store'}})
}
