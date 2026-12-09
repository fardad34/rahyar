'use strict';

const junctionScenes={
 'exit-right':{count:3,direction:'M92 91 Q83 77 89 64',paths:{2:'M92 91 Q83 77 89 64'}},
 'exit-left':{count:3,direction:'M47 90 Q38 74 26 63',paths:{0:'M19 96 Q23 77 17 65',1:'M70 94 Q47 75 31 65'}},
 fork:{count:4,direction:'M77 88 Q65 65 73 48',paths:{2:'M62 91 Q55 65 65 48',3:'M91 83 Q74 63 79 48'}},
 entrance:{count:3,direction:'M91 89 Q77 73 64 60',paths:{2:'M93 93 Q79 77 65 63'}},
 merge:{count:3,direction:'M89 89 Q77 73 64 60',paths:{2:'M94 93 Q79 76 65 62'}},
 cloverleaf:{count:3,direction:'M91 91 Q72 76 87 66',paths:{2:'M93 94 Q77 79 83 66'}},
 underpass:{count:2,direction:'M51 91 L50 63',paths:{0:'M27 96 L43 67',1:'M73 96 L57 67'}},
};
function junctionSceneKey(type,side,loop){
 if(type==='underpass')return type;
 if(type==='fork')return side?'fork':'';
 if(type==='off ramp')return loop?'cloverleaf':side?'exit-'+side:'';
 if(type==='on ramp'&&side)return 'entrance';
 if(type==='merge'&&side)return 'merge';
 return '';
}

// A directional stroke describes the branch taken by the active route. Lane
// strokes are separate and require a match to the mapped approach lanes.
function junctionStrokes(asset,lanes,mirrored){
 const confirmed=lanes?.length===asset.count?lanes.flatMap((lane,index)=>{
  const path=asset.paths[mirrored?asset.count-index-1:index];
  return lane.selected&&path?[path]:[];
 }):[];
 return {paths:confirmed.length?confirmed:[asset.direction],confirmed:confirmed.length>0};
}

function junctionSide(next,change){
 const direction=String(next.direction||next.speech?.modifier||'').toLowerCase();
 if(direction.includes('left'))return 'left';
 if(direction.includes('right'))return 'right';
 const instruction=String(next.instruction||'').toLowerCase();
 const spelled=instruction.match(/\b(?:on the |to the |keep |stay |bear |exit )(left|right)\b/);
 if(spelled)return spelled[1];
 return Math.abs(change)>=6?(change<0?'left':'right'):null;
}

function isLoopRamp(next,entryBearing){
 if(!Number.isFinite(entryBearing))return false;
 const end=Math.min(routeLength,next.at+480);
 let previous=entryBearing,turn=0;
 for(let at=next.at+30;at+18<=end;at+=25){
  const heading=bearingBetween(pointOnRoute(at-12),pointOnRoute(at+18));
  if(!Number.isFinite(heading))continue;
  turn+=((heading-previous+540)%360)-180;
  previous=heading;
  if(Math.abs(turn)>=145)return true;
 }
 return false;
}

function upcomingCoveredRoad(){
 const ways=typeof mappedCoveredWays==='undefined'?[]:mappedCoveredWays;
 if(!ways.length)return null;
 const start=Math.ceil((progress+20)/35)*35;
 for(let at=start;at<=Math.min(routeLength,progress+650);at+=35){
  const center=pointOnRoute(at),heading=bearingBetween(pointOnRoute(at-10),pointOnRoute(at+10));
  if(!Number.isFinite(heading)||!center)continue;
  if(ways.some(way=>way.geometry.slice(1).some((b,i)=>{
   const a=way.geometry[i],p=[a.lon,a.lat],q=[b.lon,b.lat];
   const bearing=bearingBetween(p,q);
   const angle=Math.abs(((bearing-heading+540)%360)-180);
   return Math.min(angle,180-angle)<=30&&roadLineMeasure({paths:[[p,q]]},center,false)?.off<10;
  })))return {at,speech:{type:'underpass'}};
 }
 return null;
}

function junctionManeuverType(next){
 const speech=next?.speech||{};
 let type=speech.type;
 if(type==='fork'&&speech.exit)return 'off ramp';
  if(!['off ramp','on ramp','merge','fork','underpass'].includes(type)){
   const instruction=next?.instruction||'';
   type=speech.exit||/\btake (?:the )?exit\b/i.test(instruction)?'off ramp':
    /\bmerge\b/i.test(instruction)?'merge':/\b(?:entrance|on)[ -]ramp\b/i.test(instruction)?'on ramp':null;
  }
 return type;
}

function junctionCardSize(gap,sheetWidth,viewportWidth,viewportHeight){
 const phonePortrait=viewportWidth<=600&&viewportHeight>viewportWidth;
 if(phonePortrait){
  const height=Math.max(0,Math.floor(Math.min(gap,viewportHeight*.30,viewportWidth*.66,260)));
  return {height,width:Math.floor(height*.67),crowded:false,visible:height>=120};
 }
 const crowded=gap<150;
 const height=crowded?180:Math.min(410,gap);
 return {height,width:Math.floor(Math.min(Math.max(154,sheetWidth),height*.67)),crowded,visible:true};
}

