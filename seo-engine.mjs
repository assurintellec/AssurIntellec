// Shared by the Cloudflare Worker and the static snapshot builder.
export const BASE='https://www.assurintellec.in';
export const files=['index.html','about.html','services.html','why-us.html','contact.html','service-gmp-engineering.html','service-advisory-transactions.html','service-talent-recruitment.html','service-life-sciences-trade.html','service-pharma-laboratory-technologies.html','service-research-scientific-services.html','service-pharma-solutions-manufacturing.html','why-us-detail.html'];
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const list=v=>Array.isArray(v)?v.filter(Boolean):[];
const text=v=>String(v??'').trim();
const compact=v=>text(v).replace(/\s+/g,' ');
const slug=(c,i)=>text(c.slug||c.detail_title||c.title).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||`why-point-${i+1}`;
export const cards=s=>list(s.why_us?.cards).filter(c=>c.enabled!==false).map((c,i)=>({...c,point:slug(c,i)}));
export const services=d=>list(d.services).filter(s=>s.enabled!==false&&files.includes(s.page_file)&&s.page_file.startsWith('service-'));
const safeUrl=(v,fallback)=>{try {const u=new URL(v,BASE);return ['https:','http:'].includes(u.protocol)?u.href:fallback;}catch{return fallback;}};
const baseUrl=s=>safeUrl(s.seo?.canonical_base,BASE).replace(/\/$/,'');
const p=v=>text(v).split(/\n\s*\n/).filter(Boolean).map(t=>`<p>${E(t)}</p>`).join('');
const ul=a=>list(a).length?`<ul>${list(a).map(t=>`<li>${E(typeof t==='string'?t:t.point||t.title||t.text||'')}</li>`).join('')}</ul>`:'';
const link=(u,t)=>`<a href="${E(u)}">${E(t)}</a>`;
const slinks=d=>`<ul>${services(d).map(x=>`<li>${link('/'+x.page_file,x.title)} — ${E(x.description||x.page_description)}</li>`).join('')}</ul>`;
const wlinks=s=>`<ul>${cards(s).map(x=>`<li>${link('/why-us-detail.html?point='+encodeURIComponent(x.point),x.title)} — ${E(x.text||x.home_text)}</li>`).join('')}</ul>`;
export function brandHtml(s){const b=s.related_brand||{};if(b.enabled===false)return '';const url=safeUrl(b.url||'https://www.residentformula.com/','https://www.residentformula.com/');const img=safeUrl(b.logo||'/images/brands/resident-formula.webp',BASE+'/images/brands/resident-formula.webp');const src=img.startsWith(BASE+'/')?img.slice(BASE.length):img;return `<section class="related-brand" aria-label="${E(b.heading||'Our associated brand')}"><h4>${E(b.heading||'Our associated brand')}</h4><a class="related-brand-link" href="${E(url)}" target="_blank" rel="noopener noreferrer"><img src="${E(src)}" width="240" height="240" loading="lazy" alt="${E(b.name||'Resident Formula')} logo"><span>${E(b.name||'Resident Formula')} — ${E(b.link_label||'Visit official website')} ↗</span></a><p>${E(b.description||'A cosmetics and personal care brand. Naturally Pure, Scientifically Advanced.')}</p></section>`;}
export function pageInfo(s,d,file,point=''){
 const base=baseUrl(s), brand=s.company_name||'AssurIntellec™'; const seo=s.seo||{};let title,description,heading,body='',cfg={},type='WebPage',service;
 const labels={'index.html':'Home','about.html':'About Us','services.html':'Services','why-us.html':'Why Us','contact.html':'Contact Us'};
 const pageKey={'about.html':'about','services.html':'services','why-us.html':'why_us','contact.html':'contact'}[file];
 if(file==='index.html'){title=seo.title||`${brand} | Pharmaceutical & Life Sciences Consulting`;description=seo.description;heading=s.hero?.heading||brand;body=p(s.home?.about_preview?.paragraph)+`<h2>Our services</h2>`+slinks(d);}
 else if(pageKey){cfg=seo[pageKey]||{};const content=file==='services.html'?s.pages?.services:file==='why-us.html'?s.why_us:s[pageKey];heading=content?.page_title||content?.title||labels[file];title=`${heading} | ${brand}`;description=content?.page_description||content?.description;
 if(file==='about.html')body=list(s.about?.main_paragraphs).map(p).join('');
 if(file==='services.html')body=slinks(d);
 if(file==='why-us.html')body=wlinks(s)+`<h2>Our approach</h2>`+list(s.why_us?.process).map(x=>`<h3>${E(x.title)}</h3>${p(x.text)}`).join('');
 if(file==='contact.html')body=p(s.contact?.description)+p(s.contact?.address_display)+`<p>${link('mailto:'+s.contact?.email,s.contact?.email)} · ${link('tel:'+String(s.contact?.phone||'').replace(/[^+\d]/g,''),s.contact?.phone)}</p>`;
 type=file==='about.html'?'AboutPage':file==='contact.html'?'ContactPage':'WebPage';}
 else if(file==='why-us-detail.html'){const c=cards(s).find(x=>x.point===point);if(!c)return null;cfg=c.seo||{};heading=c.detail_title||c.title;title=`${heading} | ${brand}`;description=c.detail_intro||c.text||c.home_text;body=p(description)+list(c.details).map(x=>`<h2>${E(x.heading)}</h2>${p(x.text)}${ul(x.bullets)}`).join('');}
 else {service=services(d).find(x=>x.page_file===file);if(!service)return null;cfg=service.seo||{};heading=service.page_title||service.title;title=`${heading} | ${brand}`;description=service.description||service.page_description;body=p(service.intro)+list(service.core_services).map(x=>`<h2>${E(x.title)}</h2>${p(x.overview||x.lead)}${ul(x.scope)}`).join('')+list(service.focus_areas).map(x=>`<h2>${E(x.title)}</h2>${p(x.description)}`).join('');}
 title=compact(cfg.title||title);description=compact(cfg.description||description||title);const path=file==='index.html'?'/':'/'+file+(file==='why-us-detail.html'?'?point='+encodeURIComponent(point):'');const url=base+path;
 return {file,path,url,title,description,heading,body,type,service,summary:text((file==='index.html'?seo:cfg).public_summary)};
}
export function urls(s,d){return [...files.filter(f=>f!=='why-us-detail.html').map(f=>pageInfo(s,d,f)),...cards(s).map(c=>pageInfo(s,d,'why-us-detail.html',c.point))].filter(Boolean);}
export function sitemap(s,d){return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls(s,d).map(x=>`  <url><loc>${E(x.url)}</loc></url>`).join('\n')+'\n</urlset>\n';}
export function robots(s){return `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin/\nDisallow: /admin\nDisallow: /content/services_legacy_24-10-2026.backup.json\n\nUser-agent: OAI-SearchBot\nAllow: /\nDisallow: /api/\nDisallow: /admin/\nDisallow: /admin\nDisallow: /content/services_legacy_24-10-2026.backup.json\n\nUser-agent: GPTBot\nDisallow: /\n\nSitemap: ${baseUrl(s)}/sitemap.xml\n`;}
export function renderHtml(html,s,d,info){const base=baseUrl(s), c=s.contact||{}, brand=s.company_name||'AssurIntellec™';const logo=safeUrl(s.seo?.logo_url||s.media_assets?.schema_logo||'/favicon.png',base+'/favicon.png');const org={'@type':'Organization','@id':base+'/#organization',name:brand,alternateName:'Assurintellec',url:base+'/',logo,email:c.email,telephone:c.phone,address:{'@type':'PostalAddress',streetAddress:[c.address_line_1,c.address_line_2].filter(Boolean).join(', '),addressLocality:c.address_city,addressRegion:c.address_region,postalCode:c.address_postal_code,addressCountry:c.address_country},sameAs:list(s.social?.items).filter(x=>x.enabled!==false&&/^https:\/\//.test(x.url||'')).map(x=>x.url)};
 const web={'@type':'WebSite','@id':base+'/#website',url:base+'/',name:brand,alternateName:'Assurintellec',publisher:{'@id':org['@id']}};
 const page={'@type':info.type,'@id':info.url+'#webpage',url:info.url,name:info.title,description:info.description,isPartOf:{'@id':web['@id']},about:{'@id':org['@id']}};
 const graph=[org,web,page];if(info.service){const service={'@type':'Service','@id':info.url+'#service',name:info.service.title,description:info.description,url:info.url,provider:{'@id':org['@id']},serviceType:info.service.title};graph.push(service);page.mainEntity={'@id':service['@id']};}
 if(info.file!=='index.html'){let trail=[{name:'Home',item:base+'/'}];if(info.service)trail.push({name:'Services',item:base+'/services.html'});if(info.file==='why-us-detail.html')trail.push({name:'Why Us',item:base+'/why-us.html'});trail.push({name:info.heading,item:info.url});graph.push({'@type':'BreadcrumbList',itemListElement:trail.map((x,i)=>({'@type':'ListItem',position:i+1,...x}))});}
 const schema=JSON.stringify({'@context':'https://schema.org','@graph':graph}).replace(/</g,'\\u003c');
 const tags=`<!-- SEO:START -->\n<title>${E(info.title)}</title>\n<meta name="description" content="${E(info.description)}">\n<meta name="robots" content="index,follow,max-image-preview:large">\n<meta name="assur-seo-generated" content="1">\n<link rel="canonical" href="${E(info.url)}">\n<meta property="og:type" content="website">\n<meta property="og:site_name" content="${E(brand)}">\n<meta property="og:title" content="${E(info.title)}">\n<meta property="og:description" content="${E(info.description)}">\n<meta property="og:url" content="${E(info.url)}">\n<meta property="og:image" content="${E(logo)}">\n<meta name="twitter:card" content="summary">\n<script type="application/ld+json" id="assurSeoSchema">${schema}</script>\n<!-- SEO:END -->`;
 html=html.replace(/<!-- SEO:START -->[\s\S]*?<!-- SEO:END -->/g,'').replace(/<title>[\s\S]*?<\/title>/i,'').replace(/<meta\s+(?:name="description"|property="og:image")[^>]*>/gi,'').replace(/<link\s+rel="canonical"[^>]*>/gi,'').replace(/<script id="organizationSchema"[^>]*>[\s\S]*?<\/script>/gi,'').replace('</head>',()=>tags+'\n</head>');
 const nav=`<nav class="seo-static-nav" aria-label="Main navigation">${link('/',brand)} ${Object.entries({'about.html':'About Us','services.html':'Services','why-us.html':'Why Us','contact.html':'Contact Us'}).map(([f,t])=>link('/'+f,t)).join(' ')}${info.file==='index.html'?' '+link('/desk/index.html?auth=login','Log in')+' '+link('/desk/index.html?auth=signup','Sign up'):''}</nav>`;
 const footer=`<footer class="seo-static-footer"><div class="container"><h2>${E(brand)}</h2><nav aria-label="Service navigation">${slinks(d)}</nav>${brandHtml(s)}</div></footer>`;
 // Populate a visible, useful fallback from the same CMS copy. The normal JS renderer replaces it after successful initialization.
 html=html.replace(/<div id="site-header">[\s\S]*?<\/div>(?=\s*<main)/i,()=>`<div id="site-header">${nav}</div>`).replace(/<div id="site-footer">[\s\S]*?<\/div>(?=\s*<div id="whatsappFloat")/i,()=>`<div id="site-footer">${footer}</div>`);
 // Markers allow repeat builds without accumulating duplicate content.
 html=html.replace(/<!-- SEO:BODY:START -->[\s\S]*?<!-- SEO:BODY:END -->/g,'');
 const hasHero=info.file.startsWith('service-');
 // Fill existing H1 (including CMS-updated service headings) for no-JS clients.
 html=html.replace(/(<h1\b[^>]*>)[\s\S]*?(<\/h1>)/i,(_,start,end)=>start+E(info.heading)+end);
 const fallback=`<!-- SEO:BODY:START --><section id="seoStaticContent" class="section seo-static-content"><div class="container">${hasHero?'':`<h2>About this page</h2>`}<p>${E(info.description)}</p>${info.body}<p>${link('/contact.html','Contact AssurIntellec')}</p></div></section><!-- SEO:BODY:END -->`;
 html=html.replace(/<!-- SEO:SUMMARY:START -->[\s\S]*?<!-- SEO:SUMMARY:END -->/g,'');
 const summary=info.summary?`<!-- SEO:SUMMARY:START --><section id="seoPublicSummary" class="section seo-static-content"><div class="container"><h2>More information</h2>${p(info.summary)}</div></section><!-- SEO:SUMMARY:END -->`:'';
 return html.replace('</main>',()=>fallback+summary+'\n</main>').replace(/(assets\/site\.(?:css|js))\?v=[^"']+/g,(tag,asset)=>info.file==='index.html'&&asset.endsWith('.js')?tag:asset+'?v=20261216-footer-edges');
}
