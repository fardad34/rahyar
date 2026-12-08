'use strict';
function setupNavigationWeather(dialog,badge){
 const layer=document.createElement('select');
 layer.setAttribute('aria-label','Weather layer');
 for(const [value,label] of [['radar','Live precipitation radar'],['rain','Rain and mixed precipitation forecast'],['snow','New snow forecast'],['clouds','Clouds'],['wind','Wind'],['temp','Temperature']])layer.append(new Option(label,value));
 const surface=document.createElement('div');
 surface.className='nav-weather-surface';
 const frame=document.createElement('iframe');
 frame.className='nav-weather-frame';frame.title='Windy weather forecast';
 const radarHost=document.createElement('div');
 radarHost.className='nav-weather-radar';
 const status=document.createElement('p');
 status.className='nav-weather-status';status.setAttribute('role','status');
 const full=document.createElement('button');
 full.type='button';full.className='secondary';full.textContent='Full screen';full.setAttribute('aria-pressed','false');
 full.onclick=()=>{
  const expanded=dialog.classList.toggle('nav-fullscreen-dialog');
  full.textContent=expanded?'Restore size':'Full screen';full.setAttribute('aria-pressed',String(expanded));
  requestAnimationFrame(()=>radar?.invalidateSize());
 };
 const locationButton=document.createElement('button');
 locationButton.type='button';locationButton.className='secondary';locationButton.textContent='My location';
 locationButton.onclick=()=>showLayer();
 const controls=document.createElement('div');controls.className='nav-weather-controls';controls.append(layer,full,locationButton);
 surface.append(radarHost,frame);dialog.append(controls,status,surface);
 let location=null,weatherOrigin=null,weather=null,checkedAt=0,revision=0,radar=null,gpsMarker=null,radarTiles=null;
 let radarFeed=null,radarAt=0;
 async function showLayer(){
  const request=++revision;
  if(!location)return;
  const [lon,lat]=location;
  const usingRadar=layer.value==='radar';
  frame.hidden=usingRadar;radarHost.hidden=!usingRadar;
  status.textContent=usingRadar?'Loading radar · blue pin marks your GPS position':{
   rain:'Rain and mixed precipitation · use the map legend for intensity and the point readout for type.',
   snow:'New snow forecast · snow depth uses a separate scale.',
   clouds:'Cloud cover forecast',wind:'Wind speed and direction forecast',temp:'Temperature forecast'
  }[layer.value];
  if(!usingRadar){
   const url=new URL('https://embed.windy.com/embed2.html');
   url.search=new URLSearchParams({lat,lon,zoom:7,overlay:layer.value,level:'surface',product:'ecmwf',marker:'true',detailLat:lat,detailLon:lon});
   frame.src=url.href;
   return;
  }
  frame.removeAttribute('src');
  if(!radar){
   radar=L.map(radarHost,{maxZoom:10});
   L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:10,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(radar);
  }
  const point=[lat,lon];
  radar.invalidateSize();radar.setView(point,7);
  if(!gpsMarker){
   gpsMarker=L.marker(point,{zIndexOffset:1000,icon:L.divIcon({className:'nav-weather-pin',html:'<span aria-hidden="true">●</span>',iconSize:[44,44],iconAnchor:[22,22]}),title:'Your GPS position',alt:'Your GPS position'}).addTo(radar);
  }else gpsMarker.setLatLng(point);
  try{
   if(!radarFeed||Date.now()-radarAt>300000){
    radarFeed=await getJSON('https://api.rainviewer.com/public/weather-maps.json',{},8000);
    radarAt=Date.now();
   }
   if(request!==revision)return;
   const latest=radarFeed.radar?.past?.at(-1);
   if(!latest||!/^\/v2\/radar\/[\w/-]+$/.test(latest.path)||radarFeed.host!=='https://tilecache.rainviewer.com')throw Error('Radar unavailable');
   radarTiles?.remove();
   radarTiles=L.tileLayer(radarFeed.host+latest.path+'/256/{z}/{x}/{y}/2/1_1.png',{maxNativeZoom:7,opacity:.65,attribution:'Radar © <a href="https://www.rainviewer.com/">RainViewer</a>'}).addTo(radar);
   radarTiles.on('tileerror',()=>{if(request===revision)status.textContent='Some radar tiles could not load. Try a forecast layer.';});
   status.textContent=(Number.isFinite(weather?.code)?'At your location: '+weatherCondition(weather.code)[0]+' · ':'')+'Radar '+new Date(latest.time*1000).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})+' · intensity varies by color · select New snow for snow depth.';
  }catch{if(request===revision)status.textContent='Radar unavailable here. Try the rain or snow forecast layer.';}
 }
 layer.onchange=showLayer;
 badge.onclick=e=>{e.stopPropagation();if(location){dialog.showModal();showLayer();}};
 dialog.addEventListener('close',()=>{revision++;frame.removeAttribute('src');});
 function render(){
  badge.hidden=!location;
  if(!location)return;
  const city=focusRows.find(row=>row.weather.parentNode?.classList.contains('focus-city'))?.city;
  const arrival=city&&arrivalFor(city);
  const forecast=arrival&&forecastAt(forecastCache.get(forecastKey(city))?.data,arrival);
  if(city&&arrival)ensureWeather(city,arrival);
  const hasCityForecast=Number.isFinite(forecast?.temp);
  const place=hasCityForecast?city.en||city.name:weather?.name||(Number.isFinite(weather?.temp)?'Your location':city?.en||city?.name||currentRegion?.name||'Your location');
  const temp=hasCityForecast?forecast.temp:weather?.temp;
  const degrees=Number.isFinite(temp)?formatTemperature(temp):'—';
  badge.querySelector('.nav-weather-caption').textContent=place;
  badge.querySelector('.nav-weather-degrees').textContent=degrees;
  badge.title=place+' · '+degrees;
  badge.setAttribute('aria-label','Open live weather map · '+place+' '+degrees);
  locationButton.title='Center on your GPS position';
 }
 async function refresh(){
  if(!lastPos||isDemo){location=null;weather=null;render();return;}
  const changed=!weatherOrigin||hav(weatherOrigin,lastPos)>5000;
  location=lastPos;
  if(dialog.open&&layer.value==='radar'&&gpsMarker&&gpsMarker.getLatLng().distanceTo([location[1],location[0]])>15)gpsMarker.setLatLng([location[1],location[0]]);
  if(!changed&&Date.now()-checkedAt<600000){render();return;}
  const point=[...lastPos];weatherOrigin=point;checkedAt=Date.now();if(changed)weather=null;render();
  const params=new URLSearchParams({latitude:point[1],longitude:point[0],timezone:'auto',current:'temperature_2m,weather_code'});
  const [place,forecast]=await Promise.allSettled([
   findMapPinAddress(point),
   getJSON('https://api.open-meteo.com/v1/forecast?'+params,{},8000).catch(()=>{
    const fallback=new URLSearchParams({lat:point[1].toFixed(2),lon:point[0].toFixed(2),current:'1'});
    return requestWeatherFallback(fallback);
   })
  ]);
  if(weatherOrigin!==point||!location)return;
  const now=forecast.value?.current;
  if(!Number.isFinite(now?.temperature_2m))checkedAt=Date.now()-480000;
  const nearby=[...known,...cityTargets].reduce((best,city)=>{
   const distance=hav(point,city.coord);
   return distance<(best?.distance??25000)?{city,distance}:best;
  },null);
  weather={zone:forecast.value?.timezone,name:place.value?.locality||nearby?.city.name,temp:now?.temperature_2m,code:now?.weather_code};
  render();
 }
 window.RahyarMapTimeZone=point=>point&&weatherOrigin&&hav(point,weatherOrigin)<25000?weather?.zone:undefined;
 return refresh;
}

