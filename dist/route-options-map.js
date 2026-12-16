'use strict';
function routeMapDuration(seconds){
 const minutes=Math.max(1,Math.round(seconds/60));
 if(seconds<3600)return Math.min(59,minutes)+' min';
 const remainder=minutes%60;
 return Math.floor(minutes/60)+' h'+(remainder?' '+remainder+' min':'');
}

(() => {
 let choices=[],selected=0,labels=[],fallback=[],styleBound=false,pending=true,selectedUntil=0,expiryTimer;
 function blocked(route){
  if(!route)return false;
  if(typeof routeRetracesItself==='function'&&routeRetracesItself(route.geometry.coordinates))return true;
  if(!window.RahyarRouteMemory)return false;
  return (window.RahyarCloud?.reports||[]).some(report=>report.category==='closed'&&
   Number.isFinite(report.longitude)&&Number.isFinite(report.latitude)&&
   window.RahyarRouteMemory.gap([report.longitude,report.latitude],route.geometry.coordinates)<35);
 }
 const branchLimits=new WeakMap(),passed=new Set();
 function onProgress(along){
  if(choices.length<2||!coords.length||typeof project!=='function')return;
  let changed=false;
  choices.forEach((route,index)=>{
   if(index===selected||passed.has(route))return;
   const cached=branchLimits.get(route);
   let start=cached?.active===choices[selected]?cached.start:undefined;
   if(start===undefined){
    start=Infinity;
    const line=route.geometry.coordinates,step=Math.max(1,Math.floor(line.length/1600));
    let lastShared=null,away=0;
    for(let i=0;i<line.length;i+=step){
     const match=project(line[i]);
     if(match.off<55){lastShared=match.along;away=0;}
     else if(++away>=3&&lastShared!==null){start=lastShared;break;}
    }
    branchLimits.set(route,{start,active:choices[selected]});
   }
   if(along>start+140){passed.add(route);changed=true;}
  });
  if(changed){
   for(const id of ['route-choice','focus-route-choice']){
    const select=$(id);if(!select)continue;
    for(const option of select.options){
     const hidden=passed.has(choices[Number(option.value)]);
     option.hidden=hidden;option.disabled=hidden;
    }
   }
   render();
   if(typeof activeNavigationRoute!=='undefined'&&activeNavigationRoute?.distance-along<=35000)
    window.RahyarLocalCorridors?.discover({afterExit:true}).catch(()=>{});
  }
 }
 const palette=['#9f60ed','#27bfdf','#f4b34e','#3dc67d','#ed78ae','#5ea2ff'];
 const overviewActive=()=>window.RahyarTripExtras?.overviewActive?.();
 function offset(index){return [0,overviewActive()?-25-index*37:-25];}
 function overviewAnchor(line,index,host=navigationMap){
  const container=host.getContainer();
  const x=container.clientWidth*.5,y=container.clientHeight*.45;
  const screen=line.map(coord=>host===navigationMap?host.project(coord):host.latLngToContainerPoint([coord[1],coord[0]]));
  let best=0,distance=Infinity;
  screen.forEach((point,i)=>{const gap=Math.hypot(point.x-x,point.y-y);if(gap<distance){distance=gap;best=i;}});
  const point=screen[best];
  const clamped=[Math.max(x*.7,Math.min(x*1.3,point.x)),Math.max(y*.9,Math.min(y*1.4,point.y))];
  const coord=host===navigationMap?host.unproject(clamped):host.containerPointToLatLng(clamped);
  return [coord.lng,coord.lat];
 }
 function labelPoint(line,index,host=navigationMap){
  const container=host.getContainer(),width=container.clientWidth,height=container.clientHeight;
  const project=p=>host===navigationMap?host.project(p):host.latLngToContainerPoint([p[1],p[0]]);
  const origin=container.getBoundingClientRect();
  const blockers=['nav-turn','nav-trip-sheet','nav-search-panel','focus-current-road'].map(id=>document.getElementById(id)).filter(e=>e&&!e.hidden).map(e=>{const r=e.getBoundingClientRect();return {left:r.left-origin.left,right:r.right-origin.left,top:r.top-origin.top,bottom:r.bottom-origin.top};});
  // An alternative is labeled only on a visible branch that differs from the selected route.
  const active=index===selected?[]:(choices[selected]?.geometry.coordinates||[]).map(project),segments=[];for(let i=1;i<active.length;i++){const a=active[i-1],b=active[i];if(Math.max(a.x,b.x)<0||Math.min(a.x,b.x)>width||Math.max(a.y,b.y)<0||Math.min(a.y,b.y)>height)continue;segments.push([a,b]);}
  const bounds=host.getBounds?.(),visible=line.filter(p=>!bounds||p[0]>=bounds.getWest()&&p[0]<=bounds.getEast()&&p[1]>=bounds.getSouth()&&p[1]<=bounds.getNorth()).map(p=>({coord:p,p:project(p)})).filter(({p})=>p.x>=15&&p.x<=width-85&&p.y>=85&&p.y<=height-20);
  let best=null,score=Infinity;const stride=Math.max(1,Math.floor(visible.length/180));
  const gap=(p,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);};
  for(let i=0;i<visible.length;i+=stride){
   const {p,coord}=visible[i],box={left:p.x-105,right:p.x+105,top:p.y-45,bottom:p.y-5};
   if(box.left<15||box.right>width-85||box.top<85||box.bottom>height-20||blockers.some(r=>box.left<r.right&&box.right>r.left&&box.top<r.bottom&&box.bottom>r.top))continue;
   let overlaps=false;for(const [a,b]of segments){if(gap(p,a,b)<24){overlaps=true;break;}}if(overlaps)continue;
   const value=Math.abs(p.y-height*.43);if(value<score){score=value;best=coord;}
  }
  return best;
 }
 function showLabel(index){return overviewActive()||index!==selected||Date.now()<selectedUntil;}
 function fit({nearby=false}={}){if(!choices.length||!navigationReady)return;const start=choices[0].geometry.coordinates[0],anchor=typeof lastPos!=='undefined'&&lastPos?lastPos:start,first=nearby?anchor:start,bounds=new maplibregl.LngLatBounds(first,first);let points=0;choices.filter((r,i)=>i===selected||(!passed.has(r)&&!blocked(r))).forEach(r=>r.geometry.coordinates.filter(p=>!nearby||hav(anchor,p)<80000).forEach(p=>{bounds.extend(p);points++;}));if(points<2)return;cockpitMapFollow=false;navigationMap.setPadding?.({top:0,bottom:0,left:0,right:0});const sheet=document.getElementById('nav-trip-sheet')?.getBoundingClientRect(),width=navigationMap.getContainer().clientWidth,height=navigationMap.getContainer().clientHeight,docked=nearby&&sheet&&sheet.width<width*.65&&sheet.height>height*.25,padding=docked?{top:100,bottom:60,left:Math.ceil(sheet.right+24),right:100}:80;navigationMap.fitBounds(bounds,{padding,pitch:0,bearing:0,duration:300,...(nearby?{maxZoom:13.5}:{})});}
 function clear(){labels.forEach(m=>m.remove());labels=[];fallback.forEach(l=>l.remove());fallback=[];}
 function choose(index){if(index!==selected&&(passed.has(choices[index])||blocked(choices[index])))return;if(window.RahyarTripExtras?.selectOverview?.(index))return;if(index===selected){rememberRoutePreference(choices[index]);return;}if(watch!==null&&!confirm('Use this alternative? Routing will keep your current vehicle restrictions.'))return;chooseRoute(index);}
 function labelButton(route,index){
  const button=document.createElement('button');button.className='route-map-label'+(index===selected?' selected':'');
  button.type='button';button.style.borderColor=index===selected?routeLineStyle().color:palette[index];
  button.title=route.preferenceReason||(route.partialStepEstimate?'Local section recalculated; remaining time estimated from the active route profile.':'');
  button.textContent=(route.highwayName?route.highwayName+' · ':'')+(route.partialStepEstimate?'≈ ':'')+(route.preferred?(window.rahyarText?.('Preferred')||'Preferred')+' · ':'')+(route.distance/1000).toFixed(0)+' km / '+(route.distance/1609.344).toFixed(0)+' mi · '+routeMapDuration(route.duration);
  button.setAttribute('aria-label','Choose route '+(index+1)+': '+button.textContent);
  button.setAttribute('aria-pressed',String(index===selected));
  button.onclick=event=>{event.stopPropagation();choose(index);};
  return button;
 }
 function render(){if(!navigationReady||!navigationMap?.getSource('journey')){pending=true;if(!map||$('map').hidden)return;}else pending=false;clear();const visible=choices.flatMap((route,index)=>index===selected||(!passed.has(route)&&!blocked(route))?[{route,index}]:[]);
  if(navigationReady&&navigationMap?.getSource('journey')){
   if(!navigationMap.getSource('route-options')){navigationMap.addSource('route-options',{type:'geojson',data:{type:'FeatureCollection',features:[]}});navigationMap.addLayer({id:'route-options-line',type:'line',source:'route-options',paint:{'line-color':['get','color'],'line-width':7,'line-opacity':.86}},navigationMap.getLayer('journey-outline')?'journey-outline':undefined);}
   navigationMap.getSource('route-options').setData({type:'FeatureCollection',features:visible.map(({route,index})=>({type:'Feature',geometry:route.geometry,properties:{index,color:index===selected?'transparent':palette[index]}}))});
   for(const {index,route}of visible){
    if(!showLabel(index))continue;
    const line=route.geometry.coordinates,p=overviewActive()?overviewAnchor(line,index):labelPoint(line,index);if(!p)continue;
    const marker=new maplibregl.Marker({element:labelButton(route,index),offset:offset(index)}).setLngLat(p).addTo(navigationMap);
    marker.routeIndex=index;labels.push(marker);
    if(watch!==null&&!overviewActive())window.RahyarTripExtras?.apart(marker,12);
   }
  }
  if(map&&!$('map').hidden)for(const {index,route:r}of visible){const layer=L.polyline(r.geometry.coordinates.map(p=>[p[1],p[0]]),{color:palette[index],weight:6,opacity:index===selected?0:1,interactive:index!==selected}).addTo(map);layer.on('click',e=>{L.DomEvent.stopPropagation(e.originalEvent);choose(index);});fallback.push(layer);const overview=overviewActive();const anchor=showLabel(index)?(overview?overviewAnchor(r.geometry.coordinates,index,map):labelPoint(r.geometry.coordinates,index,map)):null;if(anchor&&overview){
    const button=labelButton(r,index);L.DomEvent.disableClickPropagation(button);
    const marker=L.marker([anchor[1],anchor[0]],{keyboard:false,icon:L.divIcon({className:'route-overview-leaflet-label',html:button,iconSize:[0,0],iconAnchor:[0,25+index*37]})}).addTo(map);
    fallback.push(marker);continue;
   }if(anchor){const tooltip=L.tooltip({permanent:true,direction:'top',className:'route-option-tooltip'}).setLatLng([anchor[1],anchor[0]]).setContent((r.highwayName?r.highwayName+' · ':'')+(r.distance/1000).toFixed(0)+' km / '+(r.distance/1609.344).toFixed(0)+' mi · '+routeMapDuration(r.duration)).addTo(map);fallback.push(tooltip);if(watch!==null)window.RahyarTripExtras?.apart(tooltip,12);}}
 }
 window.RahyarRouteOptions={fit,blocked,onProgress,set(routes,index){const sameRoute=routes[index]===choices[selected];if(!sameRoute){passed.clear();selectedUntil=Date.now()+60000;clearTimeout(expiryTimer);expiryTimer=setTimeout(render,60000);}choices=routes.slice(0,6);selected=index;if(sameRoute&&typeof progress==='number')onProgress(progress);render();},render,isPassed(route){return passed.has(route);},get choices(){return choices;}};
 document.addEventListener?.('rahyar:reports',render);
 function bind(){if(!navigationMap||styleBound)return;styleBound=true;navigationMap.on('style.load',()=>{pending=true;setTimeout(render,0);});navigationMap.on('idle',()=>{if(pending)render();});navigationMap.on('moveend',()=>{render();});render();navigationMap.on('click','route-options-line',e=>{if(!e.features?.length)return;e.originalEvent._rahyarRoute=true;choose(Number(e.features[0].properties.index));});}
 if(typeof map!=='undefined'&&map)map.on('moveend',()=>{if(!navigationReady)render();});
 const timer=setInterval(()=>{bind();if(styleBound)clearInterval(timer);},500);
})();
