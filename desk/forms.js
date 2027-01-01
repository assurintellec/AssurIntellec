import {credentials,locationMarkup,mapControl,sharing} from './security.js';
'use strict';
const $=id=>document.getElementById(id);
const reg=$('registration'),talk=$('conversation'),fields=reg.elements;
let cfg,mode,widget,entry;
const token=new URLSearchParams(location.hash.slice(1)).get('access');
const verifyKey=new URLSearchParams(location.hash.slice(1)).get('verify');const resetKey=new URLSearchParams(location.hash.slice(1)).get('reset');if(token||verifyKey||resetKey)history.replaceState(null,'',location.pathname+location.search);
const id=crypto.randomUUID();
async function call(op,data,challenge){
 const timed=op==='begin', controller=timed?new AbortController():null;
 const timer=timed?setTimeout(()=>controller.abort(),35000):null;
 try{
  const response=await fetch('/api/desk/v1',{cache:'no-store',signal:controller?.signal,...(op?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,data,challenge})}:{})});
  const out=await response.json().catch(()=>null);
  if(!response.ok||!out?.ok){
   const ref=timed&&(out?.reference||response.headers.get('cf-ray'));
   const message=out?.error||(timed?'Could not confirm email verification (HTTP '+response.status+'). Please retry.':'The desk is unavailable. Please contact the consulting team.');
   throw Object.assign(Error(message+(ref&&!out?.code?' Reference '+ref+'.':'')),{code:out?.code})
  }
  return out
 }catch(err){
  if(controller?.signal.aborted)throw Error('The email request timed out. Check your inbox and spam folder. If nothing arrives, try again after one minute.');
  if(timed&&err instanceof TypeError)throw Error('The connection was interrupted. Check your inbox and internet connection before trying again.');
  throw err
 }finally{if(timed)clearTimeout(timer)}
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
 document.querySelector('aside').classList.remove('features');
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
 if(noUpload73){fields.file.disabled=true;fields.file.closest('label').hidden=true;fields.file.value=''}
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
  if(mode==='apply'&&!noUpload73)data.cv=await pdf(fields.file.files[0]);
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
 function draw(){
  try{
   widget=turnstile.render(target,{sitekey:cfg.siteKey,action:'desk',size:'flexible',theme:'light',
    'error-callback':()=>{error(Error('The security check could not load. Refresh the page to retry.'))}
   })
  }catch{error(Error('The security check could not load. Refresh the page to retry.'))}
 }
 if(window.turnstile){draw();return}
 const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.onload=draw;s.onerror=()=>error(Error('Verification unavailable. Please refresh.'));document.head.append(s)
}
const panel=$('account');
function gate(){
 $('notice').hidden=true;panel.hidden=false;
 function signInIntro(){
  intro('Your consulting','desk.','Keep your requests, applications and documents together under one AssurIntellec client ID.',[
    'Track consulting requests and references','Download forms and return documents','Apply for roles or register a vacancy'
  ]);
  document.querySelector('aside').classList.add('features');
 }
 signInIntro();
 let pollTimer=null;
 const stopPoll=()=>{if(pollTimer){clearInterval(pollTimer);pollTimer=null}};
 function showPhone(challenge){
  stopPoll();if(!challenge?.configured||!challenge.pollToken){panel.innerHTML='<h2>Mobile verification unavailable</h2><p>WhatsApp mobile verification is not configured. Please contact AssurIntellec before continuing.</p><a href="./index.html">Return to account page</a>';return}
  panel.innerHTML='<div class="overline">Mobile verification</div><h2>Send this code on WhatsApp</h2><p>Open WhatsApp using the button below and send the pre-filled message from the same mobile number you entered during registration.</p><p class="hint">Verification code (expires in 5 minutes)</p><h2 id="phoneCode"></h2><div class="actions"><a class="button primary" id="waSend" target="_blank" rel="noopener noreferrer">Open WhatsApp and send message →</a></div><p id="phoneState" role="status" aria-live="polite">Waiting for your WhatsApp message…</p><p class="hint">Keep this page open while we check your message.</p>';
  $('phoneCode').textContent=challenge.code;$('waSend').href=challenge.whatsappUrl;
  const limit=Date.parse(challenge.expiresAt)||Date.now()+300000;
  let polling=false;
  const poll=async()=>{if(polling)return;polling=true;if(Date.now()>=limit+5000){stopPoll();$('phoneState').innerHTML='Verification expired. <a href="./index.html">Return to your account</a>';return}try{const r=await call('phoneStatus',{pollToken:challenge.pollToken});if(r.verified){stopPoll();$('phoneState').textContent='Mobile number verified successfully. You can now sign in and finish authenticator setup.';const a=document.createElement('a');a.href=location.pathname+location.search;a.textContent='Continue to secure login →';$('phoneState').after(a)}else if(r.expired){stopPoll();$('phoneState').innerHTML='This verification expired. <a href="./index.html">Return to your account</a>'}}catch{$('phoneState').textContent='Reconnecting to check your message…'}finally{polling=false}};
  poll();pollTimer=setInterval(poll,3000);
 }
 async function beginTotp(authToken,setup){
  let qr, instructions, setupKey;
  if(setup){
   const started=await call('totpStart',{authToken});setupKey=started.secret;
   try{
    const {authenticatorQR}=await import('./vendor/authenticator-qr-4.5.js');
    qr=authenticatorQR(started.otpauth);
   }catch{
    throw Error('Your QR code could not load. Refresh the page and sign in again.');
   }
   instructions=`<div class="auth-setup">
    <div id="authQR"></div>
    <div class="auth-guide">
     <p>Open <strong>Google Authenticator</strong> on your phone.</p>
     <p>Tap <strong>+</strong>, choose <strong>Scan a QR code</strong> and scan the square on this screen.</p>
     <p>Enter the six-digit code shown for <strong>AssurIntellec</strong> below.</p>
     <p class="hint">Keep this QR code private. On the same phone, use the setup key below.</p>
    </div>
   </div>`;
  }else{
   instructions='<p>Open Google Authenticator and enter the current six-digit code for AssurIntellec.</p>';
  }
  panel.innerHTML='<div class="overline">Two-step verification</div><h2>'+(setup?'Set up Google Authenticator':'Enter your authenticator code')+'</h2>'+instructions+'<form id="totpForm">'+boxField('code','Six-digit code',6,'text','pattern="[0-9]{6}" inputmode="numeric" autocomplete="one-time-code" required')+'<button class="primary">'+(setup?'Enable two-step verification':'Verify and sign in')+'</button></form><p class="hint">The code changes every 30 seconds. Check your device clock if a valid code is rejected.</p>';
  if(setup){
   $('authQR').append(qr);
   const manual=document.createElement('details');
   manual.innerHTML='<summary>Use a setup key on this device</summary><p class="hint">Choose Enter a setup key in Google Authenticator, name the account AssurIntellec and select Time based. Never share this key.</p><code></code>';
   manual.addEventListener('toggle',()=>{manual.querySelector('code').textContent=manual.open?setupKey:''});
   window.addEventListener('blur',()=>{manual.open=false},{once:true});
   $('totpForm').before(manual);
  }
  panel.insertAdjacentHTML('beforeend','<p><a href="./index.html">Back to sign in</a></p>');
  panel.scrollIntoView({block:'start',behavior:'instant'});
  $('totpForm').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{const out=await call(setup?'totpEnable':'totpVerify',{authToken,code:e.target.elements.code.value});if(setup&&out.recoveryCodes){panel.innerHTML='<div class="overline">Save your recovery codes</div><h2>Keep these codes private</h2><p>Each code can be used once if you lose access to Google Authenticator. They are shown only now. Save them in a password manager or offline secure location.</p><textarea id="recoveryCodes" rows="8" readonly></textarea><label class="tick"><input type="checkbox" id="savedRecovery">I have saved these recovery codes in a safe place.</label><button class="primary" id="finishRecovery" disabled>Continue to my account</button>';$('recoveryCodes').value=out.recoveryCodes.join('\n');$('recoveryCodes').onclick=e=>e.target.select();$('savedRecovery').onchange=e=>{$('finishRecovery').disabled=!e.target.checked};$('finishRecovery').onclick=()=>location.replace(location.pathname+location.search)}else location.replace(location.pathname+location.search)}catch(ex){error(ex);b.disabled=false}};
  if(!setup){const recovery=document.createElement('button');recovery.type='button';recovery.textContent='Use a recovery code instead';recovery.onclick=()=>{panel.innerHTML='<div class="overline">Account recovery</div><h2>Use a recovery code</h2><p>Enter one unused code that you saved when setting up your authenticator.</p><form id="recoveryForm">'+boxField('code','Recovery code',19,'text','autocomplete="one-time-code" required')+'<button class="primary">Verify recovery code</button></form>';$('recoveryForm').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{await call('recoveryVerify',{authToken,code:e.target.elements.code.value});location.replace(location.pathname+location.search)}catch(ex){error(ex);b.disabled=false}}};panel.append(recovery)}
 }
 if(resetKey){
  panel.innerHTML='<div class="overline">Account recovery</div><h2>Set a new password</h2><form id="resetForm">'+boxField('password','New password (15+ characters)',128,'password','minlength="15" autocomplete="new-password" required')+boxField('confirmPassword','Confirm new password',128,'password','minlength="15" autocomplete="new-password" required')+'<button class="primary">Reset password</button></form>';
  credentials($('resetForm'),true);
  $('resetForm').onsubmit=async e=>{e.preventDefault();const f=e.target,b=f.querySelector('button.primary');if(f.elements.password.value!==f.elements.confirmPassword.value)return error(Error('Passwords do not match.'));b.disabled=true;try{await call('passwordResetFinish',{token:resetKey,password:f.elements.password.value});panel.innerHTML='<h2>Password updated</h2><p>Sign in using your new password and Google Authenticator.</p><a href="./index.html">Go to login →</a>'}catch(ex){error(ex);b.disabled=false}};return
 }
 if(verifyKey){
  panel.innerHTML='<div class="overline">Email verification</div><h2>Enter your email code</h2><p>Use the six-digit code in the verification email. The link and code expire after 15 minutes.</p><form id="verify">'+boxField('code','One-time code',6,'text','pattern="[0-9]{6}" inputmode="numeric" autocomplete="one-time-code" required')+'<div class="actions"><button class="primary">Verify email</button><a href="./index.html">Start again</a></div></form>';
  $('verify').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{const out=await call('verify',{token:verifyKey,code:e.target.elements.code.value});if(out.phoneChallenge)showPhone(out.phoneChallenge);else panel.innerHTML='<h2>Email verified</h2><p>'+safe(out.notice||'Please sign in to continue.')+'</p><a href="./index.html">Continue →</a>'}catch(ex){error(ex);b.disabled=false}};return
 }
 panel.innerHTML='<nav class="gate-tabs" aria-label="Account access"><button type="button" id="loginTab">Sign in</button><button type="button" id="joinTab">Create account</button></nav><form id="begin" method="post"><h2 id="gateTitle"></h2>'+boxField('email','Email address',160,'email','required autocomplete="username" placeholder="you@company.com"')+'<div id="extra"></div><div id="check"></div><p id="sendState" role="status" aria-live="polite" hidden></p><button type="submit" class="primary" id="submitGate">Sign in securely</button></form><div class="gate-tools"><button type="button" id="forgotPassword">Forgot password?</button><button type="button" id="legacyUpgrade">Upgrade an older account</button></div>';
 $('joinTab').hidden=!cfg.open;
 let gateMode='login', registrationAddress,readPin,checkPassword;
 const form=$('begin'),submit=$('submitGate'),sendState=$('sendState');
 const guide='We’ll email a link and a six-digit code. Both expire in 15 minutes.';
 let sending=false;
 function status(message,invalid=false){
  sendState.hidden=!message;
  sendState.textContent=message;
  sendState.classList.toggle('problem',invalid)
 }
 // Native validation can block submission before the submit handler runs.
 form.addEventListener('invalid',e=>{
  if(form.querySelector(':invalid')!==e.target)return;
  const field=e.target;
  const label=field.labels?.[0]?.textContent.trim().split('\n')[0].slice(0,60)||field.name;
  const message=field.name==='consent'?'Please review the notice and tick the consent box to continue.':label+' — '+field.validationMessage;
  status(message,true);
  const note=document.createElement('small');
  note.id='fieldIssue';note.setAttribute('role','alert');note.textContent=message;
  $('fieldIssue')?.remove();
  const anchor=field.closest('label')||field.closest('.city-control')||field;
  anchor.after(note)
 },true);
 function clearIssue(){
  if($('fieldIssue')){$('fieldIssue').remove();status(gateMode==='join'?guide:'')}
 }
 form.addEventListener('input',clearIssue);
 form.addEventListener('change',clearIssue);
 function resetCheck(){
  if(widget!=null){try{window.turnstile.reset(widget)}catch{error(Error('Refresh this page to restart the security check.'))}}
 }
 function requested(out,mail){
  form.elements.password.value=form.elements.confirmPassword.value='';
  const heading=$('gateTitle');
  const section=document.createElement('section');
  section.id='mailResult';
  section.innerHTML='<div class="overline">Email verification</div><div id="mailHeading"></div><p>Look for <strong>AssurIntellec | Verify your email</strong> in your inbox and spam folder.</p><p class="note">Open the link in that email and enter its six-digit code within 15 minutes. Use the most recent email. Never share the link or code.</p><p>If you request another code, use the latest email.</p><div class="actions"><button type="button" id="retryMail" class="primary" disabled>Try again</button><a href="./index.html">Sign in</a></div><p class="hint" id="mailRef"></p>';
  $('gateTitle').textContent='Check your email';heading.tabIndex=-1;
  section.querySelector('#mailHeading').replaceWith(heading);
  const destination=document.createElement('p');
  destination.textContent=mail;destination.className='destination';
  section.querySelector('h2').after(destination);
  for(const child of panel.children)child.hidden=true;
  panel.append(section);
  section.querySelector('h2').focus();
  $('mailRef').textContent=out.reference?'Support reference '+out.reference:'';
  const retry=$('retryMail'),ready=Date.now()+60000;
  function tick(){
   const left=Math.ceil((ready-Date.now())/1000);
   retry.disabled=left>0;
   retry.textContent=left>0?'Try again in '+left+' s':'Review details and try again';
   if(left>0&&retry.isConnected)setTimeout(tick,1000)
  }
  tick();
  retry.onclick=()=>{
   section.remove();heading.textContent='Create your client account';form.prepend(heading);
   for(const child of panel.children)child.hidden=false;
   status('Review your details, re-enter your password and complete the security check.');
   resetCheck();form.elements.email.focus()
  }
 }
 function tab(join){
  if(sending)return;
  clearIssue();status(join?guide:'');$('duplicateLinks')?.remove();
  registrationAddress?.destroy();
  registrationAddress=null;
  gateMode=join?'join':'login';error(null);$('loginTab').setAttribute('aria-pressed',String(!join));$('joinTab').setAttribute('aria-pressed',String(join));$('legacyUpgrade').hidden=join;$('forgotPassword').hidden=join;
  $('gateTitle').textContent=join?'Create your client account':'Welcome back';
  $('submitGate').textContent=join?'Send email verification →':'Continue to verification →';
  form.dataset.mode=gateMode;
  if(join)intro('Get your','client ID.','Use one email and one WhatsApp number for your account. Each can be registered only once.',[
   'Add your details and confirm your location','Verify your email and WhatsApp number','Set up Google Authenticator at first sign-in'
  ]);
  else signInIntro();
  $('extra').innerHTML=join?deskAddress.markup+'<h3>Account security</h3><div class="fields">'+
   boxField('password','Create password',128,'password','minlength="15" required')+
   boxField('confirmPassword','Confirm password',128,'password','minlength="15" required')+
   '</div>'+locationMarkup+'<div class="note">'+safe(cfg.notice)+'</div><label class="tick"><input type="checkbox" name="consent" required>I agree to share my details and this location with AssurIntellec for client service.</label>':
   '<div class="fields">'+boxField('password','Password',128,'password','required placeholder="Enter your password"')+'</div>';
  if(join){
    registrationAddress=deskAddress.mount(form);
    readPin=mapControl(form,cfg.mapEmbedKey);
  }
  checkPassword=credentials(form,join,()=>registrationAddress?.profile()||{});

 }
 $('loginTab').onclick=()=>tab(false);$('joinTab').onclick=()=>tab(true);
 // Consume the homepage shortcut once. Later verification links should return to login.
 const entryURL=new URL(location.href);
 const intent=entryURL.searchParams.get('auth');
 if(intent==='signup'||intent==='login'){
  entryURL.searchParams.delete('auth');
  history.replaceState(history.state,'',entryURL);
 }
 tab(!!cfg.open&&intent==='signup');
 $('begin').onsubmit=async e=>{
  e.preventDefault();
  if(sending)return;
  error(null);clearIssue();
  const f=e.target, label=submit.textContent;
  sending=true;
  for(const b of [submit,$('loginTab'),$('joinTab'),$('forgotPassword'),$('legacyUpgrade')])b.disabled=true;
  try{
   $('duplicateLinks')?.remove();
   const turnstileToken=widget!=null&&window.turnstile?.getResponse(widget);
   if(!turnstileToken)throw Error('Complete the security check and press the button again.');
   const data=Object.fromEntries(new FormData(f));data.mode=gateMode;data.route=new URLSearchParams(location.search).get('form')||'';data.division=new URLSearchParams(location.search).get('group')||'';data.version=cfg.version;data.consent=!!data.consent;
   if(gateMode==='join'){
    registrationAddress.collect(data);
    const problem=checkPassword();if(problem)throw Error(problem);
    Object.assign(data,readPin());
    if(data.password!==data.confirmPassword)throw Error('Passwords do not match.');
    submit.textContent='Requesting email…';
    status('Please wait while we contact the mail service.');
    const out=await call('begin',data,turnstileToken);
    requested(out,data.email);
   }else{
    const out=await call('passwordLogin',{email:data.email,password:data.password},turnstileToken);
    form.elements.password.value='';
    if(out.needsPhone){showPhone(out.phoneChallenge);return}
    if(out.needsSetup||out.needsTotp){await beginTotp(out.authToken,!!out.needsSetup);return}
   }
  }catch(ex){
   if(gateMode==='join'){
    status(ex.message||'Unable to start verification. Try again.',true);
    if(ex.code==='ALREADY_REGISTERED'){
      const links=document.createElement('div');links.id='duplicateLinks';
      links.innerHTML='<button type="button">Go to sign in →</button>';
      links.firstChild.onclick=()=>{tab(false);resetCheck();form.elements.email.focus()};
      sendState.after(links);
    }
    sendState.scrollIntoView({block:'center'})
   }else error(ex);
   resetCheck()
  }finally{
   sending=false;
   submit.textContent=label;
   for(const b of [submit,$('loginTab'),$('joinTab'),$('forgotPassword'),$('legacyUpgrade')])if(b)b.disabled=false
  }
 };
 challengeBox('#check');
 $('legacyUpgrade').onclick=async()=>{
  error(null);const f=$('begin').elements,challenge=window.turnstile?.getResponse(widget);if(!f.email.value||!f.password.value)return error(Error('Enter your existing email address and choose a new password first.'));if(!challenge)return error(Error('Complete the security check first.'));
  const b=$('legacyUpgrade');b.disabled=true;try{await call('begin',{mode:'login',email:f.email.value,password:f.password.value},challenge);panel.innerHTML='<h2>Check your email</h2><p>We sent an email verification link and code if the account needs upgrading. Open it and follow the instructions.</p><a href="./index.html">Return to login</a>'}catch(ex){error(ex);b.disabled=false;if(widget!=null)window.turnstile.reset(widget)}
 };
 $('forgotPassword').onclick=async()=>{
  error(null);const f=$('begin').elements,challenge=window.turnstile?.getResponse(widget);if(!f.email.value)return error(Error('Enter your account email address first.'));if(!challenge)return error(Error('Complete the security check first.'));
  const b=$('forgotPassword');b.disabled=true;try{const out=await call('passwordResetStart',{email:f.email.value},challenge);panel.innerHTML='<h2>Check your email</h2><p>'+safe(out.notice)+'</p><a href="./index.html">Return to login</a>'}catch(ex){error(ex);b.disabled=false;if(widget!=null)window.turnstile.reset(widget)}
 };
}
function chooser(kind,id,types,limit){
 return '<form class="upload" data-kind="'+safe(kind)+'" data-id="'+safe(id)+'" data-limit="'+limit+'"><label>'+safe(kind==='Return'?'Upload completed form':kind)+' · '+safe(types.toUpperCase())+' · '+limit+' MB per file<input type="file" required accept=".'+types.split(',').map(t=>t==='jpg'?'jpg,.jpeg':t).join(',.')+'"></label><label class="tick"><input type="checkbox" required>I am authorised to share this file for this request.'+(kind==='Masked Aadhaar'?' I have hidden the first eight digits.':'')+'</label><button>Upload</button></form>'
}
let section73='files',noUpload73=false,feedVersion73=0,master73;
const amount73=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
const label73=d=>safe(String(d||'').slice(0,10));
const date73=iso=>safe(new Date(iso).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'}));
const empty73=s=>'<p class="hint blank73">'+s+'</p>';
const billKinds73=['Invoice','Quotation','Payment receipt'];
function file73(m,data){
 const access=data.policy,own=['Document','ID card','Masked Aadhaar','Return'].includes(m.kind);
 return '<article class="card73"><div class="overline">'+safe(m.kind)+' · '+label73(m.created)+'</div><h3>'+safe(m.name)+'</h3><p class="hint">'+safe(m.ext.toUpperCase())+' · '+amount73(+m.size)+'</p>'+
 (data.storage?'<div class="actions"><button data-get="'+safe(m.id)+'">Download</button>'+(own?'<button class="delete73" data-remove="'+safe(m.id)+'">Remove</button>':'')+'</div>'+
 (m.kind==='Form'&&!access.blocked?chooser('Return',m.id,m.types,Math.min(+m.limit,access.enabled?access.mb:10)):''):'<p class="hint">Downloads are paused. Your file is still listed.</p>')+'</article>'
}
function tab73(name){
 section73=name;
 for(const a of $('library').querySelectorAll('[data-tab]'))a.setAttribute('aria-pressed',String(a.dataset.tab===name));
 for(const a of $('library').querySelectorAll('[data-view]'))a.hidden=a.dataset.view!==name
}
function feed73(items){
 const n=items.filter(x=>!x.seen).length;
 $('inbox73').textContent='Inbox'+(n?' ('+n+')':'');
 const status=$('alert73');
 status.hidden=!n||section73==='messages';
 $('new73').textContent=n+' unread message'+(n===1?'':'s');
 const open=new Set(Array.from($('messages73').querySelectorAll('details[open]'),d=>d.dataset.mid));
 $('messages73').innerHTML=items.map(x=>'<details class="letter73" data-mid="'+safe(x.id)+'" '+(open.has(x.id)?'open':'')+'><summary>'+(x.seen?'':'<span>New</span> ')+safe(x.title)+'<small>'+date73(x.created)+'</small></summary><p>'+safe(x.message)+'</p>'+(x.seen?'<small>Read '+date73(x.seen)+'</small>':'<button data-read="'+safe(x.id)+'">Mark as read</button>')+'</details>').join('')||empty73('Messages from AssurIntellec will appear here.');
 $('docs').textContent='My documents'+(n?' · '+n+' unread':'');master73.messages=items
}
async function refresh73(){
 const fresh=await call('me',{});
 if(fresh.profile.id!==account.id){document.body.hidden=true;location.reload();return}
 library(fresh)
}
function library(data){
 const p=$('library');feedVersion73++;master73=data;
 const {policy,storage,papers,bills,legacy,requests}=data;
 if(data.paused){policy.enabled=false;policy.blocked=true}
 noUpload73=policy.blocked||!storage;
 const finance=m=>billKinds73.includes(m.kind);
 const uploads=storage&&policy.enabled?'<div class="send73"><h3>Upload a document</h3>'+chooser('Document','','pdf,jpg,png',policy.mb)+'</div>':empty73(!storage?'The office needs to reconnect private file storage. You can still read messages and issued billing records.':policy.blocked?'Uploads are paused for this account. You can still download your documents.':'Need to send a file? Ask the office to enable uploads for your client ID.');
 const pdfs=papers.filter(finance);
 p.innerHTML='<div id="alert73" role="status" hidden><strong id="new73"></strong><button data-tab="messages">Open inbox →</button></div>'+
 '<div class="tabs73" aria-label="Client sections"><button data-tab="files">Documents</button><button data-tab="bills">Invoices &amp; receipts</button><button data-tab="messages" id="inbox73">Inbox</button><button data-tab="requests">Requests</button></div>'+
 '<div class="refresh73"><span id="result73" role="status"></span><button data-refresh="yes">↻ Refresh</button></div>'+
 '<section data-view="files"><h2>My documents</h2>'+uploads+
 (papers.filter(m=>!finance(m)).map(m=>file73(m,data)).join('')||empty73('No documents here yet. Your invoices have their own tab.'))+
 legacy.map(x=>'<article class="card73"><h3>CV · '+safe(x.id)+'</h3><button data-cv="'+safe(x.id)+'">Download PDF</button></article>').join('')+
 (storage&&!policy.blocked&&data.ids?'<details><summary>Optional identity documents</summary><p>Upload only if requested. Hide the first eight digits on Aadhaar.</p>'+['Masked Aadhaar','ID card'].map(x=>chooser(x,'','pdf,jpg,png',1)).join('')+'</details>':'')+
 '</section><section data-view="bills" hidden><h2>Invoices &amp; receipts</h2>'+pdfs.map(m=>file73(m,data)).join('')+
 (bills.length?'<p class="hint">Issued records include quotations. Use your original email to respond to a quotation while it is valid.</p>':'')+
 bills.map((x,i)=>'<details class="letter73"><summary>'+safe(x.subject.replace(/^AssurIntellec \| /,''))+'<small>'+label73(x.created)+'</small></summary><p>'+safe(x.body)+'</p><button data-print="'+i+'">Print / Save PDF</button></details>').join('')+
 (!pdfs.length&&!bills.length?empty73('No billing records yet. Contact the office if an older invoice is missing.'):'')+
 '</section><section data-view="messages" hidden><h2>Private inbox</h2><div id="messages73"></div></section>'+
 '<section data-view="requests" hidden><h2>My requests</h2>'+ (requests.map(r=>'<article class="card73"><b>'+safe(r.service)+'</b><p class="hint">'+safe(r.id)+' · '+label73(r.created)+'</p></article>').join('')||empty73('No requests yet.'))+'</section>';
 tab73(section73);feed73(data.messages);
 p.querySelectorAll('form.upload').forEach(f=>f.onsubmit=async e=>{
  e.preventDefault();error(null);
  const file=f.querySelector('[type=file]').files[0],b=f.querySelector('button');b.disabled=true;b.textContent='Uploading…';
  try{
   if(!file||file.size>Number(f.dataset.limit)*1048576)throw Error('Choose a file no larger than '+f.dataset.limit+' MB.');
   const bytes=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.onerror=no;r.readAsDataURL(file)});
   await call('upload',{id:f.dataset.id,name:file.name,kind:f.dataset.kind,bytes,ext:file.name.split('.').at(-1).toLowerCase().replace('jpeg','jpg'),consent:true});
   f.reset();await refresh73();$('result73').textContent='Upload saved.'
  }catch(ex){error(ex)}finally{b.disabled=false;b.textContent='Upload'}
 });
 p.onclick=async e=>{
  const el=e.target.closest('button');if(!el||el.type==='submit'&&el.form)return;
  const a=el.dataset;error(null);el.disabled=true;
  try{
   if(a.tab){tab73(a.tab);feed73(data.messages)}
   if(a.refresh){await refresh73();$('result73').textContent='Up to date.'}
   if(a.read){const version=++feedVersion73,feed=await call('read73',{id:a.read});if(version===feedVersion73)feed73(feed.messages)}
   if(a.print!=null){
    const x=bills[+a.print],sheet=document.createElement('div');sheet.id='print73';sheet.textContent=x.subject+'\n'+x.created.slice(0,10)+'  ·  '+account.id+'\n\n'+x.body;
    document.body.append(sheet);try{window.print()}finally{sheet.remove()}
   }
   if(a.get||a.cv){
    const id=a.get||a.cv,r=await call(a.cv?'legacyCV73':'download',{id}),u=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.bytes),c=>c.charCodeAt(0))],{type:'application/octet-stream'})),link=document.createElement('a');
    link.href=u;link.download='AssurIntellec-'+id.slice(0,16)+'.'+r.ext;link.click();setTimeout(()=>URL.revokeObjectURL(u),20000)
   }
   if(a.remove&&confirm('Remove this upload from the portal? Copies already saved by the office are separate.')){await call('removeFile',{id:a.remove});await refresh73();$('result73').textContent='Upload removed.'}
  }catch(ex){error(ex)}finally{el.disabled=false}
 }
}
async function start(){
 if(token)return message();
 cfg=await call();$('contact').textContent=cfg.contact;$('contact').href='mailto:'+cfg.contact;
 if(verifyKey||resetKey)return gate();
 let data;try{data=await call('me',{})}catch(e){
  if(e.message==='Please sign in to your client account.')return gate();
  throw e
 }
 account=data.profile;panel.hidden=false;$('notice').hidden=true;
 panel.innerHTML='<div class="overline">Verified client</div><h2>'+safe(account.name)+'</h2><div class="note">'+safe(account.id+' · '+account.email)+'</div><div class="actions"><button id="services">New request</button><button id="docs">My documents</button><button id="out">Sign out</button></div>';
 panel.insertAdjacentHTML('beforeend','<details class="session-tools"><summary>Security and location</summary><p class="hint">The registration pin is saved with your account. Live sharing is optional and stops after 10 minutes or when you leave this tab.</p><button id="share">Share live location</button><p class="hint" role="status" id="sharingState">Live sharing is off.</p><button id="outAll">Sign out on all devices</button></details>');
 const stop=sharing(panel,call);
 const updates=typeof BroadcastChannel==='function'?new BroadcastChannel('desk-session'):null;
 const leave=()=>location.replace(location.pathname);
 document.addEventListener('visibilitychange',async()=>{
   if(document.hidden)return;
   try{
     const fresh=await call('sessionStatus',{});
     if(fresh.client!==account.id){document.body.hidden=true;leave()}
   }catch(e){
     if(e.message==='Please sign in to your client account.'){document.body.hidden=true;leave()}
   }
 });
 if(updates)updates.onmessage=()=>{document.body.hidden=true;leave()};
 if(data.sessionExpires)setTimeout(()=>{document.body.hidden=true;leave()},Math.max(0,data.sessionExpires-Date.now()+500));
 for(const key of ['out','outAll'])$(key).onclick=async()=>{
  if(key==='outAll'&&!confirm('End your sessions on all devices?'))return;
  $(key).disabled=true;
  try{stop();await call(key==='out'?'logout':'logoutAll',{});updates?.postMessage('signed-out');document.body.hidden=true;leave()}
  catch(ex){$(key).disabled=false;error(Error('Sign-out was not confirmed. Check your connection and try again.'))}
 };
 $('docs').onclick=()=>{$('forms').hidden=true;$('library').hidden=false;intro('Your private','documents.','Sign out before leaving a shared device.',['Read messages from our team','Find invoices and receipts','Upload requested documents'])};
 $('services').onclick=()=>{$('forms').hidden=false;$('library').hidden=true;switchTo(mode||'consult')};
 library(data);$('docs').click();
 setInterval(async()=>{
  if(document.hidden||!master73)return;
  const seq=feedVersion73;
  try{const fresh=await call('feed73',{});if(seq===feedVersion73&&fresh.client===account.id){feed73(fresh.messages);const count=fresh.messages.filter(x=>!x.seen).length;$('docs').textContent='My documents'+(count?' · '+count+' unread':'')}}
  catch(ex){if(ex.message.includes('sign in to your client')){document.body.hidden=true;leave()}}
 },120000);
 if(!cfg.open){$('services').hidden=true;return}
 fields.area.add(new Option('Select department',''));for(const a of cfg.areas)fields.area.add(new Option(a,a));
 $('policy').textContent=cfg.notice;
 const query=new URLSearchParams(location.search),form=query.get('form'),hiring=cfg.groups.some(g=>g.id==='2');
 $('apply').hidden=$('hire').hidden=!hiring;
 fields.group.replaceChildren(new Option('Choose a division',''),...cfg.groups.map(g=>new Option(g.title,g.title,false,g.id===query.get('group'))));
 mode=hiring&&['hire','apply'].includes(form)?form:'consult';
 
 const old=$('services').onclick;let loaded=false;
 $('services').onclick=()=>{old();if(!loaded){challengeBox('#verification');loaded=true}};
 if(form||query.has('group'))$('services').click();
 const requested=query.get('service'),division=cfg.groups.find(g=>g.id===query.get('group'));
 if(mode==='consult'&&requested&&division?.services.includes(requested)){
  fields.group.value=division.title;fillServices();fields.service.value=requested;dealFields()
 }
}
window.addEventListener("hashchange",()=>{if(location.hash)location.reload()});
start().catch(e=>{$('notice').hidden=true;error(e);});