function createJunctionPreview(turn){
 const card=document.createElement('section');
 card.className='seelane-junction-preview';card.hidden=true;
 card.setAttribute('aria-label','Upcoming road maneuver');
 const sign=document.createElement('div');sign.className='seelane-junction-sign';
 const action=document.createElement('strong'),destination=document.createElement('span');
 sign.append(action,destination);
 const picture=document.createElement('div');picture.className='seelane-junction-art';
 const caption=document.createElement('span');caption.className='junction-scene-caption';
 const photo=document.createElement('img');photo.alt='';photo.hidden=true;
 const overlay=document.createElementNS('http://www.w3.org/2000/svg','svg');
 overlay.setAttribute('viewBox','0 0 100 100');overlay.setAttribute('preserveAspectRatio','none');overlay.setAttribute('aria-hidden','true');
 overlay.innerHTML='<defs><marker id="junction-photo-tip" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="2.5" markerHeight="2.5" orient="auto"><path d="M0 0L12 6L0 12Z" fill="#e62cf1"/></marker></defs>';
 const arrows=document.createElementNS(overlay.namespaceURI,'g');
 arrows.setAttribute('fill','none');arrows.setAttribute('stroke','#e62cf1');
 arrows.setAttribute('stroke-width','4.5');arrows.setAttribute('stroke-linecap','round');
 arrows.setAttribute('marker-end','url(#junction-photo-tip)');overlay.append(arrows);
 const simple=document.createElement('span');simple.className='junction-direction-symbol';simple.setAttribute('aria-hidden','true');
 const frame=document.createElement('div');frame.className='junction-photo-frame';frame.hidden=true;
 frame.append(photo,overlay);
 picture.append(frame,simple);
 card.append(picture,sign,caption);turn.append(card);
 let signature='', laneSignature='';
 photo.onerror=()=>{frame.hidden=true;simple.hidden=false;caption.textContent='Follow the maneuver arrow';};
 function update(next,tripSheet,live){
  if(live&&(!junctionManeuverType(next)||next.at-progress>1000))next=upcomingCoveredRoad();
  const speech=next?.speech||{},type=junctionManeuverType(next);
  if(!next||next.at-progress<0||next.at-progress>1000||!type){card.hidden=true;return;}
  const gap=Math.floor(tripSheet.getBoundingClientRect().top-turn.getBoundingClientRect().bottom)-18;
  const viewport=window.visualViewport;
  const size=junctionCardSize(gap,tripSheet.getBoundingClientRect().width,
   viewport?.width||window.innerWidth,viewport?.height||window.innerHeight);
  if(!size.visible){card.hidden=true;return;}
  card.classList.toggle('junction-inset',size.crowded);
  card.style.setProperty('--junction-height',size.height+'px');
  card.style.setProperty('--junction-width',size.width+'px');
  action.textContent=speech.exit?'EXIT '+speech.exit:({'off ramp':'Exit','on ramp':'Entrance ramp',merge:'Merge',fork:'Fork',underpass:'Underpass'})[type];
  destination.textContent=next.destinations||speech.road||'';
  const before=bearingBetween(pointOnRoute(next.at-70),pointOnRoute(next.at-15));
  const after=bearingBetween(pointOnRoute(next.at+20),pointOnRoute(next.at+90));
  const change=Number.isFinite(before)&&Number.isFinite(after)?((after-before+540)%360)-180:NaN;
  const side=junctionSide(next,change);
  const lanes=mappedLanesForManeuver(next);
  const loop=type==='off ramp'&&side==='right'&&isLoopRamp(next,before);
  const key=junctionSceneKey(type,side,loop),asset=junctionScenes[key];
  if(key!==signature){
   signature=key;
   frame.hidden=!asset;photo.hidden=!asset;
   if(asset)photo.src='junction-scenes/'+key+'.webp';
  }
  const mirrored=['on ramp','merge','fork'].includes(type)&&side==='left';
  frame.classList.toggle('junction-mirrored',mirrored);
  const guidance=asset?junctionStrokes(asset,lanes,mirrored):{paths:[],confirmed:false};
  arrows.setAttribute('stroke-dasharray',guidance.confirmed?'none':'7 2');
  const newLaneSignature=guidance.paths.join('|');
  if(newLaneSignature!==laneSignature){
   laneSignature=newLaneSignature;
   arrows.replaceChildren(...guidance.paths.map(d=>{
    const path=document.createElementNS(overlay.namespaceURI,'path');path.setAttribute('d',d);return path;
   }));
  }
  simple.hidden=!!asset&&!frame.hidden;
  simple.textContent=side==='left'?'↰':side==='right'?'↱':type==='underpass'?'↑':'';
  caption.textContent=asset&&!frame.hidden?(guidance.confirmed?'':'Route direction · lane unverified'):'Follow the maneuver arrow';
  caption.hidden=!caption.textContent;
  card.hidden=!asset&&!simple.textContent;
 }
 return {update};
}
