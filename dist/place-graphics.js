'use strict';
(() => {
 const colors={inspection:'#2889dd',scale:'#2889dd',truck:'#c93a43',rest:'#37bb79',arrival:'#9a65d4'};
 const brandPins=new Map();
 const brands=[
  ['petro.?pass','Petro‑Pass','petropass'],['\\bbvd\\b','BVD','bvd'],['flying.?j','Flying J'],['\\bpilot\\b','Pilot'],
  ["love.s","Love’s"],['esso.*cardlock','Esso Cardlock'],
  ['tim hortons','Tim Hortons','timhortons'],['mcdonald','McDonald’s','mcdonalds'],['starbucks','Starbucks','starbucks'],['walmart','Walmart','walmart'],['costco','Costco','costco']
 ].map(([pattern,label,icon])=>({pattern:new RegExp(pattern,'i'),label,icon}));
 function brandPinAt(place,brand){
  const node=document.createElement('div');node.className='nav-brand-pin';node.title=place.name;
  if(brand.icon){
   const image=document.createElement('img');image.src='brand-icons/'+brand.icon+'.png';image.alt=brand.label;node.append(image);
   if(['petropass','bvd'].includes(brand.icon))node.append(document.createTextNode(brand.label));
  }else node.textContent=brand.label;
  const coord=place.coord;
  return navigationReady&&!watchlistPlace
   ?new maplibregl.Marker({element:node,anchor:'bottom',offset:[0,-30]}).setLngLat(coord).addTo(navigationMap)
   :L.marker([coord[1],coord[0]],{interactive:false,icon:L.divIcon({className:'nav-brand-leaflet',html:node,iconAnchor:[18,45]})}).addTo(map);
 }
 function updateBrands(live){
  const candidates=[];
  if(live&&map){
   for(const facility of roadFacilities){
    if(!facility.commercialDiesel&&facility.kind!=='diesel'&&facility.commercial!==true)continue;
    if(facility.at>=progress&&facility.at-progress<=1000&&facility.off<=180)candidates.push(facility);
   }
   for(const node of (typeof mappedBrandPlaces==='undefined'?[]:mappedBrandPlaces)){
    const coord=[node.lon,node.lat],p=project(coord);
    if(p.off<=150&&p.along>=progress&&p.along-progress<=1000)candidates.push({name:node.tags.brand,coord});
   }
  }
  const visible=new Set();
  for(const place of candidates){
   const brand=brands.find(b=>b.pattern.test(place.name));
   if(!brand)continue;
   const id=[brand.label,...place.coord.map(n=>n.toFixed(3)),navigationReady&&!watchlistPlace].join(':');
   visible.add(id);
   if(!brandPins.has(id))brandPins.set(id,brandPinAt(place,brand));
  }
  for(const [id,marker] of brandPins)if(!visible.has(id)){marker.remove();brandPins.delete(id);}
 }
 let activeMarker=null,timer=null,trip;
 let activeFacility=null;
 function graphic(kind,label){
  const node=document.createElement('div');
  node.className='seelane-place-figure';
  node.setAttribute('role','img');node.setAttribute('aria-label',label);
  node.innerHTML='<svg viewBox="0 0 72 82" aria-hidden="true"><ellipse cx="34" cy="76" rx="24" ry="5" fill="#0b1f3c" opacity=".3"/><path d="M26 52v19m16-19v19" stroke="#102644" stroke-width="11" stroke-linecap="round"/><rect x="18" y="33" width="34" height="27" rx="10" fill="'+colors[kind]+'"/><circle cx="34" cy="23" r="12" fill="#ffceaa"/><path d="M22 21v-5a12 12 0 0 1 24 0v5z" fill="'+colors[kind]+'"/><path d="M29 25h1m8 0h1" stroke="#142139" stroke-width="2.5" stroke-linecap="round"/><g class="seelane-wave"><path d="M47 40l10-5 5-14" fill="none" stroke="'+colors[kind]+'" stroke-width="8" stroke-linecap="round"/><circle cx="62" cy="18" r="5" fill="#ffceaa"/>'+(kind==='arrival'?'<path d="M62 20V1m0 0h8v11h-8" stroke="#182741" stroke-width="2" fill="#ff9429"/>':'')+'</g></svg>';
  if(kind==='arrival')node.querySelector('svg').insertAdjacentHTML('beforeend','<path d="M20 16l-2-9 8 4 8-7 8 7 8-4-3 9z" fill="#f6c65b" stroke="#563624"/><path d="M20 21q-8 13 0 21M47 21q8 13 0 21" fill="none" stroke="#5d3124" stroke-width="4"/><path d="M25 47l-9 16h36L43 47" fill="#9a65d4"/>');
  return node;
 }
 function place(coord,kind,label,linger=false){
  if(!coord||!map)return;
  activeMarker?.remove();clearTimeout(timer);
  const node=graphic(kind,label);
  activeMarker=navigationReady&&!watchlistPlace
   ?new maplibregl.Marker({element:node,anchor:'bottom'}).setLngLat(coord).addTo(navigationMap)
   :L.marker([coord[1],coord[0]],{interactive:false,icon:L.divIcon({className:'seelane-figure-marker',html:node,iconSize:[138,156],iconAnchor:[69,156]})}).addTo(map);
  if(!linger)timer=setTimeout(()=>{activeMarker?.remove();activeMarker=null;},4500);
 }
 function update(){
  if(trip!==session){trip=session;if(activeFacility){activeMarker?.remove();activeMarker=null;activeFacility=null;}}
  const live=watch!==null&&!isDemo&&!guidanceOffRoute&&gpsTime&&Date.now()-gpsTime<=15000;
  updateBrands(live);
  if(activeFacility&&(!live||progress>activeFacility.at||activeFacility.revision!==routeRevision)){
   activeMarker?.remove();activeMarker=null;activeFacility=null;
  }
  if(!live)return;
  const nearingDestination=dest?.coord&&routeLength-progress>0&&routeLength-progress<=1000;
  if(activeFacility&&(!nearingDestination||activeFacility.at===routeLength))return;
  const nearby=roadFacilities.find(f=>f.at>=progress&&f.at-progress<=1000&&f.off<=180&&
   (isGovernmentFacility(f)||['scale','truck','rest'].includes(f.kind)));
  if(nearingDestination){
   activeFacility={at:routeLength,revision:routeRevision};
   place(dest.coord,'arrival','Destination',true);return;
  }
  if(!nearby)return;
  activeFacility={at:nearby.at,revision:routeRevision};
  place(nearby.coord,isGovernmentFacility(nearby)?'inspection':nearby.kind,nearby.name,true);
 }
 window.RahyarPlaceGraphics={update,arrival:coord=>{activeFacility=null;place(coord,'arrival','Arrived at destination');}};
})();
