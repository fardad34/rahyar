'use strict';
const defaultRoutingEndpoint = 'https://valhalla1.openstreetmap.de/route';
function validateRoutingEndpoint(value) {
  const u = new URL(String(value || defaultRoutingEndpoint).trim());
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !(
      u.protocol === 'https:' ||
      (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
    )
  )
    throw Error(
      'Use an HTTPS route endpoint without credentials, keys, query or fragment. HTTP is allowed only for local development.',
    );
  if (u.pathname === '/') u.pathname = '/route';
  return u.href;
}
(() => {
  const key = 'rahyar.routingEndpoint';
  function endpoint() {
    try {
      return validateRoutingEndpoint(localStorage.getItem(key) || defaultRoutingEndpoint);
    } catch {
      return defaultRoutingEndpoint;
    }
  }
  function getTomTomKey() {
    try{return localStorage.getItem('rahyar.tomtom-key')||globalThis.sessionStorage?.getItem('rahyar.tomtom-key')||'';}catch{return '';}
  }
  function provider() {
    const selected = localStorage.getItem('rahyar.routingProvider');
    if (selected === 'tomtom' || selected === 'valhalla') return selected;
    // Preserve custom endpoints. Use the owner's already configured TomTom key otherwise.
    return !localStorage.getItem(key) && getTomTomKey() ? 'tomtom' : 'valhalla';
  }
  const usageKey='rahyar.tomtom-routing-usage',monthlyLimit=1000;
  function monthlyUsage(){
    const now=new Date(),month=now.toISOString().slice(0,7);
    let usage={};
    try{usage=JSON.parse(localStorage.getItem(usageKey)||'{}')||{};}catch{}
    const count=usage.month===month?Math.max(0,Number(usage.count)||0):0;
    const reset=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,1)).toISOString().slice(0,10);
    return {month,count,reset,reasons:usage.month===month?usage.reasons||{}:{}};
  }
  function tomtomRequest(purpose='route') {
    const apiKey=getTomTomKey();
    if (!apiKey) throw new Error('Add your TomTom key in Traffic setup before selecting TomTom routing.');
    const {month,count,reset,reasons}=monthlyUsage();
    if(count>=monthlyLimit)throw Object.assign(new Error('TomTom device limit reached.'),{code:'TomTomMonthlyBudget',retryAt:Date.parse(reset+'T00:00:00Z')});
    const reason=['off-route','optional-route','local-corridor'].includes(purpose)?purpose:'route';
    if(count>=monthlyLimit-100&&['optional-route','local-corridor'].includes(reason)){
      throw Object.assign(new Error('Remaining TomTom requests are reserved for active navigation.'),{code:'TomTomOptionalBudget'});
    }
    localStorage.setItem(usageKey,JSON.stringify({month,count:count+1,reasons:{...reasons,[reason]:(Number(reasons[reason])||0)+1}}));
    window.dispatchEvent?.(new Event('rahyar:tomtom-usage'));
    return apiKey;
  }
  let routeCredit=null;
  function showAttribution(name){
    const text='Routing © TomTom';
    if(typeof map!=='undefined'&&map?.attributionControl){map.attributionControl.removeAttribution(text);if(name==='tomtom')map.attributionControl.addAttribution(text);}
    if(typeof navigationMap!=='undefined'&&navigationMap&&typeof maplibregl!=='undefined'){
      if(routeCredit){navigationMap.removeControl(routeCredit);routeCredit=null;}
      if(name==='tomtom'||name==='mixed'){routeCredit=new maplibregl.AttributionControl({compact:true,customAttribution:text});navigationMap.addControl(routeCredit,'bottom-right');}
    }
  }
  window.RahyarRoutingSettings = { getEndpoint: endpoint, getProvider: provider, takeTomTomRequest: tomtomRequest, getTomTomKey, showAttribution };
  function init() {
    const host = document.getElementById('app-settings');
    if (!host) return;
    const section = document.createElement('details');
    section.className = 'settings-section';
    const summary = document.createElement('summary');
    summary.textContent = 'Routing provider';
    const providerLabel = document.createElement('label');
    providerLabel.textContent = 'Route calculations ';
    const select = document.createElement('select');select.id='routing-provider';
    for (const [value,text] of [['tomtom','TomTom · car / truck'],['valhalla','Valhalla · public / custom']]) { const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option); }
    select.value=provider();providerLabel.append(select);
    const providerStatus=document.createElement('p');providerStatus.setAttribute('role','status');
    const updateStatus=()=>{
      if(provider()!=='tomtom'){providerStatus.textContent='Valhalla selected for future requests.';return;}
      try{
        const {count,reset,reasons}=monthlyUsage();
        providerStatus.textContent='TomTom on this device · '+count.toLocaleString()+' used / '+Math.max(0,monthlyLimit-count).toLocaleString()+' remaining · resets '+reset+' at 00:00 UTC. Route '+(reasons.route||0)+' · Off-route '+(reasons['off-route']||0)+' · Additional '+((reasons['optional-route']||0)+(reasons['local-corridor']||0))+'.';
      }catch{providerStatus.textContent='TomTom usage is unavailable on this device.';}
    };
    select.onchange=()=>{localStorage.setItem('rahyar.routingProvider',select.value);window.dispatchEvent?.(new Event('rahyar:routing-provider'));updateStatus();};
    section.addEventListener('toggle',updateStatus);
    window.addEventListener('rahyar:tomtom-usage',updateStatus);
    window.addEventListener('storage',event=>{if(event.key===usageKey)updateStatus();});
    updateStatus();
    const refresh=document.createElement('button');
    refresh.type='button';refresh.className='secondary';refresh.textContent='Recalculate fresh route';
    refresh.onclick=()=>{if(typeof recalculateFreshRoute==='function')recalculateFreshRoute();};
    const label = document.createElement('label');
    label.textContent = 'Custom Valhalla endpoint (only used when Valhalla is selected) ';
    const input = document.createElement('input');
    input.type = 'url';
    input.id = 'routing-endpoint';
    input.value = endpoint();
    input.spellcheck = false;
    input.autocomplete = 'off';
    label.append(input);
    const save = document.createElement('button');
    save.type = 'button';
    save.id = 'save-routing-endpoint';
    save.className = 'secondary';
    save.textContent = 'Save routing provider';
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.id = 'reset-routing-endpoint';
    reset.className = 'secondary';
    reset.textContent = 'Use public Valhalla';
    const note = document.createElement('p');
    note.textContent =
      'Public Valhalla has no availability guarantee, may limit distance/rate and cannot certify every truck restriction. A custom endpoint receives your coordinates and vehicle profile directly and must allow browser CORS. When TomTom quota is exhausted, Rahyar uses public Valhalla until the quota retry time. Changes affect the next route request; current geometry stays visible. Never paste a key here.';
    const status = document.createElement('p');
    status.id = 'routing-endpoint-status';
    status.setAttribute('role', 'status');
    save.onclick = () => {
      try {
        if(select.value==='valhalla'){
          const value=validateRoutingEndpoint(input.value);
          localStorage.setItem(key,value);
          input.value=value;
        }
        localStorage.setItem('rahyar.routingProvider',select.value);
        window.dispatchEvent?.(new Event('rahyar:routing-provider'));
        status.textContent = 'Routing provider saved. It will be used for the next request.';
      } catch (error) {
        status.textContent = error.message;
      }
    };
    reset.onclick = () => {
      try {
        localStorage.removeItem(key);
        localStorage.setItem('rahyar.routingProvider','valhalla');select.value='valhalla';
        input.value = defaultRoutingEndpoint;
        window.dispatchEvent?.(new Event('rahyar:routing-provider'));
        status.textContent = 'Public Valhalla selected for future requests.';
      } catch {
        status.textContent = 'Device storage unavailable.';
      }
    };
    section.append(summary, providerLabel, providerStatus, refresh, label, save, reset, note, status);
    for(const id of ['routing-traffic-controls','traffic-map-status','routing-location-controls']){
      const control=document.getElementById(id);
      if(control)section.append(control);
    }
    host.append(section);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
