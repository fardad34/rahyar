'use strict';
(() => {
 const stopKey='rahyar.tripStops.v1';
 const stops=[];
 let stopsRevision=0;
 try{const saved=JSON.parse(sessionStorage.getItem(stopKey)||'[]');if(Array.isArray(saved))stops.push(...saved.filter(stop=>stop.coord?.length===2&&stop.coord.every(Number.isFinite)).slice(0,14));}catch{}
 let satellite,timer,returnView,confirmedPreview=false,dragIndex,projectedFrame,markerHost;
 const make=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el;};
 const controls=make('div'), list=make('ol');
 controls.className='trip-stop-controls';
 const addButton=make('button','Add stop');addButton.classList.add('nav-add-stop');addButton.type='button';addButton.classList.add('secondary');
 const limit=14;
 function repaint(){
  try{sessionStorage.setItem(stopKey,JSON.stringify(stops));}catch{}
  list.replaceChildren(...stops.map((stop,index)=>{
   const item=make('li');item.draggable=true;item.append(make('span',stop.addressLabel||stop.name));
   const move=target=>{if(target<0||target>=stops.length||target===index)return;stops.splice(target,0,...stops.splice(index,1));repaint();recalculate();};
   for(const [label,handler] of [['↑',()=>move(index-1)],['↓',()=>move(index+1)],['×',()=>{stops.splice(index,1);repaint();recalculate();}]]){
    const button=make('button',label);button.type='button';button.className='secondary';button.setAttribute('aria-label',label==='↑'?'Move stop earlier':label==='↓'?'Move stop later':'Remove stop');
    button.onclick=handler;item.append(button);
   }
   item.ondragstart=event=>{dragIndex=index;event.dataTransfer.setData('text/plain',String(index));};
   item.ondragover=event=>event.preventDefault();
   item.ondrop=event=>{event.preventDefault();if(Number.isInteger(dragIndex)&&stops[dragIndex]){stops.splice(index,0,...stops.splice(dragIndex,1));repaint();recalculate();}dragIndex=undefined;};
   item.ondragend=()=>{dragIndex=undefined;};return item;
  }));
 }
 function via(){return stops.length?{name:'Trip stops',points:stops.map(stop=>stop.coord),userStops:true}:null;}
 function recalculate(){
  stopsRevision++;
  clearTimeout(recalculate.timer);
  if(watch===null)return;
  if(routeBusy){message('Wait for the current route to finish recalculating.');const token=session;recalculate.timer=setTimeout(()=>{if(token===session)recalculate();},500);return;}
  pendingVia=via()||selectedVia();if(lastPos)void calculate(lastPos,session,gpsTravelHeading);
 }
 addButton.onclick=()=>{setPlaceSearchMode('stop');$('query').focus({preventScroll:true});};
 controls.append(addButton);document.querySelector('.searchrow')?.after(controls);list.className='nav-confirmed-stops';$('results').after(list);repaint();
 function closePreview(restore=false){
  closeOverview();
  clearTimeout(timer);satellite?.remove();satellite=null;
  const confirmed=confirmedPreview;confirmedPreview=false;
  if(confirmed){
   mainMapBrowsing=false;
   if(restore&&lastPos){if(document.body.classList.contains('driving'))followCockpitPosition(lastPos,true);
    else {map?.setView([lastPos[1],lastPos[0]],15,{animate:false});followNavigationPosition(lastPos,true);}}
  }
  if(restore&&returnView&&watch===null){
   const location=lastPos;
   if(navigationMap&&returnView.navigation)navigationMap.jumpTo({...returnView.navigation,...(location?{center:location}:{})});
   if(map&&returnView.leaflet)map.setView(location?[location[1],location[0]]:returnView.leaflet.center,returnView.leaflet.zoom,{animate:false});
   mainMapBrowsing=false;
  }
  returnView=null;
 }
 function remember(){
  if(returnView)return;
  returnView={
   navigation:navigationMap?{center:navigationMap.getCenter(),zoom:navigationMap.getZoom(),bearing:navigationMap.getBearing(),pitch:navigationMap.getPitch()}:null,
   leaflet:map?{center:map.getCenter(),zoom:map.getZoom()}:null,
  };
 }
 function preview(place,confirmed=false){
  if((watch!==null&&!confirmed)||!place?.coord)return;
  if(confirmed){
   confirmedPreview=true;mainMapBrowsing=true;
   drawMapPin(place.coord);
   map?.setView([place.coord[1],place.coord[0]],15,{animate:false});
   navigationMap?.jumpTo({center:place.coord,zoom:15,bearing:0,pitch:navigationPitch?60:0,padding:{top:0,bottom:0,left:0,right:0}});
  }
  if(!$('nav-shell'))return;
  satellite?.remove();satellite=make('aside');satellite.className='destination-satellite-preview';
  const [lon,lat]=place.coord;
  const image=make('img');image.alt='Satellite map of destination';
  const w=.0028,h=.00161;
  const extent=[Math.max(-180,lon-w),Math.max(-89.99,lat-h),Math.min(180,lon+w),Math.min(89.99,lat+h)].join(',');
  image.src='https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?'+
   new URLSearchParams({bbox:extent,bboxSR:'4326',imageSR:'4326',size:'400,230',format:'jpg',f:'image'});
  const pin=make('span','📍');pin.className='destination-satellite-pin';pin.setAttribute('aria-hidden','true');
  satellite.append(image,pin,make('small','Imagery © Esri'),make('strong',place.providerAddress||place.addressLabel||place.name));
  const turn=$('nav-turn');
  if(turn&&!turn.hidden&&!confirmed)turn.append(satellite);
  else {$('nav-shell')?.append(satellite);satellite.classList.add('destination-satellite-standalone');}
  schedulePreview();
 }
 let overviewWarning,overviewTimer,selectOverview,restartOverview;
 const heldPointers=new Set();
 function closeOverview(){
  clearTimeout(overviewTimer);overviewWarning?.remove();overviewWarning=null;
  selectOverview=null;restartOverview=null;heldPointers.clear();
 }
 document.addEventListener('pointerdown',event=>{
  if(!restartOverview)return;
  heldPointers.add(event.pointerId);restartOverview();
 },true);
 for(const name of ['pointerup','pointercancel'])document.addEventListener(name,event=>{
  if(heldPointers.delete(event.pointerId))restartOverview?.();
 },true);
 document.addEventListener('touchstart',event=>{
  if(!restartOverview)return;
  for(const touch of event.changedTouches)heldPointers.add('touch:'+touch.identifier);
  restartOverview();
 },{capture:true,passive:true});
 for(const name of ['touchend','touchcancel'])document.addEventListener(name,event=>{
  for(const touch of event.changedTouches)heldPointers.delete('touch:'+touch.identifier);
  restartOverview?.();
 },{capture:true,passive:true});
 for(const name of ['wheel','keydown','visibilitychange'])document.addEventListener(name,()=>restartOverview?.(),true);
 window.addEventListener('blur',()=>{heldPointers.clear();restartOverview?.();});
 function overview(routes,index,place,token){
  closePreview();
  const shell=$('nav-shell');
  if(!shell||!place?.coord)return;
  confirmedPreview=true;mainMapBrowsing=true;
  function showWarnings(){
   overviewWarning?.remove();
   if(activeRouteVehicle!=='truck'||!window.RahyarBridgeWarnings)return;
   overviewWarning=make('div');overviewWarning.className='nav-overview-bridge-warning';
   overviewWarning.setAttribute('role','status');overviewWarning.hidden=true;
   const notice=overviewWarning;notice.onclick=()=>{notice.hidden=true;};
   shell.append(overviewWarning);
   window.RahyarBridgeWarnings.overview(routes[index],overviewWarning,true);
  }
  function finish(){
   closeOverview();window.RahyarRouteOptions?.render();
   if(token!==session||watch===null||dest!==place){closePreview();return;}
   preview(place,true);
  }
  restartOverview=()=>{
   clearTimeout(overviewTimer);
   if(!heldPointers.size&&!document.hidden)overviewTimer=setTimeout(finish,10000);
  };
  selectOverview=pick=>{
   if(token!==session||watch===null||dest!==place)return;
   if(pick!==index){chooseRoute(pick);if(routeChoices[pick]===activeNavigationRoute){index=pick;showWarnings();}}
   restartOverview();
  };
  showWarnings();
  window.RahyarRouteOptions?.fit();
  if(!navigationReady&&map){
   const coordinates=routes.filter((route,i)=>i===index||!window.RahyarRouteOptions?.blocked(route)).flatMap(route=>route.geometry.coordinates.map(([lon,lat])=>[lat,lon]));
   map.fitBounds(coordinates,{padding:[48,48],animate:false});
  }
  window.RahyarRouteOptions?.render();
  update();restartOverview();
 }
 function schedulePreview(){clearTimeout(timer);timer=setTimeout(()=>closePreview(true),7000);}
 document.addEventListener('pointerdown',()=>{if(satellite&&!confirmedPreview)schedulePreview();},{passive:true});
 const stopMarkers=new Map(),stopProjections=new Map();
 let fullStopRoute=null,stopProjectionRevision=-1;
 function clearStopMarkers(){
  for(const entry of stopMarkers.values())entry.marker.remove();
  stopMarkers.clear();
 }
 function refreshStopMarkers(host){
  const showAll=!!selectOverview||fullStopRoute===session;
  if(!host||coords.length<2||!showAll&&!$('show-route-stops-map')?.checked){
   clearStopMarkers();return;
  }
  if(stopProjectionRevision!==routeRevision){stopProjections.clear();stopProjectionRevision=routeRevision;}
  const liveStops=(window.RahyarSharedPlaces?.reportedTruckStops?.()||[]).map(stop=>{
   const key=stop.coord.join(',');
   if(!stopProjections.has(key))stopProjections.set(key,project(stop.coord));
   const match=stopProjections.get(key);
   return {...stop,kind:'small-stop',at:match.along,off:match.off};
  }).filter(stop=>stop.off<=150&&(!stop.direction||stationMatchesRoute(stop)));
  const facilities=roadFacilities.filter(place=>['truck','rest','parking','service'].includes(place.kind)&&place.off<=2500);
  const visible=new Set();
  const zoom=host.getZoom();
  const places=[...liveStops,...facilities].sort((a,b)=>a.at-b.at);
  for(const place of places){
   if(!place.coord||!Number.isFinite(place.at)||!showAll&&place.at<progress-20)continue;
   if(!showAll&&(window.RahyarPlaceGraphics?.hasVisibleLogo?.(place)||window.RahyarPlaceGraphics?.hasVisibleRoadsideSign?.(place)))continue;
   const id=place.id??[place.kind,place.coord.join(',')].join(':');
   visible.add(id);
   const type={'small-stop':'Small truck stop',truck:'Truck stop',rest:'Rest area',parking:'Truck parking',service:'Service area'}[place.kind];
   const name=place.name||type;
   let entry=stopMarkers.get(id);
   if(!entry){
    const dot=make('button');dot.type='button';dot.className='route-stop-map-dot';dot.dataset.mapPlaceTap='true';
    const label=make('span');dot.append(label);
    dot.onclick=event=>{event.stopPropagation();dot.classList.toggle('route-stop-expanded');};
    const marker=navigationReady&&navigationMap===host
     ?new maplibregl.Marker({element:dot,anchor:'center'}).setLngLat(place.coord).addTo(host)
     :L.marker([place.coord[1],place.coord[0]],{bubblingMouseEvents:false,icon:L.divIcon({html:dot,className:'route-stop-leaflet',iconSize:[18,18],iconAnchor:[9,9]})}).addTo(host);
    entry={marker,dot,label,position:place.coord.join(',')};stopMarkers.set(id,entry);
   }
   const remaining=place.at-progress;
   const distance=nearDistance(Math.abs(remaining))+(remaining<0?' behind':' ahead');
   const description=name+' · '+distance;
   const position=place.coord.join(',');
   if(entry.position!==position){
    entry.marker.setLngLat?.(place.coord);
    entry.marker.setLatLng?.([place.coord[1],place.coord[0]]);
    entry.position=position;
   }
   entry.dot.setAttribute('aria-label',description);
   entry.dot.title=description;
   entry.dot.classList.toggle('route-stop-named',zoom>=11&&!!place.name);
   entry.label.textContent=description;
  }
  for(const [id,entry] of stopMarkers)if(!visible.has(id)){entry.marker.remove();stopMarkers.delete(id);}
 }
 const cityMarkers=new Map();
 let bumpMarker,bumps=[],bumpKey,justSaved;
 function loadBumps(){
  const id=window.RahyarCloud?.user?.id;
  const key='rahyar.roadBumps.v1'+(id?'.'+id:'');
  if(key===bumpKey)return;
  bumpKey=key;bumps=[];justSaved=null;
  try{
   const stored=JSON.parse(localStorage.getItem(key)||'[]');
   if(Array.isArray(stored))bumps=stored.filter(b=>b.coord?.length===2&&b.coord.every(Number.isFinite)&&Number.isFinite(b.bearing));
  }catch{}
 }
 function writeBumps(next){
  try{localStorage.setItem(bumpKey,JSON.stringify(next));bumps=next;return true;}
  catch{message('Could not save the bump change.',true);return false;}
 }
 function addMarker(coord,element,interactive=false){
  if(navigationReady&&navigationMap&&!watchlistPlace)return new maplibregl.Marker({element,anchor:'bottom'}).setLngLat(coord).addTo(navigationMap);
  if(map)return L.marker([coord[1],coord[0]],{interactive,icon:L.divIcon({html:element,className:'trip-map-text-marker',iconSize:[0,0]})}).addTo(map);
 }
 function screenPoint(coord){
  return navigationReady&&navigationMap&&!watchlistPlace?navigationMap.project(coord):map?.latLngToContainerPoint([coord[1],coord[0]]);
 }
 function apart(marker,padding=12,vertical=0,occupied=[]){
  const node=marker?.getElement?.();if(!node?.isConnected)return;
  const view=navigationReady&&navigationMap&&!watchlistPlace?navigationMap.getContainer():map?.getContainer();
  if(!view)return;
  const root=view.getBoundingClientRect();
  const previous=Number(node.dataset.roadOffset||0);
  const graphic=node.querySelector('.map-figure-body')||node;
  const r=graphic.getBoundingClientRect();
  const previousY=Number(node.dataset.roadOffsetY||0);
  const box={x:r.left-root.left-previous,y:r.top-root.top-previousY+vertical,w:r.width,h:r.height};
  if(box.x+box.w < -154 || box.x > root.width+154 || box.y+box.h < 0 || box.y>root.height)return;
  const vehicle=lastPos||coords[0];
  const gps=vehicle?screenPoint(vehicle):null;
  // Use projected geometry, with a margin for the width of the rendered route.
  if(!projectedFrame||projectedFrame.view!==view){
   const localRoads=typeof mappedRoadSurfaces==='undefined'?[]:mappedRoadSurfaces;
   projectedFrame={view,lines:[coords.map(screenPoint).filter(Boolean),...localRoads.map(road=>road.map(p=>screenPoint([p.lon,p.lat])).filter(Boolean))]};
   requestAnimationFrame(()=>{projectedFrame=null;});
  }
  const {lines}=projectedFrame;
  const clip=(p,q,x,y,w,h)=>{
   let lo=0,hi=1;
   for(const [start,end,min,max] of [[p.x,q.x,x,x+w],[p.y,q.y,y,y+h]]){
    const d=end-start;
    if(!d){if(start<min||start>max)return false;continue;}
    const a=(min-start)/d,b=(max-start)/d;
    lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));if(lo>hi)return false;
   }
   return true;
  };
  const safe=dx=>{
   const x=box.x+dx-padding,y=box.y-padding,w=box.w+2*padding,h=box.h+2*padding;
   if(x<0||x+w>root.width||y<0||y+h>root.height)return false;
   if(occupied.some(r=>root.left+box.x+dx<r.right+6&&root.left+box.x+dx+box.w>r.left-6&&root.top+box.y<r.bottom+6&&root.top+box.y+box.h>r.top-6))return false;
   for(const line of lines)for(let i=1;i<line.length;i++)if(clip(line[i-1],line[i],x,y,w,h))return false;
   return !gps||gps.x<x||gps.x>x+w||gps.y<y||gps.y>y+h;
  };
  const offset=[0,32,-32,64,-64,104,-104,154,-154,204,-204,254,-254].find(safe);
  node.style.visibility=offset===undefined?'hidden':'';
  node.style.translate=(offset??0)+'px '+vertical+'px';
  node.dataset.roadOffsetY=String(vertical);
  node.dataset.roadOffset=String(offset??0);
 }
 function saveBump(){
  if(watch===null||isDemo||guidanceOffRoute||!lastPos||!gpsTime||Date.now()-gpsTime>15000||!coords.length)return;
  loadBumps();
  const point=project(lastPos);
  if(point.off>35)return;
  const coord=pointOnRoute(point.along),bearing=bearingBetween(pointOnRoute(Math.max(0,point.along-20)),pointOnRoute(Math.min(routeLength,point.along+20)));
  if(!coord||!Number.isFinite(bearing)||bumps.some(b=>hav(b.coord,coord)<22&&Math.abs(((b.bearing-bearing+540)%360)-180)<40))return;
  const bump={coord,bearing};
  if(writeBumps([...bumps,bump])){justSaved={bump,until:Date.now()+12000};update();message('Bump saved on this device.');}
 }
 function bumpActions(bump){
  const dialog=make('dialog');dialog.className='nav-feature-dialog';
  const remove=make('button','Delete flag'),move=make('button','Move on map'),close=make('button','Close');
  dialog.append(make('h2','Road bump flag'),remove,move,close);
  document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  remove.onclick=()=>{if(writeBumps(bumps.filter(item=>item!==bump))){justSaved=null;dialog.close();update();}};
  close.onclick=()=>dialog.close();
  move.onclick=()=>{
   const key=bumpKey;dialog.close();message('Tap the corrected bump location on the map.');
   window.RahyarMapPlaces?.pick(coord=>{
    loadBumps();if(key!==bumpKey)return;
    const moved={...bump,coord};
    if(writeBumps(bumps.map(item=>item===bump?moved:item))){
     justSaved={bump:moved,until:Date.now()+12000};update();
    }
   });
  };
  dialog.showModal();
 }
 function bumpFlag(bump){
  const flag=make('button');flag.type='button';flag.className='road-bump-flag';
  flag.setAttribute('aria-label','Hold for three seconds to edit the road bump flag');
  let timer,start;
  const cancel=()=>{clearTimeout(timer);start=null;};
  flag.onpointerdown=event=>{
   if(!event.isPrimary||event.button!==0)return;
   event.stopPropagation();start=[event.clientX,event.clientY];
   timer=setTimeout(()=>{cancel();if(flag.isConnected)bumpActions(bump);},3000);
  };
  flag.onpointermove=event=>{if(start&&Math.hypot(event.clientX-start[0],event.clientY-start[1])>10)cancel();};
  flag.onpointerup=flag.onpointercancel=flag.onpointerleave=cancel;
  flag.oncontextmenu=event=>event.preventDefault();
  flag.onclick=event=>{event.stopPropagation();if(event.detail===0)bumpActions(bump);};
  return flag;
 }
 function update(){
  loadBumps();
  const active=coords.length>1&&(watch!==null||!!dest);
  const host=navigationReady&&navigationMap&&!watchlistPlace?navigationMap:map;
  if(markerHost!==host){clearStopMarkers();cityMarkers.forEach(entry=>entry.marker.remove());cityMarkers.clear();bumpMarker?.marker?.remove();bumpMarker=null;markerHost=host;}
  refreshStopMarkers(host);
  const visible=new Set();
  const borders=active&&watch!==null&&typeof borderCrossings!=='undefined'?borderCrossings
   .filter(crossing=>crossing.at>progress)
   .map(crossing=>({coord:pointOnRoute(crossing.at),at:crossing.at,name:crossing.to.name,border:crossing.to.code})):[];
  if(active)for(const city of [...cityTargets,...borders]){
   if(city.final||!city.coord||city.at<=progress)continue;
   const id=(city.border||'city')+':'+city.coord.join(',');visible.add(id);
   let entry=cityMarkers.get(id);
   if(!entry){
    const label=make('div');label.className='route-city-map-label';
    if(city.border)label.classList.add('route-border-map-label');
    const distance=make('span');label.append(make('strong',city.en||city.name),distance);
    const marker=addMarker(city.coord,label);if(!marker)continue;
    entry={marker,distance};cityMarkers.set(id,entry);
   }
   entry.distance.textContent=new Intl.NumberFormat(document.documentElement.lang||'en',{maximumFractionDigits:1}).format((city.at-progress)/1000)+' km';
   apart(entry.marker,12,city.border?-18:0);
  }
  for(const [id,entry] of cityMarkers)if(!visible.has(id)){entry.marker.remove();cityMarkers.delete(id);}
  let upcoming;
  if(active&&watch!==null&&!isDemo&&!guidanceOffRoute)upcoming=bumps.find(b=>{
   const p=project(b.coord);if(p.off>30||p.along<=progress||p.along-progress>2000)return false;
   const bearing=bearingBetween(pointOnRoute(Math.max(0,p.along-20)),pointOnRoute(Math.min(routeLength,p.along+20)));
   return Number.isFinite(bearing)&&Math.abs(((bearing-b.bearing+540)%360)-180)<40;
  });
  if(!upcoming&&justSaved?.until>Date.now())upcoming=justSaved.bump;
  if(bumpMarker?.place!==upcoming){bumpMarker?.marker?.remove();bumpMarker=null;
   if(upcoming){const marker=addMarker(upcoming.coord,bumpFlag(upcoming),true);if(marker)bumpMarker={place:upcoming,marker};}}
  if(bumpMarker)apart(bumpMarker.marker,22);
 }
 setInterval(update,1000);
 window.RahyarTripExtras={via,remember,preview,overview,showAllStops(show){fullStopRoute=show?session:null;update();},overviewActive:()=>!!selectOverview,selectOverview(index){if(!selectOverview)return false;selectOverview(index);return true;},closePreview,confirming:()=>confirmedPreview,update,saveBump,apart,clearStops(){clearTimeout(recalculate.timer);stops.length=0;stopsRevision++;repaint();},
  get stopsRevision(){return stopsRevision;},
  passed(points){
   const remaining=stops.filter(stop=>!points.some(point=>hav(stop.coord,point.coord)<15));
   if(remaining.length===stops.length)return;
   stops.splice(0,stops.length,...remaining);repaint();
   if(routeBusy)recalculate();
  },
  snapshotStops:()=>stops.slice(),
  restoreStops(saved){
   if(!Array.isArray(saved))return;
   stops.splice(0,stops.length,...saved.filter(stop=>stop?.coord?.length===2&&stop.coord.every(Number.isFinite)).slice(0,limit));
   repaint();
  },
  add(place){
   if(!place?.coord?.every(Number.isFinite)||place.coord.length!==2)return;
   if(stops.length>=limit){message('This routing provider supports up to 14 intermediate stops.',true);return;}
   if(stops.some(stop=>hav(stop.coord,place.coord)<35)||(dest?.coord&&hav(dest.coord,place.coord)<35))return;
   stops.push(place);repaint();recalculate();message('Stop added: '+(place.addressLabel||place.name));
  }};
})();
