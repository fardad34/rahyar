const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');const c={};vm.createContext(c);vm.runInContext(fs.readFileSync('dist/road-control-topology.js','utf8'),c);vm.runInContext(fs.readFileSync('dist/road-map-markers.js','utf8'),c);
test('milestones require mapped distance, never infer kilometre number from a reference or trip distance',()=>{const rows=c.mappedMilestones([{type:'node',lat:49,lon:-86,tags:{highway:'milestone',ref:'station-900'}},{type:'node',lat:49,lon:-86,tags:{highway:'milestone',distance:'123.5'}},{type:'node',lat:49,lon:-86,tags:{highway:'milestone',distance:'70 mi'}}]);assert.equal(rows.length,2);assert.equal(rows[0].label,'km 123.5');assert.equal(rows[1].label,'70 mi');});
test('camera relations distinguish red-light devices from ordinary traffic signals',()=>{const rows=c.mappedRoadPoints([{type:'relation',tags:{enforcement:'traffic_signals'},members:[{type:'node',role:'device',ref:10}]},{type:'node',id:10,lat:49,lon:-86,tags:{}},{type:'node',id:11,lat:49,lon:-86,tags:{highway:'traffic_signals'}}]);assert.equal(rows[0].kind,'redlight');assert.equal(rows[1].kind,'signals');});

test('only confirmed incoming controls on the active route are drawn',()=>{
  c.bearingBetween=()=>90;
  const incoming=(path,forward=true)=>({path,incoming:true,forward});
  const points=[
    {kind:'junction',lon:0,lat:0},
    {kind:'redlight',lon:0,lat:0},
    {kind:'rail_crossing',lon:10,lat:0},
    {kind:'stop',lon:40,lat:1,approaches:[incoming([[17,1]])]},
    {kind:'stop',lon:65,lat:3,approaches:[incoming([[65,25]])]},
    {kind:'stop',lon:95,lat:2,direction:'backward',approaches:[incoming([[75,2]]),incoming([[115,2]],false)]},
    {kind:'signals',lon:120,lat:2,approaches:[incoming([[140,2]],false)]},
    {kind:'signals',lon:145,lat:1,approaches:[incoming([[125,1]])]},
    {kind:'signals',lon:170,lat:2},
    {kind:'signals',lon:190,lat:20,approaches:[incoming([[170,20]])]}
  ];
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const options={zoom:16,route:true,length:220,distance,
    locate:([along,off])=>({along,off:Math.abs(off)}),pointAt:along=>[along,0]};
  assert.deepEqual(Array.from(c.chooseRoadSigns(points,options),p=>[p.kind,p.lon]),
    [['rail_crossing',10],['signals',145],['stop',40]]);
  assert.deepEqual(Array.from(c.chooseRoadSigns(points,{...options,progress:70}),p=>p.lon),[10,145]);
  assert.deepEqual(Array.from(c.chooseRoadSigns(points,{...options,route:false}),p=>p.kind),['redlight']);
});

