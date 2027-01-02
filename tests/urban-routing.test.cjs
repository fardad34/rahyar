'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const test=require('node:test');
const vm=require('node:vm');
const {createHandler,normalize}=require('../api/urban-signs.cjs');

test('shared urban cells reuse the same inventory and keep stale data through an outage',async()=>{
 const entries=new Map();
 const store={get:key=>entries.get(key),setJSON:(key,data)=>entries.set(key,data)};
 let calls=0,now=1,offline=false;
 const fetcher=async()=>{
  calls++;
  return {ok:!offline,json:async()=>({elements:[{id:9,type:'node',lat:51,lon:-114,tags:{highway:'stop',direction:'forward'}}]})};
 };
 const call=async handler=>{
  const res={status(code){this.code=code;return this;},setHeader(){},json(value){return value;}};
  return handler({method:'GET',url:'/api/urban-signs?cell=3642,-8143'},res);
 };
 const create=()=>createHandler({store,fetcher,now:()=>now});
 assert.deepEqual((await call(create())).points.filter(point=>point.kind==='stop'),[{id:9,kind:'stop',lat:51,lon:-114,direction:'forward'}]);
 assert.equal((await call(create())).source,'OpenStreetMap');
 assert.equal(calls,1);
 now+=8*86400000;offline=true;
 assert.equal((await call(create())).stale,true);
 assert.equal(entries.size,1);
});

test('stop signs, signal nodes and true intersections stay distinct',()=>{
 const a={lat:50,lon:-100},b={lat:50.0001,lon:-100};
 const nodes=[{id:1,type:'node',...a,tags:{highway:'traffic_signals'}},{id:5,type:'node',...b,tags:{highway:'stop'}}];
 const ways=[[1,2,3],[4,2,5]].map(ids=>({type:'way',nodes:ids,geometry:[a,a,b]}));
 const output=normalize([...nodes,...ways]);
 assert.deepEqual(output.map(p=>p.kind),['signals','stop','junction']);
});

test('fastest eligible route beats shorter city drives and substantially slower learned choices',()=>{
 const source=fs.readFileSync('dist/app.js','utf8');
 const context=vm.createContext({window:{RahyarRouteOptions:{blocked:route=>route.blocked}},activeRouteVehicle:'truck'});
 vm.runInContext(source.slice(source.indexOf('function leadingBypass'),source.indexOf('let detourRecoverySession')),context);
 const route=(name,seconds,distance)=>({duration:seconds,distance,legs:[{steps:[{name,distance}]}]});
 for(const bypass of ['Stoney Trail','Perimeter Highway','Highway 1','Highway 401']){
  context.options=[route('City streets',1900,20000),route(bypass,1500,26000),{...route('Closed expressway',1000,22000),blocked:true}];
  assert.equal(vm.runInContext('preferredBypassIndex(options)',context),1);
  assert.equal(vm.runInContext('competitiveRoute(options[0],options[1])',context),false);
 }
 assert.equal(vm.runInContext("routeUsesUrbanStreets({legs:[{steps:Array.from({length:5},()=>({distance:700,maneuver:{type:'turn'}}))}]})",context),true);
});

test('municipal traffic lights are served in all four cities during a map data outage',async()=>{
 const handler=createHandler({fetcher:async()=>({ok:false})});
 const data=require('../api/data/urban-signals.json');
 assert.deepEqual(data.sources.map(source=>source.name),['City of Calgary','City of Vancouver','City of Winnipeg','City of Toronto']);
 for(const source of data.sources){
  const [lon,lat]=source.points[0];
  const cell=Math.floor(lat/.014)+','+Math.floor(lon/.014);
  const res={status(code){this.code=code;return this;},setHeader(){},json(value){return value;}};
  const result=await handler({method:'GET',url:'/api/urban-signs?cell='+cell},res);
  assert.equal(res.code,200);
  assert(result.municipalSources.some(city=>city.name===source.name));
  assert(result.points.some(point=>point.kind==='signals'&&point.lat===lat&&point.lon===lon));
 }
});

test('stored OSM stop signs remain visible when the live source is unavailable',async()=>{
 const handler=createHandler({fetcher:async()=>({ok:false})});
 const data=require('../api/data/osm-urban-stops.json');
 for(const stops of Object.values(data.cities)){
  const [id,lon,lat]=stops[0];
  const cell=Math.floor(lat/.014)+','+Math.floor(lon/.014);
  const res={status(code){this.code=code;return this;},setHeader(){},json(value){return value;}};
  const result=await handler({method:'GET',url:'/api/urban-signs?cell='+cell},res);
  assert.equal(res.code,200);
  assert.equal(result.osmStatus,'snapshot');
  assert(result.points.some(point=>point.kind==='stop'&&point.id===id));
 }
});

test('reported highway signal locations retain approach geometry when live map inventory is down',async()=>{
 const handler=createHandler({fetcher:async()=>({ok:false})});
 const res={status(code){this.code=code;return this;},setHeader(){},json(value){return value;}};
 const coord=[-99.9617119,49.886909],cell=coord.slice().reverse().map(value=>Math.floor(value/.014)).join(',');
 const data=await handler({method:'GET',url:'/api/urban-signs?cell='+cell},res);
 assert.equal(res.code,200);
 assert.equal(data.osmStatus,'snapshot');
 assert(data.points.find(point=>point.id===9406440525).approaches.some(approach=>approach.incoming&&approach.forward));
});

test('truck ranking keeps a major highway through unrelated regions when a secondary-road shortcut saves little',()=>{
 const source=fs.readFileSync('dist/app.js','utf8');
 const context=vm.createContext({window:{RahyarRouteOptions:{blocked:route=>route.blocked}},activeRouteVehicle:'truck'});
 vm.runInContext(source.slice(source.indexOf('function leadingBypass'),source.indexOf('let detourRecoverySession')),context);
 for(const [highway,minor] of [['PTH 1','PR 207'],['US 2','County Road 14'],['Highway 11','Regional Road 9']]){
  const steps=names=>names.map(name=>({name,distance:6000}));
  const shortcut={duration:3900,distance:60000,legs:[{steps:steps([highway,minor,highway])}]};
  const through={duration:4010,distance:62000,legs:[{steps:steps([highway])}]};
  assert.equal(context.highwayExcursionMeters(shortcut),6000);
  assert.equal(context.preferredBypassIndex([shortcut,through]),1);
  assert.equal(context.preferredBypassIndex([shortcut,{...through,blocked:true}]),0);
  assert.equal(context.preferredBypassIndex([shortcut,{...through,duration:4400}]),0);
  assert.equal(context.highwayExcursionMeters({legs:[{steps:steps([highway,minor])}]}),0);
  context.activeRouteVehicle='auto';
  assert.equal(context.preferredBypassIndex([shortcut,through]),0);
  context.activeRouteVehicle='truck';
 }
});
