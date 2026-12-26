'use strict';

const stationReportKey = 'rahyar.stationObservations';
const stationReportLifetime = 20 * 60 * 1000;
const stationWarnings = new Map();
let stationWarningSession;
let stationNoticeTimer;

function stationDirection(station) {
  if(station.kind==='brake'&&Number.isFinite(station.directionBearing))return station.directionBearing;
  const text = station.direction || '';
  if (/\bboth(?:\s+directions)?\s*$/i.test(text)) return 'both';
  const label = text.match(/\b(north|east|south|west)\s*bound\b/i)?.[1] ||
    text.match(/\d\s*([NESW])\s*$/i)?.[1] ||
    text.match(/^([NESW])$/i)?.[1];
  return {n:0,e:90,s:180,w:270}[label?.[0].toLowerCase()];
}

function stationRouteBearing(station) {
  return bearingBetween(pointOnRoute(Math.max(0,station.at-250)),
    pointOnRoute(Math.min(routeLength,station.at+250)));
}

function stationMatchesRoute(station) {
  // Catalog points are often facility centroids. Avoid matching distant or parallel roads.
  if (!Number.isFinite(station.off) || station.off > 150) return false;
  const direction = stationDirection(station);
  if (direction === 'both') {
    if (!station.reportByDirection) return true;
    const bearing = stationRouteBearing(station);
    return Number.isFinite(bearing) && Math.abs(Math.sin(bearing*Math.PI/180)) >= Math.SQRT1_2 - 1e-8;
  }
  if (!Number.isFinite(direction)) return false;
  const heading = stationRouteBearing(station);
  return heading !== null && Math.abs(((heading-direction+540)%360)-180) <= 45;
}

function stationIdentity(station) {
  const identity = [station.country,station.osmType,station.osmId,station.coord,station.direction];
  if (station.reportByDirection) {
    const bearing = stationRouteBearing(station);
    identity.push(Number.isFinite(bearing) && bearing > 0 && bearing < 180 ? 'eastbound' : 'westbound');
  }
  return JSON.stringify(identity);
}

function readStationObservations() {
  try {
    const rows = JSON.parse(localStorage.getItem(stationReportKey));
    return Array.isArray(rows) ? rows.filter(r=>r && ['open','closed'].includes(r.status) &&
      r.time <= Date.now() && Date.now()-r.time < stationReportLifetime) : [];
  } catch { return []; }
}

function currentStationObservation(station) {
  if(typeof window==='undefined' || !window.RahyarCloud) return null;
  const result=window.RahyarCloud.stationStatus(station,stationRouteBearing(station));
  return result.latest ? {...result,time:Date.parse(result.latest.observed_at)} : null;
}