test('Overpass directional controls only accept the incoming leg of a one-way road',()=>{
  const points=c.mappedRoadPoints([
    {type:'node',id:2,lat:49,lon:-86,tags:{highway:'traffic_signals','traffic_signals:direction':'forward'}},
    {type:'way',nodes:[1,2,3],tags:{oneway:'yes'},geometry:[
      {lon:-86.001,lat:49},{lon:-86,lat:49},{lon:-85.999,lat:49}
    ]}
  ]);
  assert.equal(points[0].direction,'forward');
  assert.deepEqual(Array.from(points[0].approaches,a=>[a.forward,a.incoming]),[[true,true],[false,false]]);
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

test('both westbound Trans-Canada lights in Brandon survive without cross-street or eastbound lights',()=>{
 const {points}=require('../api/data/osm-highway-signals.json');
 // Highway 1 westbound coordinates from a routed OSM test across both intersections.
 const route=[[-99.937995,49.886923],[-99.948772,49.886923],[-99.962041,49.886909],[-99.969,49.88691]];
 const distance=(a,b)=>Math.hypot((a[0]-b[0])*71650,(a[1]-b[1])*111195);
 const starts=[0];for(let i=1;i<route.length;i++)starts.push(starts.at(-1)+distance(route[i-1],route[i]));
 const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
 const options={zoom:16,route:true,distance,length:starts.at(-1),locate:p=>{
  let best={off:Infinity};
  for(let i=1;i<route.length;i++){
   const a=route[i-1],b=route[i],fraction=Math.max(0,Math.min(1,(p[0]-a[0])/(b[0]-a[0])));
   const off=distance(p,mix(a,b,fraction));
   if(off<best.off)best={off,along:starts[i-1]+fraction*(starts[i]-starts[i-1])};
  }
  return best;
 },pointAt:along=>{
  const i=Math.max(1,starts.findIndex(value=>value>=along));
  return mix(route[i-1],route[i],(along-starts[i-1])/(starts[i]-starts[i-1]));
 }};
 const drawn=c.chooseRoadSigns(points,options);
 assert.deepEqual(Array.from(drawn,p=>p.id),[9406440525,10250518638]);
});

test('a connected short incoming signal approach remains visible at a split intersection',()=>{
 const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 const result=c.chooseRoadSigns([
  {kind:'signals',lon:20,lat:0,approaches:[{path:[[12,0]],incoming:true}]},
  {kind:'signals',lon:60,lat:0,approaches:[{path:[[60,8]],incoming:true}]}
 ],{zoom:16,route:true,length:100,distance,locate:([along,off])=>({along,off:Math.abs(off)}),pointAt:x=>[x,0]});
 assert.deepEqual(Array.from(result,p=>p.lon),[20]);
});

test('a signal beyond the crossing is placed before the junction in map coordinates',()=>{
 const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 const options={zoom:16,route:true,length:100,distance,locate:([along,off])=>({along,off:Math.abs(off)}),pointAt:x=>[x,0]};
 const signal={kind:'signals',lon:40,lat:0,approaches:[{incoming:true,path:[[17,0]],junction:[29,0]}]};
 for(const zoom of [13,16,20]){
  const [shown]=c.chooseRoadSigns([signal],{...options,zoom});
  assert.deepEqual(Array.from(shown.anchor),[24,0]);
  const base=c.geographicSignalPosition(shown.anchor,shown.before,shown.after);
  assert.equal(base[0],24);
  assert(base[1]<0);
 }
 assert.equal(c.chooseRoadSigns([signal],{...options,progress:36}).length,0);
});

test('Highway 1 replay through Redcliff and Medicine Hat retains five signals for the travelled carriageway',()=>{
 const route=require('./fixtures/medicine-hat-redcliff-highway1.json').coordinates;
 const {points}=require('../api/data/osm-highway-signals.json');
 const distance=(a,b)=>Math.hypot((a[0]-b[0])*71500,(a[1]-b[1])*111320);
 const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
 const lengths=[0];for(let i=1;i<route.length;i++)lengths.push(lengths.at(-1)+distance(route[i-1],route[i]));
 const locate=point=>{
  let best={off:Infinity};
  for(let i=1;i<route.length;i++){
   const a=route[i-1],b=route[i],x=(b[0]-a[0])*71500,y=(b[1]-a[1])*111320;
   const t=Math.max(0,Math.min(1,((point[0]-a[0])*71500*x+(point[1]-a[1])*111320*y)/(x*x+y*y||1)));
   const off=distance(point,mix(a,b,t));
   if(off<best.off)best={off,along:lengths[i-1]+(lengths[i]-lengths[i-1])*t};
  }
  return best;
 };
 const pointAt=at=>{
  const i=Math.max(1,lengths.findIndex(value=>value>=at));
  return mix(route[i-1],route[i],(at-lengths[i-1])/(lengths[i]-lengths[i-1]));
 };
 const drawn=c.chooseRoadSigns(points,{zoom:16,route:true,distance,locate,length:lengths.at(-1),pointAt});
 assert.deepEqual(Array.from(drawn,p=>p.id).sort((a,b)=>a-b),[567247280,1119627508,2126661856,2126685506,14042135938]);
 assert(drawn.every(p=>locate(p.anchor).along<locate([p.lon,p.lat]).along));
});
