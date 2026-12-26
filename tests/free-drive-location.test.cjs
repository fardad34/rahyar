'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const source=fs.readFileSync('dist/app.js','utf8');
const watcher=source.slice(source.indexOf('let freeDriveWatch='),source.indexOf('function endTrip('));
test('a guest receives fresh fixes without starting routing and can browse independently of the GPS marker',()=>{
 let success,started=0;
 const pans=[],drawn=[],cleared=[];
 const context={
  window:{rahyarMapFirst:true},document:{body:{classList:{contains:()=>false}}},
  navigator:{geolocation:{watchPosition(fn){success=fn;return ++started;},clearWatch:id=>cleared.push(id)}},
  Date,watch:null,coords:[],isDemo:false,mainMapBrowsing:false,lastPos:null,gpsTime:0,lastAccuracyMeters:null,lastSpeedMps:null,
  $:()=>({hidden:false}),map:{setView:()=>{},panTo:p=>pans.push([...p])},nearDistance:String,
  drawPosition:p=>drawn.push([...p]),updateGpsStatus(){},clearGpsMessage(){},recordGpsHeading(){}
 };
 vm.createContext(context);
 vm.runInContext(watcher,context);
 context.startFreeDrive();
 const fix=(longitude,time=Date.now())=>success({coords:{longitude,latitude:49,accuracy:5,speed:0},timestamp:time});
 fix(-123);
 fix(-122.9,Date.now()-30000);
 assert.deepEqual(drawn,[[-123,49]]);
 fix(-122.8);
 assert.deepEqual(pans,[[49,-122.8]]);
 context.mainMapBrowsing=true;
 fix(-122.7);
 assert.equal(pans.length,1);
 assert.deepEqual(drawn.at(-1),[-122.7,49]);
 assert.equal(context.watch,null);
 context.gpsTime=Date.now()-30000;
 context.startFreeDrive(true);
 assert.deepEqual(cleared,[1]);
 assert.equal(started,2);
});
