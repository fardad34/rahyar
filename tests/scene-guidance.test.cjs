const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function loadPart(file,from,to,context={}){
 const source=fs.readFileSync('dist/'+file,'utf8');
 vm.createContext(context);
 vm.runInContext(source.slice(source.indexOf(from),source.indexOf(to)),context);
 return context;
}

test('posted grade requires its percent and direction, and warns the traffic facing the sign',()=>{
 const {mappedGradeSigns}=loadPart('road-map-markers.js','function mappedGradeSigns','async function refreshRoadMapMarkers');
 const sign=(id,tags)=>({type:'node',id,lat:51,lon:-117,tags});
 const results=mappedGradeSigns([
  sign(1,{traffic_sign:'downhill 8%',direction:'E'}),
  sign(2,{traffic_sign:'uphill 6%'}),
  sign(3,{incline:'10%',direction:'W'}),
  sign(4,{traffic_sign:'uphill 3.5%',direction:'S'})
 ]);
 assert.equal(results.length,2);
 assert.equal(results[0].value,-8);
 assert.equal(results[0].bearing,270);
 assert.equal(results[1].value,3.5);
 assert.equal(results[1].bearing,0);
});

test('Exit 53 is promoted when competitive and stays selectable when slower',()=>{
 const {bcHighwayOption,markBC17Option}=loadPart('app.js','const BC_17_OPTION','function leadingBypass',{window:{},routeRetracesItself:()=>false});
 const route=(exit,duration)=>({duration,legs:[{steps:[{ref:'TCH 1'},{exits:exit},{ref:'BC 17'}]}]});
 const ordinary=route('52',1000);
 const competitive=route('53',1030);
 const slower=route('53',1250);
 assert.ok(bcHighwayOption([-122.65,49.16],[-122.95,49.16]));
 assert.equal(bcHighwayOption([-122.8,49.16],[-122.95,49.16]),null);
 assert.match(bcHighwayOption([-122.95,49.16],[-122.65,49.16]).name,/Eastbound/);
 const ranked=[ordinary];
 markBC17Option(ranked,[competitive]);
 assert.deepEqual(ranked,[competitive,ordinary]);
 const choices=[ordinary];
 markBC17Option(choices,[slower]);
 assert.deepEqual(choices,[ordinary,slower]);
});

test('roads with different urban exits can survive similarity filtering',()=>{
 const {distinctUrbanApproach}=loadPart('route-segmentation.js','function distinctUrbanApproach','function distinctVehicleAlternatives');
 const route=exit=>({legs:[{steps:[{distance:10000,exits:'100'},{distance:1000,exits:exit,ref:'BC 17'}]}]});
 assert.equal(distinctUrbanApproach(route('53'),route('52')),true);
 assert.equal(distinctUrbanApproach(route('53'),route('53')),false);
});

test('junction cards show the route branch when lane data is missing or incompatible',()=>{
 const {junctionSceneKey,junctionSide,junctionStrokes}=loadPart('junction-preview.js','const junctionScenes','function isLoopRamp');
 assert.equal(junctionSceneKey('off ramp','right',false),'exit-right');
 assert.equal(junctionSceneKey('fork','left',false),'fork');
 assert.equal(junctionSceneKey('off ramp','right',true),'cloverleaf');
 assert.equal(junctionSceneKey('on ramp','right',false),'entrance');
 assert.equal(junctionSceneKey('merge','left',false),'merge');
 assert.equal(junctionSceneKey('underpass',null,false),'underpass');
 assert.equal(junctionSide({instruction:'Take the exit on the left'},0),'left');
 const asset={count:3,direction:'branch',paths:{2:'lane'}};
 assert.equal(junctionStrokes(asset,null,false).paths[0],'branch');
 assert.equal(junctionStrokes(asset,[{},{}],false).confirmed,false);
 assert.equal(junctionStrokes(asset,[{},{},{selected:true}],false).paths[0],'lane');
 assert.equal(junctionStrokes(asset,[{selected:true},{},{}],true).confirmed,true);
});

test('portrait phone guidance leaves room for the map and fits above the trip sheet',()=>{
 const {junctionCardSize}=loadPart('junction-preview.js','function junctionCardSize','function createJunctionPreview');
 const size=junctionCardSize(520,390,390,844);
 assert.ok(size.visible&&size.width<180&&size.height<=254);
 assert.equal(junctionCardSize(145,390,390,844).height,145);
 assert.equal(junctionCardSize(90,390,390,844).visible,false);
 assert.equal(junctionCardSize(520,640,1024,768).height,410);
});

