'use strict';
// Rehydrate missing route sources/layers after style/context changes without ending GPS or the trip.
(() => {
 let overlayMap,overlay,path,outline,frame=0;
 function drawOverlay(){
  frame=0;
  const host=overlayMap?.getCanvasContainer?.();
  if(!host||!overlay)return;
  const visible=navigationReady&&watch!==null&&coords.length>1&&host.clientWidth>0;
  overlay.style.display=visible?'':'none';
  if(!visible)return;
  const center=overlayMap.getCenter(),bounds=overlayMap.getBounds(),corner=bounds.getNorthEast();
  const radius=Math.max(500,3*hav([center.lng,center.lat],[corner.lng,corner.lat]));
  const along=project([center.lng,center.lat]).along;
  const min=Math.max(0,along-radius)/scale,max=Math.min(routeLength,along+radius)/scale;
  let lo=0,hi=cumulative.length-1;
  while(lo+1<hi){const mid=(lo+hi)>>1;if(cumulative[mid]<min)lo=mid;else hi=mid;}
  const start=lo;hi=cumulative.length-1;lo=start;
  while(lo+1<hi){const mid=(lo+hi)>>1;if(cumulative[mid]<max)lo=mid;else hi=mid;}
  const end=Math.min(coords.length-1,hi+1);
  const stride=Math.max(1,Math.ceil((end-start)/1500));
  let commands='',begin=true;
  for(let i=start;i<=end;i=Math.min(i+stride,end)){
   const point=overlayMap.project(coords[i]);
   if(Number.isFinite(point.x)&&Number.isFinite(point.y)&&Math.abs(point.x)<100000&&Math.abs(point.y)<100000){
    commands+=(begin?'M':'L')+point.x.toFixed(1)+' '+point.y.toFixed(1);
    begin=false;
   }else begin=true;
   if(i===end)break;
  }
  const style=routeLineStyle();
  path.setAttribute('d',commands);outline.setAttribute('d',commands);
  path.setAttribute('stroke',style.color);path.setAttribute('stroke-width',style.weight);
  outline.setAttribute('stroke',navigationNight?'#112745':'#fff');outline.setAttribute('stroke-width',style.weight+6);
 }
 function queueOverlay(){
  if(!frame)frame=requestAnimationFrame(drawOverlay);
 }
 function setupOverlay(){
  if(!navigationMap?.getCanvasContainer||overlayMap===navigationMap)return;
  overlayMap=navigationMap;
  const svg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
  overlay=svg('svg');overlay.classList.add('nav-route-continuity');overlay.setAttribute('aria-hidden','true');
  outline=svg('path');path=svg('path');overlay.append(outline,path);
  overlayMap.getCanvas().after(overlay);
  for(const event of ['move','resize','style.load','idle'])overlayMap.on(event,queueOverlay);
 }
 function restore(force=false){
  setupOverlay();
  if(overlayMap)queueOverlay();
  if(coords.length<2)return;
  if(!map?.hasLayer(routeLayer))drawRoute();
  if(!navigationReady||!navigationMap?.getStyle())return;
  const missingRoute=!navigationMap.getSource('journey')||
    !navigationMap.getLayer('journey-outline')||!navigationMap.getLayer('journey-line')||!navigationMap.getSource('stops')||!navigationMap.getLayer('journey-stops');
  if(!force&&!missingRoute){
   if(window.RahyarRouteOptions?.choices.length&&!navigationMap.getSource('route-options'))window.RahyarRouteOptions.render();
   return;
  }
  if(!navigationMap.getSource('journey'))navigationMap.addSource('journey',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  if(!navigationMap.getLayer('journey-outline'))navigationMap.addLayer({id:'journey-outline',type:'line',source:'journey',paint:{'line-color':navigationNight?'#112745':'#fff','line-width':routeLineWidth+6}});
  if(!navigationMap.getLayer('journey-line'))navigationMap.addLayer({id:'journey-line',type:'line',source:'journey',paint:{'line-color':routeLineColors[routeLineColor],'line-width':routeLineWidth}});
  if(!navigationMap.getSource('stops'))navigationMap.addSource('stops',{type:'geojson',data:navigationFeatures()});
  if(!navigationMap.getLayer('journey-stops'))navigationMap.addLayer({id:'journey-stops',type:'circle',source:'stops',paint:{'circle-radius':6,'circle-color':['case',['get','government'],'#ffb76c','#a5e7cb'],'circle-stroke-color':'#102820','circle-stroke-width':2}});
  navigationRouteRevision='';syncNavigationData();if(window.RahyarRouteOptions?.choices.length&&!navigationMap.getSource('route-options'))window.RahyarRouteOptions.render();
 }
 setInterval(restore,5000);window.RahyarMapRecovery=restore;
})();
