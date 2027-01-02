'use strict';
function avoidTollHighways(){
 try{return localStorage.getItem('rahyar.avoidTollHighways')==='true';}catch{return false;}
}

const truckProfileKey = 'rahyar-truck-profile-v1';
const truckFields = ['height', 'width', 'length', 'weight', 'axle_load', 'axle_count'];
let activeTruckProfile = null;
let activeRouteVehicle = 'truck';

function vehicleLabel(vehicle) {
  return vehicle === 'auto' ? 'car' : 'truck';
}
let truckProfileStartDestination = null;
const truckProfileReviewMessage = 'Check the loaded truck dimensions and weights, then select Save & start trip.';

function clearTruckProfileStart() {
  truckProfileStartDestination = null;
  $('truck-save').textContent = 'Save truck profile';
  if ($('message').textContent === truckProfileReviewMessage) message('');
}

function reviewTruckProfileBeforeStart(focusSave = true) {
  truckProfileStartDestination = dest;
  openTruckSettings();
  const save = $('truck-save');
  save.textContent = 'Save & start trip';
  if (focusSave) $('truck-profile').querySelector('summary').focus();
  message(truckProfileReviewMessage, true);
}

function restoreTruckProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(truckProfileKey));
    if (!saved || !truckFields.every(key => Number.isFinite(saved[key]) && saved[key] > 0)) return false;
    for (const key of truckFields) $('truck-' + key).value = saved[key] ?? '';
    $('truck-hazmat').checked = saved.hazmat === true;
    showTrailerPreset(saved.trailer);
    return true;
  } catch { return false; }
}

function readTruckProfile(onError = text => message(text, true)) {
  const inputs = truckFields.map(key => $('truck-' + key));
  const axleLoad = $('truck-axle_load');
  const grossWeight = $('truck-weight').valueAsNumber;
  axleLoad.setCustomValidity(axleLoad.valueAsNumber > grossWeight ? 'Axle load cannot exceed gross weight.' : '');
  const invalid = inputs.find(input => !input.validity.valid);
  if (invalid) {
    if (document.body.classList.contains('driving')) exitDriving();
    openTruckSettings();
    invalid.reportValidity();
    const label = invalid.labels[0].textContent.trim();
    onError(label + ': ' + invalid.validationMessage);
    return null;
  }
  const profile = Object.fromEntries(truckFields.map((key, i) => [key, inputs[i].valueAsNumber]));
  profile.hazmat = $('truck-hazmat').checked;
  return profile;
}

function persistTruckProfile(profile) {
  try {
    localStorage.setItem(truckProfileKey, JSON.stringify({...profile, trailer:trailerPreset}));
    return true;
  } catch {
    return false;
  }
}

function initTruckProfileControls() {
  $('truck-save').onclick = () => {
    const status = $('truck-save-status');
    const profile = readTruckProfile(text => { status.textContent = text; });
    if (!profile) return;
    const startAfterSave = truckProfileStartDestination === dest && dest !== null;
    truckProfileNeedsReview = false;
    clearTruckProfileStart();
    status.textContent = persistTruckProfile(profile)
      ? 'Truck profile saved on this device.'
      : 'Profile confirmed for this session. Browser storage is unavailable.';
    if (startAfterSave || $('app-settings')?.open) {
      $('truck-profile').open = false;
      closeAppDialog($('app-settings'));
    }
    if (startAfterSave) start(dest);
    else if (dest === null) $('query')?.focus();
  };
  $('truck-profile').addEventListener('input', () => { $('truck-save-status').textContent = ''; });
}

// Points on the Trans-Canada through Swift Current, the Regina bypass and Brandon.
const prairieHighwayPoints = [
  [-107.700408, 50.331141],
  [-104.34837, 50.447497],
  [-99.75, 49.889073],
];

function prairieHighwayThroughPoints([start, end]) {
  const inPrairies = ([lon, lat]) => lon >= -115.5 && lon <= -96 && lat >= 49.2 && lat <= 54;
  if (!inPrairies(start) || !inPrairies(end)) return [];
  const eastbound = start[0] < end[0];
  const [west, east] = eastbound ? [start, end] : [end, start];
  const between = prairieHighwayPoints.filter(point =>
    point[0] > west[0] && point[0] < east[0] &&
    hav(point, start) > 12000 && hav(point, end) > 12000
  );
  return eastbound ? between : between.reverse();
}

