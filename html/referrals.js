(() => {
  const $ = id => document.getElementById(id);
  const dialog = $('referral-dialog'), services = document.querySelector('#bottomnav .nav-services');
  const status = $('referral-status'), content = $('referral-content');
  const money = cents => new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(cents/100);
  const amount = value => /^\d{1,7}(\.\d{1,2})?$/.test(value.trim()) ? Math.round(Number(value)*100) : NaN;
  const token = () => localStorage.getItem('demoActivationToken');
  let account = null, savedToken = '', epoch = 0, busy = false, previousFocus, retryRequest = null;
  const loggedIn = () => demoLoggedIn && demoActivated && !document.hidden;
  const valid = () => dialog.open && loggedIn() && token() === savedToken;
  function controls() {
    content.querySelectorAll('input,select,button').forEach(n => n.disabled = busy || !account);
    $('referral-withdraw').disabled = busy || !account || !account.payid || account.pendingCents > 0 || account.availableCents <= 0;
  }
  function close() {
    epoch++; account = null; busy = false; content.hidden = true;
    $('referral-payid').value = ''; $('referral-amount').value = '';
    $('referral-history').replaceChildren(); $('referral-code').textContent = '';
    $('referral-profile').textContent = '';
    if (dialog.open) dialog.close();
    if (loggedIn()) previousFocus?.focus({preventScroll:true});
  }
  function render(data) {
    account = data; content.hidden = false;
    $('referral-code').textContent = data.code;
    $('referral-profile').textContent = data.profile ? 'Server: '+data.profile.server+' · Profile: '+data.profile.id : '';
    $('referral-earned').textContent = (data.referralCount||0)+' successful referrals · '+money(data.referralBonusCents||0)+' earned';
    for (const name of ['available','total','pending','paid']) $( 'referral-' + name).textContent = money(data[name+'Cents']);
    $('referral-payid-type').value = data.payidType;
    $('referral-payid').value = data.payid;
    payidType();
    $('referral-withdraw-help').textContent = data.pendingCents ? 'You have a request awaiting review. Its amount is reserved until reviewed.' : 'Requests are reviewed and paid manually by the administrator.';
    const history = $('referral-history'); history.replaceChildren();
    if (!data.withdrawals.length) {const p=document.createElement('p');p.className='referral-help';p.textContent='No withdrawal requests yet.';history.append(p);}
    for (const request of data.withdrawals) {
      const row=document.createElement('div');row.className='referral-history-row';
      const details=document.createElement('span');details.textContent=money(request.amountCents)+' · '+new Date(request.created).toLocaleDateString();
      const state=document.createElement('strong');state.textContent=request.status==='pending'?'Pending review':request.status==='paid'?'Paid':'Rejected';
      row.append(details,state);history.append(row);
    }
  }
  async function run(path, body = {}, success = '') {
    if (busy || !valid()) return;
    const current = ++epoch; busy = true; controls(); $('referral-retry').hidden = true; status.textContent = 'Loading…';
    try {
      const data = await demoRequest(path,{token:savedToken,...body});
      if (current !== epoch) return;
      if (!valid()) {close();return;}
      render(data); status.textContent = success;
      if(path.endsWith('/withdraw')) {retryRequest=null;$('referral-amount').value='';}
    } catch(error) {
      if (current !== epoch) return;
      if (!valid()) {close();return;}
      status.textContent = error.message;
      if (!account) $('referral-retry').hidden = false;
      if(error.status===401 || error.status===403) {close();checkBrowserAccess();}
    } finally {if(current===epoch){busy=false;controls();}}
  }
  function open() {
    if(dialog.open || !loggedIn()) return;
    savedToken=token();account=null;previousFocus=document.activeElement;content.hidden=true;
    dialog.showModal();$('referral-close').focus();run('/api/referrals');
  }
  function payidType() {
    const mobile=$('referral-payid-type').value==='mobile', input=$('referral-payid');
    input.type=mobile?'tel':'email';input.placeholder=mobile?'04xx xxx xxx':'you@example.com';
  }
  $('referral-payid-type').addEventListener('change',payidType);
  $('referral-payid-form').addEventListener('submit',event=>{
    event.preventDefault();
    run('/api/referrals/payid',{payidType:$('referral-payid-type').value,payid:$('referral-payid').value.trim()},'PayID saved.');
  });
  $('referral-withdraw-form').addEventListener('submit',event=>{
    event.preventDefault(); if(busy || !account || !valid()) return;
    const cents=amount($('referral-amount').value);
    if(!Number.isSafeInteger(cents) || cents<1 || cents>account.availableCents) {status.textContent='Enter an amount between $0.01 and your available balance.';return;}
    if(!account.payid || account.pendingCents) {status.textContent='Save your PayID and wait for any pending request to be reviewed.';return;}
    if($('referral-payid').value.trim()!==account.payid || $('referral-payid-type').value!==account.payidType) {status.textContent='Save your PayID changes before requesting a withdrawal.';return;}
    if(!retryRequest || retryRequest.token!==savedToken || retryRequest.amountCents!==cents) retryRequest={token:savedToken,amountCents:cents,requestId:crypto.randomUUID()};
    run('/api/referrals/withdraw',{amountCents:cents,requestId:retryRequest.requestId},'Request received. Its latest status is shown below.');
  });
  $('referral-copy').addEventListener('click',async()=>{
    if(!valid() || !account) return;
    const current=epoch;
    try {await navigator.clipboard.writeText(account.code);if(valid() && current===epoch) status.textContent='Referral code copied.';}
    catch {if(valid() && current===epoch) status.textContent='Press and hold the code to copy it.';}
  });
  $('referral-close').addEventListener('click',close);
  $('referral-retry').addEventListener('click',()=>run('/api/referrals'));
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('close',()=>{if(account || busy)close();});
  // A normal tap still opens Services. Holding opens referrals without navigating.
  let hold, start, suppressUntil=0;
  function cancelHold(){clearTimeout(hold);start=null;}
  services?.setAttribute('aria-description','Hold to open referrals, or press Shift+Enter.');
  services?.addEventListener('pointerdown',event=>{
    if(!event.isPrimary || event.button!==0 || !loggedIn()) return;
    cancelHold();start={x:event.clientX,y:event.clientY};
    hold=setTimeout(()=>{start=null;suppressUntil=Date.now()+1500;open();},700);
  });
  services?.addEventListener('pointermove',event=>{if(start && Math.hypot(event.clientX-start.x,event.clientY-start.y)>12)cancelHold();});
  for(const type of ['pointerup','pointercancel','pointerleave'])services?.addEventListener(type,cancelHold);
  services?.addEventListener('click',event=>{if(Date.now()<suppressUntil){event.preventDefault();event.stopImmediatePropagation();}},true);
  services?.addEventListener('contextmenu',event=>{event.preventDefault();});
  services?.addEventListener('keydown',event=>{if(event.shiftKey && event.key==='Enter'){event.preventDefault();open();}});
  document.addEventListener('visibilitychange',()=>{cancelHold();if(document.hidden && dialog.open)close();});
  window.addEventListener('storage',()=>{if(dialog.open && !valid())close();});
  new MutationObserver(()=>{if(dialog.open && (!valid() || $('screen-splash').classList.contains('active')))close();})
    .observe($('app'),{attributes:true,subtree:true,attributeFilter:['class']});
})();
