const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('station alerts use 20, 10, 3 and 1 km stages and filter opposing traffic', () => {
  const context = vm.createContext({pointOnRoute:d=>[d,0],bearingBetween:()=>90,routeLength:50000});
  vm.runInContext(fs.readFileSync('dist/station-alerts.js','utf8'),context);
  assert.equal(vm.runInContext("stationThreshold(20001,new Set())",context),0);
  assert.equal(vm.runInContext("stationThreshold(20000,new Set())",context),20);
  assert.equal(vm.runInContext("stationThreshold(17000,new Set([20]))",context),0);
  assert.equal(vm.runInContext("stationThreshold(10000,new Set([20]))",context),10);
  assert.equal(vm.runInContext("stationThreshold(3000,new Set([20,10]))",context),3);
  assert.equal(vm.runInContext("stationThreshold(1000,new Set([20,10,3]))",context),1);
  assert.equal(vm.runInContext("stationThreshold(400,new Set([20,10,3,1]))",context),0);
  assert.equal(vm.runInContext("stationMatchesRoute({direction:'Highway 17 Eastbound',off:45,at:40000})",context),true);
  assert.equal(vm.runInContext("stationMatchesRoute({direction:'Highway 17 Westbound',off:45,at:40000})",context),false);
  assert.equal(vm.runInContext("stationMatchesRoute({direction:'Highway 17',off:45,at:40000})",context),false);
});

test('Beverley, Headingley and West Hawk Lake are listed for both directions with separate reports', () => {
  const {facilities} = JSON.parse(fs.readFileSync('dist/facility-catalog.json','utf8'));
  const context = vm.createContext({pointOnRoute:d=>[d,0],heading:55,bearingBetween:()=>context.heading,routeLength:50000});
  vm.runInContext(fs.readFileSync('dist/station-alerts.js','utf8'),context);
  for (const sourceId of ['beverley','headingley','west-hawk-lake']) {
    const station = facilities.find(item=>item.sourceId===sourceId);
    assert.equal(station.authority,'government');
    context.station = {...station,at:20000,off:40};
    context.heading = 55;
    assert.equal(vm.runInContext('stationMatchesRoute(station)',context),true);
    const east = vm.runInContext('stationIdentity(station)',context);
    context.heading = 235;
    assert.equal(vm.runInContext('stationMatchesRoute(station)',context),true);
    const west = vm.runInContext('stationIdentity(station)',context);
    assert.notEqual(east,west);
  }
});

test('Rush Bay remains an Ontario eastbound station', () => {
  const {facilities} = JSON.parse(fs.readFileSync('dist/facility-catalog.json','utf8'));
  const station = facilities.find(item=>item.name==='Rush Bay Truck Inspection Station');
  const context = vm.createContext({station:{...station,off:40,at:24000},
    pointOnRoute:d=>[d,0],heading:90,bearingBetween:()=>context.heading,routeLength:50000});
  vm.runInContext(fs.readFileSync('dist/station-alerts.js','utf8'),context);
  assert.equal(vm.runInContext('stationMatchesRoute(station)',context),true);
  context.heading=270;
  assert.equal(vm.runInContext('stationMatchesRoute(station)',context),false);
});

test('Brake Check scanning uses local road direction and skips a dismissed upstream site',()=>{
  const context=vm.createContext({
    pointOnRoute:d=>[d,0],bearingBetween:(a,b)=>b[0]-a[0]<=80?286:90,
    roadFacilities:[
      {kind:'brake',at:10100,off:23,directionBearing:286,sourceId:'first'},
      {kind:'brake',at:10200,off:23,directionBearing:106,sourceId:'opposite'},
      {kind:'brake',at:10300,off:30,sourceId:'next'}
    ],
    routeLength:50000,progress:10000
  });
  vm.runInContext(fs.readFileSync('dist/station-alerts.js','utf8'),context);
  assert.equal(vm.runInContext('nextBrakeCheck(5000)?.sourceId',context),'first');
  assert.equal(vm.runInContext("nextBrakeCheck(5000,station=>station.sourceId!=='first')?.sourceId",context),'next');
  assert.equal(vm.runInContext("brakeCheckMatchesRoute({off:200,at:10400,directionBearing:286})",context),false);
});

test('the Calgary to Vancouver reference geometry matches five westbound Brake Checks and excludes opposing sites',()=>{
  const {facilities}=JSON.parse(fs.readFileSync('dist/facility-catalog.json','utf8'));
  const {sites}=JSON.parse(fs.readFileSync('tests/fixtures/bc-brake-check-westbound.json','utf8'));
  const context=vm.createContext({
    site:null,station:null,routeLength:1000000,
    pointOnRoute:at=>at<context.station.at?context.site.before:context.site.after,
    bearingBetween:(a,b)=>(Math.atan2((b[0]-a[0])*Math.cos((a[1]+b[1])*Math.PI/360),b[1]-a[1])*180/Math.PI+360)%360
  });
  vm.runInContext(fs.readFileSync('dist/station-alerts.js','utf8'),context);
  const matched=[];
  for(const site of sites){
    context.site=site;
    context.station={...facilities.find(facility=>facility.sourceId===site.id),at:site.distance,off:site.off};
    if(vm.runInContext('brakeCheckMatchesRoute(station)',context))matched.push(context.station.name);
  }
  assert.deepEqual(matched,['Ten Mile Hill Brake Check','Illecillewaet Brake Check','Monte Creek Brake Check','Clapperton Brake Check','Zopkios Brake Check']);
});

test('inspection notices expire at the last stage, and tapping prevents repeats for the same station',async()=>{
  let timerId=0;
  const timers=new Map();
  const make=()=>({
    dataset:{},children:[],append(...children){this.children.push(...children);},
    replaceChildren(...children){this.children=children;},setAttribute(){},remove(){},
    querySelector(){return null;},querySelectorAll(){return this.children;}
  });
  const notice=make(),station={name:'Inspection fixture',kind:'inspection',osmId:123,coord:[0,0],at:1000,off:4};
  const c=vm.createContext({
    session:1,routeRevision:2,watch:1,isDemo:false,activeRouteVehicle:'truck',coords:[[0,0],[1,0]],
    guidanceOffRoute:false,gpsTime:Date.now(),lastAccuracyMeters:5,progress:500,
    roadFacilities:[station],lastPos:[0,0],hav:()=>500,isGovernmentFacility:()=>true,
    $:id=>id==='station-warning-notice'?notice:null,document:{createElement:make},
    setTimeout(fn,delay){const id=++timerId;timers.set(id,{fn,delay});return id;},
    clearTimeout:id=>timers.delete(id),window:{rahyarSubmitStation:async()=>({queued:false})}
  });
  vm.runInContext(fs.readFileSync('dist/station-alerts.js','utf8'),c);
  const advance=delay=>{
    const [id,timer]=[...timers].find(([,value])=>value.delay===delay);
    timers.delete(id);timer.fn();
  };
  c.updateStationWarning();
  assert.equal(notice.children.length,5);
  await notice.children[3].children[0].onclick();
  advance(30000);assert.equal(notice.dataset.leaving,'true');
  advance(350);assert.equal(notice.children.length,0);
  c.session++;c.progress=0;station.at=9500;c.updateStationWarning();
  assert(notice.children.length>0);
  c.dismissStationWarning();
  assert.equal(notice.children.length,0);assert.equal(timers.size,0);
  c.progress=9000;c.routeRevision++;c.updateStationWarning();assert.equal(notice.children.length,0);
  c.roadFacilities=[{...station,osmId:456,at:9700}];
  c.updateStationWarning();assert(notice.children.length>0);
});
