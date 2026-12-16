import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerLayout, CAR_PLOTS} from '../dist/street/layout.js';
import {CLUES} from '../dist/engine/story.js';
import {isFree,canInspect,moveDisk,hasSight} from '../dist/engine/physics.js';
import {districtNavigator} from '../dist/journalRoute.js';
import {routeLength} from '../dist/navigation.js';

const spawn={x:0,z:32};
const park={id:'giraffe',x:6,z:-48,radius:4.5};
const bounds={minX:-32,maxX:32,minZ:-70,maxZ:38};
const makeWorld=()=>{
  const ctx={bounds,colliders:[]};registerLayout(ctx);return ctx;
};
const walk=(r,ctx,item)=>{
  assert.ok(r?.length,'path to '+item.id);
  const position={...r[0]};
  for(const p of r.slice(1)) {
    moveDisk(position,p.x-position.x,p.z-position.z,ctx);
    assert.ok(Math.hypot(p.x-position.x,p.z-position.z)<.025,'real controller can follow every segment to '+JSON.stringify(p));
  }
  position.yaw=Math.atan2(position.x-item.x,position.z-item.z);
  assert.ok(canInspect(position,item,ctx),'legal arrival position for '+item.id);
  return position;
};
test('street layout: real player can bypass the two crashed cars via either sidewalk',()=>{
  const ctx=makeWorld();
  assert.ok(isFree(spawn.x,spawn.z,ctx));
  assert.ok(!isFree(-1.78,13.42,ctx));
  assert.ok(!isFree(3.36,12.35,ctx));
  assert.ok(CAR_PLOTS.every(car=>!isFree(car.x,car.z,ctx)));
  for(const x of [-6.42,7]){
    const p={x,z:16.5};assert.ok(isFree(x,p.z,ctx));
    moveDisk(p,0,-6,ctx);
    assert.ok(Math.abs(p.z-10.5)<.001,'blocked sidewalk at x='+x);
  }
  assert.equal(hasSight(0,29,0,26,ctx),true);
});
test('street and vehicle geometry: interaction approach from spawn to all three clues and the park',()=>{
  const ctx=makeWorld(),nav=districtNavigator(ctx);
  for(const clue of [...CLUES,park]){
    const path=nav.search(spawn,clue);
    walk(path,ctx,clue);
    const length=routeLength(path);
    assert.ok(length>30 && length<125,'unexpected distance '+length);
  }
});
test('district route is solvable in all six collectible orders',()=>{
  const ctx=makeWorld(),nav=districtNavigator(ctx);
  for(const first of CLUES) for(const second of CLUES.filter(c=>c!==first)){
    const third=CLUES.find(c=>c!==first&&c!==second);
    let at=spawn;
    for(const clue of [first,second,third,park]) at=walk(nav.search(at,clue),ctx,clue);
  }
});
