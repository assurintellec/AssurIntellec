// Version 3. Keep client authentication and document access on the same origin.
export const tables=[
 'CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,data TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS pending(token TEXT PRIMARY KEY,email TEXT UNIQUE,proof TEXT,profile TEXT,expires INTEGER,attempts INTEGER,sent INTEGER)',
 'CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,client TEXT,expires INTEGER)',
 'CREATE TABLE IF NOT EXISTS papers(id TEXT PRIMARY KEY,client TEXT,kind TEXT,data TEXT)',
 'CREATE INDEX IF NOT EXISTS papers_owner ON papers(client)',
 'CREATE INDEX IF NOT EXISTS accounts_mail ON accounts(email)',
 'CREATE TABLE IF NOT EXISTS limits(bucket TEXT PRIMARY KEY,count INTEGER,expires INTEGER)'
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
export async function accounts(o){
 const {op,d,env,request,owner,cfg,sql,db,event,need,text,email,digest,uid,json,version,challenge,now,url,deliver}=o;
 const stamp=Date.now(),session=(request.headers.get('cookie')||'').match(/(?:^|;\s*)__Host-desk=([a-f0-9]{64})(?:;|$)/)?.[1]||'';
 function result(body,token='',age=0){
  const r=json({ok:true,...body});
  r.headers.set('Set-Cookie','__Host-desk='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age);
  return r
 }
 const getProfile=async row=>row?{...JSON.parse(row.data),id:row.id,email:row.email}:null;
 async function current(){
  const row=session?await sql('SELECT a.* FROM sessions s JOIN accounts a ON a.id=s.client WHERE s.token=? AND s.expires>?',await digest(session),stamp).first():null;
  need(row,'Please sign in to your client account.');return getProfile(row)
 }
 const obtain=async id=>getProfile(await sql('SELECT * FROM accounts WHERE id=?',id).first());
 const ready=!!env.DESK_FILES&&/^[a-fA-F0-9]{64}$/.test(env.DESK_FILE_KEY||'');
 if(op==='begin'&&!owner){
  const mail=email(d.email);
  need(['join','login'].includes(d.mode));
  need(typeof challenge==='string'&&challenge.length>0&&challenge.length<2049,'Please complete verification.');
  const v=await (await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.DESK_TURNSTILE_SECRET,response:challenge})})).json();
  need(v.success&&v.hostname==='www.assurintellec.in'&&v.action==='desk','Please retry verification.');
  let profile=null;
  if(d.mode==='join'){
   need(cfg.open==='Yes'&&d.consent===true&&d.version===version,'Check the current privacy notice and registration status.');
   profile={};
   for(const [k,l] of Object.entries({name:95,company:140,phone:30,address:220,city:95,state:90,postal:16,country:75}))profile[k]=text(d[k],l,true);
   need(/^[\d()+ .-]+$/.test(profile.phone)&&/^\d{7,15}$/.test(profile.phone.replace(/\D/g,'')),'Enter a mobile number with country code.');
   for(const [k,max] of [['lat',90],['lng',180]]){
    const n=text(d[k],18,true);need(/^-?\d+(\.\d+)?$/.test(n)&&Math.abs(+n)<=max,'Check current coordinates.');profile[k]=Number(n).toFixed(6)
   }
   profile.location=d.location==='Device'?'Device':'Manual';
   profile.notice=cfg.notice;profile.consentAt=now();profile.created=profile.consentAt;
  }
  await db.batch(['pending','sessions','limits'].map(t=>sql('DELETE FROM '+t+' WHERE expires<=?',stamp)));
  const ip=await digest((request.headers.get('CF-Connecting-IP')||'local')+Math.floor(stamp/3600000));
  for(const [key,max] of [[ip,40],[await digest(mail+Math.floor(stamp/3600000)),6]]){
   const count=await sql('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count',key,stamp+3600000).first();
   need(count.count<=max,'Too many requests. Try again later.')
  }
  const existing=await sql('SELECT id FROM accounts WHERE email=?',mail).first();
  if(existing)profile=null;
  if(!profile&&!existing)return json({ok:true});
  const token=uid()+uid(),code=otp(),hash=await digest(token),proof=await digest(token+code+env.DESK_MASTER);
  const claim=await sql('INSERT INTO pending VALUES(?,?,?,?,?,0,?) ON CONFLICT(email) DO UPDATE SET token=excluded.token,proof=excluded.proof,profile=excluded.profile,expires=excluded.expires,attempts=0,sent=excluded.sent WHERE pending.sent<=?',hash,mail,proof,profile?JSON.stringify(profile):'',stamp+600000,stamp,stamp-60000).run();
  if(!claim.meta.changes)return json({ok:true});
  const requested=['hire','apply'].includes(d.route)?'?form='+d.route:/^[0-6]$/.test(d.division)?'?group='+d.division:'';
  const link=url+requested+'#verify='+token;
  const body='Open this link and enter the six-digit code within 10 minutes.\n\n'+link+'\n\nCode '+code+'\n\nIf you did not request this email, ignore it. Never share the link or code.';
  const res=await env.DESK_MAIL.fetch('https://mail.internal/send',{method:'POST',headers:{Authorization:'Bearer '+env.EMAIL_WORKER_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({to:mail,subject:'AssurIntellec | Verify your email',body,html:'<h2>AssurIntellec</h2><p><a href="'+link+'">Verify email and sign in</a></p><p>Use this code within 10 minutes.</p><h1>'+code+'</h1><p>Ignore this message if you did not request it. Never share your code or link.</p>',fromName:'AssurIntellec',replyTo:cfg.reply})});
  need(res.ok&&(await res.json()).success,'Verification mail could not be confirmed. Please retry after a minute.');
  return json({ok:true})
 }
 if(op==='verify'&&!owner){
  const bad='Invalid or expired code. Request a fresh email after five unsuccessful attempts.';
  need(/^[a-f0-9]{64}$/.test(d.token)&&/^\d{6}$/.test(d.code),bad);
  const hash=await digest(d.token),proof=await digest(d.token+d.code+env.DESK_MASTER);
  const row=await sql('UPDATE pending SET attempts=attempts+1 WHERE token=? AND expires>? AND attempts<5 RETURNING *',hash,stamp).first();
  need(row&&row.proof===proof,bad);
  const consumed=await sql('DELETE FROM pending WHERE token=? AND proof=? AND expires>? RETURNING email',hash,proof,stamp).first();
  need(consumed,bad);
  let welcome=false;
  if(row.profile){
   need(cfg.open==='Yes'&&JSON.parse(row.profile).notice===cfg.notice,'Registration changed. Please start again.');
   const prefix=minute(stamp);
   const p=JSON.parse(row.profile);p.verifiedAt=new Date(stamp).toISOString();p.created=p.verifiedAt;
   // One atomic insert serialises all registrations in the same IST minute.
   const made=await sql("INSERT OR IGNORE INTO accounts(id,email,data) SELECT ?||printf('%03d',COUNT(*)+1),?,? FROM accounts WHERE id LIKE ?",prefix,row.email,JSON.stringify(p),prefix+'%').run();
   welcome=!!made.meta.changes
  }
  const profile=await getProfile(await sql('SELECT * FROM accounts WHERE email=?',row.email).first());
  need(profile,bad);
  const key=uid()+uid();
  await sql('INSERT INTO sessions VALUES(?,?,?)',await digest(key),profile.id,stamp+8*3600000).run();
  if(welcome){
   await event('account',profile).run();
   const ref=profile.id;
   await Promise.all([deliver({id:ref+'-new',ref,contact:cfg.owner,subject:'Verified client · '+ref,body:profile.name+'\n'+profile.company+'\n'+profile.email+'\n'+profile.phone+'\nReview this account in Clients.'},'owner'),deliver({id:ref+'-welcome',ref,contact:profile.email,subject:'AssurIntellec | Account verified',body:'Your client ID is '+ref+'.\n\nSign in to request a service or view forms.\n'+url},'owner')])
  }
  return result({profile},key,28800)
 }
 if(op==='logout'&&!owner){if(session)await sql('DELETE FROM sessions WHERE token=?',await digest(session)).run();return result({})}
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
