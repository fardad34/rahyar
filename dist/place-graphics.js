'use strict';
function bindRahyarMarkerHold(node,open){
 let timer,origin,held=false;
 const clear=()=>{clearTimeout(timer);origin=null;};
 node.addEventListener('pointerdown',event=>{
  clear();held=false;
  if(!event.isPrimary||event.button!==0)return;
  event.stopPropagation();
  origin=[event.clientX,event.clientY];
  timer=setTimeout(()=>{held=true;clear();if(node.isConnected)open();},3000);
 });
 node.addEventListener('pointermove',event=>{
  if(origin&&Math.hypot(event.clientX-origin[0],event.clientY-origin[1])>10)clear();
 });
 node.addEventListener('pointerup',event=>{
  clear();
  if(held)event.stopPropagation();
 });
 for(const type of ['pointercancel','pointerleave'])node.addEventListener(type,clear);
 node.addEventListener('click',event=>{if(held){event.preventDefault();event.stopImmediatePropagation();held=false;}},true);
 node.addEventListener('contextmenu',event=>event.preventDefault());
}

(() => {

 const brandPins=new Map();
 void window.loadFacilityCatalog?.().catch(()=>{});
 const brands=[
  ['petro.?pass','Petro‑Pass','petropass'],['\\bbvd\\b','BVD','bvd'],['flying.?j','Flying J','flyingj'],['\\bpilot\\b','Pilot','pilot'],
  ["love.s","Love’s",'loves'],['esso.*cardlock','Esso Cardlock','esso'],
  ['tim hortons','Tim Hortons','timhortons'],['mcdonald','McDonald’s','mcdonalds'],['starbucks','Starbucks','starbucks'],['wal.?mart','Walmart','walmart'],['costco','Costco','costco']
 ].map(([pattern,label,icon])=>({pattern:new RegExp(pattern,'i'),label,icon}));
 function bindBrandStop(node,place){
  let previousTap=null;
  node.addEventListener('click',event=>{
   event.stopPropagation();
   if(watch===null||!dest?.coord||isDemo||(window.rahyarMapFirst&&!window.RahyarCloud?.user)){
    previousTap=null;return;
   }
   const now=performance.now();
   if(event.detail===0||(previousTap!==null&&now-previousTap<=450)){
    previousTap=null;
    window.RahyarTripExtras?.add({name:place.name,coord:[...place.coord]});
   }else previousTap=now;
  });
  node.addEventListener('dblclick',event=>{event.preventDefault();event.stopPropagation();});
 }
 function brandPinAt(place,brand){
  const node=document.createElement('button');node.type='button';node.className='nav-brand-pin';node.title=place.name;
  bindBrandStop(node,{name:place.name||brand.label,coord:place.coord});
  if(brand.icon){
   const image=document.createElement('img');image.src='brand-icons/'+brand.icon+'.png?v='+(brand.icon==='petropass'?'20261209-petropass':'20261208-guidance');image.alt=brand.label;node.append(image);

  }else node.textContent=brand.label;
  node.setAttribute('aria-label','Add stop at '+(place.name||brand.label));
  const coord=place.coord;
  return navigationReady&&!watchlistPlace
   ?new maplibregl.Marker({element:node,anchor:'bottom',offset:[0,-38]}).setLngLat(coord).addTo(navigationMap)
   :L.marker([coord[1],coord[0]],{interactive:true,bubblingMouseEvents:false,keyboard:false,icon:L.divIcon({className:'nav-brand-leaflet',html:node,iconAnchor:[40,75]})}).addTo(map);
 }
 function petroPassInRange(distance,point,along,headingDifference){
  // Keep the mark visible at the forecourt even when the route line is on the
  // highway. A passed roadside marker still disappears as the truck moves on.
  if(distance<=100)return true;
  if(point&&point.off<=500&&point.along>=along&&point.along-along<=2000)return true;
  return distance<=2000&&headingDifference<=98&&(!point||point.along>=along);
 }
 function updateBrands(onRoute){
  const candidates=[];
  if(map&&roadPositionFresh()){
   const commercial=place=>place.commercialDiesel||place.kind==='diesel'||place.commercial===true||
    (place.kind==='truck'&&brands.slice(0,6).some(brand=>brand.pattern.test(place.brand||place.name)));
   candidates.push(...roadFacilities.filter(commercial));
   candidates.push(...(window.RahyarSharedPlaces?.nearbyFuel()||[]));
   for(const place of window.RAHYAR_FACILITY_CATALOG?.facilities||[]){
    if(commercial(place)&&hav(lastPos,place.coord)<=2000)candidates.push(place);
   }
   for(const node of mappedBrandPlaces){
    if(node.tags.access==='private'||node.tags.access==='no')continue;
    candidates.push({name:node.tags.name||node.tags.brand,brand:node.tags.brand||node.tags.operator,coord:[node.lon,node.lat]});
   }
  }
  const dryden=window.RAHYAR_FACILITY_CATALOG?.facilities.find(place=>place.sourceId==='dryden-petro-pass');
  const normalized=dryden?candidates.map(place=>
   place.coord?.every(Number.isFinite)&&/petro.?pass/i.test((place.brand||'')+' '+(place.name||''))&&hav(place.coord,dryden.coord)<=110?dryden:place
  ):candidates;
  const visible=new Set(),shown=[];
  for(const place of normalized){
   const brand=brands.find(b=>b.pattern.test(place.brand||'')||b.pattern.test(place.name||''));
   if(!brand||!place.coord?.every(Number.isFinite))continue;
   const distance=hav(lastPos,place.coord);
   const retail=brands.indexOf(brand)>=6,range=2000;
   if(distance>range+250)continue;
   const point=onRoute?project(place.coord):null;
   const bearing=!retail&&distance>40&&lastSpeedMps>=3&&Number.isFinite(gpsTravelHeading)
    ?bearingBetween(lastPos,place.coord):NaN;
   const headingDifference=Number.isFinite(bearing)?Math.abs(((bearing-gpsTravelHeading+540)%360)-180):0;
   if(retail){if(distance>range)continue;}
   else if(brand.icon==='petropass'){
    if(!petroPassInRange(distance,point,progress,headingDifference))continue;
   }else if(point?(point.off>350||point.along<progress||point.along-progress>range):distance>range||headingDifference>98)continue;
   if(shown.some(item=>item.brand===brand&&hav(item.coord,place.coord)<35))continue;
   shown.push({brand,coord:place.coord});
   const id=[brand.label,...place.coord,navigationReady&&!watchlistPlace].join(':');
   visible.add(id);
   if(!brandPins.has(id))brandPins.set(id,brandPinAt(place,brand));
  }
  for(const [id,marker] of brandPins)if(!visible.has(id)){marker.remove();brandPins.delete(id);}
 }
 const figures=new Map(),figureState=new Map(),passed=new Set();
 let figureSession,recentTruckStop;
 let arrivalMarker=null,arrivalTimer=null;
 function graphic(kind,label){
  const node=document.createElement('div');
  node.className='seelane-place-figure';
  node.setAttribute('role','img');node.setAttribute('aria-label',label);
  const character=kind==='scale'?'inspection':kind==='small-stop'?'rest':kind;
  node.dataset.character=character;
  const src='map-figures/'+character+'.webp';
  const body=document.createElement('img');body.src=src;body.alt='';body.className='map-figure-body';
  const hand=body.cloneNode();hand.className='map-figure-hand';hand.setAttribute('aria-hidden','true');
  node.append(body,hand);
  return node;
 }
 function roadsidePoint(at,side=1){
  const coord=pointOnRoute(at),heading=bearingBetween(pointOnRoute(at-22),pointOnRoute(at+22));
  if(!coord||!Number.isFinite(heading))return coord;
  const right=(heading+side*90)*Math.PI/180;
  const shoulderOffset=21;
  const east=Math.sin(right)/(111320*Math.max(.1,Math.cos(coord[1]*Math.PI/180))),north=Math.cos(right)/111320;
  return [coord[0]+east*shoulderOffset,coord[1]+north*shoulderOffset];
 }
 function nearbyCityEntry(){
  if(typeof cityTargets==='undefined'||!Array.isArray(cityTargets)||typeof activeCityBoundaries==='undefined'||!activeCityBoundaries.size)return null;
  const start=Math.max(0,progress),end=Math.min(routeLength,progress+1000);
  for(const city of cityTargets){
   if(!city.coord||hav(lastPos,city.coord)>24000)continue;
   for(const area of activeCityBoundaries.get(searchKey(city.en||city.name))||[]){
    if(!cityBoundaryContains(area.rings,city.coord)||cityBoundaryContains(area.rings,pointOnRoute(start)))continue;
    let previous=start;
    for(let at=Math.min(start+75,end);at>previous;at=Math.min(at+75,end)){
     if(cityBoundaryContains(area.rings,pointOnRoute(at))){
      let lo=previous,hi=at;
      while(hi-lo>3){const mid=(lo+hi)/2;if(cityBoundaryContains(area.rings,pointOnRoute(mid)))hi=mid;else lo=mid;}
      return {at:Math.ceil(hi/10)*10,name:city.en||city.name};
     }
     previous=at;
    }
   }
  }
  return null;
 }
 function place(coord,kind,label,stop){
  const sign=kind==='speed'||kind==='city'||kind==='exit'||kind==='brake';
  const node=sign?document.createElement('div'):graphic(kind,label);
  if(stop?.confirmed)node.classList.add('nav-confirmed-truck-stop');
  if(stop&&(stop.actions||stop.editActions))bindStopFigure(node,stop);
  if(sign){
   if(kind==='speed')node.style.setProperty('--posted-speed-diameter',($('nav-shell')?.querySelector('.nav-current-speed')?.getBoundingClientRect().width||76)+'px');
   node.className='nav-posted-sign '+(kind==='speed'?'nav-road-speed-post':kind==='exit'?'nav-city-post nav-exit-post':kind==='brake'?'nav-city-post nav-brake-post':'nav-city-post');
   node.setAttribute('role','img');node.setAttribute('aria-label',kind==='speed'?'Upcoming speed limit '+label+' '+speedUnit():kind==='exit'||kind==='brake'?label:'Entering '+label);
   const face=document.createElement('span');face.textContent=label;node.append(face);
  }
  if(navigationReady&&!watchlistPlace){
   const anchor=document.createElement('div');
   anchor.className='rahyar-figure-anchor';
   anchor.append(node);
   return new maplibregl.Marker({element:anchor,anchor:'bottom'}).setLngLat(coord).addTo(navigationMap);
  }
  return L.marker([coord[1],coord[0]],{interactive:!!stop,icon:L.divIcon({className:'seelane-figure-marker',html:node,iconSize:[sign?138:144,sign?156:163],iconAnchor:[sign?69:72,sign?156:163]})}).addTo(map);
 }
 function bindStopFigure(node,stop){
  node.tabIndex=0;node.setAttribute('role','button');node.classList.add('editable-map-figure');
  function open(editing){
   if(document.querySelector('dialog[open]'))return;
   const dialog=document.createElement('dialog');dialog.className='nav-feature-dialog';
   const close=document.createElement('button');close.type='button';close.textContent='Close';close.onclick=()=>dialog.close();
   const actions=editing&&stop.editActions?stop.editActions:stop.actions;
   if(!actions)return;
   dialog.append(actions(()=>dialog.close()),close);
   dialog.addEventListener('close',()=>dialog.remove(),{once:true});
   document.body.append(dialog);dialog.showModal();
  }
  node.onclick=event=>{event.stopPropagation();if(!stop.editing)open(false);};
  node.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open(!!stop.editActions);}};
  if(stop.editActions)bindRahyarMarkerHold(node,()=>open(true));
 }
 function update(){
  const live=map&&watch!==null&&!isDemo&&!guidanceOffRoute&&gpsTime&&Date.now()-gpsTime<=15000;
  updateBrands(live);
  if(figureSession!==session){
   figureSession=session;
   for(const marker of figures.values())marker.remove();
   figures.clear();figureState.clear();passed.clear();
  }
  const visible=new Set();
  const editingStops=window.RahyarSharedPlaces?.editableTruckStops?.()??null;
  const reportedStops=window.RahyarSharedPlaces?.reportedTruckStops?.()||[];
  const renderer=navigationReady&&!watchlistPlace?'3d':'2d';
  function show(coord,kind,label,stop,remaining=1000,identity=label){
   if(!coord)return;
   const id=[stop?.editing?'edit':'road',kind,stop?.id||identity].join(':');
   if(passed.has(id)&&!stop?.confirmed)return;
   visible.add(id);
   let state=figureState.get(id);
   if(!state){
    state={coord:[...coord],kind,label,stop,entryDistance:Math.max(remaining,71),scale:stop?.editing||stop?.confirmed||kind==='speed'?1:1/3};
    figureState.set(id,state);
   }else if(stop&&hav(state.coord,coord)>1){
    state.coord=[...coord];
    state.renderer=null;
   }
   if(stop){
    if(!!state.stop?.editActions!==!!stop.editActions||!!state.stop?.confirmed!==!!stop.confirmed)state.renderer=null;
    if(stop.confirmed)state.scale=1;
    state.stop=stop;
   }
   paint(id,state,remaining);
  }
  function paint(id,state,remaining){
   if(state.renderer!==renderer){
    figures.get(id)?.remove();
    figures.set(id,place(state.coord,state.kind,state.label,state.stop));
    state.renderer=renderer;
   }
   if(state.kind!=='speed'&&!state.stop?.editing&&state.entryDistance>70){
    const approached=Math.max(0,Math.min(1,(state.entryDistance-remaining)/(state.entryDistance-70)));
    state.scale=Math.max(state.scale,(1+2*approached)/3);
   }
   const node=figures.get(id).getElement?.();
   node?.style.setProperty('--rahyar-roadside-scale',String(state.scale));
  }
  if(map&&editingStops)for(const stop of editingStops)show(stop.coord,'small-stop','Edit reported truck stop',stop);
  const confirmation=recentTruckStop?.session===session&&recentTruckStop.until>Date.now()?recentTruckStop:null;
  if(map&&confirmation)show(confirmation.coord,'small-stop','Truck stop saved',confirmation,70);
  if(live){
   const brake=typeof nextBrakeCheck==='function'&&activeRouteVehicle==='truck'?nextBrakeCheck(2000):null;
   if(brake)show(roadsidePoint(brake.at),'brake','BRAKE CHECK',null,brake.at-progress,brake.sourceId||brake.osmId||brake.coord?.join(',')||brake.name||'brake');
   const exit=typeof junctionManeuverType==='function'&&typeof routeManeuvers!=='undefined'&&routeManeuvers.find(step=>
    step.at>progress&&step.at-progress<=1000&&junctionManeuverType(step)==='off ramp');
   if(exit){
    const number=exit.speech?.exit,road=exit.destinations||exit.speech?.road;
    const label=number?'EXIT '+number+(road?' · '+road:''):road||'Exit';
    const direction=exit.direction||exit.speech?.modifier||'';
    show(roadsidePoint(exit.at,direction.includes('left')?-1:1),'exit',label,null,exit.at-progress);
   }
   const speed=typeof speedContext==='function'?speedContext():null;
   if(Number.isFinite(lastAccuracyMeters)&&lastAccuracyMeters<=35&&speed?.next&&speed.distance>0&&speed.distance<=1000){
    show(roadsidePoint(speed.next.start),'speed',limitDisplay(speed.next.limit));
   }
   const entering=nearbyCityEntry();
   if(entering)show(roadsidePoint(entering.at),'city',entering.name,null,entering.at-progress);
   for(const facility of roadFacilities){
    if(!facility.coord||facility.at<progress||facility.at-progress>1000||facility.off>180)continue;
    if(facility.osmType==='seelane'&&facility.name==='Truck stop reported from road')continue;
    const kind=isGovernmentFacility(facility)?'inspection':facility.kind;
    const shared=facility.osmType==='seelane'?window.RahyarSharedPlaces?.figureActions?.(facility.osmId):null;
    if(kind==='diesel'||kind==='fuel')show(facility.coord,'fuel',facility.name,shared,facility.at-progress,facility.osmId||facility.name);
    if(['inspection','scale','truck','rest'].includes(kind))show(facility.coord,kind,facility.name,shared,facility.at-progress,facility.osmId||facility.name);
   }
   for(const stop of editingStops?[]:reportedStops){
    if(stop.id===confirmation?.id)continue;
    const {coord,direction}=stop;
    if(hav(lastPos,coord)>3250)continue;
    const point=project(coord);
    if(point.off<=100&&point.along>=progress&&point.along-progress<=3000&&(!direction||stationMatchesRoute({direction,at:point.along,off:point.off}))){
     show(coord,'small-stop','Driver-reported truck stop',stop,point.along-progress);
    }
   }
   for(const report of window.RahyarCloud?.reports||[]){
    if(report.category!=='police'||!Number.isFinite(report.longitude)||!Number.isFinite(report.latitude))continue;
    const point=project([report.longitude,report.latitude]);
    if(point.off<=100&&point.along>progress&&point.along-progress<=1000)show(roadsidePoint(point.along),'police','Driver-reported police',null,point.along-progress,report.id||[report.longitude,report.latitude].join(','));
   }
   if(dest?.coord&&routeLength-progress>0&&routeLength-progress<=1000)show(dest.coord,'arrival','Destination',null,routeLength-progress);
  }
  for(const [id,state] of figureState){
   if(visible.has(id))continue;
   if(state.stop?.confirmed){
    figures.get(id)?.remove();figures.delete(id);figureState.delete(id);
    continue;
   }
   const removedStop=state.kind==='small-stop'&&!reportedStops.some(stop=>stop.id===state.stop?.id);
   const removedShared=state.stop?.shared&&!window.RahyarSharedPlaces?.figureActions?.(state.stop.id);
   if(watch!==null&&state.kind!=='speed'&&!state.stop?.editing&&!(editingStops&&state.kind==='small-stop')&&!removedStop&&!removedShared&&coords.length>1){
    const point=project(state.coord);
    const remaining=point.along-progress;
    if(!live||point.off<600&&remaining>-Math.max(85,(lastAccuracyMeters||0)*2)&&remaining<3800){
     paint(id,state,remaining);
     continue;
    }
    if(remaining<=-85)passed.add(id);
   }
   figures.get(id)?.remove();figures.delete(id);figureState.delete(id);
  }
  alignRoadside();alignBrandPins();
  if(navigationMap&&navigationMap!==collisionMap){collisionMap=navigationMap;collisionMap.on('move',scheduleAlignment);}
  if(map&&map!==collisionLeaflet){collisionLeaflet=map;map.on('move zoom',scheduleAlignment);}
 }
 let collisionMap=null,collisionLeaflet=null,alignmentFrame;
 function scheduleAlignment(){
  if(alignmentFrame)return;
  alignmentFrame=requestAnimationFrame(()=>{alignmentFrame=null;alignRoadside();alignBrandPins();});
 }
 function truckStopSide(heading,direction){
  const bearings={Northbound:0,Eastbound:90,Southbound:180,Westbound:270};
  const destination=bearings[direction];
  return Number.isFinite(heading)&&Number.isFinite(destination)&&
    Math.abs(((destination-heading+540)%360)-180)>90?-1:1;
 }
 function alignRoadside(){
  const useGL=navigationReady&&!watchlistPlace;
  const view=useGL?navigationMap:map;
  if(!view?.getContainer||coords.length<2)return;
  const container=view.getContainer().getBoundingClientRect();
  const pixel=coord=>useGL?view.project(coord):view.latLngToContainerPoint([coord[1],coord[0]]);
  const gap=96/2.54+(Number(routeLineWidth)||6)/2+3;
  for(const [id,state] of figureState){
   if(state.stop?.editing||!['city','exit','brake','speed','small-stop','police'].includes(state.kind))continue;
   const anchor=figures.get(id)?.getElement?.();
   const art=anchor?.querySelector('.map-figure-body,.nav-posted-sign');
   if(!anchor?.isConnected||!art)continue;
   const match=project(state.coord),at=match.along;
   const center=pixel(pointOnRoute(at));
   const beforeCoord=pointOnRoute(Math.max(0,at-24)),afterCoord=pointOnRoute(Math.min(routeLength,at+24));
   const before=pixel(beforeCoord),after=pixel(afterCoord);
   const dx=after.x-before.x,dy=after.y-before.y,length=Math.hypot(dx,dy);
   if(length<.01)continue;
   let nx=-dy/length,ny=dx/length;
   if(state.kind==='small-stop'?truckStopSide(bearingBetween(beforeCoord,afterCoord),state.stop?.direction)<0:nx<0){
    nx=-nx;ny=-ny;
   }
   const bounds=art.getBoundingClientRect();
   const x=Number(anchor.dataset.roadOffset||0),y=Number(anchor.dataset.roadOffsetY||0);
   const corners=[bounds.left,bounds.right].flatMap(left=>[bounds.top,bounds.bottom].map(top=>
     (left-container.left-x-center.x)*nx+(top-container.top-y-center.y)*ny));
   const shift=gap-Math.min(...corners);
   anchor.dataset.roadOffset=String(nx*shift);anchor.dataset.roadOffsetY=String(ny*shift);
   anchor.style.translate=(nx*shift)+'px '+(ny*shift)+'px';
  }
 }
 function alignBrandPins(){
  const obstacles=[...figures.values()].map(marker=>marker.getElement?.()).filter(node=>node?.classList?.contains('seelane-place-figure')||node?.querySelector?.('.seelane-place-figure')).map(node=>(node.querySelector('.seelane-place-figure')||node).getBoundingClientRect());
  for(const marker of brandPins.values()){
   const anchor=marker.getElement?.(),label=anchor?.matches('.nav-brand-pin')?anchor:anchor?.querySelector('.nav-brand-pin');
   if(!label)continue;
   label.style.translate='';
   if(label===anchor){label.dataset.roadOffset='0';label.dataset.roadOffsetY='0';}
   const bounds=label.getBoundingClientRect();
   let delta=0;
   for(const person of obstacles){
    if(bounds.left<person.right+5&&bounds.right>person.left-5&&bounds.bottom>person.top-5&&bounds.top<person.bottom+5){
     delta=Math.min(delta,person.top-bounds.bottom-6);
    }
   }
   if(watch!==null&&coords.length>1)window.RahyarTripExtras?.apart(marker,12,delta);
   else if(delta)label.style.translate='0 '+delta+'px';
  }
 }
 function arrival(coord){
  if(!coord||!map)return;
  arrivalMarker?.remove();clearTimeout(arrivalTimer);
  arrivalMarker=place(coord,'arrival','Arrived at destination');
  arrivalTimer=setTimeout(()=>{arrivalMarker?.remove();arrivalMarker=null;},4500);
 }
 function confirmTruckStop(id,coord,direction){
  recentTruckStop={id,coord,direction,confirmed:true,session,until:Date.now()+7000};
  update();
 }
 window.RahyarPlaceGraphics={update,arrival,confirmTruckStop};
})();
