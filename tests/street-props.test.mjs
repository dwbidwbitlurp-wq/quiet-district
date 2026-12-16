import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../dist/vendor/three.module.js';
import {buildStreet} from '../dist/street.js';
import {CAR_PLOTS,localToWorld} from '../dist/street/layout.js';
import {canInspect,isFree} from '../dist/engine/physics.js';

const checked=[];
const ctx={THREE,scene:new THREE.Scene(),quality:'high',groundHeight:()=>0,
  bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},collect:id=>checked.push(id)};
const props=buildStreet(ctx);
ctx.scene.updateMatrixWorld(true);
const panes=props.children.filter(p=>p.name.endsWith('.windscreen'));

function frontRay(id,x,height){
  const car=CAR_PLOTS.find(p=>p.id===id);
  const [u,v]=localToWorld(x,car.d*.5+.7,car.x,car.z,car.yaw);
  const direction=new THREE.Vector3(-Math.sin(car.yaw),0,-Math.cos(car.yaw));
  return new THREE.Raycaster(new THREE.Vector3(u,height,v),direction,0,2.2);
}

test('windscreens have actual clear openings, not dark decals on a solid pane',()=>{
  assert.ok(panes.length>=3);
  for(const p of panes){
    assert.equal(p.material.transparent,true);
    assert.equal(p.material.depthWrite,false);
    assert.equal(p.castShadow,false);
  }
  assert.equal(frontRay('parcel',0,1.72).intersectObjects(panes).length,0,'van windscreen hole');
  assert.equal(frontRay('parcel',.73,1.72).intersectObjects(panes).length,1,'glass retained near pillar');
  assert.equal(frontRay('silver',0,1.19).intersectObjects(panes).length,1,'intact sedan glass');
  const interior=props.children.filter(p=>p.name.includes('pileup.flat'));
  const throughOpening=frontRay('parcel',0,1.72);throughOpening.far=3.81;
  assert.notEqual(throughOpening.intersectObjects(interior).length,0,'cabin silhouette behind shattered pane');
});

test('extra wear and litter preserve the street and schoolbag route',()=>{
  for(const {x,z,id} of CAR_PLOTS)assert(!isFree(x,z,ctx),id);
  assert(isFree(0,32,ctx));
  assert(isFree(0,20,ctx));
  assert(isFree(-13,-12.5,ctx));
  const bag=ctx.interactables.find(item=>item.id==='alley');
  assert(canInspect({x:-13,z:-12.5,yaw:Math.PI*.5},bag,ctx));
  bag.action();
  assert.deepEqual(checked,['alley']);
});
