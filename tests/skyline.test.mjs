import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {Forge} from '../dist/street/forge.js';
import {skyline} from '../dist/street/skyline.js';

for(const software of [false,true])test('far skyline district remains a small, depth-separated render batch: '+(software?'Canvas':'WebGL'),()=>{
  const scene=new THREE.Scene(),colliders=[];
  const forge=new Forge({THREE,scene,colliders,quality:'low',software});
  skyline(forge);
  forge.finish();
  const layer=forge.root.children.filter(o=>o.name.includes(' • far-civic-layer.'));
  assert.ok(layer.length>0&&layer.length<=3);
  let triangles=0;
  for(const mesh of layer){
    const g=mesh.geometry;
    triangles+=(g.index?.count??g.attributes.position.count)/3;
    g.computeBoundingBox();
    assert.ok(g.boundingBox.max.z< -115,'far façades must not encroach on the near streets');
    assert.ok(g.boundingBox.max.y>40,'high silhouette remains visible beyond the low ring');
  }
  assert.ok(triangles>=90&&triangles<650,'silhouette budgets: '+triangles);
  assert.equal(colliders.length,0,'unreachable scenery is not a collider');
});