test('a nearby Petro-Pass remains visible when its forecourt is beside the routed highway',()=>{
 const {petroPassInRange}=loadPart('place-graphics.js','function petroPassInRange','function updateBrands');
 assert.equal(petroPassInRange(80,{off:380,along:950},1000,180),true);
 assert.equal(petroPassInRange(470,{off:410,along:1200},1000,15),true);
 assert.equal(petroPassInRange(475,{off:520,along:1200},1000,15),true);
 assert.equal(petroPassInRange(250,{off:250,along:920},1000,130),false);
 assert.equal(petroPassInRange(640,{off:480,along:1650},1000,25),true);
 assert.equal(petroPassInRange(2200,{off:480,along:3200},1000,25),false);
 const facilities=require('../dist/facility-catalog.json').facilities;
 const brandon=facilities.find(f=>f.sourceId==='brandon-210-highland');
 const dryden=facilities.find(f=>f.sourceId==='dryden-petro-pass');
 assert.equal(brandon?.commercialDiesel,true);
 assert.equal(dryden?.brand,'Petro-Pass');
 assert.ok(facilities.some(f=>f.sourceId==='N9284334824'&&f.coord[1]<brandon.coord[1]-.05));
});

test('brand markers add one waypoint only after a quick second tap during a signed-in trip',()=>{
 let clock=0;
 const added=[];
 const context={watch:7,dest:{coord:[-97,50]},isDemo:false,performance:{now:()=>clock},
  window:{rahyarMapFirst:true,RahyarCloud:{user:{id:'driver'}},RahyarTripExtras:{add:place=>added.push(place)}}};
 const {bindBrandStop}=loadPart('place-graphics.js','function bindBrandStop','function brandPinAt',context);
 const marker=new EventTarget();
 bindBrandStop(marker,{name:'Walmart',coord:[-97.1,49.9]});
 function tap(at){
  clock=at;
  const event=new Event('click');
  Object.defineProperty(event,'detail',{value:1});
  marker.dispatchEvent(event);
 }
 tap(30);
 assert.equal(added.length,0);
 tap(600);
 assert.equal(added.length,0);
 tap(810);
 assert.equal(added.length,1);
 assert.equal(added[0].name,'Walmart');
 tap(900);
 context.watch=null;
 tap(970);
 assert.equal(added.length,1);
});

test('truck-stop confirmation uses the traveled route direction and puts forward reports on its right shoulder',()=>{
 const context={watch:1,coords:[[0,0],[1,0]],guidanceOffRoute:false,routeLength:1000,gpsTravelHeading:270,
  project:()=>({along:500,off:12}),
  pointOnRoute:at=>[at/1000,0],bearingBetween:()=>90};
 const {passingStopHeading,reportedDirection}=loadPart('shared-map-places.js','const cardinalDirections','function truckIcon',context);
 const {truckStopSide}=loadPart('place-graphics.js','function truckStopSide','function alignRoadside');
 const heading=passingStopHeading([.5,0]);
 assert.equal(reportedDirection('forward',heading),'Eastbound');
 assert.equal(reportedDirection('return',heading),'Westbound');
 assert.equal(reportedDirection('both',heading),'Both');
 assert.equal(truckStopSide(heading,'Eastbound'),1);
 assert.equal(truckStopSide(heading,'Westbound'),-1);
 assert.equal(truckStopSide(270,'Westbound'),1);
 assert.equal(truckStopSide(heading,'Both'),1);
 context.guidanceOffRoute=true;
 assert.equal(passingStopHeading([.5,0]),270);
});

test('brand priority distinguishes adjacent cardlocks and keeps a forecourt accessible from the highway',()=>{
 const c={hav:(a,b)=>Math.abs(a[0]-b[0])*1000};
 const {placeBrand,hasVisibleLogo}=loadPart('place-graphics.js','const brands=','function bindBrandStop',c);
 const coop={brand:'Co‑op',name:'Co-op Cardlock',kind:'truck',coord:[0,0]};
 const bvd={brand:'BVD',kind:'truck',coord:[.01,0]};
 assert.equal(placeBrand(coop).icon,'coop');
 assert.equal(placeBrand({name:'Independent Cardlock'}),undefined);
 c.coop=coop;vm.runInContext('activeLogos.push({coord:coop.coord,brand:placeBrand(coop)})',c);
 assert.equal(hasVisibleLogo(coop),true);
 assert.equal(hasVisibleLogo(bvd),false);
 assert.equal(hasVisibleLogo({name:'Truck stop',kind:'truck',coord:[.01,0]}),true);
 assert.equal(hasVisibleLogo({name:'Rest area',kind:'rest',coord:[.01,0]}),false);
 const {petroPassInRange}=loadPart('place-graphics.js','function petroPassInRange','function updateBrands');
 assert.equal(petroPassInRange(1200,{off:720,along:1980},0,20),true);
});
