'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('a later trip prepares a learned connectivity gap while still online',async()=>{
 let now=100000,reachable=false,prepares=0;
 const storage=new Map(),timeouts=new Map();
 const context={
  window:{RahyarCloud:{user:{id:'driver'}},addEventListener(){},async rahyarPrepareKnownCoverage(){prepares++;}},
  document:{hidden:false},navigator:{onLine:true},
  localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},
  watch:1,session:1,lastPos:[1000,0],coords:[[0,0],[5000,0]],progress:1000,isDemo:false,
  Date:{now:()=>now},roadPositionFresh:()=>true,hav:(a,b)=>Math.abs(a[0]-b[0]),project:point=>({along:point[0],off:0}),
  AbortController,fetch:async()=>{
   if(!reachable)throw Error('Connection lost');
   return {redirected:false,ok:true,json:async()=>({service:'rahyar'})};
  },
  setInterval(){},setTimeout(fn){const id=timeouts.size;timeouts.set(id,fn);return id;},clearTimeout:id=>timeouts.delete(id)
 };
 vm.createContext(context);
 vm.runInContext(fs.readFileSync('dist/network-gaps.js','utf8'),context);
 const sample=async(x,connected)=>{
  now+=10000;context.lastPos=[x,0];context.progress=x;reachable=connected;context.navigator.onLine=connected;
  await context.window.RahyarNetworkGaps.sample();
 };
 await context.window.RahyarNetworkGaps.sample();
 assert.equal(context.window.RahyarNetworkGaps.status,'service');
 assert.equal(storage.size,0);
 await sample(1000,false);
 await sample(1500,false);
 await sample(1700,true);
 await sample(1800,true);
 assert.deepEqual(JSON.parse(storage.get('rahyar.networkGaps.v1.driver'))[0].start,[1000,0]);
 assert.equal(prepares,0);
 context.session=2;
 await sample(300,true);
 await sample(500,true);
 assert.equal(prepares,1);
});
