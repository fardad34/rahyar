'use strict';
(() => {
 const panel=document.createElement('details');panel.className='panel cloud-panel';panel.innerHTML='<summary>Ask Rahyar</summary><p>Ask about the stops, weather or map settings for your trip.</p><form id="ask-form"><label>Ask about your trip <input id="ask-input" maxlength="500" placeholder="Where is the next weigh station?" required></label><button type="submit" class="secondary">Ask</button><button type="button" class="secondary" id="ask-talk">Push to talk</button></form><p id="ask-answer" role="status"></p><button type="button" class="secondary" id="ask-action" hidden>Confirm map change</button><p id="ask-source" class="small"></p>';$('cloud-panel').after(panel);
 function context(){
  const describe=stop=>stop?stop.name+' · '+fa(roadDistance(stop.at-progress))+' '+distanceUnit()+' ahead':null;
  const ahead=coords.length>1?roadFacilities.filter(f=>Number.isFinite(f.at)&&f.at>=progress).sort((a,b)=>a.at-b.at):[];
  const flyingJ=ahead.find(f=>fuelBrandKey(f)==='flying-j');
  const station=nextAlertStation();const status=station?window.RahyarCloud?.stationStatus(station,stationRouteBearing(station)):null;
  const end=dest?{...dest,at:routeLength}:null;const forecast=end?forecastAt(forecastCache.get(forecastKey(end))?.data,arrivalFor(end)):null;
  return {border:coords.length?$('border-distance').textContent+' '+$('border-unit').textContent+' · '+$('border-target').textContent:null,
   flyingJ:describe(flyingJ),station:station?describe(station)+' · '+(status?.status==='unknown'?'Status Unknown':status?.status?'Drivers report '+status.status+' (not official)':'Status Unknown'):null,
   weather:forecast?.temp!==undefined?formatTemperature(forecast.temp)+' · '+weatherCondition(forecast.code)[0]+' · Open-Meteo estimate at arrival':null,
   stops:ahead.filter(f=>['truck','rest','diesel'].includes(f.kind)).slice(0,3).map(describe).join('; ')};
 }
 let action=null;
 $('ask-form').onsubmit=async event=>{
  event.preventDefault();$('ask-action').hidden=true;action=null;
  $('ask-source').textContent='';
  try{
   if(typeof window.RahyarAnswerFromTrip!=='function')throw Error('Trip assistant is loading. Try again in a moment.');
   const result=window.RahyarAnswerFromTrip($('ask-input').value,context());
   $('ask-answer').textContent=result.text;
   $('ask-source').textContent=result.source;action=result.action;$('ask-action').textContent=action==='alternatives'?'Find alternative routes':'Confirm map change';$('ask-action').hidden=!action;
  }catch(error){$('ask-answer').textContent=error.message||'Trip data is currently unavailable.';}

 };
 $('ask-action').onclick=async()=>{
  $('ask-action').hidden=true;
  if(action==='night'&&!navigationNight)$('map-night').click();
  if(action==='3d'&&!navigationPitch)$('map-dimension').click();
  if(action!=='alternatives')return;
  if(watch===null||isDemo||!navigator.onLine||!lastPos||!activeNavigationRoute){
   $('ask-answer').textContent='Start a live trip and connect to the internet to look for alternatives.';return;
  }
  $('ask-answer').textContent='Checking alternative routes…';
  try{
   const search=window.RahyarLocalCorridors;
   if(!search)throw Error('Alternative routing is not ready.');
   await search.discover({force:true,manual:true});
   const result=search.diagnostics;
   if(result.state==='ready'&&result.totalOptions>1){
    $('ask-form').closest('dialog')?.close();window.RahyarRouteOptions?.fit({nearby:true});
   }else $('ask-answer').textContent='No new alternative is available now. Your current route is retained.';
  }catch{$('ask-answer').textContent='Could not check alternatives. Your current route is retained.';}
 };
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 const talk=$('ask-talk'),languages=document.createElement('select');
 languages.setAttribute('aria-label','Voice input language');
 languages.append(new Option('فارسی','fa-IR'),new Option('English','en-CA'));
 talk.before(languages);
 let recognition=null,timeout=null,finalText='';
 function finish(){
  clearTimeout(timeout);recognition=null;
  talk.textContent='Start microphone';talk.setAttribute('aria-pressed','false');
 }
 function cancel(){
  const active=recognition;finish();
  if(active)try{active.abort();}catch{}
 }
 window.RahyarStopMicrophone=cancel;
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
 talk.textContent='Start microphone';
 if(!Speech){talk.disabled=true;$('ask-answer').textContent='Voice input is unavailable in this browser. You can type in Persian or English.';}
 else talk.onclick=()=>{
  if(recognition){try{recognition.stop();}catch{cancel();}return;}
  const session=new Speech();recognition=session;finalText='';
  session.lang=languages.value;session.continuous=false;session.interimResults=true;
  session.onresult=event=>{
   if(recognition!==session)return;
   let interim='';
   for(let i=event.resultIndex;i<event.results.length;i++){
    const phrase=event.results[i][0].transcript;
    if(event.results[i].isFinal)finalText+=' '+phrase;
    else interim+=' '+phrase;
   }
   $('ask-input').value=(finalText+interim).trim();
  };
  session.onerror=event=>{
   if(recognition!==session)return;
   finish();$('ask-answer').textContent=event.error==='no-speech'?'No speech detected. Try again or type your question.':'Voice input unavailable. Check microphone permission or type instead.';
  };
  session.onend=()=>{
   if(recognition!==session)return;
   finish();
   if(finalText.trim())$('ask-form').requestSubmit();
   else $('ask-answer').textContent='No speech detected. Try again or type your question.';
  };
  try{
   session.start();talk.textContent='Stop microphone';talk.setAttribute('aria-pressed','true');
   $('ask-answer').textContent='Listening…';
   timeout=setTimeout(()=>{cancel();$('ask-answer').textContent='Microphone timed out. Try again or type your question.';},20000);
  }catch{cancel();$('ask-answer').textContent='Could not start voice input.';}
 };
})();
