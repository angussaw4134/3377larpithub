/* Hardware flashlight control only; does not scan or verify credentials. */
(()=>{'use strict';
 function controller(button){
  let track=null,on=false,busy=false,revision=0;
  function paint(label,disabled=false){const text=button.querySelector?.('[data-torch-state]');if(text){text.textContent=on?'Off':'On';text.hidden=!on;}else button.textContent=label;button.disabled=disabled;button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',String(on));}
  function attach(stream){revision++;track=stream?.getVideoTracks?.()[0]||null;on=false;busy=false;
   if(!track){paint('Torch unavailable',true);return;}
   let capable=false;try{capable=track.getCapabilities?.().torch===true;}catch{}
   if(!capable){paint('Torch unavailable',true);button.title='This camera or browser does not expose flashlight control.';return;}
   paint('Torch On');track.addEventListener?.('ended',()=>{if(track?.readyState==='ended')attach(null);},{once:true});
  }
  button.addEventListener('click',async()=>{
   if(!track||busy)return;const current=track,run=revision,target=!on;busy=true;button.disabled=true;
   try{await current.applyConstraints({advanced:[{torch:target}]});if(run!==revision)return;
    const actual=current.getSettings?.().torch;
    if(actual===undefined||actual!==target){on=false;paint('Torch unavailable',true);return;}
    on=actual;paint(on?'Torch Off':'Torch On');
   }catch{if(run===revision){on=false;paint('Torch unavailable',true);button.title='The phone could not enable the flashlight.';}}
   finally{if(run===revision)busy=false;}
  });
  function stop(){const old=track;if(old&&on)void old.applyConstraints({advanced:[{torch:false}]}).catch(()=>{});attach(null);}
  attach(null);return {attach,stop};
 }
 window.AccessHubTorch={controller};
})();
