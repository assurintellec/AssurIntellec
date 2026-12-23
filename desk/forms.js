'use strict';
const $=id=>document.getElementById(id);
const reg=$('registration'),talk=$('conversation'),fields=reg.elements;
let cfg,mode,widget,entry;
const token=new URLSearchParams(location.hash.slice(1)).get('access');
if(token)history.replaceState(null,'',location.pathname);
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
fields.group.onchange=fillServices;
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
  reg.reset();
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
async function start(){
 if(token)return message();
 cfg=await call();
 $('contact').textContent=cfg.contact;$('contact').href='mailto:'+cfg.contact;
 if(!cfg.open){$('notice').textContent='Registration is paused. Contact '+cfg.contact+' for assistance.';return;}
 fields.area.add(new Option('Select department',''));for(const area of cfg.areas)fields.area.add(new Option(area,area));
 $('policy').textContent=cfg.notice;
 const query=new URLSearchParams(location.search),form=query.get('form');
 const hiring=cfg.groups.some(g=>g.id==='2');
 $('apply').hidden=$('hire').hidden=!hiring;
 fields.group.replaceChildren(new Option('Choose a division',''),...cfg.groups.map(g=>new Option(g.title,g.title,false,g.id===query.get('group'))));
 switchTo(hiring&&['hire','apply'].includes(form)?form:'consult');
 $('notice').hidden=true;$('forms').hidden=false;
 const script=document.createElement('script');
 script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
 script.onload=()=>{widget=window.turnstile.render('#verification',{sitekey:cfg.siteKey,action:'desk',size:'flexible',theme:'light','error-callback':()=>error(Error('Verification unavailable. Refresh the page and retry.'))})};
 script.onerror=()=>error(Error('Verification could not load. Please refresh.'));document.head.append(script);
}
start().catch(e=>{$('notice').hidden=true;error(e);});
