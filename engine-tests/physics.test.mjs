import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {PLAYER_RADIUS,EYE_HEIGHT,Walker,isFree,moveDisk,hasSight,nearestFree,canInspect} from '../dist/engine/physics.js';
import {CLUES,defaultSettings,validSettings,createArchive,countClues,complete,validSave} from '../dist/engine/story.js';
import {registerLayout} from '../dist/street/layout.js';
import {districtNavigator} from '../dist/journalRoute.js';
const env = () => ({
  THREE,camera:new THREE.PerspectiveCamera(),spawn:{x:0,z:32,yaw:0},
  groundHeight:()=>0, colliders:[], bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},
  interactables:[]
});
const box=(minX,maxX,minZ,maxZ)=>({minX,maxX,minZ,maxZ});
const axis=(change={})=>({right:0,forward:0,run:false,tilt:0,turn:0,...change});
const near=(x,y,tolerance=1e-5)=>assert.ok(Math.abs(x-y)<tolerance, x+' differs from '+y);
function random(seed){return ()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);}
test('camera looks along -Z by default and rotates to the right with a negative yaw',()=>{
  const ctx=env(),p=new Walker(ctx);p.place(ctx.spawn);
  p.syncCamera(defaultSettings());
  const d=ctx.camera.getWorldDirection(new THREE.Vector3());
  near(d.x,0);assert.ok(d.z<-.99);
  p.aim(-Math.PI/2,0);
  p.update(.1,axis({forward:1}),defaultSettings());
  assert.ok(p.x>0);near(p.z,32);
  ctx.camera.getWorldDirection(d);
  assert.ok(d.x>.99);
  p.aim(0,200);near(p.pitch,1.42);p.aim(0,-300);near(p.pitch,-1.42);
});
test('substeps cannot cross a thin wall, even at very low FPS',()=>{
  const ctx=env();ctx.colliders.push(box(-5,5,0,.001));
  const p={x:0,z:10};moveDisk(p,0,-22,ctx);
  near(p.z,PLAYER_RADIUS+.001,.002);
  assert.ok(isFree(p.x,p.z,ctx));
  ctx.colliders[0].enabled=false;
  moveDisk(p,0,-2,ctx);assert.ok(p.z<0);
});
test('circle slides parallel to the wall, stops at boundaries and can use narrow doors',()=>{
  const ctx=env();ctx.colliders.push(box(1,1.3,-10,10));
  const p={x:0,z:5};moveDisk(p,4,-10,ctx);
  near(p.x,1-PLAYER_RADIUS,.0015);near(p.z,-5);
  moveDisk(p,-50,0,ctx);
  near(p.x,ctx.bounds.minX+PLAYER_RADIUS,.0015);
  p.x=0;p.z=2;
  ctx.colliders=[box(-8,-.30,-.01,0),box(.30,8,-.01,0)];
  moveDisk(p,0,-4,ctx);near(p.z,-2);
  ctx.colliders=[box(-8,-.27,-.01,0),box(.27,8,-.01,0)];
  moveDisk(p,0,4,ctx);assert.ok(p.z<0);
});
test('invalid saved positions are moved to nearby walkable ground',()=>{
  const ctx=env();ctx.colliders.push(box(-2,2,2,6));
  const q=nearestFree(0,4,ctx);
  assert.ok(q&&isFree(q.x,q.z,ctx));
  assert.equal(nearestFree(0,4,ctx,.5),null);
  const p=new Walker(ctx);p.place({x:1e6,z:2});
  near(p.x,0);near(p.z,32);
});
test('the line of sight includes thin geometry but not disabled barriers',()=>{
  const ctx=env();ctx.colliders=[box(.5,1.4,-3,3)];
  assert.equal(hasSight(0,0,2,0,ctx),false);
  assert.equal(hasSight(2,0,0,0,ctx),false);
  assert.equal(hasSight(.2,-8,.2,9,ctx),true);
  assert.equal(hasSight(.2,-8,.2,9,ctx,.301),false);
  assert.equal(hasSight(.8,2,.8,2,ctx),false);
  assert.equal(hasSight(0,0,.1,1,ctx),true);
  ctx.colliders[0].sight=false;
  assert.equal(hasSight(0,0,2,0,ctx),true);
  assert.equal(hasSight(0,0,2,0,ctx,.28),false);
  ctx.colliders[0].enabled=false;
  assert.equal(hasSight(0,0,2,0,ctx,.28),true);
});
test('inspection requires facing, proximity and unobstructed access to a prop',()=>{
  const ctx=env(),p={x:0,z:0,yaw:0},i={id:'chapel',x:0,z:-2,radius:2.5};
  assert.ok(canInspect(p,i,ctx));
  assert.ok(!canInspect({...p,yaw:Math.PI},i,ctx));
  assert.ok(!canInspect({...p,z:2},i,ctx));
  ctx.colliders.push(box(-1,1,-2.4,-1.6));
  assert.ok(canInspect(p,i,ctx),'item atop desk');
  ctx.colliders.push(box(-1,1,-1.1,-.95));
  assert.ok(!canInspect(p,i,ctx),'wall in front of desk');
});
test('input scaling is frame-rate independent, diagonal speed normalized, crouch lowers view',()=>{
  function step(fps,cmd) {
    const ctx=env(),p=new Walker(ctx);
    const settings=defaultSettings(false,true);
    for(let i=0;i<fps*3;i++)p.update(1/fps,cmd,settings);
    return p;
  }
  const a=step(30,axis({forward:1})),b=step(120,axis({forward:1}));
  near(a.z,b.z);near(a.x,b.x);
  const diagonal=step(17,axis({forward:1,right:1}));
  near(Math.hypot(diagonal.x,diagonal.z-32),32-a.z);
  const sprint=step(30,axis({forward:1,run:true}));assert.ok(sprint.z<a.z);
  near(a.ctx.camera.position.y,EYE_HEIGHT);
  a.crouched=true;
  for(let i=0;i<45;i++)a.update(1/30,axis(),defaultSettings());
  near(a.ctx.camera.position.y,1.06);
});
test('fuzz: no wall penetration with arbitrary run, stop and diagonal inputs',()=>{
  const rng=random(0xcc127),ctx=env();registerLayout(ctx);
  const p=new Walker(ctx);p.place(ctx.spawn);
  const settings=defaultSettings();
  for(let i=0;i<8000;i++){
    p.update(.001+.218*rng(),axis({forward:rng()*2-1,right:rng()*2-1,turn:rng()*2-1,run:rng()>.3}),settings);
    assert.ok(isFree(p.x,p.z,ctx));
  }
});
test('live car arrangement admits routes from spawn to the chapel, alley, house and park',()=>{
  const ctx=env();registerLayout(ctx);
  const nav=districtNavigator(ctx);
  for(const item of [...CLUES,{x:6,z:-48,id:'giraffe'}]){
    const path=nav.search(ctx.spawn,item);
    assert.ok(path?.length,'path to '+item.id);
    const p={x:ctx.spawn.x,z:ctx.spawn.z};
    for (const point of path){
      moveDisk(p,point.x-p.x,point.z-p.z,ctx);
      near(p.x,point.x,.02);near(p.z,point.z,.02);
    }
    const yaw=Math.atan2(p.x-item.x,p.z-item.z);
    assert.ok(canInspect({...p,yaw},item,ctx),'inspect '+item.id);
  }
});
test('settings clamp unexpected values; user comfort settings have meaningful defaults',()=>{
  assert.equal(defaultSettings(true,true).quality,'medium');
  assert.equal(defaultSettings(true,true).motion,false);
  const s=validSettings({quality:'max',master:1000,ambience:7,grain:0,fov:-1,unknown:'q'});
  assert.equal(s.quality,'high');assert.equal(s.master,100);assert.equal(s.ambience,7);
  assert.equal(s.fov,48);assert.equal(s.grain,true);assert.ok(!('unknown' in s));
});
test('save integrity, unknown clue rejection, hydration and disabled storage',()=>{
  const db=new Map();
  const storage={
    getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)
  };
  const ctx=env();const archive=createArchive(storage);assert.ok(archive.persistent);
  const player=new Walker(ctx);player.place(ctx.spawn);
  const found=new Set(['alley','alley','giraffe','unknown']);
  archive.writeSave({player,found,time:17,distance:28});
  const save=createArchive(storage).readSave();
  assert.deepEqual(save.found,['alley']);assert.equal(countClues(found),1);assert.equal(complete(found),false);
  assert.equal(validSave({...save,position:{...save.position,x:NaN}}),null);
  assert.equal(validSave({...save,version:2}),null);
  found.add('home');found.add('chapel');assert.ok(complete(found));
  archive.writeSave({player,found,time:19,distance:30});
  assert.deepEqual(archive.readSave().found,['alley','giraffe','home','chapel']);
  const privateArchive=createArchive({setItem(){throw Error('disabled');}});
  assert.equal(privateArchive.persistent,false);
  privateArchive.writeSave({player,found,time:23,distance:31});
  assert.equal(privateArchive.readSave().time,23);
});

