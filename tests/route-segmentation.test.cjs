const {test}=require('node:test');const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function ctx(){const c={loadCatalog:async()=>[{country:'CA',coord:[1,0]},{country:'CA',coord:[3,0]}],hav:(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])*100000};vm.createContext(c);vm.runInContext(fs.readFileSync('dist/route-segmentation.js','utf8'),c);return c;}
function route(a,b){return {distance:100000,duration:3600,geometry:{coordinates:[a,b]},legs:[{steps:[{distance:100000,duration:3600,maneuver:{type:'depart'}},{distance:0,duration:0,maneuver:{type:'arrive'}}]}]};}
test('segmentation returns one continuous vehicle-routed shape with original waypoint legs',async()=>{
 const c=ctx();let calls=0;const result=await c.requestSegmentedVehicleRoute([[0,0],[2,0],[4,0]],async([a,b])=>{calls++;if(b[0]-a[0]>1)throw Object.assign(Error('limit'),{code:'DistanceExceeded'});return [route(a,b)];});
 assert.equal(result.segmentCount,4);assert.equal(result.distance,400000);assert.equal(result.duration,14400);assert.equal(result.legs.length,2);assert.deepEqual(JSON.parse(JSON.stringify(result.geometry.coordinates)),[[0,0],[1,0],[2,0],[3,0],[4,0]]);assert(calls<=6);assert.equal(result.legs.flatMap(l=>l.steps).reduce((n,s)=>n+s.distance,0),result.distance);assert.equal(result.legs.flatMap(l=>l.steps).reduce((n,s)=>n+s.duration,0),result.duration);
});
test('segment budget and disconnected joins fail explicitly rather than drawing unverified gaps',async()=>{
 const c=ctx();await assert.rejects(c.requestSegmentedVehicleRoute([[0,0],[4,0]],async()=>{throw Object.assign(Error('limit'),{code:'DistanceExceeded'});},{maxRequests:1}),e=>e.code==='SegmentBudgetExceeded');
 let n=0;await assert.rejects(c.requestSegmentedVehicleRoute([[0,0],[1,0],[2,0]],async([a,b])=>{n++;if(n===2)return [route([1.5,0],b)];if(n>2)return [];return [route(a,b)];}),e=>e.code==='DisconnectedSegments');
});
test('long sections split before hitting the public provider limit and preserve the vehicle router',async()=>{const c=ctx();let calls=0;const result=await c.requestSegmentedVehicleRoute([[0,0],[4,0]],async([a,b])=>{calls++;assert(Math.abs(b[0]-a[0])<=3);return [route(a,b)];},{maxSectionMeters:300000});assert.equal(calls,2);assert.equal(result.segmentCount,2);assert.equal(result.legs.length,1);});
test('a timed-out long section is split into shorter routed legs instead of aborting the journey',async()=>{const c=ctx();let calls=0;const r=await c.requestSegmentedVehicleRoute([[0,0],[4,0]],async([a,b])=>{calls++;if(b[0]-a[0]>3)throw Object.assign(Error('timeout'),{name:'TimeoutError'});return [route(a,b)];},{maxSectionMeters:Infinity});assert.equal(calls,3);assert.equal(r.segmentCount,2);});
test('artificial split-city excursion is removed only by a shorter real vehicle route',async()=>{
 const c=ctx();const step=(a,b,d)=>({distance:d,duration:d/20,maneuver:{type:'turn'},geometry:{coordinates:[a,b]}});
 const a={distance:200000,duration:10000,legs:[{steps:[step([0,0],[1,0],50000),step([1,0],[1,1],150000)]}],geometry:{coordinates:[[0,0],[1,0],[1,1]]}};
 const b={distance:200000,duration:10000,legs:[{steps:[step([1,1],[2,0],150000),step([2,0],[3,0],50000)]}],geometry:{coordinates:[[1,1],[2,0],[3,0]]}};
 const result=await c.bypassArtificialStops([a,b],async([x,y])=>[{distance:100000,duration:5000,legs:[{steps:[step(x,y,100000)]}],geometry:{coordinates:[x,y]}}]);assert.equal(result.length,1);assert.equal(result[0].distance,200000);assert(!result[0].geometry.coordinates.some(p=>p[1]===1));
 const retained=await c.bypassArtificialStops([a,b],async()=>{throw Error('provider down')});assert.equal(retained.length,2);
});
test('long journeys retain real section alternatives with all original waypoint legs',async()=>{
 const c=ctx();let calls=0;
 const result=await c.requestSegmentedVehicleRoute([[0,0],[2,0],[4,0]],async([a,b])=>{
  calls++;if(b[0]-a[0]>1)throw Object.assign(Error('limit'),{code:'DistanceExceeded'});
  const primary=route(a,b),alternate=route(a,b);alternate.distance=120000;alternate.duration=4000;
  alternate.geometry.coordinates=[a,[(a[0]+b[0])/2,.2],b];alternate.legs[0].steps[0].distance=120000;alternate.legs[0].steps[0].duration=4000;
  return [primary,alternate];
 },{alternativeCount:2});
 assert.equal(result.alternativeRoutes.length,2);assert(calls<=6,'retaining alternatives must not add network requests');
 for(const alt of result.alternativeRoutes){assert.equal(alt.legs.length,2);assert.equal(alt.distance,420000);assert.equal(alt.duration,14800);assert(alt.geometry.coordinates.some(p=>p[0]===2&&p[1]===0));assert(alt.geometry.coordinates.some(p=>p[1]===.2));assert.equal(alt.legs.flatMap(l=>l.steps).reduce((n,s)=>n+s.distance,0),alt.distance);}
});
test('single provider option never produces invented alternatives and disconnected alternate snaps are rejected',async()=>{
 const c=ctx();const result=await c.requestSegmentedVehicleRoute([[0,0],[1,0],[2,0]],async([a,b])=>[route(a,b)],{alternativeCount:2});assert.equal(result.alternativeRoutes.length,0);
 const invalid=await c.requestSegmentedVehicleRoute([[0,0],[1,0]],async([a,b])=>[route(a,b),route([.1,0],b)],{alternativeCount:2});assert.equal(invalid.alternativeRoutes.length,0);
});
test('public routing entry requests truck alternatives for every user-waypoint leg',async()=>{
 const c=ctx(),requests=[];c.location={hostname:'rahyar.test'};c.regionAt=()=>({country:'CA'});
 c.getJSON=async url=>{const r=JSON.parse(new URL(url).searchParams.get('json'));requests.push(r);const [a,b]=r.locations.map(p=>[p.lon,p.lat]);const second=route(a,b);second.geometry.coordinates=[a,[(a[0]+b[0])/2,.1],b];return {code:'Ok',routes:[route(a,b),second]};};
 vm.runInContext(fs.readFileSync('dist/truck-routing.js','utf8'),c);
 vm.runInContext('activeTruckProfile={height:4.15,width:2.6,length:23,weight:39.5,axle_load:9,axle_count:5}',c);
 const routes=await c.requestRoadRoutes([[0,0],[1,0],[2,0]],2,undefined,undefined,true);
 assert.equal(routes.length,3);assert.equal(requests.length,2);
 for(const r of requests){assert.equal(r.alternates,2);assert.equal(r.costing,'truck');assert.equal(r.costing_options.truck.height,4.15);assert.equal(r.costing_options.truck.weight,39.5);}
 for(const r of routes)assert.equal(r.legs.length,2);
});
test('city-bypass bridge alternatives survive merging back into a long route',async()=>{
 const c=ctx();c.loadCatalog=async()=>[{coord:[1,1],country:'CA'}];const step=(a,b,d)=>({distance:d,duration:d/20,maneuver:{type:'turn'},geometry:{coordinates:[a,b]}});const make=steps=>({distance:steps.reduce((n,s)=>n+s.distance,0),duration:steps.reduce((n,s)=>n+s.duration,0),geometry:{coordinates:steps.flatMap(s=>s.geometry.coordinates)},legs:[{steps}]});
 const a=make([step([0,0],[1,0],50000),step([1,0],[1,1],150000)]),b=make([step([1,1],[2,0],150000),step([2,0],[3,0],50000)]),bridge=make([step([1,0],[2,0],100000)]),option=make([step([1,0],[1.5,.5],65000),step([1.5,.5],[2,0],65000)]);
 let calls=0;const result=await c.requestSegmentedVehicleRoute([[0,0],[3,0]],async([x,y])=>{calls++;if(x[0]===0&&y[0]===3)throw Object.assign(Error('limit'),{code:'DistanceExceeded'});if(y[1]===1)return[a];if(x[1]===1)return[b];return [bridge,option];},{alternativeCount:2});
 assert.equal(calls,4);assert.equal(result.distance,200000);assert.equal(result.alternativeRoutes.length,1);assert.equal(result.alternativeRoutes[0].distance,230000);assert(result.alternativeRoutes[0].geometry.coordinates.some(p=>p[1]===.5));assert(!result.alternativeRoutes[0].geometry.coordinates.some(p=>p[1]===1));
});
test('bounded corridor discovery retains truck dimensions and user exclusions; optional failure never removes the valid route',async()=>{
 const c=ctx();vm.runInContext(fs.readFileSync('dist/truck-routing.js','utf8'),c);const base=route([0,0],[4,0]);base.geometry.coordinates=[[0,0],[1,0],[2,0],[3,0],[4,0]];const north=route([0,0],[4,0]);north.geometry.coordinates=[[0,0],[1,1],[2,1],[3,1],[4,0]];const south=route([0,0],[4,0]);south.geometry.coordinates=[[0,0],[1,-1],[2,-1],[3,-1],[4,0]];
 const request={costing:'truck',costing_options:{truck:{height:4.15,weight:39.5}},exclude_locations:[{lon:-1,lat:-1}],alternates:2},calls=[];
 const result=await c.diversifyVehicleRoutes(request,[base],async body=>{calls.push(body);return {code:'Ok',routes:[calls.length===1?north:south]};});assert.equal(result.length,3);assert.equal(calls.length,2);for(const call of calls){assert.equal(call.costing_options.truck.height,4.15);assert.equal(call.costing_options.truck.weight,39.5);assert.deepEqual(call.exclude_locations[0],{lon:-1,lat:-1});assert(call.exclude_locations.length<=12);}assert.equal(request.exclude_locations.length,1);
 let deniedCalls=0;const denied=await c.diversifyVehicleRoutes(request,[base],async()=>{deniedCalls++;return {code:'Ok',routes:[north]};},()=>false);assert.equal(deniedCalls,0);assert.equal(denied.length,1);
 const failed=await c.diversifyVehicleRoutes(request,[base],async()=>{throw Error('offline');});assert.equal(failed.length,1);
});
test('long-route optional discovery shares the request budget and has at most four extra calls',async()=>{const c=ctx();let extras=0;const progress=[];await c.requestSegmentedVehicleRoute([[0,0],[1,0]],async([a,b],reserve)=>{while(reserve())extras++;return[route(a,b)];},{onProgress:n=>progress.push(n)});assert.equal(extras,4);assert.equal(progress.at(-1),5);assert(progress.at(-1)<=48);});
test('upcoming corridor alternatives replace the near section while preserving exact routed suffix distance and maneuvers',async()=>{
 const c=ctx(),steps=Array.from({length:8},(_,i)=>({distance:100000,duration:3600,maneuver:{type:i?'continue':'depart'},geometry:{coordinates:[[i,0],[i+1,0]]}}));steps.push({distance:0,duration:0,maneuver:{type:'arrive'},geometry:{coordinates:[[8,0],[8,0]]}});const base={distance:800000,duration:28800,geometry:{coordinates:Array.from({length:9},(_,i)=>[i,0])},legs:[{steps}]};
 const alt={distance:120000,duration:4000,geometry:{coordinates:[[0,0],[.4,.3],[.8,0],[1,0]]},legs:[{steps:[{distance:120000,duration:4000,maneuver:{type:'depart'}},{distance:0,duration:0,maneuver:{type:'arrive'}}]}]};let asked;
 const result=await c.requestUpcomingCorridors(base,[0,0],async pair=>{asked=pair;return[alt];});assert.deepEqual(JSON.parse(JSON.stringify(asked)),[[0,0],[1,0]]);assert.equal(result.length,1);assert.equal(result[0].distance,820000);assert.equal(result[0].duration,29200);assert.equal(result[0].localCorridor,true);assert.equal(result[0].legs.length,1);assert.deepEqual(Array.from(result[0].geometry.coordinates.at(-1)),[8,0]);assert.equal(base.distance,800000);
 const wrong={...alt,geometry:{coordinates:[[0,0],[1,.3],[1,0]]}};assert.equal((await c.requestUpcomingCorridors(base,[0,0],async()=>[wrong])).length,0,'do not splice an alternative approaching the join in an incompatible direction');
});
test('nearby corridor search never skips an unpassed user waypoint',async()=>{
 const c=ctx();let calls=0;const base={distance:800000,legs:[{distance:50000,steps:[{distance:50000,geometry:{coordinates:[[0,0],[.5,0]]}}]},{distance:750000,steps:[{distance:750000,geometry:{coordinates:[[.5,0],[8,0]]}}]}]};const result=await c.requestUpcomingCorridors(base,[0,0],async()=>{calls++;return [];});assert.equal(result.length,0);assert.equal(calls,0);
});
test('a very long single maneuver is split only at a native shape vertex using the existing travel profile',async()=>{const c=ctx(),line=Array.from({length:9},(_,i)=>[i,0]),step={distance:800000,duration:28800,name:'Existing long highway',exits:'old-exit',maneuver:{type:'off ramp'},geometry:{coordinates:line}},base={distance:800000,duration:28800,legs:[{steps:[step,{distance:0,duration:0,maneuver:{type:'arrive'},geometry:{coordinates:[[8,0]]}}]}]};const local={distance:120000,duration:4000,geometry:{coordinates:[[0,0],[.5,.3],[.9,0],[1,0]]},legs:[{steps:[{distance:120000,duration:4000,maneuver:{type:'depart'}}]}]};const result=await c.requestUpcomingCorridors(base,[0,0],async()=>[local]);assert.equal(result.length,1);assert(result[0].partialStepEstimate);assert.equal(result[0].distance,820000);assert.equal(result[0].duration,29200);const clipped=result[0].legs[0].steps.find(s=>s.name==='Existing long highway');assert.equal(clipped.exits,undefined);assert.equal(clipped.maneuver.type,'notification');assert.deepEqual(Array.from(clipped.geometry.coordinates[0]),[1,0]);});
test('an identical freshly routed prefix calibrates the retained tail cost instead of assuming uniform long-step speed',async()=>{const c=ctx();c.window={RahyarRouteMemory:require('../dist/route-memory')};const line=Array.from({length:9},(_,i)=>[i,0]),base={distance:800000,duration:28800,legs:[{steps:[{distance:800000,duration:28800,maneuver:{type:'continue'},geometry:{coordinates:line}},{distance:0,duration:0,maneuver:{type:'arrive'},geometry:{coordinates:[[8,0]]}}]}]};const make=(coordinates,distance,duration)=>({geometry:{coordinates},distance,duration,legs:[{steps:[{distance,duration,maneuver:{type:'depart'}}]}]});const normal=make([[0,0],[1,0]],100000,3000),north=make([[0,0],[.5,.3],[.9,0],[1,0]],120000,4000);const options=await c.requestUpcomingCorridors(base,[0,0],async()=>[normal,north]);assert.equal(options.length,1);assert.equal(options[0].distance,820000);assert.equal(options[0].duration,29800);assert.equal(options[0].partialStepEstimate,false);assert.equal(base.legs[0].steps[0].duration,28800);});
test('optional city-excursion cleanup reserves the final budget for a real snapped-road connector',async()=>{const c=ctx(),calls=[];const result=await c.requestSegmentedVehicleRoute([[0,0],[2,0]],async([a,b])=>{calls.push([a,b]);let x=a,y=b;if(a[0]===0)y=[.99,0];if(b[0]===2)x=[1.01,0];const r=route(x,y);r.legs[0].steps[0].geometry={coordinates:[x,y]};return [r];},{maxRequests:3,maxSectionMeters:150000});assert.equal(calls.length,3);assert.equal(result.geometry.coordinates.at(-1)[0],2);assert(calls.every(([a,b])=>Math.abs(a[0]-b[0])<1.1));});

