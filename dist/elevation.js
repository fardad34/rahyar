'use strict';
function estimatedRoadDescent(points,progress,alertedSigns){
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],distance=b.at-a.at;
  if(distance<90||!Number.isFinite(a.height)||!Number.isFinite(b.height)||b.at<progress||a.at-progress>1500)continue;
  const grade=(b.height-a.height)/distance*100,id='elevation-'+a.at;
  if(grade<=-7&&!alertedSigns.has(id))return {id,start:a.at,end:b.at,value:Math.round(grade*10)/10,estimated:true};
 }
 return null;
}

(() => {
 const ahead=30000,spacing=250,threshold=5;
 let data=null,pending=false,requestedAt=0,requestedRevision=-1,requestedFrom=-Infinity;
 let dialog,chart,readout,notice,alert=null,alertedSigns=new Set(),alertRevision=-1,hideAlert;
 const make=(tag,text)=>{const element=document.createElement(tag);if(text)element.textContent=text;return element;};
 function init(){
  if(dialog){if(notice&&!notice.isConnected)document.querySelector('.nav-roadside-alerts')?.append(notice);return;}
  dialog=make('dialog');dialog.className='nav-feature-dialog elevation-dialog';
  const title=make('h2','Elevation ahead'),close=make('button','Close');
  close.className='secondary';close.onclick=()=>dialog.close();
  readout=make('p');readout.setAttribute('role','status');
  chart=document.createElementNS('http://www.w3.org/2000/svg','svg');
  chart.setAttribute('viewBox','0 0 640 230');chart.setAttribute('role','img');
  const range=make('p','Current position → up to 30 km ahead');
  const size=make('button','Enlarge chart');size.className='secondary';size.onclick=()=>{
   const expanded=dialog.classList.toggle('elevation-expanded');
   size.textContent=expanded?'Reduce chart':'Enlarge chart';
  };
  dialog.append(title,close,readout,chart,range,size);document.body.append(dialog);
  notice=make('div');notice.className='nav-station-warning nav-grade-warning';notice.hidden=true;
  notice.onclick=()=>{clearTimeout(hideAlert);alert=null;notice.hidden=true;};
  notice.setAttribute('role','status');notice.append(make('strong'),make('span'));
  document.querySelector('.nav-roadside-alerts')?.append(notice);
 }
 async function load(from,revision){
  pending=true;requestedAt=Date.now();requestedRevision=revision;requestedFrom=from;
  try{
   const offsets=[from];
   const end=Math.min(routeLength,from+ahead+2000);
   for(let at=from+spacing;at<end;at+=spacing)offsets.push(at);
   if(end<=from)return;
   offsets.push(end);
   const requests=[];
   for(let index=0;index<offsets.length;index+=80){
    const points=offsets.slice(index,index+80).map(pointOnRoute);
    const query=new URLSearchParams({
     longitude:points.map(p=>p[0].toFixed(5)).join(','),
     latitude:points.map(p=>p[1].toFixed(5)).join(',')
    });
    requests.push(getJSON('https://api.open-meteo.com/v1/elevation?'+query,{},12000));
   }
   const elevations=(await Promise.all(requests)).flatMap(response=>response.elevation||[]);
   if(revision!==routeRevision||elevations.length!==offsets.length)return;
   data={revision,points:offsets.map((at,i)=>({at,height:elevations[i]}))};
  }catch{}finally{pending=false;draw();}
 }
 function samples(){return data?.revision===routeRevision?data.points:[];}
 function draw(){
  if(!dialog?.open)return;
  chart.replaceChildren();
  const points=samples().filter(p=>p.at>=progress-spacing&&p.at<=progress+ahead);
  const heights=points.map(p=>p.height).filter(Number.isFinite);
  if(heights.length<2){
   readout.textContent=coords.length?(pending?'Loading elevation…':'Elevation data unavailable for this section.'):'Start a trip to see elevation ahead.';
   chart.hidden=true;chart.removeAttribute('aria-label');return;
  }
  chart.hidden=false;
  const low=Math.min(...heights),high=Math.max(...heights),span=Math.max(20,high-low),end=points.at(-1).at;
  const x=at=>40+Math.max(0,at-progress)/Math.max(1,end-progress)*580;
  const y=height=>196-(height-low)/span*166;
  const add=(tag,attributes,label)=>{
   const part=document.createElementNS(chart.namespaceURI,tag);
   for(const [key,value] of Object.entries(attributes))part.setAttribute(key,value);
   if(label)part.textContent=label;chart.append(part);
  };
  for(const altitude of new Set([low,Math.round((low+high)/2),high])){
   add('path',{d:`M40 ${y(altitude)}H620`,stroke:'#678194','stroke-dasharray':'4 4'});
   add('text',{x:43,y:y(altitude)-5,fill:'#dcebf4'},Math.round(altitude)+' m');
  }
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i];
   if(!Number.isFinite(a.height)||!Number.isFinite(b.height))continue;
   const grade=(b.height-a.height)/(b.at-a.at)*100;
   add('path',{d:`M${x(a.at)} ${y(a.height)}L${x(b.at)} ${y(b.height)}`,stroke:Math.abs(grade)>=threshold?'#ff987b':'#8dddc3','stroke-width':4});
  }
  add('path',{d:'M40 20V204',stroke:'#59acff','stroke-width':3});
  add('text',{x:40,y:222,fill:'#e8f5ff'},'You');
  add('text',{x:620,y:222,fill:'#e8f5ff','text-anchor':'end'},((end-progress)/1000).toFixed(1)+' km');
  const here=points.find(p=>p.at>=progress&&Number.isFinite(p.height));
  readout.textContent=here?'Estimated elevation near vehicle: '+Math.round(here.height)+' m':'Elevation unavailable at current position.';
  chart.setAttribute('aria-label','Estimated elevation for the road ahead. Orange indicates grades of five percent or steeper.');
 }
 function update(){
  if(!dialog&&!document.querySelector('.nav-roadside-alerts'))return;
  init();
  const live=watch!==null&&!isDemo&&coords.length>1&&!guidanceOffRoute&&$('retry-route').hidden&&gpsTime&&Date.now()-gpsTime<=15000;
  if((live||dialog.open)&&coords.length>1&&!pending&&routeLength>progress&&
   (requestedRevision!==routeRevision||(Date.now()-requestedAt>45000&&(!samples().length||progress>requestedFrom+2500)))){
   void load(Math.max(0,(Math.floor(progress/spacing)-1)*spacing),routeRevision);
  }
  if(alertRevision!==routeRevision){alertRevision=routeRevision;alert=null;alertedSigns.clear();}
  if(alert&&(!live||progress>=(alert.end||alert.start+60)||Date.now()>=alert.until))alert=null;
  if(live&&!alert&&typeof activeGradeSigns!=='undefined'){
   const signs=new Map([...activeGradeSigns,...(typeof localGradeSigns==='undefined'?[]:localGradeSigns)].map(sign=>[sign.id,sign]));
   const upcoming=[...signs.values()].flatMap(sign=>{
    if(alertedSigns.has(sign.id))return [];
    const match=project(sign.coord);
    if(match.off>55||match.along<=progress||match.along-progress>500)return [];
    const bearing=bearingBetween(pointOnRoute(Math.max(0,match.along-25)),pointOnRoute(Math.min(routeLength,match.along+25)));
    if(!Number.isFinite(bearing)||Math.abs(((bearing-sign.bearing+540)%360)-180)>35)return [];
    return [{...sign,start:match.along}];
   }).sort((a,b)=>a.start-b.start)[0];
   const next=upcoming;
   if(next){
    alertedSigns.add(next.id);
    alert={...next,until:Date.now()+15000};
    clearTimeout(hideAlert);
    hideAlert=setTimeout(()=>{notice.hidden=true;alert=null;},15000);
   }
  }
  notice.hidden=!alert;
  if(alert){
   notice.firstElementChild.textContent=alert.downhill||alert.value<0?'Steep Descent':'Steep Climb';
   notice.lastElementChild.textContent=(Number.isFinite(alert.value)?Math.abs(alert.value)+'% · ':'')+(alert.start>progress?nearDistance(alert.start-progress)+' ahead':'Current section');
  }
  draw();
 }
 window.SeeLaneElevation={get roadsideAlert(){return alert;},open(){init();if(!dialog.open)dialog.showModal();update();}};
 setInterval(update,1400);
})();
