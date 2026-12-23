const serviceURL='/desk/index.html';
const route='/api/desk/v1';
let pending;
async function setUp(){
 const res=await fetch(route,{cache:'no-store'});if(!res.ok)return;
 const cfg=await res.json();if(!cfg.ok)return;
 const css=document.createElement('link');css.rel='stylesheet';css.href='/desk/entry.css';document.head.append(css);
 const slug=location.pathname.split('/').pop().replace(/^service-/,'').replace(/\.html$/,'');
 const group=cfg.groups.find(g=>g.slug===slug);
 const previous=document.getElementById('talent-entry');
 const before=document.querySelector('#about-preview')||document.querySelector('main')?.firstElementChild;
 if(cfg.open&&(group||['','index','services','contact'].includes(slug))&&before){
  const bar=document.createElement('aside');bar.id='desk-entry';
  const talent=cfg.groups.some(g=>g.id==='2');
  bar.innerHTML='<div><small>ASSURINTELLEC &nbsp; / &nbsp; CLIENT SERVICES</small><strong>How can we help?</strong></div><a href="'+serviceURL+(group?'?group='+group.id:'')+'">Request a service ↗</a>'+(talent?'<a href="'+serviceURL+'?form=apply">Apply for a job ↗</a><a href="'+serviceURL+'?form=hire">Register a vacancy ↗</a>':'');
  if(previous)previous.replaceWith(bar);else before.before(bar)
 }
 function attach(){
  const f=document.getElementById('contactForm');if(!f||f.dataset.desk)return;
  f.dataset.desk='1';
  const line=document.createElement('div');line.className='desk-note';line.style.cssText='grid-column:1/-1;font:14px/1.5 system-ui;margin:10px 0';
  const slot=f.querySelector('.contact-form-actions')||f.querySelector('[type=submit]');if(slot)slot.before(line);else f.append(line);
  const err=document.createElement('div');err.setAttribute('role','alert');
  if(!cfg.open){line.textContent='Online registration is paused. Please contact '+cfg.contact+'.';f.addEventListener('submit',e=>{e.stopImmediatePropagation();e.preventDefault()},true);return}
  const verify=document.createElement('div'),box=document.createElement('input'),lbl=document.createElement('label');
  box.type='checkbox';box.required=true;box.style.cssText='width:16px;height:16px;display:inline;vertical-align:middle;margin-right:8px';
  lbl.append(box,'I agree to this notice. '+cfg.notice);line.append(lbl,verify,err);
  let widget,nonce;
  function load(){
   if(!pending)pending=new Promise((resolve,reject)=>{
    if(window.turnstile)return resolve();
    const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.onload=resolve;s.onerror=reject;document.head.append(s);
   });
   pending.then(()=>{if(widget==null)widget=turnstile.render(verify,{sitekey:cfg.siteKey,action:'desk',size:'flexible'})}).catch(()=>err.textContent='Verification unavailable. Refresh the page.');
  }
  f.addEventListener('focusin',load,{once:true});
  f.addEventListener('submit',async e=>{
   e.preventDefault();e.stopImmediatePropagation();if(f.dataset.busy==='1')return;
   if(!f.reportValidity())return;
   const v=Object.fromEntries(new FormData(f)),group=cfg.groups.find(g=>g.title===v.service);
   if(!group){err.textContent='Choose an available service, or contact '+cfg.contact+'.';return}
   const challenge=widget!=null&&turnstile.getResponse(widget);
   if(!challenge){load();err.textContent='Complete verification and submit again.';return}
   const sub=f.querySelector('[type=submit]');const newsletter=window.AssurEnquiryNewsletter?.capture(f);
   f.dataset.busy='1';if(sub)sub.disabled=true;
   err.textContent='Registering your enquiry…';nonce=nonce||crypto.randomUUID();
   try{
    const data={name:v.name,company:v.company,email:v.email,phone:v.phone,group:v.service,service:group.services[0],summary:v.message,consent:true,requestId:nonce,version:cfg.version,general:true};
    const a=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'consult',data,challenge})});
    const out=await a.json();if(!out.ok)throw Error(out.error);
    err.textContent='Thank you. Your reference is '+out.receipt+'.';nonce=null;
    if(newsletter)window.AssurEnquiryNewsletter.complete(newsletter);
    if(window.showEnquirySuccess&&window.assurDeskSite)window.showEnquirySuccess(window.assurDeskSite,v.name,v,out.receipt);
    else err.scrollIntoView({block:'nearest'});
    f.reset();
   }catch(e){err.textContent=e.message||'Please check with us before resubmitting.'}
   finally{f.dataset.busy='';if(sub)sub.disabled=false;turnstile.reset(widget)}
  },true)
 }
 attach();const obs=new MutationObserver(attach);obs.observe(document.body,{childList:true,subtree:true});
}
setUp().catch(()=>{});
