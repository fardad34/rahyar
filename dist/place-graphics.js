'use strict';
(() => {

 const brandPins=new Map();
 void window.loadFacilityCatalog?.().catch(()=>{});
 const brands=[
  ['petro.?pass','Petro‑Pass','petropass'],['\\bbvd\\b','BVD','bvd'],['flying.?j','Flying J','flyingj'],['\\bpilot\\b','Pilot','pilot'],
  ["love.s","Love’s",'loves'],['esso.*cardlock','Esso Cardlock','esso'],
  ['tim hortons','Tim Hortons','timhortons'],['mcdonald','McDonald’s','mcdonalds'],['starbucks','Starbucks','starbucks'],['wal.?mart','Walmart','walmart'],['costco','Costco','costco']
 ].map(([pattern,label,icon])=>({pattern:new RegExp(pattern,'i'),label,icon}));
 function brandPinAt(place,brand){
  const node=document.createElement('div');node.className='nav-brand-pin';node.title=place.name;
  if(brand.icon){
   const image=document.createElement('img');image.src='brand-icons/'+brand.icon+'.png?v='+(brand.icon==='petropass'?'20261209-petropass':'20261208-guidance');image.alt=brand.label;node.append(image);

  }else node.textContent=brand.label;
  node.setAttribute('aria-label',brand.label);
  const coord=place.coord;
  return navigationReady&&!watchlistPlace
   ?new maplibregl.Marker({element:node,anchor:'bottom',offset:[0,-38]}).setLngLat(coord).addTo(navigationMap)
   :L.marker([coord[1],coord[0]],{interactive:false,icon:L.divIcon({className:'nav-brand-leaflet',html:node,iconAnchor:[40,75]})}).addTo(map);
 }
 function petroPassInRange(distance,point,along,headingDifference){
  // Keep the mark visible at the forecourt even when the route line is on the
  // highway. A passed roadside marker still disappears as the truck moves on.
  if(distance<=100)return true;
  if(point&&point.off<=500&&point.along>=along&&point.along-along<=500)return true;
  return distance<=500&&headingDifference<=98&&(!point||point.along>=along);
 }
 function updateBrands(onRoute){
  const candidates=[];
  if(map&&roadPositionFresh()){
   const commercial=place=>place.commercialDiesel||place.kind==='diesel'||place.commercial===true||
    (place.kind==='truck'&&brands.slice(0,6).some(brand=>brand.pattern.test(place.brand||place.name)));
   candidates.push(...roadFacilities.filter(commercial));
   candidates.push(...(window.RahyarSharedPlaces?.nearbyFuel()||[]));
   for(const place of window.RAHYAR_FACILITY_CATALOG?.facilities||[]){
    if(commercial(place)&&hav(lastPos,place.coord)<=750)candidates.push(place);
   }
   for(const node of mappedBrandPlaces){
    if(node.tags.access==='private'||node.tags.access==='no')continue;
    candidates.push({name:node.tags.name||node.tags.brand,brand:node.tags.brand||node.tags.operator,coord:[node.lon,node.lat]});
   }
  }
  const visible=new Set(),shown=[];
  for(const place of candidates){
   const brand=brands.find(b=>b.pattern.test(place.brand||'')||b.pattern.test(place.name||''));
   if(!brand||!place.coord?.every(Number.isFinite))continue;
   const distance=hav(lastPos,place.coord);
   const retail=brands.indexOf(brand)>=6,range=retail?2000:500;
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
 const figures=new Map();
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
  let shoulderOffset=21;
  const east=Math.sin(right)/(111320*Math.max(.1,Math.cos(coord[1]*Math.PI/180))),north=Math.cos(right)/111320;
  if(navigationReady&&navigationMap?.project){
   const a=navigationMap.project(coord),b=navigationMap.project([coord[0]+east*shoulderOffset,coord[1]+north*shoulderOffset]);
   const pixelGap=Math.hypot(b.x-a.x,b.y-a.y);
   if(pixelGap>1&&pixelGap<22)shoulderOffset=Math.min(65,shoulderOffset*22/pixelGap);
  }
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
  if(stop)bindStopFigure(node,stop);
  if(sign){
   if(kind==='speed')node.style.setProperty('--posted-speed-diameter',($('nav-shell')?.querySelector('.nav-current-speed')?.getBoundingClientRect().width||76)+'px');
   node.className='nav-posted-sign '+(kind==='speed'?'nav-road-speed-post':kind==='exit'?'nav-city-post nav-exit-post':kind==='brake'?'nav-city-post nav-brake-post':'nav-city-post');
   node.setAttribute('role','img');node.setAttribute('aria-label',kind==='speed'?'Upcoming speed limit '+label+' '+speedUnit():kind==='exit'||kind==='brake'?label:'Entering '+label);
   const face=document.createElement('span');face.textContent=label;node.append(face);
  }
  if(navigationReady&&!watchlistPlace){
   const accessibleLabel=node.getAttribute('aria-label');
   const marker=new maplibregl.Marker({element:node,anchor:'bottom'}).setLngLat(coord).addTo(navigationMap);
   node.setAttribute('aria-label',accessibleLabel);
   return marker;
  }
  return L.marker([coord[1],coord[0]],{interactive:!!stop,icon:L.divIcon({className:'seelane-figure-marker',html:node,iconSize:[sign?138:144,sign?156:163],iconAnchor:[sign?69:72,sign?156:163]})}).addTo(map);
 }
 function figurePreferences(){
  const key='rahyar.figureOverrides.v1.'+(window.RahyarCloud?.user?.id||'guest');
  let values={};
  try{values=JSON.parse(localStorage.getItem(key)||'{}')||{};}catch{}
  return {values,save(id,value){
   try{localStorage.setItem(key,JSON.stringify({...values,[id]:value}));update();}
   catch{message('This device could not save the figure change.',true);}
  }};
 }
 function personalFigureActions(label,id,close){
  const panel=document.createElement('div'),title=document.createElement('strong');
  title.textContent=label;panel.append(title);
  for(const [text,action] of [
   ['Hide on my map',()=>figurePreferences().save(id,{hidden:true})],
   ['Move on my map',()=>{message('Tap the new location for this figure.');window.RahyarMapPlaces?.pick(coord=>figurePreferences().save(id,{coord}));}]
  ]){
   const button=document.createElement('button');button.textContent=text;button.type='button';
   button.onclick=()=>{close();action();};panel.append(button);
  }
  return panel;
 }
 function bindStopFigure(node,stop){
  node.tabIndex=0;node.setAttribute('role','button');node.classList.add('editable-map-figure');
  let timer,origin,editHeld=false;
  function cancel(){clearTimeout(timer);origin=null;editHeld=false;}
  function open(){
   const dialog=document.createElement('dialog');dialog.className='nav-feature-dialog';
   const close=document.createElement('button');close.type='button';close.textContent='Close';close.onclick=()=>dialog.close();
   dialog.append(stop.actions(()=>dialog.close()),close);
   dialog.addEventListener('close',()=>dialog.remove(),{once:true});
   document.body.append(dialog);dialog.showModal();
  }
  node.onclick=event=>{event.stopPropagation();if(!stop.editing&&!node.closest('dialog')&&!document.querySelector('dialog[open]'))open();};
  node.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open();}};
  node.onpointerdown=event=>{
   if(!event.isPrimary||event.button!==0)return;
   event.stopPropagation();cancel();origin=[event.clientX,event.clientY];
   timer=setTimeout(()=>{if(stop.editing)editHeld=true;else{cancel();if(node.isConnected)open();}},3000);
  };
  node.onpointermove=event=>{if(origin&&Math.hypot(event.clientX-origin[0],event.clientY-origin[1])>10)cancel();};
  node.onpointerup=()=>{
   const ready=editHeld;cancel();
   if(ready)setTimeout(()=>{if(node.isConnected&&!document.querySelector('dialog[open]'))open();},0);
  };
  node.onpointercancel=node.onpointerleave=cancel;
  node.oncontextmenu=event=>event.preventDefault();
 }
 function update(){
  const live=map&&watch!==null&&!isDemo&&!guidanceOffRoute&&gpsTime&&Date.now()-gpsTime<=15000;
  updateBrands(live);
  const visible=new Set(),prefs=figurePreferences().values;
  const editingStops=window.RahyarSharedPlaces?.editableTruckStops?.()??null;
  function show(coord,kind,label,stop){
   if(!coord)return;
   const person=!['city','exit','brake','speed'].includes(kind);
   const key=[kind,label,...coord.map(value=>value.toFixed(4))].join(':');
   if(person&&!stop&&prefs[key]?.hidden)return;
   const display=person&&!stop&&prefs[key]?.coord||coord;
   const id=[stop?.editing?'edit':[session,routeRevision],kind,stop?.id,...display,navigationReady&&!watchlistPlace].join(':');
   visible.add(id);
   const actions=stop||(person?{actions:close=>personalFigureActions(label,key,close)}:null);
   if(!figures.has(id))figures.set(id,place(display,kind,label,actions));
  }
  if(map&&editingStops)for(const stop of editingStops)show(stop.coord,'small-stop','Edit reported truck stop',stop);
  if(live){
   const brake=typeof nextBrakeCheck==='function'&&activeRouteVehicle==='truck'?nextBrakeCheck(2000):null;
   if(brake)show(roadsidePoint(brake.at),'brake','BRAKE CHECK');
   const exit=typeof junctionManeuverType==='function'&&typeof routeManeuvers!=='undefined'&&routeManeuvers.find(step=>
    step.at>progress&&step.at-progress<=1000&&junctionManeuverType(step)==='off ramp');
   if(exit){
    const number=exit.speech?.exit,road=exit.destinations||exit.speech?.road;
    const label=number?'EXIT '+number+(road?' · '+road:''):road||'Exit';
    const direction=exit.direction||exit.speech?.modifier||'';
    show(roadsidePoint(exit.at,direction.includes('left')?-1:1),'exit',label);
   }
   const speed=typeof speedContext==='function'?speedContext():null;
   if(Number.isFinite(lastAccuracyMeters)&&lastAccuracyMeters<=35&&speed?.next&&speed.distance>0&&speed.distance<=1000){
    show(roadsidePoint(speed.next.start),'speed',limitDisplay(speed.next.limit));
   }
   const entering=nearbyCityEntry();
   if(entering)show(roadsidePoint(entering.at),'city',entering.name);
   for(const facility of roadFacilities){
    if(!facility.coord||facility.at<progress||facility.at-progress>1000||facility.off>180)continue;
    if(facility.osmType==='seelane'&&facility.name==='Truck stop reported from road')continue;
    const kind=isGovernmentFacility(facility)?'inspection':facility.kind;
    if(kind==='diesel'||kind==='fuel')show(roadsidePoint(facility.at,-1),'fuel',facility.name);
    if(['inspection','scale','truck','rest'].includes(kind))show(facility.coord,kind,facility.name);
   }
   for(const stop of editingStops?[]:window.RahyarSharedPlaces?.reportedTruckStops?.()||[]){
    const {coord,direction}=stop;
    if(hav(lastPos,coord)>3250)continue;
    const point=project(coord);
    if(point.off<=100&&point.along>=progress&&point.along-progress<=3000&&(!direction||stationMatchesRoute({direction,at:point.along,off:point.off}))){
     show(roadsidePoint(point.along),'small-stop','Driver-reported truck stop',stop);
    }
   }
   for(const report of window.RahyarCloud?.reports||[]){
    if(report.category!=='police'||!Number.isFinite(report.longitude)||!Number.isFinite(report.latitude))continue;
    const point=project([report.longitude,report.latitude]);
    if(point.off<=100&&point.along>progress&&point.along-progress<=1000)show(roadsidePoint(point.along),'police','Driver-reported police');
   }
   if(dest?.coord&&routeLength-progress>0&&routeLength-progress<=1000)show(dest.coord,'arrival','Destination');
  }
  for(const [id,marker] of figures)if(!visible.has(id)){marker.remove();figures.delete(id);}
  alignBrandPins();
  if(navigationMap&&navigationMap!==collisionMap){collisionMap=navigationMap;collisionMap.on('move',scheduleAlignment);}
  if(map&&map!==collisionLeaflet){collisionLeaflet=map;map.on('move zoom',scheduleAlignment);}
 }
 let collisionMap=null,collisionLeaflet=null,alignmentFrame;
 function scheduleAlignment(){
  if(alignmentFrame)return;
  alignmentFrame=requestAnimationFrame(()=>{alignmentFrame=null;alignBrandPins();});
 }
 function alignBrandPins(){
  const occupied=[];
  if(watch!==null&&coords.length>1)for(const marker of figures.values()){
   const figure=marker.getElement?.();if(!figure)continue;
   const isPerson=figure.matches('.seelane-place-figure')||figure.querySelector('.seelane-place-figure');
   window.RahyarTripExtras?.apart(marker,isPerson?36:12,0,isPerson?occupied:[]);
   if(isPerson&&figure.style.visibility!=='hidden')occupied.push(figure.getBoundingClientRect());
  }
  const obstacles=[...figures.values()].map(marker=>marker.getElement?.()).filter(node=>node?.classList?.contains('seelane-place-figure')||node?.querySelector?.('.seelane-place-figure')).map(node=>node.getBoundingClientRect());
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
 window.RahyarPlaceGraphics={update,arrival};
})();
