'use strict';
// Backgrounding a tab is not an End Trip action. Never clear route/storage on visibility changes.
(() => {
 const intentKey='rahyar.activeTripIntent',upgradeKey='rahyar.upgradeResume';
 const endedKey='rahyar.tripEndedAt',resumeKey='rahyar.liveTripResume.v1';
 const abandonAfter=30*60*1000;
 function readResume(){try{return JSON.parse(localStorage.getItem(resumeKey)||'null');}catch{return null;}}
 function writeResume(value){try{if(value)localStorage.setItem(resumeKey,JSON.stringify(value));else localStorage.removeItem(resumeKey);}catch{}}
 function currentResume(){
  const saved=readResume();
  return saved?.owner&&saved.owner===window.RahyarCloud?.user?.id&&saved.destination===dest?.coord?.join(',')?saved:null;
 }
 let farFixes=0,deviationRoute;
 window.rahyarObserveTripDeviation=(off,accuracy)=>{
  if(!intent||!document.hidden||isDemo||!Number.isFinite(accuracy)||accuracy>40)return;
  const saved=currentResume();if(!saved)return;
  if(off<100){
   farFixes=0;
   if(saved.abandonedSince&&deviationRoute===coords){delete saved.abandonedSince;writeResume(saved);}
  }else if(off>=1000&&++farFixes>=2&&!saved.abandonedSince){
   deviationRoute=coords;saved.abandonedSince=Date.now();writeResume(saved);
  }else if(off<1000)farFixes=0;
 };
 function pendingActiveTrip(snapshot){
  const saved=readResume(),owner=window.RahyarCloud?.user?.id;
  if(!owner||snapshot?.owner!==owner||saved?.owner!==owner||saved.destination!==snapshot.destination.coord.join(',')||snapshot.savedAt<saved.started)return null;
  try{
   if(localStorage.getItem(intentKey)!=='active'||Number(localStorage.getItem(endedKey)||0)>=saved.started)return null;
   if(saved.abandonedSince&&Date.now()-saved.abandonedSince>=abandonAfter){window.rahyarSetTripIntent(false);window.rahyarMarkTripEnded();return null;}
  }catch{return null;}
  return saved;
 }
 window.rahyarPendingActiveTrip=pendingActiveTrip;
 const ended=()=>{try{return !!localStorage.getItem(endedKey);}catch{return false;}};
 window.rahyarMarkTripEnded=()=>{try{localStorage.setItem(endedKey,String(Date.now()));}catch{}};
 let intent=false,refreshing=false;
 try{const durable=localStorage.getItem(intentKey);intent=durable?durable==='active':sessionStorage.getItem(intentKey)==='active';}catch{try{intent=sessionStorage.getItem(intentKey)==='active';}catch{}}
 if(window.rahyarMapFirst)intent=false;
 window.rahyarSetTripIntent=active=>{
  intent=active;farFixes=0;deviationRoute=null;
  try{sessionStorage.setItem(intentKey,active?'active':'inactive');}catch{}
  try{localStorage.setItem(intentKey,active?'active':'inactive');}catch{}
  if(!active){writeResume(null);return;}
  const owner=window.RahyarCloud?.user?.id,destination=dest?.coord?.join(',');
  if(owner&&destination)writeResume({owner,destination,started:Date.now(),driving:document.body?.classList.contains('driving')||false});
 };
 let lastWatchAttach=0;
 function attachLiveWatch(){
  if(!intent||!dest||isDemo||!navigator.geolocation||(window.rahyarMapFirst&&!window.RahyarCloud?.user))return;
  lastWatchAttach=Date.now();
  attachGpsWatch();
  $('route-vehicle').disabled=true;$('start').hidden=true;$('stop').hidden=false;$('end-trip').hidden=false;
  setScreenAwakeReason('trip',true);updateRouteGuidance();
 }
 function restoreVisibleTrip(){
  if(document.visibilityState!=='visible')return;
  const saved=intent?currentResume():null;
  if(saved?.abandonedSince&&Date.now()-saved.abandonedSince>=abandonAfter){endTrip();return;}
  if(saved?.abandonedSince){delete saved.abandonedSince;writeResume(saved);}
  farFixes=0;
  if(intent&&(watch!==null||coords.length>1)){
   setScreenAwakeReason('trip',true);
   attachLiveWatch();
  }
  else if(!intent&&ended()&&typeof startFreeDrive==='function')startFreeDrive();
  navigationMap?.resize();map?.invalidateSize({pan:false});
  if(coords.length>1){
   window.RahyarMapRecovery?.(true);
   if(typeof recoverNavigationAfterWake==='function')recoverNavigationAfterWake();
   if(typeof refreshRoadContext==='function')refreshRoadContext(session,routeRevision);
  }
 }
 document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden'){window.rahyarCheckpointTrip?.().catch(()=>{});return;}
  restoreVisibleTrip();
 });
 setInterval(()=>{
  if(!intent)return;
  if(coords.length>1)window.rahyarCheckpointTrip?.().catch(()=>{});
  if(document.visibilityState==='visible'&&(watch!==null||coords.length>1)&&Date.now()-Math.max(lastWatchAttach,gpsTime)>45000)attachLiveWatch();
 },15000);
 window.addEventListener('pagehide',()=>window.rahyarCheckpointTrip?.().catch(()=>{}));
 window.addEventListener('pageshow',event=>{if(event.persisted)restoreVisibleTrip();});
 window.addEventListener('online',()=>{
  if(!intent||document.visibilityState!=='visible')return;
  if(typeof recoverNavigationAfterWake==='function')recoverNavigationAfterWake(true);
  if(coords.length>1&&typeof refreshRoadContext==='function')refreshRoadContext(session,routeRevision);
  if(typeof routeRetryAt==='number')routeRetryAt=0;
  if(typeof lastRouteAt==='number'&&(guidanceOffRoute||coords.length<2))lastRouteAt=0;
  if(watch===null||Date.now()-Math.max(lastWatchAttach,gpsTime)>15000)attachLiveWatch();
 });
 window.rahyarTripInProgress=()=>intent;
 window.rahyarExitApp=async()=>{
  window.rahyarSetTripIntent(false);
  const journal=endTrip();
  if(typeof stopFreeDrive==='function')stopFreeDrive();
  setScreenAwakeReason('focus',false);
  window.rahyarStopRoadMedia?.();
  window.rahyarStopOfflineTracking?.();
  await journal;
  window.close();
  location.replace('about:blank');
 };
 function pendingUpgrade(destination){
  try{
   const saved=JSON.parse(sessionStorage.getItem(upgradeKey)||'null');
   const nonce=new URL(location.href).searchParams.get('app-update');
   const sameUpdate=saved?.owner?String(saved.at)===nonce:Math.abs(Number(nonce)-saved?.at)<500;
   if(!saved?.active||!nonce||!sameUpdate||Date.now()-saved.at>180000||Date.now()<saved.at||
      saved.destination!==destination?.join(',')||Number(localStorage.getItem(endedKey)||0)>saved.at)return null;
   if(window.rahyarMapFirst&&(!window.RahyarCloud?.user||saved.owner&&saved.owner!==window.RahyarCloud.user.id))return null;
   return saved;
  }catch{return null;}
 }
 window.rahyarPendingTripUpgrade=pendingUpgrade;
 window.rahyarRestoreUpgradeSession=(activeTrip=null)=>{
  const upgrade=pendingUpgrade(dest?.coord);
  const saved=upgrade||activeTrip;
  if(!saved&&window.rahyarMapFirst)return;
  if(!saved&&!intent)return;
  try{sessionStorage.removeItem(upgradeKey);}catch{}
  if(upgrade){const url=new URL(location.href);url.searchParams.delete('app-update');history.replaceState(history.state,'',url.href);}
  const durable=activeTrip||currentResume();
  if(durable){intent=true;delete durable.abandonedSince;writeResume(durable);}
  else if(saved)window.rahyarSetTripIntent(true);
  else intent=true;
  if(saved?.driving)enterCockpit();
  attachLiveWatch();
  $('trip-actions').hidden=false;
  $('mode').textContent='Live trip';
  if(typeof refreshRoadContext==='function')refreshRoadContext(session,routeRevision);
  if(typeof discoverCities==='function')discoverCities(session,routeRevision);
  if(typeof scanFacilities==='function')scanFacilities(session,routeRevision);
  message('Trip restored. Reconnecting GPS…');
 };
 if(coords.length>1)window.rahyarRestoreUpgradeSession();
 if(typeof startFreeDrive==='function'&&!intent&&ended()){
  startFreeDrive();
  const observer=new MutationObserver(()=>{if(!document.body.classList.contains('notice-required')){observer.disconnect();if(!intent)startFreeDrive();}});
  if(document.body.classList.contains('notice-required'))observer.observe(document.body,{attributes:true,attributeFilter:['class']});
 }
 window.rahyarUpgradeApp=async()=>{
  if(refreshing)return;refreshing=true;
  try{
   message('Checking for an app update…');
   // Verify that reload will return the app, not a login page or a network error.
   const response=await fetch('/index.html?update-check='+Date.now(),{cache:'no-store',credentials:'same-origin'});
   const html=await response.text();if(!response.ok||!html.includes('navigation-shell.js'))throw Error('Update is unavailable or the hosting login has expired. Your current trip is still open.');
   if(intent&&watch!==null&&!coords.length)throw Error('The route is still loading. Update after the route is ready.');
   await window.rahyarCheckpointTrip?.(intent&&watch!==null);
   const registrations=await navigator.serviceWorker?.getRegistrations?.()||[];
   await Promise.all(registrations.map(r=>r.update().catch(()=>{})));
   const nonce=Date.now();
   sessionStorage.setItem(upgradeKey,JSON.stringify({
    at:nonce,destination:dest?.coord?.join(','),active:intent&&watch!==null,
    owner:window.RahyarCloud?.user?.id,driving:document.body?.classList.contains('driving')||false
   }));
   const url=new URL(location.href);url.searchParams.set('app-update',String(nonce));location.replace(url.href);
  }catch(error){message(error.message,true);refreshing=false;}
 };
})();
