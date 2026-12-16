import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {Walker} from '../dist/engine/physics.js';
import {makeSound,footing} from '../dist/atmosphere/sound.js';
import {trackStreet,tread,treadLevels,printMap} from '../dist/street/tracks.js';
import {TILE} from '../dist/software/surface.js';
import {shadePrints} from '../dist/software/tracks.js';
import {cameraFrame} from '../dist/software/raster.js';

function walking(){
  const root={},camera=new T.PerspectiveCamera(64,1,.045,580);
  const ctx={street:root,camera,elapsed:0,updates:[],mode:'play',settings:{motion:true},
    groundHeight:()=>0,spawn:{x:0,z:32},bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},colliders:[]};
  const p=ctx.player=new Walker(ctx);p.place(ctx.spawn);
  const tracks=trackStreet({ctx,T,root});
  const tick=(dt=1/30)=>{ctx.elapsed+=dt;for(const fn of ctx.updates)fn(dt,ctx.elapsed,ctx);};
  return {ctx,p,tracks,tick,step:root.printStep};
}

test('muted real strides leave paired, fading deposits only after crossing the puddle',()=>{
  const {ctx,p,tracks,tick}=walking();
  const audio=makeSound(ctx),steps=[];audio.setVolume(0,0,0);
  for(let i=0;i<100&&steps.length<8;i++){
    p.update(1/30,{forward:1,right:0,run:false,tilt:0,turn:0},ctx.settings,id=>{
      audio.playSound(id);
      steps.push([p.stepSide,footing(ctx,p.x,p.z),tracks.amount.value]);
    });
    tick();
  }
  assert.deepEqual(steps,[
    [-1,'road',0],[1,'road',0],[-1,'pool',0],[1,'pool',0],
    [-1,'road',1],[1,'road',2],[-1,'road',3],[1,'road',4]
  ]);
  assert.deepEqual(tracks.prints.slice(0,4).map(v=>v.x),[-.11,.11,-.11,.11]);
  assert.deepEqual(tracks.prints.slice(0,4).map(v=>v.w),[-1,1,-.54,.54]);
  tick(5);assert.ok(tracks.prints[0].w> -1&&tracks.prints[0].w<0);
  tick(6);assert.equal(tracks.amount.value,0);
  audio.dispose();
});

test('motion, surface, time and distance changes cannot carry stale moisture into a new walk',()=>{
  const {ctx,tracks,step,tick}=walking();
  const dip=()=>step(0,28,0,1,'pool'),land=()=>step(0,26,0,1,'road');
  land();assert.equal(tracks.amount.value,0);
  dip();step(0,26,0,-1,'road');assert.equal(tracks.amount.value,0);
  step(0,25,0,1,'grass');land();assert.equal(tracks.amount.value,0);
  dip();tick(5);land();assert.equal(tracks.amount.value,0);
  dip();step(0,8,0,1,'road');assert.equal(tracks.amount.value,0);
  dip();land();tick();assert.equal(tracks.amount.value,1);
  ctx.settings.motion=false;tick();dip();land();assert.equal(tracks.amount.value,0);
  ctx.settings.motion=true;land();assert.equal(tracks.amount.value,0);
  dip();land();ctx.mode='title';tick();assert.equal(tracks.amount.value,0);
  ctx.mode='play';dip();land();tick(-1);assert.equal(tracks.amount.value,0);
  const first=tracks.prints[0];
  for(let i=0;i<15;i++){dip();land();tick();}
  assert.equal(tracks.amount.value,6);
  assert.strictEqual(first,tracks.prints[0]);
});

test('the shared sole cannot draw on foliage, water or glass in the software plate',()=>{
  const {ctx,tracks,step,tick}=walking();
  step(-.11,28,0,1,'pool');step(-.11,26,0,1,'road');tick();
  const stamp=printMap(T);
  assert.strictEqual(stamp.image.data,tread());
  assert.deepEqual(treadLevels().map(a=>a.length),[8192,2048,512,128,32]);
  assert.equal(stamp.image.data.byteLength,8192);stamp.dispose();
  const n=160,count=n*n,base=0xffaaaaaa;
  const f={width:n,height:n,pixels:new Uint32Array(count),depth:new Float32Array(count),role:new Uint8Array(count)};
  ctx.camera.position.set(0,1.05,26);ctx.camera.rotation.x=-Math.PI*.5;
  cameraFrame(f,ctx.camera,1,1,ctx);
  f.depth.fill(1/1.05);f.pixels.fill(base);
  for(const kind of [TILE.foliage,TILE.water,TILE.glass,TILE.room,TILE.pond]){
    f.role.fill(kind);shadePrints(f,tracks);
    assert.ok(f.pixels.every(p=>p===base));
  }
  f.role.fill(TILE.asphalt);shadePrints(f,tracks);
  const changed=f.pixels.filter(p=>p!==base).length;
  assert.ok(changed>100&&changed<900,changed+' changed pixels');
});

test('muted contacts reach optional grass on the splash clock without overriding reduced motion',()=>{
  const {ctx,p,tracks,tick}=walking();
  const audio=makeSound(ctx),grass=[],splashes=[];audio.setVolume(0,0,0);
  ctx.street.ripple=(x,z)=>splashes.push([x,z]);
  ctx.grassSole=(x,z,fast)=>grass.push([x,z,fast]);
  p.place({x:0,z:28,yaw:.33});
  audio.playSound('step');
  assert.equal(grass.length,1);
  assert.deepEqual(grass[0],[...splashes[0],false]);
  p.walkCycle=Math.PI;p.z=26;
  audio.playSound('running');
  assert.deepEqual(grass[1],[p.x-.11*Math.cos(.33),p.z+.11*Math.sin(.33),true]);
  ctx.settings.motion=false;tick();
  p.z=28;audio.playSound('step');p.z=26;audio.playSound('step');
  assert.equal(grass.length,2);
  assert.equal(splashes.length,1);
  assert.equal(tracks.amount.value,0);
  delete ctx.grassSole;
  ctx.settings.motion=true;p.z=28;audio.playSound('step');
  assert.equal(splashes.length,2);
  audio.dispose();
});
