const serviceURL='/desk/index.html';
const route='/api/desk/v1';

async function setUp(){
 const res=await fetch(route,{cache:'no-store'});if(!res.ok)return;
 const cfg=await res.json();if(!cfg.ok)return;
 const css=document.createElement('link');css.rel='stylesheet';css.href='/desk/entry.css';document.head.append(css);
 const slug=location.pathname.split('/').pop().replace(/^service-/,'').replace(/\.html$/,'');
 const group=cfg.groups.find(g=>g.slug===slug);
 const previous=document.getElementById('talent-entry');
 const before=document.querySelector('#about-preview')||document.querySelector('main')?.firstElementChild;
 if((group||['','index','services','contact'].includes(slug))&&before){
  const bar=document.createElement('aside');bar.id='desk-entry';
  const talent=cfg.open&&cfg.groups.some(g=>g.id==='2');
  bar.innerHTML='<div><small>ASSURINTELLEC &nbsp; / &nbsp; CLIENT SERVICES</small><strong>How can we help?</strong></div><a href="'+serviceURL+(group?'?group='+group.id:'')+'">Client account ↗</a>'+(talent?'<a href="'+serviceURL+'?form=apply">Apply for a job ↗</a><a href="'+serviceURL+'?form=hire">Register a vacancy ↗</a>':'');
  if(previous)previous.replaceWith(bar);else before.before(bar)
 }
 function attach(){
 const f=document.getElementById('contactForm');if(!f||f.dataset.desk)return;
 f.dataset.desk='1';
 const panel=document.createElement('div');panel.className='desk-note';panel.style.gridColumn='1/-1';
 const a=document.createElement('a');a.href=serviceURL;a.textContent=cfg.open?'Sign in or register to send your enquiry →':'Open client account →';
 panel.append(a);f.replaceChildren(panel);
 f.addEventListener('submit',e=>{e.stopImmediatePropagation();e.preventDefault();location.assign(serviceURL)},true)
 }
 attach();new MutationObserver(attach).observe(document.body,{childList:true,subtree:true});
}
setUp().catch(()=>{});
