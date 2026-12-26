'use strict';

const spokenDirections = {
  en: {locale:'en-CA', left:'Turn left', right:'Turn right', arrive:'You are approaching your destination', reached:'You have arrived', enabled:'Spoken alerts on'},
  fr: {locale:'fr-CA', left:'Tournez à gauche', right:'Tournez à droite', arrive:'Vous approchez de votre destination', reached:'Vous êtes arrivé', enabled:'Guidage vocal activé'},
  fa: {locale:'fa-IR', left:'به چپ بپیچید', right:'به راست بپیچید', arrive:'به مقصد نزدیک می‌شوید', reached:'به مقصد رسیدید', enabled:'راهنمای صوتی روشن است'},
  hi: {locale:'hi-IN', left:'बाएँ मुड़ें', right:'दाएँ मुड़ें', arrive:'आप अपने गंतव्य के पास हैं', reached:'आप अपने गंतव्य पर पहुँच गए हैं', enabled:'आवाज़ वाले निर्देश चालू हैं'},
  es: {locale:'es-US', left:'Gire a la izquierda', right:'Gire a la derecha', arrive:'Se acerca a su destino', reached:'Ha llegado a su destino', enabled:'Indicaciones por voz activadas'},
  de: {locale:'de-DE', left:'Biegen Sie links ab', right:'Biegen Sie rechts ab', arrive:'Sie nähern sich Ihrem Ziel', reached:'Sie haben Ihr Ziel erreicht', enabled:'Sprachansagen eingeschaltet'},
};
let alertLanguage = 'en';
let spokenAlerts = true;
let navigationAudio = null;
let navigationAlertVolume=.85,navigationAlertSound='chime',activeNavigationUtterance=null;
let navigationWarningMuted=false;
try{navigationWarningMuted=localStorage.getItem('rahyar.warningMuted')==='1';}catch{}
function setNavigationWarningMuted(muted){
 navigationWarningMuted=muted;
 try{localStorage.setItem('rahyar.warningMuted',muted?'1':'0');}catch{}
}
function cycleNavigationAudio(){
 if(navigationWarningMuted){
  setNavigationWarningMuted(false);
  setNavigationVoiceEnabled(true,true);
 }else if(spokenAlerts)setNavigationVoiceEnabled(false);
 else setNavigationWarningMuted(true);
}
const pendingNavigationCues=new Set();
function setNavigationAlertVolume(value){const n=Number(value);navigationAlertVolume=Number.isFinite(n)?Math.max(0,Math.min(1,n)):.85;try{localStorage.setItem('rahyar.alertVolume',String(navigationAlertVolume));}catch{}}
function setNavigationAlertSound(value){navigationAlertSound=['chime','bell','pulse'].includes(value)?value:'chime';try{localStorage.setItem('rahyar.alertSound',navigationAlertSound);}catch{}}
const spokenManeuvers = new Set();
let arrivalFixes = 0;
let lastArrivalFix = null;
let tripEndState = '';

function setNavigationAudioMixing() {
  try {
    const session=window.navigator?.audioSession;
    if (!session) return false;
    const type=window.RahyarMedia?.wantsAudioPlayback?.()?'playback':'ambient';
    if (session.type!==type) session.type=type;
    return session.type===type;
  } catch {return false;}
}

function primeNavigationAudio() {
  const device=window.navigator;
  const appleMobile=/iPad|iPhone|iPod/.test(device?.userAgent||'') ||
    (device?.platform==='MacIntel'&&device.maxTouchPoints>1);
  // Avoid prewarming an exclusive audio session on older iOS versions.
  if(setNavigationAudioMixing()||!appleMobile)return unlockNavigationAudio();
  return Promise.resolve(false);
}

function unlockNavigationAudio() {
  setNavigationAudioMixing();
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return Promise.resolve(false);
  try {
    navigationAudio ||= new Audio();
    if (navigationAudio.state === 'suspended'||navigationAudio.state==='interrupted')return navigationAudio.resume().then(()=>navigationAudio.state==='running').catch(()=>false);
    return Promise.resolve(navigationAudio.state==='running');
  } catch {return Promise.resolve(false);}
}

function announceSpeedStage(stage) {
  speedAlertBeep(4 - stage/100);
}

