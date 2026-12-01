'use strict';
(() => {
 const colors={inspection:'#2889dd',scale:'#2889dd',truck:'#efab36',rest:'#37bb79',arrival:'#9a65d4'};
 let activeMarker=null,timer=null,trip;
 let activeFacility=null;
 function graphic(kind,label){
  const node=document.createElement('div');
  node.className='seelane-place-figure';
  node.setAttribute('role','img');node.setAttribute('aria-label',label);
  node.innerHTML='<svg viewBox="0 0 72 82" aria-hidden="true"><ellipse cx="34" cy="76" rx="24" ry="5" fill="#0b1f3c" opacity=".3"/><path d="M26 52v19m16-19v19" stroke="#102644" stroke-width="11" stroke-linecap="round"/><rect x="18" y="33" width="34" height="27" rx="10" fill="'+colors[kind]+'"/><circle cx="34" cy="23" r="12" fill="#ffceaa"/><path d="M22 21v-5a12 12 0 0 1 24 0v5z" fill="'+colors[kind]+'"/><path d="M29 25h1m8 0h1" stroke="#142139" stroke-width="2.5" stroke-linecap="round"/><g class="seelane-wave"><path d="M47 40l10-5 5-14" fill="none" stroke="'+colors[kind]+'" stroke-width="8" stroke-linecap="round"/><circle cx="62" cy="18" r="5" fill="#ffceaa"/>'+(kind==='arrival'?'<path d="M62 20V1m0 0h8v11h-8" stroke="#182741" stroke-width="2" fill="white"/><path d="M63 1h4v5h-4m4 0h4v5h-4" fill="#182741"/>':'')+'</g></svg>';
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
  if(activeFacility&&(!live||progress>activeFacility.at||activeFacility.revision!==routeRevision)){
   activeMarker?.remove();activeMarker=null;activeFacility=null;
  }
  if(!live||activeFacility)return;
  const nearby=roadFacilities.find(f=>f.at>=progress&&f.at-progress<=300&&f.off<=180&&
   (isGovernmentFacility(f)||['scale','truck','rest'].includes(f.kind)));
  if(!nearby)return;
  activeFacility={at:nearby.at,revision:routeRevision};
  place(nearby.coord,isGovernmentFacility(nearby)?'inspection':nearby.kind,nearby.name,true);
 }
 window.RahyarPlaceGraphics={update,arrival:coord=>{activeFacility=null;place(coord,'arrival','Arrived at destination');}};
})();
