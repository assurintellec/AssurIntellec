import {schema73,policy73,cv73,storeCv73} from './vault73.mjs';
import {owner7} from './owner7.mjs';
import {office} from './office.mjs';
import {directory} from './desk-directory.mjs';
import {accounts,tables} from './accounts.mjs';
import catalog from './desk-catalog.mjs';
const home='https://www.assurintellec.in',url=home+'/desk/index.html';
const json=(v,status=200)=>Response.json(v,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex'}});
const uid=()=>crypto.randomUUID().replaceAll('-',''),now=()=>new Date().toISOString(),days=n=>new Date(Date.now()+Number(n)*86400000).toISOString();
const toJSON=JSON.stringify, parse=JSON.parse;
function need(ok,message='Check the submitted details.'){if(!ok)throw Object.assign(new Error(message),{safe:true})}
function text(s,len,required=false,multiline=false){const a=String(s??'').trim();need(a.length<=len&&(!required||a)&&!(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(a))&&(multiline||!/[\r\n]/.test(a)));return a}
function email(x){const s=text(x,160,true).toLowerCase();need(/^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[a-z0-9.-]+\.[a-z]{2,63}$/i.test(s),'Check the email address.');return s}
async function digest(s){const a=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join('')}
const ddl=[...tables,...schema73,
'CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, data TEXT NOT NULL)',
'CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, nonce TEXT UNIQUE, data TEXT NOT NULL, cv TEXT)',
'CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, item TEXT)',
'CREATE TABLE IF NOT EXISTS sends (id TEXT PRIMARY KEY, token TEXT UNIQUE, data TEXT, expires TEXT, pair TEXT, kind TEXT, status TEXT)',
'CREATE TABLE IF NOT EXISTS agreements (id TEXT PRIMARY KEY, state TEXT, data TEXT, stamp TEXT)'
];
async function handle(request,env){
 const db=env.DESK_DB,admin=request.headers.get('authorization'); let owner=!!admin&&!!env.DESK_MASTER&&env.DESK_MASTER.length===64&&admin==='Bearer '+env.DESK_MASTER;
 const modern=!!admin&&admin.startsWith('Owner7 ');
 const officeAuth=!env.DESK_OWNER_PASSWORD&&!!admin&&admin.startsWith('Desk ');
 const reader=!env.DESK_OWNER_PASSWORD&&env.DESK_LEGACY_DIRECTORY==='enabled'&&!!admin&&/^[a-f0-9]{64}$/i.test(env.DESK_DIRECTORY_KEY||'')&&env.DESK_DIRECTORY_KEY!==env.DESK_MASTER&&admin==='Bearer '+env.DESK_DIRECTORY_KEY;
 if(!db||!env.DESK_MASTER||!env.DESK_SITE_KEY||!env.DESK_TURNSTILE_SECRET||!env.DESK_MAIL||!env.EMAIL_WORKER_TOKEN)return json({ok:false,error:'Website connector is not configured. Check the D1, mail Worker and four variables.'},503);
 if(new URL(request.url).origin!==home||admin&&!owner&&!reader&&!officeAuth&&!modern)return json({ok:false,error:'Check the site address and master connection key.'},403);
 const sql=(s,...args)=>args.length?db.prepare(s).bind(...args):db.prepare(s);
 const event=(kind,obj)=>sql('INSERT INTO events(kind,item) VALUES (?,?)',kind,toJSON(obj));
 async function record(id){const row=await sql('SELECT data FROM requests WHERE id=?',id).first();need(row,'Register this contact first.');return parse(row.data)}
 async function pair(id){const row=await sql('SELECT * FROM agreements WHERE id=?',id).first();return row?{...parse(row.data),state:row.state}:null}
 const get=request.method==='GET';
 need(get||(request.method==='POST'&&(owner||reader||request.headers.get('origin')===home||modern&&android72(request))&&/^application\/json\b/i.test(request.headers.get('content-type')||'')),'Use the official website.');
 need(Number(request.headers.get('content-length')||0)<=14100000);
 let p={};if(!get){
  const raw=await request.text();need(raw.length<14100000);p=parse(raw);
 }
 const {op,data:d}=p;
 if(!get)need(d&&typeof d==='object'&&!Array.isArray(d));
 if(modern){
  if(get)return json({ok:false,error:'Use a POST request.'},403);
  const result=await owner7({request,env,db,sql,digest,uid,need,text,email,json,op,d,directory});
  if(result)return result;
  owner=true;
 }
 if(officeAuth){
  if(get)return json({ok:false,error:'Use a POST request.'},403);
  const result=await office({request,env,db,sql,digest,uid,need,text,email,json,op,d,directory});
  if(result)return result;
  owner=true;
 }
 if(reader){
  if(get||!['clientList','clientDetail','clientMap'].includes(op))return json({ok:false,error:'Read-only access.'},403);
  return directory({op,d,sql,need,text,json,env,digest,request})
 }
 if(owner&&op==='settings'){
  need(['Yes','No'].includes(d.open)&&['3','7','14','30'].includes(d.days));
  const c={ids:d.ids==='Yes'?'Yes':'No',owner:email(d.owner),reply:email(d.reply),notice:text(d.notice,3000,true,true),rules:text(d.rules,4500,true,true),thanks:text(d.thanks,1200,true,true),days:d.days,paused:text(d.paused,20),open:d.open};
  const health=await env.DESK_MAIL.fetch('https://mail.internal/health',{headers:{Authorization:'Bearer '+env.EMAIL_WORKER_TOKEN}});
  need(health.ok&&(await health.json()).ok,'Check your existing mail Worker and EMAIL_WORKER_TOKEN.');
  await db.batch(ddl.filter(s=>!s.includes(' INDEX ')).map(s=>sql(s)));await db.batch(ddl.filter(s=>s.includes(' INDEX ')).map(s=>sql(s)));
  await sql('INSERT OR REPLACE INTO settings VALUES (1,?)',toJSON(c)).run();return json({ok:true});
 }
 const cfg=parse((await sql('SELECT data FROM settings WHERE id=1').first()).data);
 const version=(await digest(cfg.notice)).slice(0,16);
 const available=g=>g&&!cfg.paused.split(',').includes(g.id);
 if(get)return json({ok:true,open:cfg.open==='Yes',groups:catalog.groups.filter(available).map(({id,title,services,slug})=>({id,title,services,slug})),contact:cfg.reply,notice:cfg.notice,version,mapEmbedKey:env.DESK_MAPS_EMBED_KEY||'',siteKey:env.DESK_SITE_KEY,areas:catalog.areas});
 if(owner&&op==='pull'){
  const rows=await sql('SELECT * FROM events WHERE seq>? ORDER BY seq LIMIT 75',Number(d.cursor)||0).all();
  return json({ok:true,events:rows.results.map(r=>({...r,item:parse(r.item)}))});
 }
 if(owner&&op==='cv'){
  return json({ok:true,cv:await cv73({env,sql,need},text(d.id,80,true))});
 }
 async function deliver(msg,kind='message',pairid='',retry=false){
  const secret=uid()+uid(),hash=await digest(secret),expires=kind==='terms'?days(cfg.days):kind==='quote'?new Date(Date.parse(msg.due+'T23:59:59+05:30')).toISOString():days(30);
  const m={...msg,direction:'Out',created:now(),status:'Check delivery',read:'Yes'};
  const stmt=retry?sql("UPDATE sends SET token=?,data=?,expires=?,status='Busy' WHERE id=? AND status='Check delivery'",hash,toJSON(m),expires,m.id):
   sql("INSERT OR IGNORE INTO sends(id,token,data,expires,pair,kind,status) VALUES(?,?,?,?,?,?,'Busy')",m.id,hash,toJSON(m),expires,pairid,kind);
  const claim=await stmt.run();if(!claim.meta.changes)return false;
  await event('mail',m).run();
  const action=kind==='quote'?'Open the quotation below to accept or decline by the date shown.':kind==='terms'?'Review the rules and record your decision. Keep this link to withdraw later.': 'Use this private link to reply to AssurIntellec within 30 days.';
  const suffix=kind==='owner'?'':('\n\n'+action+'\n'+url+'#access='+secret+'\nDo not forward this personal link.');
  const body=m.body+suffix+'\n\nAssurIntellec\n'+cfg.reply+'\nReference '+m.ref;
  const html='<div style="max-width:580px;margin:auto;font:16px/1.6 Arial;color:#1b3749"><div style="padding:22px;background:#102f44;color:#fff;font-size:22px">AssurIntellec</div><div style="padding:22px;background:#f3f7f7;overflow-wrap:anywhere">'+body.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>').replace(url+'#access='+secret,'<a style="color:#006d61" href="'+url+'#access='+secret+'">'+(kind==='quote'?'Review quotation':kind==='terms'?'Review opportunity':'Reply privately')+' →</a>')+'</div></div>';
  try{
   const res=await env.DESK_MAIL.fetch('https://mail.internal/send',{method:'POST',headers:{Authorization:'Bearer '+env.EMAIL_WORKER_TOKEN,'Content-Type':'application/json'},body:toJSON({to:email(m.contact),subject:text(m.subject,240,true),body,html,fromName:'AssurIntellec',replyTo:cfg.reply})});
   if(res.ok&&(await res.json()).success)m.status='Sent';
  }catch{}
  await db.batch([sql("UPDATE sends SET status=?,data=? WHERE id=?",m.status,toJSON(m),m.id),event('mail',m)]);
  return true;
 }
 const portal=await accounts({op,d,env,request,owner,cfg,sql,db,event,need,text,email,digest,uid,json,version,challenge:p.challenge,now,url,deliver});
 if(portal instanceof Response)return portal;
 if((owner&&op==='register')||(!owner&&['consult','apply','hire'].includes(op))){
  if(!owner){
   need(cfg.open==='Yes'&&d.consent===true&&d.version===version,'Intake is paused or the notice changed. Refresh to review.');
   need(!d.website&&typeof p.challenge==='string'&&p.challenge.length<=2048,'Complete verification.');
   const t=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.DESK_TURNSTILE_SECRET,response:p.challenge})});
   const check=await t.json();need(check.success&&check.hostname==='www.assurintellec.in'&&check.action==='desk','Please retry verification.');
  }
  const profile=portal?.user;
  if(!owner){need(profile&&profile.email===email(d.email),'Sign in with the correct email.');d.name=profile.name;d.phone=profile.phone;}
  const kind=owner?d.kind:({consult:'Consulting',apply:'Candidate',hire:'Employer'})[op];
  const hire=kind==='Employer',talent=kind!=='Consulting';
  need(['Consulting','Candidate','Employer'].includes(kind)&&(!hire||owner||d.authorised===true));
  const g=talent?catalog.groups[2]:catalog.groups.find(g=>g.title===d.group);
  need(g&&(owner||available(g)),'This service is unavailable.');
  const nonce=(owner?'local:':'web:'+profile.id+':')+text(d.requestId,64,true);
  const row=await sql('SELECT id FROM requests WHERE nonce=?',nonce).first();
  if(row)return json({ok:true,receipt:row.id});
  const id=owner?d.id:'AI-'+uid().slice(0,12).toUpperCase();
  need(/^AI-[A-F0-9]{12}$/.test(id));const cv=!owner&&kind==='Candidate'&&d.cv?String(d.cv):'';
  if(cv)need(cv.length<=1398104&&cv.startsWith('JVBERi0')&&/^[A-Za-z0-9+/=]+$/.test(cv)&&atob(cv).length<=1048576,'Choose a PDF up to 1 MB.');
  const clientId=profile?.id||(await sql('SELECT id FROM accounts WHERE email=?',email(d.email)).first())?.id||'';
  const r={id,kind,clientId,group:g.title,service:d.general===true?'General enquiry':talent?g.services[hire?0:3]:text(d.service,200,true),name:text(d.name,95,true),company:text(d.company,140,hire),email:email(d.email),phone:text(d.phone,30,!owner),city:text(d.city,100),summary:text(d.summary,2000,true,true),role:text(d.role,125,talent),area:text(d.area,95,talent),skills:text(d.skills,320),experience:text(d.experience,50),openings:text(d.openings,5),created:now(),status:'New',source:owner?'Master + web':'Website',cv:cv?'Yes':'',due:days(1).slice(0,10),verified:'No',notice:owner?'Owner-confirmed contact permission':cfg.notice,consentAt:now()};
  need((r.service==='General enquiry'||g.services.includes(r.service))&&(!talent||catalog.areas.includes(r.area)));
  if(!owner)need(/^[\d()+ .-]{7,30}$/.test(r.phone)&&(!hire||/^[1-9]\d{0,3}$/.test(r.openings)),'Check the phone number or vacancy count.');
  if(g.id==='1'&&g.services.slice(-3).includes(r.service)){
   for(const key of ['sector','region','budget','timeline','mandate'])r[key]=text(d[key],125);
  }
  const insert=pointer=>[sql('INSERT INTO requests VALUES (?,?,?,?)',id,nonce,toJSON(r),pointer),event('register',r)];
  if(cv){
   need(!(await policy73(sql,clientId)).blocked,'Uploads are disabled for this account. Submit without a CV or contact the office.');
   await storeCv73({sql,db,env,need,event,uid},r,cv,insert)
  }else await db.batch(insert(''));
  const ownerMail={id:id+'-owner',ref:id,contact:cfg.owner,subject:'New '+kind.toLowerCase()+' registration · '+id,body:[r.clientId,r.group,r.service,r.name,r.company,r.email,r.phone,'Open Consulting Desk to review the full request.'].filter(Boolean).join('\n')};
  const receipt={id:id+'-client',ref:id,contact:r.email,subject:'AssurIntellec | Request received · '+id,body:[cfg.thanks,owner&&!clientId?'Create a verified client account with this email to receive documents. '+url:'',r.group,r.service,r.clientId?'Client ID '+r.clientId:'','Your reference is '+id+'.'].join('\n\n')};
  await Promise.all([deliver(ownerMail,'owner'),deliver(receipt,'receipt')]);
  return json({ok:true,receipt:id});
 }
 if(owner&&op==='checkmail'){
  await deliver({id:uid(),ref:'System',contact:cfg.owner,subject:'AssurIntellec | Mailbox connection test',body:'Your consulting mailbox is connected. Confirm the sender address before opening registration.'},'owner');
  return json({ok:true});
 }
 if(owner&&op==='retry'){
  const row=await sql('SELECT * FROM sends WHERE id=?',d.id).first();
  need(row&&row.status==='Check delivery','Check the message history before retrying.');
  if(row.id.startsWith('file_')){const paper=await sql('SELECT data FROM papers WHERE id=?',row.id.slice(5)).first();need(paper&&parse(paper.data).status!=='Removed','This file was removed.')}
  if(row.pair){const a=await pair(row.pair);need(a&&(row.kind==='terms'?a.state==='Waiting'&&a.expires>now():a.state==='Agreed'),'This introduction is no longer active.')}
  if(row.kind==='quote')need(Date.parse(parse(row.data).due+'T23:59:59+05:30')>=Date.now(),'This quotation expired.');
  await deliver(parse(row.data),row.kind,row.pair,true);return json({ok:true});
 }
 if(owner&&['terms','share'].includes(op)){
  const c=await record(d.candidate),v=await record(d.vacancy),k=c.id+'_'+v.id;
  need(c.kind==='Candidate'&&v.kind==='Employer'&&c.area===v.area&&c.email!==v.email,'Check the applicant, employer and department.');
  let a=await pair(k);
  if(op==='terms'){
   need(!a||(a.state==='Waiting'&&a.expires<=now()),'There is already a request for this introduction.');
   const n={id:k,candidate:c.id,vacancy:v.id,state:'Waiting',rules:cfg.rules,requested:now(),expires:days(cfg.days)};
   const claim=a?sql('UPDATE agreements SET data=?,stamp=? WHERE id=? AND state=? AND stamp=?',toJSON(n),n.requested,k,'Waiting',a.requested):sql('INSERT OR IGNORE INTO agreements VALUES(?,?,?,?)',k,'Waiting',toJSON(n),n.requested);
   need((await claim.run()).meta.changes===1,'This request has already been made.');
   await event('pair',n).run();
   await deliver({id:k+'_'+n.requested,ref:c.id,contact:c.email,subject:'AssurIntellec | '+c.area+' opportunity',body:'Please review these terms before we share employer information. You may decline.\n\n'+n.rules+'\n\nRespond by '+n.expires.slice(0,10)+' UTC.'},'terms',k);
  }else{
   need(a?.state==='Agreed'&&!a.shared,'Active agreement is required. The company may be shared once.');
   const prior=toJSON(a);a.shared=now();
   need((await sql("UPDATE agreements SET data=? WHERE id=? AND state='Agreed' AND data=?",toJSON(a),k,prior).run()).meta.changes===1,'Refresh and confirm the current agreement.');
   await event('pair',a).run();
   await deliver({id:k+'_share',ref:c.id,contact:c.email,subject:'AssurIntellec | Your opportunity',body:['Thank you for confirming your interest.',v.company,v.role,v.city,v.experience,v.skills,v.openings?'Openings · '+v.openings:'',v.summary,'Reply to discuss the next step with AssurIntellec.'].filter(Boolean).join('\n\n')},'intro',k);
  }
  return json({ok:true});
 }
 if(owner&&op==='dispatch'){
  const r=await record(d.id),kind=d.kind,doc=text(d.doc,30,true);
  need(r.kind!=='Candidate'&&['quote','invoice','reminder','payment'].includes(kind),'Check the recipient and document.');
  need(/^(QT|IN|RC)-[0-9]{4}-[0-9]{5,}$/.test(doc)&&doc.startsWith(kind==='quote'?'QT-':kind==='payment'?'RC-':'IN-'));
  const body=text(d.body,5000,true,true),subject='AssurIntellec | '+({payment:'Payment receipt',quote:'Quotation',invoice:'Invoice',reminder:'Payment reminder'})[kind]+' '+doc;
  const due=text(d.due,10,true);
  need(/^\d{4}-\d{2}-\d{2}$/.test(due));
  if(kind==='quote')need(Date.parse(due+'T23:59:59+05:30')>=Date.now(),'The quotation expired.');
  const key=kind+'_'+r.id+'_'+doc+(kind==='reminder'?'_'+new Date(Date.now()+19800000).toISOString().slice(0,10):'');
  need(await deliver({id:key,ref:r.id,contact:r.email,subject,body,doc,due},kind),'This document or today’s reminder was already attempted. Review Mail before retrying.');
  return json({ok:true});
 }
 if(owner&&op==='send'){
  const r=await record(d.id);let k='';
  if(r.kind==='Candidate'){
   k=r.id+'_'+d.vacancy;const a=await pair(k);
   need(a?.state==='Agreed'&&a.shared,'Follow-up needs a shared introduction with active agreement.');
  }
  const subject=text(d.subject,140,true),body=text(d.body,3400,true,true);
  const id='note_'+await digest(r.id+subject+body+Math.floor(Date.now()/600000));
  need(await deliver({id,ref:r.id,contact:r.email,subject,body},'message',k),'This message was already attempted. Check Mail.');
  return json({ok:true});
 }
 if(!owner&&['lookup','respond'].includes(op)){
  const invalid='This private link is invalid, closed or expired. Contact AssurIntellec.';
  need(/^[a-f0-9]{64}$/.test(d.token),invalid);
  const m=await sql('SELECT * FROM sends WHERE token=?',await digest(d.token)).first();
  need(m&&m.kind!=='owner',invalid);
  const sent=parse(m.data),a=m.pair?await pair(m.pair):null;
  const quote=m.kind==='quote';
  if(quote){
   need(m.expires>now()&&m.status!=='Decided'&&Date.parse(sent.due+'T23:59:59+05:30')>=Date.now(),invalid);
   if(op==='lookup')return json({ok:true,kind:'quote',body:sent.body,subject:sent.subject,contact:cfg.reply,version:sent.doc,expires:new Date(Math.min(Date.parse(m.expires),Date.parse(sent.due+'T23:59:59+05:30'))).toISOString()});
   need(d.version===sent.doc&&['Accepted','Declined'].includes(d.decision)&&d.confirm===true,'Please confirm your choice.');
   const decision={id:uid(),ref:sent.ref,contact:sent.contact,subject:sent.subject,body:[d.decision,text(d.note,1500,false,true)].join('\n'),direction:'In',status:'Received',created:now(),read:'No',doc:sent.doc,choice:d.decision};
   const results=await db.batch([
    sql("INSERT INTO events(kind,item) SELECT 'mail',? WHERE EXISTS (SELECT 1 FROM sends WHERE id=? AND token=? AND status!='Decided')",toJSON(decision),m.id,m.token),
    sql("UPDATE sends SET status='Decided',token=NULL WHERE id=? AND token=?",m.id,m.token)
   ]);
   need(results[0].meta.changes===1,invalid);return json({ok:true})
  }
  const terms=m.kind==='terms',withdraw=terms&&a?.state==='Agreed';
  need(withdraw||m.expires>now(),invalid);
  if(terms)need(a&&m.id===a.id+'_'+a.requested&&(withdraw||(a.state==='Waiting'&&a.expires>now())),invalid);
  else if(m.pair)need(a?.state==='Agreed',invalid);
  if(op==='lookup')return json({ok:true,subject:sent.subject,body:terms||['invoice','reminder','payment','message'].includes(m.kind)?sent.body:'Write a private message about request '+sent.ref+'.',kind:terms?(withdraw?'withdraw':'terms'):'reply',version:terms?a.requested:'',expires:withdraw?'':m.expires,contact:cfg.reply});
  const note=text(d.note,1500,!terms,true);
  if(terms){
   need(a.requested===d.version&&(withdraw?d.decision==='Withdrawn':(d.decision==='Declined'||(d.decision==='Agreed'&&d.accept===true))),invalid);
   const prev=toJSON(a);a.state=d.decision;a[withdraw?'withdrawn':'decided']=now();
   need((await sql('UPDATE agreements SET state=?,data=? WHERE id=? AND data=?',a.state,toJSON(a),a.id,prev).run()).meta.changes===1,invalid);
   await event('pair',a).run();
  }else need(d.decision==='Reply',invalid);
  await event('mail',{id:uid(),ref:sent.ref,contact:sent.contact,subject:sent.subject,doc:sent.doc||'',body:terms?[d.decision,note].join('\n'):note,direction:'In',status:'Received',created:now(),read:'No'}).run();
  return json({ok:true});
 }
 return json({ok:false,error:'Unavailable action.'},403)
}
const apkOrigin='https://appassets.androidplatform.net';
function android72(req){return req.headers.get('Origin')===apkOrigin&&req.headers.get('X-Desk-Platform')==='android'}
export async function handleDesk(req,env){
 const fromApp=req.headers.get('Origin')===apkOrigin;
 const headers={'Access-Control-Allow-Origin':apkOrigin,'Access-Control-Allow-Headers':'Authorization, Content-Type, X-Desk-Device, X-Desk-Platform, X-Requested-With, Cache-Control, Pragma','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Max-Age':'600','Vary':'Origin','Cache-Control':'no-store'};
 if(fromApp&&req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(fromApp&&(!android72(req)||req.method!=='POST'||!req.headers.get('Authorization')?.startsWith('Owner7 '))||!fromApp&&req.headers.has('X-Desk-Platform'))return json({ok:false,error:'Use your installed Owner Desk.'},403);
 let result;
 try{result=await handle(req,env)}catch(e){result=json({ok:false,error:e.safe?e.message:'Could not confirm this operation. Refresh before trying again.'},e.safe?400:503)}
 if(!fromApp)return result;
 const h=new Headers(result.headers);for(const [k,v] of Object.entries(headers))h.set(k,v);
 h.delete('Set-Cookie');return new Response(result.body,{status:result.status,headers:h})
}
