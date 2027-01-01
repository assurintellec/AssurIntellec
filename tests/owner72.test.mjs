import {testEnvironment,site} from './desk-test-env.mjs';
import {handleDesk} from '../desk-worker.mjs';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
const {env,mails,api,db}=await testEnvironment();
const rand=()=>randomBytes(32).toString('hex'),password=env.DESK_OWNER_PASSWORD=rand();
env.DESK_OWNER_EMAIL='test-owner@example.org';
const pc=rand(),phone=rand(),pin='693820',origin='https://appassets.androidplatform.net';
const desktop=(op,data={},token)=>api(op,data,{token,device:pc});
async function mobile(op,data={},token='start',id=phone,from=origin){
 const response=await handleDesk(new Request(site+'/api/desk/v1',{method:'POST',headers:{origin:from,'Content-Type':'application/json','X-Desk-Device':id,'X-Desk-Platform':'android',Authorization:'Owner7 '+token},body:JSON.stringify({op,data})}),env);
 if(from===origin)assert.equal(response.headers.get('access-control-allow-origin'),origin);
 return {out:await response.json(),status:response.status}
}
async function ok(q){let {status,out}=await q;assert.equal(status,200,out.error);return out}
const pre=await handleDesk(new Request(site+'/api/desk/v1',{method:'OPTIONS',headers:{origin}}),env);
assert.equal(pre.status,204);
assert.equal((await mobile('pairStart',{password},'start',phone,'https://other.invalid')).status,403);
const begin=async f=>{const {challenge}=await ok(f('pairStart',{password}));return {challenge,code:mails.at(-1).body.match(/\d{8}/)[0]}};
const p=await begin(desktop),a=await begin(mobile);
const sign=(f,x)=>ok(f('pairFinish',{pin,code:x.code},x.challenge));
const user=await sign(desktop,p),android=await sign(mobile,a);
assert.notEqual(user.vault,android.vault);
const win=(op,d)=>desktop(op,d,user.session),app=(op,d)=>mobile(op,d,android.session);
await ok(win('pull',{cursor:0}));await ok(app('pull',{cursor:0}));
assert.equal((await mobile('pull',{},user.session,pc)).status,401);
const {head}=await ok(win('share72Head'));
assert.equal(head.secret,(await ok(app('share72Head'))).head.secret);
let w=rand(),m=rand();
const part=(call,generation,idx,rev=0)=>call('share72Part',{generation,rev,idx,payload:'AAAC'});
await ok(part(win,w,0));await ok(part(app,m,0));
const commit=(call,generation,pieces)=>call('share72Commit',{generation,previous:'',rev:0,pieces});
assert.equal((await commit(win,w,2)).status,409);
await ok(part(win,w,1));assert.equal((await ok(commit(win,w,2))).rev,1);
assert.equal((await commit(app,m,1)).status,409);
assert.equal((await ok(app('share72Read',{generation:w,idx:1}))).payload,'AAAC');
assert.equal((await part(win,w,0,1)).status,409);
await ok(win('blockOther72'));
assert.equal((await app('alive')).status,401);
await ok(win('alive'));
const renewed=await sign(mobile,await begin(mobile));assert.equal(renewed.vault,android.vault);
await ok(mobile('blockOther72',{},renewed.session));
assert.equal((await win('alive')).status,401);
assert.equal((await sign(desktop,await begin(desktop))).vault,user.vault);
console.log('PASS Android origin, isolated challenges, dual enrolment, revocation, vault separation, revision conflicts, missing chunks and recovery')
