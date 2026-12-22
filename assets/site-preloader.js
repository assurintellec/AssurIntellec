(function () {
  'use strict';
  if (window.AssurPreloader) return;

  const defaultMovie = '/videos/assurintellec-brand.mp4';
  const defaultStill = '/images/assurintellec-brand.webp';
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cap = (value, fallback, min, max) => {
    const number = value == null || String(value).trim() === '' ? NaN : Number(value);
    return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
  };
  const asset = (value, fallback) => {
    try {
      const raw = String(value || '').trim();
      if (!raw) return fallback;
      const url = new URL(raw, document.baseURI);
      if (url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === location.origin)) return url.href;
    } catch (_) { /* Use bundled media. */ }
    return fallback;
  };
  const movieFor = site => asset(site.logo_animation?.video, defaultMovie);
  const posterFor = site => asset(site.logo_animation?.poster, defaultStill);
  function makeFrame(config, header, posterURL) {
    const zoom = cap(config.zoom_percent, header ? 110 : 100, 50, 160);
    const softness = cap(config.edge_softness, header ? 65 : 70, 0, 100);
    const frame = document.createElement('div');
    frame.className = 'ai-brand-frame';
    frame.setAttribute('aria-hidden', 'true');
    // Shrink the mask with the picture on zoom out. On zoom in, keep it
    // pinned to the frame so the cropped picture never has hard edges.
    frame.style.setProperty('--ai-fit', Math.min(zoom, 100) + '%');
    frame.style.setProperty('--ai-scale', String(Math.max(zoom, 100) / 100));
    frame.style.setProperty('--ai-fade-x', (softness * .28).toFixed(2) + '%');
    frame.style.setProperty('--ai-fade-y', (softness * .18).toFixed(2) + '%');
    frame.innerHTML = '<div class="ai-brand-mask"><img alt="" class="ai-brand-still"><video class="ai-brand-movie" muted playsinline webkit-playsinline disablepictureinpicture disableremoteplayback preload="none" tabindex="-1"></video></div>';
    const still = frame.querySelector('img');
    const video = frame.querySelector('video');
    still.addEventListener('error', () => {
      if (still.getAttribute('src') !== defaultStill) still.src = defaultStill;
      else frame.classList.add('ai-still-missing');
    });
    still.src = posterURL;
    video.muted = video.defaultMuted = video.playsInline = true;
    video.loop = header;
    video.addEventListener('playing', () => frame.classList.add('ai-playing'));
    video.addEventListener('error', () => frame.classList.remove('ai-playing'));
    return {frame, video};
  }

  let overlay, ready = false, configured = false, waiting = true, finished = false;
  let timeout, startLimit, playbackLimit, introMovie, progress, seenKey;
  const pending = [];
  const setBusy = busy => {
    document.body.setAttribute('aria-busy', String(busy));
    document.documentElement.classList.toggle('ai-intro-open', busy);
    document.querySelectorAll('body > main, body > #site-header, body > #site-footer').forEach(el => {
      if (busy && !el.inert) { el.inert = true; el.dataset.preloaderInert = 'true'; }
      else if (!busy && el.dataset.preloaderInert) { el.inert = false; delete el.dataset.preloaderInert; }
    });
  };
  function afterIntro(callback) {
    if (finished) callback();
    else pending.push(callback);
  }
  function hide() {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    clearTimeout(startLimit);
    clearTimeout(playbackLimit);
    const old = overlay;
    overlay = null;
    setBusy(false);
    if (old) {
      old.classList.add('is-leaving');
      if (old.contains(document.activeElement)) document.activeElement.blur();
      old.setAttribute('aria-hidden', 'true');
      old.inert = true;
      if (introMovie) introMovie.pause();
      setTimeout(() => old.remove(), 420);
    }
    pending.splice(0).forEach(callback => callback());
  }
  function finishIntro() {
    waiting = false;
    if (ready) hide();
  }
  function markSeen() {
    try { if (seenKey) sessionStorage.setItem(seenKey, '1'); } catch (_) {}
  }
  function skip() { markSeen(); hide(); }
  function show() {
    overlay = document.createElement('div');
    overlay.id = 'assurPreloader';
    overlay.className = 'ai-preloader';
    overlay.setAttribute('aria-label', 'AssurIntellec introduction');
    overlay.setAttribute('role', 'region');
    overlay.innerHTML = '<div class="ai-intro-content"></div><div class="ai-intro-status" role="status"><div class="ai-preloader-label"></div><div class="ai-preloader-line" aria-hidden="true"><div></div></div></div><button type="button" class="ai-intro-skip" aria-label="Skip introduction" hidden>Skip <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h17m-6-6 6 6-6 6"/></svg></button>';
    overlay.querySelector('button').addEventListener('click', skip);
    progress = overlay.querySelector('.ai-preloader-line div');
    document.body.append(overlay);
    setBusy(true);
    timeout = setTimeout(hide, 6000); // The page is never locked by a failed CMS request.
  }
  function configure(site) {
    if (configured || finished) return;
    configured = true;
    const cfg = site.preloader || {};
    if (cfg.enabled === false || motion.matches) { overlay?.remove(); overlay = null; hide(); return; }
    const movie = movieFor(site);
    seenKey = 'ai-brand-intro-v1:' + movie;
    let seen = false;
    try { seen = sessionStorage.getItem(seenKey) === '1'; } catch (_) {}
    if (seen && cfg.once_per_tab !== false) {
      // Remove directly to avoid a second transition while navigating.
      overlay?.remove(); overlay = null; hide(); return;
    }
    const duration = cap(cfg.duration_seconds, 10, 0, 20);
    const {frame, video} = makeFrame(cfg, false, asset(cfg.logo, posterFor(site)));
    introMovie = video;
    const content = overlay.querySelector('.ai-intro-content');
    content.append(frame);
    const wordmark = document.createElement('div');
    wordmark.className = 'ai-brand-text';
    wordmark.textContent = site.company_name || 'AssurIntellec™';
    content.append(wordmark);
    overlay.querySelector('.ai-preloader-label').textContent = cfg.loading_label ?? 'Loading your experience';
    overlay.querySelector('button').hidden = false;
    clearTimeout(timeout);
    timeout = setTimeout(hide, Math.max(6000, duration * 1000 + 4000));
    startLimit = setTimeout(finishIntro, 2600);
    video.addEventListener('playing', () => {
      clearTimeout(startLimit);
      if (finished) { video.pause(); return; }
      markSeen();
      playbackLimit = setTimeout(finishIntro, duration * 1000 + 300);
    }, {once:true});
    video.addEventListener('timeupdate', () => {
      const goal = Math.min(duration, video.duration || duration);
      progress.style.transform = 'scaleX(' + (goal ? Math.min(1, video.currentTime / goal) : 1) + ')';
      if (goal && video.currentTime >= goal) finishIntro();
    });
    video.addEventListener('ended', finishIntro, {once:true});
    video.addEventListener('error', finishIntro, {once:true});
    if (!duration) waiting = false;
    video.preload = 'auto';
    video.src = movie;
    video.play().catch(finishIntro);
    if (ready && !waiting) hide();
  }
  function mountHeader(header, site) {
    const cfg = site.homepage_logo || {};
    if (!header || document.body.dataset.page !== 'home' || cfg.enabled === false) return;
    const brand = header.querySelector('a.brand');
    if (!brand) return;
    const {frame, video} = makeFrame(cfg, true, posterFor(site));
    const fallback = document.createElement('div');
    fallback.className = 'ai-brand-text';
    fallback.textContent = site.company_name || 'AssurIntellec™';
    brand.replaceChildren(frame, fallback);
    header.classList.add('ai-home-header');
    const sync = () => {
      if (motion.matches || document.hidden || !finished) {
        video.pause();
        frame.classList.remove('ai-playing');
        return;
      }
      if (!video.hasAttribute('src')) {
        video.src = movieFor(site);
        // Let visitors see the complete mark when the header first appears.
        video.addEventListener('loadedmetadata', () => {
          if (video.src === new URL(defaultMovie, location.href).href && video.duration > 6.3) {
            video.currentTime = 6.3;
          }
        }, {once:true});
      }
      video.play().catch(() => frame.classList.remove('ai-playing'));
    };
    afterIntro(sync);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', sync);
    motion.addEventListener?.('change', sync);
  }
  // Start the settings request here and share it with the main renderer.
  // This lets a custom video load before the rest of the site has hydrated.
  const settings = fetch('./content/site.json', {cache:'no-store'})
    .then(response => response.ok ? response.json() : null).catch(() => null);
  window.AssurPreloader = {
    settings, configure, mountHeader, afterIntro, hide,
    ready() { ready = true; if (!waiting || !configured) hide(); }
  };
  if (motion.matches) hide();
  else show();
  settings.then(site => site ? configure(site) : hide()).catch(hide);
  document.addEventListener('DOMContentLoaded', () => { if (overlay) setBusy(true); });
  document.addEventListener('keydown', event => { if (overlay && event.key === 'Escape') skip(); });
  window.addEventListener('pageshow', event => { if (event.persisted) hide(); });
  motion.addEventListener?.('change', () => { if (motion.matches) hide(); });
})();
