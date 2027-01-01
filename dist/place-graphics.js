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
  ["love.s","Love’s",'loves'],['\\besso\\b','Esso','esso'],
  ['\\bco[\\s\\p{Pd}]?op\\b','Co-op','coop'],['\\bufa\\b','UFA',null],['shell','Shell',null],
  ['tim hortons','Tim Hortons','timhortons'],['mcdonald','McDonald’s','mcdonalds'],['starbucks','Starbucks','starbucks'],['wal.?mart','Walmart','walmart'],['costco','Costco','costco']
 ].map(([pattern,label,icon])=>({pattern:new RegExp(pattern,'iu'),label,icon,retail:/tim hortons|mcdonald|starbucks|wal.?mart|costco/i.test(label)}));
 const fuelPlace=place=>['truck','truck-fuel','diesel','fuel'].includes(place.kind);
 function placeBrand(place){
  return brands.find(brand=>brand.pattern.test(place.brand||'')||brand.pattern.test(place.name||''));
 }
 const activeLogos=[];
 function hasVisibleLogo(place){
  if(!place.coord)return false;
  const own=placeBrand(place);
  return activeLogos.some(({coord,brand})=>hav(coord,place.coord)<(own?.icon===brand.icon?95:25)&&
   (own?.icon===brand.icon||!own?.icon&&fuelPlace(place)&&!brand.retail));
 }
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
  if(brand.icon)node.dataset.brand=brand.icon;
  node.dataset.mapPlaceTap='true';
  bindBrandStop(node,{name:place.name||brand.label,coord:place.coord});
  if(brand.icon){
   const image=document.createElement('img');image.src='brand-icons/'+brand.icon+(brand.icon==='coop'?'.svg':'.png')+'?v='+(brand.icon==='petropass'?'20261209-petropass':'20261208-guidance');image.alt=brand.label;node.append(image);

  }else if(brand.symbol){
   const icon=document.createElement('span');icon.className='nav-place-category-icon';icon.textContent=brand.symbol;icon.setAttribute('aria-hidden','true');node.append(icon);
  }else node.textContent=brand.label;
  node.setAttribute('aria-label','Add stop at '+(place.name||brand.label));
  const coord=place.coord;
  return navigationReady
   ?new maplibregl.Marker({element:node,anchor:'bottom',offset:[0,-38]}).setLngLat(coord).addTo(navigationMap)
   :L.marker([coord[1],coord[0]],{interactive:true,bubblingMouseEvents:false,keyboard:false,icon:L.divIcon({className:'nav-brand-leaflet',html:node,iconAnchor:[40,75]})}).addTo(map);
 }
 function petroPassInRange(distance,point,along,headingDifference){
  // Keep the mark visible at the forecourt even when the route line is on the
  // highway. A passed roadside marker still disappears as the truck moves on.
  if(distance<=100)return true;
  if(point&&point.off<=850&&point.along>=along&&point.along-along<=2000)return true;
  return distance<=2000&&headingDifference<=98&&(!point||point.along>=along);
 }
 function updateBrands(onRoute){
  activeLogos.length=0;
  const candidates=[...(window.RahyarSharedPlaces?.mapLocations?.()||[])];
  const current=roadPositionFresh()?lastPos:null;
  const center=(navigationReady?navigationMap:map)?.getCenter?.();
  const position=current||center&&[center.lng,center.lat];
  if(navigationReady&&current){
   const commercial=place=>place.commercialDiesel||place.kind==='diesel'||place.commercial===true||
    (place.kind==='truck'&&brands.filter(brand=>!brand.retail).some(brand=>brand.pattern.test(place.brand||place.name)));
   candidates.push(...roadFacilities.filter(commercial));
   for(const place of window.RAHYAR_FACILITY_CATALOG?.facilities||[]){
    if(commercial(place)&&hav(lastPos,place.coord)<=2000)candidates.push(place);
   }
   for(const node of mappedBrandPlaces){
    if(/costco/i.test([node.tags.brand,node.tags.name,node.tags.operator].join(' '))&&!['wholesale','supermarket'].includes(node.tags.shop))continue;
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
   const brand=placeBrand(place)||place.sharedBrand;
   if(!brand||!place.coord?.every(Number.isFinite))continue;
   if(!position)continue;
   const distance=hav(position,place.coord);
   const retail=brand.retail,range=2000;
   if(distance>range+250)continue;
   const point=onRoute&&current?project(place.coord):null;
   const bearing=current&&!retail&&distance>40&&lastSpeedMps>=3&&Number.isFinite(gpsTravelHeading)
    ?bearingBetween(lastPos,place.coord):NaN;
   const headingDifference=Number.isFinite(bearing)?Math.abs(((bearing-gpsTravelHeading+540)%360)-180):0;
   if(retail){if(distance>range)continue;}
   else if(brand.icon){
    if(!petroPassInRange(distance,point,progress,headingDifference))continue;
   }else if(point?(point.off>350||point.along<progress||point.along-progress>range):distance>range||headingDifference>98)continue;
   const duplicateRadius=brand.icon==='costco'?450:35;
   if(shown.some(item=>item.brand.label===brand.label&&hav(item.coord,place.coord)<duplicateRadius))continue;
   shown.push({brand,coord:place.coord});
   if(brand.icon)activeLogos.push({brand,coord:place.coord});
   const id=[brand.label,...place.coord,navigationReady].join(':');
   visible.add(id);
   if(!brandPins.has(id))brandPins.set(id,brandPinAt(place,brand));
  }
  for(const [id,marker] of brandPins)if(!visible.has(id)){marker.remove();brandPins.delete(id);}
 }
 const facilitySignKinds=new Set(['small-stop','truck','truck-fuel','rest','parking','parking-limit','parking-overnight','inspection','scale','fuel','police','arrival']);
 const people={inspection:'inspection',scale:'inspection',truck:'truck','truck-fuel':'truck',
  rest:'rest','small-stop':'rest',parking:'rest','parking-limit':'rest','parking-overnight':'rest',
  fuel:'fuel',police:'police',arrival:'arrival'};
 function warningSignArt(kind,label,coord){
  const country=(typeof regionAt==='function'?regionAt(coord)?.country:null)||(typeof currentCountry==='string'?currentCountry:'CA');
  const symbol=kind==='traffic-grade'?(label.includes('Climb')?'grade-up':'grade-down'):kind.slice(8);
  // Unknown truck weight limits must never be illustrated with a fixed example tonnage.
  const germanSymbol=['left','right','winding','no-truck'].includes(symbol);
  const regional=country==='CA'||country==='US'&&symbol==='grade-up'?'ca':
    country==='US'?'us':country==='DE'&&germanSymbol?'de':symbol==='no-truck'?'ca':'gb';
  return 'standard-signs/'+regional+'-'+symbol+(regional==='us'?'.svg':'.webp');
 }
 function distinctRoadWarnings(warnings){
  const kept=[];
  for(const warning of [...warnings].sort((a,b)=>Number(!!b.mapped)-Number(!!a.mapped)||a.at-b.at)){
   if(!kept.some(other=>other.kind===warning.kind&&Math.abs(other.at-warning.at)<=90))kept.push(warning);
  }
  return kept.sort((a,b)=>a.at-b.at);
 }
 function markerStyle(){
  try{return localStorage.getItem('rahyar.map-marker-style.'+(window.RahyarCloud?.user?.id||'guest'))==='figures'?'figures':'signs';}
  catch{return 'signs';}
 }
 function setMarkerStyle(value){
  try{localStorage.setItem('rahyar.map-marker-style.'+(window.RahyarCloud?.user?.id||'guest'),value==='figures'?'figures':'signs');}catch{}
  update();
 }
 function person(kind,label){
  const node=document.createElement('div');
  node.className='seelane-place-figure';node.setAttribute('role','img');node.setAttribute('aria-label',label);
  node.dataset.character=people[kind];
  const body=document.createElement('img');body.src='map-figures/'+people[kind]+'.webp';body.alt='';body.className='map-figure-body';
  const hand=body.cloneNode();hand.className='map-figure-hand';hand.setAttribute('aria-hidden','true');
  node.append(body,hand);
  return node;
 }
 function speedSignNumeral(face,label){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),number=document.createElementNS(ns,'text');
  svg.setAttribute('viewBox','0 0 64 64');svg.setAttribute('aria-hidden','true');
  number.setAttribute('x','32');number.setAttribute('y','33');
  number.setAttribute('text-anchor','middle');number.setAttribute('dominant-baseline','central');
  number.setAttribute('font-size',label.length>=3?'26':'32');
  if(label.length>=3){number.setAttribute('textLength','44');number.setAttribute('lengthAdjust','spacingAndGlyphs');}
  number.textContent=label;svg.append(number);face.append(svg);
 }
 const figures=new Map(),figureState=new Map(),passed=new Set();
 let figureSession,recentTruckStop;
 let arrivalMarker=null,arrivalTimer=null;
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
 function place(coord,kind,label,stop,presentation=markerStyle()){
  const facility=facilitySignKinds.has(kind),warning=kind.startsWith('traffic-');
  const sign=facility||warning||kind==='speed'||kind==='city'||kind==='exit'||kind==='brake';
  const figure=presentation==='figures'&&Object.hasOwn(people,kind);
  const node=figure?person(kind,label):document.createElement('div');
  if(sign&&!figure){
   if(kind==='speed')node.style.setProperty('--posted-speed-diameter',($('nav-shell')?.querySelector('.nav-current-speed')?.getBoundingClientRect().width||76)+'px');
   node.className='nav-posted-sign '+(facility?'nav-facility-sign':warning?'nav-traffic-sign':kind==='speed'?'nav-road-speed-post':kind==='exit'?'nav-city-post nav-exit-post':kind==='brake'?'nav-city-post nav-brake-post':'nav-city-post');
   node.setAttribute('role','img');node.setAttribute('aria-label',kind==='speed'?'Upcoming speed limit '+label+' '+speedUnit():kind==='exit'||kind==='brake'?label:'Entering '+label);
   const face=document.createElement('span');
   if(facility||warning){
    node.dataset.sign=kind;
    const symbol=document.createElement('b');
    const signFaces={
     'small-stop':['▰','Emergency Stop Parking'],truck:['▰','Truck Stop'],'truck-fuel':['⛽','Truck Stop'],rest:['Ⓟ','Truck Parking · Rest Area'+(label.endsWith(' ←')?' ←':label.endsWith(' →')?' →':'')],
     parking:['Ⓟ','Truck Parking'],'parking-limit':['Ⓟ','Truck Parking · 24 HR Only'],'parking-overnight':['▰','Truck Parking · Overnight · 24 Hours'],inspection:['▰','Inspection Station'],scale:['▰','Truck Scale'],
     fuel:['⛽','Fuel'],police:['!','Police'],arrival:['⚑','Destination'],
     'traffic-grade':[label.includes('Climb')?'◢':'◣',''],
     'traffic-left':['↶',''], 'traffic-right':['↷',''], 'traffic-winding':['↝',''], 'traffic-merge':['⤊',''], 'traffic-no-truck':['!','']
    };
    const [art,caption]=signFaces[kind]||['',''];
    symbol.textContent=art;symbol.setAttribute('aria-hidden','true');
    if(warning){
     const image=document.createElement('img');image.alt='';image.src=warningSignArt(kind,label,coord);
     symbol.replaceChildren(image);
    }
    if(facility&&['small-stop','truck','truck-fuel','rest','parking','parking-limit','parking-overnight'].includes(kind)&&document.createElementNS){
     const ns='http://www.w3.org/2000/svg';
     const truck=document.createElementNS(ns,'svg');truck.setAttribute('viewBox','0 0 88 37');
     const body=document.createElementNS(ns,'path');
     body.setAttribute('d','M82 5H32v19h-3V11H17L11 20l-6 2v8h8a6 6 0 0 1 12 0h17a6 6 0 0 1 12 0h11a6 6 0 0 1 12 0h5Z M18 15h7v7H14Z M19 26a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M48 26a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M71 26a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z');
     body.setAttribute('fill','currentColor');body.setAttribute('fill-rule','evenodd');truck.append(body);
     if(['rest','parking','parking-limit'].includes(kind))symbol.replaceChildren('Ⓟ',truck);
     else if(kind==='truck-fuel')symbol.replaceChildren(truck,'⛽');
     else symbol.replaceChildren(truck);
    }
    face.append(symbol,caption);
    if(kind==='traffic-grade'){
     const percent=label.match(/\b\d+(?:\.\d+)?%/)?.[0];
     if(percent){const grade=document.createElement('small');grade.textContent=percent;face.append(grade);}
    }
   }else if(kind==='speed'&&document.createElementNS)speedSignNumeral(face,label);
   else face.textContent=label;
   node.append(face);
  }
  if(stop?.confirmed)node.classList.add('nav-confirmed-truck-stop');
  if(stop&&(stop.actions||stop.editActions))bindStopFigure(node,stop);
  if(navigationReady){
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
  node.dataset.mapPlaceTap='true';
  let previous=0;
  node.onclick=event=>{
   event.stopPropagation();
   const now=performance.now();
   if(stop.editActions&&previous&&now-previous<=450){previous=0;open(true);}
   else previous=now;
  };
  node.addEventListener('dblclick',event=>{event.preventDefault();event.stopPropagation();});
  node.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open(!!stop.editActions);}};
  if(stop.editActions)bindRahyarMarkerHold(node,()=>open(true));
 }
 function update(){
  if(!navigationReady)return;
  const freshPosition=lastPos&&gpsTime&&Date.now()-gpsTime<=30000;
  const live=navigationReady&&watch!==null&&!isDemo&&!guidanceOffRoute&&gpsTime&&Date.now()-gpsTime<=15000;
  updateBrands(live);
  if(figureSession!==session){
   figureSession=session;
   for(const marker of figures.values())marker.remove();
   figures.clear();figureState.clear();passed.clear();
  }
  const visible=new Set();
  const editingStops=window.RahyarSharedPlaces?.editableTruckStops?.()??null;
  const reportedStops=window.RahyarSharedPlaces?.reportedTruckStops?.()||[];
  const presentation=markerStyle();
  const renderer=(navigationReady?'3d':'2d')+presentation;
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
    figures.set(id,place(state.coord,state.kind,state.label,state.stop,presentation));
    state.renderer=renderer;
   }
   if(state.kind!=='speed'&&!state.stop?.editing&&state.entryDistance>70){
    const approached=Math.max(0,Math.min(1,(state.entryDistance-remaining)/(state.entryDistance-70)));
    state.scale=Math.max(state.scale,(1+2*approached)/3);
   }
   const node=figures.get(id).getElement?.();
   node?.style.setProperty('--rahyar-roadside-scale',String(state.scale));
  }
  if(navigationReady&&editingStops)for(const stop of editingStops)show(stop.coord,'small-stop','Edit reported truck stop',stop);
  const confirmation=recentTruckStop?.session===session&&recentTruckStop.until>Date.now()?recentTruckStop:null;
  if(navigationReady&&confirmation)show(confirmation.coord,'small-stop','Truck stop saved',confirmation,70);
  if(live){
   const warnings=[];
   const grade=window.SeeLaneElevation?.roadsideAlert;
   if(grade)warnings.push({at:grade.start,kind:'grade',
    label:(grade.downhill||grade.value<0?'Steep Descent':'Steep Climb')+(Number.isFinite(grade.value)?' · '+Math.abs(grade.value)+'%':'')});
   for(const sign of typeof activeTrafficSigns==='undefined'?[]:activeTrafficSigns){
    const match=project(sign.coord),distance=match.along-progress;
    if(match.off>35||distance<=0||distance>1500)continue;
    const bearing=bearingBetween(pointOnRoute(match.along-25),pointOnRoute(match.along+25));
    if(!Number.isFinite(bearing)||Math.abs(((bearing-sign.bearing+540)%360)-180)>45)continue;
    warnings.push({at:match.along,kind:sign.kind,label:sign.label,mapped:true});
   }
   for(const step of typeof routeManeuvers==='undefined'?[]:routeManeuvers){
    const distance=step.at-progress;
    if(distance<=0||distance>1500)continue;
    const type=step.speech?.type,modifier=step.speech?.modifier||'';
    const kind=type==='merge'?(modifier.includes('left')?'merge-left':'merge'):
      type==='turn'&&modifier.includes('left')?'left':type==='turn'&&modifier.includes('right')?'right':null;
    if(kind)warnings.push({at:step.at,kind,label:'Upcoming '+kind});
   }
   for(const warning of distinctRoadWarnings(warnings)){
    show(roadsidePoint(warning.at),'traffic-'+warning.kind,warning.label,null,warning.at-progress,Math.round(warning.at));
   }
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
    const truckStop=['truck','rest','parking'].includes(facility.kind);
    if(!facility.coord||facility.at<progress||facility.at-progress>(truckStop?3000:1000)||facility.off>(truckStop?450:180))continue;
    if(facility.osmType==='seelane'&&facility.name==='Truck stop reported from road')continue;
    const kind=isGovernmentFacility(facility)?'inspection':facility.kind==='truck'&&facility.commercialDiesel?'truck-fuel':facility.kind==='parking'
     ?facility.maxstay==='24 hours'||facility.maxstay==='24h'?'parking-limit'
      :facility.overnight===true&&facility.openingHours==='24/7'?'parking-overnight':'parking'
     :facility.kind;
    const shared=facility.osmType==='seelane'?window.RahyarSharedPlaces?.figureActions?.(facility.osmId):null;
    if((kind==='diesel'||kind==='fuel')&&!hasVisibleLogo(facility))show(facility.coord,'fuel',facility.name,shared,facility.at-progress,facility.osmId||facility.name);
    if(['inspection','scale','truck','truck-fuel','rest','parking','parking-limit','parking-overnight'].includes(kind)&&
       (!fuelPlace(facility)||!hasVisibleLogo(facility))){
     const arrow=kind==='rest'?{left:' ←',right:' →'}[facility.entranceDirection]||'':'';
     show(facility.coord,kind,facility.name+arrow,shared,facility.at-progress,facility.osmId||facility.name);
    }
   }
   for(const report of window.RahyarCloud?.reports||[]){
    if(report.category!=='police'||!Number.isFinite(report.longitude)||!Number.isFinite(report.latitude))continue;
    const point=project([report.longitude,report.latitude]);
    if(point.off<=100&&point.along>progress&&point.along-progress<=1000)show(roadsidePoint(point.along),'police','Driver-reported police',null,point.along-progress,report.id||[report.longitude,report.latitude].join(','));
   }
   if(dest?.coord&&routeLength-progress>0&&routeLength-progress<=1000)show(dest.coord,'arrival','Destination',null,routeLength-progress);
  }
  if(freshPosition&&!isDemo&&(coords.length<2||watch!==null)){
   for(const stop of editingStops?[]:reportedStops){
    if(stop.id===confirmation?.id)continue;
    const {coord}=stop,distance=hav(lastPos,coord);
    if(distance>3250)continue;
    if(coords.length<2){
     if(distance<=1200)show(coord,'small-stop','Driver-reported truck stop',stop,distance);
     continue;
    }
    const point=project(coord),ahead=point.along-progress;
    if(point.off<=220&&ahead>=0&&ahead<=3000)show(coord,'small-stop','Driver-reported truck stop',stop,ahead);
   }
  }
  for(const [id,state] of figureState){
   if(visible.has(id))continue;
   if(state.stop?.confirmed||fuelPlace(state)&&hasVisibleLogo({coord:state.coord,kind:state.kind,name:state.label})){
    figures.get(id)?.remove();figures.delete(id);figureState.delete(id);
    continue;
   }
   const removedStop=state.kind==='small-stop'&&!reportedStops.some(stop=>stop.id===state.stop?.id);
   const removedShared=state.stop?.shared&&!window.RahyarSharedPlaces?.figureActions?.(state.stop.id);
   if(watch!==null&&!(live&&state.kind.startsWith('traffic-'))&&state.kind!=='speed'&&!state.stop?.editing&&!(editingStops&&state.kind==='small-stop')&&!removedStop&&!removedShared&&coords.length>1){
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
  alignRoadside();alignWarnings();alignBrandPins();
  if(navigationMap&&navigationMap!==collisionMap){collisionMap=navigationMap;collisionMap.on('move',scheduleAlignment);}
  if(map&&map!==collisionLeaflet){collisionLeaflet=map;map.on('move zoom',scheduleAlignment);}
 }
 let collisionMap=null,collisionLeaflet=null,alignmentFrame;
 function scheduleAlignment(){
  if(alignmentFrame)return;
  alignmentFrame=requestAnimationFrame(()=>{alignmentFrame=null;alignRoadside();alignWarnings();alignBrandPins();});
 }
 function truckStopSide(heading,direction){
  const bearings={Northbound:0,Eastbound:90,Southbound:180,Westbound:270};
  const destination=bearings[direction];
  return Number.isFinite(heading)&&Number.isFinite(destination)&&
    Math.abs(((destination-heading+540)%360)-180)>90?-1:1;
 }
 function alignRoadside(){
  const useGL=navigationReady;
  const view=useGL?navigationMap:map;
  if(!view?.getContainer||coords.length<2)return;
  const container=view.getContainer().getBoundingClientRect();
  const pixel=coord=>useGL?view.project(coord):view.latLngToContainerPoint([coord[1],coord[0]]);
  const gap=96/2.54+(Number(routeLineWidth)||6)/2+3;
  for(const [id,state] of figureState){
   if(state.stop?.editing||!(['city','exit','brake','speed','small-stop','truck','truck-fuel','police','rest','parking','parking-limit','parking-overnight'].includes(state.kind)||fuelPlace(state)||state.kind.startsWith('traffic-')))continue;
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
   const location=pixel(state.coord);
   const side=(location.x-center.x)*nx+(location.y-center.y)*ny;
   const facility=state.kind==='rest'||state.kind.startsWith('parking')||fuelPlace(state);
   if(state.kind==='small-stop'?truckStopSide(bearingBetween(beforeCoord,afterCoord),state.stop?.direction)<0:facility&&Math.abs(side)>1?side<0:nx<0){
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
 function alignWarnings(){
  const placed=[];
  for(const [id] of [...figureState].filter(([,state])=>state.kind.startsWith('traffic-')).sort((a,b)=>project(a[1].coord).along-project(b[1].coord).along)){
   const anchor=figures.get(id)?.getElement?.();
   const sign=anchor?.querySelector('.nav-posted-sign');
   if(!sign)continue;
   const bounds=sign.getBoundingClientRect();
   let y=0;
   for(const other of placed){
    if(bounds.left<other.right+6&&bounds.right>other.left-6&&bounds.top+y<other.bottom+6&&bounds.bottom+y>other.top-6)y=other.top-bounds.bottom-6;
   }
   placed.push({left:bounds.left,right:bounds.right,top:bounds.top+y,bottom:bounds.bottom+y});
   if(y){
    const x=Number(anchor.dataset.roadOffset||0),offset=Number(anchor.dataset.roadOffsetY||0)+y;
    anchor.dataset.roadOffsetY=String(offset);
    anchor.style.translate=x+'px '+offset+'px';
   }
  }
 }
 function alignBrandPins(){
  const obstacles=[...figures.values()].map(marker=>marker.getElement?.()?.querySelector('.nav-posted-sign')).filter(Boolean).map(node=>node.getBoundingClientRect());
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
  const logos=[...brandPins.values()].map(marker=>marker.getElement?.()?.getBoundingClientRect()).filter(Boolean);
  for(const dot of document.querySelectorAll?.('.route-stop-map-dot')||[]){
   dot.classList.remove('route-stop-label-obscured');
   const label=dot.querySelector('span')?.getBoundingClientRect();
   if(label?.width&&logos.some(logo=>label.left<logo.right&&label.right>logo.left&&label.top<logo.bottom&&label.bottom>logo.top)){
    dot.classList.add('route-stop-label-obscured');
   }
  }
 }
 function arrival(coord){
  if(!coord||!navigationReady)return;
  arrivalMarker?.remove();clearTimeout(arrivalTimer);
  arrivalMarker=place(coord,'arrival','Arrived at destination');
  arrivalTimer=setTimeout(()=>{arrivalMarker?.remove();arrivalMarker=null;},4500);
 }
 function confirmTruckStop(id,coord,direction){
  recentTruckStop={id,coord,direction,confirmed:true,session,until:Date.now()+7000};
  update();
 }
 window.RahyarPlaceGraphics={update,arrival,confirmTruckStop,markerStyle,setMarkerStyle,hasVisibleLogo,hasVisibleRoadsideSign(place){
  return [...figureState].some(([id,state])=>figures.has(id)&&hav(state.coord,place.coord)<25&&
   (state.kind===place.kind||fuelPlace(state)&&fuelPlace(place)));
 }};
})();
