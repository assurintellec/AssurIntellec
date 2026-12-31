const name='assur-client-v6-01', files=['index.html','catalogue.js','stores.js','client.js','client.css','brand.png','icon-512.png','client.webmanifest'];
const assets=files.map(f=>new URL(f,self.registration.scope).href);
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.addAll(assets)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('assur-client-')&&k!==name).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=e.request.url;
 if(e.request.method!=='GET'||!assets.includes(u))return;
 e.respondWith(caches.open(name).then(async cache=>{
  try{const r=await fetch(e.request);if(r.ok&&!r.redirected)await cache.put(u,r.clone());return r}
  catch{return await cache.match(u)||Response.error()}
 }));
});
