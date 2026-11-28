/* Admin-only contact directory. All reads and writes require the admin session. */
(() => {
  const panel=document.getElementById('admin-panel-customers');
  if(!panel)return;
  panel.innerHTML=`
    <div class="admin-section-heading"><div><h4>Social accounts & payments</h4><p class="admin-help">Find a customer by their social username or profile ID. Amounts are recorded in AUD and are not payment verification.</p></div></div>
    <p id="customers-totals" class="admin-help"></p>
    <div class="admin-user-filters"><label>Search customers<input id="customers-search" type="search" placeholder="Username or profile ID" maxlength="100"></label><label>Platform<select id="customers-platform"><option value="snapchat">Snapchat</option><option value="all">All platforms</option><option value="instagram">Instagram</option></select></label></div>
    <div class="admin-record-actions"><button id="customers-export" type="button">Export all profiles</button><label class="admin-quiet">Import profiles <input id="customers-file" type="file" accept=".json,application/json"></label></div>
    <p class="admin-help">JSON backups include profile IDs, social usernames and amounts paid for all platforms. Imported profiles do not receive website access. Existing profiles match by ID, never by username.</p>
    <div id="customers-preview" class="admin-record" hidden><p id="customers-preview-text"></p><button id="customers-confirm" type="button">Confirm import</button><button id="customers-cancel" type="button">Cancel</button></div>
    <p id="customers-status" role="status" aria-live="polite"></p>
    <div id="customers-list" class="admin-record-grid"></div>
    <div class="admin-pagination"><button id="customers-prev" type="button">← Previous</button><span id="customers-page"></span><button id="customers-next" type="button">Next →</button></div>
    <details class="admin-composer" style="margin-top:24px"><summary>Snapchat recipient API</summary>
      <p class="admin-help">Returns Snapchat usernames, already-issued replacement keys and your link below. It does not issue replacements or send messages. Records without a completed migration or with blocked source access are excluded. Set a link that takes customers to the website where their replacement keys work.</p>
      <form id="customers-api-form"><label for="customers-link">Link sent to customers</label><input id="customers-link" type="url" placeholder="https://new-site.example/" maxlength="2048" required><button type="submit">Save link</button></form>
      <label for="customers-endpoint">GET endpoint</label><input id="customers-endpoint" readonly>
      <p id="customers-token-state" class="admin-help"></p>
      <div class="admin-record-actions"><button id="customers-token-create" type="button">Create / replace API token</button><button id="customers-token-revoke" type="button">Revoke API token</button></div>
      <p class="admin-help">Replacing or revoking a token stops the old token immediately. This token only reads this recipient feed.</p>
      <div id="customers-token-result" hidden><label for="customers-token">Copy this token now. It is shown only here.</label><textarea id="customers-token" readonly rows="2" spellcheck="false"></textarea><button id="customers-token-copy" type="button">Copy token</button></div>
    </details>`;
  const $=id=>document.getElementById(id);
  const money=cents=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(cents/100);
  let token='',epoch=0,busy=false,users=[],page=0,importId='';
  const api=(action,body={})=>demoRequest('/api/admin/customers/'+action,{...body,token});
  const node=(tag,text,parent)=>{const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;};
  const clearSecret=()=>{$('customers-token').value='';$('customers-token-result').hidden=true;};
  const cancelImport=()=>{importId='';$('customers-preview').hidden=true;$('customers-file').value='';};
  function setSession(value){
    if(value===token)return;
    token=value;epoch++;busy=false;users=[];page=0;clearSecret();cancelImport();
    $('customers-list').replaceChildren();$('customers-totals').textContent='';$('customers-status').textContent='';
    $('customers-link').value='';$('customers-endpoint').value='';$('customers-token-state').textContent='';$('customers-page').textContent='';
    $('customers-search').value='';$('customers-platform').value='snapchat';
    controls();
  }
  function controls(){
    panel.querySelectorAll('button,input,select').forEach(el=>el.disabled=busy||!token);
    $('customers-confirm').disabled=busy||!importId;
  }
  async function run(work){
    if(busy||!token)return;const generation=epoch;busy=true;controls();$('customers-status').textContent='Working…';
    const current=()=>generation===epoch;
    try{await work(current);}catch(error){if(current()){if(error.status===401){clearSecret();users=[];$('customers-list').replaceChildren();$('customers-totals').textContent='';cancelImport();}$('customers-status').textContent=error.message||'Could not complete the request.';}}
    finally{if(current()){busy=false;controls();}}
  }
  function render(){
    const search=$('customers-search').value.trim().toLowerCase(),platform=$('customers-platform').value;
    const filtered=users.filter(u=>(platform==='all'||u.platform===platform)&&(!search||u.username.toLowerCase().includes(search)||u.profileId.includes(search)));
    page=Math.max(0,Math.min(page,Math.ceil(filtered.length/25)-1));
    const list=$('customers-list');list.replaceChildren();
    const total=users.reduce((n,u)=>n+u.paidCents,0),sc=users.filter(u=>u.platform==='snapchat');
    $('customers-totals').textContent=`${users.length} profiles · ${money(total)} total recorded · ${sc.length} Snapchat profiles · ${money(sc.reduce((n,u)=>n+u.paidCents,0))} Snapchat total`;
    for(const user of filtered.slice(page*25,page*25+25)){
      const card=node('article','',list);card.className='admin-record';
      const head=node('div','',card);head.className='admin-record-head';node('strong','@'+user.username,head);node('span',money(user.paidCents)+' AUD',head);
      node('p',user.platform==='snapchat'?'Snapchat':'Instagram',card);
      node('p','Profile ID: '+user.profileId,card).style.overflowWrap='anywhere';
      node('p',user.source==='imported'?'Imported contact · no access granted':'Registered on this website',card).className='admin-help';
      const details=node('details','',card);node('summary','Edit username & amount',details);
      const form=node('form','',details);form.className='admin-customer-form';
      const platformLabel=node('label','Platform',form),select=node('select','',platformLabel);
      for(const value of ['snapchat','instagram']){const opt=node('option',value==='snapchat'?'Snapchat':'Instagram',select);opt.value=value;}select.value=user.platform;
      const nameLabel=node('label','Username',form),name=node('input','',nameLabel);name.value=user.username;name.maxLength=64;name.required=true;name.autocomplete='off';
      const paidLabel=node('label','Amount paid (AUD)',form),paid=node('input','',paidLabel);paid.value=(user.paidCents/100).toFixed(2);paid.inputMode='decimal';paid.required=true;
      const save=node('button','Save changes',form);save.type='submit';
      form.addEventListener('submit',event=>{event.preventDefault();
        if(!/^\d{1,7}(\.\d{1,2})?$/.test(paid.value.trim())){$('customers-status').textContent='Enter an amount with up to two decimal places.';return;}
        run(async current=>{await api('save',{profileId:user.profileId,revision:user.revision,platform:select.value,username:name.value,paidCents:Math.round(Number(paid.value)*100)});if(!current())return;await load(current);if(current())$('customers-status').textContent='Customer updated. Totals recalculated.';});
      });
    }
    if(!filtered.length)node('p','No matching customer profiles.',list);
    $('customers-page').textContent=`${filtered.length} matches · page ${page+1} of ${Math.max(1,Math.ceil(filtered.length/25))}`;
  }
  async function load(current){const result=await api('list');if(!current())return;users=result.users;render();}
  async function settings(current){const value=await api('snapchat-settings');if(!current())return;$('customers-link').value=value.link;$('customers-endpoint').value=value.endpoint;$('customers-token-state').textContent=value.tokenCreated?'API token active · created '+new Date(value.tokenCreated).toLocaleString():'API token not configured.';}
  const open=()=>run(async current=>{await load(current);if(!current())return;await settings(current);if(current())$('customers-status').textContent='Profiles loaded.';});
  $('customers-search').addEventListener('input',()=>{page=0;render();});
  $('customers-platform').addEventListener('change',()=>{page=0;render();});
  $('customers-prev').addEventListener('click',()=>{page=Math.max(0,page-1);render();});
  $('customers-next').addEventListener('click',()=>{page++;render();});
  $('customers-export').addEventListener('click',()=>run(async current=>{
    const data=await api('export');if(!current())return;
    const file={format:data.format,currency:data.currency,exportedAt:data.exportedAt,users:data.users};
    const url=URL.createObjectURL(new Blob([JSON.stringify(file,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='customer-profiles-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
    $('customers-status').textContent=`Exported all ${data.users.length} profiles. Access keys and session tokens are not included.`;
  }));
  $('customers-file').addEventListener('change',()=>{const file=$('customers-file').files?.[0];cancelImport();if(!file)return;
    run(async current=>{if(file.size>4000000)throw Error('Choose a customer export smaller than 4 MB.');let parsed;try{parsed=JSON.parse(await file.text());}catch{throw Error('Choose a valid customer JSON export.');}if(!current())return;
      const result=await api('import-preview',{file:parsed});if(!current())return;importId=result.importId;$('customers-preview').hidden=false;
      $('customers-preview-text').textContent=`${result.total} profiles: ${result.added} to add, ${result.changed} to update, ${result.unchanged} unchanged. Nothing is deleted. No access is granted.`;
      $('customers-status').textContent='Review the changes, then confirm import.';
    });
  });
  $('customers-cancel').addEventListener('click',cancelImport);
  $('customers-confirm').addEventListener('click',()=>run(async current=>{const result=await api('import-commit',{importId});if(!current())return;cancelImport();await load(current);if(current())$('customers-status').textContent=`Import complete. ${result.saved} profiles saved.`;}));
  $('customers-api-form').addEventListener('submit',event=>{event.preventDefault();run(async current=>{await api('snapchat-settings',{action:'save',link:$('customers-link').value.trim()});if(current())$('customers-status').textContent='Recipient link saved.';});});
  $('customers-token-create').addEventListener('click',()=>run(async current=>{const result=await api('snapchat-settings',{action:'rotate'});if(!current())return;$('customers-token').value=result.apiToken;$('customers-token-result').hidden=false;await settings(current);if(current())$('customers-status').textContent='New token created. Copy it now; the previous token no longer works.';}));
  $('customers-token-revoke').addEventListener('click',()=>run(async current=>{await api('snapchat-settings',{action:'revoke'});if(!current())return;clearSecret();await settings(current);if(current())$('customers-status').textContent='API token revoked.';}));
  $('customers-token-copy').addEventListener('click',()=>run(async current=>{await navigator.clipboard.writeText($('customers-token').value);if(current())$('customers-status').textContent='Token copied.';}));
  globalThis.AdminCustomers={setSession,open};
})();