function routeEntersUnitedStates(route) {
  const points = route.geometry.coordinates;
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (regionAt(point)?.country === 'US') return true;
    if (i === 0) continue;
    const prev = points[i - 1];
    // Sample long geometry segments too, including when the endpoints are in Canada.
    const samples = Math.ceil(hav(prev, point) / 200);
    for (let j = 1; j < samples; j++) {
      const fraction = j / samples;
      if (regionAt([
        prev[0] + (point[0] - prev[0]) * fraction,
        prev[1] + (point[1] - prev[1]) * fraction,
      ])?.country === 'US') return true;
    }
  }
  return false;
}

async function requestRoadRoutes(points, alternatives = 2, timeout, heading, canadaOnly = false, {through=false,optional=false,fresh=false}={}) {
  const longValhallaCorridor=through&&fresh&&points.length>2&&typeof hav==='function'&&
    hav(points[0],points.at(-1))>900000&&typeof window!=='undefined'&&window.RahyarRoutingSettings?.getProvider?.()!=='tomtom';
  if((points.length>16||points.length>2&&alternatives>0||longValhallaCorridor)&&typeof requestSegmentedVehicleRoute==='function'){
    if(canadaOnly&&points.some(point=>regionAt(point)?.country==='US'))throw Object.assign(new Error('A location is in the United States'),{code:'CanadaOnlyWaypoint'});
    return segmentedVehicleRoutes(points,timeout,heading,canadaOnly,alternatives);
  }
  if (!canadaOnly) return fetchVehicleRoutes(points, alternatives, timeout, heading,{through,requestPurpose:fresh?'corridor-safety':optional?'optional-route':''});
  if (points.some(point => regionAt(point)?.country === 'US')) {
    throw Object.assign(new Error('A location is in the United States'), {code: 'CanadaOnlyWaypoint'});
  }
  const routes = await fetchVehicleRoutes(points, alternatives, timeout, heading, {canadaOnly,through,requestPurpose:fresh?'corridor-safety':optional?'optional-route':''});
  const domestic = routes.filter(route => !routeEntersUnitedStates(route));
  if (domestic.length||optional) return domestic;
  if (points.length === 2) {
    const through = prairieHighwayThroughPoints(points);
    if (through.length) {
      const viaHighway = await fetchVehicleRoutes([points[0], ...through, points[1]], 0, timeout, heading, {canadaOnly, through: true});
      const domesticHighway = viaHighway.filter(route => !routeEntersUnitedStates(route));
      if (domesticHighway.length) return domesticHighway;
    }
  }
  if(typeof requestSegmentedVehicleRoute==='function')return segmentedVehicleRoutes(points,timeout,heading,true,alternatives);
  throw Object.assign(new Error('No Canada-only route found'), {code: 'CanadaOnlyRouteUnavailable'});
}

