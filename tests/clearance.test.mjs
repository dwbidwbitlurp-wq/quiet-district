import {test} from 'node:test';
import assert from 'node:assert/strict';
import {geometryAudit} from './solid-audit.mjs';
import {makeWorld} from './world.mjs';
import {installObservations,OBSERVATIONS} from '../dist/engine/observations.js';
import {districtNavigator} from '../dist/journalRoute.js';
import {canInspect,isFree,moveDisk,EYE_HEIGHT} from '../dist/engine/physics.js';
import {FOOTBRIDGE} from '../dist/street/footbridge.js';
import {localToWorld} from '../dist/street/layout.js';

for(const software of [false,true])test('no disconnected walkable pockets or static surface leaks: '+(software?'compact':'full'),t=>{
  const ctx=makeWorld({software,quality:software?'low':'high'});
  const audit=geometryAudit(ctx);
  t.diagnostic(JSON.stringify({walkable:audit.walkable,free:audit.free,
    heights:audit.levels.length,samples:audit.samples,overlaps:audit.overlaps}));
  assert.ok(audit.walkable>330000&&audit.samples>400000,'world or scan incomplete');
  assert.equal(audit.free,audit.walkable,'inaccessible cells around '+JSON.stringify(audit.stray.slice(0,5)));
  assert.equal(audit.overlaps,0,'walkable overlap with static mesh: '+JSON.stringify(audit.findings.slice(0,5)));
});
test('all optional readings are approachable and rereadable without changing three-clue progress',()=>{
  const ctx=makeWorld();
  const read=[];
  installObservations(ctx,entry=>read.push(entry.id));
  const solver=districtNavigator(ctx),p={...ctx.spawn};
  for(const entry of OBSERVATIONS) {
    const item=ctx.interactables.find(i=>i.id===entry.id);
    assert.ok(item?.optional);
    const route=solver.search(p,item);
    assert.ok(route?.length,'cannot walk to '+item.id);
    for(const q of route.slice(1)){
      moveDisk(p,q.x-p.x,q.z-p.z,ctx);
      assert.ok(Math.hypot(p.x-q.x,p.z-q.z)<.02,'blocked en route to '+item.id);
    }
    p.yaw=Math.atan2(p.x-item.x,p.z-item.z);
    assert.ok(canInspect(p,item,ctx),'blocked optional sightline '+item.id);
    assert.ok(item.action());assert.ok(item.action());
    assert.deepEqual(read.slice(-2),[item.id,item.id]);
    assert.ok(ctx.observed.has(item.id));
    assert.equal(ctx.found.size,0,'optional reading counted as a required clue');
  }
});
test('journal acknowledges current reach, including a giraffe already close enough for a gesture',()=>{
  const ctx=makeWorld({software:true});
  const nav=districtNavigator(ctx);
  for(const [id,x,z] of [['giraffe',4,-43],['home',-8.3,-26.5],['alley',-13.2,-12.5],['chapel',23.15,-12]]) {
    const item=ctx.interactables.find(i=>i.id===id);
    const yaw=Math.atan2(x-item.x,z-item.z);
    assert.ok(canInspect({x,z,yaw},{...item,enabled:true,available:null},ctx));
    assert.deepEqual(nav.search({x,z},item),[{x,z}]);
  }
});

test('walk and run across both sides of the arched bridge above its real visible surface',t=>{
  const ctx=makeWorld({software:true}),T=ctx.THREE,b=FOOTBRIDGE;
  const point=(u,q)=>localToWorld(u,q,b.x,b.z,b.yaw);
  const solid=[],ray=new T.Raycaster();
  ctx.scene.updateMatrixWorld(true);
  ctx.scene.traverse(mesh=>{
    if(mesh.isMesh&&mesh.userData.street&&mesh.material?.name==='District / stone')solid.push(mesh);
  });
  assert.ok(solid.length>0);
  let maxError=0,minAbove=Infinity,steps=0;
  ray.far=2;
  for(const u of [-.67,.04,.67])for(let n=0;n<27;n++){
    const [x,z]=point(u,(n/26-.5)*8.5);
    assert.ok(isFree(x,z,ctx),'blocked deck at '+[x,z]);
    ray.set(new T.Vector3(x,1.35,z),new T.Vector3(0,-1,0));
    const hit=ray.intersectObjects(solid,false)[0];
    assert.ok(hit,'missing bridge deck at '+[x,z]);
    maxError=Math.max(maxError,Math.abs(hit.point.y-ctx.groundHeight(x,z)));
  }
  assert.ok(maxError<.035,'physics not on the surface: '+maxError);
  for(const side of [-1,1])for(const q of [-3,-1,0,1,3]){
    const [x,z]=point(0,q),[x1,z1]=point(side*2.7,q),p={x,z};
    moveDisk(p,x1-x,z1-z,ctx);
    assert.ok(Math.hypot(p.x-x,p.z-z)<b.curb,'slipped through a parapet');
  }
  for(const dir of [-1,1])for(const fps of [15,30,60])for(const run of [false,true]){
    const p=ctx.player,[x,z]=point(.04,dir*5),[tx,tz]=point(.04,-dir*5);
    p.place({x,z,yaw:b.yaw+(dir<0?Math.PI:0)});
    const input={turn:0,tilt:0,forward:1,right:0,run};
    let walked=0;
    for(let i=0;i<fps*5&&walked<10;i++){
      walked+=p.update(1/fps,input,ctx.settings);steps++;
      const h=ctx.camera.position.y-ctx.groundHeight(p.x,p.z);
      minAbove=Math.min(h,minAbove);
      assert.ok(Math.abs(h-EYE_HEIGHT)<.21,'unsafe height change on the bridge');
    }
    assert.ok(Math.hypot(p.x-tx,p.z-tz)<.41,'blocked crossing at '+fps+' Hz');
  }
  t.diagnostic(JSON.stringify({deckSamples:81,steps,minAbove,maxError}));
});
