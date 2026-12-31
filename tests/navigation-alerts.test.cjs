const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('speed change stages play one, two and three tones', () => {
  const starts = [];
  const gain = {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};
  const context = vm.createContext({audio:{
    state:'running',currentTime:1,createGain:()=>gain,
    createOscillator:()=>({frequency:{},connect:()=>gain,start:time=>starts.push(time),stop(){}}),
  }});
  vm.runInContext(fs.readFileSync('dist/navigation-alerts.js','utf8')+'\nnavigationAudio=audio',context);
  for (const [distance,count] of [[300,1],[200,2],[100,3]]) {
    starts.length = 0;
    vm.runInContext('announceSpeedStage('+distance+')',context);
    assert.equal(starts.length,count);
  }
});

test('arrival requires two distinct, reliable positions near the destination', () => {
  const context = vm.createContext({routeLength:1000,progress:970,lastAccuracyMeters:18,
    activeRouteVehicle:'auto',roadDistanceToPin:20,routeBusy:false,dest:{coord:[0,0]},coords:[[0,0]],hav:()=>context.roadDistanceToPin});
  vm.runInContext(fs.readFileSync('dist/navigation-alerts.js','utf8'),context);
  const now = Date.now();
  const arrival = timestamp=>vm.runInContext('confirmTripArrival([0,0],'+timestamp+')',context);
  assert.equal(arrival(now-1),false);
  assert.equal(arrival(now-1),false);
  assert.equal(arrival(now),true);
  context.roadDistanceToPin = 75;
  assert.equal(arrival(now),false,'75 metres is outside the passenger threshold');
  context.activeRouteVehicle = 'truck';
  context.progress = 925;
  assert.equal(arrival(now-1),false);
  assert.equal(arrival(now),true,'75 metres is inside the truck threshold');
  context.roadDistanceToPin = 101;
  assert.equal(arrival(now),false);
  context.roadDistanceToPin = 29;
  context.lastAccuracyMeters = 50;
  assert.equal(arrival(now),false);
});

test('road map markers distinguish signals and the two enforcement camera types', () => {
  const context = vm.createContext({elements:[
    {type:'node',id:1,lat:51,lon:-114,tags:{highway:'traffic_signals'}},
    {type:'node',id:2,lat:51,lon:-114,tags:{highway:'speed_camera'}},
    {type:'node',id:3,lat:51,lon:-114},
    {type:'relation',tags:{enforcement:'traffic_signals'},members:[{type:'node',role:'device',ref:3}]},
  ]});
  vm.runInContext(fs.readFileSync('dist/road-control-topology.js','utf8'),context);vm.runInContext(fs.readFileSync('dist/road-map-markers.js','utf8'),context);
  assert.deepEqual(Array.from(vm.runInContext('mappedRoadPoints(elements)',context),point=>point.kind),['signals','speed','redlight']);
});

test('navigation prewarm mixes on modern iOS and avoids opening audio on older iOS', async () => {
  const session={type:'auto'};
  const device={userAgent:'iPhone',audioSession:session};
  let opened=0;
  const context=vm.createContext({window:{navigator:device,AudioContext:class{
    constructor(){opened++;assert.equal(session.type,'ambient');this.state='running';}
  }}});
  vm.runInContext(fs.readFileSync('dist/navigation-alerts.js','utf8'),context);
  assert.equal(await vm.runInContext('primeNavigationAudio()',context),true);
  assert.equal(opened,1);
  delete device.audioSession;
  assert.equal(await vm.runInContext('primeNavigationAudio()',context),false);
  assert.equal(opened,1);
});
