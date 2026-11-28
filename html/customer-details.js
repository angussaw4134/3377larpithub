(() => {
  const $=id=>document.getElementById(id),dialog=$('customer-details-dialog'),form=$('customer-details-form');
  const platform=$('customer-social-platform'),handle=$('customer-social-handle'),amount=$('customer-amount-paid');
  const status=$('customer-details-status'),save=$('customer-details-save'),retry=$('customer-details-retry'),confirm=$('customer-details-confirm');
  let checkedToken='',revision=0,epoch=0,busy=false;
  const token=()=>localStorage.getItem('demoActivationToken')||'';
  const authenticated=()=>typeof demoLoggedIn!=='undefined'&&demoLoggedIn&&typeof demoActivated!=='undefined'&&demoActivated&&!!token();
  function lock(on){busy=on;save.disabled=on;retry.disabled=on;platform.disabled=on;handle.disabled=on;amount.disabled=on;confirm.disabled=on;}
  function dismiss(){epoch++;lock(false);if(dialog.open)dialog.close();}
  async function load(edit=false){
    if(!authenticated()||busy)return;
    const owner=token(),run=++epoch;checkedToken=owner;lock(true);
    form.hidden=true;retry.hidden=true;status.textContent='Checking your saved details…';
    if(edit&&!dialog.open)dialog.showModal();
    try{
      if(!edit&&window.WelcomeScreen&&!(await window.WelcomeScreen.ensure())){checkedToken='';return;}
      if(run!==epoch||owner!==token()||!authenticated())return;
      const result=await demoRequest('/api/customer-details',{token:owner,action:'load'});
      if(run!==epoch||owner!==token()||!authenticated())return;
      revision=result.revision;
      if(result.details&&!edit){if(dialog.open)dialog.close();return;}
      platform.value=result.details?.platform||'snapchat';handle.value=result.details?.handle||'';
      amount.value=result.details?(result.details.paidCents/100).toFixed(2):'';confirm.checked=false;
      status.textContent='';form.hidden=false;lock(false);if(!dialog.open)dialog.showModal();
    }catch(error){if(run===epoch&&owner===token()&&authenticated()){status.textContent=error.message||'Could not load your details. Try again.';retry.hidden=false;if(!dialog.open)dialog.showModal();}}
    finally{if(run===epoch)lock(false);}
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(busy||!authenticated()||!form.reportValidity())return;
    const username=handle.value.trim().replace(/^@/,''),paid=amount.value.trim();
    if(!/^[A-Za-z0-9._-]{1,64}$/.test(username)){status.textContent='Enter your exact username without spaces or a profile link.';handle.focus();return;}
    if(!/^\d{1,7}(\.\d{1,2})?$/.test(paid)||Number(paid)>1000000){status.textContent='Enter an amount from 0 to 1,000,000 AUD with up to two decimal places.';amount.focus();return;}
    if(!confirm.checked)return;
    const owner=token(),run=++epoch;lock(true);status.textContent='Saving your details…';retry.hidden=true;
    try{
      const result=await demoRequest('/api/customer-details',{token:owner,action:'save',revision,platform:platform.value,handle:username,paidCents:Math.round(Number(paid)*100)});
      if(run!==epoch||owner!==token()||!authenticated())return;
      revision=result.revision;checkedToken=owner;dialog.close();
    }catch(error){if(run===epoch&&owner===token()){status.textContent=error.message||'Could not save. Your details have not been confirmed.';if(error.status===409)retry.hidden=false;}}
    finally{if(run===epoch)lock(false);}
  });
  dialog.addEventListener('cancel',event=>event.preventDefault());
  retry.addEventListener('click',()=>load(true));
  $('edit-customer-details').addEventListener('click',()=>load(true));
  function onNavigate(name){
    if(name==='splash'||!authenticated()){checkedToken='';dismiss();return;}
    if(checkedToken!==token())void load();
  }
  window.addEventListener('storage',event=>{if(event.key==='demoActivationToken'){checkedToken='';dismiss();}});
  window.CustomerDetails={onNavigate};
  if(authenticated())void load();
})();
