(() => {
  const $ = id => document.getElementById(id);
  const dialog = $('signature-warning-dialog'), message = $('signature-warning-message');
  const accept = $('signature-warning-accept'), retry = $('signature-warning-retry');
  const licence = $('screen-license');
  let continuation = null, savedToken = '', epoch = 0, loaded = false, previousFocus;
  const token = () => localStorage.getItem('demoActivationToken');
  const valid = () => continuation && demoLoggedIn && demoActivated && !document.hidden && token() === savedToken && licence.classList.contains('active');
  function dismiss(proceed = false) {
    const next = proceed && valid() && loaded ? continuation : null;
    epoch++; continuation = null; loaded = false;
    accept.disabled = true; message.textContent = '';
    if (dialog.open) dialog.close();
    if (next) next();
    else if (licence.classList.contains('active')) previousFocus?.focus({preventScroll:true});
  }
  async function load() {
    if (!valid()) {dismiss();return;}
    const run = ++epoch;
    loaded = false; accept.disabled = true; retry.hidden = true;
    message.textContent = 'Loading the latest message…';
    try {
      const result = await demoRequest('/api/signature-warning', {token:savedToken});
      if (run !== epoch) return;
      if (!valid()) {dismiss();return;}
      if (typeof result.message !== 'string' || result.message.length > 1000) throw new Error('Invalid warning');
      loaded = true;
      if (!result.message.trim()) {dismiss(true);return;}
      // Admin content is plain text, never interpreted as markup.
      message.textContent = result.message;
      accept.disabled = false;
      $('signature-warning-title').focus({preventScroll:true});
    } catch (error) {
      if (run !== epoch) return;
      if (!valid()) {dismiss();return;}
      message.textContent = 'Could not load the warning. Try again before opening signature settings.';
      retry.hidden = false;
      if (error.status === 401 || error.status === 403) {dismiss();checkBrowserAccess();}
    }
  }
  function open(next) {
    if (continuation || !demoLoggedIn || !demoActivated || document.hidden || !licence.classList.contains('active')) return;
    continuation = next; savedToken = token(); previousFocus = document.activeElement;
    dialog.showModal(); $('signature-warning-cancel').focus(); load();
  }
  accept.addEventListener('click', () => {if (loaded) dismiss(true);});
  retry.addEventListener('click', load);
  $('signature-warning-cancel').addEventListener('click', () => dismiss());
  dialog.addEventListener('cancel', event => {event.preventDefault();dismiss();});
  dialog.addEventListener('close', () => {if (continuation && !dialog.open) dismiss();});
  document.addEventListener('visibilitychange', () => {if(document.hidden && continuation) dismiss();});
  new MutationObserver(() => {if(continuation && !licence.classList.contains('active')) dismiss();})
    .observe(licence, {attributes:true,attributeFilter:['class']});
  window.SignatureWarning = {open};
})();
