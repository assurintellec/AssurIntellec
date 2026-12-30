'use strict';
// Registration only. Keep the existing account API's field names and limits.
const deskAddress = (() => {
  const markup = `
    <div class="fields">
      <label>Full name<input name="name" autocomplete="name" required maxlength="95"></label>
      <label>Organisation or “Individual”<input name="company" autocomplete="organization" required maxlength="140"></label>
      <label>Mobile country code<select id="dialRegion" autocomplete="tel-country-code" required></select></label>
      <label>WhatsApp mobile number<input name="phone" type="tel" inputmode="tel" maxlength="30"
        autocomplete="tel-national" aria-describedby="phoneHint" required></label>
    </div>
    <p class="field-note" id="phoneHint" role="status"></p>
    <section class="address-group" aria-labelledby="addressHeading">
      <h3 id="addressHeading">Your address</h3>
      <div class="fields">
        <label>Country<select name="country" required autocomplete="country"></select></label>
        <label><span id="postalLabel">PIN code</span><input name="postal" required maxlength="16"
          autocomplete="postal-code" aria-describedby="postalHint"></label>
        <label class="no-postal wide" hidden><input type="checkbox" id="noPostal">This address has no postal code</label>
        <p class="wide field-note" id="postalHint" role="status" aria-live="polite"></p>
        <div>
          <label id="regionLabel">State or region<select name="state" required autocomplete="address-level1"></select></label>
          <div id="otherRegion" hidden>
            <label>State or region<input id="typedRegion" maxlength="90" disabled autocomplete="address-level1"></label>
            <button type="button" id="useList">Choose from list</button>
          </div>
        </div>
        <div class="city-picker">
          <label for="addressCity">City or town</label>
          <div class="city-control">
            <input id="addressCity" name="city" role="combobox" aria-expanded="false" aria-autocomplete="list"
              aria-controls="cityChoices" aria-haspopup="listbox" autocomplete="address-level2" maxlength="95"
              placeholder="Select or type a city" required>
            <button type="button" id="cityToggle" aria-label="Show cities" aria-controls="cityChoices" aria-expanded="false">
              <svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true"><path d="M2 2.5 7 7.5 12 2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <div id="cityChoices" role="listbox" aria-label="Cities and towns" hidden></div>
          </div>
        </div>
        <label class="wide">Street address<input name="address" autocomplete="street-address" maxlength="220"
          placeholder="House or flat number, street and locality" required></label>
      </div>
      <small class="address-credit">Place data from <a href="./places/sources.txt" target="_blank" rel="noopener">GeoNames</a></small>
    </section>`;

  async function placesFor(iso, signal) {
    const file = deskPlaces[iso][3];
    const response = await fetch('./places/' + file + '?v=20261227', {signal});
    if (!response.ok) throw Error('Address data unavailable');
    if (iso === 'IN') return response.json();
    const unpacked = response.body.pipeThrough(new DecompressionStream('gzip'));
    return (await new Response(unpacked).json())[iso];
  }

  function postalKey(iso, value) {
    const s = value.trim().toUpperCase().replace(/[\s-]/g, '');
    if (!/^[A-Z0-9]+$/.test(s)) return '';
    // Some postal datasets group codes by their routing prefix.
    if (iso === 'US' && /^\d{9}$/.test(s)) return s.slice(0,5);
    if (iso === 'GB' && /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(s)) return s.slice(0,-3);
    if (iso === 'CA' && /^([A-Z]\d){3}$/.test(s)) return s.slice(0,3);
    if (iso === 'NL' && /^\d{4}[A-Z]{2}$/.test(s)) return s.slice(0,4);
    if (iso === 'IE' && s.length === 7) return s.slice(0,3);
    return s;
  }

  // A searchable, editable dropdown keeps long city lists usable on mobile.
  function cityPicker(input, toggle, list, edited) {
    let choices = [], active = -1, filtered = [];
    const fold = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    function close() {
      active = -1;
      input.removeAttribute('aria-activedescendant');
      input.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-expanded', 'false');
      list.hidden = true;
    }
    function more() {
      const start = list.childElementCount;
      const options = filtered.slice(start,start+100).map((city,offset) => {
        const opt = document.createElement('div');
        opt.setAttribute('role','option');
        opt.setAttribute('aria-selected','false');
        opt.setAttribute('aria-posinset',String(start+offset+1));
        opt.setAttribute('aria-setsize',String(filtered.length));
        opt.id = 'city-option-' + (start+offset);
        opt.textContent = city;
        return opt;
      });
      list.append(...options);
    }
    list.onscroll = () => {
      if (list.scrollTop + list.clientHeight >= list.scrollHeight-80 && list.childElementCount < filtered.length) more();
    };
    function open(filter = '') {
      const q = fold(filter.trim());
      filtered = q ? choices.filter(v => fold(v).includes(q)) : choices;
      close();
      if (!filtered.length) return;
      list.replaceChildren();
      more();
      list.hidden = false;
      list.scrollTop = 0;
      input.setAttribute('aria-expanded','true');
      toggle.setAttribute('aria-expanded','true');
    }
    function select(opt) {
      if (!opt) return;
      input.value = opt.textContent;
      edited();
      close();
      input.focus();
    }
    input.oninput = () => { edited(); open(input.value); };
    input.onclick = () => { if (list.hidden) open(); };
    toggle.onmousedown = e => e.preventDefault();
    toggle.onclick = () => { input.focus(); if (list.hidden) open(); else close(); };
    list.onmousedown = e => e.preventDefault();
    list.onclick = e => select(e.target.closest('[role=option]'));
    input.parentElement.onfocusout = e => {
      if (!input.parentElement.contains(e.relatedTarget)) close();
    };
    input.onkeydown = e => {
      if (e.key === 'Escape') { close(); return; }
      if (e.key === 'Enter' && active >= 0) { e.preventDefault(); select(list.children[active]); return; }
      if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      if (list.hidden) open(input.value);
      if (list.hidden) return;
      list.children[active]?.setAttribute('aria-selected','false');
      if (e.key === 'ArrowDown' && active === list.childElementCount-1) more();
      active = Math.max(0,Math.min(list.children.length-1,active+(e.key==='ArrowDown'?1:-1)));
      const opt = list.children[active];
      opt.setAttribute('aria-selected','true');
      input.setAttribute('aria-activedescendant', opt.id);
      opt.scrollIntoView({block:'nearest'});
    };
    return values => {
      choices = [...new Set(values)];
      toggle.disabled = !choices.length;
      if (!list.hidden) open(input.value);
    };
  }

  function mount(form) {
    const {phone, country, state, postal, city, address} = form.elements;
    const get = id => form.querySelector('#'+id);
    const dial = get('dialRegion'), other = get('typedRegion'), noCode = get('noPostal');
    const summary = get('postalHint'), phoneNote = get('phoneHint');
    const auto = 'Enter your PIN to fill the country, state and city.';
    let lookup, controller, dialChosen = false, countryChosen = false;
    let suggested = [], autoState = false, autoCity = false, manuallyEdited = false;
    const populateCityList = cityPicker(city,get('cityToggle'),get('cityChoices'),() => {
      autoCity = false;
      manuallyEdited = true;
      city.setCustomValidity('');
      if (summary.dataset.kind === 'found') hint('Check your city and street address before continuing.');
    });
    function hint(message, kind = '') {
      summary.textContent = message;
      summary.dataset.kind = kind;
    }
    for (const [iso,[name,code]] of Object.entries(deskPlaces)) {
      country.add(new Option(name,iso));
      if (code) dial.add(new Option(name + ' (+' + code + ')',iso));
    }
    country.value = dial.value = 'IN';
    function mobile() {
      const iso = dial.value, prefix = deskPlaces[iso][1], raw = phone.value.trim();
      const error = iso === 'IN' ? 'Enter a 10-digit Indian mobile number.' : 'Check the country code and mobile number.';
      let digits = '', problem = '';
      if (raw) {
        const clean = raw.replace(/[\s().-]/g,'').replace(/^00/,'+');
        const parsed = /^\+?\d+$/.test(clean) && window.libphonenumber?.parsePhoneNumberFromString(clean,iso);
        if (parsed && parsed.countryCallingCode !== prefix) problem = 'Choose the matching mobile country code.';
        else if (!parsed?.isPossible?.() || !/^\+[1-9]\d{9,14}$/.test(parsed.number) ||
                 (iso === 'IN' && !/^[6-9]\d{9}$/.test(parsed.nationalNumber))) problem = error;
        else digits = parsed.number.slice(1);
        if (!window.libphonenumber) problem = 'Mobile validation did not load. Refresh the page and try again.';
      }
      phone.setCustomValidity(problem);
      const showError = problem && (document.activeElement !== phone || raw.replace(/\D/g,'').length >= 10);
      phoneNote.textContent = showError ? problem : digits ? 'WhatsApp verification will use +' + digits + '.' :
        'Enter the number you’ll use to send your verification message.';
      phoneNote.dataset.kind = showError ? 'invalid' : '';
      phone.placeholder = iso === 'IN' ? '10-digit mobile number' : 'National number';
      return digits;
    }
    phone.oninput = phone.onchange = phone.onblur = mobile;
    dial.onchange = () => { dialChosen = true; mobile(); };

    function regions(manual) {
      get('regionLabel').hidden = state.disabled = manual;
      get('otherRegion').hidden = other.disabled = !manual;
      other.required = manual;
      if (!manual) { other.value = ''; other.setCustomValidity(''); }
    }
    function updateCities() {
      const i = deskPlaces[country.value][2].indexOf(state.value);
      const names = suggested.filter(([r])=>r===i || r===-1).map(([,name])=>name);
      populateCityList([...names,...(lookup?.cities[i] || [])]);
    }
    function changeState() {
      autoState = autoCity = false;
      manuallyEdited = true;
      city.value = '';
      city.setCustomValidity('');
      const manual = state.value === '*';
      regions(manual);
      if (manual) other.focus();
      updateCities();
      hint('Choose a city or type the name of your town or village.');
    }
    get('useList').onclick = () => { state.value = ''; changeState(); state.focus(); };
    state.onchange = changeState;
    function clearSuggested() {
      suggested = [];
      if (autoState && state.options.length > 3 && !manuallyEdited) state.value = '';
      if (autoCity) { city.value = ''; city.setCustomValidity(''); }
      autoCity = autoState = false;
      updateCities();
    }

    function lookupPostal() {
      const iso = country.value;
      const [name,,states,,coverage] = deskPlaces[iso];
      const key = postalKey(iso,postal.value);
      const indian = iso === 'IN';
      if (noCode.checked || !coverage) {
        hint('Choose your state and city, or enter them manually.');
        return;
      }
      if (!postal.value.trim() || (indian && key.length < 6)) {
        hint(indian ? auto : 'Enter your postal code for address suggestions.');
        return;
      }
      if (!lookup) {
        hint(controller?.signal.aborted ? 'Lookup unavailable. Choose or type your state and city.' : 'Looking up your address…');
        return;
      }
      const pairIds = lookup.codes?.[key];
      if (pairIds === undefined || (indian && !/^[1-9]\d{5}$/.test(key))) {
        hint('No match for this code. Check it or choose your state and city manually.');
        return;
      }
      suggested = [].concat(pairIds).map(i=>lookup.names[i]);
      const [region,place] = suggested[0];
      if (!manuallyEdited) {
        if (region >= 0) {
          regions(false);
          state.value = states[region];
          autoState = true;
        }
        city.value = place;
        city.setCustomValidity('');
        autoCity = true;
      }
      updateCities();
      if (manuallyEdited) return;
      const label = [...new Set([place,states[region],name].filter(Boolean))].join(', ');
      hint(label + (region < 0 ? ' · Choose your state.' : suggested.length > 1 ?
        ' · Several places share this code. Check the suggestions.' : ' · Check the suggested address.'),'found');
    }
    function changeCountry(reset) {
      controller?.abort();
      const current = controller = new AbortController();
      const iso = country.value;
      const [,prefix,states] = deskPlaces[iso];
      if (!dialChosen && !phone.value.trim() && prefix) dial.value = iso;
      mobile();
      lookup = null;
      suggested = [];
      autoState = autoCity = manuallyEdited = false;
      regions(false);
      state.replaceChildren(new Option('Select state or region',''), ...states.map(v=>new Option(v,v)),
        new Option('Enter manually…','*'));
      if (states.length === 1) state.value = states[0];
      city.value = '';
      city.setCustomValidity('');
      updateCities();
      if (reset) postal.value = '';
      noCode.checked = false;
      noCode.parentElement.hidden = iso === 'IN';
      postal.disabled = false;
      postal.inputMode = iso === 'IN' ? 'numeric' : 'text';
      postal.placeholder = iso === 'IN' ? '6-digit PIN' : iso === 'US' ? 'ZIP code' : 'Postal code';
      get('postalLabel').textContent = iso === 'IN' ? 'PIN code' : 'Postal code';
      checkPostal();
      lookupPostal();
      placesFor(iso,current.signal).then(data=>{
        if (current.signal.aborted || !country.isConnected) return;
        lookup = data;
        updateCities();
        if (!manuallyEdited) lookupPostal();
        else if (summary.textContent === 'Looking up your address…') hint('Check the address you entered.');
      }).catch(()=>{
        if (current.signal.aborted || !country.isConnected) return;
        current.abort();
        hint('Address suggestions unavailable. Choose your state and type the city.');
      });
    }
    function checkPostal() {
      const value = postal.value.trim();
      const compact = value.replace(/\s/g,'');
      postal.setCustomValidity(!noCode.checked && country.value==='IN' && value && !/^[1-9]\d{5}$/.test(compact)
        ? 'Enter a six-digit Indian PIN code.' : '');
    }
    country.onchange = () => { countryChosen = true; changeCountry(true); };
    noCode.onchange = () => {
      postal.disabled = noCode.checked;
      postal.value = '';
      clearSuggested();
      checkPostal();
      lookupPostal();
    };
    postal.oninput = () => {
      // Never override an explicitly selected country. Indian PINs are the default.
      if (!countryChosen) {
        const raw = postal.value.toUpperCase().replace(/\s/g,'');
        const detected = /^[1-9]\d{5}$/.test(raw) ? 'IN' : /^([A-Z]\d){3}$/.test(raw) ? 'CA' :
          /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(raw) ? 'GB' : /^\d{4}[A-Z]{2}$/.test(raw) ? 'NL' :
          /^\d{5}-\d{4}$/.test(raw) ? 'US' : null;
        if (detected && detected !== country.value) { country.value=detected; changeCountry(false); return; }
      }
      clearSuggested();
      manuallyEdited = false;
      checkPostal();
      lookupPostal();
    };
    for (const el of [other,address]) el.oninput = () => el.setCustomValidity('');
    changeCountry(false);
    return {
      destroy() { controller.abort(); },
      profile() {
        const raw=Object.fromEntries(new FormData(form));
        const parsed=window.libphonenumber?.parsePhoneNumberFromString(phone.value.trim().replace(/^00/,'+'),dial.value);
        raw.phone=parsed?.number||phone.value;
        raw.state=state.disabled?other.value:state.value;
        raw.country=deskPlaces[country.value]?.[0]||'';
        return raw;
      },
      collect(data) {
        checkPostal();
        data.phone = mobile();
        data.phoneFormat = 'international';
        for (const el of [city,other,address,postal]) {
          if (!el.disabled && !el.value.trim()) el.setCustomValidity('Please enter a value.');
        }
        if (!form.reportValidity()) throw Error('Check the highlighted field before continuing.');
        data.country = deskPlaces[country.value][0];
        data.state = (state.disabled ? other.value : state.value).trim();
        data.city = city.value.trim();
        data.postal = noCode.checked ? 'N/A' : country.value === 'IN' ? postal.value.replace(/\s/g,'') : postal.value.trim();
      }
    };
  }
  return {markup,mount};
})();
