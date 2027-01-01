import {registerHooks} from 'node:module';
import {createHmac,pbkdf2Sync} from 'node:crypto';
import assert from 'node:assert/strict';
import {testEnvironment,site} from './desk-test-env.mjs';

// Only the Workers base class is stubbed. Exercise the supplied password implementation.
const hook=registerHooks({resolve(specifier,context,next){
 if(specifier==='cloudflare:workers')return {shortCircuit:true,url:'data:text/javascript,export class DurableObject {}'};
 return next(specifier,context);
}});
const {default:router,DeskPassword}=await import('../maintenance-router.js');
hook.deregister();
const b=new TextEncoder().encode('local sample only'),salt=new Uint8Array(16);
const expected=pbkdf2Sync(b,salt,600000,32,'sha256');
assert.deepEqual(Buffer.from(new DeskPassword().derive(b,salt)),expected);
assert.ok(b.every(n=>n===0));
const {env,db,mails,profile:p,api}=await testEnvironment();
env.ASSETS={fetch:async()=>new Response('local')};
const desk=await router.fetch(new Request(site+'/desk/index.html'),env);
assert.equal(desk.headers.get('cache-control'),'no-store');
assert.match(desk.headers.get('permissions-policy'),/geolocation=\(self\)/);
assert.match(desk.headers.get('content-security-policy'),/frame-ancestors 'none'/);
assert.equal((await router.fetch(new Request(site+'/desk/?auth=signup'),env)).headers.get('location'),site+'/desk/index.html?auth=signup');
delete env.WA_APP_SECRET;delete env.WA_WEBHOOK_VERIFY_TOKEN;
env.ENGAGE_WEBHOOK_SECRET='whsec_123456789abcdefghijkl';
env.ENGAGE_PHONE_NUMBER_ID='test-receiver-01';
const attempts=await Promise.all([p,{...p,email:'different@example.org'}].map(x=>api('begin',x)));
assert.deepEqual(attempts.map(v=>v.status).sort(),[200,400]);
assert.equal(mails.length,1);
const mail=mails[0];
const {out:v}=await api('verify',{token:mail.body.match(/#verify=(\w+)/)[1],code:mail.body.match(/Code (\d+)/)[1]});
assert.equal(v.ok,true);
const challenge=v.phoneChallenge;
const stamp=Math.floor(Date.now()/1000);
async function send(receiver,valid=true){
 const body=JSON.stringify({type:'message.received',id:'demo-event-01',created_at:new Date().toISOString(),
  data:{type:'text',phone_number_id:receiver,from:'+'+p.phone,content:{type:'text',text:{body:'VERIFY '+challenge.code}}}});
 const signature=createHmac('sha256',env.ENGAGE_WEBHOOK_SECRET).update(stamp+'.'+body).digest('hex');
 return router.fetch(new Request(site+'/api/desk/engage',{method:'POST',body,headers:{'Content-Type':'application/json','Engage-Signature':'t='+stamp+',v1='+(valid?signature:'bad')}}),env);
}
const count=()=>db.prepare('SELECT count(*) n FROM accounts').get().n;
assert.equal((await send('test-receiver-01',false)).status,401);
assert.equal((await send('wrong-receiver')).status,200);
assert.equal(count(),0);
for(let i=0;i<2;i++)assert.equal((await send(env.ENGAGE_PHONE_NUMBER_ID)).status,200);
assert.equal(count(),1);
assert.equal((await api('phoneStatus',{pollToken:challenge.pollToken})).out.verified,true);
assert.equal(db.prepare("SELECT count(*) n FROM events WHERE kind='account'").get().n,1);
await router.scheduled({},env);
console.log('PASS bundled password service, route headers, simultaneous signups, signed Engage delivery and replay');

const bare73=await router.fetch(new Request('https://assurintellec.in/desk/index.html?form=apply'),env);
assert.equal(bare73.headers.get('location'),site+'/desk/index.html?form=apply');
