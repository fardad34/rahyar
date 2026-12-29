'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');const c={};vm.createContext(c);vm.runInContext(fs.readFileSync('dist/map-3d.js','utf8'),c);
test('street readiness excludes relief raster and journey GeoJSON; satellite uses its real imagery source',()=>{const style={sources:{relief:{type:'raster'},streets:{type:'vector'},journey:{type:'geojson'}}};const ids=c.navigationBaseSourceIds(style,false);assert.equal(ids.size,1);assert(ids.has('streets'));assert.equal(c.navigationBaseTileReady({sourceId:'relief',tile:{state:'loaded'}},ids),false);assert.equal(c.navigationBaseTileReady({sourceId:'journey',tile:{state:'loaded'}},ids),false);assert.equal(c.navigationBaseTileReady({sourceId:'streets',sourceDataType:'metadata'},ids),false);assert.equal(c.navigationBaseTileReady({sourceId:'streets',tile:{state:'errored'}},ids),false);assert.equal(c.navigationBaseTileReady({sourceId:'streets',tile:{state:'loaded'}},ids),true,'actual MapLibre 4.7 tile event need not include sourceDataType');assert(c.navigationBaseSourceIds(style,true).has('relief'));});

test('satellite road labels render above imagery without blocking basemap readiness',()=>{
 const style=vm.runInContext('navigationSatellite=true;navigationStyle()',c);
 assert.equal(style.layers.map(layer=>layer.id).join(','),'imagery,imagery-roads');
 assert.match(style.sources['imagery-roads'].tiles[0],/World_Transportation/);
 assert.deepEqual([...c.navigationBaseSourceIds(style,true)],['imagery']);
});

test('reconnection retries a failed 3D map early and a lost graphics context can request restoration',()=>{
 const local={Date:{now:()=>15000},document:{hidden:false},navigator:{onLine:true}};
 vm.createContext(local);vm.runInContext(fs.readFileSync('dist/map-3d.js','utf8'),local);
 const result=vm.runInContext(`
  let styles=0, restores=0;
  navigationMap={setStyle(){styles++;}};
  applyNavigationStyle=()=>navigationMap.setStyle();
  navigationFailed=true;lastStyleRetry=10000;
  recoverNavigationAfterWake();
  recoverNavigationAfterWake(true);
  navigationContextLost=true;graphicsRecovery={restoreContext(){restores++;}};
  retryNavigationStyle();
  [styles,restores].join(',')
 `,local);
 assert.equal(result,'1,1');
});

test('an active route has an independent SVG overlay even if its WebGL line is missing',()=>{
 const nodes=[];
 const attributes=()=>({values:new Map(),style:{},classList:{add(){}},setAttribute(key,value){this.values.set(key,value);},append(){}});
 let pending;
 const local={
  document:{createElementNS:(namespace,tag)=>{const value=attributes();nodes.push([tag,value]);return value;}},
  window:{},setInterval(){},requestAnimationFrame(callback){pending=callback;return 1;},
  coords:[[0,0],[.01,0],[.02,0]],cumulative:[0,1000,2000],routeLength:2000,scale:1,watch:1,
  navigationReady:true,navigationRouteRevision:'',navigationNight:false,routeLineWidth:8,routeLineColor:'purple',
  routeLineColors:{purple:'#7537c6'},routeLayer:{},map:{hasLayer:()=>true},
  project:()=>({along:1000}),hav:()=>1200,routeLineStyle:()=>({color:'#7537c6',weight:8}),
  syncNavigationData(){},
  navigationMap:{
   getCanvasContainer:()=>({clientWidth:800}),getCanvas:()=>({after(){}}),on(){},
   getCenter:()=>({lng:.01,lat:0}),getBounds:()=>({getNorthEast:()=>({lng:.025,lat:.01})}),
   project:([lng,lat])=>({x:lng*10000,y:lat*10000+50}),
   getStyle:()=>({}),getSource:()=>({}),getLayer:id=>id==='journey-line'?null:{},addLayer(){}
  }
 };
 vm.createContext(local);vm.runInContext(fs.readFileSync('dist/map-session-guard.js','utf8'),local);
 local.window.RahyarMapRecovery(true);
 pending();
 assert.equal(nodes.at(-1)[1].values.get('d'),'M0.0 50.0L100.0 50.0L200.0 50.0');
 assert.equal(nodes.at(-1)[1].values.get('stroke'),'#7537c6');
});
