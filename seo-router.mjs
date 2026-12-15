import {files,pageInfo,renderHtml,sitemap,robots,BASE} from './seo-engine.mjs';
export async function routeSeo(request,env){
 const u=new URL(request.url), path=u.pathname; if(!['GET','HEAD'].includes(request.method))return null;
 const head=request.method==='HEAD';
 // Explicit HTML mapping preserves the site's established .html URLs.
 if(path==='/admin')return Response.redirect(new URL('/admin/',u),301);
 if(path==='/admin/')return env.ASSETS.fetch(new URL('/admin/index.html',u));
 if(path==='/index.html')return Response.redirect(new URL('/'+u.search,u),301);
 if(path!=='/'&&!path.endsWith('.html')&&files.includes(path.slice(1)+'.html'))return Response.redirect(new URL(path+'.html'+u.search,u),301);
 const file=path==='/'?'index.html':path.slice(1);
 if(!files.includes(file)&&!['sitemap.xml','robots.txt'].includes(file)){
   if(path.startsWith('/admin/')||['/unsubscribe.html','/maintenance.html'].includes(path)){
     const r=await env.ASSETS.fetch(request);const h=new Headers(r.headers);h.set('X-Robots-Tag','noindex, nofollow');return new Response(r.body,{status:r.status,headers:h});
   }return null;
 }
 try{
 const [sr,dr]=await Promise.all(['/content/site.json','/content/services.json'].map(p=>env.ASSETS.fetch(new URL(p,u))));if(!sr.ok||!dr.ok)throw Error('CMS content unavailable');const [s,d]=await Promise.all([sr.json(),dr.json()]);
 if(file==='sitemap.xml'||file==='robots.txt')return new Response(head?null:file==='sitemap.xml'?sitemap(s,d):robots(s),{headers:{'Content-Type':file==='sitemap.xml'?'application/xml; charset=utf-8':'text/plain; charset=utf-8','Cache-Control':'public, max-age=300'}});
 const info=pageInfo(s,d,file,u.searchParams.get('point')||'');if(!info)return new Response(head?null:'Page not found. Visit https://www.assurintellec.in/services.html',{status:404,headers:{'Content-Type':'text/plain; charset=utf-8','X-Robots-Tag':'noindex'}});
 const r=await env.ASSETS.fetch(new URL('/'+file,u));if(!r.ok)return r;
 const h=new Headers(r.headers);for(const k of ['content-length','content-encoding','etag','last-modified'])h.delete(k);h.set('Content-Type','text/html; charset=utf-8');h.set('Cache-Control','no-cache');
 return new Response(head?null:renderHtml(await r.text(),s,d,info),{headers:h});
 }catch(e){console.error('SEO route:',e);return env.ASSETS.fetch(new URL('/'+file,u));}
}
