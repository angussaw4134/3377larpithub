const DemoSettings = (() => {
  const storageKey = 'demoProfileSettings';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
  const ownerKey=storageKey+'Owner';
  let owner=localStorage.getItem('demoActivationToken')||'', revision=0, loading=null, saving=false, generation=0, editorRun=0, hydrated=false;
  if(localStorage.getItem(ownerKey)&&localStorage.getItem(ownerKey)!==owner)saved={};
  // Contact and signature data come only from the server. Keep just the device PIN locally.
  saved={pin:saved.pin};
  function persistCache(update) {
    saved=update;
    try { localStorage.setItem(storageKey,JSON.stringify({pin:update.pin}));localStorage.setItem(ownerKey,owner); } catch {}
  }
  persistCache(saved);
  function resetRemote() {
    generation++;loading=null;revision=0;hydrated=false;close();editorReady=false;
    const current=localStorage.getItem('demoActivationToken')||'';
    saved={pin:current===owner?saved.pin:undefined};owner=current;
    typed.value='';email.value='';phone.value='';otherPhone.value='';strokes=[];
    persistCache(saved);render();renderCard();renderAccount();
  }
  function syncOwner(){if(owner!==(localStorage.getItem('demoActivationToken')||''))resetRemote();}
  async function settingsRequest(body) {
    const token=localStorage.getItem('demoActivationToken')||'';
    if(!token||token!==owner)throw new Error('Your access changed. Reload this page before saving.');
    const run=generation;
    const response=await fetch('/api/profile-settings',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,...body}),signal:AbortSignal.timeout(15000)});
    const result=await response.json();
    if(run!==generation||token!==localStorage.getItem('demoActivationToken'))throw new Error('Your access changed. Reopen settings.');
    if(!response.ok){
      if(response.status===401||response.status===403)resetRemote();
      throw new Error(result.error||'Could not save settings.');
    }
    return result;
  }
  async function load() {
    syncOwner();
    if(!loading)loading=(async()=>{
      const result=await settingsRequest({action:'load'});
      revision=result.revision;
      persistCache({pin:saved.pin,...(result.settings||{})});
      hydrated=true;
      renderCard();renderAccount();
    })();
    const request=loading;
    try {await request;} finally {if(loading===request)loading=null;}
  }
  async function saveRemote(update) {
    const fields=['email','phone','otherPhone','signatureText','signatureStrokes'];
    const settings=Object.fromEntries(fields.map(k=>[k,update[k]??(k==='signatureStrokes'?[]:'')]));
    const result=await settingsRequest({action:'save',revision,settings});
    revision=result.revision;
    persistCache({...update,...result.settings});
  }
  const getPin = () => {syncOwner();return /^\d{4}$/.test(saved.pin || '') ? saved.pin : '3377';};
  const canvas = document.getElementById('signature-pad');
  const context = canvas.getContext('2d');
  const typed = document.getElementById('signature-text');
  const email = document.getElementById('settings-email');
  const phone = document.getElementById('settings-phone');
  const otherPhone = document.getElementById('settings-other-phone');
  const accountEmail = document.getElementById('account-email');
  const cardCanvas = document.getElementById('lic-drawing-preview');
  const cardButton = document.getElementById('lic-drawing-edit');
  const error = document.getElementById('demo-settings-error');
  const pinFields = ['settings-current-pin', 'settings-new-pin', 'settings-confirm-pin'].map(id => document.getElementById(id));
  let strokes = [], drawing = null, pointer = null, editorReady = false;
  function paintDrawing(target, paths, text) {
    const ctx = target.getContext('2d');
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, target.width, target.height);
    ctx.strokeStyle = '#20252a'; ctx.lineWidth = 4;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const stroke of paths) {
      ctx.beginPath();
      stroke.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      if (stroke.length === 1) ctx.lineTo(stroke[0][0] + .1, stroke[0][1]);
      ctx.stroke();
    }
    if (text) {
      ctx.font = 'italic 68px cursive'; ctx.fillStyle = '#20252a';
      ctx.fillText(text, 30, 165, 840);
    }
  }
  function renderCard() {
    if (!cardCanvas || !cardButton) return;
    const paths = Array.isArray(saved.signatureStrokes) ? saved.signatureStrokes : [];
    const text = typeof saved.signatureText === 'string' ? saved.signatureText : '';
    const hasDrawing = paths.some(stroke => Array.isArray(stroke) && stroke.length > 0) || text.trim().length > 0;
    cardButton.classList.toggle('has-drawing', hasDrawing);
    paintDrawing(cardCanvas, paths, text);
  }
  function renderAccount() {
    if (!accountEmail) return;
    const address = typeof saved.email === 'string' ? saved.email.trim() : '';
    accountEmail.textContent = address;
    accountEmail.title = address;
    accountEmail.hidden = !address;
    window.AccountDetails?.render();
  }
  function getContact() {
    syncOwner();
    return Object.fromEntries(['email', 'phone', 'otherPhone'].map(key => [key, typeof saved[key] === 'string' ? saved[key] : '']));
  }
  function contactError(contact) {
    if (contact.email && (contact.email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(contact.email))) return 'Enter a valid email address, or leave it blank.';
    for (const key of ['phone', 'otherPhone']) {
      const number = contact[key];
      if (number && (!/^[+\d\s().-]+$/.test(number) || !/^\d{6,15}$/.test(number.replace(/\D/g, '')) || number.length > 32)) return 'Enter a valid phone number, or leave it blank.';
    }
    return '';
  }
  async function updateContact(patch) {
    await load();
    const contact = getContact();
    for (const key of Object.keys(contact)) if (typeof patch[key] === 'string') contact[key] = patch[key].trim();
    const message = contactError(contact);
    if (message) throw new Error(message);
    const updated = {...saved, ...contact};
    await saveRemote(updated);
    renderAccount();
  }
  function render() {
    paintDrawing(canvas, strokes, typed.value);
    context.fillStyle = '#ffffff'; context.fillRect(0, 250, 900, 50);
    context.fillStyle = '#555555'; context.font = 'bold 21px sans-serif';
    context.fillText('SIGNATURE PREVIEW ONLY', 18, 283);
  }
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return [Math.max(0, Math.min(900, (event.clientX-rect.left)*900/rect.width)),
      Math.max(0, Math.min(245, (event.clientY-rect.top)*300/rect.height))];
  }
  function stopDrawing() { drawing = null; pointer = null; }
  canvas.addEventListener('pointerdown', event => {
    if(!editorReady)return;
    if (pointer !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault(); typed.value = '';
    pointer = event.pointerId; drawing = [point(event)]; strokes.push(drawing);
    canvas.setPointerCapture(pointer); render();
  });
  canvas.addEventListener('pointermove', event => {
    if (!drawing || pointer !== event.pointerId) return;
    drawing.push(point(event)); render();
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(type => canvas.addEventListener(type, stopDrawing));
  typed.addEventListener('input', () => { strokes = []; stopDrawing(); render(); });
  document.getElementById('signature-clear').addEventListener('click', () => {
    strokes = []; typed.value = ''; stopDrawing(); render();
  });
  function close() { editorRun++;editorReady=false;pinFields.forEach(input => input.value = ''); stopDrawing(); }
  async function open() {
    syncOwner();
    close(); editorReady=false; error.textContent = 'Loading saved settings…';
    const run=editorRun;
    typed.value='';email.value='';phone.value='';otherPhone.value='';strokes=[];render();
    try { await load(); } catch(e) { if(run===editorRun)error.textContent=e.message;return; }
    if(run!==editorRun)return;
    strokes = JSON.parse(JSON.stringify(Array.isArray(saved.signatureStrokes) ? saved.signatureStrokes : []));
    typed.value = saved.signatureText || ''; render();
    email.value = typeof saved.email === 'string' ? saved.email : '';
    phone.value = typeof saved.phone === 'string' ? saved.phone : '';
    otherPhone.value = typeof saved.otherPhone === 'string' ? saved.otherPhone : '';
    editorReady=true;error.textContent='';
  }
  function validatePin(current, next, confirmation, existing) {
    if (!current && !next && !confirmation) return '';
    if (current !== existing) return 'Current PIN is incorrect.';
    if (!/^\d{4}$/.test(next)) return 'New PIN must contain exactly four digits.';
    if (next !== confirmation) return 'The new PINs do not match.';
    return '';
  }
  function changePin(current, next, confirmation) {
    if (!/^\d{4}$/.test(next)) throw new Error('New PIN must contain exactly four digits.');
    const message = validatePin(current, next, confirmation, getPin());
    if (message) throw new Error(message);
    const update = {...saved, pin: next};
    persistCache(update);
  }
  async function save() {
    if(!editorReady){error.textContent='Close and reopen settings to load your saved details before saving.';return false;}
    if(saving)return false;
    saving=true;
    try {
    // Save against the revision opened by this editor; never overwrite a newer server edit.
    const nextEmail = email.value.trim();
    const contact = {email: nextEmail, phone: phone.value.trim(), otherPhone: otherPhone.value.trim()};
    email.value = nextEmail;
    if (!email.checkValidity() || nextEmail.length > 254) {
      error.textContent = 'Enter a valid email address, or leave it blank.';
      email.focus();
      email.scrollIntoView({block:'nearest'});
      return false;
    }
    const contactMessage = contactError(contact);
    if (contactMessage) { error.textContent = contactMessage; error.scrollIntoView({block:'nearest'}); return false; }
    const [current, next, confirmation] = pinFields.map(input => input.value);
    const message = validatePin(current, next, confirmation, getPin());
    if (message) { error.textContent = message; error.scrollIntoView({block:'nearest'}); return false; }
    const update = {...saved, pin: next || getPin(), signatureText: typed.value, signatureStrokes: strokes, ...contact};
    await saveRemote(update);
    renderCard(); renderAccount(); return true;
    } catch(e) {error.textContent=e.message;return false;}
    finally {saving=false;}
  }
  renderCard();
  renderAccount();
  window.addEventListener('storage',event=>{if(event.key==='demoActivationToken')resetRemote();});
  if(owner)load().catch(()=>{ /* Retry when the editor opens; never claim an offline save succeeded. */ });
  return {getPin, getContact, updateContact, changePin, open, close, save,onNavigate(name){
    syncOwner();if(name==='splash')resetRemote();else if(owner&&!hydrated)load().catch(()=>{});
  }};
})();
