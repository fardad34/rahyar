'use strict';

function junctionScene(type,side,lanes,turnAngle){
 const leaves=type==='off ramp'||type==='fork';
 const mirrored=side==='left';
 const flip=mirrored?'translate(360 0) scale(-1 1)':'';
 const hasBranch=type!=='straight';
 const branch=leaves
  ?'M273 360 Q268 212 211 120 L205 109 Q248 148 360 244 L360 360Z'
  :'M360 286 Q282 183 215 121 L204 108 Q244 174 267 360 L360 360Z';
 const branchLine=leaves?'M271 360 Q265 208 211 120':'M360 286 Q279 184 213 120';
 const rampExit=Math.min(305,Math.max(226,Math.round(221+turnAngle)));
 const road='M-70 360L155 114Q180 103 205 114L430 360Z';
 const laneCount=lanes?.length;
 const laneHighlights=lanes?.map(({selected},index)=>{
  if(!selected)return '';
  const left=index/laneCount,right=(index+1)/laneCount;
  return '<path d="M'+(10+340*left)+' 356L'+(127+106*left)+' 165L'+(127+106*right)+' 165L'+(10+340*right)+' 356Z"/>';
 }).join('')||'';
 const laneMarkings=laneCount?lanes.slice(1).map((_,index)=>{
  const ratio=(index+1)/laneCount;
  return '<path d="M'+(10+ratio*340)+' 360L'+(156+ratio*48)+' 114"/>';
 }).join(''):'';
 const arrow=leaves
  ?'M263 331Q263 225 '+rampExit+' 167'
  :type==='on ramp'?'M288 331Q265 241 198 167':'M186 331Q180 247 180 155';
 return `<svg viewBox="0 0 360 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
 <defs>
  <linearGradient id="junction-sky" x2="0" y2="1"><stop stop-color="#518fba"/><stop offset="1" stop-color="#d2e8e8"/></linearGradient>
  <linearGradient id="junction-land" x2="0" y2="1"><stop stop-color="#84946b"/><stop offset="1" stop-color="#45593d"/></linearGradient>
  <linearGradient id="junction-pavement" x2="0" y2="1"><stop stop-color="#777b7b"/><stop offset="1" stop-color="#343b41"/></linearGradient>
  <marker id="junction-arrow-tip" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="2.4" markerHeight="2.4" orient="auto-start-reverse"><path d="M0 0L12 6L0 12L3.5 6Z" fill="#f787ff"/></marker>
 </defs>
 <path fill="url(#junction-sky)" d="M0 0h360v360H0z"/>
 <path fill="#69805d" d="M0 112L27 96 42 100 63 81 92 96 115 88 150 106 162 102 176 109 201 101 228 95 262 105 293 81 324 97 360 90V360H0z"/>
 <path fill="url(#junction-land)" d="M0 117Q73 100 157 116H205Q298 99 360 116V360H0z"/>
 <path fill="url(#junction-pavement)" stroke="#e7e6dc" stroke-width="2" d="${road}"/>
 <g transform="${flip}">
  ${hasBranch?`<path fill="url(#junction-pavement)" stroke="#e7e6dc" stroke-width="2" d="${branch}"/><path fill="none" stroke="#cfd3cc" stroke-width="4" d="${branchLine}"/>`:''}
  <path fill="none" stroke="#928d7d" stroke-width="2" d="M-18 210L85 145 149 117"/>
 </g>
 <g fill="#f787ff" opacity=".28">${laneHighlights}</g>
 <g fill="none" stroke="#efeee6" stroke-width="2.5" stroke-dasharray="18 15">${laneMarkings}</g>
 <g transform="${flip}" fill="none" stroke-linecap="round">
  <path stroke="#36233b" stroke-width="20" opacity=".78" d="${arrow}"/>
  <path stroke="#f787ff" stroke-width="12" marker-end="url(#junction-arrow-tip)" d="${arrow}"/>
 </g>
 </svg>`;
}

function createJunctionPreview(turn){
 const card=document.createElement('section');
 card.className='seelane-junction-preview';card.hidden=true;
 card.setAttribute('aria-label','Illustrated junction guidance');
 const sign=document.createElement('div');sign.className='seelane-junction-sign';
 const action=document.createElement('strong'),destination=document.createElement('span');
 sign.append(action,destination);
 const picture=document.createElement('div');picture.className='seelane-junction-art';
 const caption=document.createElement('span');caption.className='junction-scene-caption';
 caption.textContent='Illustrated guidance';
 card.append(sign,picture,caption);turn.append(card);
 let signature='';
 function update(next,tripSheet){
  const type=next?.speech?.type;
  if(!next||next.at-progress<0||next.at-progress>650||!['off ramp','on ramp','merge','fork'].includes(type)){card.hidden=true;return;}
  const gap=Math.floor(tripSheet.getBoundingClientRect().top-turn.getBoundingClientRect().bottom)-18;
  if(gap<120){card.hidden=true;return;}
  const height=Math.min(432,gap);
  card.style.setProperty('--junction-height',height+'px');
  card.style.setProperty('--junction-width',Math.floor(Math.min(tripSheet.getBoundingClientRect().width,height*.76))+'px');
  action.textContent=next.speech.exit?'EXIT '+next.speech.exit:({'off ramp':'Exit','on ramp':'Entrance ramp',merge:'Merge',fork:'Fork'})[type];
  destination.textContent=next.destinations||next.speech.road||'';
  const direction=next.direction||next.speech.modifier||'';
  const before=bearingBetween(pointOnRoute(next.at-70),pointOnRoute(next.at-15));
  const after=bearingBetween(pointOnRoute(next.at+20),pointOnRoute(next.at+90));
  const change=Number.isFinite(before)&&Number.isFinite(after)?((after-before+540)%360)-180:NaN;
  const side=direction.includes('left')?'left':direction.includes('right')?'right':Math.abs(change)>=10?(change<0?'left':'right'):null;
  const lanes=mappedLanesForManeuver(next);
  const turnAngle=Number.isFinite(change)?Math.abs(change):20;
  const key=JSON.stringify([type,side,lanes?.length,turnAngle]);
  if(key!==signature){signature=key;picture.innerHTML=junctionScene(side?type:'straight',side,lanes,turnAngle);}
  caption.textContent=lanes?'Illustrated guidance':'Illustrated guidance · lane data unavailable';
  card.hidden=false;
 }
 return {update};
}
