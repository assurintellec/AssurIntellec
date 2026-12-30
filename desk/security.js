import {passwordProblem} from './password-policy.js';
const eye='<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4L20 20"/></svg>';
export function credentials(form,creating=false,profile=()=>({})){
  form._credentialEvents?.abort();
  const controller=form._credentialEvents=new AbortController();
  const password=form.elements.password,again=form.elements.confirmPassword;
  const hint=document.createElement('p');
  hint.className='password-note';hint.id='passwordHint';hint.setAttribute('role','status');
  const fields=[password,again].filter(Boolean);
  const defaults=creating?'Use 15–128 characters. Avoid 4 consecutive characters from your personal details. Type both passwords.':'Type your password, then enter your authenticator code on the next screen.';
  function note(message='',kind=''){
    hint.textContent=message||defaults;hint.dataset.kind=kind;
  }
  function check(){
    const problem=creating?passwordProblem(password.value,profile()):'';
    const mismatch=again&&again.value&&password.value!==again.value?'Passwords do not match.':'';
    password.setCustomValidity(problem);
    again?.setCustomValidity(mismatch);
    if(!password.value)note();
    else if(problem||mismatch)note(problem||mismatch,'issue');
    else if(creating)note(again?.value?'Passwords match and meet the rules.':'Password meets the rules. Type it again to confirm.','good');
    else note();
    return problem||mismatch;
  }
  const blocked=e=>{
    e.preventDefault();
    note('Type your password using the keyboard. Pasting and dropping text are disabled.','issue');
  };
  for(const input of fields){
    const label=input.closest('label');
    label.classList.add('secret-label');
    input.id='secret-'+input.name;
    label.htmlFor=input.id;
    const group=document.createElement('span');
    group.className='secret';
    const toggle=document.createElement('button');
    toggle.type='button';toggle.className='eye';toggle.innerHTML=eye;
    toggle.setAttribute('aria-controls',input.id);
    const set=visible=>{
      input.type=visible?'text':'password';
      toggle.setAttribute('aria-pressed',String(visible));
      const name=input===again?'password confirmation':'password';
      toggle.title=(visible?'Hide ':'Show ')+name;
      toggle.setAttribute('aria-label',toggle.title);
    };
    set(false);
    toggle.onmousedown=e=>e.preventDefault();
    toggle.onclick=()=>set(input.type==='password');
    group.append(input,toggle);label.append(group);
    group.addEventListener('focusout',e=>{if(!group.contains(e.relatedTarget))set(false)});
    input.autocomplete='off';input.spellcheck=false;
    input.setAttribute('autocapitalize','none');
    input.setAttribute('aria-describedby',hint.id);
    for(const type of ['paste','drop','dragover'])input.addEventListener(type,blocked);
    input.addEventListener('keydown',e=>{
      if(((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='v')||(e.shiftKey&&e.key==='Insert'))blocked(e);
    });
    input.addEventListener('beforeinput',e=>{if(/^insertFrom(Paste|Drop|Yank)|^insertReplacementText/.test(e.inputType))blocked(e)});
    input.addEventListener('input',e=>{
      if(/^insertFrom(Paste|Drop|Yank)|^insertReplacementText/.test(e.inputType)){
        input.value='';blocked(e);return;
      }
      if (!input.value)set(false);
    });
    input.addEventListener('desk-hide',()=>set(false));
  }
  const anchor=fields.at(-1).closest('.fields')||fields.at(-1).closest('label');
  anchor.after(hint);note();
  form.addEventListener('input',check,{signal:controller.signal});
  form.addEventListener('change',check,{signal:controller.signal});
  return check;
}
function hideSecrets(){
  document.querySelectorAll('.secret input').forEach(i=>i.dispatchEvent(new Event('desk-hide')));
}
for(const type of ['pagehide','blur'])window.addEventListener(type,hideSecrets);
document.addEventListener('visibilitychange',hideSecrets);
document.addEventListener('submit',hideSecrets,true);
document.addEventListener('invalid',hideSecrets,true);
window.addEventListener('pageshow',e=>{hideSecrets();if(e.persisted)location.reload()});

export const locationMarkup=`<section class="locate" aria-labelledby="whereTitle">
  <h3 id="whereTitle">Registration location</h3>
  <p class="hint" id="mapDisclosure"></p>
  <button type="button" id="geo"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 0v5M0 12h5M12 19v5M19 12h5"/></svg><span>Use my location</span></button>
  <p class="hint" id="geoState" role="status"></p>
  <div id="mapBox" hidden><iframe title="Your registration location" allow="geolocation 'none'" referrerpolicy="no-referrer"></iframe>
  <a target="_blank" rel="noopener noreferrer" id="openMap">Open in Google Maps ↗</a></div></section>`;

function locate(){
  return new Promise((resolve,reject)=>{
    if(!window.isSecureContext||!navigator.geolocation)return reject(Error('Open this page over HTTPS on a device with location services.'));
    navigator.geolocation.getCurrentPosition(p=>resolve({
      location:'Device',lat:p.coords.latitude.toFixed(6),lng:p.coords.longitude.toFixed(6),
      capturedAt:Math.round(p.timestamp),accuracy:Math.ceil(p.coords.accuracy)
    }),e=>reject(Error(e.code===1?'Location permission was denied. Allow location in your site and device settings, then try again.':'Location unavailable. Check your device location settings and try again.')),
    {enableHighAccuracy:true,timeout:16000,maximumAge:0});
  });
}
export function mapControl(root,key){
  const get=s=>root.querySelector(s);
  const button=get('#geo'),state=get('#geoState'),box=get('#mapBox'),frame=get('iframe[title="Your registration location"]');
  get('#mapDisclosure').textContent='Required for registration. Allow one location reading to save a pin with your profile. '+(key?'Google Maps':'OpenStreetMap')+' receives the coordinates to display the map. This does not start live sharing.';
  let pin=null;
  function issue(msg){
    state.textContent=msg;state.className='problem';button.focus();
  }
  button.onclick=async()=>{
    button.disabled=true;pin=null;box.hidden=true;frame.removeAttribute('src');
    state.className='hint';state.textContent='Waiting for your device location…';
    try{
      const fix=await locate();
      if(!button.isConnected)return;
      pin=fix;
      const q=encodeURIComponent(pin.lat+','+pin.lng);
      if(key){
        frame.referrerPolicy='strict-origin-when-cross-origin';
        frame.src='https://www.google.com/maps/embed/v1/place?key='+encodeURIComponent(key)+'&q='+q+'&zoom=16';
      }else{
        const x=+pin.lng,y=+pin.lat;
        const bounds=[Math.max(-180,x-.007),Math.max(-90,y-.004),Math.min(180,x+.007),Math.min(90,y+.004)];
        frame.src='https://www.openstreetmap.org/export/embed.html?bbox='+encodeURIComponent(bounds.join(','))+'&layer=mapnik&marker='+q;
      }
      get('#openMap').href='https://www.google.com/maps/search/?api=1&query='+q;
      button.querySelector('span').textContent='Refresh location';
      state.textContent=pin.lat+', '+pin.lng+' · Accuracy about '+pin.accuracy+' m';
      box.hidden=false;
    }catch(e){if(button.isConnected)issue(e.message)}
    finally{button.disabled=false}
  };
  return ()=>{
    if(!pin||Date.now()-pin.capturedAt>600000){
      issue(pin?'Refresh your location to continue.':'Select Use my location and allow access before continuing.');
      throw Error(state.textContent);
    }
    return {...pin};
  };
}
export function sharing(root,call){
  const button=root.querySelector('#share'),state=root.querySelector('#sharingState');
  let timer,timeout,deadline,generation=0,pending=Promise.resolve();
  const stop=(message='Live sharing is off.',leaving=false)=>{
    if(!deadline)return;
    deadline=0;generation++;clearTimeout(timer);clearTimeout(timeout);
    button.textContent='Share live location';state.textContent=message;
    if(leaving){
      fetch('/api/desk/v1',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'shareLocation',data:{stop:true}})}).catch(()=>{});
    }else pending=pending.catch(()=>{}).then(()=>call('shareLocation',{stop:true})).catch(()=>{state.textContent='Updates stopped. The last point may be visible for up to one minute.'});
  };
  button.onclick=()=>{
    if(deadline)return stop();
    if(!confirm('Share your live location with AssurIntellec staff for up to 10 minutes? Staff can view your position on Google Maps. You can stop sharing at any time.'))return;
    deadline=Date.now()+600000;const active=++generation;
    timeout=setTimeout(()=>stop('Live sharing ended after 10 minutes.'),600000);
    button.textContent='Stop sharing';state.textContent='Locating your device…';
    async function send(){
      if(Date.now()>=deadline)return stop();
      try{
        const point=await locate();
        if(active!==generation)return;
        if(Date.now()>=deadline)return stop();
        pending=pending.catch(()=>{}).then(()=>active===generation&&call('shareLocation',{...point,consent:true}));
        await pending;
        if(active!==generation)return;
        state.textContent='Sharing until '+new Date(deadline).toLocaleTimeString()+' · Accuracy about '+point.accuracy+' m';
        timer=setTimeout(send,Math.min(20000,Math.max(1,deadline-Date.now())));
      }catch(e){if(active===generation)stop('Updates stopped. '+e.message)}
    }
    send();
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop('Live sharing stopped when you left this tab.')});
  window.addEventListener('pagehide',()=>stop('',true));
  return stop;
}
