'use strict';
const $=id=>document.getElementById(id);
const reg=$('registration'),talk=$('conversation'),fields=reg.elements;
let cfg,mode,widget,entry;
const token=new URLSearchParams(location.hash.slice(1)).get('access');
const verifyKey=new URLSearchParams(location.hash.slice(1)).get('verify');if(token||verifyKey)history.replaceState(null,'',location.pathname+location.search);
const id=crypto.randomUUID();
async function call(op,data,challenge){
 const response=await fetch('/api/desk/v1',{cache:'no-store',...(op?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,data,challenge})}:{})});
 const out=await response.json().catch(()=>null);
 if(!out||!out.ok)throw Error(out?.error||'The desk is unavailable. Please contact the consulting team.');
 return out;
}
function error(e){
 $('feedback').hidden=!e;
 $('feedback').textContent=e?e.message||'Please check your connection.':'';
 if(e)$('feedback').focus();
}
function finish(title,note){
 $('forms').hidden=talk.hidden=$('notice').hidden=true;error(null);
 $('complete').hidden=false;$('done').textContent=title;$('receipt').textContent=note;scrollTo(0,0);
}
function intro(title,accent,lede,steps){
 const el=document.createElement('em');el.textContent=accent;
 $('headline').replaceChildren(title,document.createElement('br'),el);
 $('lede').textContent=lede;
 $('steps').replaceChildren(...steps.map(s=>{let li=document.createElement('li');li.textContent=s;return li}));
}
function switchTo(kind){
 $('transaction').hidden=true;$('transaction').replaceChildren();prefill();
 const hire=kind==='hire',consult=kind==='consult';mode=kind;
 for(const key of ['consult','apply','hire'])$(key).setAttribute('aria-pressed',String(kind===key));
 for(const box of reg.querySelectorAll('.business,.consulting,.talent,.hiring,.applying')){
   box.hidden=box.classList.contains('business')?kind==='apply':box.classList.contains('talent')?consult:!box.classList.contains(({apply:'applying',hire:'hiring',consult:'consulting'})[kind]);
   box.querySelector('input,select').disabled=box.hidden;
 }
 fields.company.required=hire;
 fields.consent.checked=false;
 if(consult){
  intro('Start a','conversation.','Choose a consulting service and tell us about your project.',['Describe your requirement','Receive a reference by email','Discuss a plan with our team']);
  $('title').textContent='Request a service';$('emailLabel').textContent='Email';$('cityLabel').textContent='Location';
  $('summaryLabel').textContent='What would you like to achieve?';$('privacyHelp').textContent='Avoid confidential documents, personal IDs and payment information in this first request.';
  $('submit').textContent='Register request →';fillServices();return
 }
 $('title').textContent=hire?'Register a vacancy':'Apply for a job';
 $('emailLabel').textContent=hire?'Work email':'Email address';
 $('roleLabel').textContent=hire?'Vacancy title':'Preferred role';
 $('cityLabel').textContent=hire?'Work location':'Preferred location';
 $('expLabel').textContent=hire?'Experience required':'Relevant experience';
 $('summaryLabel').textContent=hire?'Job description for applicants':'Your background and availability';
 $('privacyHelp').textContent=hire?'Enter one vacancy per submission. Keep confidential terms, internal notes and personal contact details out of the job description.':'Please omit government ID numbers, banking information, photographs and unrelated personal details.';
 $('submit').textContent=hire?'Register vacancy →':'Submit application →';
 if(hire)intro('Find your next','specialist.','Register an opening for review by our consulting team.',['Describe one role','We confirm the vacancy with you','We approach interested candidates']);
 else intro('Take your next','career step.','Tell us what you are looking for in pharma and life sciences.',['Send your profile','Review our terms by personal email','Receive employer details after approval']);
}
function fillServices(){
 const group=cfg.groups.find(g=>g.title===fields.group.value);
 fields.service.replaceChildren(new Option('Choose a service',''),...(group?.services||[]).map(t=>new Option(t,t)));
}
fields.service.onchange=dealFields;fields.group.onchange=()=>{fillServices();dealFields()};
$('consult').onclick=()=>{reg.reset();switchTo('consult');error(null)};
$('hire').onclick=() => {reg.reset();switchTo('hire');error(null)};
$('apply').onclick=() => {reg.reset();switchTo('apply');error(null)};
function pdf(file){
 if(!file)return Promise.resolve('');
 if(file.size>1048576||!/\.pdf$/i.test(file.name))throw Error('Please select a PDF up to 1 MB.');
 return new Promise((resolve,reject)=>{
  const read=new FileReader();read.onload=()=>resolve(read.result.split(',')[1]);read.onerror=()=>reject(Error('Please choose another PDF.'));read.readAsDataURL(file);
 });
}
reg.onsubmit=async e=>{
 e.preventDefault();error(null);
 const buttons=$('forms').querySelectorAll('button');
 try{
  const challenge=window.turnstile?.getResponse(widget);
  if(!challenge)throw Error('Please complete the verification first.');
  buttons.forEach(b=>b.disabled=true);
  const data=Object.fromEntries(new FormData(reg));delete data.file;delete data['cf-turnstile-response'];
  data.requestId=id;data.consent=fields.consent.checked;data.authorised=fields.authorised.checked;data.version=cfg.version;
  if(mode==='apply')data.cv=await pdf(fields.file.files[0]);
  const result=await call(mode,data,challenge);
  finish(mode==='consult'?'Request received':mode==='hire'?'Vacancy received':'Application received','Save your reference '+result.receipt+'. Our team will review it. For changes or deletion, contact '+cfg.contact+'.');
  reg.reset();$('library').hidden=true;accountReturn();
 }catch(err){error(err);if(widget!=null)window.turnstile.reset(widget);}
 finally{buttons.forEach(b=>b.disabled=false);}
};
async function message(){
 intro('Your private','message.','This link belongs to the recipient of our email. Please keep it private.',['Read the message','Choose your response','Receive a confirmation here']);
 entry=await call('lookup',{token});
 if(entry.contact){$('contact').textContent=entry.contact;$('contact').href='mailto:'+entry.contact;}
 const terms=entry.kind==='terms',withdraw=entry.kind==='withdraw';
 $('subject').textContent=withdraw?'Your agreement is recorded':entry.subject;
 $('details').textContent=withdraw?'You may withdraw permission to receive further details for this opportunity. Earlier emails cannot be recalled.':entry.body;
 $('expiration').textContent=entry.expires?'Link expires '+new Date(entry.expires).toLocaleString('en-IN')+'.':'';
 $('acceptLine').hidden=!terms;$('reply').required=!terms&&!withdraw;
 if(terms||withdraw)$('replyLabel').firstChild.textContent='Note for the recruiter (optional)';
 if(entry.kind==='quote'){
   intro('Review your','quotation.','This link is for your use only. Check the scope, total and terms before choosing.',['Review the document','Send one decision','Save your receipt or reference']);
   $('reply').required=false;$('replyLabel').firstChild.textContent='Optional note for AssurIntellec';
  }
  const actions=entry.kind==='quote'?[['Accepted','Accept quotation'],['Declined','Decline']]:terms?[['Agreed','Agree to these terms'],['Declined','Decline']]:withdraw?[['Withdrawn','Withdraw agreement']]:[['Reply','Send reply']];
 for(const [value,label] of actions){
  const b=document.createElement('button');b.type='submit';b.value=value;b.textContent=label;
  if(value!=='Declined')b.className='primary';$('decisions').append(b);
 }
 $('notice').hidden=true;talk.hidden=false;
}
talk.onsubmit=async e=>{
 e.preventDefault();error(null);if(!e.submitter)return;
 const decision=e.submitter.value;
 if(decision==='Agreed'&&!$('accept').checked)return error(Error('Please tick the agreement box first.'));
 if(['Accepted','Declined','Withdrawn'].includes(decision)&&!confirm(entry.kind==='quote'?'Submit your final decision on this quotation? This link can be used only once.':'Confirm this decision? The introduction will close.'))return;
 const buttons=talk.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
 try{
  await call('respond',{token,decision,confirm:entry.kind==='quote',accept:$('accept').checked,version:entry.version,note:$('reply').value});
  finish(decision==='Reply'?'Reply sent':'Decision recorded',decision==='Agreed'?'Our recruiter will review the next step. Keep the original email if you need to withdraw later.':'Thank you. The consulting team has received your response.');
 }catch(ex){error(ex);}finally{buttons.forEach(b=>b.disabled=false);}
};