function speedAlertBeep(count,preview=false) {
  if ((!preview&&navigationWarningMuted)||navigationAlertVolume<=0) return;
  if(navigationAudio?.state!=='running'){
    let timely=true;
    const expiry=setTimeout(()=>{timely=false;},1000);
    unlockNavigationAudio().then(ready=>{clearTimeout(expiry);if(ready&&timely)speedAlertBeep(count,preview);});
    return;
  }
  const now = navigationAudio.currentTime;
  for (let index = 0; index < count; index++) {
    const tone = navigationAudio.createOscillator();
    const gain = navigationAudio.createGain();
    const start = now + index * .32;
    tone.type=navigationAlertSound==='bell'?'sine':'triangle';
    tone.frequency.value = navigationAlertSound==='bell'?1046:navigationAlertSound==='pulse'?740:[880,1174][index%2];
    gain.gain.setValueAtTime(Math.max(.001,.5*navigationAlertVolume), start);
    gain.gain.exponentialRampToValueAtTime(.001, start + .25);
    tone.connect(gain).connect(navigationAudio.destination);
    tone.start(start);
    tone.stop(start + .27);
    tone.onended = () => { tone.disconnect(); gain.disconnect(); };
  }
}

let navigationVoiceName='';
let navigationVoiceVolume=1;
let navigationSpeechRevision=0;
let navigationRadioOriginalVolume=null;
let navigationMediaRelease=null;
function finishNavigationMedia(){const release=navigationMediaRelease;navigationMediaRelease=null;release?.();}
function voiceLanguageCode(value){const code=String(value||'').trim().toLowerCase().replaceAll('_','-').split('-')[0];return ['fas','per'].includes(code)?'fa':code;}
function voiceMatchesNavigationLanguage(voice,language){return voiceLanguageCode(voice.lang)===language || (language==='fa' && /^dariush(?:\s*\([^)]*\))?$/i.test(String(voice.name||'').trim()));}
function navigationVoices(language=alertLanguage){return (window.speechSynthesis?.getVoices?.()||[]).filter(v=>voiceMatchesNavigationLanguage(v,language));}
function holdNavigationMedia(revision){
 if(!navigationMediaRelease)navigationMediaRelease=window.RahyarMedia?.beginNavigationSpeech?.()||null;
 const radio=$('road-audio');if(radio&&!radio.paused&&navigationRadioOriginalVolume===null)navigationRadioOriginalVolume=radio.volume;
 const volume=navigationRadioOriginalVolume;if(radio&&!radio.paused&&Number.isFinite(volume))try{radio.volume=Math.min(volume,.25);}catch{}
 return ()=>{if(revision===navigationSpeechRevision){if(radio&&Number.isFinite(volume))try{radio.volume=volume;}catch{}navigationRadioOriginalVolume=null;finishNavigationMedia();}};
}
function speakPersianBasic(text,events){
 const player=window.RahyarPersianAudio;if(!player?.phrase(text)){$('voice-status').textContent='راهنمای فارسی پایه این متن را پشتیبانی نمی‌کند؛ نام خیابان و متن دلخواه خوانده نمی‌شود.';return false;}
 const revision=++navigationSpeechRevision;window.speechSynthesis?.cancel();activeNavigationUtterance=null;player.cancel();const restore=holdNavigationMedia(revision);
 const ok=player.speak(text,{volume:navigationVoiceVolume,onStart:()=>{events.onStart?.();$('voice-status').textContent='پخش راهنمای فارسی پایه؛ نام خیابان و شمارهٔ خروجی خوانده نمی‌شود.';},onEnd:()=>{restore();if(revision===navigationSpeechRevision)$('voice-status').textContent='فایل راهنمای فارسی پایه پخش شد؛ شنیده شدن آن را روی دستگاه بررسی کن.';},onError:()=>{restore();events.onError?.();if(revision===navigationSpeechRevision)$('voice-status').textContent='پخش فایل فارسی متوقف شد؛ Test Voice را بزن و صدای دستگاه را بررسی کن.';}});
 if(!ok)restore();return ok;
}
function missingNavigationVoice(locale){return 'No installed '+locale+' voice is available. Choose another language or install a device voice. This language has not been verified on this device.';}
function speakNavigationText(text,force=false,events={}) {
  if ((!spokenAlerts&&!force) || !text) return false;
  if(alertLanguage==='fa'&&(navigationVoiceName==='rahyar-persian-basic'||!navigationVoices().length))return speakPersianBasic(text,events);
  if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return false;
  const locale=spokenDirections[alertLanguage].locale;
  const voices=window.speechSynthesis.getVoices();
  const chosen=voices.find(v=>v.name===navigationVoiceName&&voiceMatchesNavigationLanguage(v,alertLanguage)) || voices.find(v=>v.lang===locale) || voices.find(v=>voiceMatchesNavigationLanguage(v,alertLanguage)) || (!voices.length&&alertLanguage==='en'?{name:'Device default English voice',lang:locale,system:true}:null);
  if(!chosen){$('voice-status').textContent=missingNavigationVoice(locale);return false;}
  setNavigationAudioMixing();
  const revision=++navigationSpeechRevision;
  window.speechSynthesis.cancel();
  window.RahyarPersianAudio?.cancel();
  const restore=holdNavigationMedia(revision);
  const utterance=new SpeechSynthesisUtterance(text);
  if(!chosen.system)utterance.voice=chosen;utterance.lang=alertLanguage==='fa'?'fa-IR':chosen.lang.replaceAll('_','-');utterance.volume=navigationVoiceVolume;activeNavigationUtterance=utterance;
  utterance.onstart=()=>{events.onStart?.();$('voice-status').textContent='Speaking · '+chosen.name;};
  const watchdog=setTimeout(()=>{restore();if(activeNavigationUtterance===utterance){activeNavigationUtterance=null;events.onError?.();$('voice-status').textContent='Speech did not finish. Tap Test Voice to reconnect audio.';}},20000);
  utterance.onend=()=>{clearTimeout(watchdog);restore();if(activeNavigationUtterance===utterance)activeNavigationUtterance=null;if(revision===navigationSpeechRevision)$('voice-status').textContent='Speech completed using '+chosen.name+'. Confirm audibility on your device.';};
  utterance.onerror=event=>{clearTimeout(watchdog);restore();events.onError?.();if(activeNavigationUtterance===utterance)activeNavigationUtterance=null;if(revision===navigationSpeechRevision&&!['canceled','interrupted'].includes(event.error))$('voice-status').textContent=alertLanguage==='fa'?'صدای دستگاه پخش نشد؛ Persian basic را انتخاب کن.':'Speech failed. Tap Test Voice and check browser sound settings.';};
  try{window.speechSynthesis.resume?.();window.speechSynthesis.speak(utterance);}catch{clearTimeout(watchdog);restore();activeNavigationUtterance=null;events.onError?.();$('voice-status').textContent='Speech blocked. Tap Test Voice in Voice & alert sound.';return false;}
  return true;
}
function speakNavigation(direction) {return speakNavigationText(spokenDirections[alertLanguage]?.[direction]);}
function spokenManeuverText(next) {
  if(!next)return '';
  const details=next.speech;
  if(!details)return next.direction?spokenDirections[alertLanguage][next.direction]:'';
  const words={
   en:{exit:'Take exit',keep:'Keep',continue:'Continue',roundabout:'At the roundabout take exit'},
   fr:{exit:'Prenez la sortie',keep:'Restez',continue:'Continuez',roundabout:'Au rond-point prenez la sortie'},
   fa:{exit:'از خروجی خارج شوید',keep:'در مسیر بمانید',continue:'ادامه دهید',roundabout:'در میدان از خروجی خارج شوید'},
   hi:{exit:'निकास लें',keep:'इस दिशा में रहें',continue:'आगे बढ़ें',roundabout:'गोल चक्कर पर निकास लें'},
   es:{exit:'Tome la salida',keep:'Manténgase',continue:'Continúe',roundabout:'En la rotonda tome la salida'},
   de:{exit:'Nehmen Sie die Ausfahrt',keep:'Halten Sie sich',continue:'Fahren Sie weiter',roundabout:'Im Kreisverkehr nehmen Sie die Ausfahrt'}
  }[alertLanguage];
  if(details.type==='arrive')return spokenDirections[alertLanguage].arrive;
  if(details.exit)return words.exit+' '+details.exit+' '+(details.road||'');
  if(details.roundaboutExit)return words.roundabout+' '+details.roundaboutExit+' '+(details.road||'');
  if(alertLanguage==='en')return next.instruction;
  return (next.direction?spokenDirections[alertLanguage][next.direction]:words.continue)+' '+(details.road||'');
}

