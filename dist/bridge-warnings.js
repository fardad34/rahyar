'use strict';
function bridgeLimitValue(value,type){
 const text=String(value||'').trim().toLowerCase();
 if(type==='height'){
  const feet=text.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft)(?:\s*(\d+(?:\.\d+)?)\s*(?:"|in))?$/);
  if(feet)return Number(feet[1])*.3048+Number(feet[2]||0)*.0254;
 }
 const numeric=text.match(/^(\d+(?:[.,]\d+)?)\s*([a-z]*)$/);
 if(!numeric)return null;
 const number=Number(numeric[1].replace(',','.')),unit=numeric[2];
 if(number<=0)return null;
 if(type==='height')return !unit||unit==='m'?number:unit==='cm'?number/100:null;
 return !unit||unit==='t'?number:unit==='kg'?number/1000:unit==='lbs'||unit==='lb'?number*.00045359237:null;
}

(() => {
 const cache=new WeakMap();
 function pointDistance(point,a,b){
  const k=Math.cos(point[1]*Math.PI/180),ax=(a[0]-point[0])*k,ay=a[1]-point[1],dx=(b[0]-a[0])*k,dy=b[1]-a[1];
  const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(ax+t*dx,ay+t*dy)*111195;
 }
 function simplify(line){
  const keep=new Set([0,line.length-1]),jobs=[[0,line.length-1]];
  while(jobs.length){
   const [a,b]=jobs.pop();let max=16,picked=-1;
   for(let i=a+1;i<b;i++){const distance=pointDistance(line[i],line[a],line[b]);if(distance>max){max=distance;picked=i;}}
   if(picked>=0){keep.add(picked);jobs.push([a,picked],[picked,b]);}
  }
  return [...keep].sort((a,b)=>a-b).map(index=>line[index]);
 }
 const keys=['maxheight','maxheight:physical','maxaxleload'];
 function restrictions(route){
  if(cache.has(route))return cache.get(route);
  const line=simplify(route.geometry.coordinates);
  const chunks=[];
  for(let index=0;index<line.length-1;index+=99)chunks.push(line.slice(index,index+100));
  const result=(async()=>{
   const list=[];
   let complete=chunks.length<=6;
   for(let i=0;i<Math.min(6,chunks.length);i+=2){
    const section=await Promise.allSettled(chunks.slice(i,i+2).map(async points=>{
     const around='(around:24,'+points.flatMap(p=>[p[1],p[0]].map(v=>v.toFixed(5))).join(',')+')';
     const query='[out:json][timeout:9];('+keys.map(key=>'node["'+key+'"]'+around+';way[highway]["'+key+'"]'+around+';').join('')+');out geom;';
     const data=await getJSON('https://overpass-api.de/api/interpreter',{method:'POST',body:new URLSearchParams({data:query})},11000);
     if(data.remark||!Array.isArray(data.elements))throw Error('Incomplete restriction lookup');
     return data.elements;
    }));
    for(const value of section){if(value.status==='fulfilled')list.push(...value.value);else complete=false;}
   }
   const unique=new Map();
   for(const element of list){
    const tags=element.tags||{},limits={height:bridgeLimitValue(tags.maxheight,'height'),physical:bridgeLimitValue(tags['maxheight:physical'],'height'),axle:bridgeLimitValue(tags.maxaxleload,'axle')};
    const heights=[limits.height,limits.physical].filter(Number.isFinite);
    const height=heights.length?Math.min(...heights):null;
    if(height===null&&limits.axle===null)continue;
    const points=element.type==='node'?[[element.lon,element.lat]]:(element.geometry||[]).map(point=>[point.lon,point.lat]);
    if(!points.length)continue;
    unique.set(element.type+element.id,{id:element.type+element.id,points,height,axle:limits.axle});
   }
   return {rows:[...unique.values()],complete};
  })();
  cache.set(route,result);
  return result;
 }
 function matches(row,route){
  const line=route.geometry.coordinates;
  for(const coord of row.points)for(let i=1;i<line.length;i++){
   if(pointDistance(coord,line[i-1],line[i])>18)continue;
   if(row.points.length>1){
    const road=bearingBetween(row.points[0],row.points.at(-1)),heading=bearingBetween(line[i-1],line[i]);
    const delta=Math.abs(((road-heading+540)%360)-180);
    if(delta>32&&delta<148)continue;
   }
   return coord;
  }
  return null;
 }
 function describe(row,profile={}){
  const details=[];
  const height=Number(profile?.height),axle=Number(profile?.axle_load);
  if(row.height!==null&&(row.height<4.4||height>0&&row.height-height<=.2)){
   details.push(row.height.toFixed(2)+' m clearance'+(height>0?row.height<=height?' · height conflict':row.height-height<=.2?' · close to vehicle height':'':' · vehicle height unknown'));
  }
  if(row.axle!==null)details.push(row.axle+' t per axle'+(axle>0?axle>row.axle?' · axle weight exceeds limit':'':' · vehicle axle load unknown'));
  return details.join(' · ');
 }
 let epoch=0,activeRoute,warningRows=[],notice,stages=new Map(),dismissed=new Set(),displayed;
 function fetchActive(route){
  activeRoute=route;warningRows=[];stages.clear();dismissed.clear();
  const request=++epoch;
  restrictions(route).then(({rows})=>{
   if(request!==epoch)return;
   warningRows=rows.flatMap(row=>{
    const coord=matches(row,route);
    return coord?[{...row,coord}]:[];
   });
  }).catch(()=>{});
 }
 function update(live,host){
  if(!notice){
   notice=document.createElement('div');notice.className='nav-station-warning nav-bridge-warning';notice.setAttribute('role','status');host.append(notice);
   notice.onclick=()=>{if(displayed) dismissed.add(displayed);notice.hidden=true;};
  }
  notice.hidden=true;
  if(!live||activeRouteVehicle!=='truck'||!activeNavigationRoute)return;
  if(activeNavigationRoute!==activeRoute)fetchActive(activeNavigationRoute);
  const now=Date.now(),candidates=[];
  for(const row of warningRows){
   const match=project(row.coord),d=match.along-progress,detail=describe(row,activeTruckProfile);
   if(!detail||dismissed.has(row.id)||match.off>24||d>3000||d< -40)continue;
   if(!stages.has(row.id))stages.set(row.id,now+15000);
   if(d<=1000||now<stages.get(row.id))candidates.push({d,detail,id:row.id});
  }
  if(candidates.length){
   const next=candidates.sort((a,b)=>a.d-b.d)[0];
   displayed=next.id;
   notice.textContent='Mapped bridge restriction · '+next.detail+' · '+nearDistance(Math.max(0,next.d));
   notice.hidden=false;
  }
 }
 async function overview(route,output,alertsOnly=false){
  if(!alertsOnly)output.textContent='Checking mapped bridge restrictions…';
  try{
   const {rows}=await restrictions(route);
   const alerts=rows.filter(row=>matches(row,route)).map(row=>describe(row,activeTruckProfile)).filter(Boolean);
   if(alertsOnly){output.hidden=!alerts.length;if(!alerts.length)return;}
   output.textContent=alerts.length?'Mapped bridge warnings: '+alerts.join(' | ')+'. Follow posted limits.':'No applicable mapped bridge alert found. Bridge clearance and axle limits may be missing.';
  }catch{if(!alertsOnly)output.textContent='Bridge restrictions could not be checked. Follow posted limits.';}
 }
 window.RahyarBridgeWarnings={overview,update};
})();
