'use strict';
(() => {
 let rows=[],markers=[],revision=0;
 const options=[['scale','Truck scale'],['truck','Truck stop'],['rest','Rest area'],['fuel','Commercial truck fuel'],['parking','Truck parking']];
 const directions=['','Both','Northbound','Southbound','Eastbound','Westbound'];
 const guestKey='rahyar.guestTruckStops.v1';
 let guestStops=[];
 try{const stored=JSON.parse(localStorage.getItem(guestKey)||'[]');if(Array.isArray(stored))guestStops=stored.filter(row=>Number.isFinite(row.latitude)&&Number.isFinite(row.longitude));}catch{}
 const passByName='Truck stop reported from road';
 const fields='id,name,kind,latitude,longitude,direction';
 const element=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
 const cardinalDirections=['Northbound','Eastbound','Southbound','Westbound'];
 function reportedDirection(mode,heading){
  if(mode==='both')return 'Both';
  if(!Number.isFinite(heading))return null;
  return cardinalDirections[Math.round((heading+(mode==='return'?180:0))/90)%4];
 }
 function coversDirection(existing,requested){
  return existing==='Both'||existing===requested;
 }
 function truckIcon(rotation=90){
  return '<svg viewBox="0 0 32 32" aria-hidden="true"><g transform="rotate('+rotation+' 16 16)"><path d="M9 14V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v7" fill="#2b89da" stroke="#133a64" stroke-width="1.5"/><path d="M12 7h8l1 4H11z" fill="#d5f2ff"/><path d="M9 12h14v15a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1z" fill="#edf6ff" stroke="#133a64" stroke-width="1.5"/><path d="M8 15v4m16-4v4M8 23v4m16-4v4" stroke="#192736" stroke-width="2.5" stroke-linecap="round"/></g></svg>';
 }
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
 function draw(){
  markers.forEach(marker=>marker.remove());markers=[];
  if(!map)return;
  for(const row of [...rows,...guestStops]){
   const label=()=>{const node=element('span',row.name===passByName?(row.local?'Truck stop · On this device · Approximate location':'Truck stop · Driver report · Approximate location'):row.name+' · '+options.find(([id])=>id===row.kind)?.[1]);node.className='shared-place-pin';return node;};
   const latLng=[row.latitude,row.longitude];
   const isReportedStop=row.name===passByName;
   const leafletMarker=row.name===passByName
    ?L.marker(latLng,{icon:L.divIcon({className:'shared-truck-stop-pin',html:truckIcon(),iconSize:[28,28]})})
    :L.circleMarker(latLng,{radius:6,color:'#63eeb4',fillOpacity:.85});
   markers.push(leafletMarker.bindTooltip(label).addTo(map));
   if(navigationMap){
    const pin=element('button',isReportedStop?'':'◆');pin.type='button';
    pin.className=isReportedStop?'shared-truck-stop-pin':'shared-place-pin';pin.title=row.name;
    if(isReportedStop){pin.innerHTML=truckIcon();pin.setAttribute('aria-label',row.name+(row.direction?' · '+row.direction:''));}
    pin.onclick=event=>{event.stopPropagation();new maplibregl.Popup().setLngLat([row.longitude,row.latitude]).setDOMContent(label()).addTo(navigationMap);};
    markers.push(new maplibregl.Marker({element:pin}).setLngLat([row.longitude,row.latitude]).addTo(navigationMap));
   }
  }
 }
 async function reload(){
  const client=window.RahyarCloud?.client();if(!client)return;
  const request=++revision;
  const {data,error}=await client.from('rahyar_map_places').select(fields).limit(1000);
  if(error||request!==revision)return;
  rows=data||[];draw();
  const ids=new Set(rows.map(row=>row.id));
  const count=roadFacilities.length;
  roadFacilities=roadFacilities.filter(place=>place.osmType!=='seelane'||ids.has(place.osmId));
  if(roadFacilities.length!==count){rebuildRoadTargets();render();drawRoute();}
  onRoute();
 }
 async function edit(){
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
  dialog.append(title,list,name,type,direction,location,save,remove,close,status);
  document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());load();dialog.showModal();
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
    draw();onRoute();
    status.textContent='Saved for everyone.';cancel.textContent='Done';
   }catch(error){status.textContent=error.message;save.disabled=false;}
  };
 }
 let savingPassingStop=false,stopStatusTimer;
 async function reportPassingStop(mode){
  if(savingPassingStop)return;
  const reportStatus=(text,error=false)=>{
   $('dashboard-report-status').textContent=text;message(text,error);
   if(!error){
    const notice=$('message');notice.classList.add('truck-stop-notice');
    clearTimeout(stopStatusTimer);
    stopStatusTimer=setTimeout(()=>notice.classList.remove('truck-stop-notice'),4200);
   }
  };
  const cloud=window.RahyarCloud,client=cloud?.client();
  if(!roadPositionFresh()||!lastPos?.every(Number.isFinite)||!Number.isFinite(lastAccuracyMeters)||lastAccuracyMeters>75){
   reportStatus('A fresh GPS location is needed to report a truck stop.',true);return;
  }
  const direction=reportedDirection(mode,gpsTravelHeading);
  if(!direction){reportStatus('GPS travel direction is unavailable. Try again once the direction is known.',true);return;}
  const point=[...lastPos];
  if([...rows,...guestStops].some(row=>row.name===passByName&&coversDirection(row.direction,direction)&&hav(point,[row.longitude,row.latitude])<=75)){
   reportStatus('This truck stop was already reported nearby.');return;
  }
  const values={name:passByName,kind:'rest',longitude:point[0],latitude:point[1],direction};
  if(!client||!cloud.user||cloud.user.is_anonymous){
   const next=[...guestStops,{...values,local:true}];
   try{localStorage.setItem(guestKey,JSON.stringify(next));}
   catch{reportStatus('This device could not save the truck stop.',true);return;}
   guestStops=next;draw();
   reportStatus('Truck stop saved on this device · approximate location.');
   return;
  }
  savingPassingStop=true;
  try{
   const {data,error}=await client.from('rahyar_map_places').insert(values).select(fields).single();
   if(error||!data)throw Error('Truck stop could not be saved. Check your connection.');
   revision++;
   if(!rows.some(row=>row.id===data.id))rows.push(data);
   draw();
   reportStatus('Truck stop saved for everyone · approximate location.');
  }catch(error){reportStatus(error.message,true);}
  finally{savingPassingStop=false;}
 }
 async function account(){
  const button=$('shared-place-admin');
  if(!button)return;
  button.hidden=true;
  const cloud=window.RahyarCloud,user=cloud?.user;
  if(!user)return;
  const {data}=await cloud.client().rpc('rahyar_claim_admin');
  if(cloud.user?.id===user.id)button.hidden=data!==true;
 }
 window.RahyarSharedPlaces={reload,onRoute,reportedTruckStops:()=>[...rows,...guestStops].filter(row=>row.name===passByName).map(row=>({coord:[row.longitude,row.latitude],direction:row.direction})),nearbyFuel:()=>rows.filter(row=>row.kind==='fuel').map(row=>({name:row.name,coord:[row.longitude,row.latitude]}))};
 const contribute=element('button','Report missing fuel or truck rest area');contribute.type='button';contribute.className='secondary';contribute.onclick=reportPlace;
 const choices=element('div');choices.className='truck-stop-report-options';
 choices.setAttribute('role','group');choices.setAttribute('aria-label','Truck stop direction');
 const reportButtons=$('report-dialog').querySelector('.report-buttons');
 for(const [mode,label,rotation] of [['forward','Your direction',0],['return','Opposite direction',180],['both','Both directions',90]]){
  const button=element('button');button.type='button';button.className='secondary';
  button.innerHTML=truckIcon(rotation);
  button.append(element('span',label));
  button.onclick=()=>reportPassingStop(mode);
  choices.append(button);
 }
 const title=element('strong','Report a truck stop');
 title.className='truck-stop-report-title';
 reportButtons.append(title,choices,contribute);
 const sync=element('button','Share truck stops saved on this device');sync.type='button';sync.className='secondary';
 sync.onclick=async()=>{
  const cloud=window.RahyarCloud,client=cloud?.client();
  const status=$('cloud-status');
  if(!cloud?.user||cloud.user.is_anonymous||!client){status.textContent='Sign in to share saved truck stops.';return;}
  sync.disabled=true;
  try{
   for(const row of [...guestStops]){
    const {name,kind,latitude,longitude,direction=null}=row;
    if(!rows.some(place=>place.name===name&&coversDirection(place.direction,direction)&&hav([longitude,latitude],[place.longitude,place.latitude])<=75)){
     const {data,error}=await client.from('rahyar_map_places').insert({name,kind,latitude,longitude,direction}).select(fields).single();
     if(error||!data)throw Error('Sharing paused. The remaining stops are saved on this device.');
     revision++;rows.push(data);
    }
    const next=guestStops.filter(place=>place!==row);localStorage.setItem(guestKey,JSON.stringify(next));guestStops=next;
   }
   status.textContent='Saved truck stops are shared.';
  }catch(error){status.textContent=error.message;}
  finally{sync.disabled=false;draw();}
 };
 $('cloud-signout').after(sync);
 const admin=element('button','Add or edit permanent map places');admin.id='shared-place-admin';admin.type='button';admin.className='secondary';admin.hidden=true;
 admin.onclick=()=>edit().catch(error=>message(error.message,true));
 $('report-dialog').append(admin);
 document.addEventListener('rahyar:auth',()=>{account().catch(()=>{});reload().catch(()=>{});});
 draw();reload().catch(()=>{});
 window.addEventListener('online',()=>reload().catch(()=>{}));
 setInterval(()=>{if(!document.hidden)reload().catch(()=>{});},120000);
})();
