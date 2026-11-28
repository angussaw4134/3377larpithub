(() => {
  const $ = id => document.getElementById(id);
  const page = $('screen-security');
  const preferenceKey = 'demoSecuritySettings';
  let preferences = {automaticFaceId:true, lockMinutes:5};
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey));
    if (typeof saved?.automaticFaceId === 'boolean') preferences.automaticFaceId = saved.automaticFaceId;
    if ([0,1,5,15].includes(saved?.lockMinutes)) preferences.lockMinutes = saved.lockMinutes;
  } catch {}
  let view = 'main', stage = 'current', digits = '', currentPin = '', nextPin = '';
  let pinTimer, pinPending = false, lockTimer, lastActivity = Date.now(), wasLoggedIn = false;
  const titles = {main:'Security settings',auto:'Face ID',lock:'Auto lock',mfa:'Multi-factor authentication',pin:'Change PIN'};
  const lockLabel = () => preferences.lockMinutes ? `After ${preferences.lockMinutes} minute${preferences.lockMinutes === 1 ? '' : 's'}` : 'Never';

  function clearPin() {
    clearTimeout(pinTimer); pinPending = false; digits = ''; currentPin = ''; nextPin = ''; stage = 'current';
    $('security-pin-error').textContent = '';
    paintPin();
  }
  function paintPin() {
    $('security-pin-heading').textContent = {current:'Enter your current PIN',new:'Set a new PIN for this device',confirm:'Confirm your new PIN'}[stage];
    [...$('security-pin-dots').children].forEach((dot,index) => {
      dot.classList.toggle('filled', index < digits.length);
      dot.classList.toggle('current', index === digits.length);
    });
    $('security-pin-progress').textContent = `${digits.length} of 4 digits entered`;
    $('security-keypad').setAttribute('aria-busy', String(pinPending));
  }
  function open(next, focus = true) {
    clearPin(); view = next;
    for (const name of Object.keys(titles)) $('security-' + name).hidden = name !== next;
    $('security-title').textContent = titles[next];
    $('security-back').textContent = next === 'pin' ? '×' : '‹';
    $('security-back').setAttribute('aria-label', next === 'main' ? 'Back to Manage account' : next === 'pin' ? 'Cancel PIN change' : 'Back to Security settings');
    page.classList.toggle('pin-mode', next === 'pin');
    $('security-error').textContent = '';
    page.querySelector('.security-scroll').scrollTop = 0;
    render();
    if (focus) $(next === 'pin' ? 'security-pin-heading' : 'security-title').focus({preventScroll:true});
  }
  function render() {
    $('security-auto-label').textContent = preferences.automaticFaceId ? 'Automatically on log in' : 'When I tap Face ID';
    $('security-lock-label').textContent = lockLabel();
    page.querySelectorAll('[data-security-auto]').forEach(button => button.setAttribute('aria-pressed', String((button.dataset.securityAuto === 'true') === preferences.automaticFaceId)));
    page.querySelectorAll('[data-security-lock]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.securityLock) === preferences.lockMinutes)));
    const phone = DemoSettings.getContact().phone.replace(/\D/g, '');
    $('security-mfa-phone').textContent = phone ? '•'.repeat(Math.max(0,phone.length - 4)) + phone.slice(-4) : 'No mobile number saved';
  }
  function savePreferences(patch) {
    const next = {...preferences, ...patch};
    try {localStorage.setItem(preferenceKey, JSON.stringify(next));}
    catch { $('security-error').textContent = 'Could not save. Browser storage is unavailable.'; return; }
    preferences = next; render(); armLock();
    $('security-error').textContent = '';
  }
  function pressDigit(key) {
    if (!demoLoggedIn || view !== 'pin' || !page.classList.contains('active') || pinPending) return;
    if (key === 'delete') digits = digits.slice(0,-1);
    else if (/^\d$/.test(key)) digits = (digits + key).slice(0,4);
    else return;
    $('security-pin-error').textContent = '';
    pinPending = digits.length === 4; paintPin();
    if (!pinPending) return;
    pinTimer = setTimeout(() => {
      pinPending = false;
      if (!demoLoggedIn || view !== 'pin' || !page.classList.contains('active')) {clearPin();return;}
      if (stage === 'current') {
        if (digits !== DemoSettings.getPin()) $('security-pin-error').textContent = 'Incorrect current PIN. Try again.';
        else {currentPin = digits; stage = 'new';}
      } else if (stage === 'new') {nextPin = digits; stage = 'confirm';}
      else {
        if (digits !== nextPin) {
          stage = 'new'; nextPin = '';
          $('security-pin-error').textContent = 'PINs did not match. Enter a new PIN again.';
        } else {
          try {
            DemoSettings.changePin(currentPin, nextPin, digits);
            open('main'); $('security-status').textContent = 'PIN changed for this device.';
            return;
          } catch (error) {
            stage = 'current'; currentPin = ''; nextPin = '';
            $('security-pin-error').textContent = error.message === 'Current PIN is incorrect.' ? error.message : 'Could not save your PIN. Try again.';
          }
        }
      }
      digits = ''; paintPin();
      $('security-pin-heading').focus({preventScroll:true});
    }, 180);
  }
  function lock() {
    clearTimeout(lockTimer); clearPin();
    window.DemoLogin?.lock();
    demoLoggedIn = false; wasLoggedIn = false;
    pinInput.value = ''; updatePinDots();
    $('edit-cancel').click();
    document.querySelectorAll('.lic-sheet').forEach(sheet => {sheet.classList.remove('open');sheet.hidden = true;});
    show('splash');
    $('pin-error').textContent = 'Locked after inactivity. Enter your PIN or use Face ID.';
    // Refresh passkey availability without reopening a biometric prompt automatically.
    window.DemoLogin?.ready();
  }
  function expired() {
    return demoLoggedIn && preferences.lockMinutes > 0 && Date.now() - lastActivity >= preferences.lockMinutes * 60000;
  }
  function armLock() {
    clearTimeout(lockTimer);
    if (!demoLoggedIn || !preferences.lockMinutes) return;
    if (expired()) {lock();return;}
    lockTimer = setTimeout(armLock, Math.max(1, preferences.lockMinutes * 60000 - (Date.now() - lastActivity)));
  }
  function activity() {
    if (!demoLoggedIn || document.hidden) return;
    // A wake-up tap must not extend an already expired session.
    if (expired()) {lock();return;}
    lastActivity = Date.now(); armLock();
  }
  function onNavigate(name) {
    if (demoLoggedIn && !wasLoggedIn) lastActivity = Date.now();
    wasLoggedIn = demoLoggedIn;
    if (name === 'security') open('main'); else clearPin();
    armLock();
  }
  function connectLogin() {
    window.DemoLogin.subscribe(state => {
      const toggle = $('security-face-toggle');
      toggle.disabled = true;
      toggle.setAttribute('aria-checked', String(state.enabled));
      toggle.querySelector('span').textContent = state.enabled ? 'On' : 'Off';
      $('security-status').textContent = state.message;
    });
  }
  $('security-back').addEventListener('click', () => {if(view === 'main') show('account');else open('main');});
  for (const name of ['auto','lock','mfa','pin']) $('security-' + name + '-open').disabled = true;
  page.querySelectorAll('[data-security-auto]').forEach(button => button.addEventListener('click', () => {if(demoLoggedIn)savePreferences({automaticFaceId:button.dataset.securityAuto === 'true'});}));
  page.querySelectorAll('[data-security-lock]').forEach(button => button.addEventListener('click', () => {if(demoLoggedIn)savePreferences({lockMinutes:Number(button.dataset.securityLock)});}));
  page.querySelectorAll('[data-security-digit]').forEach(button => button.addEventListener('click', () => pressDigit(button.dataset.securityDigit)));
  page.addEventListener('keydown', event => {
    if (view !== 'pin') return;
    if (/^\d$/.test(event.key) || event.key === 'Backspace') {event.preventDefault();pressDigit(event.key === 'Backspace' ? 'delete' : event.key);}
    if (event.key === 'Escape') {event.preventDefault();open('main');}
  });
  ['pointerdown','keydown','touchstart','scroll'].forEach(type => document.addEventListener(type, activity, {capture:true,passive:true}));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearPin();
    armLock();
  });
  window.addEventListener('pageshow', armLock);
  window.addEventListener('focus', armLock);
  window.SecuritySettings = {onNavigate, connectLogin, automaticFaceId:() => preferences.automaticFaceId};
  render();
})();
