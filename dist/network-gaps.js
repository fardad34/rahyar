'use strict';
(() => {
 const interval=10000,maxAge=120*86400000;
 let trip,attempted=new Set(),inFlight,lastProbe=0,connection=null,connectionStatus=null;
 let community=[],communityOwner,lastCommunity=0,communityPending=false;
 const account=()=>window.RahyarCloud?.user?.id||null;
 const storageKey=owner=>'rahyar.networkGaps.v1.'+owner;
 function known(owner){
  try{
   const found=JSON.parse(localStorage.getItem(storageKey(owner))||'[]');
   return Array.isArray(found)?found.filter(gap=>Date.now()-gap.at<maxAge):[];
  }catch{return [];}
 }
 function save(owner,gaps){
  try{localStorage.setItem(storageKey(owner),JSON.stringify(gaps.slice(0,100)));}catch{}
 }
 function record(owner,start,end){
  if(hav(start,end)<100)return;
  const all=known(owner);
  const duplicate=all.find(gap=>hav(gap.start,start)<500&&hav(gap.end,end)<500);
  save(owner,[{start,end,at:Date.now()},...all.filter(item=>item!==duplicate)]);
 }
 async function probeConnection(){
  if(!navigator.onLine)return 'offline';
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),4500);
  try{
   const response=await fetch('/api/health?connectivity=1',{cache:'no-store',signal:controller.signal});
   if(!navigator.onLine)return 'offline';
   return response.ok&&!response.redirected&&(await response.json()).service==='rahyar'?'connected':'service';
  }catch{return navigator.onLine?'service':'offline';}
  finally{clearTimeout(timeout);}
 }
 function mapState(){
  const gl=typeof navigationReady!=='undefined'&&navigationReady;
  return {renderer:gl?'3D':'2D',basemapFailed:typeof navigationFailed!=='undefined'&&navigationFailed,
   visibleRouteLayer:gl
     ?!!(typeof navigationMap!=='undefined'&&navigationMap?.getLayer?.('journey-line')&&navigationMap.getSource?.('journey'))
     :!!(typeof routeLayer!=='undefined'&&typeof map!=='undefined'&&map?.hasLayer?.(routeLayer)),
   routeOverlay:gl&&!!document.querySelector?.('.nav-route-continuity:not([style*="none"]) path[d^="M"]'),
   gpsFresh:typeof roadPositionFresh==='function'&&roadPositionFresh()};
 }
 function report(event){
  window.RahyarJournal?.feedback?.(event,mapState());
 }
 function recover(){
  try{window.RahyarMapRecovery?.(true);}catch{}
  try{
   if(typeof recoverNavigationAfterWake==='function')recoverNavigationAfterWake(true);
   if(typeof checkRenderedBasemap==='function')checkRenderedBasemap();
  }catch{}
  try{
   if(typeof lastPos!=='undefined'&&lastPos&&typeof drawPosition==='function')drawPosition(lastPos);
   if(typeof navigationMap!=='undefined')navigationMap?.triggerRepaint?.();
   if(typeof map!=='undefined')map?.invalidateSize({pan:false});
  }catch{}
  report('Map recovery requested');
  if(watch!==null&&coords.length>1){
   const token=session;
   setTimeout(()=>{
    if(token!==session||watch===null)return;
    const state=mapState();
    report(state.visibleRouteLayer||state.routeOverlay?'Route line restored':'Route line still unavailable');
   },750);
  }
 }
 async function exchangeCoverage(owner,point){
  const client=window.RahyarCloud?.client?.();
  if(!client||communityPending||Date.now()-lastCommunity<120000)return;
  communityPending=true;lastCommunity=Date.now();
  try{
   const pending=known(owner).filter(gap=>!gap.shared).slice(0,8);
   if(pending.length){
    const cells=pending.map(gap=>[0,1].map(i=>Math.floor((gap.start[i]+gap.end[i])*25)));
    const response=await client.rpc('rahyar_record_coverage_cells',{cells});
    if(!response.error&&account()===owner){
     const sent=new Set(pending.map(gap=>gap.at));
     save(owner,known(owner).map(gap=>sent.has(gap.at)?{...gap,shared:true}:gap));
    }
   }
   const {data,error}=await client.rpc('rahyar_nearby_coverage_cells',{x:Math.floor(point[0]*50),y:Math.floor(point[1]*50)});
   if(!error&&account()===owner)community=Array.isArray(data)?data:[];
  }catch{}finally{communityPending=false;}
 }
 async function prepareKnownGaps(owner,activeTrip){
  const gaps=[...known(owner),...community.flatMap(cell=>
   Number.isInteger(cell.x_cell)&&Number.isInteger(cell.y_cell)?[{start:[(cell.x_cell+.5)/50,(cell.y_cell+.5)/50],sharedCell:true}]:[])];
  for(const gap of gaps){
   const start=project(gap.start),end=gap.sharedCell?start:project(gap.end);
   const key=gap.start.join(',');
   if(attempted.has(key)||start.off>(gap.sharedCell?1800:150)||end.off>(gap.sharedCell?1800:150)||
     (!gap.sharedCell&&end.along<=start.along)||start.along-progress>20000||end.along<=progress)continue;
   attempted.add(key);
   try{await window.rahyarPrepareKnownCoverage?.(activeTrip.session);}
   catch{attempted.delete(key);}
   break;
  }
 }
 async function sample(force=false){
  if(inFlight)return force?inFlight.then(value=>{if(value)recover();return value;}):inFlight;
  if(!force&&Date.now()-lastProbe<interval)return;
  lastProbe=Date.now();
  inFlight=(async()=>{
   const next=await probeConnection(),previous=connection,previousStatus=connectionStatus;
   const reachable=next==='connected';
   connection=reachable;connectionStatus=next;
   if(previousStatus!==next){
    window.dispatchEvent?.(new Event('rahyar:connection'));
    if(previousStatus!==null)report(reachable?'Rahyar service restored':next==='offline'?'Device offline':'Rahyar service unreachable');
   }
   if(reachable&&(previous===false||force))recover();
   const owner=account();
   if(!owner||watch===null||isDemo||coords.length<2||!lastPos||!roadPositionFresh()){
    if(watch===null)trip=null;
    return reachable;
   }
   if(!trip||trip.owner!==owner||trip.session!==session){
    trip={owner,session,failed:0,passed:0,start:null,lastOffline:null};attempted=new Set();
   }
   if(communityOwner!==owner){communityOwner=owner;community=[];lastCommunity=0;}
   const current=trip,point=[...lastPos];
   if(reachable){
    current.passed++;
    if(current.start&&current.failed>=2&&current.passed>=2){
     record(owner,current.start,current.lastOffline);
     current.start=null;current.failed=0;
    }else if(current.failed<2){current.start=null;current.failed=0;}
    if(!current.start){
     void exchangeCoverage(owner,point);
     void prepareKnownGaps(owner,current);
    }
   }else if(next==='offline'){
    current.passed=0;
    current.start??=point;current.lastOffline=point;current.failed++;
   }else{
    // A hosting outage or a failed service probe is not evidence of cellular coverage.
    current.passed=0;current.failed=0;current.start=null;current.lastOffline=null;
   }
   return reachable;
  })().finally(()=>{inFlight=null;});
  return inFlight;
 }
 setInterval(()=>{if(!document.hidden)void sample();},interval);
 window.addEventListener('online',()=>void sample(true));
 window.addEventListener('offline',()=>void sample(true));
 document.addEventListener?.('visibilitychange',()=>{if(!document.hidden)void sample(true);});
 window.RahyarNetworkGaps={sample,report,mapState,get reachable(){return connection;},get status(){return connectionStatus;}};
 void sample();
})();
