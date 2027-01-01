'use strict';

const roadPointSVG=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">'+path+'</svg>';
const roadSignSVG=face=>'<svg viewBox="0 0 40 60" aria-hidden="true"><path d="M20 28V59" stroke="#4f555c" stroke-width="3.5"/><path d="M19.5 29V58" stroke="#c1c8ce" stroke-width="1.2"/>'+face+'</svg>';
const roadMarkerKinds={
 stop:{icon:roadSignSVG('<path d="M13 4h14l9 9v14l-9 9H13l-9-9V13z" fill="#bd192c" stroke="#770b16"/><path d="M14 6h12l8 8v12l-8 8H14l-8-8V14z" fill="none" stroke="#fff" stroke-width="1.5"/><text x="20" y="23" fill="#fff" font-size="9" font-weight="900" text-anchor="middle" font-family="sans-serif">STOP</text>'),label:'Mapped stop sign · OpenStreetMap'},
 signals:{icon:'<svg viewBox="0 0 34 66" aria-hidden="true"><path d="M17 46V65" stroke="#515960" stroke-width="4"/><path d="M16.5 48V64" stroke="#bfc7cf" stroke-width="1.5"/><rect x="3" y="1.5" width="28" height="49" rx="5" fill="#171a1d" stroke="#fff" stroke-width="1.4"/><circle cx="17" cy="11" r="6.5" fill="#ff3b30"/><circle cx="17" cy="26" r="6.5" fill="#ffcc00"/><circle cx="17" cy="41" r="6.5" fill="#34c759"/></svg>',label:'Mapped traffic signals · OpenStreetMap'},
 rail_crossing:{icon:roadSignSVG('<circle cx="20" cy="20" r="17" fill="#ffd344" stroke="#20201b" stroke-width="1.4"/><path d="M12 12l16 16m0-16L12 28" stroke="#191915" stroke-width="2.8"/><text x="12" y="23" fill="#191915" font-size="7" font-weight="900" text-anchor="middle" font-family="sans-serif">R</text><text x="28" y="23" fill="#191915" font-size="7" font-weight="900" text-anchor="middle" font-family="sans-serif">R</text>'),label:'Mapped railroad crossing · OpenStreetMap'},
 speed:{icon:roadPointSVG('<path d="M3 7h5l2-3h5l2 3h4v14H3z"/><circle cx="12" cy="13" r="4"/>'),label:'Mapped speed camera · OpenStreetMap, coverage incomplete'},
 redlight:{icon:roadPointSVG('<rect x="3" y="7" width="18" height="14" rx="2"/><circle cx="12" cy="14" r="4"/><circle cx="5" cy="3" r="2" fill="#ec6262"/>'),label:'Mapped red-light camera · OpenStreetMap, coverage incomplete'},
};
const poleSignKinds=new Set(['stop','signals','rail_crossing']);
const roadMarkerPriority={redlight:5,speed:4,rail_crossing:3,signals:2,stop:1};
const roadMarkerCache = new Map();
function activeRoadMarkerMap(){return navigationMap;}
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
  const approaches=roadControlApproaches(elements);
  return elements.filter(node => node.type === 'node' && Number.isFinite(node.lat) && Number.isFinite(node.lon)).flatMap(node => {
    const kind = cameras.get(node.id) || (node.tags?.railway==='level_crossing'?'rail_crossing':node.tags?.highway === 'speed_camera' ? 'speed' :
      node.tags?.highway === 'traffic_signals' ? 'signals' : node.tags?.highway === 'stop' ? 'stop' : null);
    return kind?[{id:node.id,kind,lat:node.lat,lon:node.lon,direction:node.tags?.[kind==='signals'?'traffic_signals:direction':'stop:direction']||node.tags?.direction,stopType:node.tags?.stop,approaches:[...(approaches.get(node.id)?.values()||[])]}]:[];
  });
}

