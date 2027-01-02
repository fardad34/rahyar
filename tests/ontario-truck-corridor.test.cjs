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

test('Toronto to Calgary controls include North Bay, Manitoba Highway 1 and southern Saskatchewan and Alberta',()=>{
 const c=testContext(),calgary=[-114.01,51.04];
 const policy=c.canadianTruckCorridor([toronto,calgary],gap);
 assert(policy.precise.some(([lon,lat])=>lon>-79.46&&lat>46.3&&lat<46.34));
 assert(policy.precise.some(([lon])=>lon===-96.055692));
 assert(policy.precise.some(([lon])=>lon===-107.700408));
 assert(policy.precise.some(([lon])=>lon===-110.70324));
 assert(policy.points.findIndex(point=>point[0]===-96.055692)>policy.points.findIndex(point=>point[0]<-88&&point[0]>-89));
});

test('Winnipeg north destination uses Highway 1 and North Perimeter from eastern Manitoba',()=>{
 const c=testContext(),east=[-95.23,49.704],destination=[-97.15,49.95];
 const policy=c.canadianTruckCorridor([east,destination],gap);
 assert.match(policy.name,/Winnipeg 101/);
 assert.deepEqual(Array.from(policy.precise,point=>point[0]),[-96.055692,-97.14111]);
 assert.equal(c.matchesOntarioTruckCorridor({geometry:{coordinates:[east,[-96.055692,49.661426],[-97.18,49.78],destination]}},policy,gap),false);
});

test('a westbound North Bay recalculation near Fisher Street retains upcoming Highway 11 controls',()=>{
 const c=testContext(),policy=c.canadianTruckCorridor([[-79.44,46.313],[-114.01,51.04]],gap);
 assert(policy.precise.some(([lon,lat])=>lon===-79.4480898&&lat>46.313));
});

test('divided Highway 1 segment controls snap to the carriageway in the requested direction',()=>{
 const c=testContext(),winnipeg=[-97.19,49.923],calgary=[-114.008,51.044];
 const west=c.canadianTruckCorridor([winnipeg,calgary],gap);
 const east=c.canadianTruckCorridor([calgary,winnipeg],gap);
 assert.equal(west.required.find(point=>point[0]===-99.75)[1],49.889885);
 assert.equal(east.required.find(point=>point[0]===-99.75)[1],49.889073);
});

test('Winnipeg eastbound through routing stays on PTH 1 past the PR 207 exit',()=>{
 const c=testContext(),atDeacon=[-96.967,49.834],east=[-95.23,49.704];
 const policy=c.canadianTruckCorridor([atDeacon,east],gap);
 assert.deepEqual(Array.from(policy.precise,point=>point[0]),[-96.055692,-96.75,-96.8720034]);
 assert.deepEqual(Array.from(policy.points,point=>point[0]),[-96.967,-96.8720034,-96.75,-96.055692,-95.23]);
 const detour={geometry:{coordinates:[atDeacon,[-96.914,49.701],[-96.66,49.681],[-96.055692,49.661426],east]}};
 assert.equal(c.matchesOntarioTruckCorridor(detour,policy,gap),false);
});
