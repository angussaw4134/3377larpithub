/* UI motion only: access checks and navigation remain owned by the app. */
(() => {
  'use strict';
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const active = new Map();
  function stop() {
    for (const animation of active.values()) animation.cancel();
    active.clear();
  }
  function navigate(from, page) {
    stop();
    // Login and licence already own their transitions. Never animate the root
    // viewport: Safari safe-area geometry and pinned navigation stay unchanged.
    if (!from || from === page || !page || preference.matches || document.hidden ||
        from.id === 'screen-splash' || page.id === 'screen-splash' || page.id === 'screen-license') return;
    const content = page.querySelector('.scroll') || page;
    if (typeof content.animate !== 'function') return;
    const animation = content.animate([{opacity:0.3},{opacity:1}], {
      duration:280, easing:'cubic-bezier(.22,1,.36,1)'
    });
    active.set(content, animation);
    const complete = () => {
      if (active.get(content) !== animation) return;
      active.delete(content);
      animation.onfinish = animation.oncancel = null;
      animation.cancel();
    };
    animation.onfinish = complete;
    animation.oncancel = complete;
  }
  preference.addEventListener('change', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.AppMotion = {navigate};
})();
