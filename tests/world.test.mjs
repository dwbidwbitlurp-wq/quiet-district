import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeWorld} from './world.mjs';
import {walkDistrict,WALK} from './golden.mjs';
import {isFree,canInspect,moveDisk,PLAYER_RADIUS} from '../dist/engine/physics.js';
import {districtNavigator} from '../dist/journalRoute.js';
import {CAR_PLOTS,COLLISION_BUILDINGS} from '../dist/street/layout.js';

for(const [touch,width,height,fps,quality,software,steering=false,rightStick=false] of [
  [false,1440,900,60,'high',false],
  [true,390,844,24,'medium',true],
  [true,568,320,15,'low',true],
  [true,320,568,20,'low',true,true,true],
  [true,1024,768,30,'medium',false,true,false]
])test('no-teleport walk: '+[touch?'touch events':'mouse + keyboard',width+'×'+height,fps+' Hz',quality,steering?'one thumb':'dual',rightStick?'right stick':'standard'].join(', '),t=>{
  const ctx=makeWorld({quality,software});
  const result=walkDistrict(ctx,{touch,width,height,fps,steering,rightStick});
  for(const name of ['Главная улица','Перекрёсток','Кирпичный переулок','Пустой дом','Старая часовня','Старая оранжерея','Заросший парк'])
    assert.ok(result.areas.includes(name),'walk missed '+name);
  t.diagnostic(JSON.stringify({frames:result.frames,soundSteps:result.steps,route:result.checkpoints}));
});

test('both 3D meshes and collisions keep the complete route clear at eye and torso height',()=>{
  const ctx=makeWorld(),T=ctx.THREE;
  ctx.scene.updateMatrixWorld(true);
  const ray=new T.Raycaster(),meshes=[];
  ctx.scene.traverse(o=>{
    if(o.isMesh&&(!o.geometry.getAttribute('flex')||o.geometry.getAttribute('roomTile'))&&!o.material.transparent&&!o.material.isShaderMaterial)meshes.push(o);
  });
  assert.ok(meshes.length>50,'incomplete district');
  let a=new T.Vector3(0,0,32);
  for(const [x,z] of WALK){
    const b=new T.Vector3(x,0,z),dir=b.clone().sub(a).normalize();
    for(const h of [.90,1.64]){
      ray.set(a.clone().setY(h),dir);ray.far=b.distanceTo(a);
      const obstruction=ray.intersectObjects(meshes,false)[0];
      if(obstruction)assert.fail('mesh crossing '+JSON.stringify([x,z,h,obstruction.object.name,obstruction.point.toArray()]));
    }
    a=b;
  }
});

test('journal directions work in every clue order with room props, trees, parked cars, greenhouse and giraffe',()=>{
  const world=makeWorld(),nav=districtNavigator(world);
  const items=world.interactables.filter(i=>['alley','chapel','home','giraffe'].includes(i.id));
  assert.equal(items.length,4,'missing scene interaction');
  const clues=items.filter(i=>i.id!=='giraffe'),animal=items.find(i=>i.id==='giraffe');
  for(const first of clues)for(const second of clues.filter(c=>c!==first)){
    const third=clues.find(c=>c!==first&&c!==second);
    const p={...world.spawn};
    for(const item of [first,second,third,animal]){
      const route=nav.search(p,item);
      assert.ok(route?.length,'no journal path to '+item.id);
      for(const q of route.slice(1)){
        moveDisk(p,q.x-p.x,q.z-p.z,world);
        assert.ok(Math.hypot(p.x-q.x,p.z-q.z)<.02,'blocked en route to '+item.id+' at '+[p.x,p.z]);
      }
      p.yaw=Math.atan2(p.x-item.x,p.z-item.z);
      assert.ok(canInspect(p,item,world),'journal destination out of reach: '+item.id);
    }
  }
});