async function segmentedVehicleRoutes(points,timeout,heading,canadaOnly,alternatives=0){
  const capturedSession=typeof session==='number'?session:null;
  const providers=new Set();
  let quotaFallback=false;
  const route=await requestSegmentedVehicleRoute(points,async (pair,reserveExtra)=>{
    if(capturedSession!==null&&capturedSession!==session)throw Object.assign(new Error('Trip changed'),{name:'AbortError'});
    const routes=await fetchVehicleRoutes(pair,alternatives,timeout,hav(pair[0],points[0])<10?heading:null,{canadaOnly,segmenting:true,reserveExtra});
    const allowed=canadaOnly?routes.filter(r=>!routeEntersUnitedStates(r)):routes;
    for(const option of allowed){
      providers.add(option.provider||'valhalla');
      quotaFallback||=!!option.providerFallback;
    }
    return allowed;
  },{canadaOnly,maxRequests:47,alternativeCount:alternatives,onProgress:count=>{if(typeof message==='function'&&(typeof routeBusy==='undefined'||routeBusy!=='detour-repair'))message('Calculating '+vehicleLabel(activeRouteVehicle)+' route · section '+count+'…');}});
  const {alternativeRoutes=[],...primary}=route;
  const provider=providers.size===1?[...providers][0]:'mixed';
  return [primary,...alternativeRoutes].slice(0,6).map(route=>({...route,provider,...(quotaFallback?{providerFallback:'TomTom quota'}:{})}));
}
const tomtomRouteCache=new Map();
const tomtomRouteTTL=24*60*60*1000;
let tomtomCacheCredential,tomtomCacheAccount;
function tomTomRetryTime(error,now){
  const header=error.retryAfter;
  if(error.retryAt>now)return error.retryAt;
  if(header&&/^\d+$/.test(header))return now+Math.max(1000,Number(header)*1000);
  const date=typeof Date.parse==='function'?Date.parse(header):NaN;
  if(date>now)return date;
  return (Math.floor(now/86400000)+1)*86400000;
}
function tomTomQuotaState(account){
  try{return Number(localStorage.getItem(account+'.retry-at'))||0;}catch{return 0;}
}
const tomTomPause=new Map();
function tomTomQuotaPaused(credential,account=tomtomCacheStorageKey()){
  return Math.max(tomTomPause.get(credential)||0,tomTomQuotaState(account))>Date.now();
}
function pauseTomTomQuota(credential,account,error,now=Date.now()){
  const until=tomTomRetryTime(error,now);
  tomTomPause.set(credential,until);
  try{localStorage.setItem(account+'.retry-at',String(until));}catch{}
}
async function requestTomTomWithQuota(settings,credential,account,request,timeout,purpose,body){
  const now=Date.now();
  const fallback=(reason='TomTom quota')=>valhallaRoutingRequest(request,timeout,purpose,true).then(data=>({...data,rahProviderFallback:true,providerFallbackReason:reason}));
  if(tomTomQuotaPaused(credential,account))return fallback();
  try{
    const key=settings.takeTomTomRequest(purpose);
    return await getJSON('/api/route',{method:'POST',headers:{'Content-Type':'application/json','X-Rahyar-TomTom-Key':key},body},timeout??32000);
  }catch(error){
    if(error.code==='TomTomOptionalBudget')return fallback();
    if(error.code==='TomTomUnavailable'&&[503,504].includes(error.status))return fallback('TomTom unavailable');
    if(error.status!==429&&error.code!=='TomTomMonthlyBudget')throw error;
    pauseTomTomQuota(credential,account,error,now);
    return fallback();
  }
}
function tomtomCacheStorageKey(){
  return 'rahyar.tomtom.route-cache.v2.'+(window.RahyarCloud?.user?.id||'guest');
}
function readTomTomRoutes(storageKey){
  try{
    const rows=JSON.parse(localStorage.getItem(storageKey)||'[]');
    return Array.isArray(rows)?rows.filter(row=>typeof row?.key==='string'&&row.until>Date.now()&&Array.isArray(row.data?.routes)):[];
  }catch{return [];}
}
function storeTomTomRoute(storageKey,key,until,data){
  if(!Array.isArray(data?.routes)||!data.routes.length)return;
  try{
    const row={key,until,data};
    if(JSON.stringify(row).length>800000)return;
    const entries=[row,...readTomTomRoutes(storageKey).filter(entry=>entry.key!==key)].slice(0,10);
    while(JSON.stringify(entries).length>1000000)entries.pop();
    localStorage.setItem(storageKey,JSON.stringify(entries));
  }catch{ /* In-memory reuse still works when browser storage is restricted. */ }
}
function clearTomTomRouteCache(){
  tomtomRouteCache.clear();
  try{localStorage.removeItem(tomtomCacheStorageKey());}catch{}
}
function cachedRoutesMatchEndpoints(data,request){
  if(typeof hav!=='function')return true;
  const start=request.locations[0],end=request.locations.at(-1);
  return data.routes?.every(route=>{
    const line=route.geometry?.coordinates;
    return !line?.length||hav(line[0],[start.lon,start.lat])<=80&&hav(line.at(-1),[end.lon,end.lat])<=80;
  })!==false;
}
async function vehicleRoutingRequest(request,timeout,purpose=''){
  const settings=typeof window!=='undefined'?window.RahyarRoutingSettings:null;
  if(settings?.getProvider?.()==='tomtom'){
    const body=JSON.stringify({...request,provider:'tomtom',...(avoidTollHighways()?{avoidTolls:true}:{})});
    const credential=settings.getTomTomKey?.();
    const account=tomtomCacheStorageKey();
    if(tomtomCacheAccount!==account){tomtomRouteCache.clear();tomtomCacheAccount=account;tomtomCacheCredential=undefined;}
    if(credential!==tomtomCacheCredential){
      if(tomtomCacheCredential!==undefined)clearTomTomRouteCache();
      tomtomCacheCredential=credential;
    }
    const offRoute=typeof guidanceOffRoute!=='undefined'&&guidanceOffRoute;
    const safetyCheck=purpose==='corridor-safety';
    const cacheable=!!credential;
    const rounded=value=>Math.round(value*1000)/1000;
    const cacheKey=safetyCheck?'corridor:'+body:offRoute?body:JSON.stringify({...JSON.parse(body),locations:request.locations.map((point,index)=>
      index===0||index===request.locations.length-1?{...point,lat:rounded(point.lat),lon:rounded(point.lon)}:point)});
    // Direction, in-between stops, truck profile, exclusions and toll preference remain exact.
    const cached=cacheable&&tomtomRouteCache.get(cacheKey);
    if(cached&&cached.until>Date.now()&&(!offRoute||cached.until===Infinity)){
      const data=await cached.pending;
      if(cachedRoutesMatchEndpoints(data,request)&&(!data.rahProviderFallback||tomTomQuotaPaused(credential,account)))return structuredClone(data);
    }

    if(cacheable&&!offRoute&&!safetyCheck){
      const saved=readTomTomRoutes(account).find(row=>row.key===cacheKey);
      if(saved&&cachedRoutesMatchEndpoints(saved.data,request))return structuredClone(saved.data);
    }
    const pending=requestTomTomWithQuota(settings,credential,account,request,timeout,purpose||(offRoute?'off-route':'route'),body);
    if(!cacheable)return pending;
    const entry={until:Infinity,pending};
    tomtomRouteCache.set(cacheKey,entry);
    if(tomtomRouteCache.size>24)tomtomRouteCache.delete(tomtomRouteCache.keys().next().value);
    try{
      const data=await pending;
      if(tomtomRouteCache.get(cacheKey)===entry){
        if(offRoute)tomtomRouteCache.delete(cacheKey);
        else {
          entry.until=Date.now()+(!safetyCheck&&!data.rahProviderFallback&&data.routes?.length?tomtomRouteTTL:60000);
          if(!safetyCheck&&!data.rahProviderFallback)storeTomTomRoute(account,cacheKey,entry.until,data);
        }
      }
      return structuredClone(data);
    }catch(error){
      if(tomtomRouteCache.get(cacheKey)===entry)tomtomRouteCache.delete(cacheKey);
      throw error;
    }
  }
  return valhallaRoutingRequest(request,timeout,purpose);
}
async function valhallaRoutingRequest(request,timeout,purpose,builtIn=false){
  const endpoint=!builtIn&&typeof window!=='undefined'?window.RahyarRoutingSettings?.getEndpoint?.():null;
  if(endpoint&&endpoint!=='https://valhalla1.openstreetmap.de/route')return getJSON(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)},timeout??32000);
  // Same-origin gateway avoids client CORS/preflight and URL-size dependencies.
  // Retain the direct provider for static legacy hosting without Functions.
  if(typeof window!=='undefined'&&typeof document!=='undefined'){
    try{return await getJSON('/api/route',{method:'POST',headers:{'Content-Type':'application/json',...(purpose==='local-corridor'?{'X-Rahyar-Request-Purpose':purpose}:{})},body:JSON.stringify(request)},timeout??32000);}
    catch(error){if(![404,405].includes(error.status))throw error;}
  }
  const url='https://valhalla1.openstreetmap.de/route?json='+encodeURIComponent(JSON.stringify(request));
  return getJSON(url,{headers:{'X-Client-Id':location.hostname}},timeout);
}

