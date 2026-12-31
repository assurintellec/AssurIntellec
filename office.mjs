import {prepareStorage} from './accounts.mjs';
// Owner Desk 6. This credential never doubles as a client or master key.
// A valid independent key starts an email challenge. Only short-lived sessions
// can access office records, and the Worker validates them on every operation.
const schema=[
 'CREATE TABLE IF NOT EXISTS office_access (token TEXT PRIMARY KEY,kind TEXT NOT NULL,proof TEXT NOT NULL,tries INTEGER NOT NULL,expires INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS office_notes (id TEXT PRIMARY KEY, note TEXT NOT NULL, updated INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS office_audit (seq INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, ref TEXT, stamp TEXT NOT NULL)'
];
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/i.test(x);
const invalid='Access expired. Unlock Owner Desk again.';
const states=['New','Reviewing','Waiting','Completed','Closed'];
export async function office({request,env,db,sql,digest,uid,need,text,email,json,op,d,directory}){
 const secret=env.DESK_OWNER_KEY||'',now=Date.now(),auth=(request.headers.get('Authorization')||'').slice(5);
 const deny=(error=invalid)=>json({ok:false,error},401);
 if(!hex(secret)||[env.DESK_MASTER,env.DESK_DIRECTORY_KEY,env.DESK_FILE_KEY].includes(secret))return deny('Configure a separate DESK_OWNER_KEY on the Worker.');
 if(!hex(auth))return deny();
 const owner=env.DESK_OWNER_EMAIL;
 if(!owner)return deny('Configure DESK_OWNER_EMAIL on the Worker.');
 const addr=email(owner),tie=await digest(secret+'|'+addr),hash=t=>digest('office-v6|'+tie+'|'+t);
 const audit=(action,ref='')=>sql('INSERT INTO office_audit (action,ref,stamp) VALUES(?,?,?)',action,ref,new Date().toISOString());
 const limit=async (key,n,span)=>{
  const bucket=await digest('owner|'+key+'|'+Math.floor(now/span));
  const row=await sql('INSERT INTO limits VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count',bucket,now+span*2).first();
  need(row.count<=n,'Too many attempts. Try again later.');
 };
 const token=uid()+uid();
 if(op==='ownerStart'){
  await limit('start|'+(request.headers.get('CF-Connecting-IP')||'local'),12,300000);
  if(!crypto.subtle.timingSafeEqual(new TextEncoder().encode(auth),new TextEncoder().encode(secret)))return deny('Check your owner key.');
  await limit('owner-mail',5,600000);
  await prepareStorage(db);
  await db.batch(schema.map(s=>sql(s)));
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0');
  const id=await hash(token);
  await db.batch([sql("DELETE FROM office_access WHERE expires<=? OR kind='code'",now),
    sql("INSERT INTO office_access VALUES(?,'code',?,0,?)",id,await hash(token+code),now+300000),audit('Code requested')]);
  const resp=await env.DESK_MAIL.fetch('https://mail.internal/send',{method:'POST',headers:{Authorization:'Bearer '+env.EMAIL_WORKER_TOKEN,'Content-Type':'application/json'},
   body:JSON.stringify({to:addr,fromName:'AssurIntellec',replyTo:addr,subject:'AssurIntellec | Owner sign-in',body:'Owner Desk code '+code+'\nValid for five minutes. Do not share it. If you did not request it, rotate your owner key.',html:'<p>Owner Desk sign-in code</p><h2>'+code+'</h2><p>Valid for five minutes. Do not share this code.</p>'})});
  if(!resp.ok||!(await resp.json()).success){await sql('DELETE FROM office_access WHERE token=?',id).run();return json({ok:false,error:'The owner email was not confirmed. Check your mail service.'},503)}
  return json({ok:true,challenge:token});
 }
 const id=await hash(auth);
 if(op==='ownerVerify'){
  need(/^[0-9]{8}$/.test(d.code),'Enter the eight digits from your owner email.');
  const sample=await hash(auth+d.code);
  const row=await sql("UPDATE office_access SET tries=tries+1 WHERE token=? AND kind='code' AND expires>? AND tries<5 RETURNING proof",id,now).first();
  if(!row)return deny('Code expired. Start again.');
  if(sample!==row.proof)return json({ok:false,error:'The code is incorrect. Check the latest owner email.'},400);
  const session=await hash(token);
  const r=await db.batch([
   sql("DELETE FROM office_access WHERE token=? AND proof=? AND kind='code' AND expires>?",id,sample,Date.now()),
   sql("INSERT INTO office_access SELECT ?,'session','',0,? WHERE changes()=1",session,now+600000),
   sql("DELETE FROM office_access WHERE kind='session' AND token<>? AND EXISTS (SELECT 1 FROM office_access WHERE token=?)",session,session),
   sql("INSERT INTO office_audit(action,ref,stamp) SELECT 'Unlocked','',? WHERE EXISTS(SELECT 1 FROM office_access WHERE token=?)",new Date().toISOString(),session)]);
  if(r[1].meta.changes!==1)return deny();
  return json({ok:true,session:token});
 }
 if(op==='ownerLock'){
  await sql("DELETE FROM office_access WHERE token=?",id).run();return json({ok:true})
 }
 const match=await sql("UPDATE office_access SET expires=? WHERE token=? AND kind='session' AND expires>? RETURNING kind",now+600000,id,now).first();
 if(!match)return deny();
 if(op==='overview'){
  const metrics=await sql("SELECT (SELECT count(*) FROM accounts) clients,(SELECT count(*) FROM requests) requests,(SELECT count(*) FROM requests WHERE json_extract(data,'$.status')='New') fresh,(SELECT count(*) FROM sends WHERE status='Check delivery') unsent,(SELECT count(*) FROM papers WHERE json_extract(data,'$.status')!='Removed') papers,(SELECT json_extract(data,'$.open') FROM settings WHERE id=1) intake").first();
  const {results}=await sql('SELECT action,ref,stamp FROM office_audit ORDER BY seq DESC LIMIT 15').all();
  return json({ok:true,...metrics,activity:results,storage:!!env.DESK_FILES&&hex(env.DESK_FILE_KEY),maps:!!env.DESK_MAPS_KEY});
 }
 if(op==='intake'){
  need(['Yes','No'].includes(d.open));
  await db.batch([sql("UPDATE settings SET data=json_set(data,'$.open',?) WHERE id=1",d.open),audit(d.open==='Yes'?'Intake reopened':'Intake paused')]);
  return json({ok:true});
 }
 if(['clientList','clientDetail','clientMap'].includes(op)){
  if(op==='clientDetail')await audit('Client opened',text(d.id,80,true)).run();
  return directory({op,d,sql,need,text,json,env,digest,request});
 }
 if(op==='officeList'){
  const mode=d.mode,term=text(d.search,160).toLowerCase(),cursor=Number(d.cursor||0);
  need(Number.isSafeInteger(cursor)&&cursor>=0);
  const sets={
   requests:["requests","json_extract(data,'$.kind')||'  /  '||json_extract(data,'$.name')","json_extract(data,'$.status')||'  /  '||coalesce(json_extract(data,'$.role'),json_extract(data,'$.service'))","1"],
   documents:["papers","json_extract(data,'$.kind')||'  /  '||coalesce(nullif(json_extract(data,'$.name'),''),json_extract(data,'$.ext'))","client","json_extract(data,'$.status')!='Removed'"],
   mail:["events","coalesce(json_extract(item,'$.direction'),'')||'  /  '||coalesce(json_extract(item,'$.subject'),'Message')","coalesce(json_extract(item,'$.status'),'')||'  '||coalesce(json_extract(item,'$.contact'),'')","kind='mail' AND seq IN (SELECT MAX(seq) FROM events WHERE kind='mail' GROUP BY coalesce(json_extract(item,'$.id'),seq))"],
   recruitment:["requests","json_extract(data,'$.kind')||'  /  '||json_extract(data,'$.name')","json_extract(data,'$.area')||'  /  '||json_extract(data,'$.role')","json_extract(data,'$.kind') IN ('Candidate','Employer')"]
  };
  need(Object.hasOwn(sets,mode));
  const [table,title,sub,condition]=sets[mode],col=mode==='mail'?'item':'data',identifier=mode==='mail'?'CAST(seq AS TEXT)':'id';
  const {results}=await sql('SELECT rowid AS pos,'+identifier+' AS ref,'+title+' AS title,'+sub+' AS sub FROM '+table+' WHERE '+condition+' AND (?=0 OR rowid<?) AND instr(lower('+col+'||char(32)||'+identifier+'),?)>0 ORDER BY rowid DESC LIMIT 41',cursor,cursor,term).all();
  return json({ok:true,items:results.slice(0,40),next:results.length>40?String(results[39].pos):''});
 }
 if(op==='officeRecord'){
  const ref=text(d.id,100,true),mode=d.mode;
  let r;
  if(mode==='mail')r=await sql("SELECT item AS data FROM events WHERE seq=? AND kind='mail'",ref).first();
  else if(mode==='documents')r=await sql('SELECT data FROM papers WHERE id=?',ref).first();
  else r=await sql("SELECT requests.data,coalesce(note,'') AS note,coalesce(updated,0) AS revision FROM requests LEFT JOIN office_notes ON office_notes.id=requests.id WHERE requests.id=?",ref).first();
  need(r,'Record unavailable. Refresh the list.');
  const data=JSON.parse(r.data);
  const current=mode==='mail'?await sql('SELECT status FROM sends WHERE id=?',data.id).first():null;
  return json({ok:true,record:data,note:r.note||'',revision:String(r.revision||0),delivery:current?.status||''})
 }
 if(op==='updateWork'){
  const ref=text(d.id,80,true);need(states.includes(d.status));
  const note=text(d.note,1400,false,true),rev=Number(d.revision);need(Number.isSafeInteger(rev)&&rev>=0);
  const stamp=Math.max(now,rev+1);
  const result=await db.batch([
   sql('INSERT INTO office_notes SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM requests WHERE id=?) AND (?=0 OR EXISTS (SELECT 1 FROM office_notes WHERE id=?)) ON CONFLICT(id) DO UPDATE SET note=excluded.note,updated=excluded.updated WHERE office_notes.updated=?',ref,note,stamp,ref,rev,ref,rev),
   sql("UPDATE requests SET data=json_set(data,'$.status',?) WHERE id=? AND changes()=1",d.status,ref),
   sql("INSERT INTO office_audit(action,ref,stamp) SELECT ?,?,? WHERE changes()=1",'Request · '+d.status,ref,new Date().toISOString())]);
  need(result[1].meta.changes===1,'Record changed. Refresh before saving.');return json({ok:true});
 }
 if(op==='deliveryStatus'){
  const row=await sql('SELECT status FROM sends WHERE id=?',text(d.id,180,true)).first();
  return json({ok:true,status:row?.status||'Check mail history'})
 }
 // Only these operations may reach the existing, permission-checked handlers.
 const allowed=['assign','download','send','terms','share','dispatch','retry','cv','checkmail'];
 if(!allowed.includes(op))return json({ok:false,error:'Unavailable owner action.'},403);
 await audit('Requested · '+op,text(d.clientId||d.id||d.candidate,180)).run();
 return null;
}
