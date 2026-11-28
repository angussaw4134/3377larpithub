(()=>{
 const $=id=>document.getElementById(id);let busy=false,activating=false,epoch=0;
 const token=()=>localStorage.getItem('demoActivationToken')||'';
 async function api(path,body){const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});const d=await r.json();if(!r.ok)throw new Error(d.error||'Please try again.');return d;}
 function clear(){epoch++;$('code').value='';$('proof').hidden=true;}
 async function check(){if(busy||activating||document.hidden)return;busy=true;const saved=token(),run=++epoch;$('retry').disabled=true;$('copy').disabled=true;$('code').value='';$('proof').hidden=true;
  try{const state=await api('/api/migration/status',{token:saved});if(run!==epoch||saved!==token())return;
   if(!state.enabled||state.exempt){location.replace('/');return;}
   if(!saved){clear();$('status').textContent='No activated key was found on this browser. Open this page on the device where you used your key, or contact the administrator.';return;}
   const proof=await api('/api/migration/claim',{token:saved});if(run!==epoch||saved!==token())return;
   if(proof.claimed){clear();$('status').textContent=proof.message;return;}
   $('code').value=proof.code;$('proof').hidden=false;$('copy').disabled=false;$('status').textContent='Your activated key is eligible for a replacement.';$('expiry').textContent='Code expires '+new Date(proof.expiresAt).toLocaleString()+'.';
  }catch(e){if(run===epoch){clear();$('status').textContent=e.message||'Could not check access. Please try again.';}}
  finally{busy=false;$('retry').disabled=false;}
 }
 $('retry').onclick=check;
 $('copy').onclick=async()=>{if(busy||activating||document.hidden)return;await check();const value=$('code').value;if(!value)return;try{await navigator.clipboard.writeText(value);$('status').textContent='Code copied. Share it privately with the administrator.';}catch{$('code').select();$('status').textContent='Select and copy the code above.';}};
 $('activate').onsubmit=async e=>{e.preventDefault();if(activating)return;activating=true;clear();$('continue').disabled=true;$('activation-status').textContent='Checking replacement key…';
  try{const result=await api('/api/activate',{key:$('key').value.trim()});localStorage.setItem('demoActivationToken',result.token);$('key').value='';location.replace('/');}catch(e){$('activation-status').textContent=e.message;}finally{activating=false;$('continue').disabled=false;}
 };
 window.addEventListener('storage',()=>{clear();check();});document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else check();});window.addEventListener('online',check);
 check();setInterval(check,60000);
})();
