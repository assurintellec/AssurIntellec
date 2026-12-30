import {locationMarkup,mapControl} from './security.js';
const $=id=>document.getElementById(id);
const purpose=new URL(location.href).searchParams.get('purpose');
const title={join:'Create an account',login:'Upgrade a client account',passwordLogin:'Sign in',passwordResetStart:'Reset a password'};
const fail=e=>{$('feedback').hidden=false;$('feedback').textContent=e.message};
async function check(){
 if(!Object.hasOwn(title,purpose))throw Error('Start the security check from Consulting Desk.');
 $('heading').textContent=title[purpose];
 const api='/api/desk/v1',cfg=await (await fetch(api,{cache:'no-store'})).json();
 if(!cfg.ok)throw Error('Desk is unavailable.');
 let read=()=>({});
 if(purpose==='join'){
  if(!cfg.open)throw Error('Registration is paused.');
  $('pin').innerHTML=locationMarkup+'<div class="note"></div><label class="tick"><input id="agree" type="checkbox" required>I consent to saving this location with my registration.</label>';
  $('pin').querySelector('.note').textContent=cfg.notice;
  read=mapControl($('pin'),cfg.mapEmbedKey);
 }
 const script=document.createElement('script');
 script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
 await new Promise((ok,no)=>{script.onload=ok;script.onerror=()=>no(Error('Reload to retry the security check.'));document.head.append(script)});
 $('pair').hidden=false;
 const widget=turnstile.render('#check',{sitekey:cfg.siteKey,action:'desk',size:'flexible'});
 $('pair').onsubmit=async e=>{
  e.preventDefault();$('feedback').hidden=true;const b=e.submitter;b.disabled=true;
  try{
   const data={purpose,...read(),version:cfg.version,consent:!!$('agree')?.checked};
   const out=await (await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'desktopVerify',data,challenge:turnstile.getResponse(widget)})})).json();
   if(!out.ok)throw Error(out.error);
   $('pair').remove();$('result').hidden=false;$('code').value=out.code;
   $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(out.code);$('copy').textContent='Copied'}catch{$('code').select()}};
   setTimeout(()=>{$('result').remove();fail(Error('Code expired. Start a fresh check in the app.'))},180000);
  }catch(err){fail(err);turnstile.reset(widget);b.disabled=false}
 };
}
check().catch(fail);
