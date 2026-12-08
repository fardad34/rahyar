'use strict';
(() => {
 const ahead=30000,spacing=350,threshold=5;
 let data=null,pending=false,requestedAt=0,requestedRevision=-1,requestedFrom=-Infinity;
 let dialog,chart,readout,notice,alert=null,lastAlertAt=-Infinity,alertRevision=-1,hideAlert;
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
  notice.setAttribute('role','status');notice.append(make('strong'),make('span'));
  document.querySelector('.nav-roadside-alerts')?.append(notice);
 }
 async function load(from,revision){
  pending=true;requestedAt=Date.now();requestedRevision=revision;requestedFrom=from;
  try{
   const offsets=[from];
   const end=Math.min(routeLength,from+ahead+2000);
   for(let at=from+spacing;at<end;at+=spacing)offsets.push(at);
   if(end-from<spacing)return;
   offsets.push(end);
   const points=offsets.map(pointOnRoute);
   const query=new URLSearchParams({
    longitude:points.map(p=>p[0].toFixed(5)).join(','),
    latitude:points.map(p=>p[1].toFixed(5)).join(',')
   });
   const response=await getJSON('https://api.open-meteo.com/v1/elevation?'+query,{},12000);
   if(revision!==routeRevision||response.elevation?.length!==offsets.length)return;
   data={revision,points:offsets.map((at,i)=>({at,height:response.elevation[i]}))};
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
   chart.removeAttribute('aria-label');return;
  }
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
  if((live||dialog.open)&&!isDemo&&coords.length>1&&!pending&&routeLength-progress>=spacing&&
   (requestedRevision!==routeRevision||(Date.now()-requestedAt>45000&&(!samples().length||progress>requestedFrom+2500)))){
   void load(Math.max(0,(Math.floor(progress/spacing)-1)*spacing),routeRevision);
  }
  if(alertRevision!==routeRevision){alertRevision=routeRevision;alert=null;lastAlertAt=-Infinity;}
  const points=samples(),grades=[];
  for(let i=0;i<points.length-1;i++){
   const a=points[i],b=points[i+1],distance=b.at-a.at;
   if(!Number.isFinite(a.height)||!Number.isFinite(b.height)||distance<spacing/2)continue;
   const value=(b.height-a.height)/distance*100;
   // A single terrain-grid spike can sample a hillside instead of the road.
   if(Math.abs(value)<threshold||Math.abs(value)>14)continue;
   const previous=grades.at(-1);
   if(previous?.end===a.at&&Math.sign(previous.rise)===Math.sign(value)&&Math.abs(previous.value-value)<=4){
    previous.end=b.at;previous.rise+=b.height-a.height;
    previous.value=100*previous.rise/(previous.end-previous.start);
    previous.segments++;
   }else grades.push({start:a.at,end:b.at,rise:b.height-a.height,value,segments:1});
  }

  if(alert&&(!live||progress>=alert.start||Date.now()>=alert.until))alert=null;
  if(live&&!alert){
   const grade=grades.find(g=>g.segments>=2&&g.start>progress&&g.start-progress<=500&&g.start>=lastAlertAt);
   if(grade){
    lastAlertAt=grade.end;
    alert={...grade,until:Date.now()+10000};
    clearTimeout(hideAlert);
    hideAlert=setTimeout(()=>{notice.hidden=true;alert=null;},10000);
   }
  }
  notice.hidden=!alert;
  if(alert){
   notice.firstElementChild.textContent=alert.value<0?'Steep Descent':'Steep Climb';
   notice.lastElementChild.textContent='≈ '+Math.round(Math.abs(alert.value))+'% · '+nearDistance(alert.start-progress)+' ahead';
  }
  draw();
 }
 window.SeeLaneElevation={open(){init();if(!dialog.open)dialog.showModal();update();}};
 setInterval(update,1400);
})();
