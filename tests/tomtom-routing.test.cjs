'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {buildRequest,convert,maneuver}=require('../api/tomtom-route.cjs'),route=require('../api/route');
const truck={locations:[{lat:43.65,lon:-79.38},{lat:45.5,lon:-73.56}],costing:'truck',costing_options:{truck:{height:4.15,width:2.6,length:23,weight:39.5,axle_load:9,axle_count:5,hazmat:false}},alternates:2};
const point=(n)=>({latitude:43+n*.001,longitude:-79});
function fixture(){return {routes:[{summary:{lengthInMeters:1000,travelTimeInSeconds:100},legs:[{summary:{lengthInMeters:1000,travelTimeInSeconds:100},points:[point(0),point(1),point(2),point(3)]}],guidance:{instructions:[{point:point(0),pointIndex:0,routeOffsetInMeters:0,travelTimeInSeconds:0,maneuver:'DEPART',street:'A'},{point:point(2),pointIndex:2,routeOffsetInMeters:700,travelTimeInSeconds:70,maneuver:'TAKE_EXIT',exitNumber:'53',street:'B',roadNumbers:['17']},{point:point(3),pointIndex:3,routeOffsetInMeters:1000,travelTimeInSeconds:100,maneuver:'ARRIVE'}]}}]};}
test('TomTom request uses a fixed host, exact truck dimensions and kg conversion; alternatives and exclusions retained',()=>{const r=buildRequest(route.validate({...truck,exclude_locations:[{lat:44,lon:-80}]}),'test_key_123456789');assert.equal(r.url.hostname,'api.tomtom.com');const q=r.url.searchParams;assert.equal(q.get('travelMode'),'truck');assert.equal(q.get('vehicleHeight'),'4.15');assert.equal(q.get('vehicleWeight'),'39500');assert.equal(q.get('vehicleAxleWeight'),'9000');assert.equal(q.get('vehicleNumberOfAxles'),'5');assert.equal(q.get('maxAlternatives'),'2');assert.equal(JSON.parse(r.options.body).avoidAreas.rectangles.length,1);});
test('TomTom never guesses unspecified hazmat classes and refuses absent/invalid keys',()=>{assert.throws(()=>buildRequest(route.validate(truck),''),/key/);assert.throws(()=>buildRequest(route.validate({...truck,costing_options:{truck:{...truck.costing_options.truck,hazmat:true}}}),'test_key_123456789'),/exact hazardous cargo/);});
test('TomTom conversion preserves native geometry, maneuver distances/times and exit numbers',()=>{const r=convert(fixture()).routes[0];assert.equal(r.distance,1000);assert.equal(r.duration,100);assert.equal(r.legs[0].steps.reduce((n,s)=>n+s.distance,0),1000);assert.equal(r.legs[0].steps[1].exits,'53');assert.equal(r.legs[0].steps[1].maneuver.type,'off ramp');assert.equal(r.legs[0].steps[0].geometry.coordinates.length,3);assert.deepEqual(r.geometry.coordinates,fixture().routes[0].legs[0].points.map(p=>[p.longitude,p.latitude]));});
test('TomTom conversion handles waypoint offsets and rejects missing guidance/unaligned geometry',()=>{const f=fixture(),r=f.routes[0];r.legs=[{summary:{lengthInMeters:700,travelTimeInSeconds:70},points:[point(0),point(1),point(2)]},{summary:{lengthInMeters:300,travelTimeInSeconds:30},points:[point(2),point(3)]}];const c=convert(f).routes[0];assert.equal(c.legs.length,2);assert.equal(c.legs[1].steps[0].distance,300);delete r.guidance;assert.throws(()=>convert(f),/navigation instructions/);const bad=fixture();bad.routes[0].guidance.instructions[1].point=point(999);assert.throws(()=>convert(bad),/aligned safely/);});
test('TomTom maps documented ramps, sharp turns, roundabout and U-turn instructions',()=>{const m=v=>maneuver({maneuver:v,point:point(0)});assert.equal(m('ENTER_FREEWAY').type,'on ramp');assert.equal(m('SHARP_LEFT').modifier,'sharp left');assert.equal(m('TRY_MAKE_UTURN').modifier,'uturn');assert.equal(m('ROUNDABOUT_RIGHT').type,'roundabout');});
test('TomTom gateway cannot leak a key through provider errors and never falls back',async()=>{const old=global.fetch;let calls=0,result;try{global.fetch=async()=>{calls++;return {ok:false,status:403,json:()=>({key:'secret'})}};const res={setHeader(){},status(n){this.code=n;return this},json(x){result=x;return this}};await route({method:'POST',headers:{'x-rahyar-tomtom-key':'test_key_123456789'},body:{...truck,provider:'tomtom'}},res);assert.equal(res.code,403);assert.equal(calls,1);assert(!JSON.stringify(result).includes('secret'));}finally{global.fetch=old;}});
test('TomTom selection preserves custom providers and blocks usage after 1000 monthly requests',()=>{const store=new Map(),c={URL,Date,window:{},document:{readyState:'loading',addEventListener(){}},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)}};vm.createContext(c);vm.runInContext(fs.readFileSync('dist/routing-settings.js','utf8'),c);const s=c.window.RahyarRoutingSettings;assert.equal(s.getProvider(),'valhalla');store.set('rahyar.tomtom-key','test_key_123456789');assert.equal(s.getProvider(),'tomtom');store.set('rahyar.routingEndpoint','https://example.com/route');assert.equal(s.getProvider(),'valhalla');store.set('rahyar.routingProvider','tomtom');for(let i=0;i<1000;i++)assert.equal(s.takeTomTomRequest(),'test_key_123456789');assert.throws(()=>s.takeTomTomRequest(),/limit reached/);});
test('TomTom instruction points between provider vertices retain intervening road geometry',()=>{const f=fixture();f.routes[0].guidance.instructions[1].point=point(1.5);const r=convert(f).routes[0];assert.deepEqual(r.legs[0].steps[0].geometry.coordinates,[[-79,43],[-79,43.001],[-79,43.0015]]);assert.deepEqual(r.legs[0].steps[1].geometry.coordinates,[[-79,43.0015],[-79,43.002],[-79,43.003]]);});

