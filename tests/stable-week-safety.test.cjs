'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=name=>fs.readFileSync('dist/'+name,'utf8');

test('estimated downhill warns for a steep descent when no posted grade is present',()=>{
 const c={};vm.createContext(c);
 vm.runInContext(source('elevation.js').split('(() => {')[0],c);
 const points=[{at:1500,height:400},{at:1750,height:379},{at:2000,height:395}];
 const result=c.estimatedRoadDescent(points,500,new Set());
 assert.equal(result.value,-8.4);
 assert.equal(result.estimated,true);
 assert.equal(c.estimatedRoadDescent(points,500,new Set([result.id])),null);
 assert.equal(c.estimatedRoadDescent(points,1850,new Set()),null);
});

test('bridge limits keep axle and clearance units separate',()=>{
 const c={window:{}};vm.createContext(c);vm.runInContext(source('bridge-warnings.js'),c);
 assert.equal(c.bridgeLimitValue('4.40 m','height'),4.4);
 assert.equal(c.bridgeLimitValue('440 cm','height'),4.4);
 assert(Math.abs(c.bridgeLimitValue('14\' 5"','height')-4.3942)<.00001);
 assert.equal(c.bridgeLimitValue('8500 kg','axle'),8.5);
 assert.equal(c.bridgeLimitValue('default','height'),null);
 assert.equal(c.bridgeLimitValue('4.4 m','axle'),null);
});

test('an available update waits through a live or paused route',async()=>{
 const callbacks=[];
 let reloads=0;
 const c={
  document:{querySelector:selector=>selector.startsWith('meta')?{content:'old'}:null,hidden:false,addEventListener(){}},
  navigator:{onLine:true,serviceWorker:{getRegistration:async()=>undefined}},
  window:{addEventListener(){}},watch:7,coords:[[0,0],[1,0]],routeBusy:false,
  fetch:async()=>({ok:true,text:async()=>''}),DOMParser:class{parseFromString(){return {querySelector:()=>({content:'new'})};}},
  location:{reload(){reloads++;}},setInterval:fn=>callbacks.push(fn)
 };
 vm.createContext(c);vm.runInContext(source('automatic-update.js'),c);
 await new Promise(resolve=>setImmediate(resolve));
 callbacks[1]();
 assert.equal(reloads,0);
 c.watch=null;callbacks[1]();
 assert.equal(reloads,0);
 c.coords=[];callbacks[1]();
 assert.equal(reloads,1);
});

test('mapped bridge warning reappears in the final kilometre and clears after passage',async()=>{
 let now=0;
 const route={geometry:{coordinates:[[-79,43],[-79,43.1]]}};
 const c={
  window:{},document:{createElement:()=>({setAttribute(){},hidden:true})},
  Date:{now:()=>now},activeRouteVehicle:'truck',activeNavigationRoute:route,
  activeTruckProfile:{height:4.3,axle_load:9},progress:0,
  getJSON:async()=>({elements:[{type:'node',id:1,lon:-79,lat:43.05,tags:{maxheight:'4.3',maxaxleload:'8 t'}}]}),
  URLSearchParams,project:()=>({along:3000,off:0}),nearDistance:distance=>distance+' m'
 };
 vm.createContext(c);vm.runInContext(source('bridge-warnings.js'),c);
 const host={append(node){this.notice=node;}},warnings=c.window.RahyarBridgeWarnings;
 warnings.update(true,host);
 await new Promise(resolve=>setImmediate(resolve));
 warnings.update(true,host);
 assert.equal(host.notice.hidden,false);
 assert.match(host.notice.textContent,/height conflict.*axle weight exceeds limit/);
 now=15001;warnings.update(true,host);
 assert.equal(host.notice.hidden,true);
 c.progress=2000;warnings.update(true,host);
 assert.equal(host.notice.hidden,false);
 c.progress=3010;warnings.update(true,host);
 assert.equal(host.notice.hidden,false);
 c.progress=3050;warnings.update(true,host);
 assert.equal(host.notice.hidden,true);
});
