'use strict';
const municipal=require('./data/urban-signals.json');
const stopSnapshot=require('./data/osm-urban-stops.json');
const roadControlApproaches=require('../dist/road-control-topology');
const signalSnapshot=require('./data/osm-highway-signals.json');
const grid=.014;
const maximumAge=7*24*60*60*1000;
const upstreams=['https://maps.mail.ru/osm/tools/overpass/api/interpreter','https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter'];

function normalize(elements){
 const points=new Map(),junctions=new Map();
 const approaches=roadControlApproaches(elements);
 for(const element of elements){
  const {id,lat,lon,tags}=element;
  if(element.type==='node'&&Number.isFinite(lat)&&Number.isFinite(lon)){
   const kind=tags?.railway==='level_crossing'?'rail_crossing':{traffic_signals:'signals',stop:'stop'}[tags?.highway];
   if(kind){
    const directionalApproaches=approaches.get(id);
    points.set(id,{kind,lat,lon,id,direction:tags[kind==='signals'?'traffic_signals:direction':'stop:direction']||tags.direction||null,
     ...(tags.stop?{stopType:tags.stop}:{}),...(directionalApproaches?.size?{approaches:[...directionalApproaches.values()]}:{})});
   }
  }
  if(element.type!=='way'||tags?.access==='private'||!Array.isArray(element.nodes))continue;
  element.nodes.forEach((nodeId,index)=>{
   const point=element.geometry?.[index];
   if(!point)return;
   const entry=junctions.get(nodeId)||{...point,links:new Set()};
   if(index)entry.links.add(element.nodes[index-1]);
   if(index+1<element.nodes.length)entry.links.add(element.nodes[index+1]);
   junctions.set(nodeId,entry);
  });
 }
 for(const [id,{lat,lon,links}] of junctions){
  if(links.size>=3&&!points.has(id)&&Number.isFinite(lat)&&Number.isFinite(lon))points.set(id,{kind:'junction',lat,lon,id});
 }
 return [...points.values()];
}

function createHandler({store,fetcher=fetch,now=Date.now}={}){
 const pending=new Map();
 async function load(key,box,cached){
  const query='[out:json][timeout:5];(node[highway~"^(stop|traffic_signals)$"]('+box+');node[railway=level_crossing]('+box+');way[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"]('+box+'););out geom;';
  for(const url of upstreams){
   try{
    const response=await fetcher(url+'?'+new URLSearchParams({data:query}),{signal:AbortSignal.timeout(5500)});
    if(!response.ok)continue;
    const data=await response.json();
    if(data.remark||!Array.isArray(data.elements))continue;
    const entry={updatedAt:now(),source:'OpenStreetMap',points:normalize(data.elements)};
    try{await store?.setJSON(key,entry);}catch{ /* The current inventory is still usable. */ }
    return entry;
   }catch{ /* Try the next inventory endpoint. */ }
  }
  return cached?{...cached,stale:true}:null;
 }
 return async(req,res)=>{
  if(req.method!=='GET')return res.status(405).json({error:'Use GET'});
  const {searchParams}=new URL(req.url,'http://localhost');
  const value=searchParams.get('cell')||'';
  if(!/^-?\d{1,5},-?\d{1,5}$/.test(value))return res.status(400).json({error:'Invalid map cell'});
  const [i,j]=value.split(',').map(Number),lat=i*grid,lon=j*grid;
  if(lat< -90||lat>90||lon< -180||lon>180)return res.status(400).json({error:'Invalid map cell'});
  const bounds=[Math.max(-90,lat-grid/2),Math.max(-180,lon-grid/2),Math.min(90,lat+grid*1.5),Math.min(180,lon+grid*1.5)];
  const key='urban-sign-v3/'+i+'/'+j;
  let entry;
  try{entry=await store?.get(key,{type:'json'});}catch{ /* Try the upstream inventory. */ }
  if(!entry||now()-entry.updatedAt>=maximumAge){
   if(!pending.has(key)){
    const box=bounds.map(n=>n.toFixed(6)).join(',');
    pending.set(key,load(key,box,entry).finally(()=>pending.delete(key)));
   }
   entry=await pending.get(key);
  }
  const nearby=municipal.sources.flatMap(source=>{
    const points=source.points.filter(([x,y])=>y>=bounds[0]&&y<=bounds[2]&&x>=bounds[1]&&x<=bounds[3]);
    return points.length?[{name:source.name,licence:source.licence,points}]:[];
  });
  const archivedStops=entry?[]:Object.values(stopSnapshot.cities).flatMap(list=>list.filter(([,x,y])=>
    y>=bounds[0]&&y<=bounds[2]&&x>=bounds[1]&&x<=bounds[3]));
  const archivedSignals=signalSnapshot.points.filter(({lat:y,lon:x})=>y>=bounds[0]&&y<=bounds[2]&&x>=bounds[1]&&x<=bounds[3]);
  if(!entry&&!nearby.length&&!archivedStops.length&&!archivedSignals.length)return res.status(503).json({error:'Road inventory unavailable'});
  const points=entry?.points?[...entry.points]:[...new Map(archivedStops.map(([id,lon,lat,direction])=>
    [id,{id,lon,lat,direction,kind:'stop',source:'OpenStreetMap'}])).values()];
  for(const point of archivedSignals){
   const index=points.findIndex(other=>other.id===point.id);
   if(index<0&&(!entry||entry.stale))points.push(point);
   else if(index>=0&&!points[index].approaches?.length)points[index]=point;
  }
  for(const source of nearby)for(const [lon,lat] of source.points){
    const alreadyMapped=points.some(point=>point.kind==='signals'&&
      Math.hypot(point.lat-lat,(point.lon-lon)*Math.cos(lat*Math.PI/180))<.00022);
    if(!alreadyMapped)points.push({kind:'signals',lat,lon,source:source.name});
  }
  res.setHeader('Cache-Control','public, max-age=120, s-maxage=3600');
  return res.status(200).json({...entry,points,osmStatus:entry?(entry.stale?'stale':'available'):archivedStops.length||archivedSignals.length?'snapshot':'unavailable',...(archivedStops.length?{osmSnapshotDate:stopSnapshot.updatedAt}:{}),...(nearby.length?{
    municipalUpdatedAt:municipal.updatedAt,
    municipalSources:nearby.map(({name,licence})=>({name,licence}))
  }:{})});
 };
}

module.exports={createHandler,normalize};
