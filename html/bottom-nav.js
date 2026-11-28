/* Adjust navigation padding only. Page height and tap coordinates stay intact. */
(() => {
  const standalone = matchMedia('(display-mode: standalone)');
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function updateNavigationInset() {
    const gap = screen.height - innerHeight;
    const sameWidth = Math.abs(screen.width - innerWidth) <= 1;
    const normalScale = !window.visualViewport || Math.abs(visualViewport.scale - 1) < .01;
    const shortHomeScreen = ios && (navigator.standalone || standalone.matches) &&
      sameWidth && normalScale && gap >= 20 && gap <= 100;
    document.documentElement.classList.toggle('nav-short-viewport', !!shortHomeScreen);
  }
  updateNavigationInset();
  window.addEventListener('resize', updateNavigationInset);
  window.addEventListener('pageshow', updateNavigationInset);
  window.visualViewport?.addEventListener('resize', updateNavigationInset);
  standalone.addEventListener?.('change', updateNavigationInset);
})();