test('ordinary TomTom requests use GET while avoidance polygons use POST',()=>{
 const ordinary=buildRequest(route.validate(truck),'test_key_123456789');
 assert.equal(ordinary.options.method,'GET');
 assert.equal(ordinary.options.body,undefined);
 assert.equal(ordinary.url.searchParams.get('sectionType'),'speedLimit');
 const avoid=buildRequest(route.validate({...truck,exclude_locations:[{lat:44,lon:-80}]}),'test_key_123456789');
 assert.equal(avoid.options.method,'POST');
 assert.equal(JSON.parse(avoid.options.body).avoidAreas.rectangles.length,1);
});
test('TomTom speed limits preserve validated index ranges of the original route',()=>{
 const data=fixture();data.routes[0].sections=[
  {sectionType:'SPEED_LIMIT',startPointIndex:0,endPointIndex:2,maxSpeedLimitInKmh:90},
  {sectionType:'SPEED_LIMIT',startPointIndex:2,endPointIndex:3,maxSpeedLimitInKmh:70},
  {sectionType:'SPEED_LIMIT',startPointIndex:2,endPointIndex:99,maxSpeedLimitInKmh:60}
 ];
 assert.deepEqual(convert(data).routes[0].speedLimits,[{first:0,last:2,limit:90},{first:2,last:3,limit:70}]);
});

test('the toll preference reaches TomTom and toll sections remain identifiable',()=>{
 const request=buildRequest(route.validate({...truck,avoidTolls:true}),'test_key_123456789');
 assert.equal(request.url.searchParams.get('avoid'),'tollRoads');
 assert.deepEqual(request.url.searchParams.getAll('sectionType'),['speedLimit','toll']);
 const data=fixture();data.routes[0].sections=[{sectionType:'TOLL',startPointIndex:0,endPointIndex:2}];
 assert.equal(convert(data).routes[0].hasTolls,true);
});

test('TomTom coalesces exact requests and preserves distinct vehicle profiles and off-route refreshes',async()=>{
 let requests=0,charged=0;
 const c={structuredClone,avoidTollHighways:()=>false,guidanceOffRoute:false,window:{RahyarRoutingSettings:{
  getProvider:()=>'tomtom',getTomTomKey:()=>'test',takeTomTomRequest:()=>{charged++;return 'test';}
 }},getJSON:async()=>({routes:[{distance:++requests}]})};
 vm.createContext(c);vm.runInContext(fs.readFileSync('dist/truck-routing.js','utf8'),c);
 const [first,second]=await Promise.all([c.vehicleRoutingRequest(truck),c.vehicleRoutingRequest(truck)]);
 first.routes[0].distance=0;
 assert.equal(second.routes[0].distance,1);
 assert.equal((await c.vehicleRoutingRequest(truck)).routes[0].distance,1);
 await c.vehicleRoutingRequest({...truck,costing:'auto'});
 c.guidanceOffRoute=true;
 await c.vehicleRoutingRequest(truck);
 assert.equal(charged,3);
 assert.equal(requests,3);
});

