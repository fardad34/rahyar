'use strict';
let navigationMap=null,navigationMarker=null,navigationReady=false,navigationFailed=false,navigationPitch=true,navigationRouteRevision='',navigationLastPosition=null;
let mainMapBrowsing=false;
const routeLineColors={green:'#21a96b',blue:'#137deb',lavender:'#b079fa',purple:'#7537c6',orange:'#da6400',teal:'#007f85'};
let routeLineColor='green',routeLineWidth=9;
try{
 const saved=JSON.parse(localStorage.getItem('rahyar.route-appearance')||'null');
 if(saved&&Object.hasOwn(routeLineColors,saved.color))routeLineColor=saved.color;
 if(Number.isInteger(saved?.width)&&saved.width>=4&&saved.width<=16)routeLineWidth=saved.width;
 navigationPitch=localStorage.getItem('rahyar.map-pitch')!=='2D';
}catch{}
function routeLineStyle(){return {color:routeLineColors[routeLineColor],weight:routeLineWidth};}
function setRouteLineStyle(color,width){
 routeLineColor=color;routeLineWidth=width;
 try{localStorage.setItem('rahyar.route-appearance',JSON.stringify({color,width}));}catch{}
 routeLayer?.setStyle(routeLineStyle());
 if(navigationMap?.getLayer('journey-line')){
  navigationMap.setPaintProperty('journey-line','line-color',routeLineColors[color]);
  navigationMap.setPaintProperty('journey-line','line-width',width);
  navigationMap.setPaintProperty('journey-outline','line-width',width+6);
 }
}
let watchlistMapPin,watchlistRoadLine;
let watchlistPlace;
function renderWatchlistPlace(){
 if(!watchlistPlace)return;
 watchlistMapPin?.remove();
 const label=document.createElement('span');
 label.textContent=watchlistPlace.name;
 const [lon,lat]=watchlistPlace.coord;
 watchlistMapPin=L.popup({closeOnClick:false,closeButton:false}).setLatLng([lat,lon]).setContent(label).openOn(map);
}
function showWatchlistPlace(place){
 if(!place?.coord||pickingMapPin||!map)return;
 watchlistRoadLine?.remove();watchlistRoadLine=null;
 window.RahyarSheet?.setState('collapsed');
 pauseMapForGesture();
 watchlistPlace=place;
 $('nav-return-to-vehicle').hidden=false;
 // Keep vector navigation tiles and its camera at the vehicle while inspecting a distant place.
 $('map').hidden=false;
 $('navigation-map')?.classList.add('nav-watchlist-background');
 map.invalidateSize({pan:false});
 const [lon,lat]=place.coord;
 map.setView([lat,lon],Math.min(13,Math.max(10,map.getZoom())),{animate:false});
 window.RahyarMapRecovery?.();
 renderWatchlistPlace();
 resumeMapAfterGesture();
}
function showRouteRoadSegment(road){
 const index=routeRoads.indexOf(road);
 if(index<0||coords.length<2)return;
 const start=Math.max(progress,road.at),end=routeRoads[index+1]?.at??routeLength;
 if(end<start)return;
 const line=[pointOnRoute(start),...coords.filter((_,i)=>cumulative[i]*scale>start&&cumulative[i]*scale<end),pointOnRoute(end)];
 const middle=pointOnRoute((start+end)/2);
 showWatchlistPlace({name:road.road,coord:middle});
 if(!watchlistPlace)return;
 if(end-start>20){
  const path=line.map(([lon,lat])=>[lat,lon]);
  watchlistRoadLine=L.polyline(path,{color:'#f5b641',weight:7,interactive:false}).addTo(map);
  map.fitBounds(path,{padding:[45,65],maxZoom:14,animate:false});
 }
}
let navigationBasemapReady=false,navigationContextLost=false;
let navigationBasemapSources=new Set();
function pauseMainMapFollow(){
  if(!document.body.classList.contains('driving'))mainMapBrowsing=true;
}
let recenterTimer;
function pauseMapForGesture(){
  clearTimeout(recenterTimer);
  if(document.body.classList.contains('driving')){
    cockpitMapFollow=false;
    updateCockpitMapState();
  }else pauseMainMapFollow();
}
function resumeMapAfterGesture(){
  clearTimeout(recenterTimer);
  if((watch===null&&!watchlistPlace)||isDemo||pickingMapPin)return;
  const trip=session;
  recenterTimer=setTimeout(()=>{
    if(trip===session&&!pickingMapPin&&(watchlistPlace||watch!==null&&lastPos))recenterOnVehicle();
  },7000);
}
function recoverGpsOnRecenter(){
 if(lastPos&&gpsTime&&Date.now()-gpsTime<15000){clearGpsMessage();return;}
 if(navigator.geolocation&&(watch!==null||(window.rahyarTripInProgress?.()&&(!window.rahyarMapFirst||window.RahyarCloud?.user))))attachGpsWatch();
 else startFreeDrive(true);
}
function recenterOnVehicle(){
  cancelRoutePointPreview();
  window.RahyarTripExtras?.showAllStops(false);
  clearTimeout(recenterTimer);
  watchlistMapPin?.remove();watchlistMapPin=null;watchlistPlace=null;
  watchlistRoadLine?.remove();watchlistRoadLine=null;
  const returnControl=$('nav-return-to-vehicle');
  if(returnControl)returnControl.hidden=true;
  $('navigation-map')?.classList.remove('nav-watchlist-background');
  if(navigationReady)$('map').hidden=true;
  if(typeof recoverNavigationAfterWake==='function')recoverNavigationAfterWake();
  window.RahyarMapRecovery?.(true);
  navigationMap?.resize();map?.invalidateSize({pan:false});
  if(typeof drawPosition==='function'&&(lastPos||navigationLastPosition))drawPosition(lastPos||navigationLastPosition);
  navigationMap?.triggerRepaint?.();
  cockpitMapFollow=true;
  mainMapBrowsing=false;
  if(document.body.classList.contains('driving')){
    followCockpitPosition(lastPos||pointOnRoute(progress),true);
    updateCockpitMapState();
  }else if(lastPos){
    followNavigationPosition(lastPos,true);
    if(map&&!$('map').hidden){map.setView([lastPos[1],lastPos[0]],14);
      if(document.body.classList.contains('navigation-redesign')&&typeof rahyarCameraFrame==='function'){const size=map.getSize(),frame=rahyarCameraFrame(size.x,size.y);
        const point=map.latLngToContainerPoint([lastPos[1],lastPos[0]]);
        map.panTo(map.containerPointToLatLng(point.subtract([frame.x-size.x/2,frame.y-size.y/2])),{animate:false});}}
  }
}
function navigationFeatures(){return {type:'FeatureCollection',features:targets.filter(t=>t.coord&&facilityVisible(t)).map(t=>({type:'Feature',geometry:{type:'Point',coordinates:t.routeCoord||t.coord},properties:{name:t.name,kind:kindLabel(t),government:isGovernmentFacility(t)}}))}}
let lastStopsSource,lastStopsContent,lastRoadSignsRoute;
function syncNavigationData(){
  const key=session+':'+routeRevision+':'+coords.length;
  if(lastRoadSignsRoute!==key&&typeof refreshRoadSignsForRoute==='function'){
    lastRoadSignsRoute=key;
    refreshRoadSignsForRoute();
  }
  if(!navigationReady||!navigationMap.getSource('journey')||!navigationMap.getSource('stops'))return;
  if(navigationRouteRevision!==key){navigationRouteRevision=key;
    navigationMap.getSource('journey').setData(coords.length>1?{type:'Feature',geometry:{type:'LineString',coordinates:coords},properties:{}}:{type:'FeatureCollection',features:[]})}
  const source=navigationMap.getSource('stops'),features=navigationFeatures();
  const content=JSON.stringify(features);
  if(source!==lastStopsSource||content!==lastStopsContent){source.setData(features);lastStopsSource=source;lastStopsContent=content;}
  const driving=typeof watch!=='undefined'&&watch!==null&&coords.length>1&&!(typeof isDemo!=='undefined'&&isDemo);
  for(const layer of navigationMap.getStyle?.()?.layers||[]){
   if(layer.type!=='symbol'||!['transportation_name','transportation-name','road_name'].includes(layer['source-layer']))continue;
   const visibility=driving?'none':'visible';
   if(navigationMap.getLayoutProperty(layer.id,'visibility')!==visibility)navigationMap.setLayoutProperty(layer.id,'visibility',visibility);
  }
}
function navigationBearing(){return mapHeadingUp?(mapDisplayHeading??gpsTravelHeading??0):0}
let displayedVehicle=null,vehicleMotion=null,vehicleFrame=null,lastVehicleFix=null;
function animateVehicle(coord,heading,duration){
 const marker=navigationMarker;
 if(!marker)return;
 const render=(point,bearing)=>{
  displayedVehicle={point,bearing,marker};
  const mapBearing=navigationMap?.getBearing?.()??(document.body.classList.contains('driving')?navigationBearing():0);
  marker.setLngLat(point).setRotation(bearing-mapBearing);
 };
 if(vehicleFrame!==null&&typeof cancelAnimationFrame==='function')cancelAnimationFrame(vehicleFrame);
 vehicleFrame=null;
 const origin=displayedVehicle;
 if(!duration||origin?.marker!==marker||typeof requestAnimationFrame!=='function'){vehicleMotion=null;render(coord,heading);return;}
 const now=performance.now();
 const angle=((heading-origin.bearing+540)%360)-180;
 const longitude=((coord[0]-origin.point[0]+540)%360)-180;
 const motion={coord,heading};vehicleMotion=motion;
 function frame(time){
  if(vehicleMotion!==motion||navigationMarker!==marker)return;
  const t=Math.max(0,Math.min(1,(time-now)/duration));
  render([origin.point[0]+longitude*t,origin.point[1]+(coord[1]-origin.point[1])*t],(origin.bearing+angle*t+360)%360);
  if(t<1)vehicleFrame=requestAnimationFrame(frame);
  else {vehicleFrame=null;vehicleMotion=null;}
 }
 vehicleFrame=requestAnimationFrame(frame);
}
function followNavigationPosition(coord,reset=false){
  if(!coord)return;
  const previous=navigationLastPosition;
  const heading=gpsTravelHeading??mapDisplayHeading??0;
  const focused=document.body.classList.contains('driving');
  const same=previous&&previous[0]===coord[0]&&previous[1]===coord[1];
  navigationLastPosition=coord;
  if(!navigationMarker&&navigationReady)createNavigationMarker(coord);
  const fix=typeof gpsTime==='number'&&gpsTime>0?gpsTime:Date.now();
  const elapsed=lastVehicleFix===null?850:fix-lastVehicleFix;
  if(!same)lastVehicleFix=fix;
  const duration=reset||!displayedVehicle||elapsed>4000?0:Math.max(280,Math.min(1800,elapsed>0?elapsed:850));
  if(!same||reset||(!vehicleMotion&&displayedVehicle?.bearing!==heading))animateVehicle(coord,heading,duration);
  if(!navigationMap||!navigationReady||window.RahyarTripExtras?.confirming())return;
  if(focused?!cockpitMapFollow:mainMapBrowsing)return;
  const mapHeight=navigationMap.getContainer().clientHeight;
  const focusDrop=focused?Math.min(document.body.classList.contains('map-expanded')?38:76,mapHeight*.19):0;
  const autoZoom=typeof followingZoom==='function'?followingZoom():null;
  const bearing=focused?navigationBearing():0;
  const camera={center:coord,bearing,pitch:navigationPitch?60:0,...(autoZoom!==null?{zoom:autoZoom}:reset?{zoom:focused?16.5:14}:{}),padding:document.body.classList.contains('navigation-redesign')&&typeof rahyarCameraFrame==='function'?rahyarCameraFrame(navigationMap.getContainer().clientWidth,mapHeight).padding:focused?{top:Math.round(mapHeight*.4+focusDrop*2)+16,bottom:16,left:0,right:0}:{top:0,bottom:0,left:0,right:0}};
  if(reset||!duration)navigationMap.jumpTo(camera);
  else if(!same||Math.abs(((bearing-(navigationMap.getBearing?.()??bearing)+540)%360)-180)>1.5)
   navigationMap.easeTo({...camera,duration,easing:t=>t});
}
function fitNavigationRoute(){
  if(!navigationReady||coords.length<2||window.RahyarTripExtras?.confirming())return;
  syncNavigationData();
  const bounds=new maplibregl.LngLatBounds(coords[0],coords[0]);
  coords.forEach(c=>bounds.extend(c));
  navigationMap.fitBounds(bounds,{padding:40,pitch:navigationPitch?45:0,bearing:0,duration:0});
}
function createNavigationMarker(coord){const arrow=document.createElement('button');arrow.type='button';
  arrow.className='navigation-arrow';
  arrow.setAttribute('aria-label','Your position · change map orientation');
  arrow.onclick=e=>{e.stopPropagation();$('focus-orientation').click();};
  const stack=document.createElement('div');stack.className='navigation-vehicle-stack';
  stack.append(arrow);
  navigationMarker=new maplibregl.Marker({element:stack,rotationAlignment:'viewport',pitchAlignment:'viewport'}).setLngLat(coord).addTo(navigationMap)}
