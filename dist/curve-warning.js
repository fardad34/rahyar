'use strict';

// Sample the driven road's curvature, excluding navigation turns at junctions.
function tightRoadCurve(at,point,bearing){
 const first=bearing(point(at-36),point(at-12));
 const middle=bearing(point(at-12),point(at+12));
 const last=bearing(point(at+12),point(at+36));
 if([first,middle,last].some(value=>!Number.isFinite(value)))return 0;
 const change=(a,b)=>((b-a+540)%360)-180;
 const entry=change(first,middle),exit=change(middle,last);
 return Math.sign(entry)===Math.sign(exit)&&Math.min(Math.abs(entry),Math.abs(exit))>=12?entry+exit:0;
}

function curveAdvisory(tags,forward){
 const key=forward?'forward':'backward';
 const value=String(tags['maxspeed:advisory:'+key]??tags['maxspeed:advisory']??'').trim();
 const match=value.match(/^(\d{1,3})(?:\s*(mph|km\/h))?$/i);
 if(!match||Number(match[1])<10||Number(match[1])>130)return null;
 const mph=match[2]?.toLowerCase()==='mph';
 return {label:match[1]+(mph?' mph':' km/h'),kmh:Number(match[1])*(mph?1.609344:1)};
}

(() => {
 let notice,revision=-1,alert,lastEnd=-Infinity,recheckAt=-Infinity,timer;
 function update(){
  const parent=document.querySelector('.nav-roadside-alerts');
  if(!parent)return;
  if(!notice){
   notice=document.createElement('div');notice.className='nav-station-warning nav-curve-warning';
   notice.setAttribute('role','status');notice.hidden=true;
   notice.append(document.createElement('strong'),document.createElement('span'));parent.append(notice);
  }
  if(revision!==routeRevision){revision=routeRevision;alert=null;lastEnd=-Infinity;recheckAt=-Infinity;}
  const live=watch!==null&&!isDemo&&!guidanceOffRoute&&coords.length>1&&gpsTime&&Date.now()-gpsTime<=15000;
  if(alert&&(!live||progress>=alert.at||Date.now()>=alert.until))alert=null;
  if(live&&!alert&&progress>=recheckAt){
   recheckAt=progress+30;
   const from=Math.max(48,Math.ceil((progress+90)/12)*12,lastEnd);
   for(let at=from;at<=Math.min(progress+536,routeLength-48);at+=12){
    if(routeManeuvers.some(m=>Math.abs(m.at-at)<100&&!['continue','new name','notification'].includes(m.speech?.type)))continue;
    const turn=Math.abs(tightRoadCurve(at,pointOnRoute,bearingBetween));
    if(turn<47)continue;
    const point=pointOnRoute(at);
    const heading=bearingBetween(pointOnRoute(at-15),pointOnRoute(at+15));
    const advisory=typeof mappedCurveAdvisory==='function'?mappedCurveAdvisory(point,heading):null;
    const speed=speedContext().current?.limit??(Number.isFinite(lastSpeedMps)?lastSpeedMps*3.6:null);
    if(turn<70&&(!advisory||!Number.isFinite(speed)||speed-advisory.kmh<20))continue;
    alert={at:at-36,advisory,until:Date.now()+10000};lastEnd=at+650;
    clearTimeout(timer);timer=setTimeout(()=>{alert=null;notice.hidden=true;},10000);
    break;
   }
  }
  notice.hidden=!alert;
  if(alert){
   notice.firstElementChild.textContent='Sharp Curve';
   notice.lastElementChild.textContent=nearDistance(alert.at-progress)+' ahead'+(alert.advisory?' · Advisory '+alert.advisory.label:'');
  }
 }
 if(typeof document!=='undefined')setInterval(update,1000);
})();
