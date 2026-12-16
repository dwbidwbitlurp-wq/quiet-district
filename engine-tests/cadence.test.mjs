import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPacer,frameLimit,resolutionTarget} from '../dist/engine/cadence.js';
import {validSettings,defaultSettings} from '../dist/engine/story.js';

test('a 30-frame power cap stays within one frame across common display clocks',()=>{
  for(const display of [24,30,50,59.94,60,75,90,120,144,165,240]){
    const pacer=createPacer();
    let rendered=0,sum=0;
    for(let i=0;i<display*20;i++){
      const now=i*1000/display+Math.sin(i*.17)*.2;
      const dt=pacer.step(now,30);
      if(dt){rendered++;sum+=dt;}
    }
    const expected=Math.min(30,display)*20;
    assert.ok(Math.abs(rendered-expected)<=1,display+' Hz '+rendered+' / '+expected);
    assert.ok(Math.abs(sum-20000)<90,display+' Hz duration '+sum);
  }
});
test('menu force, idle reset, clock changes and late callbacks do not cause catch-up ticks',()=>{
  const p=createPacer();
  assert.equal(p.step(102,30),1);
  assert.equal(p.step(105,30),0);
  assert.equal(p.step(106,30,true),1);
  assert.equal(p.step(110,30),0);
  assert.equal(p.step(112,60),6);
  assert.equal(p.step(112,60),0);
  assert.equal(p.step(512,60),400);
  assert.equal(p.step(513,60),0);
  p.reset();assert.equal(p.step(10000,30),1);
  assert.equal(p.step(10001,30),0);
  assert.equal(p.step(NaN,30),0);
  assert.equal(p.step(10003,-8),0);
  assert.equal(p.step(1,60),1);
});
test('phone browser lock at 30Hz is not treated as a failing graphics device',()=>{
  const ctx={settings:defaultSettings(true),mobile:true,mode:'play'};
  assert.equal(frameLimit(ctx),60);
  assert.ok(resolutionTarget(ctx)*.72<30);
  ctx.settings.battery=true;
  assert.equal(frameLimit(ctx),30);assert.equal(resolutionTarget(ctx),28);
  assert.equal(validSettings(ctx.settings).battery,true);
  ctx.mode='title';assert.equal(frameLimit(ctx),15);
  ctx.settings.battery=false;assert.equal(frameLimit(ctx),30);
  ctx.mobile=false;ctx.mode='play';assert.equal(frameLimit(ctx),120);
  ctx.software=true;assert.equal(frameLimit(ctx),30);assert.equal(resolutionTarget(ctx),28);
});

test('photographs recover detail after adaptive scale-down, stay capped and restore on exit',async()=>{
  const {outputScale}=await import('../dist/engine/graphics.js');
  const ctx={settings:defaultSettings(true),mobile:true,mode:'play'};
  assert.equal(outputScale(ctx,390,844,3),1.2);
  assert.equal(outputScale(ctx,390,844,3,.6),.72);
  ctx.mode='photo';
  assert.equal(outputScale(ctx,390,844,3,.6),1.85);
  assert.equal(outputScale(ctx,390,844,3,.9),1.85);
  for(const [w,h] of [[320,568],[568,320],[412,915],[768,1024],[1366,1024],[2048,2732]]){
    const scale=outputScale(ctx,w,h,4,.58);
    assert.ok(scale*scale*w*h<1600000,'pixel budget');
    assert.equal(scale,outputScale(ctx,h,w,4,.58),'orientation');
  }
  ctx.mode='play';assert.equal(outputScale(ctx,390,844,3,.6),.72);
  ctx.software=true;
  assert.equal(outputScale(ctx,390,844,3),.8);
  ctx.mode='photo';assert.equal(outputScale(ctx,390,844,3,.54),1.42);
});

