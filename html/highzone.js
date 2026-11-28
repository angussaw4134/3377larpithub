/* Decorative demo images only. Access is checked against server time. */
(()=>{'use strict';
const qr=document.getElementById('licQR'),wrap=qr?.closest('.lic-qr-wrap');if(!wrap)return;
const storageKey='highzone-novelty-v2';let selected='',customImage='',expires=0,count=0,lastTap=0,uploadRun=0,hold=null,held=false,checking=false,holdX=0,holdY=0;
const validImage=v=>typeof v==='string'&&v.length<=850000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
const image=document.createElement('img');image.className='highzone-novelty';image.hidden=true;image.alt='Decorative demo image';image.draggable=false;wrap.append(image);
wrap.setAttribute('role','button');wrap.tabIndex=0;wrap.setAttribute('aria-label','Demo image area. Hold or tap five times to open Highzone.');wrap.setAttribute('aria-haspopup','dialog');
const dialog=document.createElement('dialog');dialog.id='highzone-menu';dialog.setAttribute('aria-labelledby','highzone-title');
dialog.innerHTML='<div class="hz-heading"><span class="hz-badge">Highzone Scannable System</span><button class="hz-close" aria-label="Close Highzone">×</button></div><h2 id="highzone-title">Highzone</h2><div class="hz-gate"><p>Enter your image-menu key. Access lasts 31 days from first activation.</p><form class="hz-key-form"><label>Image-menu key<input class="hz-key" required autocomplete="off" autocapitalize="characters" maxlength="80" placeholder="HZ-…"></label><button type="submit" class="hz-unlock">Activate key</button></form></div><div class="hz-tools" hidden><p class="hz-expiry"></p><button class="hz-upload" type="button">Upload image</button><input class="hz-file" type="file" accept="image/*,.heic,.heif" hidden><button class="hz-custom" type="button" hidden><img class="hz-custom-preview" alt="Your uploaded image"><span>Use uploaded image</span></button><p class="hz-upload-note">JPEG, PNG, WebP or iPhone photos · up to 20 MB. Converted and resized on this device.</p><button class="hz-reset">Restore demo QR image</button></div><p class="hz-status" role="status" aria-live="polite"></p><p class="hz-note">Highzone is owned and operated by acceshub as a third party service to make ANY fakie scannable.</p>';
document.body.append(dialog);const $=s=>dialog.querySelector(s),status=$('.hz-status');
const loggedIn=()=>typeof demoLoggedIn!=='undefined'&&demoLoggedIn===true;
function renderAccess(active){$('.hz-gate').hidden=active;$('.hz-tools').hidden=!active;image.hidden=!active||selected!=='custom';if(active){$('.hz-expiry').textContent='Active until '+new Date(expires).toLocaleString();if(selected==='custom')image.src=customImage;}else image.removeAttribute('src');wrap.classList.toggle('highzone-selected',active&&selected==='custom');}
async function check(key){
 if(!loggedIn()){expires=0;renderAccess(false);return false;}
 try{const token=localStorage.getItem('demoActivationToken');const data=await demoRequest('/api/highzone',{token,action:key?'activate':'status',...(key?{key}:{})});expires=data.active?data.expires:0;renderAccess(!!data.active);return !!data.active;}catch(e){expires=0;renderAccess(false);status.textContent=e.message||'Could not check access. Please try again.';return false;}
}
function apply(value,save=false,next=customImage){
 if(value==='custom'&&!validImage(next))return false;
 if(save){try{localStorage.setItem(storageKey,JSON.stringify({selected:value,customImage:next}));}catch{status.textContent='No room to save this image. Your previous image is unchanged.';return false;}}
 selected=value;customImage=next;$('.hz-custom').hidden=!customImage;if(customImage)$('.hz-custom-preview').src=customImage;else $('.hz-custom-preview').removeAttribute('src');renderAccess(expires>Date.now());return true;
}
function busy(value){$('.hz-upload').disabled=value;$('.hz-custom').disabled=value;$('.hz-reset').disabled=value;$('.hz-upload').textContent=value?'Preparing image…':'Upload image';}
async function open(){if(!loggedIn()||dialog.open)return;status.textContent='Checking access…';dialog.showModal();if(await check())status.textContent='';else if(status.textContent==='Checking access…')status.textContent='A separate image-menu key is required.';}
$('.hz-key-form').onsubmit=async e=>{e.preventDefault();$('.hz-unlock').disabled=true;status.textContent='Checking key…';try{if(await check($('.hz-key').value.trim())){$('.hz-key').value='';status.textContent='Activated for 31 days.';}}finally{$('.hz-unlock').disabled=false;}};
$('.hz-upload').onclick=()=>{if(!loggedIn()||expires<=Date.now()){void check();return;}$('.hz-file').value='';$('.hz-file').click();};
$('.hz-custom').onclick=async()=>{if(await check()){apply('custom',true);status.textContent='Uploaded demo image selected.';}};
$('.hz-file').onchange=async()=>{const file=$('.hz-file').files?.[0];if(!file||!await check())return;const run=++uploadRun;busy(true);try{if(!window.ProfilePhoto?.prepare)throw Error('Image preparation is unavailable. Reopen the app.');const result=await window.ProfilePhoto.prepare(file,message=>{if(run===uploadRun)status.textContent=message;});if(run!==uploadRun||!loggedIn())return;if(!validImage(result.dataUrl))throw Error('Could not prepare this image. Try another photo.');if(!await check()||run!==uploadRun)return;if(apply('custom',true,result.dataUrl))status.textContent='Your decorative demo image is saved.';}catch(e){if(run===uploadRun)status.textContent=e.message;}finally{if(run===uploadRun){busy(false);$('.hz-file').value='';}}};
$('.hz-reset').onclick=()=>{apply('',true,'');status.textContent='Original demo image restored.';};$('.hz-close').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{count=0;lastTap=0;uploadRun++;busy(false);});
wrap.addEventListener('click',()=>{if(held){held=false;return;}if(!loggedIn())return;const now=performance.now();count=now-lastTap>1500?1:count+1;lastTap=now;if(count>=5){count=0;void open();}});
function cancelHold(){clearTimeout(hold);hold=null;}
wrap.addEventListener('pointerdown',e=>{if(e.button!==0)return;held=false;holdX=e.clientX;holdY=e.clientY;cancelHold();hold=setTimeout(()=>{held=true;void open();},900);});
for(const event of ['pointerup','pointercancel','pointerleave'])wrap.addEventListener(event,cancelHold);
wrap.addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-holdX,e.clientY-holdY)>12)cancelHold();});
wrap.addEventListener('contextmenu',e=>e.preventDefault());wrap.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&!e.repeat){e.preventDefault();void open();}});
async function refresh(){if(checking||document.hidden)return;checking=true;try{await check();}finally{checking=false;}}
document.addEventListener('visibilitychange',()=>{cancelHold();count=0;if(document.hidden){if(dialog.open)dialog.close();}else void refresh();});
setInterval(()=>{if(expires&&Date.now()>=expires){expires=0;renderAccess(false);}void refresh();},30000);
try{const saved=JSON.parse(localStorage.getItem(storageKey)||'null');if(saved)apply(saved.selected==='custom'&&validImage(saved.customImage)?'custom':'',false,validImage(saved.customImage)?saved.customImage:'');}catch{}
void refresh();
})();