const imageryTiles='https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const imageryCredit='Imagery © Esri, Vantor, Earthstar Geographics and the GIS User Community';
let navigationNight=false,navigationSatellite=false,navigationStyleTimer,fallbackBasemap=null,fallbackSatellite;
try{
  navigationNight=localStorage.getItem('rahyar-map-theme')==='night';
  navigationSatellite=localStorage.getItem('rahyar-map-layer')==='satellite';
}catch{}
const satelliteRoadTiles='https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}';
const satelliteRoadCredit='Road labels © Esri';
let fallbackRoadLabels;
const mapProviderKey='rahyar.street-map-provider';
let streetTilesBlocked=false;
function tomTomStreetTiles(){
  try{
    if(streetTilesBlocked||localStorage.getItem(mapProviderKey)!=='tomtom')return null;
    const key=window.RahyarRoutingSettings?.getTomTomKey?.();
    return key?'https://api.tomtom.com/map/1/tile/basic/main/{z}/{x}/{y}.png?key='+encodeURIComponent(key):null;
  }catch{return null;}
}
function navigationStyle(){
  const tiles=!navigationSatellite&&tomTomStreetTiles();
  if(tiles)return {version:8,sources:{'tomtom-streets':{
    type:'raster',tiles:[tiles],tileSize:256,maxzoom:19,attribution:'© TomTom'
  }},layers:[{id:'tomtom-streets',type:'raster',source:'tomtom-streets',paint:{'raster-brightness-max':navigationNight ? .72 : 1,'raster-contrast':navigationNight ? .12 : 0}}]};
  if(!navigationSatellite)return 'https://tiles.openfreemap.org/styles/'+(navigationNight?'dark':'liberty');
  return {version:8,sources:{
    imagery:{type:'raster',tiles:[imageryTiles],tileSize:256,maxzoom:19,attribution:imageryCredit},
    'imagery-roads':{type:'raster',tiles:[satelliteRoadTiles],tileSize:256,maxzoom:19,attribution:satelliteRoadCredit}
  },layers:[
    {id:'imagery',type:'raster',source:'imagery',paint:{'raster-brightness-max':navigationNight ? .8 : 1}},
    {id:'imagery-roads',type:'raster',source:'imagery-roads'}
  ]};
}
function syncFallbackBasemap(){
  const tiles=navigationSatellite?imageryTiles:'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  if(!map||fallbackSatellite===tiles)return;
  if(fallbackBasemap)map.removeLayer(fallbackBasemap);
  if(fallbackRoadLabels){map.removeLayer(fallbackRoadLabels);fallbackRoadLabels=null;}
  fallbackSatellite=tiles;
  fallbackBasemap=L.tileLayer(tiles,
    {maxZoom:19,attribution:navigationSatellite?imageryCredit:'© OpenStreetMap contributors'}).addTo(map);
  if(navigationSatellite)fallbackRoadLabels=L.tileLayer(satelliteRoadTiles,{maxZoom:19,zIndex:2,attribution:satelliteRoadCredit}).addTo(map);
}
// Approximate solar altitude at the vehicle, independent of the device time zone.
function mapNightAt(coord,date){
  const radians=Math.PI/180,minutes=date.getUTCHours()*60+date.getUTCMinutes();
  const day=(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())-Date.UTC(date.getUTCFullYear(),0,1))/86400000;
  const g=2*Math.PI/365*(day+(minutes-720)/1440);
  const equation=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
  const declination=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
  const latitude=coord[1]*radians,hourAngle=((minutes+equation+4*coord[0])/4-180)*radians;
  const elevation=Math.sin(latitude)*Math.sin(declination)+Math.cos(latitude)*Math.cos(declination)*Math.cos(hourAngle);
  return elevation<Math.sin(-.833*radians);
}
function mapLocalDay(date,zone){
  try{return new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:zone}).format(date);}
  catch{return mapLocalDay(date);}
}
function initMapTheme(){
  const night=$('map-night'),satellite=$('map-satellite'),select=$('map-theme-mode');
  let mode=navigationNight?'night':'day',override=null,position=null;
  try{
    const saved=localStorage.getItem('rahyar-map-theme-mode');
    if(['auto','day','night'].includes(saved))mode=saved;
    override=JSON.parse(localStorage.getItem('rahyar-map-theme-override')||'null');
  }catch{}
  function saveMode(){
    try{
      localStorage.setItem('rahyar-map-theme-mode',mode);
      if(override)localStorage.setItem('rahyar-map-theme-override',JSON.stringify(override));
      else localStorage.removeItem('rahyar-map-theme-override');
    }catch{}
  }
  const render=()=>{
    document.body.classList.toggle('night-map',navigationNight);
    document.body.classList.toggle('satellite-map',navigationSatellite);
    night.setAttribute('aria-pressed',String(navigationNight));
    satellite.setAttribute('aria-pressed',String(navigationSatellite));
    syncFallbackBasemap();
  };
  const update=()=>{
    try{
      localStorage.setItem('rahyar-map-theme',navigationNight?'night':'day');
      localStorage.setItem('rahyar-map-layer',navigationSatellite?'satellite':'street');
    }catch{}
    render();
    if(navigationMap){
      navigationReady=false;
      navigationMap.setStyle(navigationStyle(),{diff:false});
      waitForNavigationStyle();
    }
  };
  function tick(){
    if(typeof roadPositionFresh==='function'&&roadPositionFresh())position=[...lastPos];
    if(mode!=='auto')return;
    const now=new Date();
    if(override&&mapLocalDay(now,override.zone)!==override.day){override=null;saveMode();}
    const next=override?override.night:position?mapNightAt(position,now):navigationNight;
    if(next!==navigationNight){navigationNight=next;update();}
  }
  if(select){
    select.value=mode;
    select.onchange=()=>{
      mode=select.value;override=null;saveMode();
      if(mode==='auto'){tick();return;}
      const next=mode==='night';
      if(next!==navigationNight){navigationNight=next;update();}
    };
  }
  night.onclick=()=>{
    navigationNight=!navigationNight;
    if(mode==='auto'){
      const zone=window.RahyarMapTimeZone?.(position)||Intl.DateTimeFormat().resolvedOptions().timeZone;
      override={zone,day:mapLocalDay(new Date(),zone),night:navigationNight};
    }else{
      mode=navigationNight?'night':'day';
      if(select)select.value=mode;
    }
    saveMode();update();
  };
  satellite.onclick=()=>{navigationSatellite=!navigationSatellite;update();};
  if(mode!=='auto')navigationNight=mode==='night';
  render();tick();
  setInterval(tick,30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick();});
}
function showRasterMapFallback(reason){
  navigationReady=false;navigationFailed=true;
  const host=$('navigation-map');
  if(host){host.hidden=false;host.classList.remove('ready');host.style.visibility='hidden';host.style.pointerEvents='none';}
  $('map').hidden=false;$('map-dimension').disabled=!navigationMap;
  if(map&&navigationMap&&!watchlistPlace){const center=navigationMap.getCenter();map.setView([center.lat,center.lng],Math.min(19,navigationMap.getZoom()),{animate:false});}
  $('map-render-status').textContent=reason;
  if(typeof scheduleRoadMapMarkers==='function')scheduleRoadMapMarkers();
  if(!reason.startsWith('Loading'))window.RahyarNetworkGaps?.report(reason);
  map?.invalidateSize({pan:false});
  if(coords.length>1)drawRoute();if(lastPos)drawPosition(lastPos);
  requestAnimationFrame(()=>{
    if(navigationReady||$('map').hidden||!map)return;
    map.invalidateSize({pan:false});
    routeLayer?.redraw().bringToFront();
  });
  window.RahyarRouteOptions?.render();
  if(typeof syncTrafficLayers==='function')syncTrafficLayers(true);
}
function waitForNavigationStyle(){
  clearTimeout(navigationStyleTimer);navigationBasemapReady=false;
  showRasterMapFallback('Loading map · showing 2D streets');navigationFailed=false;
  navigationStyleTimer=setTimeout(()=>{
    if(navigationBasemapReady)return;
    showRasterMapFallback('2D map · primary basemap unavailable. Retry map in Map layers.');
  },20000);
}
function navigationBaseSourceIds(style,satellite){if(style.sources?.['tomtom-streets'])return new Set(['tomtom-streets']);if(satellite&&style.sources?.imagery)return new Set(['imagery']);return new Set(Object.entries(style.sources||{}).filter(([id,source])=>source.type===(satellite?'raster':'vector')).map(([id])=>id));}
function navigationBaseTileReady(event,sourceIds){return sourceIds.has(event.sourceId)&&event.tile?.state==='loaded';}
function completeNavigationBasemap(event){
  if(navigationBasemapReady||navigationContextLost||!navigationBaseTileReady(event,navigationBasemapSources))return;
  if(!navigationMap.getLayer('journey-line'))return;
  const recovered=navigationFailed;
  navigationBasemapReady=true;navigationReady=true;navigationFailed=false;styleRetryDelay=15000;clearTimeout(navigationStyleTimer);
  const host=$('navigation-map');
  window.RahyarMapRecovery?.(true);
  if(recovered)window.RahyarNetworkGaps?.report('3D basemap restored');
  host.hidden=false;host.classList.add('ready');host.style.visibility='visible';host.style.pointerEvents='auto';
  $('map').hidden=!watchlistPlace;$('map-dimension').disabled=false;
  $('map-render-status').textContent=navigationSatellite?'Satellite · Esri World Imagery':tomTomStreetTiles()?'Street map · TomTom':'3D · OpenFreeMap / OpenStreetMap';
  navigationRouteRevision='';syncNavigationData();navigationMap.resize();
  const position=navigationLastPosition||lastPos||(coords.length?pointOnRoute(progress):null);
  if(position)followNavigationPosition(position,true);else if(coords.length)fitNavigationRoute();
  window.RahyarPlaceGraphics?.update();
  if(typeof scheduleRoadMapMarkers==='function')scheduleRoadMapMarkers();
  window.RahyarSharedPlaces?.draw();
  window.RahyarMapPlaces?.draw();
  window.RahyarRouteOptions?.render();if(typeof syncTrafficLayers==='function')syncTrafficLayers(true);
}