test('one reallocation for a resize; changing orientation preserves the chosen photo FOV',async()=>{
  const {viewProfile}=await import('../dist/engine/graphics.js');
  const {PerspectiveCamera}=await import('../dist/vendor/three.module.js');
  const oldDoc=globalThis.document,oldWin=globalThis.window;
  const rect={width:390,height:844},sizes=[];
  globalThis.window={addEventListener(){},devicePixelRatio:3};
  globalThis.document={getElementById(){return {getBoundingClientRect:()=>rect};}};
  try{
    const ctx={mode:'play',settings:defaultSettings(true),mobile:true,invalidate(){},onQuality:[],
      renderer:{setDrawingBufferSize(...args){sizes.push(args);}},
      camera:new PerspectiveCamera(64,1,.045,580),baseExposure:1.15};
    const profile=viewProfile(ctx);
    profile.fit();profile.fit();
    assert.deepEqual(sizes,[[390,844,1.2]]);
    assert.ok(ctx.camera.fov>80);
    ctx.mode='photo';ctx.camera.fov=31;profile.fit();profile.fit();
    assert.deepEqual(sizes[1],[390,844,1.85]);
    rect.width=844;rect.height=390;
    profile.fit();profile.fit();assert.equal(ctx.camera.fov,31);
    assert.equal(ctx.camera.aspect,844/390);
    ctx.mode='play';profile.fit();
    assert.equal(ctx.camera.fov,64);
    assert.equal(sizes.length,4);
    assert.deepEqual(sizes[3],[844,390,1.2]);
  } finally {globalThis.document=oldDoc;globalThis.window=oldWin;}
});

test('rotating a phone immediately reframes the lens without churning 30 drawing buffers',async()=>{
  const {viewProfile}=await import('../dist/engine/graphics.js');
  const {PerspectiveCamera}=await import('../dist/vendor/three.module.js');
  const rect={width:390,height:844},sizes=[],jobs=new Map();
  const oldDoc=globalThis.document,oldWin=globalThis.window;
  let resize,id=0;
  globalThis.window={addEventListener(k,fn){if(k==='resize')resize=fn;},devicePixelRatio:3,
    setTimeout(fn,ms){assert.ok(ms>0&&ms<=100);jobs.set(++id,fn);return id;},
    clearTimeout(n){jobs.delete(n);}};
  globalThis.document={getElementById(){return {getBoundingClientRect:()=>rect};}};
  const settle=()=>{for(const [n,fn]of jobs){jobs.delete(n);fn();}};
  try{
    const ctx={mode:'play',settings:defaultSettings(true),mobile:true,invalidate(){},onQuality:[],
      renderer:{setDrawingBufferSize(...args){sizes.push(args);}},
      camera:new PerspectiveCamera(64,1,.045,580),baseExposure:1.15};
    const profile=viewProfile(ctx);
    profile.fit();
    for(let i=1;i<=30;i++){
      rect.width=390+Math.round(454*i/30);rect.height=844-Math.round(454*i/30);
      resize();resize();
      profile.sample(190,i*200+2000);
      assert.equal(ctx.camera.aspect,rect.width/rect.height);
      assert.equal(jobs.size,1);assert.equal(sizes.length,1);
    }
    settle();assert.deepEqual(sizes,[[390,844,1.2],[844,390,1.2]]);
    assert.equal(ctx.camera.fov,64);assert.equal(jobs.size,0);
    ctx.mode='photo';ctx.camera.fov=27;profile.fit();
    rect.width=390;rect.height=844;resize();
    assert.equal(ctx.camera.fov,27);assert.equal(jobs.size,1);
    profile.fit();assert.equal(jobs.size,0);
    assert.deepEqual(sizes.at(-1),[390,844,1.85]);
    const n=sizes.length;
    rect.width=0;rect.height=0;resize();profile.fit();
    assert.equal(sizes.length,n);
    assert.equal(ctx.camera.aspect,390/844);
    rect.width=393;rect.height=841;resize();
    rect.width=390;rect.height=844;resize();
    settle();assert.equal(sizes.length,n);
  }finally{globalThis.window=oldWin;globalThis.document=oldDoc;}
});
