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

test('Saskatchewan Highway 1 keeps its Manitoba reference even when a new trip starts at the same GPS fix',()=>{
 const reference=JSON.parse(fs.readFileSync('dist/sk-highway-1-reference.json','utf8'));
 const hav=(a,b)=>Math.hypot((a[0]-b[0])*71500,(a[1]-b[1])*111000);
 let km=0,index=0;
 while(km<100000){index++;km+=hav(reference.coordinates[index-1],reference.coordinates[index]);}
 const badge={};
 const context=vm.createContext({badge,reference,regionAt:()=>({code:'CA-SK'}),hav,lastPos:reference.coordinates[index],progress:182000,routeRoads:[{at:0,road:'Trans-Canada Highway · 1'}]});
 vm.runInContext(fs.readFileSync('dist/road-kilometres.js','utf8'),context);
 vm.runInContext('skHighwayReference=reference;updateProvinceReference(badge)',context);
 const before=badge.textContent;
 assert.match(before,/^≈ 10\d\.\d km · MB$/);
 vm.runInContext('progress=0;routeRoads=[];updateProvinceReference(badge)',context);
 assert.equal(badge.textContent,before);
});

test('BC Highway 1 uses one fixed origin across directional segments',()=>{
 const context=vm.createContext({hav:(a,b)=>Math.hypot((a[0]-b[0])*71500,(a[1]-b[1])*111000)});
 vm.runInContext(fs.readFileSync('dist/road-kilometres.js','utf8'),context);
 const result=vm.runInContext(`[
  bcRouteKilometre({ref:'1',section:'0514'},0).km,
  bcRouteKilometre({ref:'1',section:'0515'},14.506).km,
  bcRouteKilometre({ref:'1',section:'1829'},45.612).km,
  abHighwayOneOffsets.get(2),
  abHighwayOneOffsets.get(22)
 ]`,context);
 assert.equal(result[0],result[1]);
 assert(Math.abs(result[0]-12.709)<.00001);
 assert(result[2]>850);
 assert.equal(result[3],81.9);
 assert(result[4]>480);
});

test('signed BC corridor matches both ramps of exit 478 and interpolates only between mapped exits',()=>{
 const context=vm.createContext({});
 vm.runInContext(fs.readFileSync('dist/road-kilometres.js','utf8'),context);
 const measure=km=>vm.runInContext("signedBCRoadPosition({ref:'1',origin:'Horseshoe Bay',section:'2078',km:"+km+"})",context);
 assert.equal(measure(552).exit,478);
 assert.equal(measure(485).exit,411);
 assert(Math.abs(measure(500).km-426.4)<.1);
 assert.equal(measure(560),null);
});
