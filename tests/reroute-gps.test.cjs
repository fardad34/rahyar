const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source='function onPosition('+fs.readFileSync('dist/app.js','utf8').split('function onPosition(')[1].split('\nfunction refreshLiveProgress')[0];
function ctx(accuracy=5){const nodes={},calls=[],c={session:1,coords:[[0,0],[1,0]],window:{},tripDeparture:{},recordGpsHeading(){},nearDistance:String,clearGpsMessage(){},updateGpsStatus(){},$:id=>nodes[id]||=( {hidden:true} ),project:()=>({off:accuracy>50?200:80,along:10}),offRouteFixes:0,lastDeviationFix:null,guidanceOffRoute:false,lastRouteAt:0,arrivalFixes:0,confirmTripArrival:()=>false,drawPosition(){},updateRegionPanel(){},updateRouteGuidance(){},calculate:(point,token,heading)=>calls.push({point,token,heading})};vm.createContext(c);vm.runInContext(source,c);return {c,calls};}
test('three distinct reliable off-route GPS fixes request a truck reroute from the actual location without clearing the old route',()=>{const {c,calls}=ctx();const line=c.coords,fix={timestamp:Date.now(),coords:{longitude:-123,latitude:49,speed:20,heading:90,accuracy:5}};c.onPosition(fix,1);assert.equal(calls.length,0);c.onPosition(fix,1);assert.equal(calls.length,0);c.onPosition({...fix,timestamp:fix.timestamp+1},1);assert.equal(calls.length,0);c.onPosition({...fix,timestamp:fix.timestamp+2},1);assert.equal(calls.length,1);assert.deepEqual(Array.from(calls[0].point),[-123,49]);assert.equal(calls[0].heading,90);assert.strictEqual(c.coords,line);});
test('inaccurate or stale cached GPS must not erase or reroute a selected trip',()=>{const {c,calls}=ctx(80),line=c.coords;c.onPosition({timestamp:Date.now(),coords:{longitude:-123,latitude:49,speed:20,heading:90,accuracy:80}},1);assert.equal(calls.length,0);c.onPosition({timestamp:Date.now()-60000,coords:{longitude:-123,latitude:49,speed:20,heading:90,accuracy:5}},1);assert.equal(calls.length,0);assert.strictEqual(c.coords,line);});

test('a deliberate driver deviation does not force continuity with the old selected alternative',()=>{const c={Intl};vm.createContext(c);vm.runInContext(fs.readFileSync('dist/app.js','utf8').split('function loadCatalog(){')[0],c);vm.runInContext('selectedAlternative=true;coords=[[0,0],[1,0]];guidanceOffRoute=false;routeContinuity=r=>r.score;',c);vm.runInContext(fs.readFileSync('dist/app.js','utf8').split('\n').find(line=>line.startsWith('function preferredRouteIndex(')),c);c.routes=[{score:0},{score:24}];assert.equal(c.preferredRouteIndex(c.routes),1);vm.runInContext('guidanceOffRoute=true',c);assert.equal(c.preferredRouteIndex(c.routes),0);});
test('a local proposal that the driver has already left cannot activate stale turn guidance',()=>{const fs=require('node:fs'),vm=require('node:vm');const text=fs.readFileSync('dist/app.js','utf8'),start=text.indexOf('function chooseRoute(index)'),end=text.indexOf('\nfunction setCustomVia',start);let activations=0,refreshes=0;const c={routeChoices:[{localCorridor:true,geometry:{coordinates:[[.1,0],[1,0]]}}],routeBusy:false,isDemo:false,watch:1,lastPos:[0,0],lastAccuracyMeters:5,progress:1000,hav:()=>1000,window:{RahyarRouteMemory:{gap:()=>500},RahyarLocalCorridors:{discover:async()=>{refreshes++;}}},message(){},activateRoute(){activations++;},rememberRoutePreference(){throw Error('stale selection must not be learned');}};vm.createContext(c);vm.runInContext(text.slice(start,end),c);c.chooseRoute(0);assert.equal(activations,0);assert.equal(refreshes,1);});

test('a reliable GPS fix back on the same route clears a failed reroute',()=>{
 const {c,calls}=ctx();
 Object.assign(c,{guidanceOffRoute:true,routeBusy:false,routeRetryAt:Infinity,
  project:()=>({off:10,along:500}),pendingVia:null,refreshLiveProgress(){}});
 c.$('retry-route').hidden=false;
 c.onPosition({timestamp:Date.now(),coords:{longitude:-123,latitude:49,speed:20,heading:90,accuracy:5}},1);
 assert.equal(c.guidanceOffRoute,false);
 assert.equal(c.$('retry-route').hidden,true);
 assert.equal(c.progress,500);
 assert.equal(calls.length,0);
});

test('rejoining an old road cannot reactivate guidance after the toll preference changes',()=>{
 const {c,calls}=ctx();
 Object.assign(c,{guidanceOffRoute:true,routeBusy:false,routeRetryAt:Infinity,
  activeRouteMatchesTollPreference:()=>false,project:()=>({off:10,along:500})});
 c.$('retry-route').hidden=false;
 c.onPosition({timestamp:Date.now(),coords:{longitude:-123,latitude:49,speed:20,heading:90,accuracy:5}},1);
 assert.equal(c.guidanceOffRoute,true);
 assert.equal(c.$('retry-route').hidden,false);
 assert.equal(calls.length,0);
});

test('automatic reroute waits 30 seconds even if the truck moves away',async()=>{
 const text=fs.readFileSync('dist/app.js','utf8');
 const from=text.indexOf('async function tryOffRouteRecovery('),to=text.indexOf('\nfunction ',from+20);
 let epoch=100000,calls=0;
 const context=vm.createContext({routeBusy:false,snapPending:false,lastOffRouteAttempt:null,
   window:{},Date:{now:()=>epoch},previousSnapFix:null,snapFix:null,calculate(){calls++;}});
 vm.runInContext(text.slice(from,to),context);
 await context.tryOffRouteRecovery([0,0],1);
 epoch+=29999;
 await context.tryOffRouteRecovery([1,0],1);
 assert.equal(calls,1);
 epoch++;
 await context.tryOffRouteRecovery([1,0],1);
 assert.equal(calls,2);
});
