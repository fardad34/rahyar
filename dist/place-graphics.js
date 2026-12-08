'use strict';
(() => {
 const colors={inspection:'#2889dd',scale:'#2889dd',truck:'#c93a43',rest:'#37bb79',arrival:'#9a65d4'};
 const brandPins=new Map();
 void window.loadFacilityCatalog?.().catch(()=>{});
 const brands=[
  ['petro.?pass','Petro‑Pass','petropass'],['\\bbvd\\b','BVD','bvd'],['flying.?j','Flying J','flyingj'],['\\bpilot\\b','Pilot'],
  ["love.s","Love’s"],['esso.*cardlock','Esso Cardlock'],
  ['tim hortons','Tim Hortons','timhortons'],['mcdonald','McDonald’s','mcdonalds'],['starbucks','Starbucks','starbucks'],['wal.?mart','Walmart','walmart'],['costco','Costco','costco']
 ].map(([pattern,label,icon])=>({pattern:new RegExp(pattern,'i'),label,icon}));
 function brandPinAt(place,brand){
  const node=document.createElement('div');node.className='nav-brand-pin';node.title=place.name;
  if(brand.icon){
   const image=document.createElement('img');image.src='brand-icons/'+brand.icon+'.png?v=20261208';image.alt=brand.label;node.append(image);
   if(['petropass','bvd'].includes(brand.icon))node.append(document.createTextNode(brand.label));
  }else node.textContent=brand.label;
  const coord=place.coord;
  return navigationReady&&!watchlistPlace
   ?new maplibregl.Marker({element:node,anchor:'bottom',offset:[0,-38]}).setLngLat(coord).addTo(navigationMap)
   :L.marker([coord[1],coord[0]],{interactive:false,icon:L.divIcon({className:'nav-brand-leaflet',html:node,iconAnchor:[40,75]})}).addTo(map);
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
   if(retail?distance>2000:point?(point.off>350||point.along<progress||point.along-progress>range):distance>range)continue;
   if(!retail&&!point&&distance>40&&lastSpeedMps>=3&&Number.isFinite(gpsTravelHeading)){
    const bearing=bearingBetween(lastPos,place.coord);
    if(Number.isFinite(bearing)&&Math.abs(((bearing-gpsTravelHeading+540)%360)-180)>98)continue;
   }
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
  node.innerHTML='<svg viewBox="0 0 72 82" aria-hidden="true"><ellipse cx="34" cy="76" rx="24" ry="5" fill="#0b1f3c" opacity=".3"/><path d="M26 52v19m16-19v19" stroke="#102644" stroke-width="11" stroke-linecap="round"/><rect x="18" y="33" width="34" height="27" rx="10" fill="'+colors[kind]+'"/><circle cx="34" cy="23" r="12" fill="#ffceaa"/><path d="M22 21v-5a12 12 0 0 1 24 0v5z" fill="'+colors[kind]+'"/><path d="M29 25h1m8 0h1" stroke="#142139" stroke-width="2.5" stroke-linecap="round"/><g class="seelane-wave"><path d="M47 40l10-5 5-14" fill="none" stroke="'+colors[kind]+'" stroke-width="8" stroke-linecap="round"/><circle cx="62" cy="18" r="5" fill="#ffceaa"/>'+(kind==='arrival'?'<path d="M62 20V1m0 0h8v11h-8" stroke="#182741" stroke-width="2" fill="#ff9429"/>':'')+'</g></svg>';
  if(kind==='arrival')node.querySelector('svg').insertAdjacentHTML('beforeend','<path d="M20 16l-2-9 8 4 8-7 8 7 8-4-3 9z" fill="#f6c65b" stroke="#563624"/><path d="M20 21q-8 13 0 21M47 21q8 13 0 21" fill="none" stroke="#5d3124" stroke-width="4"/><path d="M25 47l-9 16h36L43 47" fill="#9a65d4"/>');
  return node;
 }
 function roadsidePoint(at,side=1){
  const coord=pointOnRoute(at),heading=bearingBetween(pointOnRoute(at-22),pointOnRoute(at+22));
  if(!coord||!Number.isFinite(heading))return coord;
  const right=(heading+side*90)*Math.PI/180;
  let shoulderOffset=34;
  const east=Math.sin(right)/(111320*Math.max(.1,Math.cos(coord[1]*Math.PI/180))),north=Math.cos(right)/111320;
  if(navigationReady&&navigationMap?.project){
   const a=navigationMap.project(coord),b=navigationMap.project([coord[0]+east*shoulderOffset,coord[1]+north*shoulderOffset]);
   const pixelGap=Math.hypot(b.x-a.x,b.y-a.y);
   if(pixelGap>1&&pixelGap<32)shoulderOffset=Math.min(170,shoulderOffset*32/pixelGap);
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
 function place(coord,kind,label){
  const sign=kind==='speed'||kind==='city'||kind==='exit'||kind==='brake';
  const node=sign?document.createElement('div'):graphic(kind,label);
  if(sign){
   if(kind==='speed')node.style.setProperty('--posted-speed-diameter',($('nav-shell')?.querySelector('.nav-current-speed')?.getBoundingClientRect().width||76)+'px');
   node.className='nav-posted-sign '+(kind==='speed'?'nav-road-speed-post':kind==='exit'?'nav-city-post nav-exit-post':kind==='brake'?'nav-city-post nav-brake-post':'nav-city-post');
   node.setAttribute('role','img');node.setAttribute('aria-label',kind==='speed'?'Upcoming speed limit '+label+' '+speedUnit():kind==='exit'||kind==='brake'?label:'Entering '+label);
   const face=document.createElement('span');face.textContent=label;node.append(face);
  }
  return navigationReady&&!watchlistPlace
   ?new maplibregl.Marker({element:node,anchor:'bottom'}).setLngLat(coord).addTo(navigationMap)
   :L.marker([coord[1],coord[0]],{interactive:false,icon:L.divIcon({className:'seelane-figure-marker',html:node,iconSize:[138,156],iconAnchor:[69,156]})}).addTo(map);
 }
 function update(){
  const live=map&&watch!==null&&!isDemo&&!guidanceOffRoute&&gpsTime&&Date.now()-gpsTime<=15000;
  updateBrands(live);
  const visible=new Set();
  function show(coord,kind,label){
   if(!coord)return;
   const id=[session,routeRevision,kind,...coord,navigationReady&&!watchlistPlace].join(':');
   visible.add(id);
   if(!figures.has(id))figures.set(id,place(coord,kind,label));
  }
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
    const kind=isGovernmentFacility(facility)?'inspection':facility.kind;
    if(['inspection','scale','truck','rest'].includes(kind))show(facility.coord,kind,facility.name);
   }
   for(const {coord,direction} of window.RahyarSharedPlaces?.reportedTruckStops?.()||[]){
    if(hav(lastPos,coord)>1200)continue;
    const point=project(coord);
    if(point.off<=100&&point.along>=progress&&point.along-progress<=1000&&(!direction||stationMatchesRoute({direction,at:point.along,off:point.off}))){
     show(coord,'truck','Driver-reported truck stop · Approximate location');
    }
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
  const obstacles=[...figures.values()].map(marker=>marker.getElement?.()).filter(node=>node?.classList?.contains('seelane-place-figure')||node?.querySelector?.('.seelane-place-figure')).map(node=>node.getBoundingClientRect());
  for(const marker of brandPins.values()){
   const anchor=marker.getElement?.(),label=anchor?.matches('.nav-brand-pin')?anchor:anchor?.querySelector('.nav-brand-pin');
   if(!label)continue;
   label.style.translate='';
   const bounds=label.getBoundingClientRect();
   let delta=0;
   for(const person of obstacles){
    if(bounds.left<person.right+5&&bounds.right>person.left-5&&bounds.bottom>person.top-5&&bounds.top<person.bottom+5){
     delta=Math.min(delta,person.top-bounds.bottom-6);
    }
   }
   if(delta)label.style.translate='0 '+delta+'px';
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
