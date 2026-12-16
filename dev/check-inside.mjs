/* Geometry inventory; verification lives in tests/interiors.test.mjs. */
import * as THREE from '../dist/vendor/three.module.js';
import {buildInteriors} from '../dist/interiors.js';

for(const software of [true,false]){
  const ctx={THREE,scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),software};
  const start=performance.now();
  const {rooms}=buildInteriors(ctx);
  console.log(software?'Software':'WebGL',Math.round(performance.now()-start)+'ms',
    ctx.colliders.length+' solids',ctx.vegetation.length+' vegetation anchors');
  for(const room of rooms){
    const rows=[];
    for(const node of room.children){
      const g=node.geometry;
      if(!g)continue;
      const vertices=g.attributes.position.count;
      const bytes=Object.values(g.attributes).reduce((sum,a)=>sum+a.array.byteLength,g.index?.array.byteLength||0);
      rows.push({name:node.name,vertices,triangles:node.isMesh?(g.index?.count||vertices)/3:0,KiB:Math.round(bytes/1024)});
    }
    console.log(room.name,room.userData.triangles+' triangles');
    console.table(rows);
  }
  for(const item of ctx.interactables)console.log(item.id,item.x,item.y,item.z,item.label);
}

