'use strict';

module.exports=async(req,res)=>{
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'Use GET'});}
 const params=new URL(req.url,'http://localhost').searchParams;
 const lat=params.get('lat'),lon=params.get('lon');
 const latitude=Number(lat),longitude=Number(lon);
 if(!lat?.trim()||!lon?.trim()||!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180){
  return res.status(400).json({error:'Invalid weather location'});
 }
 const query=new URLSearchParams({latitude:latitude.toFixed(2),longitude:longitude.toFixed(2),timezone:'auto',timeformat:'unixtime'});
 if(params.get('current')==='1')query.set('current','temperature_2m,weather_code');
 else{
  query.set('hourly','temperature_2m,weather_code,is_day');
  query.set('forecast_days','7');
 }
 try{
  const response=await fetch('https://api.open-meteo.com/v1/forecast?'+query,{signal:AbortSignal.timeout(6500)});
  if(!response.ok)throw Error('Weather unavailable');
  const weather=await response.json();
  if(!weather.hourly?.time?.length&&!weather.current)throw Error('Weather unavailable');
  res.setHeader('Cache-Control','public, max-age=300, s-maxage=900');
  return res.status(200).json(weather);
 }catch{
  res.setHeader('Cache-Control','no-store');
  return res.status(502).json({error:'Weather unavailable'});
 }
};
