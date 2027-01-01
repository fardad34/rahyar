'use strict';

// Connected road approaches shared by the browser and the road-inventory API.
function roadControlApproaches(elements){
  const signs=new Set(elements.filter(node=>node.type==='node'&&['stop','traffic_signals'].includes(node.tags?.highway)).map(node=>node.id));
  const approaches=new Map();
  const neighbours=new Map();
  for(const way of elements){
    if(way.type!=='way'||!way.nodes||!way.tags?.highway||way.tags.highway==='service'||way.tags.access==='private')continue;
    way.nodes.forEach((id,index)=>{
      if(!neighbours.has(id))neighbours.set(id,new Set());
      const adjacent=neighbours.get(id);
      if(index>0)adjacent.add(way.nodes[index-1]);
      if(index+1<way.nodes.length)adjacent.add(way.nodes[index+1]);
    });
  }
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
        let junction=null;
        for(let cursor=index+step;way.geometry[cursor]&&path.length<8;cursor+=step){
          const point=way.geometry[cursor];
          path.push([point.lon,point.lat]);
          if(!junction&&(neighbours.get(way.nodes[cursor])?.size||0)>=3)junction=path.at(-1);
          if(Math.hypot(point.lon-node.lon,point.lat-node.lat)>.00035)break;
        }
        const tagged=approaches.get(id);
        const existing=tagged.get(adjacent);
        if(!existing||incoming&&!existing.incoming)tagged.set(adjacent,{path,incoming,forward,...(junction?{junction}:{})});
      }
    });
  }
  return approaches;
}

if(typeof module!=='undefined'&&module.exports)module.exports=roadControlApproaches;
