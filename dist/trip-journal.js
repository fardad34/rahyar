'use strict';
// Append-only local journey history, explicit sharing and opt-in owner/admin diagnostics.
(() => {
 const M=window.RahyarTripModel,key='rahyar.journal.active',syncKey='rahyar.journal.sync';let build='unknown',active=null,pendingRoute=null,restorePromise=Promise.resolve(),dirty=false,syncing=false,admin=false,loaded=false;
 const id=()=>crypto.randomUUID(),el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined){e.dataset.rahyarText='';e.dataset.originalLabel=text;e.textContent=window.rahyarText?.(text)||text;}return e;};
 const transaction=createTripDatabase('rahyar.journal.v1',2,'trips',request=>{
    const store=request.result.objectStoreNames.contains('trips')?request.transaction.objectStore('trips'):request.result.createObjectStore('trips',{keyPath:'id'});
    if(!store.indexNames.contains('date'))store.createIndex('date','startedAt');
    if(!store.indexNames.contains('pending'))store.createIndex('pending','syncPending');
    const cursor=store.openCursor();
    cursor.onsuccess=()=>{const c=cursor.result;if(c){const v=c.value;v.syncPending=v.dirtyCloud&&v.status!=='active'?1:0;c.update(v);c.continue();}};
   });
 const deletingTrips=new Set(),backupKey='rahyar.journal.backup.v1';
 let backup=new Map();
 try{backup=new Map(JSON.parse(localStorage.getItem(backupKey)||'[]').filter(([,trip])=>M.validReport(trip)));}catch{}
 function saveBackup(){
  localStorage.setItem(backupKey,JSON.stringify([...backup].slice(-4)));
 }
 function compactTrip(trip){
  const thin=(list,limit)=>list.length<=limit?list:list.filter((p,i)=>
   i%Math.ceil(list.length/limit)===0||i===list.length-1||p.gap||list[i+1]?.gap);
  return {...trip,trace:thin(trip.trace,1600),planned:thin(trip.planned,500),
   latestPlanned:undefined,routeChanges:trip.routeChanges.slice(-60)};
 }
 async function store(trip){
  if(deletingTrips.has(trip.id))return;
  trip.syncPending=trip.dirtyCloud&&trip.status!=='active'?1:0;
  try{
   await transaction('readwrite',table=>table.put(trip));
   if(backup.delete(trip.id))try{saveBackup();}catch{}
  }catch{
   backup.delete(trip.id);backup.set(trip.id,compactTrip(trip));
   try{saveBackup();}catch{status('Trip held in memory. Device storage could not save it.');}
  }
 }
 async function all(){
  let rows=[];
  try{rows=await transaction('readonly',table=>table.index('date').getAll());}
  catch{status(backup.size?'Showing locally recovered trip reports.':'Trip storage is temporarily unavailable.');}
  const merged=new Map(rows.map(trip=>[trip.id,trip]));
  for(const [id,trip] of backup)merged.set(id,trip);
  return [...merged.values()].sort((a,b)=>b.startedAt.localeCompare(a.startedAt));
 }
 async function pendingReports(){
  let rows=[];
  try{rows=await transaction('readonly',table=>table.index('pending').getAll(1));}catch{}
  const pending=new Map(rows.map(trip=>[trip.id,trip]));
  for(const [id,trip] of backup){
   if(trip.syncPending===1)pending.set(id,trip);
   else pending.delete(id);
  }
  return [...pending.values()];
 }
 let writes=Promise.resolve();
 async function checkpoint(){
  if(!active||!dirty)return writes;
  const value=structuredClone(active);
  dirty=false;
  try{localStorage.setItem(key,value.id);}catch{}
  writes=writes.catch(()=>{}).then(()=>store(value));
  return writes;
 }
 function status(text){const detail=$('trip-journal-detail');const e=detail?.open?$('journal-detail-status'):$('journal-status');if(e)e.textContent=text;}
 async function visibleTrips(){const u=window.RahyarCloud?.user?.id||null;return (await all()).filter(t=>(t.ownerId||null)===u);}
 function client(){return window.RahyarCloud?.client();}
 async function role(){const c=client(),u=window.RahyarCloud?.user;if(!c||!u)return false;const r=await c.rpc('rahyar_claim_admin');admin=r.data===true;return admin;}
 const feedbackInterval=30*60000;
 function feedback(reason,state={}){
  if(!active||active.status!=='active')return;
  active.feedback=[...(active.feedback||[]),{at:new Date().toISOString(),reason,...state}].slice(-100);
  dirty=true;
 }
 function sampleFeedback(){
  if(!active||active.status!=='active'||Date.now()-(active.feedbackSampledAt||0)<feedbackInterval)return;
  active.feedbackSampledAt=Date.now();
  feedback('Connection and map status',window.RahyarNetworkGaps?.mapState?.());
 }
 async function sync(){
  const c=client(),userId=window.RahyarCloud?.user?.id;
  if(syncing||!navigator.onLine||!userId||!c)return;syncing=true;
  try{
   const enrollment=await c.rpc('rahyar_automatic_trip_diagnostics');
   if(window.RahyarCloud?.user?.id!==userId)return;
   if(enrollment.error){status('Report sync is waiting for the account service. It will retry.');return;}
   const automatic=enrollment.data===true;
   const live=active;
   if(live?.status==='active'&&live.ownerId===userId&&Date.now()-(live.feedbackSentAt||0)>=feedbackInterval){
    sampleFeedback();
    const data={version:1,id:live.id,appCommit:live.appCommit,technical:true,routeOptions:live.routeOptions||null,routeChanges:[...(live.feedback||[]),...(live.routeChanges||[]).slice(-20).map(({at,reason,decision,provider,distance,duration})=>({at,reason,decision,provider,distance,duration}))].sort((a,b)=>a.at.localeCompare(b.at))};
    const {error}=await c.from('rahyar_trip_journals').upsert({id:live.id,user_id:userId,
     started_at:live.startedAt,ended_at:null,status:'active',debug_consent:automatic||live.debugConsent===true,data,updated_at:new Date().toISOString()});
    if(!error&&active===live&&live.status==='active'){
     live.feedbackSentAt=Date.now();dirty=true;void checkpoint();
    }
   }
   const rows=await pendingReports();
   for(const t of rows.filter(t=>t.status!=='active'&&t.dirtyCloud&&t.ownerId===userId&&!deletingTrips.has(t.id))){
   if(window.RahyarCloud?.user?.id!==userId)return;
   let data=M.shareSnapshot(t);
   if(new Blob([JSON.stringify(data)]).size>2200000)data=M.shareSnapshot(compactTrip(t));
   const {error}=await c.from('rahyar_trip_journals').upsert({id:t.id,user_id:userId,started_at:t.startedAt,ended_at:t.endedAt,status:t.status,debug_consent:automatic||t.debugConsent===true,data,updated_at:new Date().toISOString()});
   if(error){status('Server sync pending: '+error.message);if(error.code==='23514')continue;break;}t.dirtyCloud=false;await store(t);status(automatic?'Test trip report sent automatically to the private debug inbox.':'Report synchronized privately.');
  }}finally{syncing=false;}
 }
 async function pull(offset=0,limit=25,from='',to=''){
  const u=window.RahyarCloud?.user;if(!u||!navigator.onLine)return 0;let query=client().from('rahyar_trip_journals').select('data,debug_consent').eq('user_id',u.id).order('started_at',{ascending:false}).range(offset,offset+limit-1);if(from)query=query.gte('started_at',new Date(from+'T00:00:00').toISOString());if(to)query=query.lte('started_at',new Date(to+'T23:59:59').toISOString());const {data,error}=await query;if(error){status('Cloud history unavailable; showing device records.');return 0;}const unsynced=new Set((await pendingReports()).map(trip=>trip.id));if(window.RahyarCloud?.user?.id!==u.id)return 0;for(const row of data){if(M.validReport(row.data)&&row.data.id!==active?.id&&!unsynced.has(row.data.id))await store({...row.data,ownerId:u.id,dirtyCloud:false,debugConsent:row.debug_consent});}return data.length;
 }
 async function exportable(){if(window.RahyarCloud?.user){let offset=0;while(await pull(offset,100)===100)offset+=100;}return visibleTrips();}
 async function begin(origin,token=session){
  await restorePromise;if(token!==session)return;if(active&&window.RahyarCloud?.user?.id&&active.ownerId!==window.RahyarCloud.user.id)await finish(false);if(active?.status==='active'&&active.destination.coord.join(',')!==dest.coord.join(','))await finish(false);if(token!==session||active?.status==='active')return;
  const departure=tripDeparture?.place?.coord&&M.validPoint(tripDeparture.place.coord)?tripDeparture.place.coord:origin;const departureDate=new Date(tripDeparture?.time||Date.now());const startedAt=Number.isFinite(departureDate.getTime())?departureDate.toISOString():new Date().toISOString();const partialStart=M.meters(departure,origin)>300||Date.now()-new Date(startedAt).getTime()>60000;
  active={version:1,device:navigator.userAgent,screenSize:[innerWidth,innerHeight],partialStart,appCommit:build,ownerId:window.RahyarCloud?.user?.id||null,id:id(),startedAt,endedAt:null,status:'active',origin:{coord:[...departure],label:'GPS '+departure[1].toFixed(5)+', '+departure[0].toFixed(5)+' · address unavailable'},destination:structuredClone(dest),vehicle:activeRouteVehicle,profile:structuredClone(activeTruckProfile),planned:[],plannedMeters:0,actualMeters:0,trace:[],routeChanges:[],debugConsent:localStorage.getItem(M.consentKey(window.RahyarCloud?.user?.id))==='true',dirtyCloud:true};feedback('Trip started',window.RahyarNetworkGaps?.mapState?.());active.feedbackSampledAt=Date.now();await checkpoint();void sync().catch(()=>{});if(pendingRoute){routeSelected(pendingRoute);pendingRoute=null;}else if(coords.length>1){routeSelected({geometry:{coordinates:coords},distance:routeLength,duration:typeof timeAtDistance==='function'?timeAtDistance(routeLength):0},'restored active route');}
  const trip=active;if(!trip)return;findMapPinAddress(departure).then(address=>{if(address){trip.origin.label=address.label;dirty=true;checkpoint();}}).catch(()=>{});
 }
 function routeSelected(route,reason='provider'){if(!active||active.status!=='active'){pendingRoute=route;return;}const line=route.geometry?.coordinates;if(!line?.length)return;if(!active.planned.length){active.planned=structuredClone(line);active.plannedMeters=route.distance;}active.latestPlanned=structuredClone(line);if(pendingChoices){active.routeOptions=pendingChoices;pendingChoices=null;}active.routeChanges.push({at:new Date().toISOString(),reason,decision:route.preferenceReason||null,provider:route.provider||null,options:active.routeOptions||null,distance:route.distance,duration:route.duration,avoidedRoads:window.RahyarMapPlaces?.avoids?.(activeRouteVehicle)||[]});active.dirtyCloud=true;dirty=true;checkpoint();}
 let pendingChoices;
 function routeOptions(routes,index,heading){
  pendingChoices={heading:Number.isFinite(heading)?heading:null,avoidTolls:typeof avoidTollHighways==='function'&&avoidTollHighways(),selected:index,options:routes.map(route=>({provider:route.provider,providerFallback:route.providerFallback||null,distance:route.distance,duration:route.duration,preferred:route.preferred===true,road:route.highwayName||null,reason:route.preferenceReason||null,trafficDelay:Number.isFinite(route.trafficDelay)?route.trafficDelay:null}))};
  if(active?.status==='active'){active.routeOptions=pendingChoices;pendingChoices=null;dirty=true;active.dirtyCloud=true;}
 }
 function record(position){if(!active||active.status!=='active')return;const fix={coord:[position.coords.longitude,position.coords.latitude],time:position.timestamp||Date.now(),accuracy:position.coords.accuracy};if(M.appendFix(active,fix)){dirty=true;active.dirtyCloud=true;}}
 async function finish(completed){if(!active)return;const finishingTrip=active;feedback(completed?'Arrived':'Trip ended');active.status=completed?'completed':'cancelled';active.endedAt=new Date().toISOString();active.dirtyCloud=true;dirty=true;await checkpoint();if(active===finishingTrip)active=null;pendingRoute=null;try{localStorage.removeItem(key);}catch{}void sync().catch(()=>{});}
 function routeSVG(trip){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 680 300');svg.setAttribute('role','img');svg.setAttribute('aria-label','Suggested purple route and recorded orange GPS track; schematic map without a basemap');const paths=[{line:trip.planned,color:'#8e44df'},...trip.trace.reduce((groups,p)=>{if(p.gap||!groups.length)groups.push({line:[],color:'#e67e22'});groups.at(-1).line.push(p.coord);return groups;},[])],points=paths.flatMap(p=>p.line||[]).filter(M.validPoint);if(!points.length)return svg;const bounds=points.reduce((b,p)=>[Math.min(b[0],p[0]),Math.max(b[1],p[0]),Math.min(b[2],p[1]),Math.max(b[3],p[1])],[180,-180,90,-90]);const [minX,maxX,minY,maxY]=bounds;for(const {line,color}of paths){const poly=document.createElementNS(svg.namespaceURI,'polyline');poly.setAttribute('points',(line||[]).filter(M.validPoint).map(p=>(20+(p[0]-minX)/Math.max(.00001,maxX-minX)*640).toFixed(1)+','+(280-(p[1]-minY)/Math.max(.00001,maxY-minY)*260).toFixed(1)).join(' '));poly.setAttribute('fill','none');poly.setAttribute('stroke',color);poly.setAttribute('stroke-width','4');svg.append(poly);}return svg;}
 function showOnMap(trip){
  $('trip-journal-dialog').close();const oldFollow=cockpitMapFollow;cockpitMapFollow=false;
  const traces=trip.trace.reduce((groups,p)=>{if(p.gap||!groups.length)groups.push([]);groups.at(-1).push(p.coord);return groups;},[]);const geo={type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'LineString',coordinates:trip.planned},properties:{color:'#9f60ed'}},...traces.map(line=>({type:'Feature',geometry:{type:'LineString',coordinates:line},properties:{color:'#f29432'}}))].filter(f=>f.geometry.coordinates.length>1)};
  const close=button('Close report map · resume live view',()=>{if(navigationMap?.getLayer('journal-lines'))navigationMap.removeLayer('journal-lines');if(navigationMap?.getSource('journal-map'))navigationMap.removeSource('journal-map');if(navigationMap?.getLayer('journey-line'))navigationMap.setPaintProperty('journey-line','line-opacity',1);cockpitMapFollow=oldFollow;if(lastPos)recenterOnVehicle();close.remove();});close.id='close-journal-map';close.className='route-map-label';close.style.cssText='position:fixed;top:80px;left:50%;transform:translateX(-50%);z-index:12';$('nav-shell').append(close);
  if(navigationReady){if(navigationMap.getSource('journal-map'))navigationMap.getSource('journal-map').setData(geo);else{navigationMap.addSource('journal-map',{type:'geojson',data:geo});navigationMap.addLayer({id:'journal-lines',type:'line',source:'journal-map',paint:{'line-color':['get','color'],'line-width':6}});}if(navigationMap.getLayer('journey-line'))navigationMap.setPaintProperty('journey-line','line-opacity',.15);const points=geo.features.flatMap(f=>f.geometry.coordinates);if(points.length){const bounds=new maplibregl.LngLatBounds(points[0],points[0]);points.forEach(p=>bounds.extend(p));navigationMap.fitBounds(bounds,{padding:70,pitch:0,duration:300});}}
  else{const group=L.featureGroup(geo.features.map(f=>L.polyline(f.geometry.coordinates.map(p=>[p[1],p[0]]),{color:f.properties.color,weight:6}))).addTo(map);map.fitBounds(group.getBounds());close.addEventListener('click',()=>group.remove());}
 }
 function title(trip){return (trip.origin.label||'Origin')+' → '+(trip.destination.addressLabel||trip.destination.name);}
 function download(name,value){const a=el('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));a.download=name;$('nav-shell').append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
 async function printTrips(rows){
  const frame=el('iframe');frame.title='Printable trip reports';frame.style.cssText='position:fixed;width:1px;height:1px;left:-9999px';
  $('nav-shell').append(frame);
  const doc=frame.contentDocument;
  doc.open();
  doc.write('<!doctype html><html><head><title>Rahyar trip reports</title><style>body{font:14px sans-serif;margin:24px}article:not(:last-child){break-after:page}svg{width:100%;max-height:330px}h2{font-size:18px}p{overflow-wrap:anywhere}</style></head><body></body></html>');
  doc.close();
  for(const trip of rows){
   const article=doc.createElement('article');
   article.append(el('h2',title(trip)),doc.importNode(routeSVG(trip),true),
    el('p','Purple: planned route · Orange: recorded GPS track'),
    ...tripFacts(trip).map(([label,value])=>el('p',label+' — '+value)));
   doc.body.append(article);
  }
  frame.contentWindow.focus();frame.contentWindow.print();setTimeout(()=>frame.remove(),60000);
 }
 function button(text,action){const b=el('button',text);b.type='button';b.className='secondary';b.onclick=()=>{try{const result=action();result?.catch?.(e=>status(e.message));}catch(e){status(e.message);}};return b;}
 async function createShare(trip){
  if(!window.RahyarCloud?.user){status('Sign in and verify your email, then save a phone number before sharing.');return;}
  const c=client(),token=id();const payload=Array.isArray(trip)?{version:1,collection:true,trips:trip.map(M.shareSnapshot)}:M.shareSnapshot(trip);if(new Blob([JSON.stringify(payload)]).size>3000000){status('This collection exceeds the per-link storage limit. Export all JSON/PDF or share trips separately.');return;}const {error}=await c.from('rahyar_trip_shares').insert({id:token,payload});if(error){status('Cannot share: '+error.message);return;}
  const url=new URL(location.origin+location.pathname);url.hash='trip='+token;
  if(navigator.share)try{await navigator.share({title:'Rahyar trip',url:url.href});return;}catch{}
  try{await navigator.clipboard.writeText(url.href);status('Share link copied. Recipient must register and verify email/save phone.');}catch{status(url.href);}
 }
 function tripFacts(trip){
  const date=value=>value?new Date(value).toLocaleString():'—';
  const elapsed=Math.max(0,Math.floor(((trip.endedAt?Date.parse(trip.endedAt):Date.now())-Date.parse(trip.startedAt))/60000));
  return [
   ['Departure',date(trip.startedAt)],['Origin',trip.origin.label||trip.origin.coord.join(', ')],
   ['Arrival',date(trip.status==='completed'?trip.endedAt:null)],['Destination',trip.destination.addressLabel||trip.destination.name],
   ['Distance driven',(trip.actualMeters/1000).toFixed(1)+' km / '+(trip.actualMeters/1609.344).toFixed(1)+' mi'],['Elapsed time',Math.floor(elapsed/60)+' h '+elapsed%60+' min'],
   ['Trip status',({completed:'Completed',cancelled:'Incomplete · stopped',active:'In progress'})[trip.status]],
   ...(trip.status==='cancelled'?[['Stopped',date(trip.endedAt)]]:[])
  ];
 }
 async function prepareTripPDF(trip){
  const {makeTripPDF}=await import('./vendor/rahyar-trip-pdf.js');
  const canvas=document.createElement('canvas');canvas.width=960;canvas.height=1090;
  const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
  const mapImage=new Image();
  const svg=new XMLSerializer().serializeToString(routeSVG(trip));
  const imageURL=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  try{
   mapImage.src=imageURL;await mapImage.decode();context.drawImage(mapImage,32,95,896,396);
  }finally{URL.revokeObjectURL(imageURL);}
  context.fillStyle='#172736';context.font='bold 36px sans-serif';context.fillText('Rahyar · Trip report',40,64);
  context.font='22px sans-serif';context.fillText('Purple: planned route    Orange: recorded GPS track',40,530);
  let y=592;
  for(const [label,value] of tripFacts(trip)){
   context.font='bold 21px sans-serif';context.fillText(label,40,y);
   context.font='23px sans-serif';context.fillText(value,250,y,668);
   y+=55;
  }
  return new File([makeTripPDF(canvas)],'rahyar-trip-'+trip.id+'.pdf',{type:'application/pdf'});
 }
 function showDetails(trip){
  const detail=$('trip-journal-detail');
  const card=el('article');card.className='journal-card';
  const facts=el('dl');facts.className='journal-facts';
  for(const [label,value] of tripFacts(trip))facts.append(el('dt',label),el('dd',value));
  const feedback=el('p');feedback.id='journal-detail-status';feedback.setAttribute('role','status');
  const sharePDF=button('Share PDF',()=>{});
  sharePDF.onclick=async()=>{
   if(!sharePDF.file){
    sharePDF.disabled=true;sharePDF.textContent='Preparing PDF…';
    try{sharePDF.file=await prepareTripPDF(trip);sharePDF.textContent='Share prepared PDF';}
    catch{feedback.textContent='Could not prepare the PDF. Try Print / Save PDF.';sharePDF.textContent='Share PDF';}
    finally{sharePDF.disabled=false;}
    return;
   }
   const file=sharePDF.file;
   if(navigator.canShare?.({files:[file]})){
    try{await navigator.share({title:'Rahyar trip report',files:[file]});return;}
    catch(error){if(error.name==='AbortError')return;}
   }
   const url=URL.createObjectURL(file),link=el('a');link.href=url;link.download=file.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
  };
  card.append(el('h2',title(trip)),routeSVG(trip),el('p','Purple: planned route · Orange: recorded GPS track'),facts,
   button('View both routes on live map',()=>{detail.close();showOnMap(trip);}),
   button('Print / Save PDF',()=>printTrips([trip])),sharePDF,
   button('Share as a suggested Rahyar route',()=>createShare(trip)),
   button('JSON / developer export',()=>download('rahyar-trip-'+trip.id+'.json',M.shareSnapshot(trip))),feedback);
  const diagnostics=el('details');diagnostics.append(el('summary','Diagnostics'));
  diagnostics.append(button('Send this report for debugging',async()=>{
   if(!window.RahyarCloud?.user){status('Sign in first. Your local report is preserved.');return;}
   if(!confirm('Share this report and its exact locations with the administrator for debugging?'))return;
   trip.debugConsent=true;trip.dirtyCloud=true;await store(trip);status('Debug report queued; synchronizing…');await sync();
  }));
  card.append(diagnostics);
  detail.replaceChildren(button('Close report',()=>detail.close()),card);
  if(!detail.open)detail.showModal();
 }
 function tripRow(trip,index){
  const row=el('div');row.className='journal-row';
  const time=el('time',new Date(trip.startedAt).toLocaleString());time.dateTime=trip.startedAt;
  const control=button('Show',()=>showDetails(trip));
  const actions=el('div');actions.className='journal-row-actions';actions.append(control);
  if(trip.status!=='active')actions.append(button('Delete',async()=>{
   if(!confirm('Delete the recorded trip to '+trip.destination.name+'?'))return;
   if(syncing||deletingTrips.has(trip.id)){status('Reports are updating. Try again in a moment.');return;}
   deletingTrips.add(trip.id);
   try{
    if(trip.ownerId){
     const user=window.RahyarCloud?.user;
     if(!navigator.onLine||user?.id!==trip.ownerId)throw Error('Connect and sign in to delete this synchronized trip.');
     const {error}=await client().from('rahyar_trip_journals').delete().eq('id',trip.id).eq('user_id',user.id);
     if(error)throw error;
    }
    await transaction('readwrite',table=>table.delete(trip.id));
    if(backup.delete(trip.id))saveBackup();
    await show();status('Trip deleted.');
   }catch(error){status(error.message);}
   finally{deletingTrips.delete(trip.id);}
  }));
  control.setAttribute('aria-label','Show trip '+(index+1)+' to '+trip.destination.name);
  row.append(el('span',String(index+1)),time,el('strong',trip.destination.addressLabel||trip.destination.name),actions);
  return row;
 }
 let listRevision=0;
 async function show(page=0){
  const revision=++listRevision;
  const dialog=$('trip-journal-dialog');if(!dialog.open)dialog.showModal();
  const list=$('journal-list');list.replaceChildren(el('p','Loading trips…'));
  const from=$('journal-from').value,to=$('journal-to').value;
  const pageSize=25;
  const showLocal=async()=>{
   const rows=(await visibleTrips()).filter(t=>{
    const date=new Date(t.startedAt);
    const after=!from||date>=new Date(from+'T00:00:00');
    const before=!to||date<new Date(to+'T23:59:59.999');
    return after&&before;
   });
   if(revision!==listRevision||!dialog.open)return;
   const offset=page*pageSize;
   list.replaceChildren(...rows.slice(offset,offset+pageSize).map((trip,i)=>tripRow(trip,offset+i)));
   if(page)list.append(button('Previous 25',()=>show(page-1)));
   if(rows.length>offset+pageSize||cloudCount===pageSize)list.append(button('Next 25',()=>show(page+1)));
   if(!rows.length)list.append(el('p','No recorded trips for these dates.'));
  };
  let cloudCount=0;
  await checkpoint();
  await showLocal().catch(error=>status(error.message));
  try{cloudCount=await pull(page*pageSize,pageSize,from,to);if(cloudCount)await showLocal();}
  catch{status('Cloud history unavailable. Saved device trips remain available.');}
 }
 async function shared(){const match=location.hash.match(/^#trip=([a-f0-9-]{36})$/i);if(!match)return;const c=client(),u=window.RahyarCloud?.user;if(!c||!u){status('Sign in to open this shared trip.');return;}
  const {data}=await c.auth.getSession();const response=await fetch('/api/shared-trip?id='+match[1],{headers:{Authorization:'Bearer '+data.session.access_token}});const rows=await response.json();if(!response.ok||!rows.length){status('Shared trip unavailable. Verify email and save your phone, or ask the owner for an active link.');return;}if(rows[0].payload.collection){if(!Array.isArray(rows[0].payload.trips)||!rows[0].payload.trips.every(M.validReport)){status('Invalid shared report collection.');return;}const d=$('trip-journal-dialog');if(!d.open)d.showModal();const list=$('journal-list');list.replaceChildren(el('h3','Shared trip collection'));for(const t of rows[0].payload.trips||[]){const card=el('article');card.append(el('h3',title(t)),routeSVG(t),button('Navigate to destination',()=>{if(watch!==null&&!confirm('Replace active destination?'))return;d.close();setSearchedDestination(t.destination,true);}));list.append(card);}return;}localStorage.removeItem('rahyar.pendingSharedTrip');const trip=rows[0].payload;if(!M.validReport(trip)){status('Shared report format is not supported.');return;}const place={...trip.destination,coord:trip.destination.coord};const d=$('trip-journal-dialog');if(!d.open)d.showModal();
  const line=trip.planned.length>3?trip.planned:trip.trace.map(fix=>fix.coord);
  const points=[.25,.5,.75].map(f=>line[Math.floor((line.length-1)*f)]).filter(point=>point&&hav(point,place.coord)>5000);
  $('journal-list').replaceChildren(el('h3',title(trip)),routeSVG(trip),
   button('Use as a suggested route',()=>{
    if(!confirm('Recalculate the suggested corridor using your current vehicle and routing data?'))return;
    d.close();setSearchedDestination(place,true,points);
   }));
 }
 async function testerDiagnostics(){
  if(!window.RahyarCloud?.isAdmin)return;
  const dialog=el('dialog');dialog.className='nav-feature-dialog';
  const output=el('div','Loading tester reports…');output.setAttribute('role','status');
  dialog.append(el('h2','Tester diagnostics'),output,button('Close',()=>dialog.close()));
  document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
  const {data,error}=await client().rpc('rahyar_tester_diagnostics_summary');
  if(!dialog.open)return;
  if(error||!data){output.textContent='Tester reports are unavailable.';return;}
  output.replaceChildren(el('p',data.reporting_accounts+' of '+data.testers+' tester accounts sent '+data.reports+' reports.'));
  if(!data.latest){output.append(el('p','No tester reports have arrived.'));return;}
  output.append(el('p','Latest report · '+new Date(data.latest).toLocaleString()));
  for(const report of data.recent){
   const details=el('details');
   details.append(el('summary',new Date(report.at).toLocaleString()+' · '+report.status+' · '+report.gps_gaps+' GPS gaps'));
   details.append(el('p','Build · '+(report.build||'unknown')));
   for(const event of report.routing_events||[])details.append(el('p',(event.at?new Date(event.at).toLocaleTimeString()+' · ':'')+(event.reason||'Route change')));
   output.append(details);
  }
 }
 async function init(){if(loaded)return;loaded=true;fetch('/api/health').then(r=>r.json()).then(h=>{build=h.commit||'unknown';}).catch(()=>{});const dialog=el('dialog');dialog.id='trip-journal-dialog';dialog.className='nav-feature-dialog';const h=el('div');h.className='nav-dialog-heading';h.append(el('h2','Trip reports'),button('Close',()=>dialog.close()));dialog.append(h);const filters=el('div');filters.append(el('label','From '));const from=el('input');from.type='date';from.id='journal-from';filters.append(from,el('label',' To '));const to=el('input');to.type='date';to.id='journal-to';filters.append(to,button('Filter',()=>show()),button('Export all JSON',async()=>download('rahyar-all-trips.json',(await exportable()).map(M.shareSnapshot))),button('Print all / PDF',async()=>printTrips(await exportable())),button('Share all reports',async()=>createShare(await exportable())));dialog.append(filters,el('p','GPS tracks are recorded on this device. Signed-in trips sync privately to your account; enable the checkbox below only to share precise locations with the administrator for debugging.'));const consent=el('label');const box=el('input');box.type='checkbox';box.checked=localStorage.getItem(M.consentKey(window.RahyarCloud?.user?.id))==='true';box.onchange=()=>{localStorage.setItem(M.consentKey(window.RahyarCloud?.user?.id),String(box.checked));if(active){active.debugConsent=box.checked;dirty=true;checkpoint();}};consent.append(box,document.createTextNode(' Allow the administrator to inspect future/current uploaded reports for debugging, including exact locations. Other reports remain private.'));dialog.append(consent);const phone=el('input');phone.type='tel';phone.id='journal-phone';phone.placeholder='+16045551234';dialog.append(el('p','Save phone after verifying your email. No SMS service is enabled.'),phone,button('Save phone',async()=>{if(!window.RahyarCloud?.user){status('Sign in first.');return;}const {error}=await client().from('rahyar_trip_contacts').upsert({user_id:window.RahyarCloud.user.id,phone:phone.value.trim()});status(error?error.message:'Phone saved (not SMS verified).');}),button('Sync private reports',sync),button('Import my device guest reports',async()=>{const u=window.RahyarCloud?.user;if(!u){status('Sign in first.');return;}if(!confirm('Import this device’s guest journeys into your account? Continue only if these journeys are yours.'))return;for(const t of (await all()).filter(t=>!t.ownerId)){t.ownerId=u.id;t.dirtyCloud=true;await store(t);}await sync();await show();}),button('Revoke my shared links',async()=>{const u=window.RahyarCloud?.user;if(!u||!confirm('Revoke all your shared trip links? Your private reports remain saved.'))return;const {error}=await client().from('rahyar_trip_shares').update({revoked:true}).eq('user_id',u.id);status(error?error.message:'Shared links revoked.');}),button('Administrator debug inbox',async()=>{if(!await role()){status('Administrator access required.');return;}const {data,error}=await client().from('rahyar_trip_journals').select('data').eq('debug_consent',true).order('started_at',{ascending:false}).limit(50);if(error){status(error.message);return;}$('journal-list').replaceChildren(...data.filter(row=>M.validReport(row.data)||(row.data?.technical===true&&Array.isArray(row.data.routeChanges))).map(row=>{const card=el('article');if(row.data.technical){card.append(el('h3','Active trip · technical feedback'));const latest=row.data.routeChanges.at(-1);if(latest)card.append(el('p',latest.decision||latest.reason));}else card.append(el('h3',title(row.data)),routeSVG(row.data));card.append(button('Developer JSON',()=>download('rahyar-debug-'+row.data.id+'.json',row.data)));return card;}));status('Latest 50 opted-in reports. Export individual reports for developer review.');}),button('Open shared link',shared));const st=el('p');st.id='journal-status';st.setAttribute('role','status');const list=el('div');list.id='journal-list';const accountOptions=el('details');accountOptions.append(el('summary','Account and report tools'));
  for(const child of Array.from(dialog.children).slice(2))accountOptions.append(child);
  dialog.append(st,list,accountOptions);
  const detail=el('dialog');detail.id='trip-journal-detail';detail.className='nav-feature-dialog nav-fullscreen-dialog';
  document.body.append(dialog,detail);
  restorePromise=(async()=>{try{const activeId=localStorage.getItem(key);if(activeId){active=(await all()).find(t=>t.id===activeId&&t.status==='active')||null;}}catch(e){status(e.message);}})();await restorePromise;
  window.addEventListener('rahyar:account-reconnected',()=>sync().catch(e=>status(e.message)));
  setInterval(checkpoint,10000);setInterval(()=>{sampleFeedback();void checkpoint();sync().catch(e=>status(e.message));},60000);window.addEventListener('pagehide',()=>checkpoint());document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')checkpoint();else if($('trip-journal-dialog').open)show().catch(e=>status(e.message));});window.addEventListener('online',()=>sync().catch(e=>status(e.message)));window.addEventListener('hashchange',shared);window.rahyarApplyLanguage?.();document.addEventListener('rahyar:auth',()=>{box.checked=localStorage.getItem(M.consentKey(window.RahyarCloud?.user?.id))==='true';role().catch(()=>{});sync().catch(e=>status(e.message));const pending=localStorage.getItem('rahyar.pendingSharedTrip');if(pending&&!location.hash.startsWith('#trip='))location.hash='#trip='+pending;if(location.hash.startsWith('#trip='))shared().catch(e=>status(e.message));});if(location.hash.startsWith('#trip=')){const token=location.hash.slice(6);if(/^[a-f0-9-]{36}$/i.test(token))localStorage.setItem('rahyar.pendingSharedTrip',token);const prompt=()=>{dialog.showModal();status('Sign in or register with a verified email and save your phone to open this shared trip.');$('journal-list').replaceChildren(button('Sign in / register',()=>{dialog.close();$('open-account').click();}));};if(!document.body.classList.contains('notice-required'))prompt();else{const observe=new MutationObserver(()=>{if(!document.body.classList.contains('notice-required')){observe.disconnect();prompt();}});observe.observe(document.body,{attributes:true,attributeFilter:['class']});}}
 }
 let offeredId=null;
 async function offer(origin){
  if(!dest||!navigationReady||routeBusy)return;const candidate=(await visibleTrips()).find(t=>M.reusable(t,origin,dest.coord,activeRouteVehicle,activeTruckProfile));if(!candidate||offeredId===candidate.id)return;offeredId=candidate.id;
  const b=button('Previously driven corridor · recheck truck restrictions',async()=>{
   if(!confirm('Recalculate this previous corridor using your current truck dimensions and current provider restrictions?'))return;
   const points=[.25,.5,.75].map(f=>candidate.trace[Math.floor((candidate.trace.length-1)*f)].coord).filter(p=>hav(origin,p)>5000&&hav(dest.coord,p)>5000);const captured=session;
   try{const canadaOnly=regionAt(origin)?.country==='CA'&&(regionAt(dest.coord)?.country||dest.country)==='CA';const routes=await requestRoadRoutes([origin,...points,dest.coord],0,undefined,gpsTravelHeading,canadaOnly);if(captured!==session||!routes.length)return;pendingVia={name:'Previous driver corridor (revalidated)',points,memoryRoute:true};displayRouteChoices(routes,0);activateRoute(routes[0],pendingVia,lastPos||origin,session);marker.remove();}catch(error){message(truckRouteErrorMessage(error),true);}
  });b.className='route-map-label';const marker=new maplibregl.Marker({element:b,offset:[0,-75]}).setLngLat(origin).addTo(navigationMap);
 }
 async function preferredPoints(query){
  const memory=window.RahyarRouteMemory;
  if(!memory)return null;
  const cutoff=memory.cutoff();
  const recent=async()=>(await visibleTrips()).filter(trip=>Date.parse(trip.endedAt)>cutoff);
  let rows=await recent();
  if(!rows.some(trip=>M.learningTrace(trip,query).length)&&window.RahyarCloud?.user&&navigator.onLine){
   await Promise.race([pull(0,50).catch(()=>{}),new Promise(resolve=>setTimeout(resolve,400))]);
   rows=await recent();
  }
  const candidates=[];
  for(const trip of rows){
   if(candidates.length>=12)break;
   const coordinates=M.learningTrace(trip,query);
   if(coordinates.length<4)continue;
   const actual={geometry:{coordinates}};
   const planned=trip.planned.length>1?{geometry:{coordinates:trip.planned}}:null;
   const points=memory.anchors(actual,planned?[planned]:[],{preferDeviations:!!planned});
   if(points.length)candidates.push({points,trace:coordinates,changed:!!planned&&points.some(point=>memory.gap(point,trip.planned)>=120)});
  }
  // Actual GPS on a repeated detour is stronger evidence than points shared by both options.
  return memory.bestDrivenPreference(candidates);
 }
 async function cohortChoice(query,routes){
  if(!window.RahyarCloud?.user||routes.length<2||!navigator.onLine)return null;
  const sample=({geometry},section)=>{
   const line=geometry.coordinates,lengths=[0];
   for(let i=1;i<line.length;i++)lengths.push(lengths.at(-1)+hav(line[i-1],line[i]));
   return [.08,.24,.40,.56,.72,.88].map(f=>{
    const remaining=Math.min(14000,lengths.at(-1));
    const start=(lengths.at(-1)-remaining)*section;
    const at=start+f*remaining,i=lengths.findIndex(d=>d>=at);
    if(i<=0)return line[0];
    const ratio=(at-lengths[i-1])/Math.max(1,lengths[i]-lengths[i-1]);
    return line[i-1].map((x,j)=>x+(line[i][j]-x)*ratio);
   });
  };
  const options=routes.slice(0,6);
  const windows=new Map();
  const middle=options.map(route=>[.2,.4,.6,.8].map(fraction=>{
   const point=sample(route,fraction)[3];
   return options.reduce((score,other)=>other===route?score:Math.max(score,Math.min(8000,window.RahyarRouteMemory?.gap(point,other.geometry.coordinates)||0)),0);
  }));
  const divergence=[.2,.4,.6,.8].map((fraction,index)=>({fraction,score:Math.max(...middle.map(scores=>scores[index]))}));
  divergence.sort((a,b)=>b.score-a.score);
  for(const fraction of [0,divergence[0].fraction,1]){
   const points=options.map(route=>sample(route,fraction));
   const distinct=points.some((line,index)=>line.filter(point=>options.some((route,other)=>
    other!==index&&window.RahyarRouteMemory?.gap(point,route.geometry.coordinates)>220)).length>=2);
   if(distinct)windows.set(JSON.stringify(points),points);
  }
  const vote=async points=>{
   const response=await client().rpc('rahyar_cohort_route_choice',{...query,options:points});
   return !response.error&&Number.isInteger(response.data)&&routes[response.data]?response.data:null;
  };
  const matches=(await Promise.all([...windows.values()].map(vote))).filter(result=>result!==null);
  return new Set(matches).size===1?matches[0]:null;
 }

 window.RahyarJournal={feedback,testerDiagnostics,preferredPoints,cohortChoice,begin,routeSelected,routeOptions,record,finish,checkpoint,show:()=>show().catch(e=>status(e.message)),shared,all,role,offer,get active(){return active;}};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