test('stationary cameras converge to a stable matrix on uneven ground across frame rates',()=>{
  for(const hz of [15,30,60,120]){
    const ctx=env(),p=new Walker(ctx),settings=defaultSettings();
    ctx.groundHeight=(x,z)=>Math.sin(x*.49+z*.13)*.27;
    for(let i=0;i<hz;i++)p.update(1/hz,axis({forward:1,turn:.3,run:true}),settings);
    assert.ok(p.amplitude>.7);
    for(const crouch of [true,false]){
      p.crouched=crouch;
      const atStart=ctx.camera.position.y;
      p.update(1/hz,axis(),settings);
      assert.ok(Math.abs(ctx.camera.position.y-atStart)>.001);
      for(let i=0;i<hz*2;i++)p.update(1/hz,axis(),settings);
      assert.equal(p.amplitude,0);
      assert.equal(p.floor,ctx.groundHeight(p.x,p.z));
      const settled=ctx.camera.matrixWorld.clone();
      for(let i=0;i<hz;i++)p.update(1/hz,axis(),settings);
      assert.ok(ctx.camera.matrixWorld.equals(settled));
      p.aim(.000001,0);p.update(1/hz,axis(),settings);
      assert.ok(!ctx.camera.matrixWorld.equals(settled),'a deliberate fine pan must still be detected');
    }
  }
});