// Sample the active route and evaluate the forecast at the projected arrival time.
function routeWeatherRisk(code){
 if([56,57,66,67].includes(code))return 'ice';
 if([71,73,75,77,85,86].includes(code))return 'snow';
 if([45,48].includes(code))return 'fog';
 if([95,96,99].includes(code))return 'storm';
 if([65,82].includes(code))return 'heavyRain';
 if([61,63,80,81].includes(code))return 'rain';
 return null;
}

function setupRouteWeatherWarning(host){
 const card=document.createElement('button');
 card.type='button';card.className='nav-station-warning nav-route-weather-warning';
 card.hidden=true;
 const title=document.createElement('strong'),detail=document.createElement('span');
 card.append(title,detail);host.append(card);
 const descriptions={
  ice:['Freezing rain ahead','خطر یخ‌زدگی در مسیر'],
  snow:['Snow ahead','بارش برف در مسیر'],
  fog:['Fog ahead','مه در مسیر'],
  storm:['Thunderstorm ahead','رعدوبرق در مسیر'],
  heavyRain:['Heavy rain ahead','باران شدید در مسیر'],
  rain:['Rain ahead','بارش باران در مسیر']
 };
 let revision=-1,windowStart=-1,locations=[],lastSpoken=null,currentStage=null,dismissed=null;
 card.onclick=()=>{dismissed=currentStage;card.hidden=true;};
 card.title='Dismiss this weather alert';
 return function update(live){
  if(!live||!coords.length||routeLength<=progress){card.hidden=true;return;}
  const step=5000,lookahead=50000,start=Math.floor(progress/step)*step;
  if(revision!==routeRevision||windowStart!==start){
   if(revision!==routeRevision){lastSpoken=null;dismissed=null;}
   revision=routeRevision;windowStart=start;locations=[];
   for(let at=start+step;at<routeLength&&at<=start+lookahead;at+=step)locations.push({at,coord:pointOnRoute(at)});
   if(routeLength<=start+lookahead)locations.push({at:routeLength,coord:pointOnRoute(routeLength)});
  }
  let warning=null;
  for(const location of locations){
   const remaining=location.at-progress;
   if(remaining<=0||remaining>lookahead)continue;
   const eta=arrivalFor(location);
   if(!eta)continue;
   ensureWeather(location,eta);
   const cached=forecastCache.get(forecastKey(location));
   if(cached?.status!=='ready'||Date.now()-cached.fetchedAt>3600000)continue;
   const forecast=forecastAt(cached.data,eta),risk=routeWeatherRisk(forecast?.code);
   if(risk&&!warning)warning={risk,remaining,at:location.at};
  }
  if(!warning){card.hidden=true;currentStage=null;return;}
  const stage=warning.remaining<=10000?10:warning.remaining<=30000?30:50;
  currentStage={risk:warning.risk,at:warning.at,stage};
  if(dismissed?.stage===stage&&dismissed.risk===warning.risk&&Math.abs(dismissed.at-warning.at)<=25000){card.hidden=true;return;}
  const metric=!usesMiles(currentCountry);
  const distance=Math.max(1,Math.round(warning.remaining/(metric?1000:1609.344)));
  const fa=alertLanguage==='fa';
  const headline=descriptions[warning.risk][fa?1:0];
  const range=fa?'حدود '+distance+' '+(metric?'کیلومتر':'مایل')+' جلوتر': 'About '+distance+' '+(metric?'km':'mi')+' ahead';
  const source=fa?(warning.risk==='ice'?'پیش‌بینی Open-Meteo · وضعیت سطح جاده تأیید نشده':'پیش‌بینی Open-Meteo'):
   (warning.risk==='ice'?'Open-Meteo forecast · road surface unverified':'Open-Meteo forecast');
  if(title.textContent!==headline)title.textContent=headline;
  if(detail.textContent!==range+' · '+source)detail.textContent=range+' · '+source;
  card.hidden=false;
  const sameStretch=lastSpoken?.risk===warning.risk&&Math.abs(lastSpoken.at-warning.at)<=25000;
  const spokenAlready=sameStretch&&lastSpoken.stage<=stage;
  const supportedVoice=alertLanguage==='en'||fa&&navigationVoiceName!=='rahyar-persian-basic'&&navigationVoices().length;
  if(!spokenAlready&&supportedVoice&&!activeNavigationUtterance&&speakNavigationText(headline+'. '+range+'.')){
   lastSpoken={risk:warning.risk,at:warning.at,stage};
  }
 };
}
