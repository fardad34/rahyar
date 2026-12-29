'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {gap}=require('../dist/route-memory.js');
const source=fs.readFileSync('dist/app.js','utf8');
const toronto=[-79.38389,43.65333],longlac=[-86.5348,49.78169],nipigon=[-88.26673,49.01681],northBay=[-79.46633,46.3168];
const wawa=[-84.772,47.995];
const testContext=()=>{
 const c=vm.createContext({window:{RahyarRouteMemory:{gap}},routeRetracesItself:()=>false});
 vm.runInContext(source.slice(source.indexOf('const ONTARIO_HIGHWAYS='),source.indexOf('const BC_17_OPTION=')),c);
 return c;
};
test('Highway 11 supplies ordered waypoints for both directions and starts within the corridor',()=>{
 const c=testContext();
 for(const [a,b] of [[northBay,nipigon],[nipigon,northBay],[longlac,toronto],[toronto,longlac]]){
  const route=c.ontarioTruckCorridor([a,b],gap);
  assert(route?.required.length>=3);
  assert.equal(route.points[0],a);assert.equal(route.points.at(-1),b);
  assert(Array.from(route.required).every((p,i)=>!i||Math.sign(p[0]-route.required[i-1][0])===Math.sign(b[0]-a[0])));
 }
 const via=c.northernOntarioVia('on-11',longlac,toronto);
 assert(via?.points.length);
 assert(via.points.every(p=>p[0]>longlac[0]));
});
test('a Highway 17 stop remains intentional, while a Highway 11 stop stays on the northern corridor',()=>{
 const c=testContext();
 assert.equal(c.ontarioTruckCorridor([nipigon,wawa,toronto],gap),null);
 const through=c.ontarioTruckCorridor([nipigon,longlac,toronto],gap);
 assert(through.points.includes(longlac));
 const coastal={geometry:{coordinates:[nipigon,wawa,[-82.41,46.19],northBay,toronto]}};
 assert.equal(c.matchesOntarioTruckCorridor(coastal,through,gap),false);
 assert.equal(c.matchesOntarioTruckCorridor({geometry:{coordinates:through.points}},through,gap),true);
});

test('North Bay through trucks follow 11/17 east of downtown in both directions',()=>{
 const c=testContext(),north=[-79.468,46.345];
 for(const pair of [[north,toronto],[toronto,north]]){
  const policy=c.ontarioTruckCorridor(pair,gap);
  assert.equal(policy.precise.length,3);
  assert.equal(c.matchesOntarioTruckCorridor({geometry:{coordinates:policy.points}},policy,gap),true);
  const throughDowntown={geometry:{coordinates:[north,[-79.465,46.313],[-79.457,46.302],toronto]}};
  assert.equal(c.matchesOntarioTruckCorridor(throughDowntown,policy,gap),false);
 }
});
