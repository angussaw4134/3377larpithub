(() => {
  const $ = id => document.getElementById(id);
  const button = $('passkey-login'), setup = $('passkey-setup'), remove = $('passkey-remove');
  const message = $('passkey-message'), settingsMessage = $('passkey-settings-message');
  const heading = $('pin-heading'), progress = $('login-progress');
  let supported = false, enabled = false, busy = false, enrollAfterPin = false, transitioning = false;
  let epoch = 0, refreshedToken = '', automaticAttempt = false, controller, animations = [];
  const token = () => localStorage.getItem('demoActivationToken');
  const listeners = new Set();
  const state = () => ({supported, enabled, busy, message: settingsMessage.textContent || ''});
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const decode = value => Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
  const encode = value => btoa(String.fromCharCode(...new Uint8Array(value))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  function serialize(credential, registering) {
    const r = credential.response;
    const response = {clientDataJSON: encode(r.clientDataJSON)};
    if (registering) { response.attestationObject = encode(r.attestationObject); response.transports = r.getTransports?.() || []; }
    else { response.authenticatorData = encode(r.authenticatorData); response.signature = encode(r.signature); response.userHandle = r.userHandle ? encode(r.userHandle) : null; }
    return {id: credential.id, rawId: encode(credential.rawId), type: credential.type, authenticatorAttachment: credential.authenticatorAttachment, clientExtensionResults: credential.getClientExtensionResults(), response};
  }
  const request = (action, body = {}) => demoRequest('/api/passkeys/' + action, {token: token(), ...body});
  function paint() {
    button.hidden = !supported || !demoActivated;
    $('passkey-login-label').textContent = enabled ? 'Use Face ID' : 'Set up Face ID';
    $('passkey-login-label').hidden = enabled;
    button.setAttribute('aria-label', enabled ? 'Use Face ID' : 'Set up Face ID');
    button.disabled = busy;
    setup.disabled = busy || !supported;
    setup.textContent = 'Add another passkey'; setup.hidden = !enabled;
    remove.hidden = false; remove.disabled = busy || !supported;
    remove.textContent = enabled ? 'Face ID: On' : 'Face ID: Off';
    remove.setAttribute('aria-checked', String(enabled));
    listeners.forEach(listener => listener(state()));
  }
  function checking(on) {
    pinScreen.classList.toggle('login-checking', on);
    progress.hidden = !on;
    heading.textContent = on ? 'Logging in' : 'Log in with PIN';
    pinEntry.inert = on;
    $('pin-keypad').inert = on;
    pinScreen.setAttribute('aria-busy', String(on));
  }
  function finish() {
    if (!demoActivated || document.hidden) { pinBusy = false; checking(false); return; }
    transitioning = true; pinBusy = true;
    checking(true);
    const run = epoch, savedToken = token();
    clearTimeout(pinSubmitTimer);
    pinSubmitTimer = setTimeout(() => {
      if (run !== epoch || savedToken !== token() || !demoActivated || document.hidden) { transitioning = false; pinBusy = false; checking(false); return; }
      demoLoggedIn = true; pinInput.value = ''; updatePinDots(); show('home');
      const home = $('screen-home');
      if (!reduced() && typeof pinScreen.animate === 'function') {
        pinScreen.classList.add('login-exit-layer');
        const exit = pinScreen.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(-8px)'}],{duration:480,easing:'cubic-bezier(.22,1,.36,1)'});
        const enter = home.animate([{opacity:.4,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:560,easing:'cubic-bezier(.22,1,.36,1)'});
        animations = [exit,enter];
        exit.onfinish = () => { pinScreen.classList.remove('login-exit-layer'); checking(false); exit.cancel(); };
        enter.onfinish = () => {enter.cancel();animations=[];};
      } else checking(false);
      transitioning = false; pinBusy = false;
    }, reduced() ? 0 : 650);
  }
  function errorText(error) {
    if (['NotAllowedError','AbortError'].includes(error.name)) return 'Not completed. You can use your PIN or try again.';
    if (error.name === 'InvalidStateError') return 'This passkey is already registered. Try unlocking instead.';
    return error.message || 'Passkeys are unavailable. Use your PIN.';
  }
  async function ceremony(registering, automatic = false) {
    if (busy || !supported || !demoActivated || (registering && !demoLoggedIn && !pinBusy)) return false;
    busy = true; pinBusy = true; paint();
    const run = epoch, savedToken = token();
    const current = () => run === epoch && savedToken === token() && demoActivated;
    const output = registering && demoLoggedIn ? settingsMessage : message;
    output.textContent = registering ? 'Follow your device’s prompt to create an AccessHub demo passkey.' : '';
    controller = new AbortController();
    try {
      const action = registering ? 'register' : 'authenticate';
      const options = await request(action + '/options');
      if (!current()) return false;
      options.challenge = decode(options.challenge);
      if (registering) options.user.id = decode(options.user.id);
      for (const item of options[registering ? 'excludeCredentials' : 'allowCredentials'] || []) item.id = decode(item.id);
      const credential = await navigator.credentials[registering ? 'create' : 'get']({publicKey: options, signal: controller.signal});
      if (!current() || !credential) return false;
      const result = await request(action + '/verify', {credential: serialize(credential, registering)});
      if (!current() || result.verified !== true) return false;
      enabled = true;
      output.textContent = '';
      if (registering) message.textContent = '';
      if (!registering) finish();
      return true;
    } catch (error) {
      if (!current()) return false;
      output.textContent = automatic && error.name === 'NotAllowedError' ? 'Use your PIN or tap Face ID / passkey.' : errorText(error);
      if (error.status === 401 || error.status === 403) await checkBrowserAccess();
      return false;
    } finally {
      if (run === epoch) {busy = false; pinBusy = transitioning; controller = null; paint();}
    }
  }
  async function ready() {
    if (!demoActivated || refreshedToken === token()) return;
    const run = epoch, savedToken = token(); refreshedToken = savedToken;
    try {
      supported = window.isSecureContext && location.protocol !== 'file:' && !!window.PublicKeyCredential && !!navigator.credentials && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      if (run !== epoch || savedToken !== token()) return;
      if (!supported) {settingsMessage.textContent = 'Open the HTTPS website on a device with Face ID, Touch ID or a screen lock. PIN login is still available.';paint();return;}
      enabled = (await request('status')).enabled;
      if (run !== epoch || savedToken !== token()) return;
      paint();
      if ((window.SecuritySettings?.automaticFaceId() ?? true) && enabled && !automaticAttempt && !demoLoggedIn && pinScreen.classList.contains('active') && !document.hidden && !pinInput.value && !pinBusy) {
        automaticAttempt = true; ceremony(false, true);
      }
    } catch { if (run === epoch) {refreshedToken='';settingsMessage.textContent='Unable to check passkey settings. PIN login is still available.';paint();} }
  }
  async function afterPin() {
    const run = epoch, savedToken = token();
    if (enrollAfterPin) {enrollAfterPin = false; await ceremony(true);}
    if (run === epoch && savedToken === token()) finish();
  }
  function cancel() {
    epoch++; controller?.abort(); controller=null; busy=false; pinBusy=false; transitioning=false; enrollAfterPin=false; refreshedToken=''; enabled=false;
    clearTimeout(pinSubmitTimer); animations.forEach(a=>a.cancel()); animations=[];
    pinScreen.classList.remove('login-exit-layer'); checking(false); message.textContent=''; paint();
  }
  button.addEventListener('click', () => {
    if (busy || pinBusy) return;
    if (enabled) ceremony(false);
    else {enrollAfterPin=true;message.textContent='Enter your PIN first, then follow the device prompt.';pinInput.focus({preventScroll:true});}
  });
  setup.addEventListener('click', () => {if(demoLoggedIn) ceremony(true);});
  async function toggle() {
    if (!demoLoggedIn || busy) return;
    if (!enabled) { await ceremony(true); return; }
    busy=true;paint();const run=epoch, savedToken=token();
    try {await request('remove');if(run===epoch && savedToken===token()){enabled=false;enrollAfterPin=false;message.textContent='';settingsMessage.textContent='Face ID is off. Use your PIN to log in. The saved passkey can be removed separately in your device’s password settings.';}}
    catch(error){if(run===epoch)settingsMessage.textContent=errorText(error);}
    finally{if(run===epoch){busy=false;paint();}}
  }
  remove.addEventListener('click', toggle);
  window.DemoLogin = {ready, afterPin, cancel, toggle, state,
    subscribe(listener) {listeners.add(listener);listener(state());return () => listeners.delete(listener);},
    lock() {automaticAttempt = true; cancel();}
  };
  ready();
})();
