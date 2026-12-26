'use strict';

const roadPointSVG=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">'+path+'</svg>';
const roadMarkerKinds={
 stop:{icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 1h10l6 6v10l-6 6H7l-6-6V7Z" fill="#bc1727" stroke="white"/><text x="12" y="14" fill="white" text-anchor="middle" font-size="6" font-weight="bold">STOP</text></svg>',label:'Mapped stop sign · OpenStreetMap'},
 signals:{icon:roadPointSVG('<rect x="7" y="2" width="10" height="19" rx="3"/><circle cx="12" cy="6" r="1" fill="#ec6262"/><circle cx="12" cy="11" r="1" fill="#f8ce54"/><circle cx="12" cy="16" r="1" fill="#55d998"/>'),label:'Mapped traffic signals · OpenStreetMap'},
 speed:{icon:roadPointSVG('<path d="M3 7h5l2-3h5l2 3h4v14H3z"/><circle cx="12" cy="13" r="4"/>'),label:'Mapped speed camera · OpenStreetMap, coverage incomplete'},
 redlight:{icon:roadPointSVG('<rect x="3" y="7" width="18" height="14" rx="2"/><circle cx="12" cy="14" r="4"/><circle cx="5" cy="3" r="2" fill="#ec6262"/>'),label:'Mapped red-light camera · OpenStreetMap, coverage incomplete'},
 junction:{icon:roadPointSVG('<path d="M12 2v20M2 12h20"/>'),label:'Mapped road junction · OpenStreetMap'},
};
const roadMarkerCache = new Map();
function activeRoadMarkerMap(){return navigationReady&&!navigationFailed&&!$('navigation-map')?.classList.contains('nav-watchlist-background')?navigationMap:map;}
let roadMarkers = [];
let roadMarkerRenderKey='',roadMarkerRenderMap;
let activeRoadMarkerCell = '';
let roadMarkerTimer;

function mappedRoadPoints(elements) {
  const cameras = new Map();
  for (const relation of elements.filter(item => item.type === 'relation')) {
    const kind = relation.tags?.enforcement === 'traffic_signals' ? 'redlight' : 'speed';
    for (const member of relation.members || []) {
      if (member.type === 'node' && member.role === 'device') cameras.set(member.ref,kind);
    }
  }
  return elements.filter(node => node.type === 'node' && Number.isFinite(node.lat) && Number.isFinite(node.lon)).flatMap(node => {
    const kind = cameras.get(node.id) || (node.tags?.highway === 'speed_camera' ? 'speed' :
      node.tags?.highway === 'traffic_signals' ? 'signals' : node.tags?.highway === 'stop' ? 'stop' : null);
    return kind ? [{kind,lat:node.lat,lon:node.lon}] : node.tags?.highway==='motorway_junction'?[{kind:'junction',lat:node.lat,lon:node.lon}]:[];
  });
}

function showRoadMapMarkers(points) {
  const key=points.map(p=>[p.kind,p.lat,p.lon,p.source].join(':')).join('|');
  const visible=activeRoadMarkerMap();
  if(key===roadMarkerRenderKey&&roadMarkerRenderMap===visible)return;
  roadMarkerRenderKey=key;roadMarkerRenderMap=visible;
  for (const marker of roadMarkers) marker.remove();
  roadMarkers = [];
  for (const {kind,lat,lon,source} of points) {
    const {icon,label:defaultLabel} = roadMarkerKinds[kind];
    const label=source?defaultLabel.split(' · ')[0]+' · '+source:defaultLabel;
    if (visible&&visible===map) {
      const marker = L.marker([lat,lon],{interactive:false,keyboard:false,
        icon:L.divIcon({className:'road-map-marker',html:icon,iconSize:[28,28]})}).addTo(map);
      marker.getElement()?.setAttribute('title',label);
      roadMarkers.push(marker);
    }
    if (visible&&visible===navigationMap) {
      const node = document.createElement('span');
      node.className = 'road-map-marker';
      node.innerHTML = icon;
      node.title = label;
      node.setAttribute('aria-label',label);
      roadMarkers.push(new maplibregl.Marker({element:node}).setLngLat([lon,lat]).addTo(navigationMap));
    }
  }
}

const nearbyBrandCache=new Map();
function loadNearbyBrands(cell,box){
  if(nearbyBrandCache.has(cell))return;
  if(nearbyBrandCache.size>=50)nearbyBrandCache.delete(nearbyBrandCache.keys().next().value);
  const retail='Tim Hortons|McDonald|Starbucks|Wal.?Mart|Costco';
  const fuel='Petro.?Pass|BVD|Flying.?J|Pilot|Cardlock|Love.s|Esso|Co.?op|UFA|Shell|Husky|Irving|Chevron|Fas Gas';
  const query='[out:json][timeout:10];('+['brand','name','operator'].map(tag=>'nwr["'+tag+'"~"'+retail+'",i]('+box+');').join('')+
    ['brand','name','operator'].map(tag=>'nwr[amenity=fuel]["'+tag+'"~"'+fuel+'",i]('+box+');').join('')+');out center;';
  const fetchBrands=url=>getJSON(url,{method:'POST',body:new URLSearchParams({data:query})},12000);
  const request=fetchBrands('https://overpass-api.de/api/interpreter')
   .catch(()=>fetchBrands('https://overpass.private.coffee/api/interpreter'))
   .then(result=>{
    if(result.remark||!Array.isArray(result.elements))throw Error('Incomplete brand inventory');
    return result.elements.map(node=>({...node,...node.center})).filter(node=>node.tags&&Number.isFinite(node.lon)&&Number.isFinite(node.lat));
   }).catch(async ()=>{
    const [south,west,north,east]=box.split(',').map(Number);
    const labels=['Tim Hortons','McDonald','Starbucks','Walmart','Costco'];
    const results=await Promise.allSettled(labels.map(async label=>{
     const query=new URLSearchParams({q:label,bbox:[west,south,east,north].join(','),limit:20});
     const data=await getJSON('https://photon.komoot.io/api/?'+query,{},10000);
     return (data.features||[]).map(({geometry,properties})=>({
      lon:geometry?.coordinates?.[0],lat:geometry?.coordinates?.[1],tags:{name:properties?.name,shop:properties?.osm_value}
     })).filter(node=>node.lon>=west&&node.lon<=east&&node.lat>=south&&node.lat<=north);
    }));
    setTimeout(()=>nearbyBrandCache.delete(cell),45000);
    return results.flatMap(result=>result.status==='fulfilled'?result.value:[]);
   });
  nearbyBrandCache.set(cell,request);
}
const gradeSignPattern='uphill|climb|upgrade|downhill|descent|downgrade|US:W7-1|DE:108|DE:110';
let gradeSignCell,gradeSignRetry=0,localGradeSigns=[];
function loadLocalGradeSigns(cell,box){
 if(cell===gradeSignCell&&Date.now()<gradeSignRetry)return;
 if(cell!==gradeSignCell)localGradeSigns=[];
 gradeSignCell=cell;gradeSignRetry=Date.now()+45000;
 const query='[out:json][timeout:8];node[traffic_sign~"'+gradeSignPattern+'",i]('+box+')->.s;(.s;way(bn.s)[highway];);out geom;';
 const run=url=>getJSON(url,{method:'POST',body:new URLSearchParams({data:query})},11000);
 run('https://overpass-api.de/api/interpreter').catch(()=>run('https://overpass.private.coffee/api/interpreter')).then(data=>{
  if(cell!==gradeSignCell||data.remark||!Array.isArray(data.elements))return;
  localGradeSigns=mappedGradeSigns(data.elements);gradeSignRetry=Date.now()+180000;
 }).catch(()=>{});
}
function mappedGradeSigns(elements){
  const compass={N:0,NE:45,E:90,SE:135,S:180,SW:225,W:270,NW:315};
  const signs=[];
  for(const node of elements){
    const tags=node.tags||{},sign=tags.traffic_sign||'';
    if(node.type!=='node'||!Number.isFinite(node.lon)||!Number.isFinite(node.lat))continue;
    const downhill=/(?:\b(?:downhill|descent|downgrade)\b|US:W7-1\b|DE:108\b)/i.test(sign);
    const uphill=/(?:\b(?:uphill|climb|upgrade)\b|DE:110\b)/i.test(sign);
    if(downhill===uphill)continue;
    const percent=(sign.match(/(?:^|[^.\d])(\d{1,2}(?:\.\d+)?)\s*%/)||String(tags.incline||'').match(/^[+-]?(\d{1,2}(?:\.\d+)?)%$/))?.[1];
    const parsed=Number(percent);
    const grade=parsed>0&&parsed<50?parsed:null;
    const direction=String(tags.direction||'').toUpperCase().trim();
    // OSM sign bearings describe the direction the sign faces, opposite approaching traffic.
    const facing=compass[direction]??(/^\d{1,3}(?:\.\d+)?$/.test(direction)&&+direction<360?+direction:NaN);
    let bearing=(facing+180)%360;
    if(direction==='FORWARD'||direction==='BACKWARD'){
      const bearings=[];
      for(const way of elements){
        const index=way.type==='way'&&way.geometry?.length?way.nodes?.indexOf(node.id):-1;
        if(!(index>=0))continue;
        const a=way.geometry[Math.max(0,index-1)],b=way.geometry[Math.min(way.geometry.length-1,index+1)];
        const heading=bearingBetween([a.lon,a.lat],[b.lon,b.lat]);
        if(Number.isFinite(heading))bearings.push((heading+(direction==='BACKWARD'?180:0))%360);
      }
      if(!bearings.length||bearings.some(candidate=>Math.abs(((candidate-bearings[0]+540)%360)-180)>28))continue;
      bearing=bearings[0];
    }
    if(Number.isFinite(bearing))signs.push({id:node.id,coord:[node.lon,node.lat],bearing,downhill,value:grade===null?null:downhill?-grade:grade});
  }
  return signs;
}

function mappedTrafficSigns(elements){
 const directions={N:0,NE:45,E:90,SE:135,S:180,SW:225,W:270,NW:315};
 const rules=[
  [/no[_ -]trucks|US:R5-2(?![0-9A-Z])/i,'no-truck','No trucks'],
  [/winding[_ -]road|US:W1-5(?![0-9A-Z])/i,'winding','Winding road'],
  [/left[_ -]curve|US:W1-2L(?![0-9A-Z])/i,'left','Left curve'],
  [/right[_ -]curve|US:W1-2R(?![0-9A-Z])/i,'right','Right curve'],
  [/merge|US:W4-1(?![0-9A-Z])/i,'merge','Merging traffic']
 ];
 return elements.flatMap(node=>{
  if(node.type!=='node'||!Number.isFinite(node.lon)||!Number.isFinite(node.lat))return [];
  const {traffic_sign:label,direction}=node.tags||{};
  const rule=rules.find(([pattern])=>pattern.test(label||''));
  const face=directions[String(direction).toUpperCase()]??(/^\d{1,3}$/.test(direction)&&+direction<360?+direction:NaN);
  return rule&&Number.isFinite(face)?[{id:node.id,coord:[node.lon,node.lat],bearing:(face+180)%360,kind:rule[1],label:rule[2]}]:[];
 });
}

let urbanSignCell;
const municipalAttributions=new Set();
function paintMunicipalAttribution(sources){
 const attribution=map?.attributionControl;
 if(!attribution)return;
 for(const source of sources){
  if(municipalAttributions.has(source.name))continue;
  const links={
   'City of Calgary':'https://data.calgary.ca/d/Open-Data-Terms/u45n-7awa',
   'City of Vancouver':'https://opendata.vancouver.ca/pages/licence/',
   'City of Winnipeg':'https://data.winnipeg.ca/open-data/open-government-licence',
   'City of Toronto':'https://open.toronto.ca/open-data-license/'
  };
  if(!Object.hasOwn(links,source.name))continue;
  const text='Signals © <a href="'+links[source.name]+'">'+source.name+'</a>';
  attribution.addAttribution(text);
  if(navigationMap&&typeof maplibregl!=='undefined')navigationMap.addControl(new maplibregl.AttributionControl({compact:true,customAttribution:text}),'bottom-right');
  municipalAttributions.add(source.name);
 }
}
function paintRoadPoints(cell,lat,lng){
 const mapped=urbanSignCell?.cell===cell?urbanSignCell.points:null;
 const points=[...roadMarkerPoints,...(mapped||[])];
 const shared=new Map(points.map(point=>[[point.kind,point.lat.toFixed(6),point.lon.toFixed(6)].join(':'),point]));
 const zoom=activeRoadMarkerMap()?.getZoom()||0;
 const closest=[...shared.values()].filter(point=>{
  if(point.kind==='junction')return zoom>=15&&globalThis.rahyarShowJunctions!==false;
  if(point.kind==='stop')return zoom>=14.5;
  if(['signals','speed','redlight'].includes(point.kind))return zoom>=13;
  return true;
 }).sort((a,b)=>Math.hypot(a.lat-lat,a.lon-lng)-Math.hypot(b.lat-lat,b.lon-lng)).slice(0,90);
 showRoadMapMarkers(closest);
 return closest;
}
let roadMarkerPoints=[];
async function refreshRoadMapMarkers() {
  const visibleMap=activeRoadMarkerMap();
  if (!visibleMap || visibleMap.getZoom() < (13)) {
    if(activeRoadMarkerCell)showRoadMapMarkers([]);
    updateKilometreMarker([]);
    activeRoadMarkerCell = '';
    return;
  }
  const browsing=(typeof cockpitMapFollow!=='undefined'&&!cockpitMapFollow)||(typeof mainMapBrowsing!=='undefined'&&mainMapBrowsing);
  const center=!browsing&&typeof roadPositionFresh==='function'&&roadPositionFresh()?{lat:lastPos[1],lng:lastPos[0]}:visibleMap.getCenter();
  const {lat,lng}=center;
  const grid = .014;
  const y = Math.floor(lat/grid)*grid;
  const x = Math.floor(lng/grid)*grid;
  const cell = y.toFixed(3)+','+x.toFixed(3);
  const brandBox=[y-.023,x-.023/Math.max(.27,Math.cos(lat*Math.PI/180)),y+grid+.023,x+grid+.023/Math.max(.27,Math.cos(lat*Math.PI/180))].map(n=>n.toFixed(5)).join(',');
  loadNearbyBrands(cell,brandBox);
  if(typeof watch!=='undefined'&&watch!==null&&coords.length>1)loadLocalGradeSigns(cell,brandBox);
  nearbyBrandCache.get(cell)?.then(places=>{
    if(activeRoadMarkerCell!==cell||mappedBrandPlaces===places)return;
    mappedBrandPlaces=places;
    window.RahyarPlaceGraphics?.update();
  });
  if(cell===activeRoadMarkerCell){const data=await roadMarkerCache.get(cell);if(data){activeCurveAdvisories=data.advisories||[];mappedLaneWays=data.laneWays||[];mappedCoveredWays=data.coveredWays||[];activeGradeSigns=data.gradeSigns||[];activeTrafficSigns=data.trafficSigns||[];mappedRoadSurfaces=data.roadSurfaces||[];updateKilometreMarker(data.milestones);paintRoadPoints(cell,lat,lng);}return;}
  activeRoadMarkerCell = cell;roadMarkerPoints=[];
  const inventoryCell=Math.floor(lat/grid)+','+Math.floor(lng/grid);
  const inventoryQuery='?cell='+encodeURIComponent(inventoryCell);
  void getJSON('/api/urban-signs'+inventoryQuery,{},18000).catch(error=>{
    if(error.status!==404)throw error;
    return getJSON('/.netlify/functions/urban-signs'+inventoryQuery,{},18000);
  }).then(inventory=>{
    if(activeRoadMarkerCell!==cell||!Array.isArray(inventory.points))return;
    urbanSignCell={cell,points:inventory.points,sources:inventory.municipalSources||[]};
    paintMunicipalAttribution(urbanSignCell.sources);
    paintRoadPoints(cell,lat,lng);
  }).catch(()=>{});
  if (!roadMarkerCache.has(cell)) {
    if (roadMarkerCache.size >= 100) roadMarkerCache.delete(roadMarkerCache.keys().next().value);
    const box = [y-grid/2,x-grid/2,y+grid*1.5,x+grid*1.5].map(n=>n.toFixed(5)).join(',');
    const query = '[out:json][timeout:10];(node["highway"~"^(traffic_signals|stop|speed_camera|motorway_junction|milestone)$"]('+box+');' +
      'node[traffic_sign~"uphill|climb|upgrade|downhill|descent|downgrade|US:W7-1|DE:10[8]|DE:110|US:W1-[25]|US:W4-1|US:R5-2|no[_ -]trucks|winding[_ -]road|left[_ -]curve|right[_ -]curve|merge",i]('+brandBox+');'+
      'rel["type"="enforcement"]["enforcement"~"^(maxspeed|traffic_signals)$"]('+box+');'+
      ');out body;node(r:"device");out body;' +
      'way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|motorway_link|trunk_link|primary_link)$"]('+box+');out geom;' ;
    const lookup = url => getJSON(url,{method:'POST',body:new URLSearchParams({data:query})},13000);
    roadMarkerCache.set(cell,lookup('https://overpass-api.de/api/interpreter')
      .catch(()=>lookup('https://overpass.private.coffee/api/interpreter'))
      .then(result=>{if(result.remark||!Array.isArray(result.elements))throw Error('Road inventory incomplete');const elements=result.elements||[];return {points:[...mappedRoadPoints(elements),...mappedJunctions(elements)],milestones:majorRoadMilestones(elements),gradeSigns:mappedGradeSigns(elements),trafficSigns:mappedTrafficSigns(elements),roadSurfaces:elements.filter(e=>e.type==='way'&&e.geometry?.length>1&&e.tags?.highway).map(e=>e.geometry),coveredWays:elements.filter(e=>e.type==='way'&&e.geometry?.length>1&&
          (e.tags?.covered==='yes'||['yes','building_passage'].includes(e.tags?.tunnel))),laneWays:elements.filter(e=>e.type==='way'&&e.geometry?.length>1&&Object.keys(e.tags||{}).some(key=>key.startsWith('turn:lanes'))),advisories:elements.filter(e=>e.type==='way'&&e.geometry?.length>1&&Object.keys(e.tags||{}).some(key=>key.startsWith('maxspeed:advisory')))};}).catch(()=>{
        setTimeout(()=>{
          roadMarkerCache.delete(cell);
          if(activeRoadMarkerCell===cell){activeRoadMarkerCell='';scheduleRoadMapMarkers();}
        },10000);
        return {points:[],milestones:[],unavailable:true};
      }));
  }
  const data = await roadMarkerCache.get(cell);
  if (activeRoadMarkerCell !== cell) return;
  activeCurveAdvisories=data.advisories||[];mappedLaneWays=data.laneWays||[];mappedCoveredWays=data.coveredWays||[];activeGradeSigns=data.gradeSigns||[];activeTrafficSigns=data.trafficSigns||[];mappedRoadSurfaces=data.roadSurfaces||[];
  if(data.unavailable){paintRoadPoints(cell,lat,lng);updateKilometreMarker(lastKilometreMarkers);return;}
  roadMarkerPoints=data.points;
  const closest=paintRoadPoints(cell,lat,lng);
  updateKilometreMarker(data.milestones);const status=document.getElementById('nav-road-data-status');if(status)status.textContent=closest.length+' mapped road symbols and '+data.milestones.length+' milestone records nearby. Sources include OpenStreetMap and supported municipal inventories.';
}

globalThis.rahyarRefreshJunctions=()=>{
 activeRoadMarkerCell='';
 refreshRoadMapMarkers();
};

function scheduleRoadMapMarkers() {
  if (roadMarkerTimer) return;
  roadMarkerTimer = setTimeout(() => {
    roadMarkerTimer = null;
    refreshRoadMapMarkers();
  },500);
}

function initRoadMapMarkers() {
  map?.attributionControl?.addAttribution('Road markers © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');
  map?.on('moveend',scheduleRoadMapMarkers);
  navigationMap?.on('moveend',scheduleRoadMapMarkers);
  navigationMap?.on('style.load',scheduleRoadMapMarkers);
  scheduleRoadMapMarkers();
}

// Shared OSM topology nodes represent actual junctions; geometric crossings alone do not.
function mappedJunctions(elements){
 const nodes=new Map();
 for(const way of elements.filter(e=>e.type==='way'&&e.nodes?.length&&e.geometry?.length)){
  if(way.tags?.access==='private')continue;
  way.nodes.forEach((id,i)=>{const p=way.geometry[i];if(!p)return;const item=nodes.get(id)||{lat:p.lat,lon:p.lon,neighbors:new Set()};if(i)item.neighbors.add(way.nodes[i-1]);if(i+1<way.nodes.length)item.neighbors.add(way.nodes[i+1]);nodes.set(id,item);});
 }
 return [...nodes.values()].filter(n=>n.neighbors.size>=3).map(({lat,lon})=>({kind:'junction',lat,lon}));
}
let activeCurveAdvisories=[],mappedLaneWays=[],mappedCoveredWays=[],activeGradeSigns=[],activeTrafficSigns=[],mappedRoadSurfaces=[],mappedBrandPlaces=[];
function mappedCurveAdvisory(point,heading){
 let best=null,nearest=35;
 for(const way of activeCurveAdvisories)for(let i=1;i<way.geometry.length;i++){
  const a=way.geometry[i-1],b=way.geometry[i],p=[a.lon,a.lat],q=[b.lon,b.lat];
  const line=bearingBetween(p,q);
  if(!Number.isFinite(line)||!Number.isFinite(heading))continue;
  const difference=Math.abs(((line-heading+540)%360)-180);
  if(difference>40&&difference<140)continue;
  const advisory=curveAdvisory(way.tags,difference<=40);
  if(!advisory)continue;
  const distance=hav(point,[(a.lon+b.lon)/2,(a.lat+b.lat)/2]);
  if(distance<nearest){nearest=distance;best=advisory;}
 }
 return best;
}
function mappedMilestones(elements){
 return elements.filter(n=>n.type==='node'&&n.tags?.highway==='milestone'&&Number.isFinite(n.lat)&&Number.isFinite(n.lon)).flatMap(n=>{
  const value=String(n.tags.distance||'').trim();if(!/^\d+(?:\.\d+)?(?:\s*(?:km|mi))?$/.test(value))return [];
  return [{coord:[n.lon,n.lat],label:(value.endsWith('mi')?'':'km ')+value.replace(/\s*km$/,''),source:'OpenStreetMap milestone',ref:n.tags.ref||''}];
 });
}
function majorRoadMilestones(elements){
 const major=new Set(elements.filter(e=>e.type==='way'&&/^(motorway|trunk|primary)$/.test(e.tags?.highway)&&e.tags.ref)
  .flatMap(way=>way.nodes||[]));
 return mappedMilestones(elements.filter(e=>major.has(e.id)));
}
let lastKilometreMarkers=[];
function updateKilometreMarker(points){lastKilometreMarkers=points;}