async function fetchVehicleRoutes(points, alternatives, timeout, heading, {canadaOnly = false, through = false, segmenting = false,reserveExtra=null,localWindow=false,corridorProbe=null,requestPurpose=''} = {}) {
  const vehicle = activeRouteVehicle;
  if (vehicle === 'truck' && !activeTruckProfile) throw new Error('Truck profile is required');
  const costingOptions = vehicle === 'truck' ? {
    ...activeTruckProfile,
    use_truck_route: 1.0,
    hgv_no_access_penalty: 43200,
  } : {};
  if(avoidTollHighways())costingOptions.use_tolls=0;
  if (canadaOnly) costingOptions.country_crossing_penalty = 43200;
  const request = {
    locations: points.map(([lon, lat]) => ({lon, lat})),
    costing: vehicle,
    costing_options: {[vehicle]: costingOptions},
    format: 'osrm',
    shape_format: 'geojson',
    alternates: points.length === 2 ? alternatives : 0,
  };
  const avoids=typeof window!=='undefined'?window.RahyarMapPlaces?.avoids?.(vehicle):null;
  const exclusions=(avoids||[]).filter(place=>place.coord?.length===2&&place.coord.every(Number.isFinite))
    .slice(0,12).map(({coord:[lon,lat]})=>({lon,lat}));
  if(exclusions.length)request.exclude_locations=exclusions;
  if (through) {
    for (const waypoint of request.locations.slice(1, -1)) waypoint.type = 'through';
  }
  if(corridorProbe){for(const location of request.locations.slice(1,-1)){location.radius=5000;location.search_cutoff=15000;location.search_filter={min_road_class:'trunk',max_road_class:'motorway',exclude_restricted:true,exclude_ramp:true};location.heading=corridorProbe.bearing;location.heading_tolerance=45;}}
  if (Number.isFinite(heading) && heading >= 0 && heading < 360) {
    request.locations[0].heading = Math.round(heading) % 360;
    request.locations[0].heading_tolerance = 45;
  }
  const canSplit=typeof requestSegmentedVehicleRoute==='function'&&typeof hav==='function';
  const longCorridor=canSplit&&through&&!segmenting&&hav(points[0],points.at(-1))>900000;
  let result;
  try { result = await vehicleRoutingRequest(request,timeout,requestPurpose); }
  catch(error) {
    if(longCorridor&&(error.code==='InvalidValue'||error.status===400&&!error.code))return segmentedVehicleRoutes(points,timeout,heading,canadaOnly,alternatives);
    if(requestPurpose!=='optional-route'&&!segmenting&&canSplit&&(error.code==='DistanceExceeded'||error.errorCode===154||((error.name==='TimeoutError'||error.name==='TypeError'||error.status>=500)&&points.some((p,i)=>i>0&&hav(points[i-1],p)>150000))))return segmentedVehicleRoutes(points,timeout,heading,canadaOnly,alternatives);
    throw error;
  }
  if(longCorridor&&result.code==='InvalidValue')return segmentedVehicleRoutes(points,timeout,heading,canadaOnly,alternatives);
  if (result.code !== 'Ok') return [];
  const valid=(result.routes || []).filter(route =>
    Number.isFinite(route.distance) && Number.isFinite(route.duration) &&
    route.geometry?.coordinates?.length >= 2 && route.legs?.some(leg => leg.steps?.length)
  ).slice(0, 6);
  if(result.rahProviderFallback)for(const route of valid){route.provider='valhalla';route.providerFallback=result.providerFallbackReason||'TomTom quota';}
  if(requestPurpose!=='optional-route'&&typeof window!=='undefined'&&result.provider!=='tomtom'&&!result.rahProviderFallback&&points.length===2&&alternatives>0&&valid.length&&valid.length<3&&(!segmenting||valid.length===1||localWindow))return diversifyVehicleRoutes(request,valid,r=>vehicleRoutingRequest(r,Math.min(timeout??10000,10000),requestPurpose),reserveExtra,canadaOnly);
  return valid;
}


