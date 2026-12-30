// The same expressions are used for migration, registration and the final unique indexes.
const raw = "coalesce(json_extract(data,'$.phone'),'')";
const compact = ['+',' ','(',')','-','.','\u00a0','\t'].reduce((s,c)=>"replace("+s+",'"+c+"','')",raw);
const digits = "ltrim("+compact+",'0')";
export const phoneKey = "(CASE WHEN coalesce(json_extract(data,'$.policyVersion'),0)<5 AND instr("+raw+",'+')=0 AND length("+digits+")=10 AND "+digits+" GLOB '[6-9]*' AND lower(coalesce(json_extract(data,'$.country'),'india')) IN ('india','in','') THEN '91'||"+digits+" ELSE "+digits+" END)";
export const mailKey='lower(trim(email))';
export const already='Your account is already registered with this email or mobile number. Sign in or reset your password.';
export const inProgress='Verification is already in progress. Use the latest link and WhatsApp code, or try again after it expires.';
export const additions=[
  'CREATE UNIQUE INDEX IF NOT EXISTS desk_email_once ON accounts('+mailKey+')',
  "CREATE UNIQUE INDEX IF NOT EXISTS desk_phone_once ON accounts("+phoneKey+") WHERE "+phoneKey+"<>''",
  'CREATE TABLE IF NOT EXISTS desk_joins(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,phone TEXT UNIQUE NOT NULL,profile TEXT NOT NULL,password_hash TEXT NOT NULL,expires INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS desktop_proofs(token TEXT PRIMARY KEY,purpose TEXT NOT NULL,position TEXT NOT NULL,expires INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS desk_live(client TEXT PRIMARY KEY,session TEXT NOT NULL,position TEXT NOT NULL,expires INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS desk_challenge_code ON phone_challenges(code_hash)',
  'CREATE INDEX IF NOT EXISTS desk_session_client ON sessions(client)',
  'CREATE INDEX IF NOT EXISTS desk_reset_client ON password_resets(client)'
];
export const conflictSQL = "SELECT id FROM accounts WHERE "+mailKey+"=? OR ("+phoneKey+"<>'' AND "+phoneKey+"=?) LIMIT 1";
export function mobile(value,localIndia=false) {
  const raw=String(value||'').trim();
  if(!/^\+?[\d ().-]+$/.test(raw))return '';
  let number=raw.replace(/\D/g,'').replace(/^00/,'');
  if(localIndia&&!/^(?:\+|00)/.test(raw)&&/^0?[6-9]\d{9}$/.test(number))number='91'+number.replace(/^0/,'');
  if(!/^[1-9]\d{9,14}$/.test(number) || (number.startsWith('91')&&!/^91[6-9]\d{9}$/.test(number)))return '';
  return number;
}
export const transientTables=['pending','sessions','limits','auth_challenges','phone_challenges','password_resets','desk_joins','desktop_proofs','desk_live'];
export function expireDeskData(db,now=Date.now()){
  return db.batch(transientTables.map(table=>db.prepare('DELETE FROM '+table+' WHERE expires<=?').bind(now)));
}
export function position(d,need,now=Date.now(),age=600000) {
  const msg='Choose Use my location and allow location access to continue.';
  need(d.location==='Device' && Number.isSafeInteger(d.capturedAt) &&
    now-d.capturedAt<=age && d.capturedAt<=now+30000, msg);
  const value={location:'Device',capturedAt:d.capturedAt};
  for (const [key,max] of [['lat',90],['lng',180]]) {
    const n=d[key];
    need((typeof n==='number'||typeof n==='string') && /^-?\d{1,3}(?:\.\d{1,15})?$/.test(String(n)) && Math.abs(Number(n))<=max,msg);
    value[key]=Number(n).toFixed(6);
  }
  need(Number.isFinite(d.accuracy)&&d.accuracy>=0&&d.accuracy<=40075000,msg);
  value.accuracy=Math.ceil(d.accuracy);
  return value;
}

