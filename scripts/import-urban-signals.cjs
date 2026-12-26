'use strict';
const {writeFile}=require('node:fs/promises');
const sourceList=[
 {name:'City of Calgary',licence:'https://data.calgary.ca/d/Open-Data-Terms/u45n-7awa',
  url:'https://data.calgary.ca/resource/qr97-4jvx.json?$limit=5000',
  get:data=>data.filter(p=>['Traffic signal','Traffic signal T intersection','1/2 signal','1/4 signal'].includes(p.int_type)).map(p=>[p.longitude,p.latitude])},
 {name:'City of Vancouver',licence:'https://opendata.vancouver.ca/pages/licence/',
  url:'https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/traffic-signals/exports/json',
  get:data=>data.map(p=>[p.geo_point_2d?.lon,p.geo_point_2d?.lat])},
 {name:'City of Winnipeg',licence:'https://data.winnipeg.ca/open-data/open-government-licence',
  url:'https://data.winnipeg.ca/resource/utdw-xwym.json?$limit=5000',
  get:data=>data.filter(p=>['VEHICLE INTERSECTION','HALF SIGNAL'].includes(p.signal_type)).map(p=>[p.lon,p.lat])},
 {name:'City of Toronto',licence:'https://open.toronto.ca/open-data-license/',
  url:'https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/1a106e88-f734-4179-b3fe-d690a6187a71/resource/e331c953-7e49-418b-9eab-594881c76f33/download/traffic-signal-4326.geojson',
  get:data=>data.features.flatMap(p=>p.geometry?.type==='MultiPoint'?p.geometry.coordinates:p.geometry?.type==='Point'?[p.geometry.coordinates]:[])}
];
async function read(source){
 for(let attempt=0;attempt<2;attempt++){
  try{
   const response=await fetch(source.url,{signal:AbortSignal.timeout(18000)});
   if(!response.ok)throw Error('HTTP '+response.status);
   const points=source.get(await response.json()).map(values=>values.map(value=>Math.round(Number(value)*1e6)/1e6))
     .filter(([lon,lat])=>Number.isFinite(lon)&&lon>=-141&&lon<=-52&&Number.isFinite(lat)&&lat>=41&&lat<=70);
   if(points.length<100)throw Error('Unexpectedly small source');
   return {name:source.name,licence:source.licence,url:source.url,points};
  }catch(error){if(attempt===1)throw Error(source.name+': '+error.message);}
 }
}
Promise.all(sourceList.map(read)).then(async sources=>{
 await writeFile('api/data/urban-signals.json',JSON.stringify({updatedAt:new Date().toISOString(),sources})+'\n');
 for(const source of sources)console.log(source.name+': '+source.points.length);
}).catch(error=>{console.error(error.message);process.exitCode=1;});