let lastStyleRetry=0,styleRetryDelay=15000,graphicsRecovery=null;
function retryNavigationStyle(){
 if(!navigationMap)return;
 lastStyleRetry=Date.now();
 if(navigationContextLost){
  try{graphicsRecovery?.restoreContext();}catch{}
  return;
 }
 waitForNavigationStyle();
 navigationMap.setStyle(navigationStyle(),{diff:false});
}
function recoverNavigationAfterWake(reconnected=false){
 if(document.hidden||!navigationFailed||!navigator.onLine||
    Date.now()-lastStyleRetry<(reconnected===true?3000:styleRetryDelay))return;
 styleRetryDelay=Math.min(styleRetryDelay*2,90000);
 retryNavigationStyle();
}
let basemapCheckTimer;
function checkRenderedBasemap(){
 clearTimeout(basemapCheckTimer);
 if(!navigationReady||navigationSatellite||navigationContextLost||!navigationBasemapSources.size)return;
 basemapCheckTimer=setTimeout(()=>{
  if(!navigationReady||navigationSatellite||navigationContextLost||document.hidden||!navigator.onLine)return;
  const host=navigationMap.getContainer();
  if(host.clientWidth<64||host.clientHeight<64)return;
  const projected=lastPos&&!mainMapBrowsing?navigationMap.project(lastPos):null;
  const x=Math.max(0,Math.min(host.clientWidth,projected?.x??host.clientWidth/2));
  const y=Math.max(0,Math.min(host.clientHeight,projected?.y??host.clientHeight/2));
  try{
   if(navigationMap.queryRenderedFeatures([[x-64,y-64],[x+64,y+64]]).some(feature=>navigationBasemapSources.has(feature.source)))return;
  }catch{return;}
  navigationBasemapReady=false;
  showRasterMapFallback('2D map · street tiles missing near the current view');
  recoverNavigationAfterWake(true);
 },2200);
}
function initStreetMapProvider(){
  const settings=$('settings-display-app');
  if(!settings||$('street-map-provider'))return;
  const label=document.createElement('label');label.textContent='Street map ';
  const select=document.createElement('select');select.id='street-map-provider';
  select.append(new Option('OpenFreeMap','openfreemap'),new Option('TomTom street tiles','tomtom'));
  try{select.value=localStorage.getItem(mapProviderKey)==='tomtom'?'tomtom':'openfreemap';}catch{}
  select.onchange=()=>{
    if(select.value==='tomtom'&&!window.RahyarRoutingSettings?.getTomTomKey?.()){
      select.value='openfreemap';message('Add your TomTom key in Traffic setup to use TomTom street tiles.',true);return;
    }
    try{localStorage.setItem(mapProviderKey,select.value);}catch{return;}
    streetTilesBlocked=false;retryNavigationStyle();
  };
  label.append(select);settings.append(label);
}
function initNavigationMap(){
  initMapTheme();
  initStreetMapProvider();
  const button=$('map-dimension');
  button.onclick=()=>{if(navigationMap&&(!navigationReady||navigationFailed)){navigationPitch=true;try{localStorage.setItem('rahyar.map-pitch','3D');}catch{}retryNavigationStyle();return;}navigationPitch=!navigationPitch;
    try{localStorage.setItem('rahyar.map-pitch',navigationPitch?'3D':'2D');}catch{}
    button.textContent=navigationPitch?'3D':'2D';
    button.setAttribute('aria-pressed',String(navigationPitch));
    if(navigationMap)navigationMap.easeTo({pitch:navigationPitch?60:0,duration:500})};
  if(!window.maplibregl){button.disabled=true;$('map-render-status').textContent='2D fallback · 3D map library unavailable';return}
  const host=document.createElement('div');host.id='navigation-map';host.setAttribute('aria-label','3D route map');$('map').after(host);
  try{
    host.addEventListener('dblclick',event=>{
      if(event.target.closest?.('[data-map-place-tap]')){event.preventDefault();event.stopPropagation();}
    },true);
    navigationMap=new maplibregl.Map({container:host,transformRequest:(url)=>typeof trafficTransformRequest==='function'?trafficTransformRequest(url):{url},style:navigationStyle(),center:[-100,50],zoom:4,pitch:navigationPitch?60:0,maxPitch:70,touchPitch:false,maxTileCacheZoomLevels:3,attributionControl:{compact:true,customAttribution:'Road markers © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'},antialias:false});
    try{
      const glCanvas=navigationMap.getCanvas();
      const gl=glCanvas.getContext('webgl2')||glCanvas.getContext('webgl');
      graphicsRecovery=gl?.getExtension('WEBGL_lose_context')||null;
    }catch{}
    const canvas=navigationMap.getCanvasContainer();
    let blockMultiTouch=false;
    const preventMultiTouch=event=>{
      if(event.touches.length>=3)blockMultiTouch=true;
      if(!blockMultiTouch)return;
      event.stopImmediatePropagation();
      if(event.cancelable)event.preventDefault();
      if(event.type==='touchstart'&&event.touches.length===3){
        navigationMap.touchZoomRotate.disable();navigationMap.dragPan.disable();
      }
    };
    for(const type of ['touchstart','touchmove'])canvas.addEventListener(type,preventMultiTouch,{capture:true,passive:false});
    for(const type of ['touchend','touchcancel'])canvas.addEventListener(type,event=>{
      if(!blockMultiTouch)return;
      event.stopImmediatePropagation();
      if(event.touches.length===0){blockMultiTouch=false;navigationMap.touchZoomRotate.enable();navigationMap.dragPan.enable();}
    },true);
    button.textContent=navigationPitch?'3D':'2D';button.setAttribute('aria-pressed',String(navigationPitch));
    for(const host of [navigationMap.getCanvas(),$('map')]){
      host.addEventListener('pointerdown',()=>{if(watchlistMapPin)clearTimeout(recenterTimer);});
      for(const event of ['pointerup','pointercancel'])host.addEventListener(event,()=>{if(watchlistMapPin)resumeMapAfterGesture();});
    }
    navigationMap.addControl(new maplibregl.NavigationControl({visualizePitch:true}),'bottom-left');
    navigationMap.on('sourcedata',completeNavigationBasemap);
    navigationMap.on('error',event=>{
      if((event.sourceId==='tomtom-streets'||event.error?.url?.includes('api.tomtom.com/map/'))&&
         [401,403,429].includes(event.error?.status)&&!streetTilesBlocked){
        streetTilesBlocked=true;retryNavigationStyle();
      }
    });
    navigationMap.on('moveend',()=>{if(mainMapBrowsing)recoverNavigationAfterWake();});
    navigationMap.on('style.load',()=>{
      const firstStyle=!host.classList.contains('ready');
      navigationReady=false;navigationFailed=false;navigationRouteRevision='';host.hidden=false;button.disabled=false;host.classList.remove('ready');host.style.visibility='hidden';host.style.pointerEvents='none';$('map').hidden=false;navigationBasemapSources=navigationBaseSourceIds(navigationMap.getStyle(),navigationSatellite);$('map-render-status').textContent='Loading map tiles · 2D streets available';
      const layers=navigationMap.getStyle().layers,building=layers.find(l=>l['source-layer']==='building');
      if(building&&!layers.some(l=>l.type==='fill-extrusion'))navigationMap.addLayer({id:'navigation-buildings',source:building.source,'source-layer':'building',type:'fill-extrusion',minzoom:14,paint:{'fill-extrusion-color':navigationNight?'#333f52':'#adbcc5','fill-extrusion-height':['coalesce',['get','render_height'],5],'fill-extrusion-base':['coalesce',['get','render_min_height'],0],'fill-extrusion-opacity':.8}},layers.find(l=>l.type==='symbol')?.id);
      navigationMap.addSource('journey',{type:'geojson',data:{type:'FeatureCollection',features:[]}});navigationMap.addLayer({id:'journey-outline',type:'line',source:'journey',paint:{'line-color':navigationNight?'#112745':'#fff','line-width':routeLineWidth+6}});navigationMap.addLayer({id:'journey-line',type:'line',source:'journey',paint:{'line-color':routeLineColors[routeLineColor],'line-width':routeLineWidth}});
      navigationMap.addSource('stops',{type:'geojson',data:{type:'FeatureCollection',features:[]}});navigationMap.addLayer({id:'journey-stops',type:'circle',source:'stops',paint:{'circle-radius':6,'circle-color':['case',['get','government'],'#ffb76c','#a5e7cb'],'circle-stroke-color':'#102820','circle-stroke-width':2}});
      const position=navigationLastPosition||lastPos||(coords.length?pointOnRoute(progress):null);
      syncNavigationData();
      navigationMap.resize();
      if(position&&(firstStyle||!navigationMarker))followNavigationPosition(position,firstStyle&&!mainMapBrowsing);
      if(firstStyle&&coords.length&&!mainMapBrowsing&&!document.body.classList.contains('driving'))fitNavigationRoute();
    });
    navigationMap.on('click','journey-stops',e=>{if(pickingMapPin)return;const f=e.features?.[0];if(!f)return;const label=document.createElement('div');label.textContent=f.properties.name+' · '+f.properties.kind;new maplibregl.Popup().setLngLat(f.geometry.coordinates).setDOMContent(label).addTo(navigationMap)});
    navigationMap.on('webglcontextlost',event=>{
      event.originalEvent?.preventDefault?.();navigationContextLost=true;navigationBasemapReady=false;
      clearTimeout(navigationStyleTimer);
      lastStyleRetry=Date.now();
      showRasterMapFallback('2D fallback · Graphics context lost');
    });
    navigationMap.on('webglcontextrestored',()=>{
      navigationContextLost=false;
      retryNavigationStyle();
    });
    let userMovingMap=false;
    navigationMap.on('zoomstart',event=>{if(event.originalEvent&&!userMovingMap){userMovingMap=true;pauseMapForGesture();}});
    navigationMap.on('movestart',event=>{
      if(!event.originalEvent)return;
      userMovingMap=true;
      pauseMapForGesture();
    });
    navigationMap.on('dragstart',()=>{
      if(userMovingMap)return;
      userMovingMap=true;
      pauseMapForGesture();
    });
    navigationMap.on('moveend',()=>{
      if(!userMovingMap)return;
      userMovingMap=false;
      resumeMapAfterGesture();
    });
    let baseErrorTimer=null;
    navigationMap.on('error',event=>{
      if(!navigationReady)$('map-render-status').textContent='3D loading · 2D map available below';
      if(!navigationReady||navigationSatellite||!navigationBasemapSources.has(event.sourceId)||baseErrorTimer)return;
      baseErrorTimer=setTimeout(()=>{baseErrorTimer=null;if(!navigationReady||navigationContextLost)return;const canvas=navigationMap.getCanvas(),x=canvas.clientWidth/2,y=canvas.clientHeight/2;const visible=navigationMap.queryRenderedFeatures([[x*.2,y*.2],[x*1.8,y*1.8]]).some(f=>navigationBasemapSources.has(f.source));if(!visible){navigationBasemapReady=false;showRasterMapFallback('2D map · vector tiles failed in this area. Retry 3D in Map layers.');}},3000);
    });
    lastStyleRetry=Date.now();
    waitForNavigationStyle();
    setInterval(recoverNavigationAfterWake,15000);
    window.addEventListener('resize',()=>navigationMap?.resize());
    window.addEventListener('online',()=>recoverNavigationAfterWake(true));
    document.addEventListener('visibilitychange',()=>recoverNavigationAfterWake(true));
  }catch(error){console.warn('3D map initialization failed',error);
    navigationFailed=true;
    host.hidden=true;
    button.disabled=true;
    $('map-render-status').textContent='2D fallback · WebGL unavailable on this device'}
}

