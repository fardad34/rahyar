'use strict';

function mappedLanesForManeuver(next){
 const direction=next.direction||next.speech?.modifier;
 if(!['left','right','straight','slight left','slight right'].includes(direction))return null;
 const sense=direction.includes('left')?'left':direction.includes('right')?'right':'through';
 const approaches=[30,60,100].filter(back=>next.at>back);
 for(const back of approaches){
  const at=next.at-back,center=pointOnRoute(at),heading=bearingBetween(pointOnRoute(at-10),pointOnRoute(at+10));
  if(!Number.isFinite(heading))continue;
  let best=null;
  for(const way of mappedLaneWays){
   const tags=way.tags||{};
   for(let i=1;i<way.geometry.length;i++){
    const a=way.geometry[i-1],b=way.geometry[i],p=[a.lon,a.lat],q=[b.lon,b.lat];
    const bearing=bearingBetween(p,q);
    if(!Number.isFinite(bearing))continue;
    const angle=Math.abs(((bearing-heading+540)%360)-180);
    if(angle>35&&angle<145)continue;
    const suffix=angle<=35?'forward':'backward';
    const value=tags['turn:lanes:'+suffix]||
     (tags.oneway==='yes'&&suffix==='forward'||tags.oneway==='-1'&&suffix==='backward'?tags['turn:lanes']:null);
    if(!value)continue;
    const match=roadLineMeasure({paths:[[p,q]]},center,false);
    if(match&&match.off<Math.min(18,best?.off??Infinity))best={off:match.off,value};
   }
  }
  if(!best)continue;
  const lanes=best.value.split('|').map(value=>value.split(';'));
  if(lanes.length<2||lanes.length>10)continue;
  const merging=['merge','on ramp'].includes(next.speech?.type);
  const permitted=lane=>lane.some(value=>sense==='through'?value==='through':
   value===sense||value==='slight_'+sense||value==='sharp_'+sense||(merging&&value==='merge_to_'+sense));
  if(!lanes.some(permitted))continue;
  return lanes.map(lane=>({options:lane,selected:permitted(lane)}));
 }
 return null;
}

function createLaneGuidance(turn){
 const bar=document.createElement('div');bar.className='nav-lane-guidance';bar.hidden=true;
 bar.setAttribute('aria-label','Mapped lanes for the next maneuver');
 turn.append(bar);
 let key='';
 const arrows={left:'↰',slight_left:'↖',sharp_left:'↰',through:'↑',right:'↱',slight_right:'↗',sharp_right:'↱',merge_to_left:'↖',merge_to_right:'↗',reverse:'↶'};
 return (next,preview=false)=>{
  if(!next||(!preview&&next.at-progress>1000)){bar.hidden=true;return;}
  const lanes=mappedLanesForManeuver(next);
  bar.hidden=!lanes;
  if(!lanes)return;
  const signature=JSON.stringify(lanes);
  if(signature===key)return;key=signature;
  bar.replaceChildren(...lanes.map(({options,selected})=>{
   const cell=document.createElement('span');
   cell.classList.toggle('recommended',selected);
   cell.textContent=options.map(value=>arrows[value]).filter(Boolean).join('')||'·';
   if(selected)cell.setAttribute('aria-label','Applicable lane '+cell.textContent);
   return cell;
  }));
 };
}