test('all solid facades, props and margins reject the player, with intended openings kept clear',()=>{
  const ctx=makeWorld(),b=ctx.bounds;
  const wall=(x,z)=>assert.ok(!isFree(x,z,ctx),'walk-through at '+[x,z]);
  const open=(x,z)=>assert.ok(isFree(x,z,ctx),'unintended obstruction at '+[x,z]);
  for(const car of CAR_PLOTS)wall(car.x,car.z);
  for(const [x0,x1,z0,z1] of COLLISION_BUILDINGS){
    for(let x=x0+.16;x<x1;x+=.74)for(let z=z0+.16;z<z1;z+=.74)wall(x,z);
  }
  for(const box of ctx.colliders) {
    if(box.enabled===false)continue;
    assert.ok([box.minX,box.maxX,box.minZ,box.maxZ].every(Number.isFinite));
    assert.ok(box.minX<=box.maxX&&box.minZ<=box.maxZ);
    wall((box.minX+box.maxX)*.5,(box.minZ+box.maxZ)*.5);
  }
  const borderline=PLAYER_RADIUS-.00001;
  for(let z=b.minZ;z<=b.maxZ;z+=.2){wall(b.minX+borderline,z);wall(b.maxX-borderline,z);}
  for(let x=b.minX;x<=b.maxX;x+=.2){wall(x,b.minZ+borderline);wall(x,b.maxZ-borderline);}
  for(const [x,z] of [[-16.7,-12.5],[-31,-2],[31,-2],[5.9,-18],[30,-12],[25,-12],[-4,-27],
    [-8.4,-28.3],[-17.2,-19.1], [6.5,-23.75],[12,-28.4],[6,-48]]) {
    wall(x,z);
  }
  for(const [x,z] of [[0,32],[-13,-19],[-13,-33],[-4,-24],[6,-12],[22,-20],[9.5,-22],[9.5,-31],
    [4,-26.5],[15,-26.5],[9.5,-26.5],[-13,-12.5],[4,-43.1],[-28,-.45],[28,-1]])open(x,z);
  wall(-13,-52);open(-14.08,-46.7);
  assert.ok(ctx.groundHeight(-14.08,-46.7)>.1,'jetty surface missing');
  for(const x of [-6.42,7.32]){
    const p={x,z:16.5};moveDisk(p,0,-6,ctx);
    assert.ok(Math.abs(p.z-10.5)<.001,'blocked sidewalk at x='+x);
  }
});

test('all 24 optional lookout orders are walkable, including the gardener’s trail',async()=>{
  const {VIEWPOINTS}=await import('../dist/engine/viewpoints.js');
  const ctx=makeWorld();
  ctx.found.add('giraffe');
  const nav=districtNavigator(ctx);
  const orders=list=>list.length?list.flatMap((item,i)=>orders(list.filter((_,k)=>i!==k)).map(t=>[item,...t])):[[]];
  const routes=orders(VIEWPOINTS);
  assert.equal(routes.length,24);
  for(const order of routes){
    const p={x:4,z:-43.1,yaw:3};
    for(const goal of order){
      const route=nav.search(p,goal);
      assert.ok(route?.length>1,'no walk to '+goal.id);
      for(const q of route.slice(1)){
        moveDisk(p,q.x-p.x,q.z-p.z,ctx);
        assert.ok(Math.hypot(p.x-q.x,p.z-q.z)<.02,'blocked en route to '+goal.id+' at '+[p.x,p.z]);
      }
      assert.ok(Math.hypot(p.x-goal.x,p.z-goal.z)<=goal.radius);
      assert.equal(nav.search(p,goal).length,1,'arrival must not require looking at a specific point');
      assert.deepEqual([...ctx.found],['giraffe']);
    }
  }
});

test('the journal can leave narrow pews, kerbs, the pier and parked vehicle gaps',()=>{
  const ctx=makeWorld(),nav=districtNavigator(ctx);
  // Passing the 50 cm wall grid is insufficient here: the player can walk
  // into a sliver that contains no coarse grid vertex, then open the map.
  const positions=[
    [16.4,-17.1],[17.95,-15.05],[19.9,-8.05],[19.4,-5.05],
    [-26.6,-3.45],[-28.05,-3.3],[-21.8,.7],[-15.2,-47.2],
    [-10.4,-7.15],[5.65,1.95],[-6.20996,-9.625],[-6.208077,-9.403175]
  ];
  const goals=ctx.interactables.filter(i=>['home','alley'].includes(i.id));
  assert.equal(goals.length,2);
  for(const [x,z] of positions)for(const goal of goals){
    const from={x,z};
    assert.ok(isFree(x,z,ctx));
    const route=nav.search(from,goal);
    assert.deepEqual(from,{x,z},'planning must not move the player');
    assert.ok(route?.length>1,'blocked first turn at '+[x,z]);
    assert.deepEqual(route[0],from);
    const p={x,z};
    for(const q of route.slice(1)){
      moveDisk(p,q.x-p.x,q.z-p.z,ctx);
      assert.ok(Math.hypot(p.x-q.x,p.z-q.z)<.02,'blocked at '+[p.x,p.z]);
    }
    const yaw=Math.atan2(p.x-goal.x,p.z-goal.z);
    assert.ok(canInspect({...p,yaw},goal,ctx));
  }
});