let account;
const safe=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const boxField=(k,label,len=95,type='text',extra='required')=>'<label>'+label+'<input name="'+k+'" type="'+type+'" maxlength="'+len+'" '+extra+'></label>';
function prefill(){
 if(!account)return;
 for(const k of ['name','phone','email','city','company']){
  fields[k].value=account[k]==='Individual'?'':account[k];fields[k].readOnly=['name','email','phone'].includes(k)
 }
}
function dealFields(){
 const deal=cfg.groups.find(g=>g.id==='1')?.services.slice(-3).includes(fields.service.value);
 $('transaction').hidden=!deal;$('transaction').innerHTML=deal?'<h3>Transaction brief</h3><div class="fields">'+['sector','region','budget','timeline','mandate'].map((k,i)=>boxField(k,['Industry','Preferred region','Price or budget range','Desired timeline','Role or mandate'][i],125,'text',i<2?'required':'')).join('')+'</div><p class="hint">Use a range and a general description. Keep confidential company documents out of the first enquiry.</p>':''
}
function accountReturn(){const a=document.createElement('a');a.href=location.pathname;a.textContent='Back to your account →';$('complete').replaceChildren($('done'),$('receipt'),a)}
function challengeBox(target){
 function draw(){widget=turnstile.render(target,{sitekey:cfg.siteKey,action:'desk',size:'flexible',theme:'light'})}
 if(window.turnstile){draw();return}
 const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.onload=draw;s.onerror=()=>error(Error('Verification unavailable. Please refresh.'));document.head.append(s)
}
const panel=$('account');
function gate(){
 $('notice').hidden=true;panel.hidden=false;
 intro('Your client','account.','One verified email for your consulting requests, applications and documents.',['Enter your email','Open the private link','Confirm the six-digit code']);
 if(verifyKey){
  panel.innerHTML='<div class="overline">Email verification</div><h2>Enter your code</h2><p>Use the six digits in the email that brought you here. The link and code expire after ten minutes.</p><form id="verify">'+boxField('code','One-time code',6,'text','pattern="[0-9]{6}" inputmode="numeric" autocomplete="one-time-code" required')+'<div class="actions"><button class="primary">Verify &amp; continue</button><a href="./index.html">Request a fresh email</a></div></form>';
  $('verify').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{await call('verify',{token:verifyKey,code:e.target.elements.code.value});location.replace(location.pathname+location.search)}catch(ex){error(ex);b.disabled=false}};return
 }
 panel.innerHTML='<nav><button id="loginTab">Sign in</button><button id="joinTab">Create account</button></nav><form id="begin"><h2 id="gateTitle"></h2>'+boxField('email','Email address',160,'email')+'<div id="extra"></div><div id="check"></div><button class="primary">Send verification email →</button></form>';
 $('joinTab').hidden=!cfg.open;
 let mode;
 function tab(join){
  mode=join?'join':'login';error(null);$('loginTab').setAttribute('aria-pressed',String(!join));$('joinTab').setAttribute('aria-pressed',String(join));
  $('gateTitle').textContent=join?'Register your details':'Welcome back';
  $('extra').innerHTML=join?'<div class="fields">'+boxField('name','Full name')+boxField('phone','Mobile with country code',30,'tel')+boxField('company','Organisation or “Individual”',140)+boxField('address','Street address',220)+boxField('city','City')+boxField('state','State or region',90)+boxField('postal','PIN or postal code',16)+boxField('country','Country',75,'text','required value="India"')+'</div><h3>Current location</h3><p class="hint">Share your current coordinates with AssurIntellec. Use your device once or enter the coordinates yourself.</p><button type="button" id="geo">Use my location</button><div class="fields">'+boxField('lat','Latitude',18)+boxField('lng','Longitude',18)+'</div><div class="note">'+safe(cfg.notice)+'</div><label class="tick"><input type="checkbox" name="consent" required>I agree to share these details and current location with AssurIntellec for client service.</label>':'<p class="hint">We will email a private link and code to registered clients. New here? Create an account first.</p>';
  if(join){
   const f=$('begin').elements;f.lat.oninput=f.lng.oninput=()=>{$('geo').dataset.device=''};
   $('geo').onclick=()=>{if(!navigator.geolocation)return error(Error('Enter your coordinates manually.'));navigator.geolocation.getCurrentPosition(p=>{if(!$('geo'))return;f.lat.value=p.coords.latitude.toFixed(6);f.lng.value=p.coords.longitude.toFixed(6);$('geo').dataset.device='yes';$('geo').textContent='Location added';error(null)},()=>error(Error('Location unavailable. Enter current coordinates or grant location access.')),{timeout:10000,maximumAge:0})}
  }
 }
 $('loginTab').onclick=()=>tab(false);$('joinTab').onclick=()=>tab(true);tab(false);challengeBox('#check');
 $('begin').onsubmit=async e=>{
  e.preventDefault();error(null);const f=e.target,b=f.querySelector('.primary');b.disabled=true;
  try{
   const challenge=window.turnstile?.getResponse(widget);
   if(!challenge)throw Error('Complete verification first.');
   const data=Object.fromEntries(new FormData(f));data.mode=mode;data.route=new URLSearchParams(location.search).get("form")||"";data.division=new URLSearchParams(location.search).get("group")||"";data.version=cfg.version;data.consent=!!data.consent;data.location=$('geo')?.dataset.device?'Device':'Manual';
   await call('begin',data,challenge);
   panel.innerHTML='<div class="overline">Next step</div><h2>Check your email</h2><p>If your address is eligible, open the verification link and enter the code from that email within 10 minutes. Check your spam folder too.</p><p>New clients must choose Create account. Wait a minute before trying again.</p><a href="./index.html">Start again →</a>'
  }catch(ex){error(ex);if(widget!=null)turnstile.reset(widget);b.disabled=false}
 }
}
function chooser(kind,id,types,limit){
 return '<form class="upload" data-kind="'+safe(kind)+'" data-id="'+safe(id)+'" data-limit="'+limit+'"><label>'+safe(kind==='Return'?'Upload completed form':kind)+' · '+safe(types.toUpperCase())+' · '+limit+' MB per file<input type="file" required accept=".'+types.split(',').map(t=>t==='jpg'?'jpg,.jpeg':t).join(',.')+'"></label><label class="tick"><input type="checkbox" required>I am authorised to share this file for this request.'+(kind==='Masked Aadhaar'?' I have hidden the first eight digits.':'')+'</label><button>Upload</button></form>'
}
function library(data){
 const p=$('library');p.hidden=false;
 p.innerHTML='<h2>My documents</h2>'+(data.storage?(data.papers.map(m=>'<article><div class="overline">'+safe(m.kind)+' · '+safe(m.created.slice(0,10))+'</div><h3>'+safe(m.name)+'</h3><button data-get="'+safe(m.id)+'">Download '+safe(m.ext.toUpperCase())+'</button> '+(m.kind==='Form'?chooser('Return',m.id,m.types,m.limit):'<button data-remove="'+safe(m.id)+'">Remove</button>')+'</article>').join('')||'<p class="hint">Forms assigned by your consultant will appear here.</p>')+(data.ids?'<details><summary>Optional identity documents</summary><p>Only upload if requested. Use a masked copy. Never upload an unmasked Aadhaar card.</p>'+['Masked Aadhaar','ID card'].map(x=>chooser(x,'','pdf,jpg,png',1)).join('')+'</details>':''):'<p>Document storage is currently unavailable.</p>')+'<h2>My requests</h2>'+ (data.requests.map(r=>'<article><b>'+safe(r.service)+'</b><p class="hint">'+safe(r.id+' · '+r.created.slice(0,10))+'</p></article>').join('')||'<p class="hint">No requests yet.</p>');
 p.querySelectorAll('form.upload').forEach(f=>f.onsubmit=async e=>{
  e.preventDefault();error(null);const file=f.querySelector('[type=file]').files[0],b=f.querySelector('button');b.disabled=true;
  try{
   if(file.size>Number(f.dataset.limit)*1048576)throw Error('The file is larger than the permitted size.');
   const bytes=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.onerror=no;r.readAsDataURL(file)});
   await call('upload',{id:f.dataset.id,kind:f.dataset.kind,bytes,ext:file.name.split('.').at(-1).toLowerCase().replace('jpeg','jpg'),consent:true});library(await call('me',{}))
  }catch(ex){error(ex);b.disabled=false}
 });
 p.onclick=async e=>{
  const a=e.target.dataset;
  try{
   if(a.get){const r=await call('download',{id:a.get}),u=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.bytes),c=>c.charCodeAt(0))],{type:'application/octet-stream'})),link=document.createElement('a');link.href=u;link.download='AssurIntellec-'+a.get.slice(0,10)+'.'+r.ext;link.click();setTimeout(()=>URL.revokeObjectURL(u),20000)}
   if(a.remove&&confirm('Remove this online upload? Any copy already saved by the office remains separate.')){await call('removeFile',{id:a.remove});library(await call('me',{}))}
  }catch(ex){error(ex)}
 }
}
async function start(){
 if(token)return message();
 cfg=await call();$('contact').textContent=cfg.contact;$('contact').href='mailto:'+cfg.contact;
 if(verifyKey)return gate();
 let data;try{data=await call('me',{})}catch{return gate()}
 account=data.profile;panel.hidden=false;$('notice').hidden=true;
 panel.innerHTML='<div class="overline">Verified client</div><h2>'+safe(account.name)+'</h2><div class="note">'+safe(account.id+' · '+account.email)+'</div><div class="actions"><button id="services">New request</button><button id="docs">My documents</button><button id="out">Sign out</button></div>';
 $('out').onclick=async()=>{try{await call('logout',{});location.replace(location.pathname)}catch(ex){error(ex)}};
 $('docs').onclick=()=>{$('forms').hidden=true;$('library').hidden=false;intro('Your private','documents.','Sign out before leaving a shared device.',['Download a form','Complete the required fields','Upload your response'])};
 $('services').onclick=()=>{$('forms').hidden=false;$('library').hidden=true;switchTo(mode||'consult')};
 library(data);$('docs').click();
 if(!cfg.open){$('services').hidden=true;return}
 fields.area.add(new Option('Select department',''));for(const a of cfg.areas)fields.area.add(new Option(a,a));
 $('policy').textContent=cfg.notice;
 const query=new URLSearchParams(location.search),form=query.get('form'),hiring=cfg.groups.some(g=>g.id==='2');
 $('apply').hidden=$('hire').hidden=!hiring;
 fields.group.replaceChildren(new Option('Choose a division',''),...cfg.groups.map(g=>new Option(g.title,g.title,false,g.id===query.get('group'))));
 mode=hiring&&['hire','apply'].includes(form)?form:'consult';
 
 const old=$('services').onclick;let loaded=false;
 $('services').onclick=()=>{old();if(!loaded){challengeBox('#verification');loaded=true}};
 if(form||query.has('group'))$('services').click()
}
window.addEventListener("hashchange",()=>{if(location.hash)location.reload()});
start().catch(e=>{$('notice').hidden=true;error(e);});

