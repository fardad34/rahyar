'use strict';
(() => {
 const key=()=> 'rahyar.mapMarks.v1'+(window.RahyarCloud?.user?.id?':'+window.RahyarCloud.user.id:'');let marks=[],markers=[],mode=null,bound=false,avoidRows=[];try{avoidRows=JSON.parse(localStorage.getItem('rahyar.routeAvoids.v1')||'[]');}catch{}
 function loadMarks(){marks=[];try{marks=JSON.parse(localStorage.getItem(key())||'[]').filter(p=>window.RahyarTripModel.validPoint(p.coord));}catch{}}
 loadMarks();document.addEventListener?.('rahyar:auth',()=>{loadMarks();if(bound)draw();});
 const text=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};
 function navigate(place){if(watch!==null&&!confirm('Replace your current destination and recalculate with your current vehicle restrictions?'))return;setSearchedDestination(place,true);}
 function persist(next){try{localStorage.setItem(key(),JSON.stringify(next));marks=next;draw();return true;}catch{message('Could not save this place. Device storage unavailable.',true);return false;}}
 function draw(){
  markers.forEach(m=>m.remove());markers=[];
  for(const place of marks){
   const icon=()=>{const b=text('button',place.symbol==='heart'?'♥':'★');b.className='map-favorite-symbol '+(place.symbol==='heart'?'heart':'star');b.type='button';b.setAttribute('aria-label','Open favorite');b.onclick=e=>{e.stopPropagation();popup(place.coord,place);};bindRahyarMarkerHold(b,()=>popup(place.coord,place,true));return b;};
   if(navigationMap)markers.push(new maplibregl.Marker({element:icon()}).setLngLat(place.coord).addTo(navigationMap));
   if(map)markers.push(L.marker([place.coord[1],place.coord[0]],{icon:L.divIcon({html:icon(),className:'map-favorite-marker',iconSize:[32,32]})}).addTo(map));
  }
 }
 function popup(coord,existing,manageOnly=false){
  const box=document.createElement('div');
  const accountKey=key();
  if(existing)box.append(text('strong',existing.name));
  const input=document.createElement('input');input.value=existing?.name||'';input.placeholder='Place label';input.maxLength=80;input.setAttribute('aria-label','Place label');
  if(!manageOnly)box.append(input);
  let panel;
  for(const [symbol,label] of manageOnly?[]:[['star','★ Gold star'],['heart','♥ Heart']]){
   const save=text('button',label);save.className='map-mark-action';
   save.onclick=()=>{
    if(key()!==accountKey)return;
    const name=input.value.trim();if(!name){input.focus();return;}
    const place={id:existing?.id||crypto.randomUUID(),name,en:name,coord,symbol,favorite:true,mapPin:true,addressLabel:name};
    if(persist([place,...marks.filter(p=>p.id!==place.id)]))panel.remove();
   };box.append(save);
  }
  if(existing){
   const action=(label,fn)=>{const b=text('button',label);b.className='map-mark-action';b.onclick=()=>{if(key()===accountKey)fn();};box.append(b);};
   if(!manageOnly)action('Navigate here',()=>navigate(existing));
   if(!manageOnly)action('Add stop',()=>{window.RahyarTripExtras?.add(existing);panel.remove();});
   action('Move',()=>{mode={place:existing,key:accountKey};panel.remove();message('Tap the new location on the map.');});
   action('Remove',()=>{if(persist(marks.filter(p=>p.id!==existing.id)))panel.remove();});
   const avoid=(reason)=>{avoidRows=[{coord,reason,expires:Date.now()+86400000},...avoidRows.filter(p=>Date.now()<p.expires)].slice(0,12);localStorage.setItem('rahyar.routeAvoids.v1',JSON.stringify(avoidRows));message('Driver road avoidance saved (not official data). Recalculating with vehicle restrictions…');if(lastPos&&watch!==null){const captured=session;let tries=0;const retry=()=>{if(captured!==session||++tries>30)return;if(routeBusy){setTimeout(retry,1000);return;}calculate(lastPos,session,gpsTravelHeading);};retry();}};
   if(!manageOnly)action('Avoid: road closed',()=>avoid('closed'));
   if(!manageOnly)action('Avoid: truck prohibited',()=>avoid('truck'));
  }
  panel=navigationReady?new maplibregl.Popup().setLngLat(coord).setDOMContent(box).addTo(navigationMap):L.popup().setLatLng([coord[1],coord[0]]).setContent(box).openOn(map);
 }
 function start(next='mark'){mode=next;message('Tap a place on the map to label it, save a favorite, or navigate.');}
 function bind(){
  if(bound||!map)return;bound=true;
  for(const host of [$('navigation-map'),$('map')].filter(Boolean)){
   let timer,origin,handled=false;
   function point(event){
    const r=host.getBoundingClientRect(),pixels=[event.clientX-r.left,event.clientY-r.top];
    const p=host.id==='navigation-map'?navigationMap.unproject(pixels):map.containerPointToLatLng(pixels);
    return [p.lng,p.lat];
   }
   function cancel(){clearTimeout(timer);origin=null;}
   host.addEventListener('pointerdown',event=>{
    cancel();handled=false;
    if(!event.isPrimary||event.button!==0||event.target.closest('button,a,input,.leaflet-control'))return;
    origin={x:event.clientX,y:event.clientY};
    timer=setTimeout(()=>{handled=true;popup(point(event));},550);
   });
   host.addEventListener('pointermove',event=>{if(origin&&Math.hypot(event.clientX-origin.x,event.clientY-origin.y)>10)cancel();});
   for(const event of ['pointerup','pointercancel','pointerleave'])host.addEventListener(event,cancel);
   host.addEventListener('contextmenu',event=>{if(handled||origin)event.preventDefault();});
   host.addEventListener('click',event=>{
    if(handled){handled=false;event.preventDefault();event.stopImmediatePropagation();return;}
    if(!mode)return;
    event.preventDefault();event.stopImmediatePropagation();const current=mode;mode=null;if(current.onPick){current.onPick(point(event));return;}if(current.place&&current.key===key())persist(marks.map(p=>p.id===current.place.id?{...p,coord:point(event)}:p));else if(!current.place)popup(point(event));
   },true);
  }
  draw();
 }
 function list(){const d=document.createElement('dialog');d.className='nav-feature-dialog';d.append(text('h2','Saved addresses & map labels'));const close=text('button','Close');close.onclick=()=>d.close();d.append(close);for(const p of [...savedPlaces.map(x=>({...x.place,name:x.label})),...marks]){const b=text('button',p.name||p.addressLabel);b.className='map-mark-action';b.onclick=()=>{d.close();navigate(p);};d.append(b);}if(!d.children.length)d.append(text('p','No saved places.'));document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();}
 window.RahyarMapPlaces={start,list,draw,pick(callback){const pick={onPick:callback};mode=pick;return ()=>{if(mode===pick)mode=null;};},avoids:vehicle=>avoidRows.filter(p=>Date.now()<p.expires&&(p.reason!=='truck'||vehicle==='truck'))};const timer=setInterval(()=>{bind();if(bound)clearInterval(timer);},500);
})();
