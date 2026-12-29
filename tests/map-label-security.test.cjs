'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');

test('favorite labels stay hidden until a marker is opened and render as inert text',()=>{
 const attack='<img src=x onerror=alert(1)>';
 let marker,popup;
 const element=tag=>({tag,textContent:'',children:[],setAttribute(){},append(...items){this.children.push(...items);}});
 const c={
  window:{RahyarTripModel:{validPoint:()=>true}},
  localStorage:{getItem:key=>key==='rahyar.mapMarks.v1'?JSON.stringify([{name:attack,coord:[1,2]}]):'[]'},
  bindRahyarMarkerHold(){},document:{createElement:element},navigationMap:{},setInterval:()=>0,
  maplibregl:{
   Marker:class{constructor({element}){marker=element;}setLngLat(){return this;}addTo(){return this;}},
   Popup:class{setLngLat(){return this;}setDOMContent(box){popup=box;return this;}addTo(){return this;}}
  }
 };
 vm.createContext(c);vm.runInContext(fs.readFileSync('dist/map-places.js','utf8'),c);
 c.window.RahyarMapPlaces.draw();
 assert.equal(marker.textContent,'★');
 marker.onclick({stopPropagation(){}});
 assert.equal(popup.children[0].tag,'strong');
 assert.equal(popup.children[0].textContent,attack);
});
