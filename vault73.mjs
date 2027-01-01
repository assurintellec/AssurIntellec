// All file keys stay in the Worker. D1 references use immutable client IDs.
export const schema73=[
 "CREATE TABLE IF NOT EXISTS portal_access(client TEXT PRIMARY KEY,enabled INTEGER NOT NULL,mb INTEGER NOT NULL,updated TEXT NOT NULL)",
 "CREATE TABLE IF NOT EXISTS portal_inbox(id TEXT PRIMARY KEY,client TEXT NOT NULL,title TEXT NOT NULL,message TEXT NOT NULL,created TEXT NOT NULL,seen TEXT,email TEXT NOT NULL)",
 "CREATE INDEX IF NOT EXISTS portal_feed ON portal_inbox(client,created DESC)",
 "CREATE TABLE IF NOT EXISTS portal_usage(k TEXT PRIMARY KEY,n INTEGER NOT NULL)",
 "CREATE INDEX IF NOT EXISTS portal_ref ON sends(json_extract(data,'$.ref'),kind)",
 "CREATE INDEX IF NOT EXISTS portal_client ON requests(json_extract(data,'$.clientId'))"
];
export const ownerOps73=['ownerPortal73','policySet73','notify73','publishFile73','moveCV73','storage73'];
export async function policy73(sql,id){
 const a=await sql('SELECT enabled,mb FROM portal_access WHERE client=?',id).first();
 return {enabled:!!a?.enabled,blocked:a?.enabled===0,mb:a?.mb||2};
}
const budget=8000000000;
const initUsage="INSERT OR IGNORE INTO portal_usage SELECT 'bytes',COALESCE(SUM(CAST(json_extract(data,'$.size') AS INTEGER)+28),0) FROM papers WHERE json_extract(data,'$.status')!='Removed'";
async function ensure(sql){
 if(!await sql("SELECT n FROM portal_usage WHERE k='bytes'").first())await sql(initUsage).run()
}
async function reserve(sql,k,amount,max){
 // One atomic update, including concurrent requests on different Workers.
 if(amount>max)return false;
 return !!await sql("INSERT INTO portal_usage VALUES(?,?) ON CONFLICT(k) DO UPDATE SET n=n+excluded.n WHERE n+excluded.n<=? RETURNING n",k,amount,max).first()
}
const month=()=>new Date().toISOString().slice(0,7);
export async function release73(sql,n){
 await sql("UPDATE portal_usage SET n=max(0,n-?) WHERE k='bytes'",n).run()
}
function key73({env,need}){
 need(env.DESK_FILES&&/^[a-f0-9]{64}$/i.test(env.DESK_FILE_KEY||''),'Private file storage needs owner setup.');
 return crypto.subtle.importKey('raw',Uint8Array.from(env.DESK_FILE_KEY.match(/../g),x=>parseInt(x,16)),'AES-GCM',false,['encrypt','decrypt'])
}
const aad=m=>new TextEncoder().encode(m.clientId+'/'+m.id);
export function base73(b){
 if(b.toBase64)return b.toBase64();
 let s='';for(let i=0;i<b.length;i+=16384)s+=String.fromCharCode(...b.subarray(i,i+16384));return btoa(s)
}
export function bytes73(s){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);
 const t=atob(s),b=new Uint8Array(t.length);for(let i=0;i<t.length;i++)b[i]=t.charCodeAt(i);return b
}
export async function readFile73(o,m){
 const key=await key73(o),{env,sql,need}=o;
 need(await reserve(sql,'read-'+month(),1,3000000),'Monthly download safety limit reached.');
 const file=await env.DESK_FILES.get('private/'+m.id);
 need(file,'File unavailable. Contact the office with the document reference.');
 const b=new Uint8Array(await file.arrayBuffer());
 try{return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(0,12),additionalData:aad(m)},key,b.subarray(12)))}
 catch{need(false,'Cannot open this file. Ask the owner to check the original storage key and backup.')}
}
export async function put73(o,m,b,extra=[],verify=false){
 const {sql,need,db,event,env}=o,key=await key73(o);
 need(env.DESK_UPLOAD_PAUSE!=='ON','The office has temporarily paused uploads.');
 // Refuse to mix two encryption keys. For an existing archive first authenticate a real file.
 const finger=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('file-key-verification73:'+env.DESK_FILE_KEY.toLowerCase()))),v=>v.toString(16).padStart(2,'0')).join('');
 const original=await sql("SELECT k FROM portal_usage WHERE k LIKE 'key73-%' LIMIT 1").first();
 if(!original){
  const prior=await sql("SELECT data FROM papers WHERE json_extract(data,'$.status')!='Removed' ORDER BY rowid DESC LIMIT 1").first();
  if(prior)await readFile73(o,JSON.parse(prior.data));
  await sql("INSERT OR IGNORE INTO portal_usage VALUES(?,0)",'key73-'+finger).run()
 }else need(original.k==='key73-'+finger,'The original storage key is required. Contact the office.');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(m)},key,b);
 const pack=new Uint8Array(12+cipher.byteLength);pack.set(iv);pack.set(new Uint8Array(cipher),12);
 await ensure(sql);
 need(await reserve(sql,'write-'+month(),1,300000),'Monthly upload safety limit reached.');
 need(await reserve(sql,'bytes',pack.length,budget),'The office storage limit has been reached. Please contact support.');
 // An uncertain write is counted conservatively. Never delete an object on an ambiguous D1 commit.
 const stored=await env.DESK_FILES.put('private/'+m.id,pack,{onlyIf:{etagDoesNotMatch:'*'}});
 if(!stored){await release73(sql,pack.length);need(false,'This file already exists. Sync first.')}
 if(verify){
  const result=await readFile73(o,m);
  need(base73(result)===base73(b),'Cloud copy could not be verified. Original retained.')
 }
 await db.batch([sql('INSERT INTO papers VALUES(?,?,?,?)',m.id,m.clientId,m.kind,JSON.stringify(m)),event('paper',m),...extra])
}
export async function storeCv73(o,request,cv,statements,verify=false){
 const m={id:o.uid(),clientId:request.clientId,requestId:request.id,name:'CV · '+request.id,kind:'CV',ext:'pdf',created:request.created,status:'Available',types:'pdf',limit:'1'};
 const b=bytes73(cv);o.need(b.length>8&&b.length<=1048576&&new TextDecoder().decode(b.subarray(0,5))==='%PDF-','Choose a PDF up to 1 MB.');
 m.size=String(b.length);
 await put73(o,m,b,statements('r2:'+m.id),verify)
}
export async function cv73(o,id,client){
 const row=await o.sql("SELECT cv,json_extract(data,'$.clientId') AS client FROM requests WHERE id=?",id).first();
 o.need(row?.cv&&(!client||row.client===client),'CV unavailable.');
 if(!row.cv.startsWith('r2:'))return row.cv;
 const x=await o.sql("SELECT data FROM papers WHERE id=? AND client=? AND kind='CV'",row.cv.slice(3),row.client).first();
 const m=x&&JSON.parse(x.data);o.need(m&&m.status!=='Removed'&&m.requestId===id&&m.clientId===row.client,'CV unavailable.');
 return base73(await readFile73(o,m))
}
async function storage(o){
 const {env,sql}=o;await ensure(sql);
 const values=Object.fromEntries((await sql("SELECT k,n FROM portal_usage WHERE k IN ('bytes',?,?)",'read-'+month(),'write-'+month()).all()).results.map(v=>[v.k,v.n]));
 return {paused:env.DESK_UPLOAD_PAUSE==='ON',bucket:!!env.DESK_FILES,key:/^[a-f0-9]{64}$/i.test(env.DESK_FILE_KEY||''),bytes:values.bytes,max:budget,reads:values['read-'+month()]||0,writes:values['write-'+month()]||0}
}
async function inbox(sql,id,owner=false){
 return (await sql('SELECT id,title,message,created,seen'+(owner?',email':'')+' FROM portal_inbox WHERE client=? ORDER BY created DESC,rowid DESC',id).all()).results
}
export async function home73(sql,id,owner=false){
 const policy=await policy73(sql,id);
 const messages=await inbox(sql,id,owner);
 // Expiry controls the old email action only. No tokens, contacts or internal notes leave this query.
 const rows=(await sql("SELECT s.kind,s.data FROM requests r JOIN sends s ON json_extract(s.data,'$.ref')=r.id WHERE json_extract(r.data,'$.clientId')=? AND s.status IN ('Sent','Decided') AND s.kind IN ('invoice','quote','payment') ORDER BY s.rowid DESC",id).all()).results;
 const bills=rows.map(row=>{const {subject,doc,body,created}=JSON.parse(row.data);return {subject,doc,body,created,kind:row.kind}});
 const legacy=(await sql("SELECT id FROM requests WHERE json_extract(data,'$.clientId')=? AND cv!='' AND cv NOT LIKE 'r2:%'",id).all()).results;
 return {policy,messages,bills,legacy}
}
export async function portal73(o,current,obtain){
 const {op,sql,d,env,owner,json,text,need,now,cfg,url}=o;
 if(op==='read73'||op==='feed73'||op==='legacyCV73'){
  const p=await current();
  if(op==='legacyCV73')return json({ok:true,ext:'pdf',bytes:await cv73(o,text(d.id,80,true),p.id)});
  if(op==='read73'){
   const update=await sql('UPDATE portal_inbox SET seen=COALESCE(seen,?) WHERE id=? AND client=?',now(),text(d.id,64,true),p.id).run();
   need(update.meta.changes,'Message unavailable.')
  }
  return json({ok:true,client:p.id,messages:await inbox(sql,p.id)})
 }
 if(!ownerOps73.includes(op))return;
 need(owner,'Owner access required.');
 if(op==='storage73')return json({ok:true,usage:await storage(o)});
 const client=text(d.clientId,80,true),p=await obtain(client);need(p,'Select a registered client.');
 if(op==='ownerPortal73'){
  const papers=(await sql("SELECT data FROM papers WHERE client=? AND json_extract(data,'$.status')!='Removed' ORDER BY rowid DESC",client).all()).results.map(r=>JSON.parse(r.data));
  return json({ok:true,...await home73(sql,client,true),papers,usage:await storage(o),phone:p.phoneVerified===true?String(p.phone).replace(/\D/g,''):'',name:p.name,email:p.email})
 }
 if(op==='policySet73'){
  need(typeof d.enabled==='boolean'&&Number.isInteger(d.mb)&&d.mb>=1&&d.mb<=10,'Choose 1 to 10 MB per file.');
  await sql('INSERT INTO portal_access VALUES(?,?,?,?) ON CONFLICT(client) DO UPDATE SET enabled=excluded.enabled,mb=excluded.mb,updated=excluded.updated',client,+d.enabled,d.mb,now()).run();
  return json({ok:true})
 }
 if(op==='moveCV73'){
  const id=text(d.id,80,true);
  const row=await sql("SELECT data,cv FROM requests WHERE id=? AND json_extract(data,'$.clientId')=? AND cv!='' AND cv NOT LIKE 'r2:%'",id,client).first();
  need(row,'Original unavailable or already moved.');
  // A competing migration fails the NOT NULL check and rolls back this D1 batch.
  await storeCv73(o,JSON.parse(row.data),row.cv,ref=>[
   sql("UPDATE requests SET cv=? WHERE id=? AND cv NOT LIKE 'r2:%' AND cv!=''",ref,id),
   sql("INSERT OR REPLACE INTO portal_usage(k,n) VALUES('migration_ok',CASE WHEN changes()=1 THEN 1 ELSE NULL END)")],true);
  return json({ok:true})
 }
 if(op==='notify73'){
  const id=text(d.id,64,true),title=text(d.title,110,true),message=text(d.message,2000,true,true);
  need(/^[a-f0-9]{32}$/.test(id)&&typeof d.email==='boolean','Check the message reference.');
  const result=await sql('INSERT OR IGNORE INTO portal_inbox VALUES(?,?,?,?,?,NULL,?)',id,client,title,message,now(),d.email?'Pending':'Skipped').run();
  if(!result.meta.changes){
   const old=await sql('SELECT email,title,message FROM portal_inbox WHERE id=? AND client=?',id,client).first();
   need(old&&old.title===title&&old.message===message,'Message reference already used.');
   return json({ok:true,email:old.email})
  }
  let status='Skipped';
  if(d.email){
   status='Daily limit';
   if(await reserve(sql,'mail-'+now().slice(0,10),1,60)){
    status='Unconfirmed';
    try{
     const body='There is a new private message in your AssurIntellec account. Sign in to read it.\n\n'+url+'\n\nNever share your password or one-time code.';
     const copy=d.copy===true?title+'\n\n'+message+'\n\n':'';
     const htmlCopy=copy?'<p>'+copy.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>')+'</p>':'';
     const res=await env.DESK_MAIL.fetch('https://mail.internal/send',{method:'POST',headers:{Authorization:'Bearer '+env.EMAIL_WORKER_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({to:o.email(p.email),subject:'AssurIntellec | New private message',body:copy+body,html:htmlCopy+'<p>There is a new private message in your account.</p><p><a href="'+url+'">Sign in to AssurIntellec</a></p>',fromName:'AssurIntellec',replyTo:cfg.reply})});
     if(res.ok&&(await res.json()).success)status='Accepted'
    }catch{}
   }
   await sql('UPDATE portal_inbox SET email=? WHERE id=?',status,id).run()
  }
  return json({ok:true,email:status})
 }
}