function initNavigationAlerts() {
  try {
    const stored = localStorage.getItem('rahyar.voiceLanguage');
    if (Object.hasOwn(spokenDirections,stored)) alertLanguage = stored;
    const enabled=localStorage.getItem('rahyar.voiceEnabled');spokenAlerts = enabled===null?true:enabled==='true';
  } catch {}
  try {navigationVoiceName=localStorage.getItem('rahyar.voiceName')||'';navigationVoiceVolume=Number(localStorage.getItem('rahyar.voiceVolume')??1);}catch{}
  try{setNavigationAlertVolume(localStorage.getItem('rahyar.alertVolume')??.85);setNavigationAlertSound(localStorage.getItem('rahyar.alertSound')||'chime');}catch{}
  navigationVoiceVolume=Number.isFinite(navigationVoiceVolume)?Math.max(0,Math.min(1,navigationVoiceVolume)):1;
  const picker = $('voice-language');
  picker.value = alertLanguage;
  picker.onchange = () => {
    alertLanguage = picker.value;
    try { localStorage.setItem('rahyar.voiceLanguage',alertLanguage); } catch {}
    $('voice-status').textContent = '';
    refreshVoiceList();
  };
  const buttons = [...document.querySelectorAll('[data-voice-toggle]')];
  const update = () => {
    for (const button of buttons) {
      button.setAttribute('aria-pressed',String(spokenAlerts));
      button.setAttribute('aria-label',spokenAlerts ? 'Mute spoken alerts' : 'Enable spoken alerts');
      button.title = button.getAttribute('aria-label');
      button.textContent = spokenAlerts ? 'Voice on' : 'Voice off';
    }
  };
  window.rahyarUpdateVoiceControls=update;
  for (const button of buttons) button.onclick = () => setNavigationVoiceEnabled(!spokenAlerts,true);
  update();
  const voices=$('voice-choice'),volume=$('voice-volume');
  function refreshVoiceList(){
    if(!voices)return;
    const available=navigationVoices();
    voices.replaceChildren(...(available.length?available.map(v=>new Option(v.name+' · '+v.lang,v.name)):alertLanguage==='fa'?[]:[new Option('No matching voice available','')]));
    if(alertLanguage==='fa')voices.append(new Option('فارسی پایه · فایل صوتی همراه برنامه','rahyar-persian-basic'));
    voices.disabled=!available.length&&alertLanguage!=='fa';
    if(available.some(v=>v.name===navigationVoiceName)||alertLanguage==='fa'&&navigationVoiceName==='rahyar-persian-basic')voices.value=navigationVoiceName;else if(alertLanguage==='fa'&&!available.length)voices.value='rahyar-persian-basic';
    $('voice-status').textContent=alertLanguage==='fa'&&(!available.length||voices.value==='rahyar-persian-basic')?'راهنمای فارسی پایه با فایل صوتی همراه برنامه؛ مستقل از صدای مرورگر. نام خیابان و شمارهٔ خروجی خوانده نمی‌شود. Test Voice را بزن.':available.length?'Voice installed. Use Test Voice to check audibility.':alertLanguage==='en'?'Voice list is not ready. Test Voice can request the device default English voice; audibility is not confirmed.':missingNavigationVoice(spokenDirections[alertLanguage].locale);
  }
  if(voices)voices.onchange=()=>{navigationVoiceName=voices.value;try{localStorage.setItem('rahyar.voiceName',navigationVoiceName);}catch{}refreshVoiceList();};
  if(volume){volume.value=navigationVoiceVolume;volume.oninput=()=>{navigationVoiceVolume=Number(volume.value);try{localStorage.setItem('rahyar.voiceVolume',String(navigationVoiceVolume));}catch{}};}
  if($('test-voice'))$('test-voice').onclick=()=>{refreshVoiceList();speakNavigationText(spokenDirections[alertLanguage].enabled,true);};
  window.speechSynthesis?.addEventListener?.('voiceschanged',refreshVoiceList);refreshVoiceList();
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshVoiceList();});
  document.addEventListener('click', () => {
    if (watch !== null && !navigationWarningMuted && navigationAlertVolume>0 && navigationAudio?.state !== 'running') primeNavigationAudio();
  });
}

