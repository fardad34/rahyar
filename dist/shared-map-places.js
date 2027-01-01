'use strict';
(() => {
 let rows=[],markers=[],revision=0,isAdmin=false;
 let stopEditing=false,ownStops=[],stopEditorRevision=0,cancelStopPick,editableIds=new Set();
 const options=[['scale','Truck scale'],['truck','Truck stop'],['rest','Rest area'],['fuel','Commercial truck fuel'],['parking','Truck parking'],['restaurant','Restaurant'],['repair','Vehicle repair'],['shop','Store'],['lodging','Lodging'],['wash','Truck wash'],['other','Other service']];
 const locationKinds=['fuel','restaurant','repair','shop','lodging','wash','other'];
 const locationBrands={
  fuel:['Petro-Pass','Esso','Esso Cardlock','Co-op','Co-op Cardlock','Shell','UFA','Flying J','Pilot','Love’s','TA','Petro Stopping Centers','BVD','Husky','Irving','Chevron','Fas Gas','Suncor','Sunoco','Marathon','Valero','Mobil','Ultramar','Pioneer','Canadian Tire Gas+','Costco','Circle K','7-Eleven','Speedway','Casey’s','Kwik Trip','QuikTrip','Maverik'],
  restaurant:['Tim Hortons','McDonald’s','Starbucks','Subway','A&W','Wendy’s','Burger King','Dairy Queen','Denny’s','IHOP','Arby’s','Taco Bell','KFC','Popeyes','Boston Pizza','Harvey’s','Swiss Chalet'],
  repair:['Kal Tire','Fountain Tire','OK Tire','Canadian Tire','NAPA AutoCare','Midas','Meineke','Goodyear','Michelin','Rush Truck Centers','Inland','Peterbilt','Kenworth','Freightliner','Volvo Trucks','Mack','International'],
  shop:['Costco','Walmart','Canadian Tire','Real Canadian Superstore','Safeway','Sobeys','Metro','Loblaw','Target','Kroger'],
  lodging:['Super 8','Motel 6','Days Inn','Comfort Inn','Best Western','Holiday Inn','Quality Inn','Travelodge'],
  wash:['Blue Beacon','Truck Wash Express']
 };
 const locationSymbols={fuel:'⛽',restaurant:'🍴',repair:'🔧',shop:'🛒',lodging:'🛏',wash:'◈',other:'◆'};
 const directions=['','Both','Northbound','Southbound','Eastbound','Westbound'];
 const guestKey='rahyar.guestTruckStops.v1';
 let guestStops=[];
 try{const stored=JSON.parse(localStorage.getItem(guestKey)||'[]');if(Array.isArray(stored))guestStops=stored.filter(row=>Number.isFinite(row.latitude)&&Number.isFinite(row.longitude));}catch{}
 const passByName='Truck stop reported from road';
 const fields='id,name,kind,latitude,longitude,direction,report_orientation';
 let syncingStops=false,uploadingStop=null;
 function saveQueue(next){
  localStorage.setItem(guestKey,JSON.stringify(next));
  guestStops=next;
 }
 const element=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
 const cardinalDirections=['Northbound','Eastbound','Southbound','Westbound'];
 function reportedDirection(mode,heading){
  if(mode==='both')return 'Both';
  if(!Number.isFinite(heading))return null;
  return cardinalDirections[Math.round((heading+(mode==='return'?180:0))/90)%4];
 }
 function passingStopHeading(point){
  if(watch!==null&&coords.length>1&&!guidanceOffRoute){
   const match=project(point);
   if(match.off<=75){
    const heading=bearingBetween(pointOnRoute(Math.max(0,match.along-25)),
      pointOnRoute(Math.min(routeLength,match.along+25)));
    if(Number.isFinite(heading))return heading;
   }
  }
  return gpsTravelHeading;
 }
 function truckIcon(rotation=90){
  if(rotation===90)return '<span class="truck-pair">'+truckIcon(0)+truckIcon(180)+'</span>';
  return '<svg viewBox="0 0 32 32" aria-hidden="true"><g transform="rotate('+rotation+' 16 16)"><path d="M9 14V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v7" fill="#2b89da" stroke="#133a64" stroke-width="1.5"/><path d="M12 7h8l1 4H11z" fill="#d5f2ff"/><path d="M9 12h14v15a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1z" fill="#edf6ff" stroke="#133a64" stroke-width="1.5"/><path d="M8 15v4m16-4v4M8 23v4m16-4v4" stroke="#192736" stroke-width="2.5" stroke-linecap="round"/></g></svg>';
 }
 const smallStop=row=>row.name===passByName||row.report_orientation!=null;
 const canEdit=row=>!!window.RahyarCloud?.user&&(smallStop(row)?isAdmin:(isAdmin||editableIds.has(row.id)));
 function onRoute(){
  if(coords.length<2)return;
  const places=rows.flatMap(row=>{
   if(row.name===passByName)return [];
   const coord=[row.longitude,row.latitude],p=project(coord);
   if(p.off>2500||p.along<progress-150)return [];
   return [{name:row.name,coord,kind:row.kind==='parking'?'rest':row.kind==='fuel'?'diesel':row.kind,access:'public',
    commercialDiesel:row.kind==='fuel',authority:'seelane',direction:row.direction,at:p.along,off:p.off,osmType:'seelane',osmId:row.id}];
  });
  if(places.length)mergeFacilities(places);
 }
 async function removeStop(row){
  if(row===uploadingStop||!canEdit(row))return;
  try{
   if(row.local)saveQueue(guestStops.filter(stop=>stop!==row));
   else{
    const cloud=window.RahyarCloud,client=cloud?.client();
    if(!client||!cloud.user||!navigator.onLine)throw Error('Connect and sign in to remove a shared stop.');
    const {data,error}=await client.from('rahyar_map_places').delete().eq('id',row.id).select('id');
    if(error||!data?.length)throw Error('Could not remove this map place.');
    revision++;rows=rows.filter(stop=>stop.id!==row.id);ownStops=ownStops.filter(stop=>stop.id!==row.id);
   }
   removeFromRoute(row.id);draw();window.RahyarPlaceGraphics?.update();
  }catch(error){message(error.message,true);}
 }
 async function setStopEditing(enabled){
  stopEditing=enabled&&isAdmin;
  cancelStopPick?.();cancelStopPick=null;
  const request=++stopEditorRevision;
  ownStops=[];
  window.RahyarPlaceGraphics?.update();
  if(!stopEditing)return;
  message('Find your reported truck stop on the map and hold it for 3 seconds.');
  const cloud=window.RahyarCloud,owner=cloud?.user?.id;
  if(!owner||!isAdmin)return;
  try{
   const {data,error}=await cloud.client().from('rahyar_map_places').select(fields).eq('name',passByName).limit(1000);
   if(request!==stopEditorRevision||cloud.user?.id!==owner)return;
   if(error)throw error;
   ownStops=data||[];
   window.RahyarPlaceGraphics?.update();
  }catch(error){if(request===stopEditorRevision)message('Could not load shared reports. Reports saved on this device are still available.',true);}
 }
 function beginStopMove(row){
  const request=stopEditorRevision;
  const owner=window.RahyarCloud?.user?.id;
  cancelStopPick?.();
  cancelStopPick=window.RahyarMapPlaces?.pick(async coord=>{
   cancelStopPick=null;
   if(request!==stopEditorRevision||window.RahyarCloud?.user?.id!==owner||!canEdit(row))return;
   const [longitude,latitude]=coord;
   if(!Number.isFinite(longitude)||!Number.isFinite(latitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)return;
   if(!row.local&&!confirm('Move this shared truck stop to the selected location?'))return;
   try{
    if(row.local){
     if(row===uploadingStop||!guestStops.includes(row))throw Error('This report was shared. Reopen editing mode and try again.');
     saveQueue(guestStops.map(stop=>stop===row?{...row,longitude,latitude}:stop));
    }else{
     const client=window.RahyarCloud?.client();
     if(!client||!canEdit(row))return;
     const {data,error}=await client.from('rahyar_map_places').update({longitude,latitude}).eq('id',row.id).select(fields).single();
     if(error||!data)throw Error('Could not move the shared truck stop.');
     if(window.RahyarCloud?.user?.id!==owner)return;
     revision++;
     rows=rows.map(stop=>stop.id===row.id?data:stop);
     ownStops=ownStops.map(stop=>stop.id===row.id?data:stop);
    }
    removeFromRoute(row.id);onRoute();draw();window.RahyarPlaceGraphics?.update();message('Map place moved.');
   }catch(error){message(error.message,true);}
  });
  message('Tap the exact new location on the map.');
 }
 function removeFromRoute(id){
  const next=roadFacilities.filter(place=>place.osmType!=='seelane'||place.osmId!==id);
  if(next.length!==roadFacilities.length){roadFacilities=next;rebuildRoadTargets();render();drawRoute();}
 }
 function openPlaceActions(row){
  if(!canEdit(row)||document.querySelector('dialog[open]'))return;
  const dialog=element('dialog');dialog.className='nav-feature-dialog';
  const close=element('button','Close');close.onclick=()=>dialog.close();
  dialog.append(editStopActions(row,()=>dialog.close()),close);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);dialog.showModal();
 }
 function editStopActions(row,close){
  const panel=element('div');panel.append(element('strong',smallStop(row)?'Reported truck stop':row.name));
  const move=element('button','Move'),remove=element('button','Delete');
  move.type=remove.type='button';
  move.onclick=()=>{close();beginStopMove(row);};
  remove.onclick=()=>{
   if(!canEdit(row))return;
   if(confirm(row.local?'Delete this truck stop from this device?':'Delete this shared truck stop for all drivers?')){
    close();void removeStop(row);
   }
  };
  panel.append(move,remove);return panel;
 }
 function stopActions(row,label,close){
  const panel=element('div');panel.append(label());
  const place={name:row.name===passByName?'Truck stop':row.name,coord:[row.longitude,row.latitude]};
  for(const [name,action] of [
   ['Navigate here',()=>{if(watch===null||confirm('Replace the current destination with this truck stop?'))setSearchedDestination(place,true);}],
   ['Add stop',()=>window.RahyarTripExtras?.add(place)],

  ]){
   const control=element('button',name);control.type='button';
   control.onclick=event=>{event.stopPropagation();close();action();};
   panel.append(control);
  }
  return panel;
 }
 function draw(){
  markers.forEach(marker=>marker.remove());markers=[];
  if(!navigationMap)return;
  for(const row of rows){
   if(row.name===passByName||locationKinds.includes(row.kind))continue;
   const label=()=>{const node=element('span',row.name+' · '+options.find(([id])=>id===row.kind)?.[1]);node.className='shared-place-pin';return node;};
   const coord=[row.longitude,row.latitude];
   const pin=element('button','◆');pin.type='button';pin.className='shared-place-pin';pin.title=row.name;
   if(canEdit(row))bindRahyarMarkerHold(pin,()=>openPlaceActions(row));
   pin.onclick=event=>{event.stopPropagation();new maplibregl.Popup().setLngLat(coord).setDOMContent(label()).addTo(navigationMap);};
   markers.push(new maplibregl.Marker({element:pin}).setLngLat(coord).addTo(navigationMap));
  }
 }
 async function reload(){
  const client=window.RahyarCloud?.client();if(!client)return;
  const request=++revision;
  const {data,error}=await client.from('rahyar_map_places').select(fields).limit(1000);
  if(error||request!==revision)return;
  const next=data||[];
  if(JSON.stringify(next)!==JSON.stringify(rows)){rows=next;draw();}
  const ids=new Set(rows.map(row=>row.id));
  const count=roadFacilities.length;
  roadFacilities=roadFacilities.filter(place=>place.osmType!=='seelane'||ids.has(place.osmId));
  if(roadFacilities.length!==count){rebuildRoadTargets();render();drawRoute();}
  onRoute();
 }
 async function edit(selectedId){
  const client=window.RahyarCloud?.client();
  if(!client||!window.RahyarCloud.user)return;
  const {data:admin}=await client.rpc('rahyar_claim_admin');if(admin!==true)return;
  const dialog=element('dialog');dialog.className='nav-feature-dialog';
  const title=element('h2','Permanent map places');
  const list=element('select');list.setAttribute('aria-label','Existing place');
  list.append(new Option('Add a new place',''));
  rows.forEach(row=>list.append(new Option(row.name,row.id)));
  const name=element('input');name.maxLength=90;name.placeholder='Place name';name.setAttribute('aria-label','Place name');
  const type=element('select');type.setAttribute('aria-label','Place type');for(const [key,label] of options)type.append(new Option(label,key));
  const direction=element('select');direction.setAttribute('aria-label','Entrance direction');for(const label of directions)direction.append(new Option(label||'Entrance direction unknown',label));
  if(selectedId)list.value=selectedId;
  const location=element('p');
  const status=element('p');status.setAttribute('role','status');
  const save=element('button','Save place'),remove=element('button','Remove place'),close=element('button','Close');
  let point;
  function load(){
   const row=rows.find(item=>item.id===list.value);
   point=row?[row.longitude,row.latitude]:lastPos&&gpsTime&&Date.now()-gpsTime<15000?[...lastPos]:null;
   name.value=row?.name||'';type.value=row?.kind||'rest';direction.value=row?.direction||'';
   location.textContent=point?'Map position: '+point.map(n=>n.toFixed(6)).join(', '):'A fresh GPS location is needed to add a place.';
   save.disabled=!point;remove.hidden=!row;
  }
  list.onchange=load;
  const move=element('button','Move on map');move.type='button';
  let picking=false;
  move.onclick=()=>{
   if(!list.value)return;
   picking=true;dialog.close();
   message('Tap the new location for this truck stop.');
   window.RahyarMapPlaces?.pick(coord=>{
    picking=false;point=coord;location.textContent='Map position: '+point.map(n=>n.toFixed(6)).join(', ');save.disabled=false;
    dialog.showModal();
   });
  };
  save.onclick=async()=>{
   if(!name.value.trim()||!point){status.textContent='Enter a name and confirm the displayed location.';return;}
   save.disabled=true;
   const values={name:name.value.trim(),kind:type.value,direction:direction.value||null,longitude:point[0],latitude:point[1]};
   try{
    const request=list.value?client.from('rahyar_map_places').update(values).eq('id',list.value):client.from('rahyar_map_places').insert(values);
    const {data,error}=await request.select(fields).single();
    if(error||!data)throw Error(error?.message||'Place could not be saved.');
    roadFacilities=roadFacilities.filter(place=>place.osmType!=='seelane'||place.osmId!==data.id);
    rebuildRoadTargets();render();drawRoute();
    await reload();dialog.close();
   }catch(error){status.textContent=error.message;}
   finally{save.disabled=false;}
  };
  remove.onclick=async()=>{
   if(!confirm('Remove this place from RAHYAR for all users?'))return;
   const {data,error}=await client.from('rahyar_map_places').delete().eq('id',list.value).select('id').single();
   if(error||!data){status.textContent=error?.message||'Place could not be removed.';return;}
   await reload();dialog.close();
  };
  close.onclick=()=>dialog.close();
  dialog.append(title,list,name,type,direction,location,move,save,remove,close,status);
  document.body.append(dialog);dialog.addEventListener('close',()=>{if(!picking&&!dialog.open)dialog.remove();});load();dialog.showModal();
 }
 function addLocation(){
  const cloud=window.RahyarCloud,client=cloud?.client();
  const dialog=element('dialog');dialog.className='nav-feature-dialog';
  const form=element('form');
  const category=element('select');
  for(const [value,label] of options.filter(([key])=>locationKinds.includes(key)))category.append(new Option(label,value));
  const name=element('input');name.required=true;name.maxLength=90;name.setAttribute('list','rahyar-location-brands');
  const brands=element('datalist');brands.id='rahyar-location-brands';
  category.onchange=()=>brands.replaceChildren(...(locationBrands[category.value]||[]).map(value=>new Option(value)));
  category.onchange();
  const address=element('input');address.required=true;address.maxLength=1800;
  const suggestions=element('div'),status=element('p');status.setAttribute('role','status');
  const labeled=(label,control)=>{const row=element('label',label);row.append(control);return row;};
  const find=element('button','Find address');find.type='submit';
  const cancel=element('button','Close');cancel.type='button';cancel.onclick=()=>dialog.close();
  form.append(element('h2','Add location'),labeled('Category',category),labeled('Name or brand',name),brands,
   labeled('Address, coordinates or map link',address),find,suggestions,status,cancel);
  dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
  if(!client||!cloud.user||cloud.user.is_anonymous){find.disabled=true;status.textContent='Sign in to add a place to the shared map.';return;}
  const invalidate=()=>suggestions.replaceChildren();
  form.addEventListener('input',invalidate);
  form.onsubmit=async event=>{
   event.preventDefault();invalidate();
   const input=address.value.trim(),value=name.value.trim(),kind=category.value,owner=cloud.user?.id;
   if(!input||!value||!owner)return;
   find.disabled=true;status.textContent='Looking up location…';
   try{
    let query=input;
    if(/^https:\/\//i.test(input)){
     const link=new URL(input);
     const explicit=(link.searchParams.get('query')||link.searchParams.get('q')||'');
     const pin=link.pathname.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/);
     query=explicit||(pin?pin[1]+', '+pin[2]:'');
     if(!query)throw Error('Copy the street address or the coordinates from this map link.');
    }
    const pin=query.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    const matches=pin&&Math.abs(+pin[1])<=90&&Math.abs(+pin[2])<=180
     ?[{name:query,coord:[+pin[2],+pin[1]]}]:await lookupOnlinePlaces(query,suggestionLocation(),true);
    if(!dialog.open||input!==address.value.trim()||value!==name.value.trim()||kind!==category.value)return;
    status.textContent=matches.length?'Select the matching address to save it on the shared map.':'No matching location found.';
    for(const match of matches.slice(0,8)){
     const choice=element('button',match.providerAddress||match.addressLabel||match.name);choice.type='button';
     choice.onclick=async()=>{
      if(cloud.user?.id!==owner||choice.disabled)return;
      const [longitude,latitude]=match.coord;
      if(rows.some(row=>row.kind===kind&&row.name.toLowerCase()===value.toLowerCase()&&hav(match.coord,[row.longitude,row.latitude])<75)){
       status.textContent='This location is already on the shared map.';return;
      }
      const buttons=[...suggestions.children];buttons.forEach(button=>button.disabled=true);
      try{
       const {data,error}=await client.from('rahyar_map_places').insert({name:value,kind,longitude,latitude}).select(fields).single();
       if(error||!data)throw Error(error?.message||'Could not save this location.');
       revision++;rows.push(data);editableIds.add(data.id);invalidate();draw();onRoute();window.RahyarPlaceGraphics?.update();
       status.textContent='Location saved on the shared map.';cancel.textContent='Done';
      }catch(error){status.textContent=error.message;buttons.forEach(button=>button.disabled=false);}
     };
     suggestions.append(choice);
    }
   }catch(error){status.textContent=error.message;}finally{find.disabled=false;}
  };
 }
 function reportPlace(){
  const cloud=window.RahyarCloud;
  const client=cloud?.client();
  const form=element('form');
  const dialog=element('dialog');dialog.className='nav-feature-dialog';
  const status=element('p');status.setAttribute('role','status');
  const name=element('input');name.required=true;name.maxLength=90;
  name.placeholder='e.g. Petro-Pass or Pine Creek Truck Rest Area';
  const nameLabel=element('label','Place name');nameLabel.append(name);
  const type=element('select');
  for(const [key,label] of options.filter(([key])=>['fuel','rest'].includes(key)))type.append(new Option(label,key));
  const typeLabel=element('label','Place type');typeLabel.append(type);
  const save=element('button','Save for everyone');save.type='submit';
  const cancel=element('button','Cancel');cancel.type='button';cancel.onclick=()=>dialog.close();
  form.append(element('h2','Report a missing truck place'),typeLabel,nameLabel,status,save,cancel);
  dialog.append(form);document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove());
  dialog.showModal();
  save.disabled=true;
  if(!client||!cloud.user||cloud.user.is_anonymous){
   status.textContent='Sign in to RAHYAR to add a permanent place.';return;
  }
  let point=null;
  const setPoint=coord=>{
   point=coord;save.disabled=false;
   status.textContent='This GPS location will be visible to everyone: '+point.map(n=>n.toFixed(5)).join(', ');
  };
  status.textContent='Finding your GPS location…';
  if(typeof roadPositionFresh==='function'&&roadPositionFresh()&&lastAccuracyMeters<=75)setPoint([...lastPos]);
  else if(navigator.geolocation)navigator.geolocation.getCurrentPosition(fix=>{
   if(!dialog.open)return;
   if(fix.coords.accuracy>75){status.textContent='GPS is too imprecise. Try again with a clearer view of the sky.';return;}
   setPoint([fix.coords.longitude,fix.coords.latitude]);
  },()=>{status.textContent='A GPS location is needed to save this place.';},{enableHighAccuracy:true,maximumAge:0,timeout:12000});
  else status.textContent='GPS is unavailable.';
  form.onsubmit=async event=>{
   event.preventDefault();
   const value=name.value.trim();
   if(!point||!value||save.disabled)return;
   if(rows.some(row=>row.kind===type.value&&hav(point,[row.longitude,row.latitude])<=100&&row.name.toLowerCase()===value.toLowerCase())){
    status.textContent='This place is already on the shared map.';return;
   }
   save.disabled=true;status.textContent='Saving to the shared map…';
   try{
    const {data,error}=await client.from('rahyar_map_places').insert({name:value,kind:type.value,longitude:point[0],latitude:point[1]}).select(fields).single();
    if(error||!data)throw Error(error?.message||'Place could not be saved.');
    revision++;
    if(!rows.some(row=>row.id===data.id))rows.push(data);
    editableIds.add(data.id);draw();onRoute();
    status.textContent='Saved for everyone.';cancel.textContent='Done';
   }catch(error){status.textContent=error.message;save.disabled=false;}
  };
 }
 let stopStatusTimer;
 async function reportPassingStop(mode){
  if(!window.RahyarCloud?.isAdmin)return;
  const reportStatus=(text,error=false)=>{
   $('dashboard-report-status').textContent=text;
   stopMessage.textContent=text;message(text,error);
   if(!error){
    const notice=$('message');notice.classList.add('truck-stop-notice');
    clearTimeout(stopStatusTimer);
    stopStatusTimer=setTimeout(()=>notice.classList.remove('truck-stop-notice'),4200);
   }
  };
  if(!roadPositionFresh()||!lastPos?.every(Number.isFinite)||!Number.isFinite(lastAccuracyMeters)||lastAccuracyMeters>75){
   reportStatus('A fresh GPS location is needed to report a truck stop.',true);return;
  }
  const point=[...lastPos];
  const heading=passingStopHeading(point);
  const direction=reportedDirection(mode,heading);
  if(!direction){reportStatus('GPS travel direction is unavailable. Try again once the direction is known.',true);return;}
  const values={id:crypto.randomUUID(),name:passByName,kind:'rest',longitude:point[0],latitude:point[1],direction,report_orientation:mode,local:true};
  try{saveQueue([...guestStops.filter(row=>row.direction!==direction||hav(point,[row.longitude,row.latitude])>200||row===uploadingStop),values]);}
  catch{reportStatus('This device could not save the truck stop.',true);return;}
  window.RahyarPlaceGraphics?.confirmTruckStop(values.id,point,direction);
  draw();
  reportStatus('Truck stop saved on this device · waiting to share.');
  void flushStops();
 }
 async function flushStops(){
  const cloud=window.RahyarCloud,client=cloud?.client();
  if(syncingStops||!guestStops.length||!client||!cloud.isAdmin||!cloud.user||cloud.user.is_anonymous||!navigator.onLine)return;
  const owner=cloud.user.id;
  syncingStops=true;
  try{
   for(const row of [...guestStops]){
    if(cloud.user?.id!==owner)break;
    if(!guestStops.includes(row))continue;
    if(!row.id){
     row.id=crypto.randomUUID();
     saveQueue([...guestStops]);
    }
    uploadingStop=row;
    const {id,latitude,longitude,direction,report_orientation}=row;
    if(!['forward','return'].includes(report_orientation))continue;
    const {data,error}=await client.rpc('rahyar_record_roadside_stop',{
     stop_id:id,lon:longitude,lat:latitude,travel_direction:direction,orientation:report_orientation
    }).single();
    if(error)break;
    saveQueue(guestStops.filter(stop=>stop!==row));
    if(data){
     revision++;
     const outsideDuplicate=stop=>stop.name!==passByName||stop.direction!==direction||hav([longitude,latitude],[stop.longitude,stop.latitude])>200;
     rows=[...rows.filter(outsideDuplicate),data];
     if(stopEditing&&isAdmin)ownStops=[...ownStops.filter(outsideDuplicate),data];
    }
    const status=$('dashboard-report-status');
    if(!guestStops.length&&status.textContent.includes('waiting to share'))status.textContent='Truck stop saved for everyone.';
   }
  }catch{}
  finally{uploadingStop=null;syncingStops=false;draw();}
 }
 async function account(){
  const button=$('shared-place-admin');
  if(!button)return;
  const cloud=window.RahyarCloud,user=cloud?.user;
  button.hidden=true;isAdmin=false;editableIds=new Set();
  if(!user){if($('edit-reported-truck-stops'))$('edit-reported-truck-stops').closest('label').hidden=true;void setStopEditing(false);draw();return;}
  const client=cloud.client();
  const [admin,ids]=await Promise.all([client.rpc('rahyar_claim_admin'),client.rpc('rahyar_editable_map_place_ids')]);
  if(cloud.user?.id!==user.id)return;
  isAdmin=admin.data===true;
  editableIds=new Set(ids.data||[]);
  button.hidden=!isAdmin;
  if($('edit-reported-truck-stops'))$('edit-reported-truck-stops').closest('label').hidden=!isAdmin;
  if(stopEditing)void setStopEditing(true);
  draw();window.RahyarPlaceGraphics?.update();
 }
 window.RahyarSharedPlaces={reload,onRoute,setStopEditing,draw,truckIcon,addLocation,
  quickReportStop(mode){if(window.RahyarCloud?.isAdmin&&['forward','return'].includes(mode))void reportPassingStop(mode);},
  figureActions(id){
   const row=rows.find(place=>place.id===id);
   if(!row)return null;
   return {id,shared:true,
    editActions:canEdit(row)?close=>editStopActions(row,close):null,
    actions:close=>stopActions(row,()=>element('strong',row.name),close)};
  },
  editableTruckStops:()=>stopEditing?[...guestStops,...ownStops].filter(row=>row.name===passByName).map(row=>({
   id:row.id,coord:[row.longitude,row.latitude],editing:true,editActions:close=>editStopActions(row,close)
  })):null,
  reportedTruckStops:()=>[...rows,...guestStops].filter(smallStop).map(row=>({id:row.id,name:row.name===passByName?null:row.name,coord:[row.longitude,row.latitude],direction:row.direction,editActions:canEdit(row)?close=>editStopActions(row,close):null,actions:close=>stopActions(row,()=>element('strong','Truck stop'),close)})),mapLocations:()=>rows.filter(row=>locationKinds.includes(row.kind)).map(row=>({name:row.name,coord:[row.longitude,row.latitude],sharedBrand:{label:options.find(([key])=>key===row.kind)[1],symbol:locationSymbols[row.kind],retail:row.kind!=='fuel'}}))};
 const contribute=element('button','Fuel / truck rest area');contribute.type='button';contribute.className='secondary';contribute.onclick=reportPlace;
 const choices=element('div');choices.className='truck-stop-report-options';
 choices.setAttribute('role','group');choices.setAttribute('aria-label','Truck stop direction');
 const reportButtons=$('report-dialog').querySelector('.report-buttons');
 for(const [mode,label,rotation] of [['forward','Your direction',0],['return','Opposite direction',180],['both','Both directions',0]]){
  const button=element('button');button.type='button';button.className='secondary';
  button.innerHTML=truckIcon(rotation);
  button.append(element('span',label));
  button.onclick=()=>reportPassingStop(mode);
  choices.append(button);
 }
 const title=element('strong','Report a small truck stop');
 title.className='truck-stop-report-title';
 const secondaryChoices=element('div');secondaryChoices.className='truck-stop-report-options report-other-options';
 secondaryChoices.prepend(contribute);
 reportButtons.append(secondaryChoices);
 const stopDialog=element('dialog');stopDialog.className='nav-feature-dialog';
 const stopMessage=element('p');stopMessage.setAttribute('role','status');
 const stopAccount=element('button','Open account');stopAccount.type='button';stopAccount.className='secondary';
 stopAccount.onclick=()=>{stopDialog.close();$('open-account').click();};
 const stopClose=element('button','Close');stopClose.type='button';stopClose.className='secondary';
 stopClose.onclick=()=>stopDialog.close();
 stopDialog.append(title,choices,stopMessage,stopAccount,stopClose);
 document.body.append(stopDialog);
 const stopReport=element('button');stopReport.type='button';stopReport.id='report-small-truck-stop';
 stopReport.className='nav-icon';stopReport.title='Report a small truck stop';
 stopReport.setAttribute('aria-label','Report a small truck stop');
 stopReport.innerHTML=truckIcon(0);
 stopReport.onclick=()=>{updateReportControls();stopDialog.showModal();};
 $('report-open').before(stopReport);
 reportButtons.append(Object.assign(element('button','Small truck stop'),{
  type:'button',className:'secondary',onclick:()=>{$('report-dialog').close();stopReport.click();}
 }));
 function updateReportControls(){
  const cloud=window.RahyarCloud;
  const admin=cloud?.isAdmin===true;
  choices.hidden=sync.hidden=!admin;
  stopAccount.hidden=!!cloud?.user;
  stopMessage.textContent=admin?'Choose the direction that can access this stop.':
   cloud?.user?'An administrator account is required to publish a roadside stop.':'Sign in with your administrator account to report a small truck stop.';
 }

 const sync=element('button','Share truck stops saved on this device');sync.type='button';sync.className='secondary';
 sync.onclick=async()=>{
  const status=$('cloud-status');
  if(!window.RahyarCloud?.user){status.textContent='Sign in to share saved truck stops.';return;}
  await flushStops();
  status.textContent=guestStops.length?'Truck stops are saved on this device and will retry automatically.':'Saved truck stops are shared.';
 };
 $('cloud-signout').after(sync);
 window.addEventListener('rahyar:account-role',updateReportControls);
 window.addEventListener('rahyar:account-state',updateReportControls);
 updateReportControls();
 const admin=element('button','Add or edit permanent map places');admin.id='shared-place-admin';admin.type='button';admin.className='secondary';admin.hidden=true;
 admin.onclick=()=>edit().catch(error=>message(error.message,true));
 $('report-dialog').append(admin);
 document.addEventListener('rahyar:auth',()=>{account().catch(()=>{});reload().catch(()=>{});void flushStops();});
 draw();reload().catch(()=>{});
 window.addEventListener('online',()=>{void flushStops();reload().catch(()=>{});});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void flushStops();});
 setInterval(()=>{if(!document.hidden){void flushStops();reload().catch(()=>{});}},120000);
})();
