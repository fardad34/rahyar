'use strict';

const junctionPhotos={
 'exit-right':{file:'I-25_southbound_at_Big_I.jpg',author:'Ken Lund',license:'CC BY-SA 2.0',lanes:4,index:3,arrow:'M97 84 Q81 54 67 32'},
 'exit-left':{file:'I-64_West_-_Exit_81_for_I-75_Next_Left_(44519928524).jpg',author:'formulanone',license:'CC BY-SA 2.0',lanes:3,index:0,arrow:'M13 89 Q21 56 30 40'},
 entrance:{file:'Cars_about_to_merge_in_I-70,_KOMUnews.jpg',author:'KOMUnews',license:'CC BY 2.0'},
 'merge-right':{file:'I-496_EB_at_US_127_merge.jpg',author:'Imzadi1979',license:'CC BY-SA 3.0',lanes:3,index:0,option:'merge_to_right',arrow:'M24 90 Q33 61 49 42'},
 'merge-left':{file:'US_422_WB_Ben_Franklin_Highway_merge_from_Pottstown_Expressway.JPG',author:'Dough4872',license:'Public domain'},
 underpass:{file:'Belfieldexpressway.jpg',author:'Snickerdo',license:'Public domain'},
};

function junctionPhotoKey(type,side){
 if(type==='underpass')return type;
 if((type==='off ramp'||type==='fork')&&side)return 'exit-'+side;
 if(type==='on ramp')return 'entrance';
 if(type==='merge'&&side)return 'merge-'+side;
 return '';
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
  if(!['off ramp','on ramp','merge','fork','underpass'].includes(type)){
   const instruction=next?.instruction||'';
   type=speech.exit||/\btake (?:the )?exit\b/i.test(instruction)?'off ramp':
    /\bmerge\b/i.test(instruction)?'merge':/\b(?:entrance|on)[ -]ramp\b/i.test(instruction)?'on ramp':null;
  }
 return type;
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
 overlay.innerHTML='<defs><marker id="junction-photo-tip" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="3" markerHeight="3" orient="auto"><path d="M0 0L12 6L0 12Z" fill="#dc64ff"/></marker></defs><path fill="none" stroke="#dc64ff" stroke-width="3" stroke-linecap="round" marker-end="url(#junction-photo-tip)"/>';
 const line=overlay.lastElementChild;
 const simple=document.createElement('span');simple.className='junction-direction-symbol';simple.setAttribute('aria-hidden','true');
 const credit=document.createElement('a');credit.className='junction-photo-credit';credit.target='_blank';credit.rel='noopener noreferrer';credit.hidden=true;
 const frame=document.createElement('div');frame.className='junction-photo-frame';frame.hidden=true;
 frame.append(photo,overlay);
 picture.append(frame,simple);
 card.append(sign,picture,caption,credit);turn.append(card);
 let signature='';
 photo.onerror=()=>{frame.hidden=true;simple.hidden=false;credit.hidden=true;caption.textContent='Follow the maneuver arrow';};
 function update(next,tripSheet,live){
  if(live&&(!junctionManeuverType(next)||next.at-progress>1000))next=upcomingCoveredRoad();
  const speech=next?.speech||{},type=junctionManeuverType(next);
  if(!next||next.at-progress<0||next.at-progress>1000||!type){card.hidden=true;return;}
  const gap=Math.floor(tripSheet.getBoundingClientRect().top-turn.getBoundingClientRect().bottom)-18;
  const crowded=gap<150;
  card.classList.toggle('junction-inset',crowded);
  const height=crowded?180:Math.min(400,gap);
  card.style.setProperty('--junction-height',height+'px');
  card.style.setProperty('--junction-width',Math.floor(Math.min(Math.max(154,tripSheet.getBoundingClientRect().width),height*.9))+'px');
  action.textContent=speech.exit?'EXIT '+speech.exit:({'off ramp':'Exit','on ramp':'Entrance ramp',merge:'Merge',fork:'Fork',underpass:'Underpass'})[type];
  destination.textContent=next.destinations||speech.road||'';
  const direction=next.direction||speech.modifier||'';
  const before=bearingBetween(pointOnRoute(next.at-70),pointOnRoute(next.at-15));
  const after=bearingBetween(pointOnRoute(next.at+20),pointOnRoute(next.at+90));
  const change=Number.isFinite(before)&&Number.isFinite(after)?((after-before+540)%360)-180:NaN;
  const side=direction.includes('left')?'left':direction.includes('right')?'right':Math.abs(change)>=10?(change<0?'left':'right'):null;
  const lanes=mappedLanesForManeuver(next);
  const key=junctionPhotoKey(type,side),asset=junctionPhotos[key];
  if(key!==signature){
   signature=key;
   frame.hidden=!asset;photo.hidden=!asset;credit.hidden=!asset;
   if(asset){
    photo.src='junction-photos/'+key+'.webp';
    credit.href='https://commons.wikimedia.org/wiki/File:'+asset.file;
    credit.textContent=asset.author+' · '+asset.license+' · cropped';
   }
  }
  const lane=lanes?.[asset?.index];
  const showLane=!!(asset?.arrow&&lanes?.length===asset.lanes&&lane?.selected&&
   (!asset.option||lane.options?.includes(asset.option)));
  if(showLane)line.setAttribute('d',asset.arrow);else line.removeAttribute('d');
  simple.hidden=!!asset&&!frame.hidden;
  simple.textContent=side==='left'?'↰':side==='right'?'↱':'↑';
  caption.textContent=asset&&!frame.hidden?'Example photo'+(showLane?' · mapped lane':''):lanes?'See mapped lanes above':'Follow the maneuver arrow';
  card.hidden=false;
 }
 return {update};
}
