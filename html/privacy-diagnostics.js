/* Local, bounded event diagnostics. Never record credentials, page text or URLs. */
(() => {
  const home = document.querySelector('#bottomnav .nav-home');
  if (!home) return;
  const storageKey = 'privacy-event-log-v1', limit = 300, build = 'privacy-log-2';
  let entries = [], saveTimer, holdTimer, start, held = false, suppressUntil = 0;
  let storageAvailable = true, lastMove = 0, lastViewport = 0, previousFocus;
  const round = value => Math.round(Number(value) || 0);
  const mode = () => navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches ? 'Home Screen' : 'Browser';
  const focused = () => document.hasFocus();
  const viewport = () => {
    const v = window.visualViewport;
    return {width:round(window.innerWidth),height:round(window.innerHeight),visualHeight:round(v?.height ?? window.innerHeight),top:round(v?.offsetTop),scale:v?.scale ?? 1};
  };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(saved)) entries = saved.filter(row => row && typeof row.at === 'string' && typeof row.event === 'string').slice(-limit);
  } catch { storageAvailable = false; }
  const panel = document.createElement('dialog');
  panel.id = 'privacy-log-dialog';
  panel.setAttribute('aria-labelledby', 'privacy-log-title');
  panel.innerHTML = `<header><h2 id="privacy-log-title">Privacy detection logs</h2><button type="button" id="privacy-log-close" aria-label="Close logs">Close</button></header>
    <p>Tap <b>Start test</b>, open your licence, then swipe into the app switcher. Return and hold Home to see the signals.</p>
    <p class="privacy-log-note">Saved only on this device. Latest 300 events; no keys or personal details. A frame callback does not prove what iOS captured. Copy logs after your test; scrolling this panel is not a swipe test.</p>
    <div class="privacy-log-actions"><button type="button" id="privacy-log-start">Start test</button><button type="button" id="privacy-log-copy">Copy logs</button><button type="button" id="privacy-log-clear">Clear logs</button></div>
    <p id="privacy-log-status" role="status" aria-live="polite"></p>
    <pre id="privacy-log-output" tabindex="0" aria-label="Recorded events"></pre>
    <textarea id="privacy-log-manual" readonly hidden aria-label="Logs to copy manually"></textarea>`;
  document.body.append(panel);
  const $ = id => panel.querySelector('#privacy-log-' + id);
  function save() {
    clearTimeout(saveTimer); saveTimer = null;
    try { localStorage.setItem(storageKey, JSON.stringify(entries)); storageAvailable = true; }
    catch { storageAvailable = false; }
  }
  function report() {
    const marker=entries.map(row=>row.event).lastIndexOf('test:start');
    const test=entries.slice(marker<0?0:marker);
    const visibleCovers=test.filter(row=>row.event==='cover:on'&&!row.hidden).length;
    const hiddenCovers=test.filter(row=>row.event==='cover:on'&&row.hidden).length;
    const visibleFrames=test.filter(row=>row.event==='cover:frame-callback'&&!row.hidden&&row.cover).length;
    const hiddenEvents=test.filter(row=>row.event==='visibilitychange'&&row.hidden).length;
    return [`PRIVACY DETECTION — ${build}`, `Detector: ${window.PrivacyController?.build || 'not loaded'}`, `Mode: ${mode()}`, `Device browser: ${navigator.userAgent}`,
      `Screen: ${round(window.screen?.width)} x ${round(window.screen?.height)}`,
      `Viewport: ${JSON.stringify(viewport())}`, `Storage: ${storageAvailable ? 'on this device' : 'memory only; storage unavailable'}`,
      '', 'LATEST TEST SUMMARY',
      marker<0?'No Start test marker; summary uses retained events.':'Summary starts at your last Start test marker.',
      `Cover requested while visible: ${visibleCovers}`,
      `Cover requested only after hidden: ${hiddenCovers}`,
      `Frame callbacks with visible cover: ${visibleFrames}`,
      `Hidden transitions: ${hiddenEvents}`,
      hiddenCovers&&!visibleCovers?'Recorded concealment was late: page already hidden.':visibleCovers?'An early cover request was recorded. Check the actual app-switcher preview.':'No cover request recorded in this test.',
      '',
      'Times are UTC. Event order is not proof of app-switcher capture timing.',
      'No credentials, personal details or page URLs are recorded.', '',
      ...entries.map(row => `${row.at} +${row.ms}ms ${row.event} | hidden=${row.hidden} focus=${row.focus} cover=${row.cover} | ${row.detail}`)].join('\n');
  }
  function render() { if (panel.open) $('output').textContent = report(); }
  function record(event, detail = '') {
    entries.push({at:new Date().toISOString(),ms:round(performance.now()),event,
      hidden:document.hidden,focus:focused(),cover:!document.getElementById('app-privacy-cover')?.hidden,
      detail:String(detail).slice(0,240)});
    entries = entries.slice(-limit);
    // Wait for quiet instead of writing storage repeatedly during a swipe.
    clearTimeout(saveTimer); saveTimer = setTimeout(save, 400);
    // Top-layer diagnostic dialogs must not obscure the privacy cover.
    if (event === 'cover:on' && panel.open) panel.close();
    render();
  }
  window.PrivacyDiagnostics = {record};
  function close() { panel.close(); previousFocus?.focus(); }
  function open() {
    if (document.hidden || panel.open) return;
    previousFocus = document.activeElement;
    record('logs:opened');
    $('manual').hidden = true; $('manual').value = ''; $('status').textContent = '';
    panel.showModal(); render(); save(); $('close').focus();
  }
  $('close').onclick = close;
  panel.addEventListener('cancel', event => { event.preventDefault(); close(); });
  $('start').onclick = () => {
    entries = []; record('test:start', `build=${build}; mode=${mode()}; viewport=${JSON.stringify(viewport())}`); save(); close();
  };
  $('clear').onclick = () => { entries = []; save(); render(); $('manual').hidden = true; $('manual').value = ''; $('status').textContent = 'Logs cleared.'; };
  $('copy').onclick = async () => {
    const text = report();
    try { await navigator.clipboard.writeText(text); $('status').textContent = 'Copied. Paste the logs into this chat.'; }
    catch { $('manual').hidden = false; $('manual').value = text; $('manual').focus(); $('manual').select(); $('status').textContent = 'Press and hold the selected text, then Copy.'; }
  };
  function cancelHold() { clearTimeout(holdTimer); holdTimer = null; start = null; }
  home.setAttribute('aria-description', 'Hold to open privacy detection logs, or press Shift+Enter.');
  home.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    cancelHold(); held = false; start = {x:event.clientX,y:event.clientY,id:event.pointerId};
    holdTimer = setTimeout(() => { start = null; held = true; suppressUntil = Infinity; open(); },700);
  });
  home.addEventListener('pointermove', event => { if (start && (event.pointerId !== start.id || Math.hypot(event.clientX-start.x,event.clientY-start.y)>12)) cancelHold(); });
  for (const event of ['pointerup','pointercancel','pointerleave']) home.addEventListener(event, () => {
    cancelHold(); if (held) suppressUntil = Date.now()+1000;
  });
  home.addEventListener('click', event => {
    if (Date.now()<suppressUntil) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
  home.addEventListener('contextmenu', event => event.preventDefault());
  home.addEventListener('keydown', event => { if (event.shiftKey && event.key==='Enter') { event.preventDefault(); open(); } });
  function lifecycle(event) {
    // Capture listeners also receive focus/blur from individual controls.
    // Those are not window activity changes and must not close this panel.
    if ((event.type==='blur' || event.type==='focus') && event.target!==window) return;
    record(event.type, `active=${document.activeElement?.tagName || 'none'}; persisted=${event.persisted ?? 'n/a'}`);
    if (event.type==='blur' || event.type==='pagehide' || document.hidden) {
      cancelHold(); if (held) suppressUntil=Date.now()+1000;
      if (panel.open) panel.close();
    }
    // Save after other handlers have recorded the cover decision, without
    // synchronous storage work in front of the privacy handler.
    if (event.type==='pagehide' || document.hidden) queueMicrotask(save);
  }
  for (const event of ['blur','focus','pagehide','pageshow']) window.addEventListener(event,lifecycle,{capture:true});
  document.addEventListener('visibilitychange',lifecycle,{capture:true});
  for (const event of ['touchstart','touchmove','touchend','touchcancel']) document.addEventListener(event, e => {
    if (e.target && panel.contains(e.target)) return;
    const now = performance.now();
    if (e.type==='touchmove' && now-lastMove<100) return;
    if (e.type==='touchmove') lastMove=now;
    const t=e.changedTouches?.[0] || e.touches?.[0], v=window.visualViewport;
    const bottom=(v?.offsetTop || 0)+(v?.height ?? window.innerHeight);
    record(e.type, `touches=${e.touches?.length ?? 0}; fromBottom=${t?round(bottom-t.clientY):'n/a'}`);
  }, {capture:true,passive:true});
  for (const event of ['pointerdown','pointerup','pointercancel']) window.addEventListener(event,e=>{
    if (e.target && panel.contains(e.target)) return;
    const v=window.visualViewport, bottom=(v?.offsetTop || 0)+(v?.height ?? window.innerHeight);
    record(e.type,`kind=${e.pointerType || 'unknown'}; primary=${!!e.isPrimary}; fromBottom=${round(bottom-e.clientY)}`);
  },{capture:true,passive:true});
  for (const event of ['resize','orientationchange']) window.addEventListener(event,e=>record(e.type,JSON.stringify(viewport())),{capture:true,passive:true});
  for (const event of ['resize','scroll']) window.visualViewport?.addEventListener(event, e => {
    const now=performance.now(); if (now-lastViewport<100) return; lastViewport=now;
    record('viewport:'+e.type,JSON.stringify(viewport()));
  }, {passive:true});
  record('page:loaded', `build=${build}; mode=${mode()}; viewport=${JSON.stringify(viewport())}`);
})();