function stationThreshold(distance, stages) {
  if(distance<0)return 0;
  const stage=[1,3,10,20].find(km=>distance<=km*1000);
  return stage&&!stages.has(stage)?stage:0;
}
function brakeCheckMatchesRoute(station){
  if(!Number.isFinite(station.off)||station.off>180)return false;
  const direction=stationDirection(station);
  if(direction==='both')return true;
  if(!Number.isFinite(direction))return station.off<=45;
  const heading=bearingBetween(pointOnRoute(Math.max(0,station.at-40)),pointOnRoute(Math.min(routeLength,station.at+40)));
  return Number.isFinite(heading)&&Math.abs(((heading-direction+540)%360)-180)<=55;
}
function nextBrakeCheck(range,eligible=()=>true){
  return roadFacilities.find(f=>f.kind==='brake'&&f.at>=progress&&f.at-progress<=range&&
   brakeCheckMatchesRoute(f)&&eligible(f));
}
function dismissBrakeWarning(){brakeWarning=null;$('brake-warning-notice').hidden=true;}
function clearStationNotice(){
  clearTimeout(stationNoticeTimer);
  stationNoticeTimer=undefined;
  displayedStation=null;
  $('station-warning-notice').replaceChildren();
}
function dismissStationWarning(){
  if(displayedStation)stationDismissed.add(displayedStation.key);
  clearStationNotice();
}
function brakeWarningKey(candidate){return candidate.sourceId||candidate.osmId||candidate.name+'|'+Math.round(candidate.at/100);}
let brakeWarning=null,brakeRevision=-1;
const brakeSeen=new Set();
const stationDismissed=new Set();
let displayedStation=null;
function updateStationWarning() {
  if (stationWarningSession !== session) {
    stationWarnings.clear();stationDismissed.clear();
    stationWarningSession = session;
    clearStationNotice();
    const brake=$('brake-warning-notice');if(brake)brake.hidden=true;
  }
  const brakeSign=$('brake-warning-notice');
  if (watch === null || activeRouteVehicle !== 'truck' || isDemo || !coords.length ||
      guidanceOffRoute || !gpsTime || Date.now()-gpsTime > 15000 ||
      !Number.isFinite(lastAccuracyMeters) || lastAccuracyMeters > 50) {if(brakeSign)brakeSign.hidden=true;return;}
  const notice = $('station-warning-notice');
  if(displayedStation&&(displayedStation.revision!==routeRevision||progress>displayedStation.at)){
    clearStationNotice();
  }
  const liveDistance=notice.querySelector('.station-live-distance');
  if(displayedStation&&liveDistance)liveDistance.textContent=(Math.max(0,displayedStation.at-progress)/1000).toFixed(1)+' km';
  if(brakeSign){
    if(brakeRevision!==routeRevision){brakeRevision=routeRevision;brakeWarning=null;brakeSeen.clear();}
    const candidate=nextBrakeCheck(5000,station=>!brakeSeen.has(brakeWarningKey(station)));
    if(brakeWarning&&(Date.now()>=brakeWarning.until||progress>brakeWarning.at))brakeWarning=null;
    if(candidate&&!brakeWarning){
      const key=brakeWarningKey(candidate);
      if(!brakeSeen.has(key)){
        brakeSeen.add(key);brakeWarning={...candidate,until:Date.now()+15000};
      }
    }
    brakeSign.hidden=!brakeWarning;
    if(brakeWarning)brakeSign.querySelector('span').textContent=brakeWarning.name+' · '+(roadDistance(Math.max(0,brakeWarning.at-progress))).toFixed(1)+' '+distanceUnit()+' ahead';
  }
  const station = nextAlertStation();
  if (!station) return;
  const key = stationIdentity(station);
  if (!stationWarnings.has(key)) stationWarnings.set(key,new Set());
  const stages = stationWarnings.get(key);
  const stage = stationThreshold(Math.max(0,station.at-progress),stages);
  if (!stage) return;
  for(const threshold of [1,3,10,20])if(threshold>=stage)stages.add(threshold);
  const current={key,at:station.at,revision:routeRevision};
  displayedStation=current;
  const government=isGovernmentFacility(station);
  const observation = currentStationObservation(station);
  const status = observation && observation.status!=='unknown' ? 'Drivers report '+observation.status+'; not official' : 'Current status unknown';
  const message = (government?'Inspection station ahead: ':'Truck scale ahead: ')+station.name+'. '+status+'. Follow posted signs.';
  const lamps=document.createElement('span');
  lamps.className='station-lamps';
  lamps.setAttribute('aria-hidden','true');
  lamps.append(document.createElement('i'),document.createElement('i'));
  const name=document.createElement('strong');
  name.textContent=government?'Inspection Station':'Truck Scale';
  const detail=document.createElement('span');
  detail.className='station-live-distance';
  detail.textContent=(Math.max(0,station.at-progress)/1000).toFixed(1)+' km';

  notice.dataset.status=observation?.status||'unknown';
  notice.dataset.leaving='false';
  const actions=document.createElement('div');
  actions.className='station-warning-actions';
  const feedback=document.createElement('small');
  feedback.setAttribute('role','status');
  for(const [state,label] of [['open','Open'],['closed','Closed']]){
    const button=document.createElement('button');
    button.type='button';button.textContent=label;button.dataset.state=state;
    button.onclick=async()=>{
      if(Math.abs(station.at-progress)>1500||!lastPos||hav(lastPos,station.coord)>1500){
        feedback.textContent='Report when you can see the station within 1.5 km.';
        return;
      }
      const controls=[...actions.querySelectorAll('button')];
      controls.forEach(control=>control.disabled=true);
      try{
        const result=await window.rahyarSubmitStation(station,state);
        if(displayedStation!==current)return;
        notice.dataset.status=state;
        actions.remove();
        feedback.textContent=result.queued?'Observation queued offline.':'Observation shared.';
      }catch(error){feedback.textContent=error.message;}
      finally{
        controls.forEach(control=>control.disabled=false);

      }
    };
    actions.append(button);
  }
  notice.replaceChildren(lamps,name,detail,...(stage===1?[actions,feedback]:[]));
  scheduleStationWarningExpiry(notice,current);
  if(typeof speedAlertBeep==='function')speedAlertBeep(3);
  if(typeof speakNavigationText==='function')speakNavigationText(message);
}

function scheduleStationWarningExpiry(notice,current){
  clearTimeout(stationNoticeTimer);
  stationNoticeTimer=setTimeout(()=>{
    if(displayedStation!==current)return;
    notice.dataset.leaving='true';
    stationNoticeTimer=setTimeout(()=>{if(displayedStation===current)clearStationNotice();},350);
  },30000);
}

function nextAlertStation() {
  return roadFacilities.find(station=>station.at>=progress-50 && !stationDismissed.has(stationIdentity(station)) && (isGovernmentFacility(station)||station.kind==='scale') && Number.isFinite(station.off) && station.off<=(isGovernmentFacility(station)?350:150)) || null;
}

function createStationReportPanel(station) {
  const panel = document.createElement('div');
  panel.className = 'station-report-panel';
  panel.innerHTML = '<div class="station-lamps" aria-hidden="true"><i></i><i></i></div>'+
    '<div class="station-report-copy"><strong></strong><small></small></div>'+
    '<div class="station-report-actions"><span>Station open?</span> <button type="button" class="secondary">Yes</button> <button type="button" class="secondary">No</button></div>';
  const title = panel.querySelector('strong'), detail = panel.querySelector('small');
  const actions = panel.querySelector('.station-report-actions');
  const buttons = [...panel.querySelectorAll('button')];
  const refresh = () => {
    const observation = currentStationObservation(station);
    panel.dataset.status = observation?.status || 'unknown';
    title.textContent = observation && observation.status!=='unknown' ? 'Drivers report: '+observation.status+' · Not official' : 'Current status Unknown';
    detail.textContent = observation ? new Date(observation.time).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})+' · '+observation.source+' · '+observation.count+' independent driver(s). Latest: '+observation.latest.status : 'No fresh, direction-matched corroboration. Follow posted signs';
    actions.hidden = !stationMatchesRoute(station) || isDemo || watch === null || activeRouteVehicle !== 'truck';
  };
  buttons.forEach((button,index)=>button.onclick=async()=>{
    button.disabled=true;
    try {
      if(!stationMatchesRoute(station))throw Error('This station does not match your route direction.');
      const result=await window.rahyarSubmitStation(station,index?'closed':'open');
      detail.textContent=result.queued?'Observation queued offline; not shared yet.':'Observation shared. Waiting for independent corroboration.';
    } catch(error){detail.textContent=error.message;}
    finally{button.disabled=false;}
  });

  panel.refreshStatus = refresh;
  refresh();
  return panel;
}
