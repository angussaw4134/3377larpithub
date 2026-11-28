(() => {
  const $=id=>document.getElementById(id),money=cents=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(cents/100);
  const when=ms=>ms?new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',dateStyle:'medium',timeStyle:'short'}).format(new Date(ms)):'Not recorded';
  let token='',report=null,busy=false,tab='overview',params={page:0,logPage:0,search:'',day:''};
  let trend='revenueCents';
  const trendNames={revenueCents:'Reported revenue',profitCents:'Estimated profit',signups:'New activations'};
  const shortDay=day=>new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
  const svgNode=(tag,attributes={},content)=>{const node=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value] of Object.entries(attributes))node.setAttribute(key,String(value));if(content!==undefined)node.textContent=content;return node;};
  function drawTrend(){
    if(!report)return;
    const rows=[...report.daily].sort((a,b)=>a.day.localeCompare(b.day)),values=rows.map(row=>Number(row[trend])||0),count=rows.length;
    const format=value=>trend==='signups'?Math.round(value).toLocaleString():money(value);
    document.querySelectorAll('[data-trend]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.trend===trend)));
    $('trend-label').textContent=trendNames[trend];$('trend-total').textContent=format(values.reduce((sum,value)=>sum+value,0));
    $('trend-period').textContent=`${shortDay(report.from)} – ${shortDay(report.to)} · ${count} days`;
    $('trend-note').textContent=values.every(value=>value===0)?'No '+trendNames[trend].toLowerCase()+' recorded for these dates.':trend==='signups'?'Daily key activations. Exact values are also in the table below.':'Daily amounts in AUD. Based on reported payments, not verified receipts.';
    $('trend-cursor').max=Math.max(0,count-1);
    const selected=Math.min(Number($('trend-cursor').value),Math.max(0,count-1));
    const low=Math.min(0,...values),high=Math.max(trend==='signups'?4:100,...values),span=high-low;
    const min=low<0?low-span*.12:0,max=high+span*.12,left=80,right=780,top=20,bottom=250;
    const x=index=>count<=1?(left+right)/2:left+index*(right-left)/(count-1),y=value=>bottom-(value-min)/(max-min)*(bottom-top);
    const svg=svgNode('svg',{viewBox:'0 0 800 292',role:'img','aria-label':`${trendNames[trend]} by day from ${report.from} to ${report.to}. Use the day slider or table for exact values.`});
    const defs=svgNode('defs'),gradient=svgNode('linearGradient',{id:'trend-fill',x1:0,y1:0,x2:0,y2:1});gradient.append(svgNode('stop',{offset:'0%','stop-color':'#438dff','stop-opacity':'.32'}),svgNode('stop',{offset:'100%','stop-color':'#438dff','stop-opacity':'.015'}));defs.append(gradient);svg.append(defs);
    for(let i=0;i<5;i++){const value=min+(max-min)*i/4,yy=y(value);svg.append(svgNode('line',{x1:left,x2:right,y1:yy,y2:yy,class:'trend-grid'}),svgNode('text',{x:left-12,y:yy+4,'text-anchor':'end',class:'trend-axis'},trend==='signups'?Math.round(value).toLocaleString():new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD',notation:'compact',maximumFractionDigits:1}).format(value/100)));}
    if(low<0)svg.append(svgNode('line',{x1:left,x2:right,y1:y(0),y2:y(0),class:'trend-zero'}));
    if(count){
      const points=values.map((value,index)=>`${x(index)},${y(value)}`).join(' L');
      svg.append(svgNode('path',{d:`M${x(0)},${y(0)} L${points} L${x(count-1)},${y(0)} Z`,fill:'url(#trend-fill)'}),svgNode('path',{d:'M'+points,class:'trend-line'}));
      for(const index of [...new Set([0,Math.floor((count-1)/2),count-1])])svg.append(svgNode('text',{x:x(index),y:280,'text-anchor':index===0&&count>1?'start':index===count-1&&count>1?'end':'middle',class:'trend-axis'},shortDay(rows[index].day)));
      svg.append(svgNode('line',{x1:x(selected),x2:x(selected),y1:top,y2:bottom,class:'trend-guide'}),svgNode('circle',{cx:x(selected),cy:y(values[selected]),r:11,class:'trend-halo'}),svgNode('circle',{cx:x(selected),cy:y(values[selected]),r:5,class:'trend-dot'}));
      $('trend-day').textContent=shortDay(rows[selected].day);$('trend-value').textContent=format(values[selected]);$('trend-cursor').setAttribute('aria-valuetext',`${rows[selected].day}: ${format(values[selected])}`);
    }
    $('trend-chart').replaceChildren(svg);
  }
  try{sessionStorage.removeItem('capacityHandoff');}catch{}
  $('server-name').textContent=location.hostname;
  const text=(tag,value,className)=>{const e=document.createElement(tag);e.textContent=value;if(className)e.className=className;return e;};
  function signedOut(){token='';report=null;$('dashboard').hidden=true;$('login-card').hidden=false;$('logout').hidden=true;$('refresh').hidden=true;for(const id of ['daily-rows','user-list','log-rows'])$(id).replaceChildren();}
  async function request(path,extra={}){
    const response=await fetch('/api/capacity/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,...extra}),signal:AbortSignal.timeout(20000)});
    const data=await response.json();if(!response.ok){if(response.status===401&&path!=='login')signedOut();throw new Error(data.error||'Could not complete the request.');}return data;
  }
  function controls(){
    document.querySelectorAll('button').forEach(b=>b.disabled=busy);
    if(report){$('users-prev').disabled=busy||report.page===0;$('users-next').disabled=busy||(report.page+1)*50>=report.userTotal;$('logs-prev').disabled=busy||report.logPage===0;$('logs-next').disabled=busy||(report.logPage+1)*50>=report.logTotal;}
  }
  async function run(work){if(busy)return;busy=true;controls();$('message').textContent='Loading…';try{await work();}catch(error){$('message').textContent=error.message;}finally{busy=false;controls();}}
  function chooseTab(next){tab=next;for(const name of ['overview','users','logs','capacity'])$(name).hidden=name!==next;document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===next)));}
  document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>chooseTab(b.dataset.tab));
  document.querySelectorAll('[data-trend]').forEach(button=>button.onclick=()=>{trend=button.dataset.trend;drawTrend();});
  $('trend-cursor').oninput=drawTrend;
  function costFields(){const row=report?.daily.find(r=>r.day===$('cost-day').value);$('cost-amount').value=((row?.costCents??0)/100).toFixed(2);$('cost-note').value=row?.costNote??'';}
  function render(data){
    report=data;params.from=data.from;params.to=data.to;
    $('login-card').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;$('refresh').hidden=false;
    $('from').value=data.from;$('to').value=data.to;
    $('total-signups').textContent=data.totals.signups.toLocaleString();$('total-revenue').textContent=money(data.totals.revenueCents);$('total-cost').textContent=money(data.totals.costCents);$('total-profit').textContent=money(data.totals.profitCents);
    $('total-profit').className=data.totals.profitCents<0?'negative':'positive';
    $('trend-cursor').max=Math.max(0,data.daily.length-1);$('trend-cursor').value=Math.max(0,data.daily.length-1);drawTrend();
    $('all-time').textContent=`All time: ${data.allTime.signups} activations · ${money(data.allTime.revenueCents)} reported`;
    const previousDay=$('cost-day').value;$('daily-rows').replaceChildren();$('cost-day').replaceChildren();
    for(const row of [...data.daily].reverse()){
      const tr=document.createElement('tr');tr.append(text('td',row.day),text('td',row.signups),text('td',money(row.revenueCents),'money'),text('td',money(row.costCents),'money'),text('td',money(row.profitCents),'money '+(row.profitCents<0?'negative':'positive')));
      const cell=document.createElement('td'),button=text('button','View users','secondary');button.onclick=()=>run(async()=>{params.day=row.day;params.page=0;params.logPage=0;await load();chooseTab('users');});cell.append(button);tr.append(cell);$('daily-rows').append(tr);
      const option=text('option',row.day);option.value=row.day;$('cost-day').append(option);
    }
    if(data.daily.some(r=>r.day===previousDay))$('cost-day').value=previousDay;costFields();
    $('day-label').textContent=data.day?`Sign-ups on ${data.day}`:`Sign-ups from ${data.from} to ${data.to}`;$('clear-day').hidden=!data.day;
    $('user-count').textContent=`${data.userTotal} matching users. ${data.totals.signups-data.totals.reported} activations in this period have no reported payment details.`;
    $('user-list').replaceChildren();
    for(const user of data.users){
      const card=document.createElement('article');card.className='user-card';card.append(text('h3',user.handle?'@'+user.handle:'User '+user.id.slice(0,8)),text('span',user.online?'Recently seen':user.status==='ACTIVE'?'Active':user.status.replaceAll('_',' '),'badge'+(user.status==='ACTIVE'?'':' full')));
      const dl=document.createElement('dl');
      for(const [label,value] of [['Platform',user.platform||'Not provided'],['Reported paid',user.paidCents===null?'Not provided':money(user.paidCents)],['Signed up',when(user.created)],['Last seen',when(Math.max(user.lastSeen||0,user.activitySeen||0))],['Visits',user.visits],['Last page',user.page||'Not recorded'],['Device',user.device||'Not recorded'],['IP',user.ip||'Not recorded'],['Region',[user.region,user.country].filter(Boolean).join(', ')||'Not recorded'],['Key reference',user.keyReference],['Profile ID',user.id]])dl.append(text('dt',label),text('dd',value));
      card.append(dl);$('user-list').append(card);
    }
    if(!data.users.length)$('user-list').append(text('p','No users match these dates or search.','empty'));
    $('user-page').textContent=`Page ${data.page+1} of ${Math.max(1,Math.ceil(data.userTotal/50))}`;
    $('tracking-since').textContent='Detailed activity recording started '+when(data.trackingSince)+'. Earlier detailed actions cannot be reconstructed.';
    $('log-scope').textContent=`${data.logTotal} events · ${data.day||data.from+' to '+data.to}${params.search?' · Search: '+params.search:''}`;
    $('log-rows').replaceChildren();
    for(const row of data.logs){const tr=document.createElement('tr');tr.append(text('td',when(row.created)),text('td',row.kind.replaceAll('_',' ')),text('td',row.handle?'@'+row.handle:row.userId||'Server / administrator'),text('td',row.detail||'—'));$('log-rows').append(tr);}
    if(!data.logs.length){const tr=document.createElement('tr'),td=text('td','No recorded activity matches this range.','empty');td.colSpan=4;tr.append(td);$('log-rows').append(tr);}
    $('log-page').textContent=`Page ${data.logPage+1} of ${Math.max(1,Math.ceil(data.logTotal/50))}`;
    const cap=data.capacity;$('maximum').value=cap.maximum??'';$('used').textContent=cap.used.toLocaleString();$('remaining').textContent=cap.remaining===null?'Unlimited':cap.remaining.toLocaleString();$('state').textContent=cap.full?'Server is full':cap.maximum===null?'No capacity lock':'Capacity locked';$('state').classList.toggle('full',cap.full);
    chooseTab(tab);controls();
  }
  async function load(message='Reports updated.'){render(await request('report',params));$('message').textContent=message;}
  $('login-form').onsubmit=event=>{event.preventDefault();run(async()=>{const result=await request('login',{pin:$('owner-pin').value});$('owner-pin').value='';token=result.token;await load('Owner desk ready.');});};
  $('filters').onsubmit=event=>{event.preventDefault();run(async()=>{params={...params,from:$('from').value,to:$('to').value,day:'',page:0,logPage:0};await load();});};
  $('search-form').onsubmit=event=>{event.preventDefault();run(async()=>{params.search=$('search').value.trim();params.page=0;params.logPage=0;await load();});};
  $('clear-search').onclick=()=>run(async()=>{$('search').value='';params.search='';params.page=0;params.logPage=0;await load();});
  $('clear-day').onclick=()=>run(async()=>{params.day='';params.page=0;params.logPage=0;await load();});
  for(const [id,key,delta] of [['users-prev','page',-1],['users-next','page',1],['logs-prev','logPage',-1],['logs-next','logPage',1]])$(id).onclick=()=>run(async()=>{params[key]=Math.max(0,params[key]+delta);await load();});
  $('refresh').onclick=()=>run(()=>load());$('cost-day').onchange=costFields;
  $('cost-form').onsubmit=event=>{event.preventDefault();run(async()=>{const day=$('cost-day').value,row=report.daily.find(r=>r.day===day),cents=Math.round(Number($('cost-amount').value)*100);await request('cost',{day,cents,note:$('cost-note').value,revision:row.costRevision});await load('Daily costs saved.');});};
  $('capacity-form').onsubmit=event=>{event.preventDefault();run(async()=>{await request('save',{maximum:Number($('maximum').value),revision:report.capacity.revision});await load('Capacity saved and locked.');});};
  $('unlock').onclick=()=>{if(confirm('Remove the user limit and allow new activations?'))run(async()=>{await request('save',{maximum:null,revision:report.capacity.revision});await load('Capacity lock removed.');});};
  $('logout').onclick=()=>run(async()=>{try{await request('logout');}finally{signedOut();$('message').textContent='Signed out.';}});
  if(token)run(()=>load('Owner desk ready.'));else{signedOut();$('message').textContent='Sign in to view private reports.';}
})();
