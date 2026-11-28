(()=>{
  if(location.protocol==='file:')return;
  const admin=new URLSearchParams(location.search).get('migrationAdmin')==='1';
  const endpoint=document.getElementById('admin-migration-api');
  if(endpoint)endpoint.textContent='POST '+location.origin+'/api/migration/redeem';
  // The query flag opens an admin-only surface, never grants access to the app.
  const modal=document.getElementById('key-generator-modal');
  const adminOpen=()=>admin&&modal&&!modal.classList.contains('hidden');
  if(admin){
    const leave=()=>location.replace('/migration.html');
    document.addEventListener('demo-admin-closed',leave);
    window.addEventListener('pageshow',()=>{if(!adminOpen())leave();});
    document.getElementById('open-demo-admin')?.click();
    if(!adminOpen()){leave();return;}
  }
  let busy=false;
  async function check(){
    if(busy||document.hidden)return;busy=true;
    const token=localStorage.getItem('demoActivationToken')||'';
    try{
      const response=await fetch('/api/migration/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),signal:AbortSignal.timeout(8000)});
      if(!response.ok)return;
      const data=await response.json();
      if(token!==(localStorage.getItem('demoActivationToken')||''))return;
      if(data.enabled&&!data.exempt&&!adminOpen())location.replace('/migration.html');
    }catch{/* Retry when the connection returns. */}finally{busy=false;}
  }
  check();setInterval(check,60000);
  document.addEventListener('visibilitychange',check);window.addEventListener('online',check);window.addEventListener('storage',check);
})();
