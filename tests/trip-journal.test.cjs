const {test}=require('node:test'),assert=require('node:assert/strict'),M=require('../dist/trip-journal-model.js');
function trip(){return {id:'test',status:'completed',origin:{coord:[-123,49]},destination:{coord:[-122,49]},vehicle:'truck',profile:{height:4.15},planned:[[0,0],[1,1]],trace:[],actualMeters:0,plannedMeters:1000,ownerId:'private',debugConsent:true};}
test('GPS history ignores inaccurate, duplicate and implausible fixes; missing intervals do not fabricate driven distance',()=>{const t=trip();assert(M.appendFix(t,{coord:[-123,49],accuracy:5,time:1000}));assert(!M.appendFix(t,{coord:[-122,49],accuracy:200,time:6000}));assert(!M.appendFix(t,{coord:[-122,49],accuracy:5,time:6000}));assert(M.appendFix(t,{coord:[-122.999,49],accuracy:5,time:11000}));const measured=t.actualMeters;assert(measured>50&&measured<100);assert(M.appendFix(t,{coord:[-122,49],accuracy:5,time:7201000}));assert.equal(t.actualMeters,measured);assert.equal(t.trace.at(-1).gap,true);});
test('remembered corridor needs completed trip, matching vehicle profile and nearby endpoints; it never certifies legality',()=>{const t=trip();t.trace=[{coord:t.origin.coord},{coord:t.destination.coord}];assert(M.reusable(t,t.origin.coord,t.destination.coord,'truck',{height:4.15}));assert(!M.reusable({...t,status:'cancelled'},t.origin.coord,t.destination.coord,'truck',{height:4.15}));assert(!M.reusable(t,t.origin.coord,t.destination.coord,'truck',{height:4.5}));assert(!M.reusable(t,[0,0],t.destination.coord,'truck',{height:4.15}));assert.match(M.shareSnapshot(t).legality,/Unverified/);});
test('shared/developer export preserves journey evidence but excludes account IDs and admin/consent fields',()=>{const t=trip();t.trace=[{coord:[-123,49],time:1000,accuracy:5}];const share=M.shareSnapshot(t);assert.equal(share.ownerId,undefined);assert.equal(share.debugConsent,undefined);assert.equal(share.profile.height,4.15);assert.deepEqual(share.planned,t.planned);assert.equal(share.trace[0].accuracy,undefined);assert.equal(share.trace[0].time,1000);});
test('route exclusion validation preserves bounded avoidance coordinates and rejects invalid exclusions',()=>{const route=require('../api/route'),base={locations:[{lon:-123,lat:49},{lon:-122,lat:49}],costing:'auto',exclude_locations:[{lon:-122.5,lat:49,reason:'driver closure'}]};assert.deepEqual(route.validate(base).exclude_locations,[{lon:-122.5,lat:49}]);assert.throws(()=>route.validate({...base,exclude_locations:[{lon:200,lat:49}]}));assert.throws(()=>route.validate({...base,exclude_locations:Array(13).fill({lon:0,lat:0})}));});

test('cloud JSON key ordering does not prevent matching an otherwise identical saved truck profile',()=>{const t=trip();t.profile={height:4.15,width:2.6};t.trace=[{coord:t.origin.coord},{coord:t.destination.coord}];assert(M.reusable(t,t.origin.coord,t.destination.coord,'truck',{width:2.6,height:4.15}));});

test('debug consent is isolated by account and does not carry from a previous driver to a new one',()=>{const storage=new Map([[M.consentKey('driver-a'),'true']]);assert.equal(storage.get(M.consentKey('driver-a')),'true');assert.equal(storage.get(M.consentKey('driver-b')),undefined);assert.equal(storage.get(M.consentKey(null)),undefined);});

test('learning uses real fixes on each side of an outage without treating the missing interval as evidence',()=>{
 const t=trip();
 const points=[-123,-122.9,-122.8,-122.7,-122.6,-122.5,-122.4,-122.3,-122.2,-122.1,-122.01,-122];
 t.status='completed';
 t.trace=points.map((x,i)=>({coord:[x,49],gap:i===4}));
 const query={origin:t.origin.coord,destination:t.destination.coord,vehicle:'truck',profile:{height:4.15}};
 const trace=M.learningTrace(t,query);
 assert(trace.length>=4);
 assert(!trace.some(([x])=>x===points[3]||x===points[4]));
 assert.equal(M.learningTrace(t,{...query,profile:{height:4.5}}).length,0);
});

test('a partial team trip contributes its observed corridor to a later reroute and stops at a GPS gap',()=>{
 const t=trip();t.status='cancelled';
 t.trace=Array.from({length:22},(_,i)=>({coord:[-123+i*.01,49],gap:i===17}));
 const query={origin:[-122.97,49],destination:t.destination.coord,vehicle:t.vehicle,profile:t.profile};
 const trace=M.learningTrace(t,query);
 assert(trace.length>=4&&trace.every(([lon])=>lon<-122.83));
 assert.deepEqual(M.learningTrace(t,{...query,origin:t.destination.coord,destination:t.origin.coord}),[]);
});
