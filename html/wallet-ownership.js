(()=>{
 const $=id=>document.getElementById(id),wallet=document.querySelector('#bottomnav .nav-wallet'),dialog=$('ownership-dialog');
 const token=()=>localStorage.getItem('demoActivationToken');
 const loggedIn=()=>typeof demoLoggedIn!=='undefined'&&demoLoggedIn&&typeof demoActivated!=='undefined'&&demoActivated;
 let savedToken,epoch=0,proof=null,busy=false,previousFocus,hold,start,held=false,suppressUntil=0,expiryTimer;
 const valid=()=>dialog.open&&loggedIn()&&savedToken===token()&&!document.hidden;
 function close(){epoch++;clearTimeout(expiryTimer);proof=null;busy=false;savedToken=null;$('ownership-code').textContent='';$('ownership-content').hidden=true;$('ownership-copy').disabled=true;if(dialog.open)dialog.close();previousFocus?.focus();}
 async function load(){if(busy||!valid())return;const current=++epoch;busy=true;proof=null;clearTimeout(expiryTimer);$('ownership-content').hidden=true;$('ownership-copy').disabled=true;$('ownership-retry').hidden=true;$('ownership-status').textContent='Checking your access…';try{
  const result=await demoRequest('/api/ownership-code',{token:savedToken});
  if(current!==epoch)return;if(!valid()){close();return;}
  if(!/^OWN-[A-F0-9]{24}$/.test(result.code)||!Number.isFinite(result.expires)||result.expires<=Date.now())throw new Error('Could not create a current verification code. Please try again.');
  proof=result;$('ownership-code').textContent=result.code;$('ownership-expiry').textContent='Expires '+new Date(result.expires).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});$('ownership-content').hidden=false;$('ownership-copy').disabled=false;$('ownership-status').textContent='Paste this code on the moved-domain page.';
  expiryTimer=setTimeout(()=>{proof=null;$('ownership-copy').disabled=true;$('ownership-retry').hidden=false;$('ownership-status').textContent='This code expired. Create a new one.';},Math.max(0,result.expires-Date.now()));
 }catch(error){if(current!==epoch)return;if(!valid()){close();return;}$('ownership-status').textContent=error.message;$('ownership-retry').hidden=false;if(error.status===401||error.status===403){close();checkBrowserAccess();}}
 finally{if(current===epoch)busy=false;}}
 function open(){if(dialog.open||!loggedIn()||document.hidden)return;savedToken=token();previousFocus=document.activeElement;dialog.showModal();$('ownership-close').focus();load();}
 $('ownership-close').addEventListener('click',close);$('ownership-retry').addEventListener('click',load);
 $('ownership-copy').addEventListener('click',async()=>{if(!valid()||!proof||proof.expires<=Date.now())return;const current=epoch;try{await navigator.clipboard.writeText(proof.code);if(valid()&&current===epoch)$('ownership-status').textContent='Code copied. Paste it on the moved-domain page.';}catch{if(valid()&&current===epoch)$('ownership-status').textContent='Press and hold the code to copy it.';}});
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});dialog.addEventListener('close',()=>{if(proof||busy||savedToken)close();});
 function cancelHold(){clearTimeout(hold);start=null;}
 wallet?.setAttribute('aria-description','Hold to get an access verification code, or press Shift+Enter.');
 wallet?.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0||!loggedIn())return;cancelHold();held=false;start={x:e.clientX,y:e.clientY};hold=setTimeout(()=>{start=null;held=true;suppressUntil=Infinity;open();},700);});
 wallet?.addEventListener('pointermove',e=>{if(start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>12)cancelHold();});
 for(const event of ['pointerup','pointercancel','pointerleave'])wallet?.addEventListener(event,()=>{cancelHold();if(held)suppressUntil=Date.now()+1500;});
 wallet?.addEventListener('click',e=>{if(Date.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
 wallet?.addEventListener('contextmenu',e=>e.preventDefault());
 wallet?.addEventListener('keydown',e=>{if(e.shiftKey&&e.key==='Enter'){e.preventDefault();open();}});
 document.addEventListener('visibilitychange',()=>{cancelHold();if(document.hidden&&dialog.open)close();});
 window.addEventListener('storage',()=>{if(dialog.open&&!valid())close();});
 new MutationObserver(()=>{if(dialog.open&&(!valid()||$('screen-splash').classList.contains('active')))close();}).observe($('app'),{attributes:true,subtree:true,attributeFilter:['class']});
})();