function truckRouteErrorMessage(error) {
  if(typeof window!=='undefined'&&window.RahyarRoutingSettings?.getProvider?.()==='tomtom'&&error.message)return error.message;
  if (error.code === 'RouteRegionMismatch') return 'Choose a destination in your routing region: Canada and U.S., or UK and Europe.';
  if (error.code === 'RouteCountryUnavailable') return 'Could not verify the country of the start or destination. Check your location and retry.';
  if (error.code === 'CanadaOnlyWaypoint') return 'This trip must stay in Canada. Choose a stop in Canada, or retry once your GPS location is in Canada.';
  if (error.code === 'CanadaOnlyRouteUnavailable') return 'No ' + vehicleLabel(activeRouteVehicle) + ' route was found that stays in Canada. Try a Canadian waypoint.';
  if (error.code === 'SegmentBudgetExceeded') return 'Long-route calculation reached its request budget. Your previous route is preserved. Retry or select a waypoint.';
  if (['SegmentNoRoute','DisconnectedSegments'].includes(error.code)) return 'Could not connect all sections with your vehicle restrictions. Your previous route is preserved. Try another corridor or waypoint.';
  if (error.code === 'DistanceExceeded' || error.errorCode === 154) {
    return 'The routing provider could not complete a section after automatic splitting. Your current route is retained; retry or check the routing provider in settings.';
  }
  if (error.status === 429) return 'The routing service is busy. Wait briefly and retry.';
  if (error.name === 'TimeoutError') return 'The routing service timed out. Retry the route.';
  if (error.status >= 500 || error.name === 'TypeError') return 'The routing service could not be reached. Your previous route is kept. Try again shortly.';
  return 'No ' + vehicleLabel(activeRouteVehicle) + ' route was returned. Try another destination or waypoint.';
}

