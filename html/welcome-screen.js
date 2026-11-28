(() => {
  const $=id=>document.getElementById(id),dialog=$('welcome-screen'),next=$('welcome-continue'),retry=$('welcome-retry');
  const token=()=>localStorage.getItem('demoActivationToken')||'';
  const authenticated=()=>typeof demoLoggedIn!=='undefined'&&demoLoggedIn&&typeof demoActivated!=='undefined'&&demoActivated&&!!token();
  let checked='',pending=null,resolvePending=null,epoch=0,ready=false;
  function finish(ok){
    epoch++;ready=false;if(dialog.open)dialog.close();
    const resolve=resolvePending;resolvePending=null;pending=null;
    if(ok)checked=token();resolve?.(ok);
  }
  function reset(){checked='';finish(false);$('welcome-message').textContent='';}
  async function load(){
    const run=++epoch,owner=token();ready=false;next.disabled=true;retry.hidden=true;
    $('welcome-title').textContent='Welcome';$('welcome-message').textContent='';$('welcome-status').textContent='Loading…';
    try{
      const result=await demoRequest('/api/welcome-screen',{token:owner});
      if(run!==epoch||owner!==token()||!authenticated())return;
      if(typeof result.enabled!=='boolean'||typeof result.title!=='string'||typeof result.message!=='string')throw Error('Could not load the welcome screen. Try again.');
      if(!result.enabled){finish(true);return;}
      $('welcome-title').textContent=result.title;$('welcome-message').textContent=result.message;$('welcome-status').textContent='';
      if(!dialog.open)dialog.showModal();
      ready=true;next.disabled=false;$('welcome-title').focus();
    }catch(error){
      if(run!==epoch||owner!==token()||!authenticated())return;
      $('welcome-status').textContent=error.message||'Could not connect. Try again.';retry.hidden=false;
      if(!dialog.open)dialog.showModal();
      if(error.status===401||error.status===403){reset();window.checkBrowserAccess?.();}
    }
  }
  function ensure(){
    if(!authenticated())return Promise.resolve(false);
    if(checked===token())return Promise.resolve(true);
    if(pending)return pending;
    pending=new Promise(resolve=>{resolvePending=resolve;});
    void load();return pending;
  }
  next.addEventListener('click',()=>{if(ready&&authenticated())finish(true);});
  retry.addEventListener('click',()=>{if(authenticated())void load();});
  dialog.addEventListener('cancel',event=>event.preventDefault());
  window.addEventListener('storage',event=>{if(event.key==='demoActivationToken')reset();});
  window.WelcomeScreen={ensure,onNavigate(name){if(name==='splash'||!authenticated())reset();}};
})();
