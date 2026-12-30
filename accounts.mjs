// Version 4. Client authentication, mobile challenge and document access stay on the same origin.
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
 'CREATE TABLE IF NOT EXISTS recovery_codes(client TEXT NOT NULL,code_hash TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(client,code_hash))'
];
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
async function verifyTurnstile(challenge,env,need){
 need(typeof challenge==='string'&&challenge.length>0&&challenge.length<2049,'Please complete verification.');
 const v=await (await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.DESK_TURNSTILE_SECRET,response:challenge})})).json();
 need(v.success&&v.hostname==='www.assurintellec.in'&&v.action==='desk','Please retry verification.')
}
export async function accounts(o){
 const {op,d,env,request,owner,cfg,sql,db,event,need,text,email,digest,uid,json,version,challenge,now,url,deliver}=o;
 const stamp=Date.now(),session=(request.headers.get('cookie')||'').match(/(?:^|;\s*)__Host-desk=([a-f0-9]{64})(?:;|$)/)?.[1]||'';
 function result(body,token='',age=0){
  const r=json({ok:true,...body});
  r.headers.set('Set-Cookie','__Host-desk='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age);
  return r
 }
 const getProfile=async row=>row?{...JSON.parse(row.data),id:row.id,email:row.email}:null;
 const obtain=async id=>getProfile(await sql('SELECT * FROM accounts WHERE id=?',id).first());
 // Only fixed event categories and a client reference go to the desktop.
 const security=(client,action)=>event('account-security',{client,event:action,at:now()});
 async function createSession(profile,extra={}){
  const key=uid()+uid();
  const action=extra.recoveryUsed?'recovery_login':extra.recoveryCodes?'enrolled':'login';
  await db.batch([sql('INSERT INTO sessions VALUES(?,?,?)',await digest(key),profile.id,stamp+4*3600000),security(profile.id,action)]);
  return result({profile,...extra},key,14400)
 }
 async function issueRecoveryCodes(client){
  await sql('DELETE FROM recovery_codes WHERE client=?',client).run();
  const codes=Array.from({length:10},()=>{const x=uid().slice(0,16).toUpperCase();return x.match(/.{4}/g).join('-')});
  const writes=[];for(const code of codes)writes.push(sql('INSERT INTO recovery_codes(client,code_hash,created) VALUES(?,?,?)',client,await digest('RECOVERY:'+client+':'+code),stamp));
  if(writes.length)await db.batch(writes);return codes
 }
 async function current(){
  const row=session?await sql('SELECT a.* FROM sessions s JOIN accounts a ON a.id=s.client WHERE s.token=? AND s.expires>?',await digest(session),stamp).first():null;
  need(row,'Please sign in to your client account.');
  const profile=await getProfile(row),cred=await sql('SELECT totp_enabled FROM credentials WHERE client=?',profile.id).first();
  need(cred&&cred.totp_enabled===1&&profile.phoneVerified===true,'Please complete account security setup before continuing.');
  return profile
 }
 const ready=!!env.DESK_FILES&&/^[a-fA-F0-9]{64}$/.test(env.DESK_FILE_KEY||'');
 const verifiedPhone=async id=>{const p=await obtain(id);return p?.phoneVerified===true};
 async function requireTurnstile(){
  need(typeof challenge==='string'&&challenge.length>0&&challenge.length<2049,'Please complete verification.');
  const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.DESK_TURNSTILE_SECRET,response:challenge,remoteip:request.headers.get('CF-Connecting-IP')||''})});
  const v=await response.json();need(v.success&&v.hostname==='www.assurintellec.in'&&v.action==='desk','Please retry verification.')
 }
 async function startPhone(profile){
  need(/^\d{10,15}$/.test(normalizePhone(env.WA_BUSINESS_PHONE))&&env.DESK_MASTER&&/^[a-f0-9]{64}$/i.test(env.DESK_MASTER),'WhatsApp mobile verification is not configured. Please contact AssurIntellec.');
  need(/^\d{10,15}$/.test(normalizePhone(profile.phone)),'The registered mobile number is missing a valid country code. Contact AssurIntellec to update it.');
  return makePhoneChallenge(profile,env,sql,stamp,digest,uid)
 }
 async function newAuthChallenge(profile,kind){
  await sql('DELETE FROM auth_challenges WHERE expires<=?',stamp).run();
  const token=uid()+uid();await sql('INSERT INTO auth_challenges(token,client,kind,secret,expires,created,attempts) VALUES(?,?,?,NULL,?,?,0)',await digest(token),profile.id,kind,stamp+10*60*1000,stamp).run();
  return token
 }
 const authRow=async(token,kind)=>{
  need(typeof token==='string'&&/^[a-f0-9]{64}$/.test(token),'Your verification session has expired. Sign in again.');
  return sql('SELECT * FROM auth_challenges WHERE token=? AND kind=? AND expires>? AND attempts<5',await digest(token),kind,stamp).first()
 };
 if(op==='begin'&&!owner){
  // A reference connects the customer's screen to a private, redacted Worker log.
  const reference=uid().slice(0,12);
  function report(outcome){console.info(JSON.stringify({event:'desk-email',reference,outcome}))}
  function accepted(outcome){report(outcome);return json({ok:true,reference})}
  let stage='input';
  try{
   const mail=email(d.email);need(['join','login'].includes(d.mode));stage='security-check';await requireTurnstile();
   stage='registration-details';
   let profile=null;
   if(d.mode==='join'){
    // A temporary allow-list keeps new registrations restricted during a staged rollout.
    if(env.DESK_PILOT_EMAIL) need(mail===String(env.DESK_PILOT_EMAIL).trim().toLowerCase(),'New accounts are limited to the trial address during setup.');
    need(env.WA_APP_SECRET&&env.WA_WEBHOOK_VERIFY_TOKEN,'Mobile verification is not configured yet.');
    need(cfg.open==='Yes'&&d.consent===true&&d.version===version,'Check the current privacy notice and registration status.');
    need(typeof d.password==='string'&&d.password.length>=15&&d.password.length<=128&&d.password===d.confirmPassword,'Use a password of at least 15 characters and confirm it.');
    need(/^\d{10,15}$/.test(normalizePhone(env.WA_BUSINESS_PHONE)),'WhatsApp mobile verification is not configured yet. Please contact AssurIntellec.');
    profile={};for(const [k,l] of Object.entries({name:95,company:140,phone:30,address:220,city:95,state:90,postal:16,country:75}))profile[k]=text(d[k],l,true);
    need(/^\+?[\d ()-]{8,24}$/.test(profile.phone)&&/^\d{10,15}$/.test(profile.phone.replace(/\D/g,'')),'Enter a mobile number with country code.');
    for(const [k,max] of [['lat',90],['lng',180]]){const n=text(d[k],18,true);need(/^-?\d+(\.\d+)?$/.test(n)&&Math.abs(+n)<=max,'Check current coordinates.');profile[k]=Number(n).toFixed(6)}
    profile.location=d.location==='Device'?'Device':'Manual';profile.notice=cfg.notice;profile.consentAt=now();profile.created=profile.consentAt;
   }
   stage='database';
   const cleanup=()=>db.batch(['pending','sessions','limits','auth_challenges','phone_challenges'].map(t=>sql('DELETE FROM '+t+' WHERE expires<=?',stamp)));
   try{await cleanup()}catch(err){
    // Older installations may have settings but no v4 authentication tables.
    if(!/no such table: (?:main[.])?(?:pending|sessions|limits|auth_challenges|phone_challenges)\b/i.test(String(err?.message)))throw err;
    await db.batch(tables.map(statement=>sql(statement)));
    await cleanup()
   }
   const ip=await digest((request.headers.get('CF-Connecting-IP')||'local')+Math.floor(stamp/3600000));
   for(const [key,max] of [[ip,40],[await digest(mail+Math.floor(stamp/3600000)),6]]){
    const count=await sql('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1,expires=excluded.expires RETURNING count',key,stamp+3600000).first();need(count.count<=max,'Too many requests. Try again later.')
   }
   // Keep an identical public response for existing addresses and fresh signups.
   if(profile){
    stage='password';
    profile.passwordHash=await hashPassword(env,d.password);
    stage='database'
   }
   const existing=await sql('SELECT id FROM accounts WHERE email=?',mail).first();
   if(existing&&d.mode==='join')return accepted('sign-in-instead');
   if(existing&&d.mode==='login'){
    const cred=await sql('SELECT client FROM credentials WHERE client=?',existing.id).first();
    if(cred)need(false,'Use your password and authenticator code to sign in.');
    need(/^\d{10,15}$/.test(normalizePhone(env.WA_BUSINESS_PHONE)),'WhatsApp mobile verification is not configured yet. Please contact AssurIntellec.');
    need(typeof d.password==='string'&&d.password.length>=15&&d.password.length<=128,'For account security upgrade, enter a new password of at least 15 characters.')
    stage='password';
    profile={upgradePasswordHash:await hashPassword(env,d.password)};
    stage='database';
   }
   if(!profile&&!existing)return accepted('no-upgrade');
   const token=uid()+uid(),code=otp(),hash=await digest(token),proof=await digest(token+code+env.DESK_MASTER);
   const claim=await sql('INSERT INTO pending VALUES(?,?,?,?,?,0,?) ON CONFLICT(email) DO UPDATE SET token=excluded.token,proof=excluded.proof,profile=excluded.profile,expires=excluded.expires,attempts=0,sent=excluded.sent WHERE pending.sent<=?',hash,mail,proof,profile?JSON.stringify(profile):'',stamp+900000,stamp,stamp-60000).run();
   if(!claim.meta.changes)return accepted('cooldown');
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
   report(reason==='password'&&!env.DESK_PASSWORD?'password-binding-missing':reason+'-failed');
   const messages={
    'security-check':'The security check is unavailable. Refresh and try again.',
    database:'Registration storage is unavailable. Please contact support.',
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
  const consumed=await sql('DELETE FROM pending WHERE token=? AND proof=? AND expires>? RETURNING email',hash,proof,stamp).first();need(consumed,bad);
  let welcome=false,phoneChallenge=null;
  if(row.profile){
   const p=JSON.parse(row.profile);
   if(p.upgradePasswordHash){
    const account=await sql('SELECT * FROM accounts WHERE email=?',row.email).first();need(account,'Account unavailable.');
    const existingCred=await sql('SELECT client FROM credentials WHERE client=?',account.id).first();need(!existingCred,'This account has already been upgraded.');
    await sql('INSERT INTO credentials(client,password_hash,totp_cipher,totp_enabled,last_step,updated) VALUES(?,?,NULL,0,0,?)',account.id,p.upgradePasswordHash,stamp).run();
    const profile=await getProfile(account);phoneChallenge=await startPhone(profile)
   }else{
    need(cfg.open==='Yes'&&p.notice===cfg.notice,'Registration changed. Please start again.');
    const passwordHash=p.passwordHash;delete p.passwordHash;p.verifiedAt=new Date(stamp).toISOString();p.created=p.verifiedAt;p.phoneVerified=false;
    const prefix=minute(stamp);
    const made=await sql("INSERT OR IGNORE INTO accounts(id,email,data) SELECT ?||printf('%03d',COUNT(*)+1),?,? FROM accounts WHERE id LIKE ?",prefix,row.email,JSON.stringify(p),prefix+'%').run();
    welcome=!!made.meta.changes;const account=await sql('SELECT * FROM accounts WHERE email=?',row.email).first();need(account,'Registration could not be completed.');
    if(welcome){await sql('INSERT INTO credentials(client,password_hash,totp_cipher,totp_enabled,last_step,updated) VALUES(?,?,NULL,0,0,?)',account.id,passwordHash,stamp).run();await event('account',await getProfile(account)).run()}
    const profile=await getProfile(account);phoneChallenge=await startPhone(profile);
    if(welcome){const ref=profile.id;await Promise.all([deliver({id:ref+'-new',ref,contact:cfg.owner,subject:'Client email verified · '+ref,body:profile.name+'\n'+profile.company+'\n'+profile.email+'\n'+profile.phone+'\nReview this account in Clients.'},'owner'),deliver({id:ref+'-welcome',ref,contact:profile.email,subject:'AssurIntellec | Email verified – finish mobile verification',body:'Your email is verified. Finish mobile verification by sending the code on WhatsApp from your registered number.\n'+url},'owner')])}
   }
  }else{
   const account=await sql('SELECT * FROM accounts WHERE email=?',row.email).first();need(account,bad);
   const cred=await sql('SELECT client FROM credentials WHERE client=?',account.id).first();need(false,cred?'Use password and authenticator login.':'This account needs a security upgrade. Request a fresh sign-in link and create a password.')
  }
  if(phoneChallenge)return json({ok:true,phoneChallenge,notice:'Email verified. Complete WhatsApp mobile verification to continue.'});
  return json({ok:true,notice:'Verification completed. Please sign in.'})
 }
 if(op==='phoneStatus'&&!owner){
  need(typeof d.pollToken==='string'&&/^[a-f0-9]{64}$/.test(d.pollToken),'Verification session expired.');
  const poll=await sql('SELECT client,expires,verified FROM phone_challenges WHERE poll_hash=?',await digest(d.pollToken)).first();need(poll,'Verification session expired.');
  const profile=await obtain(poll.client);return json({ok:true,verified:!!poll.verified&&profile?.phoneVerified===true,expired:poll.expires<=stamp})
 }
 if(op==='passwordLogin'&&!owner){
  const mail=email(d.email);need(typeof d.password==='string'&&d.password.length<=128,'Check your password.');await requireTurnstile();
  const ip=await digest((request.headers.get('CF-Connecting-IP')||'local')+Math.floor(stamp/3600000));
  for(const [key,max] of [[ip,25],[await digest(mail+Math.floor(stamp/3600000)),8]]){const count=await sql('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1,expires=excluded.expires RETURNING count',key,stamp+3600000).first();need(count.count<=max,'Too many sign-in attempts. Try again later.')}
  const account=await sql('SELECT * FROM accounts WHERE email=?',mail).first();const profile=await getProfile(account);const cred=account?await sql('SELECT * FROM credentials WHERE client=?',account.id).first():null;
  const valid=await checkPassword(env,String(d.password||''),cred?.password_hash||'pbkdf2-sha256$600000$00000000000000000000000000000000$'+('0'.repeat(64)));
  if(account&&cred&&!valid)await security(account.id,'password_failed').run();
  need(account&&cred&&valid,'Email or password is incorrect.');
  if(profile.phoneVerified!==true){const phoneChallenge=await startPhone(profile);return json({ok:true,needsPhone:true,phoneChallenge})}
  const kind=cred.totp_enabled===1?'totp':'setup',authToken=await newAuthChallenge(profile,kind);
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
  const applied=await sql("UPDATE credentials SET totp_cipher=?,totp_enabled=1,last_step=?,updated=? WHERE client=? AND totp_enabled=0 AND EXISTS (SELECT 1 FROM auth_challenges WHERE token=? AND client=? AND expires>? AND attempts<5)",row.secret,step,stamp,row.client,row.token,row.client,Date.now()).run();
  need(applied.meta.changes===1,'Authenticator setup expired. Sign in again.');await sql('DELETE FROM auth_challenges WHERE token=?',row.token).run();const codes=await issueRecoveryCodes(row.client);return await createSession(await obtain(row.client),{recoveryCodes:codes})
 }
 if(op==='totpVerify'&&!owner){
  const row=await authRow(d.authToken,'totp');need(row,'Authenticator challenge expired. Sign in again.');
  const cred=await sql('SELECT * FROM credentials WHERE client=? AND totp_enabled=1',row.client).first();need(cred?.totp_cipher,'Authenticator is not configured.');
  const secret=await decryptTOTP(cred.totp_cipher,row.client,env),step=await verifyTOTP(secret,d.code,cred.last_step);if(!step){await sql('UPDATE auth_challenges SET attempts=attempts+1 WHERE token=?',row.token).run();const a=await sql('SELECT attempts FROM auth_challenges WHERE token=?',row.token).first();if(!a||a.attempts>=5)await sql('DELETE FROM auth_challenges WHERE token=?',row.token).run();await security(row.client,'totp_failed').run();need(false,'Invalid authenticator code. Try again or use a recovery code.')}
  const applied=await sql("UPDATE credentials SET last_step=?,updated=? WHERE client=? AND last_step<? AND EXISTS (SELECT 1 FROM auth_challenges WHERE token=? AND client=? AND expires>? AND attempts<5)",step,stamp,row.client,step,row.token,row.client,Date.now()).run();
  need(applied.meta.changes===1,'Use a fresh authenticator code.');await sql('DELETE FROM auth_challenges WHERE token=?',row.token).run();return await createSession(await obtain(row.client))
 }
 if(op==='recoveryVerify'&&!owner){
  const row=await authRow(d.authToken,'totp');need(row,'Authenticator challenge expired. Sign in again.');
  const code=String(d.code||'').toUpperCase().replace(/\s/g,'');need(/^[A-F0-9]{4}(-[A-F0-9]{4}){3}$/.test(code),'Enter one of your unused recovery codes.');
  const codeHash=await digest('RECOVERY:'+row.client+':'+code),saved=await sql('SELECT client FROM recovery_codes WHERE client=? AND code_hash=?',row.client,codeHash).first();
  if(!saved){await sql('UPDATE auth_challenges SET attempts=attempts+1 WHERE token=?',row.token).run();const a=await sql('SELECT attempts FROM auth_challenges WHERE token=?',row.token).first();if(!a||a.attempts>=5)await sql('DELETE FROM auth_challenges WHERE token=?',row.token).run();await security(row.client,'recovery_failed').run();need(false,'Recovery code invalid or already used.')}
  const used=await sql("DELETE FROM recovery_codes WHERE client=? AND code_hash=? AND EXISTS (SELECT 1 FROM auth_challenges WHERE token=? AND client=? AND expires>? AND attempts<5)",row.client,codeHash,row.token,row.client,Date.now()).run();
  need(used.meta.changes===1,'Recovery code invalid or already used.');await sql('DELETE FROM auth_challenges WHERE token=?',row.token).run();return await createSession(await obtain(row.client),{recoveryUsed:true})
 }
 if(op==='passwordResetStart'&&!owner){
  await requireTurnstile();const mail=email(d.email),account=await sql('SELECT * FROM accounts WHERE email=?',mail).first();
  const cred=account?await sql('SELECT client FROM credentials WHERE client=?',account.id).first():null;
  if(account&&cred){const token=uid()+uid();await sql('DELETE FROM password_resets WHERE client=?',account.id).run();await sql('INSERT INTO password_resets VALUES(?,?,?)',await digest(token),account.id,stamp+20*60*1000).run();const link=url+'#reset='+token;await env.DESK_MAIL.fetch('https://mail.internal/send',{method:'POST',headers:{Authorization:'Bearer '+env.EMAIL_WORKER_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({to:mail,subject:'AssurIntellec | Password reset',body:'Use this one-time link within 20 minutes:\n'+link+'\nIf you did not request this, ignore this email.',html:'<h2>AssurIntellec password reset</h2><p><a href="'+link+'">Reset password</a></p><p>This link expires in 20 minutes and can only be used once.</p>',fromName:'AssurIntellec',replyTo:cfg.reply})})}
  return json({ok:true,notice:'If the account exists, a password reset email has been sent.'})
 }
 if(op==='passwordResetFinish'&&!owner){
  need(/^[a-f0-9]{64}$/.test(d.token)&&typeof d.password==='string'&&d.password.length>=15&&d.password.length<=128,'Use a password of at least 15 characters.');
  const row=await sql('SELECT * FROM password_resets WHERE token=? AND expires>? ',await digest(d.token),stamp).first();need(row,'Password reset link is invalid or expired.');
  const hash=await hashPassword(env,d.password);
  const consumed=await sql('DELETE FROM password_resets WHERE token=? AND expires>?',await digest(d.token),Date.now()).run();
  need(consumed.meta.changes===1,'Password reset link is invalid or expired.');
  await db.batch([sql('UPDATE credentials SET password_hash=?,updated=? WHERE client=?',hash,stamp,row.client),sql('DELETE FROM sessions WHERE client=?',row.client),sql('DELETE FROM auth_challenges WHERE client=?',row.client),security(row.client,'password_reset')]);return json({ok:true,notice:'Password updated. Sign in with your new password and authenticator.'})
 }
 if(op==='logout'&&!owner){if(session){
    const ended=await sql('DELETE FROM sessions WHERE token=? RETURNING client,expires',await digest(session)).first();
    if(ended&&ended.expires>stamp)await security(ended.client,'logout').run()
   }return result({})}
 if(['consult','apply','hire'].includes(op)&&!owner)return {user:await current()};
 if(op==='me'&&!owner){
  const profile=await current(),papers=(await sql('SELECT data FROM papers WHERE client=? ORDER BY rowid DESC',profile.id).all()).results.map(r=>JSON.parse(r.data)).filter(r=>r.status!=='Removed');
  const requests=(await sql("SELECT id,json_extract(data,'$.service') AS service,json_extract(data,'$.created') AS created FROM requests WHERE json_extract(data,'$.clientId')=? ORDER BY rowid DESC LIMIT 100",profile.id).all()).results;
  return json({ok:true,profile,papers,requests,storage:ready,ids:cfg.ids==='Yes'})
 }
 if(!['assign','upload','download','removeFile'].includes(op))return null;
 need(ready,'Document storage is unavailable. Contact the administrator.');
 const aid=owner?null:await current();
 let item=null;
 if(op!=='assign'&&!(op==='upload'&&['Masked Aadhaar','ID card'].includes(d.kind))){
  const row=await sql('SELECT data FROM papers WHERE id=?',text(d.id,80,true)).first();
  need(row,'File unavailable.');item=JSON.parse(row.data);
  need(item.status!=='Removed'&&(owner||item.clientId===aid.id),'File unavailable.')
 }
 const raw=new Uint8Array(env.DESK_FILE_KEY.match(/../g).map(v=>parseInt(v,16)));
 const aes=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
 const ad=x=>encode.encode(x.clientId+'/'+x.id);
 if(op==='download'){
  const file=await env.DESK_FILES.get('private/'+item.id);need(file,'File unavailable.');
  const b=new Uint8Array(await file.arrayBuffer());
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(0,12),additionalData:ad(item)},aes,b.subarray(12));
  return json({ok:true,bytes:to64(new Uint8Array(plain)),ext:item.ext})
 }
 if(op==='removeFile'){
  need(owner||item.kind!=='Form','Only the administrator can withdraw a form.');
  await env.DESK_FILES.delete('private/'+item.id);
  item.status='Removed';item.removed=now();
  await db.batch([sql('UPDATE papers SET data=? WHERE id=?',JSON.stringify(item),item.id),event('paper',item)]);
  return json({ok:true})
 }
 const m={id:uid(),created:now(),status:'Available',name:'',kind:'',limit:'1',types:'pdf,jpg,png'};
 let profile;
 if(op==='assign'){
  need(owner&&/^[a-f0-9]{32}$/.test(d.id));profile=await obtain(d.clientId);need(profile,'Verify the account first.');
  m.id=d.id;m.name=text(d.name,90,true);m.kind='Form';m.types=text(d.types,50,true);m.limit=text(d.limit,3,true);
  need(m.types.split(',').every(t=>files.includes(t))&&/^([1-9]|10)$/.test(m.limit));
  need(!(await sql('SELECT id FROM papers WHERE id=?',m.id).first()),'This form was already issued. Sync the desk.');
 }else{
  need(!owner&&d.consent===true,'Confirm the file belongs to you.');
  profile=aid;
  if(item){
   need(item.kind==='Form');m.parent=item.id;m.name=item.name;m.kind='Return';m.limit=item.limit;m.types=item.types
  }else{need(cfg.ids==='Yes');m.kind=d.kind;m.name=m.kind}
  const count=await sql("SELECT COUNT(*) AS n FROM papers WHERE client=? AND kind!='Form' AND json_extract(data,'$.status')!='Removed'",profile.id).first();
  need(count.n<50,'Contact the office to review your existing uploads first.')
 }
 m.clientId=profile.id;m.ext=text(d.ext,5,true);
 const cap=m.kind==='Form'?10:Number(m.limit);
 need((m.kind==='Form'?['pdf']:m.types.split(',')).includes(m.ext)&&typeof d.bytes==='string'&&d.bytes.length<=Math.ceil(cap*MB/3)*4,'Check file type and size.');
 const b=from64(d.bytes);
 need(b.length>8&&b.length<=cap*MB&&fileType(b)===m.ext,'Check the file contents, format or size.');
 m.size=String(b.length);
 const iv=crypto.getRandomValues(new Uint8Array(12)),encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:ad(m)},aes,b);
 const pack=new Uint8Array(12+encrypted.byteLength);pack.set(iv);pack.set(new Uint8Array(encrypted),12);
 const stored=await env.DESK_FILES.put('private/'+m.id,pack,{onlyIf:{etagDoesNotMatch:'*'}});
 need(stored,'This file already exists. Sync before trying again.');
 await db.batch([sql('INSERT INTO papers VALUES(?,?,?,?)',m.id,m.clientId,m.kind,JSON.stringify(m)),event('paper',m)]);
 const out=m.kind==='Form';
 await deliver({id:'file_'+m.id,ref:m.clientId,contact:out?profile.email:cfg.owner,subject:out?'AssurIntellec | New form available':'Client upload received · '+m.clientId,body:out?'Your personalised form is ready. Sign in and open My documents to download it.\n'+url:'A new upload is available in the client profile. Review it in Consulting Desk.'},'owner');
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
  const row=await sql('SELECT * FROM phone_challenges WHERE code_hash=? AND expires>? AND verified=0',codeHash,Date.now()).first();
  if(!row||row.phone!==from||row.attempts>=5)continue;
  const account=await sql('SELECT * FROM accounts WHERE id=?',row.client).first();if(!account)continue;
  let profile;try{profile=JSON.parse(account.data)}catch{continue}
  const profilePhone=String(profile.phone||'').replace(/\D/g,'');if(profilePhone!==from)continue;
  profile.phoneVerified=true;profile.mobileVerifiedAt=new Date().toISOString();
  await db.batch([
   sql('UPDATE phone_challenges SET verified=1 WHERE id=? AND verified=0 AND expires>?',row.id,Date.now()),
   sql('UPDATE accounts SET data=? WHERE id=? AND changes()=1',JSON.stringify(profile),row.client),
   sql("INSERT INTO events(kind,item) SELECT ?,? WHERE changes()=1",'account-security',JSON.stringify({client:row.client,event:'mobile_verified',at:profile.mobileVerifiedAt}))
  ]);
 }
 return new Response('EVENT_RECEIVED',{status:200,headers:{'content-type':'text/plain','cache-control':'no-store'}})
}
