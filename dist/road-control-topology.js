'use strict';

// Connected road approaches shared by the browser and the road-inventory API.
function roadControlApproaches(elements){
  const signs=new Set(elements.filter(node=>node.type==='node'&&['stop','traffic_signals'].includes(node.tags?.highway)).map(node=>node.id));
  const approaches=new Map();
  for(const way of elements){
    if(way.type!=='way'||!way.nodes||!way.geometry||way.tags?.access==='private')continue;
    const oneway=String(way.tags?.oneway||'');
    way.nodes.forEach((id,index)=>{
      if(!signs.has(id))return;
      if(!approaches.has(id))approaches.set(id,new Map());
      const node=way.geometry[index];
      if(!node)return;
      for(const step of [-1,1]){
        const adjacent=way.nodes[index+step];
        if(adjacent===undefined)continue;
        const forward=step<0;
        const incoming=oneway==='-1'?!forward:oneway==='yes'||oneway==='1'||oneway==='true'||way.tags?.junction==='roundabout'?forward:true;
        const path=[];
        for(let cursor=index+step;way.geometry[cursor]&&path.length<8;cursor+=step){
          const point=way.geometry[cursor];
          path.push([point.lon,point.lat]);
          if(Math.hypot(point.lon-node.lon,point.lat-node.lat)>.00035)break;
        }
        const tagged=approaches.get(id);
        const existing=tagged.get(adjacent);
        if(!existing||incoming&&!existing.incoming)tagged.set(adjacent,{path,incoming,forward});
      }
    });
  }
  return approaches;
}

if(typeof module!=='undefined'&&module.exports)module.exports=roadControlApproaches;
