/* Some iOS Home Screen launches report a viewport one status-bar shorter
   than the screen while painting from its top edge. Correct only that narrow
   configuration, without changing normal tabs, zoomed views, or split views. */
(() => {
  const root = document.documentElement;
  const standalone = window.matchMedia('(display-mode: standalone)');
  function syncLayout() {
    const homeScreen = !!navigator.standalone || standalone.matches;
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const gap = screen.height - innerHeight;
    const fullWidth = Math.abs(screen.width - innerWidth) <= 1;
    const unzoomed = !window.visualViewport || Math.abs(visualViewport.scale - 1) < .01;
    const compensate = ios && homeScreen && fullWidth && unzoomed && gap >= 20 && gap <= 100;
    if (compensate) root.style.setProperty('--standalone-full-height', `${screen.height}px`);
    else root.style.removeProperty('--standalone-full-height');
    root.classList.toggle('standalone-height-correction', compensate);
  }
  syncLayout();
  window.addEventListener('resize', syncLayout);
  window.addEventListener('pageshow', syncLayout);
  window.addEventListener('orientationchange', syncLayout);
  window.visualViewport?.addEventListener('resize', syncLayout);
  standalone.addEventListener?.('change', syncLayout);
})();
