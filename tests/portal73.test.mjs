import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {testEnvironment} from './desk-test-env.mjs';

async function fixture(){
 const t=await testEnvironment(),{env,api,db}=t;
 const files=new Map();
 env.DESK_FILES={
  put(k,b){if(files.has(k))return null;files.set(k,b.slice());return {key:k}},
  get(k){const b=files.get(k);return b&&{arrayBuffer:()=>b.slice().buffer}},
  delete(k){files.delete(k)}
 };
 env.DESK_FILE_KEY=randomBytes(32).toString('hex');
 function client(id){
  const token=randomBytes(32).toString('hex');
  db.prepare('INSERT INTO accounts VALUES(?,?,?)').run(id,id.toLowerCase()+'@example.org',JSON.stringify({name:'Sample',phoneVerified:true,phone:id==='A'?'919878987878':'919876987676'}));
  db.prepare('INSERT INTO credentials VALUES(?,?,?,?,?,?)').run(id,'fixture','',1,0,0);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),id,Date.now()+600000);
  return async(op,data={})=>(await api(op,data,{cookie:'__Host-desk='+token})).out
 }
 const a=client('A'),b=client('B'),
 owner=async(op,data={})=>(await api(op,{clientId:'A',...data},{key:env.DESK_MASTER})).out;
 return {...t,owner,a,b,files}
}
const bytes=Buffer.from('%PDF-1.4\none secret attachment\n%%EOF').toString('base64');
const data={kind:'Document',name:'proof.pdf',ext:'pdf',bytes,consent:true};
const rnd=()=>randomBytes(16).toString('hex');
test('7.3 additive migration runs twice and preserves old accounts, papers and linked history',async()=>{
 const {a,b,db,owner,env}=await fixture();
 const policy=async()=>db.exec(readFileSync(new URL('../scripts/portal73.sql',import.meta.url),'utf8'));
 const form=await owner('assign',{id:rnd(),name:'Terms',ext:'pdf',types:'pdf',bytes,limit:'3'});
 assert(form.ok);
 const insert=db.prepare('INSERT INTO requests VALUES(?,?,?,?)');
 insert.run('AI-222222222222','1',JSON.stringify({id:'AI-222222222222',clientId:'A',email:'A@example.org',kind:'Consulting'}),'');
 for(const kind of ['invoice','quote','payment']){
  const doc=({invoice:'IN',payment:'RC',quote:'QT'})[kind]+'-2026-00001';
  const result=await owner('dispatch',{id:'AI-222222222222',kind,doc,due:'2099-02-04',body:'Total INR 1900'});
  assert(result.ok,JSON.stringify(result))
 }
 db.exec("UPDATE sends SET expires='2001-01-01' WHERE kind='invoice';UPDATE sends SET status='Decided' WHERE kind='quote';DROP TABLE portal_access; DROP TABLE portal_inbox; DROP TABLE portal_usage;");
 await policy();await policy();
 const x=await a('me');assert.equal(x.profile.id,'A');assert.equal(x.bills.length,3);assert.equal(x.papers.length,1);
 for(const item of x.bills){assert(!item.contact&&!item.token);assert(!item.body.includes('#access='))}
 assert.deepEqual((await b('me',{clientId:'A'})).bills,[]);
 assert.equal((await a('download',{id:form.id})).bytes,bytes);
 assert.equal((await owner('storage73')).usage.bytes,Buffer.from(bytes,'base64').length+28);
 delete env.DESK_FILES;assert.equal((await a('me')).bills.length,3);assert.equal((await a('me')).storage,false);
 assert.equal((await owner('storage73')).usage.bucket,false)
});
test('7.3 access on/off, ID isolation, file cap, private R2 round trip and retained invoice',async()=>{
 const {owner,files,a,b,env}=await fixture();
 assert(!(await a('upload',data)).ok);
 assert(!(await b('policySet73',{clientId:'A',enabled:true,mb:7})).ok);
 assert(!(await owner('policySet73',{enabled:true,mb:11})).ok);
 assert((await owner('policySet73',{enabled:true,mb:1})).ok);
 assert(!(await a('upload',{...data,bytes:Buffer.alloc(1048577).toString('base64')})).ok);
 assert(!(await a('upload',{...data,ext:'png'})).ok);
 const r=await a('upload',{...data,clientId:'B'});assert(r.ok,r.error);
 assert.equal(files.size,1);assert(!Buffer.from(files.values().next().value).includes('secret attachment'));
 const id=r.id;
 assert.deepEqual((await b('me')).papers,[]);assert(!(await b('download',{id})).ok);assert(!(await b('removeFile',{id})).ok);
 assert.equal((await owner('download',{id})).bytes,bytes);
 assert((await owner('policySet73',{enabled:false,mb:1})).ok);
 assert(!(await a('upload',data)).ok);assert.equal((await a('download',{id})).bytes,bytes);
 const form=await owner('assign',{id:rnd(),name:'Response',ext:'pdf',types:'pdf',bytes,limit:'3'});
 assert(!(await a('upload',{...data,kind:'Return',id:form.id})).ok);
 const pdf={...data,id:rnd(),kind:'Invoice',clientId:'A'};
 assert(!(await a('publishFile73',pdf)).ok);
 assert((await owner('publishFile73',pdf)).ok);
 assert(!(await a('removeFile',{id:pdf.id})).ok);
 assert.equal((await a('removeFile',{id})).ok,true);assert(!files.has('private/'+id));
 env.DESK_FILE_KEY='a'.repeat(64);assert(!(await a('download',{id:pdf.id})).ok);
});
test('7.3 website inbox, email privacy, replay, read isolation and delivery errors',async()=>{
 const {a,b,owner,mails,env}=await fixture();
 const msg={id:rnd(),title:'One update',message:'Confidential message text',email:true,to:'other@example.org'};
 assert(!(await b('notify73',{...msg,clientId:'A'})).ok);
 assert.equal((await owner('notify73',msg)).email,'Accepted');
 assert.equal((await owner('notify73',msg)).email,'Accepted');
 assert.equal(mails.length,1);assert.equal(mails[0].to,'a@example.org');
 assert(!JSON.stringify(mails[0]).includes('Confidential'));
 assert.equal((await a('me')).messages[0].message,msg.message);
 assert.equal((await b('feed73')).messages.length,0);
 assert(!(await b('read73',msg)).ok);assert((await a('read73',msg)).messages[0].seen);
 env.DESK_MAIL.fetch=async()=>{throw Error('offline')};
 assert.equal((await owner('notify73',{...msg,id:rnd()})).email,'Unconfirmed');
 assert.equal((await a('feed73')).messages.length,2);
 assert.equal((await owner('ownerPortal73')).messages.length,2)
});
test('7.3 CV transition retains old download, tests readback and enforces owner permission',async()=>{
 const {a,b,owner,db,files,version,api}=await fixture();
 const id='AI-112233445566';
 db.prepare('INSERT INTO requests VALUES(?,?,?,?)').run(id,'web:old',JSON.stringify({id,created:'2026-01-01',clientId:'A'}),bytes);
 assert.equal((await a('legacyCV73',{id})).bytes,bytes);
 assert(!(await b('legacyCV73',{id})).ok);
 assert(!(await a('moveCV73',{id,clientId:'A'})).ok);
 assert((await owner('moveCV73',{id})).ok);
 assert.equal((await owner('cv',{id})).cv,bytes);
 assert.equal((await a('me')).legacy.length,0);
 assert.match(db.prepare('SELECT cv FROM requests WHERE id=?').get(id).cv,/^r2:/);
 const form={version,consent:true,requestId:rnd(),email:'A@example.org',area:(await api()).out.areas[0],summary:'A job',role:'Lab',cv:bytes};
 await owner('policySet73',{enabled:false,mb:2});
 const blocked=await a('apply',form);assert(!blocked.ok,JSON.stringify(blocked));
 await owner('policySet73',{enabled:true,mb:2});
 const out=await a('apply',form);assert(out.ok,JSON.stringify(out));
 assert.equal(files.size,2);
 assert.equal((await owner('cv',{id:out.receipt})).cv,bytes)
});
test('7.3 meter blocks over-cap writes before the bucket and leaves reads active',async()=>{
 const {a,owner,db,files}=await fixture();
 await owner('policySet73',{enabled:true,mb:1});
 const first=await a('upload',data);
 db.exec("UPDATE portal_usage SET n=7999999999 WHERE k='bytes'");
 assert.match((await a('upload',data)).error,/storage limit/);
 assert.equal(files.size,1);assert.equal((await a('download',{id:first.id})).bytes,bytes)
});

test('7.3 optional full email copy escapes markup and global pause preserves owner reads',async()=>{
 const {a,owner,mails,env}=await fixture();
 const result=await owner('notify73',{id:rnd(),title:'Status',message:'News <script>text</script>',email:true,copy:true});
 assert.equal(result.email,'Accepted');assert.match(mails.at(-1).body,/News/);assert(!mails.at(-1).html.includes('<script>'));
 await owner('policySet73',{enabled:true,mb:1});
 const file=await a('upload',data);
 env.DESK_UPLOAD_PAUSE='ON';
 assert.equal((await a('me')).paused,true);
 assert(!(await a('upload',data)).ok);assert.equal((await owner('download',{id:file.id})).bytes,bytes)
});
