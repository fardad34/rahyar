'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('roadside marker keeps its coordinate, grows with approach, and drops only after passing',()=>{
 const placed=[];
 const node=()=>({
  style:{setProperty(key,value){this[key]=value;}},dataset:{},classList:{add(){},contains(){return false;}},
  setAttribute(){},append(){},cloneNode(){return node();},querySelector(){return null;},addEventListener(){}
 });
 class Marker {
  constructor({element}){this.element=element;}
  setLngLat(coord){this.coord=Array.from(coord);return this;}
  addTo(){placed.push(this);return this;}
  remove(){this.removed=true;}
  getElement(){return this.element;}
 }
 const smallStop={id:'saved-stop',coord:[-92,49],direction:null};
 const context={
  window:{RahyarSharedPlaces:{reportedTruckStops:()=>[smallStop]}},
  document:{createElement:node},map:{on(){}},navigationMap:{on(){}},maplibregl:{Marker},
  watch:1,session:1,navigationReady:true,watchlistPlace:false,isDemo:false,guidanceOffRoute:false,gpsTime:Date.now(),
  gpsTravelHeading:0,lastPos:[-92,49],lastAccuracyMeters:15,
  progress:0,routeLength:6000,coords:[[-92,49],[-92,50]],dest:null,roadFacilities:[],roadPositionFresh:()=>false,
  hav:(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])*100000,
  project:()=>({along:1000,off:5}),activeRouteVehicle:'truck'
 };
 vm.createContext(context);
 vm.runInContext(fs.readFileSync('dist/place-graphics.js','utf8'),context);
 const {update}=context.window.RahyarPlaceGraphics;
 update();
 assert.equal(placed.length,1);
 const [marker]=placed;
 const scale=()=>Number(marker.element.style['--rahyar-roadside-scale']);
 assert.equal(scale(),1/3);
 assert.deepEqual(marker.coord,smallStop.coord);
 context.progress=650;
 update();
 assert(scale()>1/3&&scale()<1);
 context.progress=965;
 update();
 assert.equal(scale(),1);
 context.progress=1020;
 update();
 assert.equal(marker.removed,undefined);
 context.progress=1100;
 update();
 assert.equal(marker.removed,true);
 context.progress=985;
 update();
 assert.equal(placed.length,1);
});

test('a three-second marker hold opens editing and movement cancels the gesture',()=>{
 let next=0,opened=0;
 const timers=new Map();
 const handlers={};
 const element={isConnected:true,addEventListener(type,fn){handlers[type]=fn;}};
 const context={
  window:{},setTimeout(fn,delay){const id=++next;timers.set(id,{fn,delay});return id;},
  clearTimeout(id){timers.delete(id);}
 };
 vm.createContext(context);
 vm.runInContext(fs.readFileSync('dist/place-graphics.js','utf8'),context);
 context.bindRahyarMarkerHold(element,()=>opened++);
 const event={isPrimary:true,button:0,clientX:5,clientY:5,stopPropagation(){},preventDefault(){},stopImmediatePropagation(){}};
 const run=delay=>{for(const [id,timer] of timers)if(timer.delay===delay){timers.delete(id);timer.fn();}};
 handlers.pointerdown(event);
 handlers.pointermove({...event,clientX:20});
 run(3000);
 handlers.pointerup(event);
 run(0);
 assert.equal(opened,0);
 handlers.pointerdown(event);
 run(3000);
 assert.equal(opened,1);
 handlers.pointerup(event);
 run(0);
 assert.equal(opened,1);
});

test('the mapped warning replaces the duplicate turn while nearby distinct warnings remain',()=>{
 const source=fs.readFileSync('dist/place-graphics.js','utf8');
 const context=vm.createContext({});
 vm.runInContext(source.slice(source.indexOf(' function distinctRoadWarnings'),source.indexOf(' function markerStyle')),context);
 const mapped={kind:'left',at:520,mapped:true},inferred={kind:'left',at:560};
 const distinct={kind:'merge',at:545},later={kind:'left',at:940};
 assert.deepEqual(Array.from(context.distinctRoadWarnings([inferred,mapped,distinct,later])),
  [mapped,distinct,later]);
});

test('the figure selection is saved independently for each signed-in driver',()=>{
 const storage=new Map();
 const context=vm.createContext({
  window:{RahyarCloud:{user:{id:'driver-a'}}},
  localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},
  navigationReady:false
 });
 vm.runInContext(fs.readFileSync('dist/place-graphics.js','utf8'),context);
 const {markerStyle,setMarkerStyle}=context.window.RahyarPlaceGraphics;
 assert.equal(markerStyle(),'signs');
 setMarkerStyle('figures');
 assert.equal(markerStyle(),'figures');
 context.window.RahyarCloud.user={id:'driver-b'};
 assert.equal(markerStyle(),'signs');
 context.window.RahyarCloud.user={id:'driver-a'};
 assert.equal(markerStyle(),'figures');
});
