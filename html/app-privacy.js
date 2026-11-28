(() => {
  const cover = document.getElementById('app-privacy-cover');
  if (!cover) return;
  // WebKit may snapshot before visibilitychange. Earlier signals are best-effort:
  // iOS can consume the system gesture without sending any touch events here.
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = !!navigator.standalone || !!window.matchMedia?.('(display-mode: standalone)').matches;
  window.PrivacyController = {build:'privacy-6'};
  let edge = null, recovery = null, windowBlurred = false, focusRevision = 0;
  const focused = () => typeof document.hasFocus !== 'function' || document.hasFocus();
  const trace = (event,detail='') => window.PrivacyDiagnostics?.record(event,detail);
  // Decode ahead of the transition, never wait for a network/image promise in
  // the actual conceal handler. The opaque background works even if this fails.
  const coverImage = cover.querySelector?.('img');
  coverImage?.decode?.().then(() => trace('cover:image-ready'), () => trace('cover:image-unavailable'));
  function clearRecovery() {
    if (recovery !== null) clearTimeout(recovery);
    recovery = null;
  }
  function conceal(reason) {
    const changed = cover.hidden;
    cover.hidden = false;
    trace(changed ? 'cover:on' : 'cover:kept', reason);
    if (changed) window.requestAnimationFrame?.(() => {
      trace('cover:frame-callback', `cover=${!cover.hidden}; callback only, not proof of an iOS snapshot`);
    });
  }
  function reveal() {
    if (document.hidden || windowBlurred || !focused()) {
      if (!cover.hidden) trace('cover:restore-blocked', `hidden=${document.hidden}; blurred=${windowBlurred}; focus=${focused()}`);
      return;
    }
    const changed = !cover.hidden;
    cover.hidden = true;
    if (changed) trace('cover:off','foreground recovery');
    const video = document.querySelector('.lic-video');
    const licence = document.getElementById('screen-license');
    if (video && licence?.classList.contains('active')) video.play().catch(() => {});
  }
  function syncVisibility() {
    if (document.hidden) conceal('visibility hidden');
    else resume();
  }
  function resume() {
    focusRevision++;
    clearRecovery();
    edge = null;
    windowBlurred = false;
    reveal();
  }
  window.addEventListener('blur', () => {
    const revision = focusRevision;
    // Clicking the site's Favourites iframe also blurs the parent window.
    queueMicrotask(() => {
      if (revision !== focusRevision) { trace('blur:ignored','newer focus event'); return; }
      if (!document.hidden && document.activeElement?.tagName === 'IFRAME') { trace('blur:ignored','iframe focus'); return; }
      // WebKit can dispatch blur while hasFocus() still returns true.
      // Trust the event and keep gesture recovery from revealing the page.
      windowBlurred = true;
      clearRecovery();
      conceal('window blur');
    });
  });
  document.addEventListener('visibilitychange', syncVisibility);
  window.addEventListener('focus', resume);
  window.addEventListener('pagehide', () => conceal('pagehide'));
  window.addEventListener('pageshow', syncVisibility);
  if (ios) {
    document.addEventListener('touchstart', event => {
      edge = null;
      if (document.hidden || event.touches.length !== 1) return;
      // A new interaction also recovers after a dismissed system prompt.
      if (focused()) resume();
      const active = document.activeElement;
      if (active?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active?.tagName || '')) return;
      if (document.querySelector('dialog[open]')) return;
      const touch = event.touches[0];
      const viewport = window.visualViewport;
      const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      if (touch.clientY >= bottom - 28 && touch.clientY <= bottom + 1) {
        // In Home Screen mode, protect the licence on the initial bottom-strip
        // touch, before waiting for movement that iOS may never deliver.
        const early = standalone && bottom-touch.clientY<=12 &&
          document.getElementById('screen-license')?.classList.contains('active') &&
          !event.target?.closest?.('button,a,input,textarea,select,[role="button"],[contenteditable]');
        edge = {id:touch.identifier,x:touch.clientX,y:touch.clientY,preview:!!early,early:!!early,swipe:false};
        trace('edge:armed',`fromBottom=${Math.round(bottom-touch.clientY)}`);
        if (early) conceal('initial bottom touch on Home Screen licence');
      }
    }, {passive:true,capture:true});
    document.addEventListener('touchmove', event => {
      if (!edge) return;
      if (event.touches.length !== 1) { finishGesture(); return; }
      const touch = event.touches[0];
      if (touch.identifier !== edge.id) return;
      const up = edge.y - touch.clientY, across = Math.abs(edge.x - touch.clientX);
      if (!edge.swipe && (up < -12 || (across >= 24 && across >= Math.abs(up)))) {
        trace('edge:disarmed','horizontal or downward movement');
        const wasEarly = edge.early;
        edge = null;
        if (wasEarly) reveal();
        return;
      }
      if (up >= 24 && across < up * .75 && !edge.swipe) { edge.swipe = true; edge.preview = true; conceal('bottom-edge swipe'); }
    }, {passive:true,capture:true});
    function finishGesture(cancelled = false) {
      const preview = edge?.preview;
      const earlyTap = edge?.early && !edge.swipe && !cancelled;
      edge = null;
      if (!preview) return;
      clearRecovery();
      if (earlyTap) { reveal(); return; }
      // A normal page swipe must not leave the cover stuck on screen.
      trace('edge:recovery-scheduled','450ms foreground check');
      recovery = setTimeout(() => { recovery = null; reveal(); }, 450);
    }
    document.addEventListener('touchend', () => finishGesture(), {passive:true,capture:true});
    document.addEventListener('touchcancel', event => {
      // Native UI can take over before the page receives a qualifying move.
      // Cancellation is only a hint, so limit it to the tracked bottom touch.
      const cancelled = edge && Array.from(event?.changedTouches || []).some(touch => touch.identifier === edge.id);
      if (cancelled && (event.touches?.length || 0) < 2) {
        edge.preview = true;
        conceal('bottom-edge touch cancelled');
      }
      finishGesture(true);
    }, {passive:true,capture:true});
  }
  trace('detector:ready',`build=privacy-6; standalone=${standalone}; earlyLicenceEdge=12px`);
  syncVisibility();
})();
