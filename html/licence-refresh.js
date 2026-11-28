/* Reference motion: deeper rubber-band pull, stationary header spinner,
   eased return to a 60px loading gap, then a gentle close. */
(() => {
  const screen = document.getElementById('screen-license');
  const scroll = screen?.querySelector('.scroll');
  const body = document.getElementById('licBody');
  const spinner = document.getElementById('licRefresh');
  if (!screen || !scroll || !body) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const threshold = 58, hold = 60, max = 360;
  const holdDuration = 650, settleDuration = 380;
  let state = 'idle', edge = 0, startY = 0, offset = 0, frame = 0, timer = 0;
  const damp = distance => max * distance / (max + distance);
  function paint() {
    frame = 0;
    body.style.transform = `translate3d(0,${offset}px,0)`;
    if (spinner) {
      spinner.style.opacity = offset > 0 ? String(Math.min(1, offset / hold)) : '0';
      spinner.style.transform = 'none';
    }
  }
  function queuePaint() { if (!frame) frame = requestAnimationFrame(paint); }
  function stopFrame() { if (frame) cancelAnimationFrame(frame); frame = 0; }
  function reset() {
    clearTimeout(timer); timer = 0; stopFrame();
    state = 'idle'; edge = 0; offset = 0;
    body.style.transition = 'none'; body.style.transform = '';
    screen.removeAttribute('aria-busy');
    if (spinner) { spinner.style.opacity = '0'; spinner.style.transform = ''; spinner.classList.remove('spin'); }
  }
  function settle() {
    clearTimeout(timer); stopFrame(); state = 'settling';
    body.style.transition = reduced.matches ? 'none' : `transform ${settleDuration}ms cubic-bezier(.22,1,.36,1)`;
    if (spinner) spinner.style.transition = reduced.matches ? 'none' : 'opacity 160ms ease';
    offset = 0; paint();
    timer = setTimeout(reset, reduced.matches ? 0 : settleDuration + 20);
  }
  function begin(y, target) {
    if (state !== 'idle' || !screen.classList.contains('active')) return;
    if (target?.closest('button, input, textarea, select, canvas, a')) return;
    edge = scroll.scrollTop <= 1 ? 1 : scroll.scrollTop >= scroll.scrollHeight - scroll.clientHeight - 1 ? -1 : 0;
    if (!edge) return;
    startY = y; offset = 0; state = 'dragging';
    body.style.transition = 'none';
    if (spinner) { spinner.style.transition = 'opacity 180ms ease'; spinner.style.top = '16px'; }
  }
  function move(y, event) {
    if (state !== 'dragging') return;
    const delta = y - startY;
    if (edge * delta <= 0) { reset(); return; }
    offset = edge * damp(Math.abs(delta));
    if (spinner) spinner.classList.toggle('spin', edge === 1);
    queuePaint();
    if (event.cancelable) event.preventDefault();
  }
  function release(cancelled = false) {
    if (state !== 'dragging') return;
    stopFrame(); paint();
    // Commit the final drag frame before transitioning to the resting offset.
    body.getBoundingClientRect();
    if (cancelled || edge !== 1 || offset < threshold) { settle(); return; }
    startRefresh();
  }
  function startRefresh() {
    state = 'refreshing'; screen.setAttribute('aria-busy', 'true');
    if (spinner) { spinner.style.top = '16px'; spinner.classList.add('spin'); }
    body.style.transition = reduced.matches ? 'none' : 'transform 600ms cubic-bezier(.16,1,.3,1)';
    if (spinner) spinner.style.transition = reduced.matches ? 'none' : 'opacity 160ms ease';
    offset = hold; paint();
    timer = setTimeout(() => {
      if (!screen.classList.contains('active') || document.hidden) { reset(); return; }
      licPulse();
      settle();
    }, holdDuration);
  }
  function refreshFromMenu() {
    if (state !== 'idle' || !screen.classList.contains('active') || document.hidden) return false;
    state = 'queued';
    // Let the menu slide away, then reveal the same loading gap as a pull.
    timer = setTimeout(() => {
      if (!screen.classList.contains('active') || document.hidden) { reset(); return; }
      scroll.scrollTop = 0; offset = 0; stopFrame();
      body.style.transition = 'none'; paint(); body.getBoundingClientRect();
      startRefresh();
    }, reduced.matches ? 0 : 320);
    return true;
  }
  window.LicenceRefresh = { refresh: refreshFromMenu };
  scroll.addEventListener('touchstart', event => {
    if (event.touches.length === 1) begin(event.touches[0].clientY, event.target);
    else if (state === 'dragging') release(true);
  }, { passive: true });
  scroll.addEventListener('touchmove', event => {
    if (event.touches.length === 1) move(event.touches[0].clientY, event);
    else if (state === 'dragging') release(true);
  }, { passive: false });
  scroll.addEventListener('touchend', () => release(), { passive: true });
  scroll.addEventListener('touchcancel', () => release(true), { passive: true });
  scroll.addEventListener('mousedown', event => { if (event.button === 0) begin(event.clientY, event.target); });
  window.addEventListener('mousemove', event => move(event.clientY, event));
  window.addEventListener('mouseup', () => release());
  window.addEventListener('blur', reset);
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
  new MutationObserver(() => { if (!screen.classList.contains('active')) reset(); })
    .observe(screen, { attributes: true, attributeFilter: ['class'] });
})();