// A signed inbound message is the only path from a provisional registration to an account.
// New account, credential, verification and desktop events commit in one D1 transaction.
export async function confirmMobile(env,from,proof,{eventKey='',created=Date.now()}={}) {
  const db=env.DESK_DB, q=(s,...args)=>db.prepare(s).bind(...args);
  const now=Date.now(),when=new Date(now).toISOString();
  const challenge=await q('SELECT id,client FROM phone_challenges WHERE code_hash=? AND phone=? AND verified=0 AND attempts<5 AND expires>? AND expires<=?',proof,from,now,created+305000).first();
  if(!challenge)return;
  const {client,id}=challenge;
  const writes=[];
  if(eventKey)writes.push(q('INSERT OR IGNORE INTO limits(bucket,count,expires) VALUES(?,1,?)',eventKey,now+172800000));
  const clock="CAST(unixepoch('subsec')*1000 AS INTEGER)";
  const eligible="id=? AND client=? AND phone=? AND code_hash=? AND verified=0 AND attempts<5 AND expires>? AND expires>"+clock;
  const args=[id,client,from,proof,now];
  const join=await q('SELECT * FROM desk_joins WHERE id=? AND phone=? AND expires>?',client,from,now).first();
  const guard=eventKey?' AND changes()=1':'';
  const security=q("INSERT INTO events(kind,item) SELECT 'account-security',? WHERE changes()=1",JSON.stringify({client,event:'mobile_verified',at:when}));
  if(join){
    const data={...JSON.parse(join.profile),phoneVerified:true,mobileVerifiedAt:when,created:when};
    const cfg=JSON.parse((await q('SELECT data FROM settings WHERE id=?',1).first()).data);
    if(cfg.open!=='Yes'||cfg.notice!==data.notice||data.phone!==from)return;
    writes.push(
      q("INSERT INTO accounts(id,email,data) SELECT id,email,? FROM desk_joins WHERE id=? AND expires>? AND EXISTS (SELECT 1 FROM phone_challenges WHERE "+eligible+") AND NOT EXISTS ("+conflictSQL+")"+guard,JSON.stringify(data),client,now,...args,join.email,from),
      q('INSERT INTO credentials(client,password_hash,updated) SELECT id,password_hash,? FROM desk_joins WHERE id=? AND changes()=1',now,client),
      q('UPDATE phone_challenges SET verified=1 WHERE id=? AND changes()=1',id),
      q("INSERT INTO events(kind,item) SELECT 'account',? WHERE changes()=1",JSON.stringify({...data,id:client,email:join.email})),
      security,
      q('DELETE FROM desk_joins WHERE id=? AND changes()=1',client)
    );
    const results=await db.batch(writes);
    if(results.at(-1).meta.changes===1)return {id:client,email:join.email,owner:cfg.owner,reply:cfg.reply};
  }else{
    writes.push(
      q("UPDATE phone_challenges SET verified=1 WHERE "+eligible+guard+" AND EXISTS (SELECT 1 FROM accounts a JOIN credentials c ON a.id=c.client WHERE a.id=? AND "+phoneKey+"=? AND coalesce(json_extract(a.data,'$.phoneVerified'),0)=0)",...args,client,from),
      q("UPDATE accounts SET data=json_set(data,'$.phoneVerified',json('true'),'$.mobileVerifiedAt',?) WHERE id=? AND changes()=1",when,client),
      security
    );
    await db.batch(writes);
  }
}
export async function notifyActivation(env,activated){
  if(!activated)return;
  const {id,email,owner,reply}=activated;
  const messages=[
    [owner,'New verified client · '+id,'Review this client in Consulting Desk.'],
    [email,'AssurIntellec | Your client ID is '+id,'Sign in to set up your authenticator and save your recovery codes.\nhttps://www.assurintellec.in/desk/index.html']
  ];
  await Promise.allSettled(messages.map(async ([to,subject,body])=>{
    const r=await env.DESK_MAIL.fetch('https://mail.internal/send',{method:'POST',headers:{Authorization:'Bearer '+env.EMAIL_WORKER_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({to,subject,body,html:'<p>'+body.replace('\n','<br>')+'</p>',fromName:'AssurIntellec',replyTo:reply})});
    if(!r.ok) console.warn('Client activation email delivery was not confirmed.');
  }));
}
