const {test}=require('node:test'),assert=require('node:assert/strict'),M=require('../dist/route-memory');
const context={origin:[-115,51],destination:[-113,51],vehicle:'truck',profile:{height:4.15,weight:39.5}};
const route=line=>({geometry:{coordinates:line},distance:140000,duration:7200,legs:[{steps:[]}]});
const north=route([[-115,51],[-114.3,51],[-114.1,51.2],[-113.8,51.2],[-113.5,51],[-113,51]]),center=route([[-115,51],[-114.3,51],[-114.1,51],[-113.8,51],[-113.5,51],[-113,51]]);
test('a driver choice records distinguishing corridor anchors immediately without requiring a completed trip',()=>{const p=M.create(north,[north,center],context);assert(p);assert(p.points.some(c=>c[1]===51.2));assert(M.matches(p,context));assert(!('status'in p));assert(p.points.length<=4);});
test('remembered defaults are directional, endpoint/profile-specific and reject corrupt stored preferences',()=>{const p=M.create(north,[north,center],context);assert(M.matches(p,{...context,profile:{weight:39.5,height:4.15}}));assert(!M.matches(p,{...context,vehicle:'auto'}));assert(!M.matches(p,{...context,profile:{height:4.5,weight:39.5}}));assert(!M.matches(p,{...context,origin:context.destination,destination:context.origin}));assert(!M.matches({...p,points:[[999,51]]},context));});
test('revalidated preference anchors do not announce intermediate anchor arrivals as destinations',()=>{const r={distance:100,duration:10,legs:[{steps:[{maneuver:{type:'depart'}},{maneuver:{type:'arrive'}}]},{steps:[{maneuver:{type:'depart'}},{maneuver:{type:'arrive'}}]}]};const selected=M.throughRoute(r);assert.equal(selected.preferred,true);assert.equal(selected.legs.length,1);assert.deepEqual(selected.legs[0].steps.map(s=>s.maneuver.type),['depart','notification','notification','arrive']);});
test('an extra anchor on the same road is not a distinct corridor, but an actual urban bypass is',()=>{const same=route([[-115,51],[-114.8,51],[-114,51],[-113,51]]);assert.equal(M.different(same,center),false);assert.equal(M.different(north,center),true);});
test('a local corridor choice learns its nearby branch rather than a much later regional variation',()=>{const a=route([[-115,51],[-114.4,51],[-114.1,51.2],[-113.8,51.2],[-113.4,51],[-110,51],[-105,55],[-100,51]]),b=route([[-115,51],[-114.4,51],[-114.1,51],[-113.8,51],[-113.4,51],[-110,51],[-105,51],[-100,51]]);a.localCorridor=true;const points=M.anchors(a,[a,b]);assert(points.some(p=>p[1]===51.2));assert(points.every(p=>p[0]<-113));});

test('repeated GPS deviations near the destination retain the driven branch as a waypoint',()=>{
 const common=Array.from({length:301},(_,i)=>[-122+i/150,49]);
 const baseline=route([...common,[-119.98,49],[-119.96,49],[-119.90,49]]);
 const used=route([...common,[-119.98,49.012],[-119.96,49.013],[-119.90,49]]);
 const points=M.anchors(used,[baseline],{preferDeviations:true});
 assert(points.some(point=>point[1]>49.01));
 const repeated={points,trace:used.geometry.coordinates,changed:true};
 const standard={points:[[-119.96,49]],trace:baseline.geometry.coordinates,changed:false};
 assert.deepEqual(M.bestDrivenPreference([standard,repeated,repeated]).points,points);
});
