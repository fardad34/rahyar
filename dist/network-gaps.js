'use strict';
(() => {
 const interval=10000;
 const maxAge=120*86400000;
 let trip,attempted=new Set(),inFlight=false,lastProbe=0;
 const account=()=>window.RahyarCloud?.user?.id||null;
 const storageKey=owner=>'rahyar.networkGaps.v1.'+owner;
 function known(owner){
  try{
   const found=JSON.parse(localStorage.getItem(storageKey(owner))||'[]');
   return Array.isArray(found)?found.filter(gap=>Date.now()-gap.at<maxAge):[];
  }catch{return [];}
 }
 function record(owner,start,end){
  if(hav(start,end)<100)return;
  const all=known(owner);
  const duplicate=all.find(gap=>hav(gap.start,start)<500&&hav(gap.end,end)<500);
  const gap={start,end,at:Date.now()};
  try{localStorage.setItem(storageKey(owner),JSON.stringify([gap,...all.filter(item=>item!==duplicate)].slice(0,100)));}
  catch{}
 }
 async function online(){
  if(!navigator.onLine)return false;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),4500);
  try{
   const response=await fetch('./manifest.webmanifest?network-check='+Date.now(),{
    method:'HEAD',cache:'no-store',signal:controller.signal
   });
   return !response.redirected&&(response.status>=500||/json|manifest/.test(response.headers.get('content-type')||''));
  }catch{return false;}
  finally{clearTimeout(timeout);}
 }
 async function prepareKnownGaps(owner,activeTrip){
  for(const gap of known(owner)){
   const start=project(gap.start),end=project(gap.end);
   const key=gap.start.join(',');
   if(attempted.has(key)||start.off>150||end.off>150||end.along<=start.along||
      start.along-progress>20000||end.along<=progress)continue;
   attempted.add(key);
   try{await window.rahyarPrepareKnownCoverage?.(activeTrip.session);}
   catch{attempted.delete(key);}
   break;
  }
 }
 async function sample(){
  const owner=account();
  if(!owner||watch===null||isDemo||coords.length<2||!lastPos||!roadPositionFresh()){
   if(watch===null)trip=null;
   return;
  }
  if(!trip||trip.owner!==owner||trip.session!==session){
   trip={owner,session,failed:0,passed:0,start:null,lastOffline:null};
   attempted=new Set();lastProbe=0;
  }
  if(inFlight||Date.now()-lastProbe<interval)return;
  inFlight=true;lastProbe=Date.now();
  const current=trip,point=[...lastPos];
  try{
   const reachable=await online();
   if(trip!==current||account()!==owner||watch===null||session!==current.session)return;
   if(reachable){
    current.passed++;
    if(current.start&&current.failed>=2&&current.passed>=2){
     record(owner,current.start,current.lastOffline);
     current.start=null;current.failed=0;
    }else if(current.failed<2){
     current.start=null;current.failed=0;
    }
    if(!current.start)await prepareKnownGaps(owner,current);
   }else{
    current.passed=0;
    current.start??=point;current.lastOffline=point;current.failed++;
   }
  }finally{inFlight=false;}
 }
 setInterval(()=>{if(!document.hidden)void sample();},interval);
 window.addEventListener('online',()=>void sample());
 window.addEventListener('offline',()=>void sample());
 window.RahyarNetworkGaps={sample};
})();
