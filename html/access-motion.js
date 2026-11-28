(() => {
  const buttons = [...document.querySelectorAll('.access-motion')];
  const statuses = [...document.querySelectorAll('.access-motion-status')];
  const scenes = [...document.querySelectorAll('.access-scene')];
  let enabled = false, waiting = false, frame = 0, baseline = null, timeout;
  const message = text => statuses.forEach(el => el.textContent = text);
  function paint(x, y) {
    if (frame) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      scenes.forEach(scene => {scene.style.setProperty('--tilt-x', x+'px');scene.style.setProperty('--tilt-y', y+'px');});
      frame = 0;
    });
  }
  function orientation(event) {
    if (!enabled || document.hidden || event.beta === null || event.gamma === null) return;
    if (!scenes.some(scene => !scene.classList.contains('hidden'))) return;
    clearTimeout(timeout);
    if (!baseline) {baseline = [event.gamma,event.beta];message('Motion is on. Tilt your phone to move the background.');}
    const clamp = value => Math.max(-30, Math.min(30, value));
    paint(clamp(event.gamma-baseline[0]),clamp(event.beta-baseline[1]));
  }
  function stop() {
    enabled = false; baseline = null; clearTimeout(timeout);
    window.removeEventListener('deviceorientation',orientation);
    buttons.forEach(button => {button.textContent='✧ Enable phone motion';button.setAttribute('aria-pressed','false');});
    paint(0,0);
  }
  async function toggle() {
    if (waiting) return;
    if (enabled) {stop();message('Motion effects are off.');return;}
    if (!window.isSecureContext) {message('Phone motion needs a secure HTTPS link. It is unavailable on this local Wi-Fi address.');return;}
    const Sensor = window.DeviceOrientationEvent;
    if (!Sensor) {message('This browser does not support phone motion.');return;}
    waiting = true;
    try {
      if (typeof Sensor.requestPermission === 'function' && await Sensor.requestPermission() !== 'granted') {
        message('Motion permission was not granted. You can continue without it.');return;
      }
      enabled = true;baseline = null;
      buttons.forEach(button => {button.textContent='✧ Turn motion off';button.setAttribute('aria-pressed','true');});
      message('Motion allowed. Gently tilt your phone.');
      window.addEventListener('deviceorientation',orientation,{passive:true});
      timeout = setTimeout(()=>{if(!baseline){stop();message('No motion data received. Check your browser’s motion settings.');}},6000);
    } catch {message('Motion access is unavailable. You can continue without it.');}
    finally {waiting = false;}
  }
  buttons.forEach(button=>button.addEventListener('click',toggle));
  document.addEventListener('visibilitychange',()=>{if(document.hidden){baseline=null;paint(0,0);}});
  window.addEventListener('pagehide',stop);
})();
