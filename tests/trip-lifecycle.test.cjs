'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup(activeOnLoad=false,durableOnLoad=false){const listeners={},winListeners={},storage=new Map([['rahyar.activeTripIntent',activeOnLoad?'active':'inactive']]),durable=new Map(durableOnLoad?[['rahyar.activeTripIntent','active']]:[]),elements={},route=[[0,0],[1,0]],calls={cleared:[],stops:0};const c={coords:route,dest:{coord:[1,0]},isDemo:false,watch:5,session:9,localStorage:{getItem:k=>durable.get(k)||null,setItem:(k,v)=>durable.set(k,v),removeItem:k=>durable.delete(k)},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},window:{addEventListener:(n,f)=>winListeners[n]=f,rahyarCheckpointTrip:async()=>{calls.checkpoint=true}},document:{visibilityState:'visible',addEventListener:(n,f)=>listeners[n]=f},navigator:{geolocation:{clearWatch:id=>calls.cleared.push(id),watchPosition:(ok,error)=>{calls.error=error;return 12;}}},setInterval(f){calls.tick=f;},gpsTime:0,syncNavigationData(){},navigationMap:{resize(){}},map:{invalidateSize(){}},$:id=>elements[id]||=( {} ),onPosition(){},stopFreeDrive(){},gpsError(){},stopWatch(){calls.stops++;c.watch=null},setScreenAwakeReason(){},updateRouteGuidance(){},message(){},URL,location:{href:'https://example.test/',replace:url=>calls.reloaded=url},fetch:async()=>({ok:true,text:async()=>'<script src="navigation-shell.js"></script>'})};c.window.rahyarCheckpointTrip=async()=>{calls.checkpoint=true};vm.createContext(c);const app=fs.readFileSync('dist/app.js','utf8');vm.runInContext(app.slice(app.indexOf('let gpsWatchRevision='),app.indexOf('function onPosition(')),c);vm.runInContext(fs.readFileSync('dist/trip-lifecycle.js','utf8'),c);c.window.rahyarSetTripIntent(true);return {c,calls,listeners,winListeners,storage,route};}
test('background and foreground keep the same route and recover GPS after temporary errors',async()=>{const {c,calls,listeners,route}=setup();c.document.visibilityState='hidden';listeners.visibilitychange();assert.equal(c.watch,5);assert.strictEqual(c.coords,route);c.document.visibilityState='visible';listeners.visibilitychange();assert.equal(c.watch,12);assert.strictEqual(c.coords,route);calls.error({code:3});assert.equal(calls.stops,0);assert.equal(c.watch,12);calls.error({code:1});assert.equal(c.watch,null);assert.equal(calls.stops,0);assert.strictEqual(c.coords,route);});
test('explicit End/Pause intent prevents automatic GPS resumption',()=>{const {c,listeners,calls}=setup();c.window.rahyarSetTripIntent(false);listeners.visibilitychange();assert.equal(calls.cleared.length,0);c.window.rahyarRestoreUpgradeSession();assert.equal(calls.cleared.length,0);});
test('upgrade checkpoints the trip and reloads the same origin without erasing settings or authentication',async()=>{const {c,calls,storage}=setup();storage.set('other.preference','retained');await c.window.rahyarUpgradeApp();assert(calls.checkpoint);assert.equal(new URL(calls.reloaded).origin,'https://example.test');assert(new URL(calls.reloaded).searchParams.has('app-update'));assert.equal(storage.get('other.preference'),'retained');assert.equal(JSON.parse(storage.get('rahyar.upgradeResume')).active,true);});
test('upgrade refuses a hosting login page and leaves current navigation open',async()=>{const {c,calls}=setup();c.fetch=async()=>({ok:false,text:async()=>'<title>Netlify Login</title>'});await c.window.rahyarUpgradeApp();assert.equal(calls.reloaded,undefined);assert.equal(c.watch,5);});

test('same-tab active intent also resumes if storage restored before lifecycle script loads',()=>{const {c}=setup(true);assert.equal(c.watch,12);});