// Bounded generic edge diversification. Every option is returned by the same vehicle router;
// automatic exclusions are search constraints, never official road-closure reports.
async function diversifyVehicleRoutes(request,initial,requester,reserveExtra=null,canadaOnly=false){
 const routes=[...initial],exclusions=[...(request.exclude_locations||[])];let attempts=0;
 const signature=r=>JSON.stringify(r.geometry.coordinates),seen=new Set(routes.map(signature));
 const corridorPoints=route=>{const line=route.geometry.coordinates,lengths=[0];for(let i=1;i<line.length;i++)lengths.push(lengths.at(-1)+hav(line[i-1],line[i]));return [.35,.5,.65].map(f=>line[Math.max(1,lengths.findIndex(d=>d>=lengths.at(-1)*f))]);};
 while(routes.length<3&&attempts<2&&exclusions.length<12){
  const points=corridorPoints(routes[Math.min(attempts,routes.length-1)]).filter(point=>point&&!exclusions.some(p=>hav([p.lon,p.lat],point)<100));attempts++;
  if(!points.length||reserveExtra&&!reserveExtra())break;
  for(const point of points){if(exclusions.length===12)break;if(!exclusions.some(p=>hav([p.lon,p.lat],point)<100))exclusions.push({lon:point[0],lat:point[1]});}
  try{const result=await requester({...request,costing_options:{...request.costing_options,[request.costing]:{...request.costing_options[request.costing],use_highways:1}},exclude_locations:[...exclusions]});if(result.code!=='Ok')continue;
   for(const route of result.routes||[]){if(!Number.isFinite(route.distance)||!Number.isFinite(route.duration)||!route.geometry?.coordinates||route.geometry.coordinates.length<2||!route.legs?.some(l=>l.steps?.length)||canadaOnly&&routeEntersUnitedStates(route))continue;const id=signature(route);if(seen.has(id))continue;
    const memory=typeof window!=='undefined'?window.RahyarRouteMemory:null;if(memory&&!(typeof distinctUrbanApproach==='function'&&distinctUrbanApproach(route,routes[0]))&&!memory.different(route,routes[0])&&!memory.different(routes[0],route))continue;
    seen.add(id);routes.push(route);if(routes.length===3)break;
   }
  }catch(error){if(error.name==='AbortError')throw error;if(error.status===429)break;/* Preserve genuine existing routes on optional lookup failure. */}
 }
 return routes.slice(0,3);
}