let routePreviewTimer,routePreviewMarker,routePreviewDone,routePreviewStroke;
function cancelRoutePointPreview(){
 clearTimeout(routePreviewTimer);
 routePreviewMarker?.remove();routePreviewMarker=null;
 routePreviewStroke?.remove();routePreviewStroke=null;
 const done=routePreviewDone;routePreviewDone=null;done?.();
}
function previewRoutePoint(coord,label,onReturn,maneuverAt){
 if(!coord)return;
 cancelRoutePointPreview();
 pauseMapForGesture();
 routePreviewDone=onReturn;
 const pin=document.createElement('span');pin.className='nav-route-preview-pin';pin.textContent=label;
 const [lon,lat]=coord;
 const approach=Number.isFinite(maneuverAt)?[-65,-30,0,30,55].map(distance=>pointOnRoute(Math.max(0,Math.min(routeLength,maneuverAt+distance)))):null;
 if(approach){
  const heading=bearingBetween(approach[3],approach[4]);
  if(Number.isFinite(heading)){
   const arrow=document.createElement('span');arrow.className='nav-preview-direction';arrow.textContent='↑';arrow.style.rotate=heading+'deg';
   if(navigationReady&&navigationMap){
    const arrowMarker=new maplibregl.Marker({element:arrow}).setLngLat(approach[3]).addTo(navigationMap);
    const source='preview-maneuver-line';
    if(!navigationMap.getSource(source))navigationMap.addSource(source,{type:'geojson',data:{type:'Feature',geometry:{type:'LineString',coordinates:approach},properties:{}}});
    if(!navigationMap.getLayer(source))navigationMap.addLayer({id:source,type:'line',source,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#fff','line-width':5}});
    routePreviewStroke={remove(){arrowMarker.remove();if(navigationMap.getLayer(source))navigationMap.removeLayer(source);if(navigationMap.getSource(source))navigationMap.removeSource(source);}};
   }else if(map)routePreviewStroke=L.polyline(approach.map(([x,y])=>[y,x]),{color:'#fff',weight:5,interactive:false}).addTo(map);
  }
 }
 if(navigationReady&&navigationMap){
  navigationMap.easeTo({center:coord,zoom:16,pitch:60,bearing:0,padding:{top:0,bottom:0,left:0,right:0},duration:450});
  routePreviewMarker=new maplibregl.Marker({element:pin,anchor:'bottom'}).setLngLat(coord).addTo(navigationMap);
 }else if(map){
  map.setView([lat,lon],16,{animate:false});
  routePreviewMarker=L.popup({closeButton:false,autoPan:false}).setLatLng([lat,lon]).setContent(pin).openOn(map);
 }
 extendRoutePointPreview();
}
function extendRoutePointPreview(){
 if(!routePreviewMarker)return;
 clearTimeout(routePreviewTimer);
 routePreviewTimer=setTimeout(()=>{cancelRoutePointPreview();recenterOnVehicle();},7000);
}
if(typeof document!=='undefined'){
 document.addEventListener?.('pointerdown',()=>{if(routePreviewMarker)clearTimeout(routePreviewTimer);},{passive:true});
 for(const event of ['pointerup','pointercancel'])document.addEventListener?.(event,extendRoutePointPreview,{passive:true});
}
