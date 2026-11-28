(()=>{
  const admin=new URLSearchParams(location.search).get('migrationAdmin')==='1';
  const form=document.getElementById('entry-form'),key=document.getElementById('entry-key');
  const status=document.getElementById('entry-status'),button=document.getElementById('entry-submit');
  let busy=false;
  if(admin){
    document.getElementById('entry-heading').textContent='Administrator.';
    document.getElementById('entry-description').textContent='Sign in to manage access to this website.';
    document.getElementById('entry-label').textContent='Admin password';
    document.getElementById('entry-referral').hidden=true;
    key.type='password';key.autocomplete='current-password';
    const link=document.getElementById('entry-switch');link.href='/';link.textContent='Back to customer sign in';
  }
  async function post(path,body){
    const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
    const result=await r.json();
    if(!r.ok)throw new Error(result.error||'Could not sign in. Try again.');
    return result;
  }
  async function continueSession(token){
    await post('/api/session',{token});
    // Confirm the browser accepted the HttpOnly cookie before loading private files.
    const check=await fetch('/demo-settings.js',{cache:'no-store',method:'HEAD'});
    if(!check.ok)throw new Error('Open this website directly in Safari or your browser, then try again. Cookies are required.');
    location.replace('/'+(admin?'?migrationAdmin=1':''));
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;busy=true;button.disabled=true;status.textContent='Checking access…';
    try{
      if(admin){
        const result=await post('/api/admin/login',{pin:key.value});
        sessionStorage.setItem('serverAdminHandoff',result.token);
        const check=await fetch('/admin-ui.js',{method:'HEAD',cache:'no-store'});
        if(!check.ok)throw new Error('Open this website directly in your browser. Cookies are required.');
        location.replace('/?migrationAdmin=1');
      }else{
        const result=await post('/api/activate',{key:key.value.trim(),referralCode:document.getElementById('entry-referral-code').value.trim(),previousToken:localStorage.getItem('demoActivationToken')||undefined});
        localStorage.setItem('demoActivationToken',result.token);
        await continueSession(result.token);
      }
    }catch(error){status.textContent=error.message;busy=false;button.disabled=false;}
  });
  if(!admin){
    let token='';try{token=localStorage.getItem('demoActivationToken')||'';}catch{}
    if(token){
      busy=true;button.disabled=true;status.textContent='Restoring your access…';
      continueSession(token).catch(error=>{status.textContent=error.message;busy=false;button.disabled=false;document.documentElement.classList.remove('entry-restoring');});
    }else{
      document.documentElement.classList.remove('entry-restoring');
    }
    // Existing migration receipts remain available even after the old session retires.
    post('/api/migration/status',{token}).then(r=>{if(r.enabled&&!r.exempt)location.replace('/migration.html');}).catch(()=>{});
  }
})();
