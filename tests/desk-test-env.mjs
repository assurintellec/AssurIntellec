import {DatabaseSync} from 'node:sqlite';
import {timingSafeEqual,pbkdf2Sync,createHmac,randomBytes} from 'node:crypto';
import {handleDesk} from '../desk-worker.mjs';
import {handleWhatsAppWebhook} from '../accounts.mjs';
export const site='https://www.assurintellec.in';
export async function testEnvironment(){
 const db=new DatabaseSync(':memory:');
 function prepare(statement,...args){
   const query=db.prepare(statement);
   const all=()=>({results:query.all(...args),meta:{changes:db.prepare('SELECT changes() AS n').get().n}});
   return {bind:(...values)=>prepare(statement,...values),first:()=>query.get(...args),all,run:all};
 }
 const database={prepare,batch(writes){
  db.exec('BEGIN');
  try{const results=writes.map(stmt=>stmt.run());db.exec('COMMIT');return results}
  catch(e){db.exec('ROLLBACK');throw e}
 }};
 const mails=[],env={DESK_LEGACY_DIRECTORY:"enabled",DESK_DB:database,DESK_MASTER:randomBytes(32).toString('hex'),DESK_DIRECTORY_KEY:randomBytes(32).toString('hex'),
   DESK_SITE_KEY:'test',DESK_TURNSTILE_SECRET:'local',EMAIL_WORKER_TOKEN:'local',WA_BUSINESS_PHONE:'917600666436',
   WA_APP_SECRET:'local-test-only',WA_WEBHOOK_VERIFY_TOKEN:'test',DESK_MAIL:{
    async fetch(url,init){if(url.endsWith('health'))return Response.json({ok:true});mails.push(JSON.parse(init.body));return Response.json({success:true})}
   },DESK_PASSWORD:{idFromName:s=>s,get:()=>({derive:(bytes,salt)=>new Uint8Array(pbkdf2Sync(bytes,salt,600000,32,'sha256'))})}};
 if(!crypto.subtle.timingSafeEqual)crypto.subtle.timingSafeEqual=timingSafeEqual;
 globalThis.fetch=async (url,init)=>{
  if(url==='https://challenges.cloudflare.com/turnstile/v0/siteverify')return Response.json({success:init.body.get('response')==='mock',hostname:'www.assurintellec.in',action:'desk'});
  if(String(url).startsWith('https://maps.googleapis.com/maps/api/staticmap?'))return new Response('map-double',{headers:{'content-type':'image/png'}});
  throw Error('Unexpected network request')
 };
 async function api(op,data={},opt={}){
  const headers={'Content-Type':'application/json',Origin:site,Cookie:opt.cookie||'','CF-Connecting-IP':opt.ip||'127.0.0.1'};
  if(opt.office)headers.Authorization='Desk '+opt.office;   if(opt.key)headers.Authorization='Bearer '+opt.key;
  if(opt.device){headers.Authorization='Owner7 '+(opt.token||'start');headers['X-Desk-Device']=opt.device;}
  const req=new Request(site+'/api/desk/v1',{method:op?'POST':'GET',headers,body:op?JSON.stringify({op,data,challenge:opt.challenge??'mock'}):undefined});
  const res=await handleDesk(req,env);
  return {status:res.status,cookie:res.headers.get('set-cookie'),out:res.headers.get('content-type').startsWith('image/')?await res.text():await res.json()};
 }
 const cfg={open:'Yes',days:'7',owner:'owner@example.com',reply:'info@assurintellec.in',notice:'We store your contact details and registration location to provide client services.',rules:'Test',thanks:'Thank you',paused:''};
 await api('settings',cfg,{key:env.DESK_MASTER});
 const {out:{version}}=await api();
 const profile={name:'Aditi Sharma',company:'Cobalt Labs',email:'demo@example.com',phone:'919998887766',
   country:'India',state:'Gujarat',city:'Surat',postal:'395010',address:'Franklin Street',mode:'join',consent:true,version,
   lat:'21.170000',lng:'72.830000',location:'Device',accuracy:25,capturedAt:Date.now(),
   password:'Willows!Kites83-Mint',confirmPassword:'Willows!Kites83-Mint'};
 async function whatsapp(code,from=profile.phone,valid=true){
  const payload=JSON.stringify({entry:[{changes:[{field:'messages',value:{metadata:{display_phone_number:env.WA_BUSINESS_PHONE},messages:[{type:'text',from,text:{body:'VERIFY '+code}}]}}]}]});
  const mac=createHmac('sha256',env.WA_APP_SECRET).update(payload).digest('hex');
  return handleWhatsAppWebhook(new Request(site+'/api/desk/whatsapp',{method:'POST',body:payload,headers:{'x-hub-signature-256':valid?'sha256='+mac:'bad'}}),env);
 }
 return {cfg,db,env,version,mails,profile,api,whatsapp};
}