test('near the device limit, optional TomTom traffic is held back without charging an active reroute',()=>{
 const objects=new Map([['rahyar.tomtom-key','test_key_123456789'],['rahyar.tomtom-routing-usage',JSON.stringify({month:new Date().toISOString().slice(0,7),count:900})]]);
 const c={URL,Date,window:{},document:{readyState:'loading',addEventListener(){}},localStorage:{getItem:key=>objects.get(key)||null,setItem:(key,value)=>objects.set(key,value)}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('dist/routing-settings.js','utf8'),c);
 const {takeTomTomRequest}=c.window.RahyarRoutingSettings;
 assert.throws(()=>takeTomTomRequest('local-corridor'),{code:'TomTomOptionalBudget'});
 assert.equal(JSON.parse(objects.get('rahyar.tomtom-routing-usage')).count,900);
 assert.equal(takeTomTomRequest('off-route'),'test_key_123456789');
 assert.deepEqual(JSON.parse(objects.get('rahyar.tomtom-routing-usage')).reasons,{'off-route':1});
});

test('TomTom shares near-identical endpoints without rounding actual requests or intermediate stops',async()=>{
 const received=[];
 const c={structuredClone,avoidTollHighways:()=>false,window:{RahyarRoutingSettings:{
  getProvider:()=>'tomtom',getTomTomKey:()=>'test',takeTomTomRequest:()=> 'test'
 }},getJSON:async(url,options)=>{received.push(JSON.parse(options.body));return {routes:[]};}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('dist/truck-routing.js','utf8'),c);
 const request={...truck,locations:[{lat:49.0001,lon:-97},{lat:50,lon:-98},{lat:51,lon:-99}]};
 await c.vehicleRoutingRequest(request);
 await c.vehicleRoutingRequest({...request,locations:[{lat:49.0002,lon:-97},...request.locations.slice(1)]});
 assert.equal(received.length,1);
 assert.equal(received[0].locations[0].lat,49.0001);
 await c.vehicleRoutingRequest({...request,locations:[request.locations[0],{lat:50.0002,lon:-98},request.locations[2]]});
 assert.equal(received.length,2);
});

test('a saved TomTom route survives reload for 24 hours and manual refresh bypasses it',async()=>{
 const storage=new Map();
 let now=100000,requests=0;
 const load=()=>{
  const context=vm.createContext({structuredClone,Date:{now:()=>now},avoidTollHighways:()=>false,
   localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
   window:{RahyarCloud:{user:{id:'driver'}},RahyarRoutingSettings:{
    getProvider:()=>'tomtom',getTomTomKey:()=>'example-credential',takeTomTomRequest:()=>'example-credential'
   }},getJSON:async()=>({routes:[{distance:++requests}]})});
  vm.runInContext(fs.readFileSync('dist/truck-routing.js','utf8'),context);
  return context;
 };
 assert.equal((await load().vehicleRoutingRequest(truck)).routes[0].distance,1);
 now+=24*60*60*1000-1;
 assert.equal((await load().vehicleRoutingRequest(truck)).routes[0].distance,1);
 now++;
 const session=load();
 assert.equal((await session.vehicleRoutingRequest(truck)).routes[0].distance,2);
 session.clearTomTomRouteCache();
 assert.equal((await session.vehicleRoutingRequest(truck)).routes[0].distance,3);
 assert(![...storage.values()].some(value=>value.includes('example-credential')));
});

test('TomTom 429 switches to Valhalla until Retry-After and resumes without clearing the trip',async()=>{
 const calls=[],storage=new Map();
 let now=100000,rejected=false;
 const c=vm.createContext({structuredClone,Date:{now:()=>now},document:{},
  localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
  avoidTollHighways:()=>false,window:{RahyarRoutingSettings:{
   getProvider:()=>'tomtom',getTomTomKey:()=>'test',takeTomTomRequest:()=> 'test'
  }},getJSON:async (url,options)=>{
   const body=JSON.parse(options.body);
   calls.push({url,body});
   if(body.provider==='tomtom'&&!rejected){rejected=true;throw Object.assign(new Error('Quota'),{status:429,retryAfter:'120'});}
   return {routes:[{distance:42}]};
  }
 });
 vm.runInContext(fs.readFileSync('dist/truck-routing.js','utf8'),c);
 const fallback=await c.vehicleRoutingRequest(truck);
 assert.equal(fallback.rahProviderFallback,true);
 assert.equal(calls.length,2);
 assert.equal(calls[1].body.costing,'truck');
 assert.deepEqual(calls[1].body.costing_options,truck.costing_options);
 await c.vehicleRoutingRequest({...truck,alternates:1});
 assert.deepEqual(calls.map(call=>call.body.provider),['tomtom',undefined,undefined]);
 now+=120000;
 assert.equal((await c.vehicleRoutingRequest(truck)).rahProviderFallback,undefined);
 assert.equal(calls.at(-1).body.provider,'tomtom');
});
