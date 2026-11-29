'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('measures use the provincial reference, matched highway and point on the road',()=>{
 const context=vm.createContext({hav:(a,b)=>Math.hypot((a[0]-b[0])*71500,(a[1]-b[1])*111000)});
 vm.runInContext(fs.readFileSync('dist/road-kilometres.js','utf8'),context);
 const result=vm.runInContext(`(()=>{
  const east=[-101.630147,50.125989],west=[-101.64308,50.137508];
  const road={ref:'1',from:15.205,to:16.796,paths:[[east,west]]};
  const midpoint=east.map((n,i)=>(n+west[i])/2);
  const found=selectRoadMeasure([road],kilometreSources['CA-SK'],midpoint,['1']);
  return [found.km,selectRoadMeasure([road],kilometreSources['CA-SK'],midpoint,['16']),
   roadLineMeasure({paths:[[[0,0,123],[.02,0,121]]]},[.01,0],true).km];
 })()`,context);
 assert(Math.abs(result[0]-16.0005)<.002);
 assert.equal(result[1],null);
 assert.equal(result[2],122);
});
