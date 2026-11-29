'use strict';
(() => {
 let rows=[],markers=[],revision=0;
 const options=[['scale','Truck scale'],['truck','Truck stop'],['rest','Rest area'],['parking','Truck parking']];
 const directions=['','Both','Northbound','Southbound','Eastbound','Westbound'];
 const fields='id,name,kind,latitude,longitude,direction';
 const element=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
 function onRoute(){
  if(coords.length<2)return;
  const places=rows.flatMap(row=>{
   const coord=[row.longitude,row.latitude],p=project(coord);
   if(p.off>2500||p.along<progress-150)return [];
   return [{name:row.name,coord,kind:row.kind==='parking'?'rest':row.kind,access:'public',
    authority:'seelane',direction:row.direction,at:p.along,off:p.off,osmType:'seelane',osmId:row.id}];
  });
  if(places.length)mergeFacilities(places);
 }
 function draw(){
  markers.forEach(marker=>marker.remove());markers=[];
  if(!map)return;
  for(const row of rows){
   const label=()=>{const node=element('span',row.name+' · '+options.find(([id])=>id===row.kind)?.[1]);node.className='shared-place-pin';return node;};
   markers.push(L.circleMarker([row.latitude,row.longitude],{radius:6,color:'#63eeb4',fillOpacity:.85}).bindTooltip(label).addTo(map));
   if(navigationMap){
    const pin=element('button','◆');pin.type='button';pin.className='shared-place-pin';pin.title=row.name;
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
   if(!confirm('Remove this place from SeeLane for all users?'))return;
   const {data,error}=await client.from('rahyar_map_places').delete().eq('id',list.value).select('id').single();
   if(error||!data){status.textContent=error?.message||'Place could not be removed.';return;}
   await reload();dialog.close();
  };
  close.onclick=()=>dialog.close();
  dialog.append(title,list,name,type,direction,location,save,remove,close,status);
  document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());load();dialog.showModal();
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
 window.RahyarSharedPlaces={reload,onRoute};
 const admin=element('button','Add or edit permanent map places');admin.id='shared-place-admin';admin.type='button';admin.className='secondary';admin.hidden=true;
 admin.onclick=()=>edit().catch(error=>message(error.message,true));
 $('report-dialog').append(admin);
 document.addEventListener('rahyar:auth',()=>{account().catch(()=>{});reload().catch(()=>{});});
 window.addEventListener('online',()=>reload().catch(()=>{}));
 setInterval(()=>{if(!document.hidden)reload().catch(()=>{});},120000);
})();
