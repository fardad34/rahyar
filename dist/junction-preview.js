'use strict';

function createJunctionPreview(turn){
 const images=new Map();
 const readToken=()=>{try{return localStorage.getItem('rahyar.mapillaryToken')||'';}catch{return '';}};
 const setup=document.createElement('details');setup.className='settings-section';
 setup.innerHTML='<summary>Junction photography</summary><label>Mapillary public client token <input type="password" autocomplete="off" spellcheck="false"></label><button type="button" class="secondary">Save photo settings</button><p role="status"></p>';
 setup.querySelector('button').onclick=()=>{
  const field=setup.querySelector('input');
  try{
   const token=field.value.trim();
   if(token)localStorage.setItem('rahyar.mapillaryToken',token);else localStorage.removeItem('rahyar.mapillaryToken');
   images.clear();field.value='';setup.querySelector('p').textContent=token?'Junction photos enabled where coverage matches the approach.':'Junction photos disabled.';
  }catch{setup.querySelector('p').textContent='Photo settings could not be saved.';}
 };
 $('app-settings').append(setup);
 async function loadPhoto(next,key,token){
  try{
   const approach=pointOnRoute(next.at-50);
   const bearing=bearingBetween(pointOnRoute(next.at-70),pointOnRoute(next.at-30));
   if(!Number.isFinite(bearing))return;
   const [lon,lat]=approach,x=.0012/Math.max(.3,Math.cos(lat*Math.PI/180));
   const params=new URLSearchParams({access_token:token,bbox:[lon-x,lat-.0012,lon+x,lat+.0012].join(','),
    fields:'id,computed_geometry,computed_compass_angle,thumb_1024_url,creator,is_pano',limit:'40'});
   const response=await getJSON('https://graph.mapillary.com/images?'+params,{},5500);
   let best=null;
   for(const photo of response.data||[]){
    const coord=photo.computed_geometry?.coordinates,angle=photo.computed_compass_angle;
    if(!coord?.every(Number.isFinite)||!Number.isFinite(angle)||photo.is_pano||!/^\d+$/.test(photo.id))continue;
    const url=new URL(photo.thumb_1024_url||'https://invalid.test');
    if(url.protocol!=='https:'||!/(^|\.)(fbcdn\.net|mapillary\.com)$/.test(url.hostname))continue;
    const direction=Math.abs(((angle-bearing+540)%360)-180);
    const matched=project(coord),distance=next.at-matched.along;
    if(direction>28||matched.off>16||distance<12||distance>110)continue;
    const score=matched.off+direction+Math.abs(distance-50)/2;
    if(score<(best?.score??Infinity))best={score,url:url.href,id:photo.id,credit:photo.creator?.username||'Mapillary contributor'};
   }
   if(best&&images.has(key))images.set(key,best);
  }catch{}
 }
 const card=document.createElement('section');
 card.className='seelane-junction-preview';card.hidden=true;
 card.setAttribute('aria-label','Upcoming junction illustration');

 const sign=document.createElement('div');sign.className='seelane-junction-sign';
 const action=document.createElement('strong'),destination=document.createElement('span');
 const credit=document.createElement('a');credit.className='junction-image-credit';
 credit.target='_blank';credit.rel='noopener noreferrer';sign.append(action,destination);
 card.append(credit);
 const picture=document.createElement('div');picture.className='seelane-junction-art';
 card.append(sign,picture);turn.append(card);

 function update(next,tripSheet){
  const token=readToken();
  const type=next?.speech?.type;
  if(!token||!next||next.at-progress>650||!['off ramp','on ramp','merge','fork'].includes(type)){card.hidden=true;return;}
  const key=routeRevision+':'+Math.round(next.at);
  if(!images.has(key)){
   if(images.size>=24)images.delete(images.keys().next().value);
   images.set(key,null);void loadPhoto(next,key,token);
  }
  const photo=images.get(key);
  if(!photo?.url){card.hidden=true;return;}
  const gap=Math.floor(tripSheet.getBoundingClientRect().top-turn.getBoundingClientRect().bottom)-18;
  if(gap<100){card.hidden=true;return;}
  const height=Math.min(432,gap);
  card.style.setProperty('--junction-height',height+'px');
  card.style.setProperty('--junction-width',Math.floor(Math.min(tripSheet.getBoundingClientRect().width,height*.94))+'px');
  action.textContent=next.speech?.exit?'EXIT '+next.speech.exit:'Junction';
  destination.textContent=next.destinations||next.speech?.road||'';
  let image=picture.querySelector('img');
  if(!image){image=document.createElement('img');image.alt='Roadway approaching the junction';picture.append(image);}
  if(image.src!==photo.url)image.src=photo.url;
  credit.textContent=photo.credit+' / Mapillary · CC BY-SA';
  credit.href='https://www.mapillary.com/app/?pKey='+photo.id;
  card.hidden=false;
 }
 return {update};
}
