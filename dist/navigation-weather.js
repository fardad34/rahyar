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