test('durable active intent survives an empty tab session; explicit End clears durable intent',()=>{const {c}=setup(false,true);assert.equal(c.watch,12);c.window.rahyarSetTripIntent(false);assert.equal(c.localStorage.getItem('rahyar.activeTripIntent'),'inactive');});

test('a stalled watch reattaches without discarding the route or accepting callbacks from the old watch',()=>{
 const {c,calls,route}=setup();
 const original=calls.cleared.length;
 calls.tick();
 assert.equal(calls.cleared.length,original+1);
 const staleError=calls.error;
 vm.runInContext('Date.now=()=>Date.parse("2099-01-01")',c);
 calls.tick();
 staleError({code:1});
 assert.equal(calls.stops,0);
 assert.strictEqual(c.coords,route);
});

test('map-first resumes only an explicitly updated trip under the same account',()=>{
 const {c,calls,storage}=setup();
 const at=Date.now();
 c.window.rahyarMapFirst=true;
 c.window.RahyarCloud={user:{id:'driver'}};
 storage.set('rahyar.upgradeResume',JSON.stringify({at,active:true,destination:'1,0',owner:'driver'}));
 assert.equal(c.window.rahyarPendingTripUpgrade([1,0]),null);
 c.location.href+='?app-update='+at;
 c.window.RahyarCloud.user.id='other';
 assert.equal(c.window.rahyarPendingTripUpgrade([1,0]),null);
 c.window.RahyarCloud.user.id='driver';
 c.history={replaceState(){}};
 c.window.rahyarRestoreUpgradeSession();
 assert.equal(c.watch,12);
 assert.equal(calls.cleared.at(-1),5);
 assert.equal(storage.has('rahyar.upgradeResume'),false);
});

test('route labels show minutes below an hour and hours above it',()=>{
 const source=fs.readFileSync('dist/route-options-map.js','utf8');
 const c={};vm.createContext(c);
 vm.runInContext(source.slice(0,source.indexOf('(() => {')===-1?source.indexOf('(()=>{'):source.indexOf('(() => {')),c);
 assert.equal(c.routeMapDuration(3599),'59 min');
 assert.equal(c.routeMapDuration(3600),'1 h');
 assert.equal(c.routeMapDuration(4500),'1 h 15 min');
});

test('signed-in trips survive inactivity and reject another account or an ended trip',()=>{
 const {c}=setup();
 c.window.RahyarMapFirst=true;c.window.RahyarCloud={user:{id:'driver'}};
 c.window.rahyarSetTripIntent(true);
 const snapshot={owner:'driver',destination:c.dest,savedAt:Date.now()};
 vm.runInContext('Date.now=()=>Date.parse("2099-01-01")',c);
 assert(c.window.rahyarPendingActiveTrip(snapshot));
 c.window.RahyarCloud.user.id='other';
 assert.equal(c.window.rahyarPendingActiveTrip(snapshot),null);
 c.window.RahyarCloud.user.id='driver';
 c.window.rahyarSetTripIntent(false);c.window.rahyarMarkTripEnded();
 assert.equal(c.window.rahyarPendingActiveTrip(snapshot),null);
});
test('automatic abandonment requires two reliable distant fixes while backgrounded and time to pass',()=>{
 const {c}=setup();
 c.window.RahyarCloud={user:{id:'driver'}};c.window.rahyarSetTripIntent(true);
 const snapshot={owner:'driver',destination:c.dest,savedAt:Date.now()};
 c.document.hidden=true;
 c.window.rahyarObserveTripDeviation(2000,100);
 c.window.rahyarObserveTripDeviation(2000,20);
 assert.equal(c.window.rahyarPendingActiveTrip(snapshot).abandonedSince,undefined);
 c.window.rahyarObserveTripDeviation(2000,20);
 assert(c.window.rahyarPendingActiveTrip(snapshot).abandonedSince);
 vm.runInContext('const before=Date.now(); Date.now=()=>before+31*60000',c);
 assert.equal(c.window.rahyarPendingActiveTrip(snapshot),null);
});
