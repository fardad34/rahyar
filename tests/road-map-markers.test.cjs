const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');const c={};vm.createContext(c);vm.runInContext(fs.readFileSync('dist/road-map-markers.js','utf8'),c);
test('milestones require mapped distance, never infer kilometre number from a reference or trip distance',()=>{const rows=c.mappedMilestones([{type:'node',lat:49,lon:-86,tags:{highway:'milestone',ref:'station-900'}},{type:'node',lat:49,lon:-86,tags:{highway:'milestone',distance:'123.5'}},{type:'node',lat:49,lon:-86,tags:{highway:'milestone',distance:'70 mi'}}]);assert.equal(rows.length,2);assert.equal(rows[0].label,'km 123.5');assert.equal(rows[1].label,'70 mi');});
test('camera relations distinguish red-light devices from ordinary traffic signals',()=>{const rows=c.mappedRoadPoints([{type:'relation',tags:{enforcement:'traffic_signals'},members:[{type:'node',role:'device',ref:10}]},{type:'node',id:10,lat:49,lon:-86,tags:{}},{type:'node',id:11,lat:49,lon:-86,tags:{highway:'traffic_signals'}}]);assert.equal(rows[0].kind,'redlight');assert.equal(rows[1].kind,'signals');});

test('only route-aligned stop, signal and rail signs survive the active route filter',()=>{
  c.bearingBetween=()=>90;
  const points=[
    {kind:'junction',lon:0,lat:0},
    {kind:'redlight',lon:0,lat:0},
    {kind:'stop',lon:0,lat:0},
    {kind:'signals',lon:5,lat:0},
    {kind:'rail_crossing',lon:10,lat:0},
    {kind:'stop',lon:40,lat:24},
    {kind:'signals',lon:70,lat:26},
    {kind:'stop',lon:90,lat:3,direction:'N'}
  ];
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const result=c.chooseRoadSigns(points,{
    zoom:16,route:true,length:100,distance,
    locate:([along,off])=>({along,off}),pointAt:along=>[along,0]
  });
  assert.deepEqual(Array.from(result,p=>p.kind),['rail_crossing','stop']);
  assert.deepEqual(Array.from(result[1].anchor),[40,0]);
  assert.deepEqual(Array.from(c.chooseRoadSigns(points.slice(0,5),{zoom:16,route:false,distance}),p=>p.kind),['redlight']);
});

test('level crossings parse as rail signs and motorway junctions do not render as signs',()=>{
  const points=c.mappedRoadPoints([
    {type:'node',id:1,lat:49,lon:-86,tags:{railway:'level_crossing'}},
    {type:'node',id:2,lat:49,lon:-86,tags:{highway:'motorway_junction'}}
  ]);
  assert.deepEqual(Array.from(points,p=>p.kind),['rail_crossing']);
});

test('roadside offset stays on the right for all four projected travel directions',()=>{
  const origin={x:0,y:0};
  for(const [x,y,rightX,rightY] of [[0,-1,20,0],[0,1,-20,0],[1,0,0,20],[-1,0,0,-20]]){
    const actual=c.rightShoulderOffset(origin,{x,y},20);
    assert.ok(actual[0]===rightX&&actual[1]===rightY);
  }
});
