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
  waitForNavigationStyle=()=>{};
  navigationFailed=true;lastStyleRetry=10000;
  recoverNavigationAfterWake();
  recoverNavigationAfterWake(true);
  navigationContextLost=true;graphicsRecovery={restoreContext(){restores++;}};
  retryNavigationStyle();
  [styles,restores].join(',')
 `,local);
 assert.equal(result,'1,1');
});
