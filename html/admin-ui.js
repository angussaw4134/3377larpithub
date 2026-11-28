(() => {

  const $ = id => document.getElementById(id);

  const modal=$('key-generator-modal'), dashboard=$('admin-dashboard'), status=$('key-generator-status');

  const pin=$('admin-pin-input'), output=$('generated-key-output');

  const tabs=['users','customers','keys','withdrawals','settings'];
  let userFilter='all',userSort='recent',keyTotal=0,selectedTab='users',activityBusy=false;
  const activityRows=new Map();

  let token='', page=0, keyPage=0, total=0, issued=0, epoch=0, busy=false, search='', withdrawalPage=0, withdrawalTotal=0, withdrawalFilter='pending';

  const money=cents=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format((cents||0)/100);

  function node(tag,text,parent,className) {

    const n=document.createElement(tag); n.textContent=text; if(className)n.className=className; parent.append(n); return n;

  }

  function button(text,parent,handler,className) {

    const n=node('button',text,parent,className);n.type='button';n.addEventListener('click',handler);return n;

  }

  function tab(name,focus=false) {
    selectedTab=name;
    if(name==='customers'&&token)globalThis.AdminCustomers?.open();
    if(name==='keys'&&token)void loadHighzoneKeys();

    for(const id of tabs) {

      const selected=id===name;

      $('admin-panel-'+id).hidden=!selected;

      $('admin-tab-'+id).setAttribute('aria-selected',String(selected));

      $('admin-tab-'+id).tabIndex=selected?0:-1;

    }

    if(focus)$('admin-tab-'+name).focus();

  }

  function clearKey(){output.textContent='';output.style.display='none';$('key-generator-copy').style.display='none';}

  function reset() {
    globalThis.AdminCustomers?.setSession('');

    $('admin-migration-secret').textContent='';$('admin-migration-secret').hidden=true;$('admin-migration-copy').hidden=true;

    $('admin-migration-receive-secret').textContent='';$('admin-migration-receive-secret').hidden=true;$('admin-migration-copy-receive').hidden=true;$('admin-migration-connection').value='';$('admin-migration-url').value='';
    activityRows.clear();userFilter='all';userSort='recent';keyTotal=0;$('admin-user-filter').value='all';$('admin-user-sort').value='recent';
    token='';page=0;keyPage=0;total=0;issued=0;dashboard.hidden=true;$('admin-login-section').hidden=false;

    $('admin-user-list').replaceChildren();$('admin-key-list').replaceChildren();clearKey();pin.value='';status.textContent='';tab('users');

    $('admin-import-keys').value='';$('admin-restore-section').open=false;

    $('admin-signature-warning').value='';
    $('admin-welcome-enabled').checked=false;$('admin-welcome-title').value='Welcome';$('admin-welcome-message').value='';

    search='';withdrawalPage=0;withdrawalTotal=0;withdrawalFilter='pending';

    $('admin-search').value='';$('admin-withdrawal-filter').value='pending';$('admin-withdrawal-list').replaceChildren();

  }

  function close(){epoch++;if(token)void demoRequest('/api/admin/logout',{token}).catch(()=>{});reset();modal.classList.add('hidden');modal.setAttribute('aria-hidden','true');document.dispatchEvent(new Event('demo-admin-closed'));$('key-input').focus();}

  function updateButtons() {

    modal.querySelectorAll('button').forEach(b=>{if(b.id!=='key-generator-cancel')b.disabled=busy;});

    $('admin-prev').disabled=busy||page===0;$('admin-next').disabled=busy||(page+1)*25>=total;

    $('admin-key-prev').disabled=busy||keyPage===0;$('admin-key-next').disabled=busy||(keyPage+1)*25>=keyTotal;

    $('admin-withdrawal-prev').disabled=busy||withdrawalPage===0;$('admin-withdrawal-next').disabled=busy||(withdrawalPage+1)*25>=withdrawalTotal;

  }

  const date=value=>value?new Date(value).toLocaleString():'Not recorded';

  const duration=minutes=>!minutes?'No expiry':minutes%1440===0?(minutes/1440)+' days':minutes%60===0?(minutes/60)+' hours':minutes+' minutes';

  async function copy(value) {

    const run=epoch;

    try{await navigator.clipboard.writeText(value);if(run===epoch)status.textContent='Copied.';}

    catch{if(run===epoch)status.textContent='Select the displayed text and copy it.';}

  }

  function keyCode(parent,value,fallback) {

    const row=node('div','',parent,'admin-code-row');

    node('code',value||fallback,row);

    if(value)button('Copy',row,()=>copy(value),'admin-quiet');

  }

  function restoreLink(parent) {

    button('Restore original key',parent,()=>{

      tab('keys');$('admin-restore-section').open=true;$('admin-import-keys').focus();

    },'admin-restore-link');

  }

  function detail(parent,label,value){const row=node('div','',parent);node('dt',label,row);node('dd',value,row);}

  function confirmDelete(parent,payload,keyText,label='Delete key') {

    const trigger=button(label,parent,()=>{

      trigger.hidden=true;

      const confirmation=node('div','',parent,'admin-delete-confirm');

      node('p','Delete this key and revoke its access? This cannot be undone.',confirmation);

      const actions=node('div','',confirmation,'admin-record-actions');

      button('Confirm delete',actions,()=>action(async()=>{

        await demoRequest('/api/admin/delete-key',{token,...payload});

        if(keyText&&output.textContent.split('\n').includes(keyText)) {

          const remaining=output.textContent.split('\n').filter(key=>key!==keyText);

          if(remaining.length)output.textContent=remaining.join('\n');else clearKey();

        }

        return 'Access revoked. Connected open pages will be kicked out within 15 seconds.';

      }),'admin-danger');

      button('Cancel',actions,()=>{confirmation.remove();trigger.hidden=false;});

    },'admin-danger');

  }

  function updateActivity(data) {
    $('admin-stat-online').textContent=data.activityStats?.recent??0;
    $('admin-stat-visits').textContent=data.activityStats?.visits??0;
    $('admin-stat-customer-paid').textContent=money(data.customerPaymentStats?.totalCents);
    $('admin-customer-paid-count').textContent=(data.customerPaymentStats?.count??0)+' submissions · all customers on this website · unverified';
    for(const user of data.users||[]){
      const row=activityRows.get(user.id);if(!row)continue;
      row.presence.textContent=user.recentlyActive?'● Recently active':'○ Not recently seen';
      row.presence.className='admin-presence'+(user.recentlyActive?' is-online':'');
      row.visits.textContent=user.visits==null?'Not recorded':String(user.visits);
      row.seen.textContent=date(user.activitySeen||user.last_seen);
      row.screen.textContent=user.currentPage||'Not recorded';
    }
    $('admin-activity-status').textContent='Activity checked '+date(data.observedAt||Date.now())+'. Updates every 30 seconds. Refresh to update the result list.';
  }

  function render(data) {
    globalThis.AdminCustomers?.setSession(token);

    dashboard.hidden=false;$('admin-login-section').hidden=true;

    const migration=data.migration||{};
    $('admin-migration-url').value=migration.destinationUrl||'';
    $('admin-migration-destination').textContent=migration.destinationUrl?'Connected: '+migration.destinationUrl+' - new requests issue keys there.':'Using this website. No separate Worker connected.';

    $('admin-migration-toggle').setAttribute('aria-checked',String(!!migration.enabled));

    $('admin-migration-toggle').textContent=migration.enabled?'Turn off migration mode':'Turn on migration mode';

    $('admin-migration-state').textContent=(migration.enabled?'On — visitors see the white page.':'Off — normal website.')+' '+(migration.botConfigured?'Bot token configured.':'Create a bot token first.');

    $('admin-migration-toggle').migrationEnabled=!!migration.enabled;

    total=data.total;issued=data.issued;keyTotal=data.keyTotal??issued;page=data.page;keyPage=data.keyPage??0;

    $('admin-key-limit').value=data.limit===null?'':data.limit;

    $('admin-signature-warning').value=data.signatureWarning || '';
    $('admin-welcome-enabled').checked=!!data.welcomeScreen?.enabled;
    $('admin-welcome-title').value=data.welcomeScreen?.title||'Welcome';
    $('admin-welcome-message').value=data.welcomeScreen?.message||'';

    $('admin-key-counts').textContent=data.used+' redeemed · '+data.issued+' generated · '+(data.remaining===null?'Unlimited':data.remaining)+' remaining';

    const stats=data.stats||{};

    $('admin-stat-active').textContent=stats.active??0;$('admin-stat-blocked').textContent=(stats.banned||0)+(stats.revoked||0);

    $('admin-stat-expired').textContent=stats.expired??0;$('admin-stat-used').textContent=data.used;

    $('admin-stat-pending').textContent=money(data.withdrawalStats?.pendingCents);

    $('admin-pending-count').textContent=(data.withdrawalStats?.pendingCount||0)+' requests';

    const logs=data.logStatus;

    $('admin-log-status').textContent=!logs?.configured ? 'Webhook not configured on this server.' : (logs.pending||0)+' queued · '+(logs.failed||0)+' failed · Last delivery: '+date(logs.lastDelivered);

    const list=$('admin-user-list');list.replaceChildren();activityRows.clear();

    if(!data.users.length)node('p',search?'No users match this search.':'No profiles yet. Create a key in the Keys tab.',list,'admin-empty');

    for(const user of data.users) {

      const state=user.revoked?'Revoked':user.banned?'Banned':user.paused?'Paused':user.expires&&user.expires<=Date.now()?'Expired':'Active';

      const card=node('article','',list,'admin-record');

      const head=node('div','',card,'admin-record-head');

      node('strong',(user.socialHandle?'@'+user.socialHandle:'')||user.label||user.email||user.referral?.code||'Profile '+user.id.slice(0,8),head);

      node('span',state,head,'admin-state state-'+state.toLowerCase());
      const purchase=node('dl','',card,'admin-record-details');
      detail(purchase,'Social account',user.socialHandle?(user.socialPlatform==='snapchat'?'Snapchat':'Instagram')+' · @'+user.socialHandle:'Not supplied');
      detail(purchase,'Amount paid (reported)',user.reportedPaidCents==null?'Not supplied':money(user.reportedPaidCents)+' AUD');
      if(user.label)detail(purchase,'Your label',user.label);

      const presence=node('p','',card,'admin-presence');
      const activity=node('dl','',card,'admin-activity-grid');
      function activityCell(label){const cell=node('div','',activity);node('dt',label,cell);return node('dd','',cell);}
      activityRows.set(user.id,{presence,visits:activityCell('Visits'),seen:activityCell('Last seen'),screen:activityCell('Last screen')});
      const profile=node('details','',card,'admin-access-details');node('summary','Customer details & label',profile);
      const labelForm=node('form','',profile,'admin-label-form');
      const label=node('label','Customer label',labelForm);label.setAttribute('for','label-'+user.id);
      const labelInput=node('input','',labelForm);labelInput.id='label-'+user.id;labelInput.maxLength=80;labelInput.value=user.label||'';labelInput.placeholder='A name you recognise';
      const labelSave=node('button','Save label',labelForm);labelSave.type='submit';
      labelForm.addEventListener('submit',event=>{event.preventDefault();action(async()=>{await demoRequest('/api/admin/user-label',{token,id:user.id,label:labelInput.value.trim()});return 'Customer label saved.';});});
      const contact=node('dl','',profile,'admin-record-details');detail(contact,'Email',user.email||'Not saved');detail(contact,'Phone',user.phone||'Not saved');detail(contact,'Device',user.device||'Not recorded');detail(contact,'Visits tracked since',date(user.trackingSince));
      detail(contact,'Social account',user.socialHandle?(user.socialPlatform==='snapchat'?'Snapchat':'Instagram')+' · @'+user.socialHandle:'Not supplied');
      detail(contact,'Amount paid (reported)',user.reportedPaidCents==null?'Not supplied':money(user.reportedPaidCents)+' AUD — not verified');
      detail(contact,'Customer details updated',date(user.customerDetailsUpdated));
      if(user.socialHandle)button('Copy social username',profile,()=>copy('@'+user.socialHandle),'admin-quiet');
      const editContact=node('form','',profile,'admin-customer-form');
      node('h5','Correct contact & payment',editContact);
      function contactField(caption,tag,suffix){
        const label=node('label',caption,editContact),field=node(tag,'',editContact);
        field.id='customer-'+suffix+'-'+user.id;label.setAttribute('for',field.id);return field;
      }
      const platform=contactField('Platform','select','platform');
      for(const [value,title] of [['snapchat','Snapchat'],['instagram','Instagram']])node('option',title,platform).value=value;
      platform.value=user.socialPlatform||'snapchat';
      const handle=contactField('Exact username','input','handle');
      handle.type='text';handle.value=user.socialHandle||'';handle.required=true;handle.maxLength=65;handle.autocapitalize='none';handle.spellcheck=false;
      const amount=contactField('Amount paid (AUD, reported)','input','amount');
      amount.type='text';amount.inputMode='decimal';amount.required=true;amount.value=user.reportedPaidCents==null?'':(user.reportedPaidCents/100).toFixed(2);
      const feedback=node('p','',editContact,'admin-help');feedback.setAttribute('role','status');
      const contactSave=node('button','Save customer details',editContact);contactSave.type='submit';
      editContact.addEventListener('submit',event=>{
        event.preventDefault();if(busy)return;
        const username=handle.value.trim().replace(/^@/,''),paid=amount.value.trim();
        if(!/^[A-Za-z0-9._-]{1,64}$/.test(username)){feedback.textContent='Enter an exact username without spaces or a profile URL.';return;}
        if(!/^\d{1,7}(\.\d{1,2})?$/.test(paid)||Number(paid)>1000000){feedback.textContent='Enter 0 to 1,000,000 AUD with up to two decimal places.';return;}
        feedback.textContent='Saving…';
        action(async()=>{
          try{await demoRequest('/api/admin/customer-details',{token,userId:user.id,revision:user.customerDetailsRevision??0,platform:platform.value,handle:username,paidCents:Math.round(Number(paid)*100)});}
          catch(error){feedback.textContent=error.status===409?'These details changed. Refresh the customer list before editing again.':error.message;throw error;}
          return 'Customer details saved. Reported total updated.';
        });
      });
      if(user.servers?.length)node('p','Last server: '+user.servers[0].hostname.split('.')[0],card,'admin-help');

      if(user.referral) {
        const finance=node('details','',card,'admin-access-details');node('summary','Referral balance & earnings',finance);
        const referral=user.referral;

        button('Copy referral code',finance,()=>copy(referral.code),'admin-quiet');

        node('p',(referral.referralCount||0)+' successful referrals · '+money(referral.referralBonusCents)+' in referral bonuses',finance,'admin-help');

        const balances=node('div','',finance,'admin-balance-grid');

        for(const [label,key] of [['Available','availableCents'],['Pending','pendingCents'],['Paid','paidCents']]) {

          const cell=node('div','',balances);node('span',label,cell);node('strong',money(referral[key]),cell);

        }

        const form=node('form','',finance,'admin-credit-form'), inputId='credit-'+user.id;

        const label=node('label','Total credited (AUD)',form);label.setAttribute('for',inputId);

        const fields=node('div','',form), input=node('input','',fields);

        input.id=inputId;input.type='text';input.inputMode='decimal';input.value=(referral.totalCents/100).toFixed(2);input.required=true;

        const save=node('button','Save total',fields);save.type='submit';

        form.addEventListener('submit',event=>{

          event.preventDefault();const value=input.value.trim();

          const cents=/^\d{1,7}(\.\d{1,2})?$/.test(value)?Math.round(Number(value)*100):NaN;

          if(!Number.isSafeInteger(cents)||cents<0||cents>100000000){status.textContent='Enter a total from $0.00 to $1,000,000.00 with at most two decimal places.';return;}

          action(async()=>{await demoRequest('/api/admin/referral-total',{token,userId:user.id,totalCents:cents,revision:referral.revision});return 'Total credited updated for '+referral.code+'.';});

        });

        node('p','Sets the lifetime credited total, rather than adding to it.',form,'admin-help');

      }

      const access=node('details','',card,'admin-access-details');

      node('summary','Access key & browser details',access);

      keyCode(access,user.key_text,user.revoked?'Key deleted':'Key reference: '+user.key_ref);

      if(!user.key_text&&!user.revoked) {

        node('p','Original key not saved. Restore it from a copy you kept.',access,'admin-help');

        restoreLink(access);

      }

      const details=node('dl','',access,'admin-record-details');

      detail(details,'Profile ID',user.id);detail(details,'Activated',date(user.created));

      detail(details,'Servers',(user.servers||[]).map(server=>server.hostname).join(', ')||'Recorded on next sign-in');

      detail(details,'Expires',user.expires?date(user.expires):'No expiry');detail(details,'IP',user.ip||'Unavailable / expired');

      detail(details,'Approx. location',[user.region,user.country].filter(Boolean).join(', ')||'Unavailable / expired');

      if(user.referral)detail(details,'Saved PayID',user.referral.payid||'Not set');

      if(!user.revoked) {

        const actions=node('div','',access,'admin-record-actions');

        button(user.banned?'Unban':'Ban',actions,()=>action(async()=>{

          await demoRequest('/api/admin/ban',{token,id:user.id,banned:!user.banned});

          return user.banned?'Browser access restored.':'Browser banned. Connected pages check within 15 seconds.';

        }));

        confirmDelete(actions,{userId:user.id},user.key_text,user.key_id?'Delete key':'Revoke access');

      }

    }

    const keys=$('admin-key-list');keys.replaceChildren();

    if(!(data.keys||[]).length)node('p','No keys on this page. Create one above.',keys,'admin-empty');

    for(const key of data.keys||[]) {

      const state=key.deleted?'Deleted':key.used?'Used':'Ready';

      const card=node('article','',keys,'admin-record');

      const head=node('div','',card,'admin-record-head');

      node('strong','Access key',head);node('span',state,head,'admin-state state-'+state.toLowerCase());

      keyCode(card,key.key_text,key.deleted?'Deleted · '+key.reference:'Key reference: '+key.reference);

      if(!key.key_text&&!key.deleted)restoreLink(card);

      const details=node('dl','',card,'admin-record-details');

      detail(details,'Created',date(key.created));detail(details,'Access duration',key.importedExpiresAt?'Until '+date(key.importedExpiresAt):duration(key.minutes));

      detail(details,'Browser',key.user_id||(key.used?'Older record — link unavailable':'Not activated'));

      if(!key.deleted) {

        const actions=node('div','',card,'admin-record-actions');

        confirmDelete(actions,{keyId:key.id},key.key_text);

      }

    }

    $('admin-page-label').textContent=total+' profiles · '+(page+1)+' / '+Math.max(1,Math.ceil(total/25));

    $('admin-key-page-label').textContent=keyTotal+' matching keys · '+(keyPage+1)+' / '+Math.max(1,Math.ceil(keyTotal/25));

    withdrawalTotal=data.withdrawalTotal||0;withdrawalPage=data.withdrawalPage||0;

    const requests=$('admin-withdrawal-list');requests.replaceChildren();

    if(!data.withdrawals?.length)node('p','No withdrawal requests match these filters.',requests,'admin-empty');

    for(const request of data.withdrawals||[]) {

      const card=node('article','',requests,'admin-record');

      const head=node('div','',card,'admin-record-head');node('strong',request.code,head);node('span',request.status,head,'admin-state state-'+request.status);

      node('p',money(request.amountCents)+' AUD',card,'admin-withdrawal-amount');

      const details=node('dl','',card,'admin-record-details');

      detail(details,'Requested',date(request.created));detail(details,'Request ID',request.id);

      detail(details,'PayID type',request.payidType==='mobile'?'Mobile':'Email');

      keyCode(card,request.payid,'Not set');

      if(request.status==='pending') {

        const actions=node('div','',card,'admin-record-actions');

        for(const outcome of ['paid','rejected'])button(outcome==='paid'?'Mark paid':'Reject',actions,()=>{

          actions.replaceChildren();

          node('p',outcome==='paid'?'Confirm you have already paid '+money(request.amountCents)+' to this PayID separately. No money is sent here.':'Reject this request and return the reserved amount to the available balance?',actions,'admin-help');

          button(outcome==='paid'?'Confirm paid':'Confirm rejection',actions,()=>action(async()=>{

            await demoRequest('/api/admin/withdrawal',{token,id:request.id,status:outcome});return 'Withdrawal marked '+outcome+'.';

          }),outcome==='paid'?'admin-quiet':'admin-danger');

          button('Cancel',actions,()=>render(data));

        },outcome==='paid'?'admin-quiet':'admin-danger');

      } else detail(details,'Reviewed',date(request.updated));

    }

    $('admin-withdrawal-page-label').textContent=withdrawalTotal+' requests · '+(withdrawalPage+1)+' / '+Math.max(1,Math.ceil(withdrawalTotal/25));

    updateActivity(data);updateButtons();

  }

  async function action(work) {

    if(busy)return;

    const run=epoch;busy=true;updateButtons();status.textContent='Working…';

    try {

      if(!token) {

        const auth=await demoRequest('/api/admin/login',{pin:pin.value});

        if(run!==epoch){void demoRequest('/api/admin/logout',{token:auth.token}).catch(()=>{});return;}token=auth.token;pin.value='';

      }

      const message=await work();if(run!==epoch)return;

      const data=await demoRequest('/api/admin/overview',{token,page,keyPage,search,userFilter,userSort,withdrawalPage,withdrawalFilter});if(run!==epoch)return;

      render(data);status.textContent=message||'Dashboard updated.';

    } catch(error) {

      if(run!==epoch)return;

      if(error.status===401)reset();

      status.textContent=error.message;

    } finally{busy=false;updateButtons();}

  }

  for(const name of tabs) {

    const b=$('admin-tab-'+name);

    b.addEventListener('click',()=>tab(name));

    b.addEventListener('keydown',event=>{

      const index=tabs.indexOf(name);

      const next=event.key==='ArrowRight'?tabs[(index+1)%tabs.length]:event.key==='ArrowLeft'?tabs[(index+tabs.length-1)%tabs.length]:event.key==='Home'?tabs[0]:event.key==='End'?tabs[tabs.length-1]:null;

      if(next){event.preventDefault();tab(next,true);}

    });

  }

  $('open-demo-admin').addEventListener('click',()=>{
    epoch++;reset();modal.classList.remove('hidden');modal.setAttribute('aria-hidden','false');pin.focus();
    let handoff='';
    try {handoff=sessionStorage.getItem('serverAdminHandoff');sessionStorage.removeItem('serverAdminHandoff');} catch {}
    if(handoff){token=handoff;action(async()=>'Dashboard ready.');}
  });

  $('key-generator-cancel').addEventListener('click',close);

  modal.addEventListener('click',event=>{if(event.target===modal)close();});

  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!modal.classList.contains('hidden'))close();});

  $('admin-load').addEventListener('click',()=>action(async()=>'Dashboard ready.'));

  pin.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();action(async()=>'Dashboard ready.');}});


  $('admin-quick-create').addEventListener('click',()=>{tab('keys',true);$('admin-key-prefix').focus();});
  $('admin-user-filter').addEventListener('change',()=>action(async()=>{userFilter=$('admin-user-filter').value;page=0;}));
  $('admin-user-sort').addEventListener('change',()=>action(async()=>{userSort=$('admin-user-sort').value;page=0;}));
  // Only refresh activity values: never replace forms or interrupt a pending edit.
  setInterval(async()=>{
    if(!token||busy||activityBusy||document.hidden||modal.classList.contains('hidden')||selectedTab!=='users')return;
    const run=epoch,query=JSON.stringify([page,search,userFilter,userSort]);activityBusy=true;
    try{
      const data=await demoRequest('/api/admin/overview',{token,page,keyPage,search,userFilter,userSort,withdrawalPage,withdrawalFilter});
      if(run===epoch&&!busy&&query===JSON.stringify([page,search,userFilter,userSort]))updateActivity(data);
    }catch(error){if(run===epoch){if(error.status===401)reset();else{for(const row of activityRows.values()){row.presence.textContent='Activity unavailable';row.presence.className='admin-presence';}$('admin-stat-online').textContent='—';}$('admin-activity-status').textContent='Could not refresh activity. '+error.message;}}
    finally{activityBusy=false;}
  },30000);

  $('admin-refresh').addEventListener('click',()=>{if(selectedTab==='customers')globalThis.AdminCustomers?.open();else action(async()=>'Records refreshed.');});

  $('admin-search-form').addEventListener('submit',event=>{

    event.preventDefault();action(async()=>{search=$('admin-search').value.trim();page=0;keyPage=0;withdrawalPage=0;return 'Search updated.';});

  });

  $('admin-clear-search').addEventListener('click',()=>action(async()=>{search='';$('admin-search').value='';page=0;keyPage=0;withdrawalPage=0;}));

  $('admin-withdrawal-filter').addEventListener('change',()=>action(async()=>{withdrawalFilter=$('admin-withdrawal-filter').value;withdrawalPage=0;}));

  $('admin-withdrawal-prev').addEventListener('click',()=>action(async()=>{withdrawalPage=Math.max(0,withdrawalPage-1);}));

  $('admin-withdrawal-next').addEventListener('click',()=>action(async()=>{if((withdrawalPage+1)*25<withdrawalTotal)withdrawalPage++;}));

  $('admin-migration-save-destination').addEventListener('click',()=>{
    const input=$('admin-migration-url');if(!input.reportValidity())return;
    const url=input.value.trim(),connectionToken=$('admin-migration-connection').value.trim();
    if(!url){status.textContent='Paste the new Worker URL, or choose Use this website instead.';return;}
    action(async()=>{const run=epoch;await demoRequest('/api/admin/migration-destination',{token,url,connectionToken});if(run!==epoch)return;$('admin-migration-connection').value='';return 'Destination connected. New requests create keys on the new Worker. Existing transfers keep their original destination.';});
  });
  $('admin-migration-local').addEventListener('click',()=>action(async()=>{await demoRequest('/api/admin/migration-destination',{token,url:''});$('admin-migration-connection').value='';return 'New requests use this website again. Existing transfers stay with their original destination.';}));
  $('admin-migration-receive-token').addEventListener('click',()=>action(async()=>{
    const run=epoch,result=await demoRequest('/api/admin/migration-receive-token',{token});if(run!==epoch)return;
    $('admin-migration-receive-secret').textContent=result.connectionToken;$('admin-migration-receive-secret').hidden=false;$('admin-migration-copy-receive').hidden=false;
    return 'Copy this connection token into the old Worker destination settings. It is shown only now.';
  }));
  $('admin-migration-copy-receive').addEventListener('click',()=>copy($('admin-migration-receive-secret').textContent));
  $('admin-migration-toggle').addEventListener('click',()=>action(async()=>{

    const enabled=!$('admin-migration-toggle').migrationEnabled;

    await demoRequest('/api/admin/migration',{token,enabled});

    return enabled?'Migration mode is on. Open pages switch within 10 seconds.':'Migration mode is off.';

  }));

  $('admin-migration-token').addEventListener('click',()=>action(async()=>{

    const run=epoch;

    const result=await demoRequest('/api/admin/migration-token',{token});

    if(run!==epoch)return;

    $('admin-migration-secret').textContent=result.botToken;$('admin-migration-secret').hidden=false;$('admin-migration-copy').hidden=false;

    return 'Bot token created. Copy it now; closing admin clears it. Any previous bot token no longer works.';

  }));

  $('admin-migration-copy').addEventListener('click',()=>copy($('admin-migration-secret').textContent));

  $('admin-save-limit').addEventListener('click',()=>{

    const input=$('admin-key-limit');if(!input.reportValidity())return;

    const limit=input.value.trim()===''?null:Number(input.value);

    action(async()=>{await demoRequest('/api/admin/settings',{token,limit});return limit===null?'Key limit removed.':'Limit saved: '+limit+' total redemptions.';});

  });

  $('admin-save-signature-warning').addEventListener('click',()=>{

    const input=$('admin-signature-warning');if(!input.reportValidity())return;

    const message=input.value.trim();

    action(async()=>{

      await demoRequest('/api/admin/signature-warning',{token,message});

      return message?'Signature warning saved. It appears each time the editor is opened.':'Signature warning turned off.';

    });

  });
  $('admin-save-welcome').addEventListener('click',()=>{
    const title=$('admin-welcome-title'),message=$('admin-welcome-message'),enabled=$('admin-welcome-enabled').checked;
    if(!title.reportValidity()||!message.reportValidity())return;
    action(async()=>{await demoRequest('/api/admin/welcome-screen',{token,enabled,title:title.value.trim(),message:message.value.trim()});return enabled?'Welcome screen saved. It will appear after the next login.':'Welcome screen turned off.';});
  });

  $('admin-prev').addEventListener('click',()=>action(async()=>{page=Math.max(0,page-1);}));

  $('admin-next').addEventListener('click',()=>action(async()=>{if((page+1)*25<total)page++;}));

  $('admin-key-prev').addEventListener('click',()=>action(async()=>{keyPage=Math.max(0,keyPage-1);}));

  $('admin-key-next').addEventListener('click',()=>action(async()=>{if((keyPage+1)*25<keyTotal)keyPage++;}));

  $('admin-key-unit').addEventListener('change',()=>{$('admin-key-duration').disabled=$('admin-key-unit').value==='0';});

  function prefixSelection() {

    if($('admin-prefix-mode').value==='individual') {

      const prefixes=$('admin-key-prefixes').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);

      return {prefixes,count:prefixes.length};

    }

    return {prefix:$('admin-key-prefix').value.trim(),count:Number($('admin-key-count').value)};

  }

  function updatePrefixPreview() {

    const individual=$('admin-prefix-mode').value==='individual';

    $('admin-shared-prefix-fields').hidden=individual;$('admin-individual-prefix-fields').hidden=!individual;

    $('admin-key-prefix').disabled=individual;$('admin-key-count').disabled=individual;$('admin-key-prefixes').disabled=!individual;

    const selection=prefixSelection();

    const example=(individual?selection.prefixes[0]:selection.prefix)||'PREFIX';

    $('admin-key-preview').textContent='Example: '+example.toUpperCase()+'-… · '+selection.count+' key'+(selection.count===1?'':'s');

  }

  $('admin-prefix-mode').addEventListener('change',updatePrefixPreview);

  for(const id of ['admin-key-prefix','admin-key-count','admin-key-prefixes'])$(id).addEventListener('input',updatePrefixPreview);

  $('key-generator-generate').addEventListener('click',()=>{

    const selection=prefixSelection();

    const prefixes=selection.prefixes||[selection.prefix];

    if(!Number.isInteger(selection.count)||selection.count<1||selection.count>100){status.textContent='Choose between 1 and 100 keys, or enter up to 100 names.';return;}

    if(prefixes.some(prefix=>!/^[A-Za-z0-9_]{1,32}$/.test(prefix))){status.textContent='Each prefix needs 1–32 letters, numbers or underscores, without a dash.';return;}

    const unit=Number($('admin-key-unit').value), amount=$('admin-key-duration');

    if(unit&&!amount.reportValidity())return;

    const durationMinutes=unit?Number(amount.value)*unit:null;

    if(unit&&(!Number.isSafeInteger(durationMinutes)||durationMinutes<1||durationMinutes>5256000)){status.textContent='Choose between 1 minute and 3650 days.';return;}

    action(async()=>{

      const run=epoch;const result=await demoRequest('/api/admin/generate',{token,durationMinutes,...selection});if(run!==epoch)return;

      const keys=result.keys||[result.key];

      output.textContent=keys.join('\n');output.style.display='block';$('key-generator-copy').style.display='block';keyPage=0;

      return keys.length+' key'+(keys.length===1?'':'s')+' ready · '+duration(durationMinutes)+'.';

    });

  });

  $('key-generator-copy').addEventListener('click',()=>copy(output.textContent));

  $('admin-import-submit').addEventListener('click',()=>{

    const keys=$('admin-import-keys').value.split(/\r?\n/).map(key=>key.trim()).filter(Boolean);

    if(keys.length<1||keys.length>50){status.textContent='Paste between 1 and 50 original keys.';return;}

    if(keys.some(key=>!/^[A-Z0-9_]{1,32}-[A-F0-9]{24}$/.test(key.toUpperCase()))){status.textContent='Use complete keys, including the prefix, dash and 24-character ending.';return;}

    action(async()=>{

      const run=epoch;const result=await demoRequest('/api/admin/import-keys',{token,keys});if(run!==epoch)return;

      $('admin-import-keys').value='';

      return result.restored+' restored · '+result.alreadySaved+' already saved · '+result.unknown+' not found · '+result.deleted+' deleted (unchanged).';

    });

  });

  const hzSection=document.createElement('section');hzSection.className='admin-card';
  hzSection.innerHTML='<h3>Highzone demo image keys</h3><p>One user per key · 31 days from first activation. These unlock decorative image uploads only.</p><label>Customer note<input id="hz-admin-label" maxlength="80" placeholder="Optional name or note"></label><button id="hz-admin-create" type="button">Create 31-day key</button><pre id="hz-admin-new" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre><button id="hz-admin-copy" type="button" hidden>Copy key</button><p id="hz-admin-status" role="status"></p><div id="hz-admin-list"></div><button id="hz-admin-prev" type="button">Previous</button><button id="hz-admin-next" type="button">Next</button>';
  $('admin-panel-keys').prepend(hzSection);let hzPage=0;
  async function loadHighzoneKeys(){
    const current=token;if(!current)return;
    try{const data=await demoRequest('/api/admin/highzone',{token:current,action:'list',page:hzPage});if(current!==token)return;
      const list=$('hz-admin-list');list.replaceChildren();
      for(const item of data.items){const row=node('div','',list,'admin-user-row');node('strong',item.label||item.id.slice(0,12),row);node('p',item.revoked?'Revoked':item.expires?'Expires '+new Date(item.expires).toLocaleString()+(item.expires<=Date.now()?' · Expired':''):'Not activated · 31 days start when used',row);if(item.userId)node('small','User '+item.userId,row);if(!item.revoked)button('Revoke',row,async()=>{if(!confirm('Revoke this demo image-menu key?'))return;try{await demoRequest('/api/admin/highzone',{token,action:'revoke',id:item.id});await loadHighzoneKeys();}catch(e){$('hz-admin-status').textContent=e.message;}});}
      $('hz-admin-prev').disabled=hzPage===0;$('hz-admin-next').disabled=(hzPage+1)*50>=data.total;
    }catch(e){$('hz-admin-status').textContent=e.message;}
  }
  $('hz-admin-create').onclick=async()=>{const b=$('hz-admin-create'),current=token;b.disabled=true;try{const result=await demoRequest('/api/admin/highzone',{token:current,action:'create',label:$('hz-admin-label').value});if(current!==token)return;$('hz-admin-new').textContent=result.key;$('hz-admin-copy').hidden=false;$('hz-admin-status').textContent='Copy this key now. It is only shown once.';hzPage=0;await loadHighzoneKeys();}catch(e){$('hz-admin-status').textContent=e.message;}finally{b.disabled=false;}};
  $('hz-admin-copy').onclick=async()=>{try{await navigator.clipboard.writeText($('hz-admin-new').textContent);$('hz-admin-status').textContent='Key copied.';}catch{$('hz-admin-status').textContent='Select the key above and copy it.';}};
  $('hz-admin-prev').onclick=()=>{hzPage=Math.max(0,hzPage-1);void loadHighzoneKeys();};$('hz-admin-next').onclick=()=>{hzPage++;void loadHighzoneKeys();};
  document.addEventListener('demo-admin-closed',()=>{hzPage=0;$('hz-admin-new').textContent='';$('hz-admin-list').replaceChildren();$('hz-admin-copy').hidden=true;});
})();

