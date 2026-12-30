import {test} from 'node:test';
import assert from 'node:assert/strict';
import {testEnvironment} from './desk-test-env.mjs';
import {additions} from '../desk-identity.mjs';

const names=additions.map(s=>s.match(/(TABLE|INDEX) IF NOT EXISTS (\w+)/).slice(1));
async function oldSite(){
 const fixture=await testEnvironment();
 for(const [type,name] of names)fixture.db.exec('DROP '+type+' '+name);
 return fixture
}
function has(db,n){return !!db.prepare('SELECT 1 FROM sqlite_master WHERE name=?').get(n)}
const accounts=db=>db.prepare('SELECT * FROM accounts ORDER BY id').all();
const seed=(db,id,email,phone)=>db.prepare('INSERT INTO accounts (id,email,data) VALUES(?,?,?)')
 .run(id,email,JSON.stringify({name:'Legacy',phone,country:'India',phoneVerified:true}));
async function capture(run){
 const info=console.info,logs=[];
 console.info=s=>logs.push(JSON.parse(s));
 try{return [await run(),logs]}finally{console.info=info}
}
test('v4 upgrade after verified signup repairs once and preserves clients, sessions and credentials',async()=>{
 const {api,db,env,profile,mails,whatsapp}=await oldSite();
 seed(db,'prior','account@example.org','9888821212');
 db.prepare('INSERT INTO credentials(client,password_hash,updated) VALUES(?,?,?)').run('prior','example-value',Date.now());
 db.prepare('INSERT INTO sessions(token,client,expires) VALUES(?,?,?)').run('existing','prior',Date.now()+3600000);
 const old=accounts(db);
 const bad=await api('begin',profile,{challenge:'bad'});
 assert.equal(bad.status,400);assert.ok(!has(db,'desk_joins'));
 const before=env.DESK_DB.prepare,queries=[];
 env.DESK_DB.prepare=s=>{queries.push(s);return before(s)};
 const result=await api('begin',profile);
 assert.equal(result.status,200);
 assert.equal(mails.length,1);
 for(const [,name] of names)assert.ok(has(db,name),name);
 assert.ok(queries.filter(q=>q.startsWith('CREATE ')).every(q=>additions.includes(q)));
 assert.ok(queries.every(q=>!/^(DROP|ALTER|TRUNCATE)/i.test(q)));
 assert.deepEqual(accounts(db),old);
 assert.equal(db.prepare("SELECT password_hash FROM credentials WHERE client='prior'").get().password_hash,'example-value');
 assert.equal(db.prepare("SELECT token FROM sessions WHERE client='prior'").get().token,'existing');
 queries.length=0;
 const body=mails[0].body;
 const {out}=await api('verify',{token:body.match(/#verify=(\w+)/)[1],code:body.match(/Code (\d+)/)[1]});
 assert.equal(out.ok,true);assert.deepEqual(accounts(db),old);
 await whatsapp(out.phoneChallenge.code);
 assert.equal(accounts(db).length,2);
 const afterActivation=mails.length; // Includes activation confirmations for the client and the office.
 for(const patch of [{email:'NEW@example.org',phone:'+91 98888 21212'},{email:'ACCOUNT@example.ORG',phone:'+91 9000011122'}]){
   const dup=await api('begin',{...profile,...patch});
   assert.equal(dup.status,409);assert.equal(dup.out.code,'ALREADY_REGISTERED');
 }
 assert.equal(mails.length,afterActivation);
 assert.ok(!queries.some(q=>q.startsWith('CREATE ')));
});
test('v4 desktop check runs before first web signup and grants a one-use proof',async()=>{
 const {api,profile,mails,db}=await oldSite();
 const r=await api('desktopVerify',{...profile,purpose:'join'});
 assert.equal(r.status,200);
 assert.ok(has(db,'desktop_proofs'));
 const proof={challenge:'desktop:'+r.out.code};
 const data={...profile,location:undefined,capturedAt:undefined,lat:undefined,lng:undefined};
 assert.equal((await api('begin',data,proof)).status,200);
 assert.equal((await api('begin',data,proof)).status,400);
 assert.equal(mails.length,1);
});
test('each partial v5 upgrade, including missing unique indexes, is recoverable',async()=>{
 for(const [type,name] of names){
  const {db,api,profile,mails}=await testEnvironment();
  db.exec('DROP '+type+' '+name);
  assert.equal((await api('begin',profile)).status,200,name);
  assert.ok(has(db,name),name);assert.equal(mails.length,1);
 }
});
test('conflicting historical accounts cause no merges, new records or email',async()=>{
 for(const sameEmail of [true,false]){
  const {db,api,profile,mails}=await oldSite();
  seed(db,'one','account@example.org','9888821212');
  seed(db,'two',sameEmail?'Account@EXAMPLE.org':'two@example.org',sameEmail?'9888222222':'+91 98888 21212');
  const before=accounts(db);
  const [r,logs]=await capture(()=>api('begin',profile));
  assert.equal(r.status,503);assert.equal(mails.length,0);assert.deepEqual(accounts(db),before);
  assert.match(r.out.error,/registrations are paused/);
  assert.equal(logs.at(-1).issue,'legacy-duplicate');assert.equal(logs.at(-1).step,'schema');
  assert.equal(logs.at(-1).reference,r.out.reference);
  assert.ok(!has(db,'desk_email_once')&&!has(db,'desk_phone_once'));
  assert.ok(!JSON.stringify(logs).includes('@'));
 }
});
test('missing core records, conflicting index and quota errors stop safely with redacted diagnostics',async()=>{
 for(const issue of ['missing-accounts','missing-credentials','unexpected-index','storage-limit']){
  const {db,api,profile,mails,env}=await testEnvironment();
  if(issue.startsWith('missing-'))db.exec('DROP TABLE '+issue.slice(8));
  if(issue==='unexpected-index')db.exec('DROP INDEX desk_phone_once; CREATE UNIQUE INDEX desk_phone_once ON accounts(id)');
  if(issue==='storage-limit'){
   const original=env.DESK_DB.prepare;
   env.DESK_DB.prepare=s=>{
    if(s.includes('INSERT INTO pending'))throw new Error('D1_ERROR SQLITE_FULL '+profile.email+' '+profile.password);
    return original(s)
   }
  }
  const [r,logs]=await capture(()=>api('begin',profile));
  assert.equal(r.status,503);assert.equal(logs.at(-1).issue,issue);assert.equal(mails.length,0);
  if(issue.startsWith('missing-'))assert.equal(has(db,issue.slice(8)),false);
  for(const value of [profile.phone,profile.email,profile.password,profile.name,'SQLITE_FULL'])
   assert.ok(!JSON.stringify({logs,r}).includes(value));
 }
});
test('simultaneous first attempts can only send one email for the same mobile',async()=>{
 const {api,profile,mails}=await oldSite();
 const results=await Promise.all([api('begin',profile),api('begin',{...profile,email:'other@example.org'})]);
 assert.equal(results.filter(i=>i.status===200).length,1);assert.equal(mails.length,1);
});

test('read-only diagnostic reports missing objects before signup and present after repair',async()=>{
 const {readFileSync}=await import('node:fs');
 const sql=readFileSync(new URL('../scripts/desk-storage-check.sql',import.meta.url),'utf8');
 const {db,profile,api}=await oldSite();
 const result=()=>db.prepare(sql).all().filter(x=>x.status!=='PRESENT').map(x=>x.object_name).sort();
 assert.deepEqual(result(),names.map(([,name])=>name).sort());
 assert.equal((await api('begin',profile)).status,200);
 assert.deepEqual(result(),[]);
});