function navigationCue(next, remaining) {
  if (next && remaining <= 250) return next.direction || 'maneuver';
  if (routeLength - progress <= 300) return 'arrive';
  return '';
}

function announceNavigationCue(cue, next, remaining) {
  if (!spokenAlerts || !cue || !Number.isFinite(lastAccuracyMeters) || lastAccuracyMeters > 35) return;
  const threshold = cue === 'arrive' ? 180 : 150;
  if ((cue === 'arrive' ? routeLength-progress : remaining) > threshold) return;
  const key = cue === 'arrive' ? 'arrive' : cue+':'+Math.round(next.at/20);
  if (spokenManeuvers.has(key)||pendingNavigationCues.has(key)) return;
  pendingNavigationCues.add(key);
  const spoken=speakNavigationText(cue==='arrive'?spokenDirections[alertLanguage].arrive:spokenManeuverText(next),false,{onStart:()=>{pendingNavigationCues.delete(key);spokenManeuvers.add(key);},onError:()=>{pendingNavigationCues.delete(key);spokenManeuvers.delete(key);}});
  if(!spoken)pendingNavigationCues.delete(key);
}

function confirmTripArrival(location, timestamp, matchedProgress=progress) {
  const distanceToEnd = routeLength - matchedProgress;
  const radius = activeRouteVehicle === 'truck' ? 100 : 30;
  const nearDestination = Number.isFinite(timestamp) && Date.now()-timestamp <= 10000 &&
    Number.isFinite(lastAccuracyMeters) && lastAccuracyMeters <= 30 &&
    (!routeBusy || routeBusy === 'detour-repair') && dest && coords.length &&
    distanceToEnd <= radius + 30 && hav(location,dest.coord) <= radius;
  if (!nearDestination) {
    arrivalFixes = 0;
    lastArrivalFix = null;
  } else if (lastArrivalFix !== timestamp) {
    arrivalFixes++;
    lastArrivalFix = timestamp;
  }
  return arrivalFixes >= 2;
}

