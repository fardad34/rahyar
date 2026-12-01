'use strict';

const kilometreSources={
 'CA-SK':{name:'Saskatchewan Highway Official',url:'https://services3.arcgis.com/zcv98lgAl8xQ04cW/arcgis/rest/services/HIGHWAY_OFFICIAL/FeatureServer/0',fields:'RTNUMBER1,KM_FROM,KM_TO,ROADNAME',ref:'RTNUMBER1',section:'ROADNAME',hideSection:true,from:'KM_FROM',to:'KM_TO'},
 'CA-MB':{name:'Manitoba Highway Inventory 2018',url:'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services/Manitoba_Highway_Inventory_2018_1/FeatureServer/0',fields:'ROAD_NO,START_KM,END_KM,CS_KEY',ref:'ROAD_NO',from:'START_KM',to:'END_KM',section:'CS_KEY'},
 'CA-BC':{name:'BC Landmark Kilometre Inventory',url:'/api/bc-road-kilometres',proxy:true,fields:'LKI_ROUTE_ID,HIGHWAY_NUMBER,LKI_SEGMENT_LENGTH,LKI_SEGMENT_NAME,LKI_SEGMENT_DIRECTION',ref:'LKI_ROUTE_ID',measured:true,provinceReference:true,section:'LKI_SEGMENT_NAME',direction:'LKI_SEGMENT_DIRECTION'},
 'CA-AB':{name:'Alberta Provincial Highway LRS',url:'https://services3.arcgis.com/mSGO1HzZze9kkZcj/arcgis/rest/services/km_index/FeatureServer/0',fields:'ROAD_NAME,CONTROL_SECTION_NUMBER,Measure,LABEL_AND_OFFSET',ref:'ROAD_NAME',section:'CONTROL_SECTION_NUMBER',point:true},
 'CA-ON':{name:'Ontario MTO LHRS',url:'https://services.arcgis.com/6iGx1Dq91oKtcE7x/arcgis/rest/services/LHRS_Routes_Public_Facing/FeatureServer/0',fields:'HWY',ref:'HWY',measured:true},
 'CA-QB':{name:'Québec MTMD · Repère kilométrique',url:'https://ws.mapserver.transports.gouv.qc.ca/swtq',point:true,wfs:true}
};
const kilometreCache=new Map();
// BC's measured geometry restarts at each LKI segment. These connected sequences
// use the province's published segment lengths and the same zero in both directions.
const bcReferences=new Map();
function bcReference(ref,origin,segments){
 let offset=0;
 for(const [forward,length,reverse,reverseLength] of segments){
  bcReferences.set(ref+':'+forward,{origin,offset,length,reverse:false});
  if(reverse)bcReferences.set(ref+':'+reverse,{origin,offset,length,reverse:true,reverseLength});
  offset+=length;
 }
}
bcReference('1','Horseshoe Bay',[
 ['0512',1.785,'0511',1.287],['0504',10.924,'0503',10.612],['0514',14.427,'0515',14.506],
 ['0516',25.950,'0517',25.908],['0518',19.937,'0519',19.941],['0520',18.649,'0521',18.542],
 ['0522',43.212,'0523',43.189],['0526',34.968,'0527',35.302],['0798',.648,'0799',.410],
 ['0930',108.501],['0932',35.680],['0934',45.032],['0936',4.177],['0938',71.986],
 ['2052',6.586,'2057',6.658],['2062',5.334,'2067',5.365],['2070',26.328,'2075',26.011],['2078',87.104],
 ['1810',26.583],['1812',70.992],['1814',48.038],['1816',43.798],['1818',56.173],['1820',25.373],['1829',45.612]
]);
bcReference('99','Pacific Highway border', [['2900',41.100,'2901',40.894]]);
bcReference('99','Sea to Sky · Eagle Ridge', [
 ['2942',15.521,'2943',15.184],['2929',29.101],['2945',57.833],['2947',38.589],['2948',91.864],['0907',74.546]
]);
// Alberta's LRS places km zero at the BC boundary for control section 1.
const abHighwayOneOffsets=new Map();
let abLength=0;
for(const [section,length] of [[1,81.9],[2,32.5],[4,25.5],[6,20.4],[8,12.2],[9,25.8],
 [10,20.1],[12,29.3],[14,61.7],[16,54.6],[18,54.9],[20,54],[21,13.4],[22,47.5]]){
 abHighwayOneOffsets.set(section,abLength);
 abLength+=length;
}
function bcRouteKilometre(record,segmentKm){
 const reference=bcReferences.get(record.ref+':'+record.section);
 if(!reference||!Number.isFinite(segmentKm))return null;
 const length=reference.reverse?reference.reverseLength:reference.length;
 const fraction=Math.max(0,Math.min(1,segmentKm/length));
 return {origin:reference.origin,km:reference.offset+(reference.reverse?1-fraction:fraction)*reference.length};
}
// BC LKI 202507, Hwy 1, printed pages 58–69. The Kamloops–Salmon Arm
// exit chain continues the Coquihalla numbering, using multiple signed exits.
const bcOneCoquihallaExits=[
 ['2052',.39,362],['2062',.95,369],['2062',4.95,374],
 ['2070',8.68,384],['2070',17.01,390],['2070',25.73,399],
 ['2078',10.59,411,11.39],['2078',76.98,478,77.54]
].map(([section,at,exit,opposite=at])=>{
 const offset=bcReferences.get('1:'+section).offset;
 return {km:offset+at,opposite:offset+opposite,exit};
});
function signedBCRoadPosition(measure){
 if(measure.ref!=='1'||measure.origin!=='Horseshoe Bay')return null;
 const nearby=bcOneCoquihallaExits.find(anchor=>measure.km>=anchor.km-.45&&measure.km<=anchor.opposite+.45);
 if(nearby){
  const exit=measure.section==='2075'&&nearby.exit===390?391:nearby.exit;
  return {exit};
 }
 const index=bcOneCoquihallaExits.findIndex(anchor=>anchor.km>measure.km);
 if(index<1)return null;
 const before=bcOneCoquihallaExits[index-1],after=bcOneCoquihallaExits[index];
 const ratio=(after.exit-before.exit)/(after.km-before.km);
 if(ratio<.65||ratio>1.5)return null;
 return {km:before.exit+(measure.km-before.km)*ratio};
}
function isMajorReference(ref,region){
 const number=Number(ref.match(/^\d+/)?.[0]);
 if(region==='CA-ON')return number>0&&(number<150||(number>=400&&number<=499));
 if(region==='CA-AB'&&[201,216].includes(number))return true;
 if(region==='CA-MB'&&[100,101].includes(number))return true;
 if(region==='CA-QB')return number>0&&number<1000;
 return number>0&&number<100;
}
function roadPositionFresh(){
 return !!lastPos&&!isDemo&&!!gpsTime&&Date.now()-gpsTime<=20000;
}
const roadNumber=value=>String(value??'').trim().match(/^(?:(?:ON|QC|MB|SK|AB|BC|PTH|Hwy|Highway|Autoroute|Route)[ -]?)?0*(\d{1,4}[A-Z]?)$/i)?.[1]?.toUpperCase()||'';
function liveRoadNumbers(){
 let road='';
 for(let i=routeRoads.length-1;i>=0;i--){
  if(routeRoads[i].at<=progress){road=routeRoads[i].road;break;}
 }
 return [...new Set(road.split(/[·;/]/).map(roadNumber).filter(Boolean))];
}
function kilometreBox([lon,lat],radius){
 const x=radius/Math.max(.2,Math.cos(lat*Math.PI/180));
 return [lon-x,lat-radius,lon+x,lat+radius].map(value=>+value.toFixed(6));
}
async function fetchRoadKilometres(source,coord,refs){
 const box=kilometreBox(coord,source.wfs ? .065 : .022);
 if(source.wfs){
  const query=new URLSearchParams({service:'wfs',version:'2.0.0',request:'GetFeature',typename:'ms:repere_km',srsname:'EPSG:4326',outputformat:'geojson',bbox:[box[1],box[0],box[3],box[2],'EPSG:4326'].join(','),count:'500'});
  const data=await getJSON(source.url+'?'+query,{},9000);
  return data.features?.map(f=>({ref:roadNumber(f.properties.norte),coord:f.geometry.coordinates,km:f.properties.affichnb,direction:f.properties.direction}))||[];
 }
 const query=new URLSearchParams({f:'json',where:source.measured&&refs.length?source.ref+' IN ('+refs.map(ref=>"'"+ref+"'").join(',')+')':'1=1',outFields:source.fields,outSR:'4326',resultRecordCount:source.point?'1500':'150'});
 if(source.measured)query.set('returnM','true');
 for(const [key,value] of Object.entries({geometry:box.join(','),geometryType:'esriGeometryEnvelope',inSR:'4326'}))query.set(key,value);
 let response;
 if(source.proxy){
  try{response=await getJSON(source.url+'?geometry='+encodeURIComponent(box.join(',')),{},9000);}
  catch{response=await getJSON('/.netlify/functions/bc-road-kilometres?geometry='+encodeURIComponent(box.join(',')),{},9000);}
 }else response=await getJSON(source.url+'/query?'+query,{},12000);
 if(response.error||!Array.isArray(response.features))throw Error('Road kilometre inventory unavailable');
 return response.features.flatMap(({attributes:a,geometry:g})=>{
  const ref=roadNumber(a[source.ref]||a.HIGHWAY_NUMBER),section=source.section?a[source.section]:null;
  if(!ref||!g)return [];
  if(source.point)return /^[LRC]1$/.test(a.LABEL_AND_OFFSET)?
   [{ref,section,coord:[g.x,g.y],km:a.Measure,direction:a.LABEL_AND_OFFSET}]:[];
  if(!g.paths?.length)return [];
  return [{ref,section,paths:g.paths,from:source.from?a[source.from]:0,to:a[source.to],direction:source.direction?a[source.direction]:null}];
 });
}
function roadLineMeasure(record,coord,measured){
 const k=Math.cos(coord[1]*Math.PI/180);
 let best=null,along=0;
 for(const line of record.paths)for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i],length=hav(a,b);
  const x=(b[0]-a[0])*k,y=b[1]-a[1],px=(coord[0]-a[0])*k,py=coord[1]-a[1];
  const t=Math.max(0,Math.min(1,(px*x+py*y)/(x*x+y*y||1)));
  const off=hav(coord,[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
  if(off<(best?.off??Infinity))best={off,along:along+length*t,km:measured&&Number.isFinite(a[2])&&Number.isFinite(b[2])?a[2]+(b[2]-a[2])*t:null};
  along+=length;
 }
 if(!best||best.off>75||along<=0)return null;
 if(!measured&&Number.isFinite(record.from)&&Number.isFinite(record.to)){
  if(Math.abs(Math.abs(record.to-record.from)*1000-along)>Math.max(250,along*.25))return null;
  best.km=record.from+(record.to-record.from)*best.along/along;
 }
 return Number.isFinite(best.km)||(!measured&&record.from===undefined&&record.to===undefined)?best:null;
}
function pointRoadMeasure(points,coord){
 const nearby=points.filter(p=>Number.isFinite(p.km)&&p.km>=0).map(p=>({...p,off:hav(p.coord,coord)})).sort((a,b)=>a.off-b.off);
 // Alberta publishes official points every 100 m. Interpolate only between
 // adjacent points on the same control section, with no connection over gaps.
 let matched=null;
 const groups=new Map();
 for(const p of nearby.filter(p=>p.off<=180)){
  const key=JSON.stringify([p.ref,p.section,p.direction]);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(p);
 }
 for(const group of groups.values()){
  group.sort((a,b)=>a.km-b.km);
  for(let i=1;i<group.length;i++){
   const a=group[i-1],b=group[i],span=(b.km-a.km)*1000;
   if(span<30||span>250||Math.abs(hav(a.coord,b.coord)-span)>60)continue;
   const result=roadLineMeasure({paths:[[[...a.coord,a.km],[...b.coord,b.km]]]},coord,true);
   if(result&&result.off<(matched?.off??45))matched={...a,...result};
  }
 }
 if(matched)return matched;
 if(nearby[0]?.off<=50)return nearby[0];
 if(coords.length<2||guidanceOffRoute)return null;
 const position=project(coord);
 if(position.off>65)return null;
 const anchors=nearby.filter(p=>p.off<18000).map(p=>({...p,...project(p.coord)})).filter(p=>p.off<=65);
 let best=null;
 for(const before of anchors.filter(p=>p.along<=position.along)){
  for(const after of anchors.filter(p=>p.along>position.along)){
   const span=after.along-before.along;
   if(before.ref!==after.ref||before.section!==after.section||before.direction!==after.direction||span>22000||span<50||
      Math.abs(Math.abs(after.km-before.km)*1000-span)>Math.max(150,span*.2))continue;
   if(span<(best?.span??Infinity))best={...before,span,km:before.km+(after.km-before.km)*(position.along-before.along)/span};
  }
 }
 return best;
}
function selectRoadMeasure(records,source,coord,refs){
 const matches=records.filter(record=>!refs.length||refs.includes(record.ref));
 if(source.point)return pointRoadMeasure(matches,coord);
 let best=null;
 for(const record of matches){
  const found=roadLineMeasure(record,coord,source.measured);
  if(!found)continue;
  const measure=source.provinceReference?bcRouteKilometre(record,found.km):found;
  if(measure&&found.off<(best?.off??Infinity))best={...record,...found,...measure};
 }
 return best;
}
let skHighwayReference,skHighwayRequest,skHighwayRetryAt=0;
function updateProvinceReference(badge){
 const refs=typeof watch==='undefined'||watch!==null&&!guidanceOffRoute?liveRoadNumbers():[];
 if(regionAt(lastPos)?.code!=='CA-SK'||(refs.length&&!refs.includes('1')))return false;
 if(!skHighwayReference&&!skHighwayRequest&&Date.now()>=skHighwayRetryAt){
  skHighwayRequest=getJSON('sk-highway-1-reference.json',{},8000)
   .then(reference=>{if(!reference.coordinates?.length)throw Error('Highway reference unavailable');skHighwayReference=reference;})
   .catch(()=>{skHighwayRetryAt=Date.now()+45000;})
   .finally(()=>{skHighwayRequest=null;updateKilometreMarker(lastKilometreMarkers);});
 }
 const measure=skHighwayReference&&roadLineMeasure({paths:[skHighwayReference.coordinates]},lastPos,false);
 if(!refs.length&&(!measure||measure.off>35))return false;
 badge.textContent=measure?'≈ '+(measure.along/1000).toFixed(1)+' km · MB':'km — · MB';
 badge.title='SK Highway 1 · distance along highway from the Manitoba–Saskatchewan boundary · © OpenStreetMap contributors';
 return true;
}
function refreshOfficialKilometre(badge,fallback){
 if(!roadPositionFresh())return;
 const region=regionAt(lastPos)?.code,source=kilometreSources[region];
 if(!source)return;
 const refs=watch!==null&&!guidanceOffRoute?liveRoadNumbers().filter(ref=>isMajorReference(ref,region)):[];
 if(updateProvinceReference(badge))return;
 const cell=lastPos.map(n=>Math.floor(n/.02)*.02+.01);
 const key=region+':'+refs.join(',') +':'+cell.join(',');
 let entry=kilometreCache.get(key);
 if(!entry||Date.now()>entry.expiry){
  if(kilometreCache.size>=24)kilometreCache.delete(kilometreCache.keys().next().value);
  entry={expiry:Date.now()+1800000};
  kilometreCache.set(key,entry);
  const requested=entry;
  fetchRoadKilometres(source,cell,refs).then(records=>{requested.records=records;}).catch(()=>{requested.expiry=Date.now()+45000;})
   .finally(()=>{if(kilometreCache.get(key)===requested&&lastPos&&regionAt(lastPos)?.code===region)updateKilometreMarker(lastKilometreMarkers);});
 }
 if(!entry.records||fallback&&fallback.d<=30)return;
 const measure=selectRoadMeasure(entry.records.filter(record=>isMajorReference(record.ref,region)),source,lastPos,refs);
 if(!measure||measure.km<0)return;
 if(region==='CA-AB'&&measure.ref==='1'&&abHighwayOneOffsets.has(Number(measure.section))){
  measure.km+=abHighwayOneOffsets.get(Number(measure.section));
  measure.origin='BC–Alberta boundary';
 }
 if(region==='CA-ON'&&measure.ref==='401'){
  let start=Infinity,end=-Infinity;
  for(const path of measure.paths)for(const point of path)if(Number.isFinite(point[2])){
   start=Math.min(start,point[2]);end=Math.max(end,point[2]);
  }
  if(start===0&&end>800){measure.km=end-measure.km;measure.origin='Windsor · western MTO reference';}
 }
 const signed=region==='CA-BC'?signedBCRoadPosition(measure):null;
 if(signed){
  badge.textContent=signed.exit?'Exit '+signed.exit:'≈ '+signed.km.toFixed(1)+' km';
  badge.title='BC Landmark Kilometre Inventory · Highway 1 · '+(signed.exit?'mapped exit near current position':'estimated from signed exits on the Coquihalla numbering corridor');
  return;
 }
 if(region==='CA-BC'&&measure.ref==='1'){
  // A nearby mapped milestone is independent of the provincial LKI origin.
  // Do not substitute a cumulative LKI distance for the signed kilometre.
  if(!fallback){badge.textContent='km —';badge.title='BC Highway 1 · signed road kilometre unavailable here';}
  return;
 }
 const localSection=region==='CA-AB'&&!measure.origin;
 badge.textContent='≈ '+measure.km.toFixed(1)+' km'+(localSection?' · '+measure.ref+':'+measure.section:'');
 badge.title=source.name+' · Highway '+measure.ref+(measure.section!=null?' · reference section '+measure.section:'')+(measure.origin?' · distance from '+measure.origin:'')+' · approximate position';
}
