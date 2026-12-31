import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {test} from 'node:test';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import catalog from '../desk-catalog.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const origin='https://www.assurintellec.in';
const app=origin+'/apps/';
const hook=registerHooks({resolve(specifier,context,next){
 if(specifier==='cloudflare:workers')return {shortCircuit:true,url:'data:text/javascript,export class DurableObject {}'};
 return next(specifier,context);
}});
const {default:router}=await import('../maintenance-router.js');
hook.deregister();
const env={ASSETS:{async fetch(r){
 const path=new URL(r.url||r).pathname.slice(1);
 if(!existsSync(new URL('../'+path,import.meta.url)))return new Response('missing',{status:404});
 return new Response(readFileSync(new URL('../'+path,import.meta.url)));
}}};
const get=path=>router.fetch(new Request(origin+path),env);
test('Homepage serves the public QR and link through the real route',async()=>{
 const home=await (await get('/')).text();
 assert.match(home,/src="\/apps\/AssurIntellec-QR\.png"/);
 assert.match(home,/href="\/apps\/index\.html#install"/);
 assert.doesNotMatch(home,/\.(apk|exe|ipa)\b/i);
 assert.equal((await get('/apps')).headers.get('Location'),app+'index.html');
 const p=await get('/apps/index.html');assert.equal(p.status,200);
 assert.equal(p.headers.get('X-Frame-Options'),'DENY');
 assert.match(p.headers.get('Permissions-Policy'),/geolocation=\(\)/);
 const manifest=await (await get('/apps/client.webmanifest')).json();
 assert.equal(manifest.start_url,'./index.html');assert.equal(manifest.scope,'./');
 const png=await get('/apps/AssurIntellec-QR.png');
 assert.equal(Buffer.from(await png.arrayBuffer()).toString('ascii',1,4),'PNG');
 assert.match(read('.assetsignore'),/^\/office\.mjs$/m);
});
test('Every service is usable by the same division and exact title in the account portal',()=>{
 const groups=JSON.parse(read('apps/catalogue.js').trim().slice('window.catalogue='.length,-1));
 assert.equal(groups.length,7);
 const ids=new Set();
 for(const g of groups){
  const entry=catalog.groups.find(i=>i.id===g.id);
  assert.deepEqual(g.services.map(s=>s.title),entry.services);
  assert.equal(g.title,entry.title);assert.equal(g.slug,entry.slug);
  assert.ok(g.description.length>30&&g.steps.length>0);
  for(const item of g.services){
   assert.ok(item.body.length>60 && Array.isArray(item.points));
   const dest=new URL(origin+'/desk/index.html?group='+g.id+'&service='+encodeURIComponent(item.title));
   assert.equal(dest.searchParams.get('service'),item.title);ids.add(item.id);
  }
 }
 assert.equal(ids.size,62);
 assert.match(read('desk/forms.js'),/division\?\.services\.includes\(requested\)/);
 assert.doesNotMatch(read('apps/client.js')+read('apps/catalogue.js'),/DESK_|ownerStart|ownerVerify|\.exe\b/);
});
test('Offline storage includes just the public catalogue and handles disconnection',async()=>{
 const handlers={},cached=new Set();
 const cache={addAll:async urls=>{for(const u of urls){
   assert.ok(u.startsWith(app));assert.equal((await get(new URL(u).pathname)).status,200);
   cached.add(u);
 }},match:async u=>cached.has(u)?new Response('offline asset'):undefined};
 const context={URL,Response,fetch:async()=>{throw Error('offline')},caches:{open:async()=>cache},self:{
   registration:{scope:app},skipWaiting:()=>{},addEventListener:(name,callback)=>{handlers[name]=callback}
 }};
 vm.runInNewContext(read('apps/sw.js'),context);
 let ready;handlers.install({waitUntil:p=>ready=p});await ready;
 assert.ok(cached.has(app+'catalogue.js'));
 const attempt=(url,method='GET')=>{let reply;handlers.fetch({request:{url,method},respondWith:p=>reply=p});return reply};
 assert.equal(await (await attempt(app+'index.html')).text(),'offline asset');
 for(const path of ['desk/index.html','api/desk/v1','apps/index.html?token=secret','office.mjs'])assert.equal(attempt(origin+'/'+path),undefined);
 assert.equal(attempt(app+'index.html','POST'),undefined);
});
