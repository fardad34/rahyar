'use strict';
(() => {
 const panel=document.createElement('details');
 panel.className='panel cloud-panel ask-panel';
 panel.innerHTML=`<summary>Ask Rahyar</summary>
  <div class="ask-thread" role="log" aria-label="Conversation">
   <p class="ask-bubble">Where are you headed? You can also ask about your route, weather or stops.</p>
  </div>
  <div id="ask-actions"></div>
  <p id="ask-answer" class="ask-status" role="status"></p>
  <form id="ask-form">
   <input id="ask-input" aria-label="Message" maxlength="500" placeholder="Message Rahyar…" dir="auto" required>
   <button type="submit" class="primary">Send</button>
   <button type="button" class="secondary" id="ask-talk" aria-label="Toggle microphone">Mic</button>
  </form>
  <label class="ask-language">Voice language <input id="ask-language" list="ask-languages" maxlength="35" autocomplete="off" spellcheck="false"></label>
  <datalist id="ask-languages"><option value="fa-IR">فارسی</option><option value="en-CA">English</option><option value="fr-CA">Français</option><option value="tr-TR">Türkçe</option><option value="ar-SA">العربية</option><option value="es-ES">Español</option></datalist>
  <p id="ask-source" class="small"></p>`;
 $('cloud-panel').after(panel);
 const form=$('ask-form'),input=$('ask-input'),status=$('ask-answer'),source=$('ask-source'),actions=$('ask-actions');
 const thread=panel.querySelector('.ask-thread'),send=form.querySelector('[type=submit]');
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 const appleSpeech=/Apple/.test(navigator.vendor)||/iPhone|iPad|iPod/.test(navigator.userAgent);
 const talk=$('ask-talk'),languages=$('ask-language');
 let languageChosen=false;
 languages.value=document.documentElement.lang==='fa'?'fa-IR':navigator.language||'en-CA';
 languages.oninput=()=>{languageChosen=true;};
 panel.querySelector('.ask-language').hidden=!Speech;
 let history=[],account=window.RahyarCloud?.user?.id,revision=0,pending=false;

 window.addEventListener('rahyar:account-state',()=>{
  const current=window.RahyarCloud?.user?.id;
  if(current===account)return;
  account=current;revision++;history=[];pending=false;send.disabled=false;
  input.value='';status.textContent='';source.textContent='';
  thread.replaceChildren();actions.replaceChildren();cancel();
  window.speechSynthesis?.cancel();
 });

 function button(label,handler){
  const element=document.createElement('button');
  element.type='button';element.className='secondary';
  element.textContent=label;element.onclick=handler;
  return element;
 }
 function bubble(role,content,language){
  const item=document.createElement('div'),message=document.createElement('p');
  item.className='ask-bubble'+(role==='user'?' ask-user':'');
  message.dir='auto';message.textContent=content;item.append(message);
  if(role==='assistant'&&window.speechSynthesis&&window.SpeechSynthesisUtterance){
   item.append(button('Read aloud',()=>{
    const speech=new SpeechSynthesisUtterance(content);
    speech.lang=language||languages.value||navigator.language;
    window.speechSynthesis.cancel();window.speechSynthesis.speak(speech);
   }));
  }
  thread.append(item);
  while(thread.childElementCount>31)thread.firstElementChild.remove();
  thread.scrollTop=thread.scrollHeight;
 }
 function context(){
  const describe=stop=>stop?stop.name+' · '+fa(roadDistance(stop.at-progress))+' '+distanceUnit()+' ahead':null;
  const ahead=coords.length>1?roadFacilities.filter(f=>Number.isFinite(f.at)&&f.at>=progress).sort((a,b)=>a.at-b.at):[];
  const flyingJ=ahead.find(f=>fuelBrandKey(f)==='flying-j');
  const station=nextAlertStation();const status=station?window.RahyarCloud?.stationStatus(station,stationRouteBearing(station)):null;
  const end=dest?{...dest,at:routeLength}:null;const forecast=end?forecastAt(forecastCache.get(forecastKey(end))?.data,arrivalFor(end)):null;
  return {trip:coords.length>1?'Active route · '+fa(roadDistance(Math.max(0,routeLength-progress)))+' '+distanceUnit()+' remaining · ETA '+$('trip-eta').textContent:null,border:coords.length?$('border-distance').textContent+' '+$('border-unit').textContent+' · '+$('border-target').textContent:null,
   flyingJ:describe(flyingJ),station:station?describe(station)+' · '+(status?.status==='unknown'?'Status Unknown':status?.status?'Drivers report '+status.status+' (not official)':'Status Unknown'):null,
   weather:forecast?.temp!==undefined?formatTemperature(forecast.temp)+' · '+weatherCondition(forecast.code)[0]+' · Open-Meteo estimate at arrival':null,
   stops:ahead.filter(f=>['truck','rest','diesel'].includes(f.kind)).slice(0,3).map(describe).join('; ')};
 }

 function corridorReply(question){
  const normalized=question.trim().replace(/[۰-۹٠-٩]/g,digit=>String(digit.charCodeAt(0)%16))
   .replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[؟?!،.]+$/,'');
  const farsi=/[\u0600-\u06ff]/.test(normalized);
  const request=normalized.match(/^(?:لطفا[ً]?\s+)?(?:مسیر\s+(?:به\s+)?|به\s+)(.+?)\s+از\s+(?:مسیر\s+)?(.+?)(?:\s+(?:اضافه کن|برو|بریم|مسیریابی کن|مسیر بده))?$/)
   ||normalized.match(/^(?:(?:start (?:a )?(?:trip|route) to|navigate to|drive to|take me to|route to)\s+)(.+?)\s+via\s+(.+)$/i);
  if(!request)return null;
  const [,destination,through]=request;
  const road=through.match(/^(?:بزرگراه|جاده|هایوی|highway|hwy|on-)\s*(11|17)(?:\s+(?:و|and|through|از)\s+(.+))?$/i);
  const language=farsi?'fa-IR':'en';
  if(!road)return {language,text:farsi?'برای این فرمان، بزرگراه ۱۱ یا ۱۷ انتاریو را همراه نام مقصد و در صورت نیاز شهر عبوری وارد کن.':'For this command, enter Ontario Highway 11 or 17, the destination and an optional town to pass through.'};
  const query=/^(وینیپ[گک]|وینیپیک)$/.test(destination)?'Winnipeg, Manitoba':destination;
  const viaQuery=/^(کاکرین|کوکرین|کاکرن|کوکران)$/.test(road[2])?'Cochrane, Ontario':road[2];
  return {language,action:'corridor',query,highway:'on-'+road[1],viaQuery,
   text:farsi?'مقصد و شهر عبوری را انتخاب کن تا مسیر از بزرگراه درخواستی محاسبه شود.':'Choose the destination and any requested town to calculate via the selected highway.'};
 }

 function destinationReply(question){
  const normalized=question.trim().replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/\u200c/g,' ');
  const match=normalized.match(/^(?:من\s+)?(?:می\s*خوام|می\s*خواهم)\s+(?:برم|بروم|بریم)\s+به\s+([^،,!؟?]+)(?:[،,].*)?$/)
   ||normalized.match(/^(?:لطفا[ً]?\s+)?به\s+(.+?)\s+(?:برو|بریم|مسیریابی کن|مسیر بده)[؟?!]?$/);
  if(!match)return null;
  const destination=match[1].trim();
  const query=/^(?:وینیپ(?:[گک]|یک)|وینیپیگ)$/.test(destination)?'Winnipeg, Manitoba':destination;
  return {language:'fa-IR',action:'start_trip',query,text:'مقصد را تأیید کن تا مسیر از موقعیت فعلی شروع شود.'};
 }

 function localReply(question,facts){
  const farsi=/[\u0600-\u06ff]/.test(question);
  const trip=question.match(/^(?:start (?:a )?(?:trip|route) to|navigate to|drive to|take me to)\s+(.+)$/i)
    ||question.match(/^به\s+(.+?)\s+(?:برو|بریم|مسیریابی کن|مسیر بده)[؟?]?$/);
  const stop=question.match(/^(?:add (?:a )?stop(?: at)?|make a stop at)\s+(.+)$/i)
    ||question.match(/^(.+?)\s+(?:را|رو)\s+(?:به توقف‌ها اضافه کن|به مسیر اضافه کن)/);
  if(trip||stop)return {text:farsi?'مکان موردنظر را از نتایج انتخاب و تأیید کن.':'Choose and confirm a place from the results.',language:farsi?'fa-IR':'en',action:trip?'start_trip':'add_stop',query:(trip||stop)[1]};
  if(/^(?:avoid tolls|avoid toll highways|از عوارضی دوری کن)[.!؟]?$/i.test(question))return {text:farsi?'مسیر بدون عوارضی را بررسی کنم؟':'Avoid toll highways?',language:farsi?'fa-IR':'en',action:'avoid_tolls'};
  if(/^(?:allow tolls|allow toll highways|مسیر عوارضی مجاز باشد)[.!؟]?$/i.test(question))return {text:farsi?'مسیر عوارضی مجاز باشد؟':'Allow toll highways?',language:farsi?'fa-IR':'en',action:'allow_tolls'};
  return {...window.RahyarAnswerFromTrip(question,facts),language:farsi?'fa-IR':'en'};
 }

 async function getReply(question,facts,request){
  const savedReply=window.RahyarSavedAddressesReply?.(question);
  if(savedReply)return savedReply;
  const route=corridorReply(question)||destinationReply(question);
  if(route)return route;
  const owner=account;
  try{
   const client=window.RahyarCloud?.client();
   if(client&&account&&navigator.onLine){
    const {data}=await client.auth.getSession();
    if(data?.session?.user?.id===owner&&request===revision){
     const response=await fetch('/api/ask',{
      method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},
      body:JSON.stringify({question,context:facts,history}),signal:AbortSignal.timeout(24000)
     });
     if(response.ok){
      const reply=await response.json();
      if(reply.modelConnected)return reply;
      return {...localReply(question,facts),reason:reply.reason};
     }
    }
   }
  }catch{}
  return {...localReply(question,facts),reason:account?'unavailable':'guest'};
 }

 form.onsubmit=async event=>{
  event.preventDefault();
  const question=input.value.trim();
  if(!question||pending)return;
  cancel();
  if(!languageChosen&&/[\u0600-\u06ff]/.test(question))languages.value='fa-IR';
  const request=++revision;
  pending=true;send.disabled=true;actions.replaceChildren();
  input.value='';source.textContent='';status.textContent='Checking…';
  bubble('user',question);
  try{
   const reply=await getReply(question,context(),request);
   if(request!==revision)return;
   history=[...history,{role:'user',content:question},{role:'assistant',content:reply.text.slice(0,500)}].slice(-6);
   status.textContent='';bubble('assistant',reply.text,reply.language);
   source.textContent=reply.modelConnected?'Beta · '+reply.remaining+' requests left today':
    ({limit:'Daily AI limit reached · trip data mode',beta_only:'Trip data mode · AI is in private beta',
      guest:'Trip data mode · sign in for beta AI',unconfigured:'Trip data mode · AI provider is not configured',
      unavailable:'Trip data mode · AI temporarily unavailable'})[reply.reason]||'Trip data mode';
   await propose(reply,request);
  }catch{
   if(request===revision)status.textContent='Could not check that request. Try again.';
  }finally{
   if(request===revision){pending=false;send.disabled=false;}
  }
 };

 async function propose({action,query,language,highway,viaQuery},request){
  const farsi=language?.startsWith('fa');
  if(action==='corridor'){
   const places=async value=>(await lookupOnlinePlaces(value)).filter(place=>!place.postalMismatch&&!place.matchNote?.includes('not confirmed')).slice(0,4);
   status.textContent=farsi?'در حال جست‌وجوی مقصد و مسیر عبوری…':'Finding destination and waypoint…';
   const [destinations,waypoints]=await Promise.all([places(query),viaQuery?places(viaQuery):[null]]);
   if(request!==revision)return;
   if(!destinations.length||!waypoints.length){
    const missing=destinations.length?viaQuery:query;
    status.textContent=(farsi?'مکان پیدا نشد. نام یا استان را دقیق‌تر وارد کن: ':'No match. Include the province for: ')+missing;
    return;
   }
   const label=place=>place.addressLabel||place.providerAddress||[place.name,place.regionLabel].filter(Boolean).join(', ');
   function confirmRoute(place){
    actions.replaceChildren();
    status.textContent=farsi?'مسیر عبوری را تأیید کن.':'Confirm the route constraints.';
    for(const via of waypoints){
     const route=[label(place),ONTARIO_HIGHWAYS[highway].name,via&&label(via)].filter(Boolean).join(' · ');
     actions.append(button((farsi?'شروع مسیر: ':'Start route: ')+route,()=>{
      actions.replaceChildren();
      setSearchedDestination(place,true,[],{ontarioHighway:highway,assistantWaypoint:via,requireCorridor:true});
      form.closest('dialog')?.close();
     }));
    }
   }
   status.textContent=farsi?'مقصد را انتخاب کن.':'Choose the destination.';
   for(const place of destinations)actions.append(button(label(place),()=>confirmRoute(place)));
   return;
  }
  if(action==='start_trip'||action==='add_stop'){
   if(action==='add_stop'&&(!dest||watch===null||isDemo)){
    status.textContent=farsi?'اول یک سفر فعال لازم است.':'Start a live trip before adding a stop.';return;
   }
   if(!query){
    status.textContent=farsi?'نام یا آدرس مکان را بگو.':'Enter the place name or address.';return;
   }
   status.textContent=farsi?'در حال جست‌وجو…':'Finding places…';
   const matches=await lookupOnlinePlaces(query);
   if(request!==revision)return;
   status.textContent=matches.length?(farsi?'یکی از مکان‌ها را تأیید کن.':'Confirm one of these places.'):
    (farsi?'مکانی پیدا نشد. آدرس کامل را وارد کن.':'No match. Try the full address.');
   const tripDestination=dest;
   for(const place of matches.slice(0,5)){
    const label=place.addressLabel||place.providerAddress||place.name;
    const choice=action==='add_stop'?(farsi?'افزودن توقف':'Add stop'):(farsi?'شروع مسیر':'Start route');
    actions.append(button(choice+' · '+label,()=>{
     if(action==='add_stop'&&(dest!==tripDestination||watch===null)){
      actions.replaceChildren();status.textContent='The trip changed. Ask again to add a stop.';return;
     }
     actions.replaceChildren();
     if(action==='start_trip')setSearchedDestination(place,true);
     else window.RahyarTripExtras?.add(place);
     form.closest('dialog')?.close();
    }));
   }
   return;
  }
  const labels={alternatives:['Find alternative routes','بررسی مسیرهای جایگزین'],night:['Turn on night map','فعال‌کردن نقشهٔ شب'],
   '3d':['Turn on 3D map','نمایش نقشهٔ سه‌بعدی'],avoid_tolls:['Confirm avoiding tolls','تأیید دوری از عوارضی'],
   allow_tolls:['Confirm allowing tolls','تأیید مجاز بودن عوارضی']};
  if(!Object.hasOwn(labels,action))return;
  actions.append(button(labels[action][farsi?1:0],async()=>{
   actions.replaceChildren();
   if(action==='night'&&!navigationNight)$('map-night').click();
   if(action==='3d'&&!navigationPitch)$('map-dimension').click();
   if(action==='avoid_tolls'||action==='allow_tolls'){
    const toggle=$('avoid-toll-roads');
    if(toggle&&toggle.checked!==(action==='avoid_tolls'))toggle.click();
    form.closest('dialog')?.close();
   }
   if(action!=='alternatives')return;
   if(watch===null||isDemo||!navigator.onLine||!lastPos||!activeNavigationRoute){
    status.textContent='Start a live trip and connect to the internet to look for alternatives.';return;
   }
   status.textContent='Checking alternative routes…';
   try{
    const search=window.RahyarLocalCorridors;
    await search.discover({force:true,manual:true});
    if(request!==revision)return;
    if(search.diagnostics.state==='ready'&&search.diagnostics.totalOptions>1){
     form.closest('dialog')?.close();window.RahyarRouteOptions?.fit({nearby:true});
    }else status.textContent='No new alternative is available.';
   }catch{if(request===revision)status.textContent='Could not check alternatives.';}
  }));
 }
 let recognition=null,timeout=null,permissionRequest=null,permissionGranted=false;
 const idleMessage='No speech detected. Try again or type your question.';
 const dictation=button('Use keyboard dictation',()=>{
  input.focus();
  status.textContent='Tap the microphone on your keyboard, speak, then tap Send.';
 });
 dictation.hidden=true;
 status.after(dictation);
 const permissionHelp='Microphone access is blocked. In Safari, open the page menu → Website Settings → Microphone → Allow. Then tap Mic again.';
 function finish(){
  clearTimeout(timeout);recognition=null;permissionRequest=null;
  talk.disabled=!Speech;talk.textContent='Mic';talk.setAttribute('aria-pressed','false');
 }
 function cancel(){
  const active=recognition;finish();
  if(active)try{active.abort();}catch{}
 }
 window.RahyarStopMicrophone=cancel;
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
 window.addEventListener('pagehide',cancel);

 function listen(){
  const session=new Speech();
  let finalText='';
  recognition=session;
  session.lang=languages.value.trim()||navigator.language;
  if(/^(فارسی|فارسي|persian|farsi)$/i.test(session.lang))session.lang='fa-IR';
  session.continuous=false;session.interimResults=true;
  session.onresult=event=>{
   if(recognition!==session)return;
   const results=Array.from(event.results);
   finalText=results.filter(result=>result.isFinal).map(result=>result[0].transcript).join(' ').trim();
   input.value=results.map(result=>result[0].transcript).join(' ').trim().slice(0,input.maxLength);
  };
  session.onspeechend=()=>{
   if(recognition===session)try{session.stop();}catch{}
  };
  session.onerror=({error})=>{
   if(recognition!==session)return;
   cancel();
   if(appleSpeech&&error!=='no-speech')dictation.hidden=false;
   if(error==='not-allowed'||error==='service-not-allowed'){
    status.textContent=appleSpeech?
      (session.lang.startsWith('fa')?'تشخیص گفتار در مرورگر شروع نشد. از میکروفن صفحه‌کلید استفاده کن یا دسترسی گفتار را در تنظیمات بررسی کن.':'Browser speech recognition did not start. Try keyboard dictation or check your Safari and device speech settings.'):
      permissionGranted?
      'Microphone permission was granted, but speech recognition did not start. Tap Mic again or check that Dictation is enabled in your device settings.':permissionHelp;
   }else if(error==='no-speech')status.textContent=idleMessage;
   else if(error==='language-not-supported')status.textContent='Speech recognition does not support this language on this device.';
   else status.textContent='Speech recognition could not start. Check your microphone and connection, or type your question.';
  };
  session.onend=()=>{
   if(recognition!==session)return;
   finish();
   if(finalText){
    input.value=finalText.slice(0,input.maxLength);
    form.requestSubmit();
   }else status.textContent=idleMessage;
  };
  talk.textContent='Stop';talk.setAttribute('aria-pressed','true');
  dictation.hidden=true;
  status.textContent='Starting speech recognition…';
  session.onaudiostart=()=>{if(recognition===session)status.textContent='Listening…';};
  timeout=setTimeout(()=>{cancel();status.textContent='Microphone timed out. Try again or type your question.';},20000);
  session.start();
 }

 if(!Speech){talk.disabled=true;dictation.hidden=!appleSpeech;status.textContent='Voice input is unavailable in this browser. You can type.';}
 else talk.onclick=async()=>{
  if(recognition){try{recognition.stop();}catch{cancel();}return;}
  if(pending||permissionRequest)return;
  try{
   // Safari must start its speech service directly in the tap that triggers its own prompt.
   if(!appleSpeech&&!permissionGranted&&navigator.mediaDevices?.getUserMedia){
    const request={};permissionRequest=request;
    talk.disabled=true;status.textContent='Allow microphone access when your browser asks.';
    let stream;
    try{stream=await navigator.mediaDevices.getUserMedia({audio:true});}
    catch(error){
     if(permissionRequest!==request)return;
     finish();
     status.textContent=error.name==='NotAllowedError'||error.name==='SecurityError'?permissionHelp:
      'Could not open the microphone. Check that a microphone is available and tap Mic again.';
     return;
    }
    stream.getTracks().forEach(track=>track.stop());
    if(permissionRequest!==request)return;
    permissionGranted=true;
    finish();
   }
   if(form.closest('dialog')?.open===false||document.hidden)return;
   listen();
  }catch{
   cancel();
   dictation.hidden=!appleSpeech;
   status.textContent='Could not start speech recognition. Tap Mic again or type your question.';
  }
 };
})();
