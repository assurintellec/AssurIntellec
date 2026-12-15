(() => {
  'use strict';
  const root = document.getElementById('homeAdvertisements');
  if (!root) return;
  const get = selector => root.querySelector(selector);
  const track = get('.ai-advertisements-track');
  const frame = get('.ai-advertisements-frame');
  const prev = get('.ai-advertisements-prev');
  const next = get('.ai-advertisements-next');
  const controls = get('.ai-advertisements-controls');
  const dots = get('.ai-advertisements-dots');
  const count = get('.ai-advertisements-count');
  const pause = get('.ai-advertisements-pause');
  const status = get('.ai-advertisements-sr');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const safeURL = value => {
    if (typeof value !== 'string' || !value.trim()) return '';
    try {
      const u = new URL(value.trim(), location.origin + '/');
      return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password &&
        (u.protocol === 'https:' || u.origin === location.origin) ? u.href : '';
    } catch { return ''; }
  };
  let entries = [], active = 0, timer = 0, playing = false, settings = {}, interval = 5000;
  const stop = () => { window.clearTimeout(timer); timer = 0; };
  const schedule = () => {
    stop();
    // Do not move a slide out from under keyboard focus, or rotate an inactive tab.
    if (playing && entries.length > 1 && !document.hidden && !frame.querySelector('.ai-advertisements-slide:focus-within')) {
      timer = window.setTimeout(() => show(active + 1), interval);
    }
  };
  const updateControls = () => {
    const multiple = entries.length > 1;
    prev.hidden = next.hidden = !multiple || settings.show_arrows === false;
    controls.hidden = !multiple;
    dots.hidden = !multiple || settings.show_dots === false;
    pause.hidden = !multiple || settings.autoplay === false;
    pause.textContent = playing ? 'Pause' : 'Play';
    pause.setAttribute('aria-label', playing ? 'Pause automatic slideshow' : 'Play automatic slideshow');
  };
  const show = (index, announce = false) => {
    if (!entries.length) return;
    active = ((index % entries.length) + entries.length) % entries.length;
    entries.forEach((entry, i) => {
      entry.node.hidden = i !== active;
      entry.node.classList.toggle('is-active', i === active);
      entry.node.setAttribute('aria-label', `${i + 1} of ${entries.length}`);
      entry.dot.setAttribute('aria-current', i === active ? 'true' : 'false');
      entry.dot.setAttribute('aria-label', `Show advertisement ${i + 1} of ${entries.length}`);
    });
    count.textContent = `${active + 1} / ${entries.length}`;
    if (announce) status.textContent = `Advertisement ${active + 1} of ${entries.length}`;
    schedule();
  };
  const removeFailed = entry => {
    const i = entries.indexOf(entry);
    if (i < 0) return;
    entry.node.remove(); entry.dot.remove(); entries.splice(i, 1);
    if (!entries.length) { stop(); root.hidden = true; return; }
    if (i < active) active--;
    updateControls(); show(Math.min(active, entries.length - 1));
  };
  function createSlide(slide, index) {
    const node = document.createElement('div');
    node.className = 'ai-advertisements-slide'; node.hidden = true;
    node.setAttribute('role', 'group'); node.setAttribute('aria-roledescription', 'slide');
    const img = document.createElement('img');
    img.width = 1600; img.height = 900; img.decoding = 'async';
    img.loading = index === 0 ? 'eager' : 'lazy';
    img.alt = String(slide.alt || '').trim() || `Advertisement ${index + 1}`;
    const link = safeURL(slide.link);
    if (link) {
      const a = document.createElement('a'); a.href = link;
      if (slide.new_tab === true) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      a.append(img); node.append(a);
    } else node.append(img);
    const dot = document.createElement('button'); dot.type = 'button'; dot.className = 'ai-advertisements-dot';
    const entry = { node, dot, img };
    dot.addEventListener('click', () => show(entries.indexOf(entry), true));
    img.addEventListener('error', () => removeFailed(entry), { once: true });
    img.src = slide.image;
    track.append(node); dots.append(dot);
    return entry;
  }
  async function init() {
    try {
      const response = await fetch('/content/home-advertisements.json', { cache: 'no-store' });
      if (!response.ok) return;
      settings = await response.json();
      if (!settings || settings.enabled === false || !Array.isArray(settings.slides)) return;
      const slides = settings.slides.slice(0, 10).filter(s => s && s.enabled !== false && safeURL(s.image)).map(s => ({ ...s, image: safeURL(s.image) }));
      if (!slides.length) return;
      const raw = Number(settings.interval_seconds);
      interval = (Number.isFinite(raw) && raw > 0 ? Math.min(120, Math.max(1, raw)) : 5) * 1000;
      root.style.setProperty('--ai-ad-image-fit', settings.image_fit === 'cover' ? 'cover' : 'contain');
      const heading = get('.ai-advertisements-heading');
      heading.textContent = String(settings.heading || '').trim(); heading.hidden = !heading.textContent;
      entries = slides.map(createSlide);
      playing = settings.autoplay !== false && !motion.matches;
      root.hidden = false;
      updateControls(); show(0);
      prev.addEventListener('click', () => show(active - 1, true));
      next.addEventListener('click', () => show(active + 1, true));
      pause.addEventListener('click', () => { playing = !playing; updateControls(); schedule(); });
      frame.addEventListener('keydown', e => {
        if (e.altKey || e.ctrlKey || e.metaKey || entries.length < 2) return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault(); show(active + (e.key === 'ArrowRight' ? 1 : -1), true);
          // Retain keyboard focus on a visible control if the active link was hidden.
          if (!frame.contains(document.activeElement) && !next.hidden) next.focus();
        }
      });
      frame.addEventListener('focusin', schedule);
      frame.addEventListener('focusout', () => window.setTimeout(schedule, 0));
      document.addEventListener('visibilitychange', schedule);
      motion.addEventListener?.('change', e => { if (e.matches) { playing = false; updateControls(); stop(); } });
    } catch (error) { stop(); root.hidden = true; console.warn('Homepage advertisements unavailable:', error); }
  }
  init();
})();