function controlAppliesToRoute(point,match,locate,distance){
 const approaches=point.approaches||[];
 const direction=String(point.direction||'').toUpperCase();
 const compass={N:0,NE:45,E:90,SE:135,S:180,SW:225,W:270,NW:315};
 const bearing=compass[direction]??(/^\d+(?:\.\d+)?$/.test(direction)?Number(direction):NaN);
 const explicit=direction==='FORWARD'||direction==='BACKWARD'||Number.isFinite(bearing)&&bearing<360;
 const incoming=approaches.filter(approach=>approach.incoming);
 const relative=direction==='FORWARD'||direction==='BACKWARD';
 if(relative&&approaches.length>2)return false;
 // A bidirectional or multi-arm stop needs an explicit approach or all-way tagging.
 if(point.kind==='stop'&&!explicit&&point.stopType!=='all'&&incoming.length!==1)return false;
 const coord=[point.lon,point.lat];
 return incoming.find(approach=>{
  if(relative&&approach.forward!==(direction==='FORWARD'))return false;
  let previous=coord,travelled=0;
  const signal=point.kind==='signals';
  const minimum=signal?5:16;
  for(const next of approach.path){
   const leg=distance(previous,next);
   if(!(leg>0))continue;
   const travelledNext=travelled+leg;
   if(travelledNext>=minimum){
    const at=Math.min(travelledNext,16);
    const sample=previous.map((value,index)=>value+(next[index]-value)*(at-travelled)/leg);
    if(Number.isFinite(bearing)&&bearing<360){
     const heading=bearingBetween(sample,coord);
     if(!Number.isFinite(heading)||Math.abs(((bearing-heading+540)%360)-180)>45)return false;
    }
    const onRoute=locate(sample),ahead=match.along-onRoute.along;
    if(onRoute.off<=(signal?9:7)&&ahead>=at*.8&&ahead<=at+10)return true;
    if(at===16)return false;
   }
   travelled=travelledNext;
   previous=next;
  }
  return false;
 });
}
function chooseRoadSigns(points,{zoom,route,locate,pointAt,distance,length,progress=-Infinity}){
 const available=[];
 for(const point of points){
  if(!Object.hasOwn(roadMarkerKinds,point.kind)||!Number.isFinite(point.lat)||!Number.isFinite(point.lon))continue;
  if(zoom<(point.kind==='stop'?14.5:13)||route!==poleSignKinds.has(point.kind))continue;
  if(!route){available.push(point);continue;}
  const match=locate([point.lon,point.lat]);
  if(!Number.isFinite(match.off)||match.off>25||!Number.isFinite(match.along))continue;
  let at=match.along;
  if(point.kind==='stop'||point.kind==='signals'){
   if(match.off>(point.kind==='signals'?12:9)||match.along<progress-4)continue;
   const approach=controlAppliesToRoute(point,match,locate,distance);
   if(!approach)continue;
   if(point.kind==='signals'){
    const junction=approach.junction&&locate(approach.junction);
    if(junction&&junction.off<=9&&junction.along<=at&&at-junction.along<=35)at=junction.along;
    if(at<progress-4)continue;
    at=Math.max(0,at-5);
   }
  }
  const before=pointAt(Math.max(0,at-6)),after=pointAt(point.kind==='signals'?at:Math.min(length,at+6));
  const anchor=pointAt(at);
  if(anchor&&before&&after)available.push({...point,anchor,before,after});
 }
 const result=[];
 for(const point of available.sort((a,b)=>roadMarkerPriority[b.kind]-roadMarkerPriority[a.kind])){
  const overlaps=result.some(other=>distance([point.lon,point.lat],[other.lon,other.lat])<=15||
    (point.anchor&&other.anchor&&distance(point.anchor,other.anchor)<=15));
  if(!overlaps)result.push(point);
 }
 return result;
}
function rightShoulderOffset(before,after,gap){
 const dx=after.x-before.x,dy=after.y-before.y,length=Math.hypot(dx,dy);
 return length>0.01?[-dy*gap/length,dx*gap/length]:[0,0];
}
// Move the base a few metres to the right in geographic space. Zoom and pitch never change its coordinates.
function geographicSignalPosition(anchor,before,after){
 const lonScale=111320*Math.max(.1,Math.cos(anchor[1]*Math.PI/180));
 const east=(after[0]-before[0])*lonScale,north=(after[1]-before[1])*111320;
 const length=Math.hypot(east,north);
 return length?[anchor[0]+north/length*5/lonScale,anchor[1]-east/length*5/111320]:anchor;
}
let roadsidePlacementFrame;
function positionRoadsideSigns(){
 roadsidePlacementFrame=null;
 const renderer=roadMarkerRenderMap;
 if(!renderer)return;
 const projectPoint=coord=>renderer.project(coord);
 const gap=9+(typeof routeLineWidth==='number'?routeLineWidth/2:4);
 for(const {marker,before,after} of roadMarkers){
  if(!before||!after)continue;
  const [x,y]=rightShoulderOffset(projectPoint(before),projectPoint(after),gap);
  const node=marker.getElement?.();
  if(node){
   const width=node.offsetWidth,height=node.offsetHeight;
   const clearance=Math.abs(x/gap)*width/2+Math.max(0,y/gap)*height;
   node.style.translate=(x+x/gap*clearance)+'px '+(y+y/gap*clearance)+'px';
  }
 }
}
function scheduleRoadsidePlacement(){
 if(roadsidePlacementFrame==null)roadsidePlacementFrame=requestAnimationFrame(positionRoadsideSigns);
}
function showRoadMapMarkers(points) {
  points=points.filter(point=>Object.hasOwn(roadMarkerKinds,point.kind));
  const visible=activeRoadMarkerMap();
  const key=points.map(p=>[p.kind,p.lat,p.lon,p.source,p.anchor,p.before,p.after].join(':')).join('|');
  if(key===roadMarkerRenderKey&&roadMarkerRenderMap===visible){positionRoadsideSigns();return;}
  roadMarkerRenderKey=key;roadMarkerRenderMap=visible;
  for(const {marker} of roadMarkers)marker.remove();
  roadMarkers=[];
  if(!visible)return;
  for(const point of points){
    const {kind,lat,lon,source,before,after}=point;
    const {icon,label:defaultLabel}=roadMarkerKinds[kind];
    const label=source?defaultLabel.split(' · ')[0]+' · '+source:defaultLabel;
    const pole=poleSignKinds.has(kind),className=pole?'roadside-map-sign':'road-map-marker';
    const coord=kind==='signals'&&point.anchor&&before&&after?
      geographicSignalPosition(point.anchor,before,after):point.anchor||[lon,lat];
    const element=document.createElement('span');
    element.className=className;
    element.dataset.roadSign=kind;
    const region=kind==='rail_crossing'&&typeof regionAt==='function'?regionAt(coord)?.country:null;
    element.innerHTML=region==='CA'?roadSignSVG('<image href="standard-signs/ca-rail.webp" x="3" y="3" width="34" height="34"/>'):icon;
    const marker=new maplibregl.Marker({element,anchor:pole?'bottom':'center',pitchAlignment:'viewport',rotationAlignment:'viewport'}).setLngLat(coord).addTo(visible);
    const node=marker.getElement?.();
    node?.setAttribute('title',label);
    node?.setAttribute('aria-label',label);
    roadMarkers.push(kind==='signals'?{marker}:{marker,before,after});
  }
  positionRoadsideSigns();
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
 if(!navigationMap)return;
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
  if(navigationMap&&typeof maplibregl!=='undefined')navigationMap.addControl(new maplibregl.AttributionControl({compact:true,customAttribution:text}),'bottom-right');
  municipalAttributions.add(source.name);
 }
}
function mergeRoadControlInventories(primary,secondary){
 const points=[...primary];
 for(const point of secondary){
  const existing=points.findIndex(other=>other.kind===point.kind&&
    (point.id!=null&&point.id===other.id||hav([point.lon,point.lat],[other.lon,other.lat])<=3));
  if(existing<0)points.push(point);
  else if(point.approaches?.length&&!points[existing].approaches?.length)points[existing]=point;
 }
 return points;
}
function paintRoadPoints(cell,lat,lng){
 const mapped=urbanSignCell?.cell===cell?urbanSignCell.points:null;
 const points=mergeRoadControlInventories(roadMarkerPoints,mapped||[]);
 const zoom=activeRoadMarkerMap()?.getZoom()||0;
 const route=typeof coords!=='undefined'&&coords.length>1;
 const navigating=route&&typeof watch!=='undefined'&&watch!==null;
 const closest=chooseRoadSigns(navigating?points:points.filter(point=>point.kind!=='stop'&&point.kind!=='signals'),{zoom,route,
   progress:navigating?progress:-Infinity,
   locate:route?project:null,pointAt:route?pointOnRoute:null,length:route?routeLength:0,distance:hav
 }).sort((a,b)=>Math.hypot(a.lat-lat,a.lon-lng)-Math.hypot(b.lat-lat,b.lon-lng)).slice(0,90);
 showRoadMapMarkers(closest);
 return closest;
}
let roadMarkerPoints=[];
async function refreshRoadMapMarkers() {
  const visibleMap=activeRoadMarkerMap();
  if (!visibleMap || visibleMap.getZoom() < 13) {
    showRoadMapMarkers([]);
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
  const inventoryQuery='?cell='+encodeURIComponent(inventoryCell)+'&v=anchored-signals';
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
    const query = '[out:json][timeout:10];(node["highway"~"^(traffic_signals|stop|speed_camera|milestone)$"]('+box+');' +
      'node[railway=level_crossing]('+box+');'+
      'node[traffic_sign~"uphill|climb|upgrade|downhill|descent|downgrade|US:W7-1|DE:10[8]|DE:110|US:W1-[25]|US:W4-1|US:R5-2|no[_ -]trucks|winding[_ -]road|left[_ -]curve|right[_ -]curve|merge",i]('+brandBox+');'+
      'rel["type"="enforcement"]["enforcement"~"^(maxspeed|traffic_signals)$"]('+box+');'+
      ');out body;node(r:"device");out body;' +
      'way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|service|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"]('+box+');out geom;' ;
    const lookup = url => getJSON(url,{method:'POST',body:new URLSearchParams({data:query})},13000);
    roadMarkerCache.set(cell,lookup('https://overpass-api.de/api/interpreter')
      .catch(()=>lookup('https://overpass.private.coffee/api/interpreter'))
      .then(result=>{if(result.remark||!Array.isArray(result.elements))throw Error('Road inventory incomplete');const elements=result.elements||[];return {points:mappedRoadPoints(elements),milestones:majorRoadMilestones(elements),gradeSigns:mappedGradeSigns(elements),trafficSigns:mappedTrafficSigns(elements),roadSurfaces:elements.filter(e=>e.type==='way'&&e.geometry?.length>1&&e.tags?.highway).map(e=>e.geometry),coveredWays:elements.filter(e=>e.type==='way'&&e.geometry?.length>1&&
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

function refreshRoadSignsForRoute(){
  const renderer=activeRoadMarkerMap();
  if(renderer&&activeRoadMarkerCell){
    const {lat,lng}=renderer.getCenter();
    paintRoadPoints(activeRoadMarkerCell,lat,lng);
  }
  scheduleRoadMapMarkers();
}

function scheduleRoadMapMarkers() {
  if (roadMarkerTimer) return;
  roadMarkerTimer = setTimeout(() => {
    roadMarkerTimer = null;
    refreshRoadMapMarkers();
  },500);
}

function initRoadMapMarkers() {
  navigationMap?.on('move',scheduleRoadsidePlacement);
  navigationMap?.on('moveend',scheduleRoadMapMarkers);
  navigationMap?.on('style.load',scheduleRoadMapMarkers);
  scheduleRoadMapMarkers();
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