test('out-and-back city branches are excluded while a through bypass remains available',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const context=vm.createContext({
  hav:(a,b)=>Math.hypot((a[0]-b[0])*75000,(a[1]-b[1])*111000)
 });
 vm.runInContext(fs.readFileSync('dist/route-segmentation.js','utf8'),context);
 const results=vm.runInContext(`(()=>{
  const route=(coordinates)=>({geometry:{coordinates},duration:1000});
  const main=route([[-100,50],[-99.98,50],[-99.95,50]]);
  const loop=route([[-100,50],[-99.98,50],[-99.98,50.025],[-99.9798,50.013],[-99.9798,50],[-99.95,50]]);
  const bypass=route([[-100,50],[-99.98,50.015],[-99.95,50]]);
  const shortRamp=route([[-100,50],[-99.98,50],[-99.98,50.004],[-99.98,50],[-99.95,50]]);
  const townLoop=route([[-100,50],[-99.98,50],[-99.97,50.021],[-99.988,50.019],[-99.98,50],[-99.95,50]]);
  const detourStart=routeDetourStart(loop.geometry.coordinates);
  return [routeRetracesItself(townLoop.geometry.coordinates),detourStart>=1400&&detourStart<1700,routeRetracesItself(loop.geometry.coordinates),routeRetracesItself(shortRamp.geometry.coordinates),distinctVehicleAlternatives(main,[loop,bypass]).includes(bypass),distinctVehicleAlternatives(main,[loop,bypass]).includes(loop)];
 })()`,context);
 assert.deepEqual(Array.from(results),[true,true,true,false,true,false]);
});
