'use strict';
(function(){
const base='https://www.assurintellec.in/',desk=base+'desk/index.html',groups=window.catalogue;
const one=q=>document.querySelector(q),main=one('main'),native=location.protocol==='file:';
const svg={
 home:'M3 11L12 3l9 8v10h-6v-7H9v7H3z',back:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',search:'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
 saved:'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4z',account:'M4 21v-2q0-5 8-5t8 5v2M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 phone:'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2M10 18h4',arrow:'M4 12h16M13 5l7 7-7 7',
 0:'M3 21V7l9-4v18H3m9-11 9-3v14h-9M7 10v1m0 4v1m10-4v1m0 3v1',
 1:'M3 20h18M5 16v-5m6 5V8m6 8V5M3 8l7-4 4 1 6-3',
 2:'M2 21v-3q0-4 6-4t6 4v3m3-7q5 0 5 4v3M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 4a3 3 0 0 1 0 6',
 3:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
 4:'M8 3h8m-6 0v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
 5:'M7 3l6 2-3 9-6-2zM12 8q9 1 8 8-1 5-7 5H4M6 17h7',
 6:'M3 21V10l6-4v5l6-4v5l2-9h3l1 18H3m4-5h1m4 0h1m4 0h1',
 mail:'M2 5h20v14H2zM2 6l10 8 10-8',box:'M3 6h18v15H3zM8 6V3h8v3M3 12h18m-11 0v2h4v-2'};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+svg[k]+'"/></svg>';
const esc=x=>String(x||'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const all=[];groups.forEach(g=>g.services.forEach(s=>all.push(Object.assign({},s,{group:g}))));
const find=id=>all.find(s=>s.id===id);
let saved=[],keyword='',toastTimer,offer=null;
try{saved=JSON.parse(localStorage.getItem('ai.saves')||'[]').filter(find)}catch{saved=[]}
function notice(s){const el=one('#toast');el.textContent=s;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,2700)}
const button=(id,title,style='primary')=>'<button class="'+style+'" data-action="'+id+'">'+title+'</button>';
const anchor=(url,text,style='primary')=>'<a class="'+style+'" href="'+esc(url)+'">'+text+'</a>';
const row=(id,k,title,sub='')=>button(id,'<span class="tile">'+icon(k)+'</span><span>'+esc(title)+(sub?'<span class="small">'+esc(sub)+'</span>':'')+'</span>'+icon('next'),'row');
const service=s=>row('s'+s.id,s.group.id,s.title,s.group.title);
const hero=(label,h,sub='')=>'<div class="hero"><div class="eyebrow">'+esc(label)+'</div><h1>'+h+'</h1>'+(sub?'<p>'+esc(sub)+'</p>':'')+'</div>';
const header=(a,b='')=>'<div class="head"><h2>'+esc(a)+'</h2><span class="sub">'+esc(b)+'</span></div>';
const back=()=>button('back',icon('back')+'Back','back');
const list=items=>'<div class="list">'+items.join('')+'</div>';
function install(){
 const links=window.storeLinks||{};let out='';
 if(/^https:\/\/play\.google\.com\/store\/apps\/details\?id=[\w.]+$/.test(links.android))out+=anchor(links.android,'Google Play','primary full');
 if(/^https:\/\/apps\.apple\.com\/[\w./-]+$/.test(links.ios))out+=anchor(links.ios,'App Store','primary full');
 return out;
}
function showResults(){
 const words=keyword.toLowerCase().trim().split(/\s+/);
 const items=all.filter(s=>{const hay=[s.title,s.group.title,s.body,s.points.join(' ')].join(' ').toLowerCase();return words.every(q=>hay.includes(q))});
 const top=all.filter(s=>items.includes(s)&&words.every(q=>s.title.toLowerCase().includes(q)));
 const v=top.concat(items.filter(s=>!top.includes(s)));
 one('#matches').innerHTML=header(v.length===1?'1 service':v.length+' services')+(v.length?list(v.map(service)):'<p>Try a broader term such as GMP, recruitment or sourcing.</p>');
}
function render(){
 const page=location.hash.slice(1)||'home',g=groups.find(x=>page==='g'+x.id),s=page.startsWith('s')&&find(page.slice(1));
 let out='',selected=page;
 if(g){
  selected='home';
  out=back()+hero('Division 0'+(+g.id+1),esc(g.title),g.description)+header('Services',g.services.length+' options')+list(g.services.map(x=>row('s'+x.id,g.id,x.title)))+
   '<div class="pane"><h2>How we work</h2><ol>'+g.steps.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ol></div>'+anchor(base+'service-'+g.slug+'.html','Read the full division overview','secondary full');
 }else if(s){
  const group=s.group,id=s.id;
  selected='home';
  const dest=desk+'?group='+group.id+'&service='+encodeURIComponent(s.title);
  out=back()+hero(group.title,esc(s.title))+'<div class="actions">'+anchor(dest,'Request service '+icon('arrow'))+button('toggle:'+id,icon('saved')+(saved.includes(id)?'Saved':'Save'),'secondary')+'</div>'+
   '<div class="pane"><h2>Overview</h2>'+s.body.split('\n\n').map(x=>'<p>'+esc(x)+'</p>').join('')+
   (s.points.length?'<h3>Scope of support</h3><ul>'+s.points.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'')+'</div>';
  if(group.id==='2')out+=anchor(desk+'?form=apply','Apply for a position','secondary full')+anchor(desk+'?form=hire','Register a vacancy','secondary full');
  out+=button('g'+group.id,'All '+esc(group.title)+' services','secondary full')+'<p class="sub">Requests open your secure AssurIntellec account in the browser.</p>';
 }else if(page==='search'){
  out=header('Find a service')+'<input type="search" id="search" aria-label="Search all services" placeholder="Name, topic or keyword" autocomplete="off" value="'+esc(keyword)+'"><div id="matches" aria-live="polite"></div>';
 }else if(page==='saved'){
  out=hero('My shortlist','Saved <em>services</em>',saved.length?'Saved only on this device.':'Keep services together for your next discussion.')+
  (saved.length?list(saved.map(id=>service(find(id))))+'<div class="pane"><h2>Prepare your enquiry</h2><p>Choose a service to send a request. Include your objective, location and preferred timeline. Submit confidential documents only through your account.</p>'+button('clear','Clear shortlist','link')+'</div>':button('search','Explore the catalogue','primary full'));
 }else if(page==='account'){
  out=hero('Client account','Your <em>workspace</em>','Review your documents, start a request or check an application.')+
   anchor(desk+'?auth=login','Sign in '+icon('arrow'),'primary full')+anchor(desk+'?auth=signup','Create account','secondary full')+
   '<p class="small">Account actions open in your secure browser. Use Sign out there to end your session.</p>'+header('Quick actions')+
   list([anchor(desk+'?form=apply',icon(2)+' Apply for a job','secondary'),anchor(desk+'?form=hire',icon('box')+' Register a vacancy','secondary'),anchor(desk,icon('saved')+' My documents','secondary'),anchor(base+'contact.html',icon('mail')+' Contact AssurIntellec','secondary')])+
   '<div class="pane"><h2>Account security</h2><p>Use one email and WhatsApp number. Registration requires your location and consent. Live sharing is optional and starts only in your signed-in account.</p><p>Need help? Use Reset password on the sign-in page or contact info@assurintellec.in.</p></div>';
 }else if(page==='install'&&!native){
  out=back()+hero('On your phone','AssurIntellec <em>Client</em>','Keep all seven service divisions within reach.')+install()+
  '<div class="pane"><h2>iPhone & iPad</h2><p>Open this page in Safari. Tap Share, choose Add to Home Screen and confirm Add.</p></div><div class="pane"><h2>Android</h2><p>Open in Chrome. Choose Install app or Add to Home screen from the menu.</p>'+(offer?button('prompt','Install app'):'')+'</div>'+
  '<p class="small">The home-screen edition stores the service catalogue for offline use after your first visit. Sign-in and requests need internet.</p>'+button('home','Explore services','primary full');
 }else{
  selected='home';
  out='<div class="hero"><div class="eyebrow">Life sciences consulting</div><h1>Find the right<br><em>expertise.</em></h1>'+button('search',icon('search')+'Search all 62 services','search')+'</div>'+
    (!native&&!window.matchMedia('(display-mode: standalone)').matches&&!navigator.standalone?button('install',icon('phone')+'Get the app for Android or iPhone','install'):'')+
    header('Service divisions','7 divisions')+'<div class="list groups">'+groups.map(g=>row('g'+g.id,g.id,g.title,g.services.length+' services')).join('')+'</div>'+
    '<div class="pane"><h2>Talk to our team</h2><p>Tell us about your project or a role you need to fill.</p>'+anchor(base+'contact.html','Get in touch '+icon('arrow'),'primary')+'</div>';
 }
 main.innerHTML='<section>'+out+'</section>';
 one('nav').innerHTML=['home','search','saved','account'].map((k,i)=>'<button data-action="'+k+'" '+(selected===k?'aria-current="page"':'')+'><span>'+icon(k)+'</span>'+['Explore','Search','Saved','Account'][i]+'</button>').join('');
 if(page==='search'){showResults();one('#search').oninput=e=>{keyword=e.target.value;showResults()}}
 window.scrollTo(0,0);
}
function persist(){
 try{localStorage.setItem('ai.saves',JSON.stringify(saved));return true}catch{return false}
}
let depth=0;
document.addEventListener('click',e=>{
 const target=e.target.closest('[data-action]');if(!target)return;
 const action=target.dataset.action;
 if(action==='back'){if(depth>0){depth--;history.back()}else{location.replace('#home')}return}
 if(action==='prompt'&&offer){offer.prompt();offer=null;return}
 if(action==='clear'){if(target.textContent!=='Confirm clear'){target.textContent='Confirm clear';return}saved=[];persist();render();return}
 if(action.startsWith('toggle:')){
  const id=action.slice(7),has=saved.includes(id);
  saved=has?saved.filter(x=>x!==id):saved.concat(id);const stored=persist();
  target.innerHTML=icon('saved')+(has?'Save':'Saved');
  notice(!stored?'Changes last until you close the app.':has?'Removed from shortlist':'Saved on this device');return;
 }
 if(action!==location.hash.slice(1)){depth++;location.hash=action}else render();
});
window.addEventListener('hashchange',render);
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();offer=e;if(location.hash==='#install')render()});
one('#profile').innerHTML=icon('account');render();
if(!native&&location.protocol==='https:'&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
