'use strict';
// Presentation layer only. Existing route/GPS/auth/media/report handlers retain their nodes and IDs.
(() => {
 const paths={moon:'M20 16a8 8 0 0 1-12-12 9 9 0 1 0 12 12z',fit:'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6M8 16l3-5 3 2 3-5',cube:'m12 2 9 5v10l-9 5-9-5V7zm0 0v10m-9-5 9 5 9-5M12 12v10',compass:'m12 2 5 10-5-2-5 2zm0 20-5-10 5 2 5-2z',menu:'M2 5h20M2 12h20M2 19h20',search:'m21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',close:'m6 6 12 12M6 18 18 6',chevron:'m6 14 6-6 6 6',plus:'M12 5v14M5 12h14',minus:'M5 12h14',layers:'m12 3 10 6-10 6L2 9zM2 14l10 6 10-6',locate:'M12 2v4m0 12v4M2 12h4m12 0h4M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0',report:'m12 3 10 18H2zM12 9v5m0 3v.1',car:'m4 10 2-6h12l2 6M2 10h20v8H2zm3 8v3m14-3v3M5 14h2m10 0h2',truck:'M2 5h12v12H2zm12 5h4l4 5v2h-8M7 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0m14 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0',home:'m3 11 9-8 9 8M5 10v11h5v-7h4v7h5V10',work:'M3 7h18v14H3zm5 0V3h8v4M3 13h18m-11-2v4h4v-4',voice:'M11 4 5 9H2v6h3l6 5zm4 4c3 2 3 6 0 8m3-11c5 4 5 10 0 14',radio:'M4 9h16v12H4zm2 0 13-6M7 13h10m-9 4h.1m4 0h5',spark:'m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3z',user:'M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 22v-3a8 8 0 0 1 16 0v3',settings:'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',police:'m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6zm0 5 1 3h3l-2 2 1 3-3-2-3 2 1-3-2-2h3z',closed:'M5 2h14l5 10-5 10H5L0 12zM7 12h10',construction:'m3 19 5-16h8l5 16M5 12h14M4 16h16M1 21h22',weigh:'M3 21h18M12 3v18M4 6h16M6 6l-4 9h8zm12 0-4 9h8z',pin:'M20 9c0 6-8 13-8 13S4 15 4 9a8 8 0 1 1 16 0M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0',route:'M5 4v10a5 5 0 0 0 10 0V4m-4 4 4-4 4 4',arrow:'M12 21V4m-7 7 7-7 7 7'};
 const icon=(name)=>name==='report'?'<svg class="nav-graphic-icon" viewBox="0 0 32 32" aria-hidden="true"><polygon points="16,3 30,28 2,28" fill="#ffda36" stroke="#b71d22" stroke-width="2.6" stroke-linejoin="round"/><path d="M16 11v8m0 4v.5" fill="none" stroke="#b71d22" stroke-width="2.8" stroke-linecap="round"/></svg>':'<svg class="nav-graphic-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><defs><linearGradient id="graphic-'+name+'" x2="1" y2="1"><stop stop-color="#f2f8ff"/><stop offset="1" stop-color="#88a7c8"/></linearGradient></defs><path d="'+(paths[name]||paths.pin)+'" stroke="currentColor"/></svg>';
 const node=(tag,cls,html='')=>{const el=document.createElement(tag);el.className=cls;el.innerHTML=html;return el;};
 const button=(name,label,action)=>{const b=node('button','nav-icon',icon(name));b.type='button';b.title=label;b.setAttribute('aria-label',label);b.onclick=event=>{event.stopPropagation();action(event);};return b;};
 window.RahyarIcon=icon;
 let ready=false;
 let installPrompt,refreshInstall;
 const standalone=matchMedia('(display-mode: standalone), (display-mode: fullscreen)');
 window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  installPrompt=event;
  refreshInstall?.();
 });
 function setup(){
  if(ready||!document.querySelector('.vehicle-cards')||!$('prepare-offline'))return;ready=true;observer.disconnect();
  document.body.classList.add('navigation-redesign');for(const dialog of document.querySelectorAll('dialog'))document.body.append(dialog);
  const shell=node('div','nav-shell');shell.id='nav-shell';document.body.append(shell);
  const userAgent=navigator.userAgent;
  const phone=/iPhone|iPod|Android.*Mobile|Windows Phone/i.test(userAgent);
  const tablet=/iPad|Android(?!.*Mobile)/i.test(userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const touchViewport=matchMedia('(pointer: coarse)');
  let viewportFrame=0;
  function syncViewport(){
   const view=window.visualViewport;
   const layoutHeight=document.documentElement.clientHeight;
   shell.classList.toggle('nav-tablet',tablet||(!phone&&navigator.maxTouchPoints>0&&document.documentElement.clientWidth>=701));
   const height=view?.height||layoutHeight;
   const editing=document.activeElement?.id==='query'&&!$('nav-search-panel')?.hidden;
   const keyboard=editing&&(!view||view.scale<=1.05)&&layoutHeight-height>100;
   shell.classList.toggle('nav-search-keyboard',keyboard);
   if(keyboard)shell.style.setProperty('--nav-keyboard-bottom',Math.max(0,layoutHeight-height-(view?.offsetTop||0))+'px');
   const fit=touchViewport.matches&&view;
   shell.classList.toggle('nav-visual-viewport',!!fit);
   if(fit){
    shell.style.setProperty('--nav-viewport-width',Math.floor(view.width)+'px');
    shell.style.setProperty('--nav-viewport-height',Math.floor(view.height)+'px');
    shell.style.setProperty('--nav-viewport-left',Math.max(0,view.offsetLeft)+'px');
    shell.style.setProperty('--nav-viewport-top',Math.max(0,view.offsetTop)+'px');
   }
  }
  function queueViewportSync(){
   cancelAnimationFrame(viewportFrame);
   viewportFrame=requestAnimationFrame(syncViewport);
  }
  window.visualViewport?.addEventListener('resize',queueViewportSync);
  window.visualViewport?.addEventListener('scroll',queueViewportSync);
  for(const event of ['resize','orientationchange','pageshow','rahyar:account-state'])window.addEventListener(event,queueViewportSync);
  document.addEventListener('focusin',queueViewportSync);
  document.addEventListener('focusout',queueViewportSync);
  queueViewportSync();

  const mapStage=node('div','nav-map-stage');mapStage.id='nav-map-stage';const mapPanel=document.querySelector('.map-panel');mapStage.append(mapPanel);shell.append(mapStage);
  const header=node('header','nav-header','<a class="nav-brand" href="#" aria-label="RAHYAR map"><svg viewBox="0 0 44 38" aria-hidden="true"><path d="M5 32 15 6l16-3-9 27z" fill="#58bafa"/><path d="m25 5 13 3 2 23-13-4 7-13z" fill="#2184ce"/></svg><span><strong>RAHYAR</strong></span></a>');shell.append(header);
  const tools=node('nav','nav-header-tools');tools.setAttribute('aria-label','App controls');header.append(tools);
  const searchPanel=node('section','nav-search-panel');searchPanel.id='nav-search-panel';searchPanel.setAttribute('aria-label','Plan your trip');searchPanel.append(document.querySelector('.controls'));shell.append(searchPanel);
  const quick=node('div','nav-shortcuts');for(const [key,label]of [['home','Home'],['work','Work']]){
   const b=button(key,label,()=>{
    const item=savedShortcut(key);
    if(!item){$('search-status').textContent='Set '+label+' in Saved addresses first.';return;}
    setPlaceSearchMode('destination');
    setSearchedDestination(item.place,true);
   });b.append(document.createTextNode(label));quick.append(b);
  }searchPanel.querySelector('.searchrow').after(quick);
  const tollLabel=node('label','nav-avoid-tolls');
  tollLabel.innerHTML='<input type="checkbox" id="avoid-toll-roads"> Avoid toll highways';
  searchPanel.querySelector('.searchrow').after(tollLabel);
  const tollToggle=tollLabel.firstElementChild;
  tollToggle.checked=avoidTollHighways();
  tollToggle.onchange=()=>{
   try{localStorage.setItem('rahyar.avoidTollHighways',String(tollToggle.checked));}
   catch{tollToggle.checked=avoidTollHighways();return;}
   if(watch!==null&&lastPos)refreshTollRoute();
  };

  const toggleSearch=show=>{searchPanel.hidden=!show;if(!show&&searchPanel.contains(document.activeElement))document.activeElement.blur();syncViewport();searchToggle.setAttribute('aria-expanded',String(show));if(show){$('query').focus();sheet.setState('collapsed');}};
  const searchToggle=button('search','Search destinations',()=>toggleSearch(searchPanel.hidden));searchToggle.id='nav-search-toggle';
  searchToggle.setAttribute('aria-expanded','false');

  const vehicle=button('truck','Vehicle selection',()=>vehicleDialog.showModal());vehicle.id='nav-vehicle';header.append(vehicle);
  function featureDialog(id,title,content){const d=node('dialog','nav-feature-dialog','<div class="nav-dialog-heading"><h2>'+title+'</h2></div>');d.id=id;const close=button('close','Close '+title,()=>d.close());d.firstElementChild.append(close);if(content)d.append(content);document.body.append(d);return d;}
  const installButton=node('button','nav-add-home','<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 12h8m-4-4v8"/></svg>');
  installButton.id='nav-add-home';installButton.type='button';
  installButton.title='Add to Home Screen';installButton.setAttribute('aria-label','Add to Home Screen');
  header.querySelector('.nav-brand').after(installButton);
  refreshInstall=()=>{installButton.hidden=!installPrompt||standalone.matches||navigator.standalone===true;};
  standalone.addEventListener?.('change',refreshInstall);
  window.addEventListener('appinstalled',()=>{installPrompt=undefined;refreshInstall();});
  refreshInstall();
  installButton.onclick=async()=>{
   const prompt=installPrompt;
   if(!prompt)return;
   installPrompt=undefined;refreshInstall();
   try{await prompt.prompt();}catch{}
  };
  const cards=document.querySelector('.vehicle-cards');
  const vehicleDialog=featureDialog('nav-vehicle-dialog','Choose your vehicle',cards);
  const vehicleStatus=node('p','nav-vehicle-status');
  vehicleDialog.append(vehicleStatus);
  const truckConfig=button('settings','Truck configuration',()=>{vehicleDialog.close();openTruckSettings();});
  truckConfig.append(document.createTextNode('Truck configuration'));vehicleDialog.append(truckConfig);
  const vehiclePicker=$('route-vehicle');
  try{
   const savedVehicle=localStorage.getItem('rahyar.selectedVehicle');
   if(['auto','truck'].includes(savedVehicle)){vehiclePicker.value=savedVehicle;vehiclePicker.dispatchEvent(new Event('change'));}
  }catch{}
  cards.addEventListener('click',e=>{
   const card=e.target.closest('.vehicle-card');
   if(!card||card.disabled)return;
   try{localStorage.setItem('rahyar.selectedVehicle',card.dataset.vehicle);}catch{}
   vehicleDialog.close();
  },true);
  vehicleDialog.addEventListener('close',()=>{try{localStorage.setItem('rahyar.vehiclePromptSeen','1');}catch{}});
  function promptVehicle(){
   if(document.body.classList.contains('notice-required')||(window.rahyarMapFirst&&!window.RahyarCloud?.user))return;
   firstVehicleObserver.disconnect();
   try{if(!localStorage.getItem('rahyar.vehiclePromptSeen')&&!localStorage.getItem('rahyar.selectedVehicle')&&watch===null)vehicleDialog.showModal();}catch{}
  }
  const firstVehicleObserver=new MutationObserver(promptVehicle);
  firstVehicleObserver.observe(document.body,{attributes:true,attributeFilter:['class']});
  queueMicrotask(promptVehicle);
  const menu=node('div','nav-menu-list');const menuDialog=featureDialog('nav-menu-dialog','Your road, your way',menu);
  function menuItem(name,label,action){const b=node('button','nav-menu-item',icon(name)+'<span>'+label+'</span>');b.type='button';b.onclick=event=>{event.stopPropagation();menuDialog.close();action();};menu.append(b);return b;}
  const cloudDialog=featureDialog('nav-cloud-dialog','Account',$('cloud-panel'));const cloudOpen=()=>{const open=()=>{cloudDialog.showModal();$('cloud-panel').open=true;};if(window.rahyarAccountConsent)window.rahyarAccountConsent(open);else open();};$('open-account').onclick=cloudOpen;
  const askDialog=featureDialog('nav-ask-dialog','Ask Rahyar',$('ask-form').closest('details'));
  askDialog.addEventListener('close',()=>window.RahyarStopMicrophone?.());
  const offlineDialog=featureDialog('nav-offline-dialog','Offline preparation',$('prepare-offline').closest('details'));
  const mediaDialog=featureDialog('nav-media-dialog','Radio & media',$('dashboard-media').querySelector('.media-playback'));const mediaOpen=()=>mediaDialog.showModal();
  const askOpen=()=>{askDialog.showModal();askDialog.querySelector('details').open=true;};
  const askButton=button('spark','Ask Rahyar',askOpen);askButton.id='nav-ask-rahyar';askButton.classList.add('nav-ask-button');askButton.append(node('span','nav-ask-label','Ask Rahyar'));const radioButton=button('radio','Radio & media',mediaOpen);radioButton.id='nav-radio';radioButton.innerHTML='<img src="navigation-icons/radio-3d.svg?v=orange" alt="">';const playback=$('dashboard-media-toggle');playback.classList.add('nav-icon','nav-playback');const trackControls=[$('media-previous-track'),$('media-next-track'),$('media-repeat-track')];for(const control of trackControls)control?.classList.add('nav-icon','nav-track-control');tools.append(radioButton,...[trackControls[0],playback,trackControls[1],trackControls[2]].filter(Boolean),askButton,Object.assign(button('menu','More controls',()=>menuDialog.showModal()),{id:'nav-more-controls'}));
  const accountMenu=menuItem('user','Account · Signed out',cloudOpen);
  const accountState=node('span','nav-account-indicator');
  accountState.setAttribute('aria-hidden','true');
  $('nav-more-controls').append(accountState);
  function refreshAccountMenu(){
   const signedIn=!!window.RahyarCloud?.user;
   if(window.rahyarMapFirst){
    const locked=!signedIn;
    document.body.classList.toggle('rahyar-guest-map',locked);
    for(const item of menu.children)if(item!==accountMenu&&item.id!=='nav-update-app')item.inert=locked;
    for(const control of header.querySelectorAll('button,a'))if(!['nav-more-controls','nav-add-home'].includes(control.id))control.inert=locked;
    for(const region of shell.children)if(region!==header&&region!==menuDialog&&region!==cloudDialog&&region!==mapStage&&!['nav-location-control','nav-location-status'].includes(region.id))region.inert=locked;
    if(locked){
     for(const dialog of document.querySelectorAll('dialog[open]')){
      if(!['nav-menu-dialog','nav-cloud-dialog','site-notice'].includes(dialog.id))dialog.close();
     }

    }
   }
   accountMenu.querySelector('span').textContent=signedIn?'Account · Signed in':'Account · Signed out';
   $('nav-more-controls').title=signedIn?'Menu · Signed in':'Menu · Signed out';
  }
  window.addEventListener('rahyar:account-state',refreshAccountMenu);
  queueMicrotask(refreshAccountMenu);
  if(window.rahyarMapFirst){
   const allowed='#nav-more-controls,#nav-menu-dialog,#nav-cloud-dialog,#site-notice,#nav-add-home,#nav-location-control';
   for(const type of ['click','pointerdown','keydown','submit','contextmenu']){
    document.addEventListener(type,event=>{
     if(window.RahyarCloud?.user||event.target.closest?.(allowed)||type==='keydown'&&['Tab','Escape'].includes(event.key))return;
     const mapSurface=event.target.closest?.('#map,#navigation-map');
     if(mapSurface&&!event.target.closest?.('button,a,input,select,[role="button"]')&&
        (type==='pointerdown'||type==='click'||type==='keydown'))return;
     event.preventDefault();event.stopImmediatePropagation();
    },true);
   }
  }
  const audioDialog=featureDialog('nav-audio-dialog','Voice & alert sound');
  const enabled=document.createElement('input');enabled.type='checkbox';enabled.id='nav-voice-enabled';const enabledLabel=document.createElement('label');enabledLabel.append(enabled,document.createTextNode(' Voice guidance'));audioDialog.append(enabledLabel);enabled.onchange=()=>setNavigationVoiceEnabled(enabled.checked,true);
  for(const id of ['voice-language','voice-choice','voice-volume']){const control=$(id);audioDialog.append(control.closest('label'));}
  audioDialog.append($('test-voice'),$('voice-status'));
  const soundLabel=document.createElement('label');soundLabel.textContent='Warning sound ';const sound=document.createElement('select');sound.id='alert-sound';for(const [value,label]of [['chime','Clear chime'],['bell','Bell'],['pulse','Pulse']])sound.append(new Option(label,value));sound.value=navigationAlertSound;sound.onchange=()=>setNavigationAlertSound(sound.value);soundLabel.append(sound);
  const alertLabel=document.createElement('label');alertLabel.textContent='Warning volume ';const alertVolume=document.createElement('input');alertVolume.id='alert-volume';alertVolume.type='range';alertVolume.min='0';alertVolume.max='1';alertVolume.step='.05';alertVolume.value=navigationAlertVolume;alertVolume.oninput=()=>setNavigationAlertVolume(alertVolume.value);alertLabel.append(alertVolume);
  const testAlert=button('voice','Test warning sound',()=>unlockNavigationAudio().then(ready=>{if(ready){speedAlertBeep(2,true);$('voice-status').textContent=navigationAlertVolume>0?'Warning sound requested. Confirm audibility and check device/Bluetooth volume.':'Warning volume is muted.';}else $('voice-status').textContent='Audio is blocked or unavailable. Tap Test warning sound again and check Safari audio output.';}));testAlert.id='test-alert';testAlert.append(document.createTextNode('Test warning sound'));audioDialog.append(soundLabel,alertLabel,testAlert);const audioHelp=document.createElement('p');audioHelp.textContent='Use Test Voice to request speech in your browser. If sound is blocked, tap it again. App volume cannot exceed the device volume; check iPad volume and Bluetooth output.';audioDialog.append(audioHelp);
  const audioOpen=()=>{enabled.checked=spokenAlerts;sound.value=navigationAlertSound;alertVolume.value=navigationAlertVolume;audioDialog.showModal();};$('standalone-map-settings').hidden=true;
  menuItem('route','Trip reports & sharing',()=>window.RahyarJournal?.show());
  menuItem('pin','Saved addresses & labels',()=>openSavePlace(null));
  $('road-media').hidden=true;
  const extraDialog=featureDialog('nav-extra-dialog','Road alerts & carrier reviews',$('tools-menu'));
  const turn=node('section','nav-turn');
  const routeSummary=node('section','nav-inline-road-summary');routeSummary.id='nav-route-summary';routeSummary.hidden=true;routeSummary.setAttribute('aria-label','Main roads to destination');
  const roadList=node('ol','nav-route-road-list');routeSummary.append(roadList);
  let summaryKey;
  function refreshRoadSummary(){
   const start=Math.max(0,routeRoads.findLastIndex(road=>road.at<=progress));
   const roads=routeRoads.slice(start).filter(road=>road.road);
   const lines=roads.map(road=>road.road+(road.exit?' · Exit '+road.exit:''));
   const key=JSON.stringify([routeRevision,...roads.map((road,index)=>[road.at,lines[index]])]);
   if(key===summaryKey)return;
   summaryKey=key;
   roadList.replaceChildren(...roads.map((road,index)=>{
    const entry=node('li'),control=node('button','nav-road-segment',lines[index]);
    control.type='button';
    control.onclick=()=>{routeSummary.hidden=true;maneuver.setAttribute('aria-expanded','false');showRouteRoadSegment(road);};
    entry.append(control);return entry;
   }));
   roadList.hidden=!lines.length;
   routeSummary.querySelector('.nav-no-roads')?.remove();
   if(!lines.length){const note=node('p','nav-no-roads');note.textContent='Main roads are unavailable for this route.';routeSummary.append(note);}
  }
  const maneuver=button('arrow','Show main roads to destination',()=>{routeSummary.hidden=!routeSummary.hidden;maneuver.setAttribute('aria-expanded',String(!routeSummary.hidden));if(!routeSummary.hidden)refreshRoadSummary();});maneuver.classList.add('nav-maneuver-button');turn.append(maneuver);turn.id='nav-turn';turn.setAttribute('aria-label','Next maneuver');turn.append($('focus-guidance'));
  const laneGuidance=createLaneGuidance(turn);
  let swipeStart,previewStep=-1,previewRevision=-1;
  const previewCopy=node('div','nav-maneuver-preview');previewCopy.hidden=true;turn.append(previewCopy);
  function browseManeuvers(direction){
   if(!coords.length||!dest?.coord)return;
   if(previewRevision!==routeRevision){previewRevision=routeRevision;previewStep=-1;}
   const previous=previewStep;
   const upcoming=routeManeuvers.filter(step=>step.at>=progress&&step.speech?.type!=='arrive');
   const index=previous<0?0:Math.max(0,Math.min(upcoming.length,previous+direction));
   const step=upcoming[index],label=step?.instruction||dest.name;
   const coordinate=step?pointOnRoute(step.at):dest.coord;
   previewCopy.textContent=nearDistance(Math.max(0,(step?.at??routeLength)-progress))+' · '+label;
   previewRoutePoint(coordinate,label,()=>{previewStep=-1;previewCopy.hidden=true;turn.classList.remove('previewing-maneuver');},step?.at);
   previewStep=index;previewCopy.hidden=false;turn.classList.add('previewing-maneuver');
   laneGuidance(step,true);
  }
  let swipedAt=0;
  turn.addEventListener('pointerdown',event=>{swipeStart=[event.clientX,event.clientY];});
  turn.addEventListener('pointerup',event=>{
   if(!swipeStart)return;
   const dx=event.clientX-swipeStart[0],dy=event.clientY-swipeStart[1];swipeStart=null;
   if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)){swipedAt=Date.now();browseManeuvers(dx<0?1:-1);}
  });
  turn.addEventListener('pointercancel',()=>{swipeStart=null;});
  turn.addEventListener('click',event=>{if(Date.now()-swipedAt<400){event.preventDefault();event.stopImmediatePropagation();}},true);
  const routeRefresh=node('button','nav-turn-refresh');
  routeRefresh.type='button';
  routeRefresh.setAttribute('aria-label','Search nearby route alternatives');routeRefresh.hidden=true;
  const findRoutes=()=>window.RahyarLocalCorridors?.discover({force:true,manual:true}).catch(()=>{});
  routeRefresh.onclick=findRoutes;
  turn.append(routeRefresh);
  turn.addEventListener('click',event=>{if(!routeRefresh.hidden&&!event.target.closest?.('button,a,select'))findRoutes();});
  turn.append(routeSummary);
  const junctionPreview=createJunctionPreview(turn);shell.append(turn);const roadPill=$('focus-current-road');roadPill.classList.add('nav-road-pill');
  roadPill.setAttribute('role','button');roadPill.tabIndex=0;
  roadPill.title='Mark a road bump at the current position';
  roadPill.onclick=()=>window.RahyarTripExtras?.saveBump();
  roadPill.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();roadPill.click();}};const roadSlot=node('div','nav-road-slot');roadSlot.id='nav-road-slot';roadSlot.append(roadPill);shell.append(roadSlot);
  function layoutRoadSlot(){const sheet=$('nav-trip-sheet'),km=$('nav-km-marker');const box=sheet?.getBoundingClientRect();if(box)document.documentElement.style.setProperty('--station-sheet-edge',box.right+'px');const docked=box&&box.left<innerWidth*.25&&box.right<innerWidth*.75;const left=docked?box.right+12:12;const marker=km&&!km.hidden?km.getBoundingClientRect():null;const right=marker?Math.max(12,innerWidth-marker.left+12):96;roadSlot.hidden=(!docked&&sheet?.dataset.state!=='collapsed')||innerWidth-right-left<60;roadSlot.style.left=left+'px';roadSlot.style.right=right+'px';roadSlot.style.bottom=docked?'calc(16px + env(safe-area-inset-bottom,0px))':'calc(120px + env(safe-area-inset-bottom,0px))';shell.style.setProperty('--quick-stop-bottom',roadSlot.style.bottom);}
  window.rahyarLayoutRoadSlot=layoutRoadSlot;window.addEventListener('resize',layoutRoadSlot);
  const speeds=node('aside','nav-speeds');speeds.setAttribute('aria-label','Speed information');const current=node('div','nav-current-speed','<span class="nav-speed-caption">LIMIT</span>');current.append($('hud-road-limit'));const upcoming=node('div','nav-upcoming-speed');upcoming.append($('hud-upcoming'));const actual=node('div','nav-actual-speed','<span class="nav-speed-caption">SPEED</span>');actual.append($('hud-car-speed'),$('hud-car-unit'));speeds.append(actual,current,upcoming);shell.append(speeds);
  const rail=node('nav','nav-map-controls');rail.setAttribute('aria-label','Map controls');const layersDialog=featureDialog('nav-layers-dialog','Map appearance');
  for(const id of ['map-theme-setting','map-satellite','map-traffic','map-dimension'])layersDialog.append($(id));const dataStatus=node('p','nav-road-data-status','Road data: waiting for mapped signals, junctions, cameras and kilometre markers. Coverage is incomplete.');dataStatus.id='nav-road-data-status';layersDialog.append(dataStatus);const audioMap=button('voice','Voice & alert sound',audioOpen);audioMap.append(document.createTextNode('Voice & alert sound'));layersDialog.append(audioMap);layersDialog.append(node('p','nav-truck-data-note','Verified truck-permitted road highlighting is unavailable: the current map data cannot confirm all vehicle restrictions. The green route uses truck costing, not a legal-access certification.'));
  for(const id of ['traffic-legend','route-type','map-status','map-render-status'])layersDialog.append($(id));
  const reportedStopsLabel=node('label','nav-display-field');
  const reportedStops=node('input');
  reportedStops.type='checkbox';reportedStops.id='edit-reported-truck-stops';
  reportedStopsLabel.hidden=!window.RahyarCloud?.isAdmin;
  reportedStopsLabel.append(reportedStops,document.createTextNode(' Show reported truck stops for editing'));
  reportedStops.onchange=()=>window.RahyarSharedPlaces?.setStopEditing(reportedStops.checked);
  layersDialog.append(reportedStopsLabel);
  const elevationControl=node('button','secondary','Elevation ahead');elevationControl.type='button';
  elevationControl.onclick=()=>{layersDialog.close();window.SeeLaneElevation?.open();};layersDialog.append(elevationControl);
  menuItem('settings','Settings & languages',()=>openAppDialog($('app-settings')));
  for(const [label,action] of [
   ['Add location',()=>window.RahyarSharedPlaces?.addLocation()],
   ['Voice & alert sound',audioOpen],
   ['Offline route & storage',()=>{offlineDialog.showModal();offlineDialog.querySelector('details').open=true;}],
   ['Beta invitations',()=>window.open('/beta.html','_blank','noopener')],
   ['Tester diagnostics',()=>window.RahyarJournal?.testerDiagnostics()]
  ]){
   const setting=node('button','secondary',label);setting.type='button';if(['Beta invitations','Tester diagnostics'].includes(label)){setting.hidden=true;const refresh=()=>{setting.hidden=!window.RahyarCloud?.isAdmin;};window.addEventListener('rahyar:account-role',refresh);refresh();}setting.onclick=()=>{closeAppDialog($('app-settings'));action();};
   $('settings-display-app').append(setting);
  }
  menuItem('report','Official alerts & carrier reviews',()=>{extraDialog.showModal();$('tools-menu').open=true;});
  menuItem('route','Update app',()=>window.rahyarUpgradeApp?.()).id='nav-update-app';
  menuItem('close','Exit',()=>window.rahyarExitApp?.());
  const colorLabel=node('label','nav-display-field','Route color');
  const routeColor=node('select');routeColor.setAttribute('aria-label','Route color');
  for(const [value,label] of [['green','Green'],['blue','Blue'],['lavender','Light purple'],['purple','Dark purple'],['orange','Orange'],['teal','Teal']])routeColor.append(new Option(label,value));
  routeColor.value=routeLineColor;colorLabel.append(routeColor);
  const widthLabel=node('label','nav-display-field','Route thickness');
  const width=node('input');width.type='range';width.min='4';width.max='16';width.value=String(routeLineWidth);
  widthLabel.append(width);routeColor.onchange=width.oninput=()=>setRouteLineStyle(routeColor.value,Number(width.value));
  const junctionLabel=node('label','nav-display-field','Show road junction markers');
  const junction=node('input');junction.type='checkbox';
  try{junction.checked=localStorage.getItem('rahyar.show-junctions')==='1';}catch{}
  window.rahyarShowJunctions=junction.checked;
  junction.onchange=()=>{window.rahyarShowJunctions=junction.checked;try{localStorage.setItem('rahyar.show-junctions',junction.checked?'1':'0');}catch{}window.rahyarRefreshJunctions?.();};
  junctionLabel.append(junction);layersDialog.append(colorLabel,widthLabel,junctionLabel);
  const voiceControl=button('voice','Navigation sound',()=>{cycleNavigationAudio();refreshAudioControl();});voiceControl.id='nav-audio-toggle';const dimension=button('cube','Switch 2D or 3D map',()=>{ $('map-dimension').click(); });dimension.id='nav-dimension-toggle';dimension.hidden=true;
  const nightToggle=button('moon','Night Map',()=>$('map-night').click());nightToggle.id='nav-night-map';
  const fitRoute=button('fit','Fit Route',()=>{$('fit').click();});fitRoute.id='nav-fit-route';
  const orientation=button('compass','Toggle heading up or north up',()=>$('focus-orientation').click());
  orientation.id='nav-map-orientation';
  orientation.innerHTML='<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="#102432" stroke="#c6d4de" stroke-width="1.5"/><g><path d="m16 3 5.5 13h-11z" fill="#ff505b"/><path d="m16 29 5.5-13h-11z" fill="#4bb8ff"/></g></svg>';
  const compassNeedle=orientation.querySelector('g');
  function syncCompass(){
   const rotation=navigationReady&&!watchlistPlace?-(navigationMap?.getBearing()||0):(map?.getBearing?.()||0);
   compassNeedle.setAttribute('transform','rotate('+rotation+' 16 16)');
   orientation.setAttribute('aria-label','Toggle heading up or north up. North bearing on screen '+Math.round((rotation+360)%360)+' degrees.');
  }
  for(const event of ['rotate','move','style.load'])navigationMap?.on(event,syncCompass);
  for(const event of ['rotate','move'])map?.on(event,syncCompass);
  syncCompass();
  rail.append(button('layers','Map layers',()=>layersDialog.showModal()),button('locate','Recenter on vehicle',()=>{recoverGpsOnRecenter();recenterOnVehicle();void window.RahyarNetworkGaps?.sample(true);void window.rahyarCheckForUpdate?.();}),nightToggle,orientation,fitRoute);
  const guestLocation=button('locate','Show my location',()=>{recoverGpsOnRecenter();recenterOnVehicle();void window.RahyarNetworkGaps?.sample(true);void window.rahyarCheckForUpdate?.();});
  guestLocation.id='nav-location-control';guestLocation.hidden=true;shell.append(guestLocation);
  const locationStatus=node('span','nav-location-status');locationStatus.id='nav-location-status';locationStatus.setAttribute('role','status');locationStatus.hidden=true;shell.append(locationStatus);
  const rightRail=node('nav','nav-right-controls');rightRail.setAttribute('aria-label','Navigation controls');rightRail.append(searchToggle,voiceControl);shell.append(rightRail);
  rightRail.append(...rail.children);rail.hidden=true;
  const report=$('report-open');report.innerHTML=icon('report');report.className='nav-icon nav-report';report.setAttribute('aria-label','Report road condition');rightRail.append(report);shell.append(rail);
  // Keep the attribution independent of controls that disappear while driving.
  const credits=node('details','nav-map-credits');
  credits.innerHTML='<summary aria-label="Map sources"><span aria-hidden="true">ⓘ</span></summary><div class="nav-credit-panel"></div>';
  shell.append(credits);
  const creditSummary=credits.querySelector('summary'),creditPanel=credits.querySelector('.nav-credit-panel');
  let creditSource='';
  function refreshCredits(){
   const sheet=$('nav-trip-sheet');
   const edge=Math.max(14,innerWidth<=600&&sheet?innerHeight-sheet.getBoundingClientRect().top+5:0);
   shell.style.setProperty('--nav-credit-bottom',Math.ceil(edge)+'px');
   if(!credits.open)return;
   const native=navigationReady&&!watchlistPlace?document.querySelector('.maplibregl-ctrl-attrib-inner'):map?.attributionControl?.getContainer();
   const source=native?.innerHTML||'';
   if(creditSource===source&&creditPanel.childNodes.length)return;
   creditSource=source;
   if(native&&source){creditPanel.replaceChildren(...Array.from(native.childNodes,child=>child.cloneNode(true)));}
   else{creditPanel.innerHTML='<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';}
  }
  credits.addEventListener('toggle',refreshCredits);
  shell.addEventListener('pointerdown',event=>{if(credits.open&&!credits.contains(event.target))credits.open=false;});
  credits.addEventListener('keydown',event=>{if(event.key==='Escape'&&credits.open){event.stopPropagation();credits.open=false;creditSummary.focus();}});
  window.addEventListener('pageshow',()=>{credits.open=false;});
  // A backdrop tap dismisses the top dialog without activating the map.
  let outsideDialog=null;
  const isOutside=(dialog,event)=>{
   const rect=dialog.getBoundingClientRect();
   return event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom;
  };
  document.addEventListener('pointerdown',event=>{
   const dialog=event.target;
   outsideDialog=dialog instanceof HTMLDialogElement&&dialog.open&&isOutside(dialog,event)?dialog:null;
  },true);
  document.addEventListener('click',event=>{
   const dialog=outsideDialog;outsideDialog=null;
   if(!dialog?.open||event.target!==dialog||!isOutside(dialog,event))return;
   event.preventDefault();event.stopImmediatePropagation();dialog.close();
  },true);
  const clock=node('button','nav-map-clock');
  clock.type='button';clock.id='nav-map-clock';
  if(phone)clock.hidden=true;
  else if(!tablet)clock.classList.add('nav-clock-viewport-dependent');
  let clockStyle=0;
  try{const saved=Number(localStorage.getItem('rahyar.clockStyle'));if(Number.isInteger(saved)&&saved>=0&&saved<5)clockStyle=saved;}catch{}
  function updateClock(){
   if(clock.hidden||clock.classList.contains('nav-controls-idle'))return;
   const zone=window.RahyarMapTimeZone?.(lastPos);
   const now=new Date(),options={hour:'numeric',minute:'2-digit'};
   if(clockStyle===2)options.second='2-digit';
   if(clockStyle===3)options.hourCycle='h23';
   if(zone)options.timeZone=zone;
   let shown;
   try{shown=new Intl.DateTimeFormat(undefined,options).format(now);}
   catch{delete options.timeZone;shown=new Intl.DateTimeFormat(undefined,options).format(now);}
   clock.textContent=shown;
   clock.dataset.style=String(clockStyle);
   clock.setAttribute('aria-label',shown+' · Change clock style');
  }
  clock.onclick=()=>{
   clockStyle=(clockStyle+1)%5;
   try{localStorage.setItem('rahyar.clockStyle',String(clockStyle));}catch{}
   updateClock();
  };
  shell.append(clock);updateClock();setInterval(updateClock,1000);
  const quickStops=node('div','nav-quick-truck-stops');
  quickStops.id='nav-quick-truck-stops';
  quickStops.setAttribute('role','group');
  quickStops.setAttribute('aria-label','Record a small truck stop');
  shell.append(quickStops);
  for(const [mode,label] of [['return','Opposite direction'],['forward','Your direction']]){
   const control=button('truck',label,()=>window.RahyarSharedPlaces?.quickReportStop(mode));
   control.dataset.direction=mode;
   control.innerHTML=window.RahyarSharedPlaces?.truckIcon(mode==='return'?180:0)||icon('truck');
   quickStops.append(control);
  }
  function refreshQuickStops(){
   quickStops.hidden=!window.RahyarCloud?.isAdmin;
   if(!quickStops.hidden&&window.RahyarSharedPlaces?.truckIcon){
    for(const control of quickStops.children)control.innerHTML=window.RahyarSharedPlaces.truckIcon(control.dataset.direction==='return'?180:0);
   }
  }
  window.addEventListener('rahyar:account-state',refreshQuickStops);
  window.addEventListener('rahyar:account-role',refreshQuickStops);
  refreshQuickStops();
  const idleControls=[header,rightRail,roadSlot,clock,quickStops];
  let railTimer;
  function revealControls(){
   const guest=window.rahyarMapFirst&&!window.RahyarCloud?.user;
   for(const element of idleControls){
    element.classList.remove('nav-controls-idle');
    element.inert=guest&&element!==header;
   }
   updateClock();clearTimeout(railTimer);
   railTimer=setTimeout(()=>{
    for(const element of idleControls){
     if(element===header&&watch===null&&!coords.length)continue;
     if(element.contains(document.activeElement))document.activeElement.blur();
     element.classList.add('nav-controls-idle');element.setAttribute('inert','');
    }
   },7000);
  }
  for(const event of ['pointerdown','pointerup','click','keydown','wheel']){
   shell.addEventListener(event,revealControls,{capture:true,passive:true});
  }
  revealControls();
  const reportArtwork={
   police:'<svg viewBox="300 104 360 360" aria-hidden="true"><image href="map-figures/report-officer.jpg" width="960" height="1280"/></svg>',
   construction:'<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#f58424" d="M5 25h22v5H5zm4 0 5-21h4l5 21z"/><path fill="white" d="M12 12h8l1 4H11zm-2 8h12l1 4H9z"/></svg>',
   closed:'<svg viewBox="0 0 32 32" aria-hidden="true"><path stroke="#fff" stroke-width="3" d="m8 17-3 12m19-12 3 12"/><rect x="2" y="8" width="28" height="12" rx="2" fill="#fff"/><path fill="#d5302e" d="M7 8h6l-6 12H2v-2zm11 0h6l-6 12h-6zm11 0h1v9l-1 3h-6z"/></svg>'
  };
  for(const el of document.querySelectorAll('[data-report]')){const kind=el.dataset.report;el.innerHTML=reportArtwork[kind]||icon(kind);el.setAttribute('aria-label',({police:'Police',closed:'Road closed',construction:'Construction',weigh:'Weigh station open or closed'})[kind]);el.title=el.getAttribute('aria-label');}
  const returnVehicle=button('locate','Return to vehicle',()=>recenterOnVehicle());
  returnVehicle.id='nav-return-to-vehicle';returnVehicle.hidden=true;
  returnVehicle.append(document.createTextNode('Return to vehicle'));shell.append(returnVehicle);
  function refreshAudioControl(){
   const mode=navigationWarningMuted?(spokenAlerts?'voice':'muted'):spokenAlerts?'all':'warnings';
   const label={all:'Voice and warnings on',warnings:'Warnings only',voice:'Voice only',muted:'Navigation sound muted'}[mode];
   voiceControl.dataset.mode=mode;voiceControl.title=label;voiceControl.setAttribute('aria-label',label);
  }
  const trip=node('section','nav-trip-sheet');trip.id='nav-trip-sheet';trip.setAttribute('aria-label','Trip details');
  const handle=node('button','nav-sheet-handle','<span></span>');handle.type='button';handle.id='nav-sheet-handle';handle.setAttribute('aria-label','Expand trip details');handle.setAttribute('aria-controls','nav-sheet-body');const collapse=button('chevron','Collapse trip panel',()=>sheet.setState('collapsed'));collapse.id='nav-sheet-close';trip.append(handle,collapse);
  const summary=node('div','nav-trip-overview','<div class="nav-trip-time"><strong id="nav-remaining-time">Ready to go</strong><span id="nav-trip-meta">Choose your next destination</span></div><button type="button" class="nav-trip-destination">'+icon('pin')+'<span id="nav-destination">The road ahead</span></button>');trip.append(summary);
  const weatherDialog=featureDialog('nav-weather-dialog','Live weather map');
  const weatherBadge=button('layers','Open live weather map',()=>{});
  weatherBadge.innerHTML='<span aria-hidden="true">⛅</span><span class="nav-weather-caption"></span><span class="nav-weather-degrees"></span>';
  weatherBadge.id='nav-weather-badge';weatherBadge.classList.add('nav-weather-badge');weatherBadge.hidden=true;
  const refreshWeather=setupNavigationWeather(weatherDialog,weatherBadge);
  const destination=summary.querySelector('.nav-trip-destination');
  destination.onclick=()=>{if(dest?.coord){sheet.setState('collapsed');previewRoutePoint(dest.coord,dest.name);}};
  const destinationInfo=node('div','nav-destination-info');
  destination.replaceWith(destinationInfo);destinationInfo.append(destination,weatherBadge);
  const connectionLight=node('span','nav-connectivity-light');
  connectionLight.setAttribute('role','img');
  destinationInfo.append(connectionLight);
  function updateConnectionLight(){
   const status=window.RahyarNetworkGaps?.reachable;
   connectionLight.dataset.connected=status===true?'yes':status===false?'no':'unknown';
   connectionLight.setAttribute('aria-label',status===true?'Rahyar connected':status===false?'Rahyar offline':'Checking Rahyar connection');
   const row=destinationInfo.getBoundingClientRect(),badge=weatherBadge.getBoundingClientRect(),sheetBox=trip.getBoundingClientRect();
   const gap=sheetBox.right-badge.right;
   connectionLight.hidden=weatherBadge.hidden||trip.dataset.state!=='collapsed'||gap<8;
   if(!connectionLight.hidden){
    connectionLight.style.left=(badge.right+gap/2-row.left)+'px';
    connectionLight.style.top=(badge.top+badge.height/2-row.top)+'px';
   }
  }
  window.addEventListener('rahyar:connection',updateConnectionLight);
  const stationNotice=$('station-warning-notice');
  stationNotice.classList.add('nav-station-warning');
  const roadside=node('div','nav-roadside-alerts');
  const brake=node('div','nav-station-warning nav-brake-warning','<strong>Brake Check</strong><span></span>');
  brake.id='brake-warning-notice';brake.hidden=true;brake.setAttribute('role','status');
  stationNotice.onclick=event=>{if(!event.target.closest('button,a,input,select'))dismissStationWarning();};
  brake.onclick=dismissBrakeWarning;
  roadside.append(stationNotice,brake);shell.append(roadside);
  const refreshRouteWeather=setupRouteWeatherWarning(roadside);
  const content=node('div','nav-sheet-body');content.id='nav-sheet-body';trip.append(content);content.append($('focus-trip-summary'));
  const full=node('div','nav-full-details');full.append(document.querySelector('.focus-watch'));full.append(document.querySelector('.region-panel'));full.append($('route-choices'));full.append($('route-stops'));const legacySummary=$('trip-summary-title').closest('section')||$('trip-summary-title').closest('.panel');if(legacySummary)full.append(legacySummary);if(!full.querySelector('#total'))full.append($('total').closest('section')||$('total').closest('.panel'));
  const roadData=document.querySelector('.focus-extra');if(roadData)full.append(roadData);full.append($('trip-actions'));content.append(full);shell.append(trip);
  const sheet={state:'collapsed',setState(state){this.state=state;trip.dataset.state=state;const h=shell.clientHeight||innerHeight;const height=state==='collapsed'?112:state==='half'?Math.min(h*.5,h-(h<550?200:300)):Math.max(160,h-(h<550?220:300));trip.style.height=height+'px';shell.dataset.sheet=state;collapse.hidden=state==='collapsed';handle.setAttribute('aria-expanded',String(state!=='collapsed'));handle.setAttribute('aria-label',state==='full'?'Collapse trip details':'Expand trip details');document.documentElement.style.setProperty('--nav-sheet-height',height+'px');navigationMap?.resize();map?.invalidateSize({pan:false});if(lastPos&&document.body.classList.contains('driving'))followCockpitPosition(lastPos);layoutRoadSlot();}};window.RahyarSheet=sheet;sheet.setState('collapsed');layoutRoadSlot();if(window.ResizeObserver){
   const sheetObserver=new ResizeObserver(layoutRoadSlot);sheetObserver.observe(trip);
   let viewportSize='';
   const viewportObserver=new ResizeObserver(()=>{
    const size=shell.clientWidth+'×'+shell.clientHeight;
    if(size===viewportSize)return;
    viewportSize=size;sheet.setState(sheet.state);
   });
   viewportObserver.observe(shell);
  }
  window.rahyarShowDestinationPreview=()=>{toggleSearch(false);sheet.setState('collapsed');};
  const states=['collapsed','half','full'];handle.onclick=()=>sheet.setState(states[(states.indexOf(sheet.state)+1)%3]);handle.onkeydown=e=>{if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();sheet.setState(e.key==='Home'?'collapsed':e.key==='End'?'full':states[Math.max(0,Math.min(2,states.indexOf(sheet.state)+(e.key==='ArrowUp'?1:-1)))]);}};
  let drag=null;handle.onpointerdown=e=>{drag={y:e.clientY,height:trip.getBoundingClientRect().height,moved:false};handle.setPointerCapture(e.pointerId);trip.classList.add('dragging');};handle.onpointermove=e=>{if(!drag)return;const dy=drag.y-e.clientY;if(Math.abs(dy)>5)drag.moved=true;const h=shell.clientHeight||innerHeight;trip.style.height=Math.max(112,Math.min(h-(h<550?220:300),drag.height+dy))+'px';};handle.onpointerup=e=>{if(!drag)return;const distance=drag.y-e.clientY,moved=drag.moved;drag=null;trip.classList.remove('dragging');if(moved){handle.onclick=null;sheet.setState(states[Math.max(0,Math.min(2,states.indexOf(sheet.state)+(distance>30?1:distance< -30?-1:0)))]);setTimeout(()=>handle.onclick=()=>sheet.setState(states[(states.indexOf(sheet.state)+1)%3]),0);}else sheet.setState(sheet.state);};summary.addEventListener('pointerdown',e=>{if(!e.target.closest('button'))handle.onpointerdown(e);});handle.onpointercancel=()=>{drag=null;trip.classList.remove('dragging');sheet.setState(sheet.state);};window.addEventListener('resize',()=>sheet.setState(sheet.state));
  for(const b of document.querySelectorAll('.vehicle-card')){const label=b.dataset.vehicle==='truck'?'Semi-truck':'Car';b.setAttribute('aria-label',label);b.title=label;b.innerHTML='<img class="vehicle-graphic" src="navigation-icons/'+(b.dataset.vehicle==='truck'?'truck':'car')+'-side-3d.svg" alt="">';}
  const endControl=button('close','End Trip',()=>{if(coords.length||watch!==null){endTrip();sheet.setState('collapsed');}});endControl.textContent='End Trip';endControl.id='nav-end-trip';endControl.classList.add('nav-end-trip');quick.append(tollLabel,endControl);
  const savedToggle=node('button','secondary','Saved addresses');savedToggle.type='button';
  savedToggle.onclick=()=>openSavePlace(null);
  searchPanel.querySelector('.nav-history-actions').append(savedToggle);
  const searchRow=searchPanel.querySelector('.searchrow');
  searchRow.before(quick);
  const searchField=node('div','nav-search-field');$('query').before(searchField);searchField.append($('query'));
  if($('destination-voice'))searchField.append($('destination-voice'));
  quick.children[0].classList.add('nav-home-shortcut');quick.children[1].classList.add('nav-work-shortcut');
  $('query').placeholder='Address or postal code';
  const status=node('div','nav-status');status.append($('message'));shell.append(status);
  const mapFallback=node('div','nav-map-fallback');mapFallback.hidden=true;
  const retryMap=button('layers','Retry 3D map',()=>$('map-dimension').click());
  retryMap.className='secondary';retryMap.textContent='Retry 3D map';
  mapFallback.append(document.createTextNode('2D map active · '),retryMap);shell.append(mapFallback);
  const oldHeader=document.querySelector('body > .wrap > header')||document.querySelector('body > header');if(oldHeader)oldHeader.hidden=true;
  const nightStyle=()=>{if(!navigationReady||!navigationNight||navigationSatellite)return;for(const layer of navigationMap.getStyle().layers){try{if(layer.type==='background')navigationMap.setPaintProperty(layer.id,'background-color','#122431');else if(layer.type==='fill'&&/water/.test(layer.id))navigationMap.setPaintProperty(layer.id,'fill-color','#0b1c2a');else if(layer.type==='line'&&/road|motorway|transport/.test(layer.id))navigationMap.setPaintProperty(layer.id,'line-color','#526778');else if(layer.type==='symbol'&&layer.layout?.['text-field']){navigationMap.setPaintProperty(layer.id,'text-color','#d3e0ea');navigationMap.setPaintProperty(layer.id,'text-halo-color','#122431');}}catch{}}};navigationMap?.on('style.load',nightStyle);if(navigationReady)nightStyle();
  searchPanel.hidden=true;
  const dismissSearch=event=>{
   if(!searchPanel.hidden&&!searchPanel.contains(event.target)&&!searchToggle.contains(event.target))toggleSearch(false);
  };
  shell.addEventListener('pointerdown',dismissSearch,{capture:true,passive:true});
  window.rahyarCloseDestinationSearch=()=>toggleSearch(false);
  searchPanel.addEventListener('keydown',event=>{if(event.key==='Escape'){toggleSearch(false);searchToggle.focus();}});

  let navigationWasActive=false;
  function refresh(){
   refreshCredits();
   const valid=coords.length>1&&routeLength>0,active=valid&&watch!==null;
   if(valid&&!document.body.classList.contains('driving'))startCockpitLayout();
   if(active&&!navigationWasActive){toggleSearch(false);sheet.setState(innerWidth<=600?'collapsed':'half');}navigationWasActive=active;
   shell.classList.toggle('nav-has-route',valid);endControl.disabled=!valid&&watch===null;fitRoute.disabled=!valid;nightToggle.setAttribute('aria-pressed',String(navigationNight));turn.hidden=!valid;destination.disabled=!dest?.coord;$('nav-destination').textContent=dest?.name||'The road ahead';
   if(valid&&(guidanceOffRoute||!$('retry-route').hidden)){
    $('nav-remaining-time').textContent=$('retry-route').hidden?'Recalculating':'Route unavailable';
    $('nav-trip-meta').textContent=$('retry-route').hidden?'Updating from current location':'Previous route shown · Retry route';
   }else if(valid){const seconds=Math.max(0,(timeAtDistance(routeLength)||0)-(timeAtDistance(progress)||0));const minutes=Math.ceil(seconds/60);$('nav-remaining-time').textContent=(minutes>=60?Math.floor(minutes/60)+' h ':'')+(minutes%60)+' min';const end={...dest,at:routeLength};$('nav-trip-meta').textContent=fa(roadDistance(routeLength-progress))+' '+distanceUnit()+' · Arrival '+arrivalLabel(arrivalFor(end),end).time;refreshFocusSummary(true);}else{$('nav-remaining-time').textContent=watch!==null?'Calculating route':dest?'Destination selected':'Ready to go';$('nav-trip-meta').textContent=watch!==null?'Waiting for your route':dest?'Confirm an address to navigate':'Search a destination or tap the map';}
   const selected=$('route-vehicle').value;
   if(vehicle.dataset.vehicle!==selected){
    vehicle.dataset.vehicle=selected;
    vehicle.innerHTML='<img class="vehicle-graphic" src="navigation-icons/'+(selected==='truck'?'truck':'car')+'-side-3d.svg" alt="">';
   }
   dimension.setAttribute('aria-pressed',String(navigationPitch));dimension.innerHTML='<span class="nav-dimension-label">'+(navigationPitch?'3D':'2D')+'</span>';
   if(vehicleDialog.open)vehicleStatus.textContent=vehiclePicker.disabled?'Pause the trip to change the vehicle.':'';
   const guest=window.rahyarMapFirst&&!window.RahyarCloud?.user;
   if(!guest)refreshWeather();
   updateConnectionLight();
   guestLocation.hidden=!guest;
   const stale=lastPos&&gpsTime&&Date.now()-gpsTime>25000;
   locationStatus.hidden=watch!==null||(!stale&&(lastPos||!$('gps-status').classList.contains('error')));
   if(!locationStatus.hidden)locationStatus.textContent=stale?'Last known location':$('gps-status').textContent;
   mapFallback.hidden=!navigationMap||!navigationFailed;
   enabled.checked=spokenAlerts;refreshAudioControl();current.title=$('hud-limit-source').textContent;current.classList.toggle('unknown',$('hud-road-limit').textContent==='—');actual.classList.toggle('over-limit',$('hud-car-ring').classList.contains('over-limit'));
   if(!routeSummary.hidden)refreshRoadSummary();
   const next=routeManeuvers.find(step=>step.at>=progress-12);
   const live=active&&!isDemo&&!guidanceOffRoute&&!routeBusy&&gpsTime&&Date.now()-gpsTime<=15000;
   routeRefresh.hidden=!live;
   turn.classList.toggle('nav-turn-interactive',!!live);
   refreshRouteWeather(live);
   window.RahyarBridgeWarnings?.update(live,roadside);
   junctionPreview.update(live?next:null,trip,live);
   if(previewStep<0)laneGuidance(live?next:null);
   turn.firstElementChild.querySelector('path').setAttribute('d',next?.direction==='right'?'M5 21V13a5 5 0 0 1 5-5h9m-5-5 5 5-5 5':next?.direction==='left'?'M19 21V13a5 5 0 0 0-5-5H5m5-5-5 5 5 5':paths.arrow);
   for(const d of [$('hud-upcoming'),...document.querySelectorAll('.nav-feature-dialog')])if(d.tagName==='DIALOG'&&d.open)d.classList.add('nav-open');
  }
  window.rahyarApplyLanguage?.();setInterval(()=>{refresh();layoutRoadSlot();},1000);refresh();setTimeout(()=>{navigationMap?.resize();map?.invalidateSize({pan:false});if(lastPos)recenterOnVehicle();},100);
 }
 const observer=new MutationObserver(()=>setup());observer.observe(document.body,{childList:true,subtree:true});setup();
})();