function followingZoom() {
  if (watch === null || !coords.length || guidanceOffRoute) return null;
  if (routeLength - progress <= 550) return 18;
  if (!Number.isFinite(lastSpeedMps)) return null;
  if (lastSpeedMps >= 24) return 14.8;
  if (lastSpeedMps >= 15) return 16;
  return 17;
}

function mappedSpeedAnnouncement(limit,unit,distance,language=alertLanguage) {
  const templates={
    en:`Mapped speed limit ${limit} ${unit}, ${distance} ahead. Follow posted signs.`,
    fr:`Limite cartographiée ${limit} ${unit}, dans ${distance}. Respectez les panneaux.`,
    fa:`حد سرعت ثبت‌شده ${limit} ${unit} در ${distance} جلوتر. از تابلوهای جاده پیروی کنید.`,
    hi:`मानचित्र की गति सीमा ${limit} ${unit}, ${distance} आगे। सड़क के संकेतों का पालन करें।`,
    es:`Límite cartografiado ${limit} ${unit}, a ${distance}. Siga las señales.`,
    de:`Kartierte Geschwindigkeitsbegrenzung ${limit} ${unit}, in ${distance}. Beachten Sie die Schilder.`
  };
  return templates[language]||templates.en;
}

function setNavigationVoiceEnabled(enabled,gesture=false){
 spokenAlerts=enabled===true;try{localStorage.setItem('rahyar.voiceEnabled',String(spokenAlerts));}catch{}
 if(spokenAlerts&&gesture)speakNavigation('enabled');
 else if(!spokenAlerts){++navigationSpeechRevision;window.speechSynthesis?.cancel();window.RahyarPersianAudio?.cancel();activeNavigationUtterance=null;pendingNavigationCues.clear();const radio=$('road-audio');if(radio&&Number.isFinite(navigationRadioOriginalVolume))try{radio.volume=navigationRadioOriginalVolume;}catch{}navigationRadioOriginalVolume=null;finishNavigationMedia();}
 window.rahyarUpdateVoiceControls?.();
}
