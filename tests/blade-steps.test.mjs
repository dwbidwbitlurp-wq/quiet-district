import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {Walker} from '../dist/engine/physics.js';
import {makeSound} from '../dist/atmosphere/sound.js';
import {makeBladeSteps} from '../dist/atmosphere/footfall.js';

const make=(opts={})=>{
  const ctx={THREE:T,mode:'play',settings:{motion:true},renderer:{isWebGLRenderer:true},camera:new T.PerspectiveCamera(),
    scene:new T.Scene(),colliders:[],bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},spawn:{x:6.11,z:-36.95,yaw:.14},
    groundHeight:()=>0,...opts};
  ctx.player=new Walker(ctx);
  return ctx;
};
const forward={turn:0,tilt:0,forward:1,right:0,run:false};
const isQuiet=v=>v.z===0;
const point=p=>[p.x+.11*p.stepSide*Math.cos(p.yaw),p.z-.11*p.stepSide*Math.sin(p.yaw)];

test('the sole accent is high-desktop-only, and leaves no input hook or wake on teardown',()=>{
  assert.equal(makeBladeSteps(make({mobile:true})),null);
  assert.equal(makeBladeSteps(make({software:true})),null);
  assert.equal(makeBladeSteps(make({renderer:{isWebGLRenderer:false}})),null);
  const ctx=make(),steps=makeBladeSteps(ctx),v=steps.uniform.value;
  for(const q of ['medium','low']){
    steps.setQuality(q);
    assert.equal(ctx.grassSole,undefined);
    steps.update(0);assert.deepEqual(v.toArray(),[0,0,0,0]);
  }
  steps.setQuality('high');assert.equal(typeof ctx.grassSole,'function');
  steps.update(0);
  ctx.player.amplitude=.45;
  ctx.grassSole(6.11,-36.95,false);
  steps.update(.017);assert.ok(v.z>0);
  steps.setQuality('medium');
  assert.equal(ctx.grassSole,undefined);
  assert.deepEqual(v.toArray(),[0,0,0,0]);
  steps.setQuality('high');steps.dispose();assert.equal(ctx.grassSole,undefined);
});

test('muted walking plants the exact alternating Walker feet, then each short pulse releases',()=>{
  const ctx=make(),steps=makeBladeSteps(ctx),v=steps.uniform.value,p=ctx.player;
  const sound=makeSound(ctx);
  sound.setVolume(0,0,0);
  steps.setQuality('high');
  const planted=[], seen=[];
  let t=0,lastFoot='';
  for(let n=0;n<68;n++){
    p.update(1/60,forward,ctx.settings,id=>{
      const [x,z]=point(p);
      planted.push({x,z,side:p.stepSide});
      sound.playSound(id);
    });
    steps.update(t+=1/60);
    if(v.z>0){
      const id=v.x+':'+v.y;
      if(id!==lastFoot){seen.push({x:v.x,z:v.y});lastFoot=id;}
    }
    assert.ok(v.z<=.85,'shallow, bounded response');
  }
  assert.ok(planted.length>=2);
  assert.deepEqual(seen,planted.map(({x,z})=>({x,z})));
  assert.ok(planted.every((e,i)=>i===0||e.side!==planted[i-1].side));
  steps.update(t+.24);
  assert.ok(isQuiet(v));
  sound.dispose();steps.dispose();
});

test('photo, reduced motion, stepping on a raised floor and nearby respawn clear the impression',()=>{
  const ctx=make(),steps=makeBladeSteps(ctx),v=steps.uniform.value,p=ctx.player;
  steps.setQuality('high');
  let t=0;
  const strike=()=>{p.amplitude=.45;ctx.grassSole(p.x,p.z,false);};
  const tick=()=>steps.update(t+=.016);
  tick();strike();tick();assert.ok(v.z>0);
  ctx.mode='photo';tick();assert.ok(isQuiet(v));
  strike();tick();assert.ok(isQuiet(v));
  ctx.mode='play';ctx.settings.motion=false;strike();tick();assert.ok(isQuiet(v));
  ctx.settings.motion=true;p.floor=.27;strike();tick();assert.ok(isQuiet(v));
  p.floor=0;strike();tick();assert.ok(v.z>0);
  p.place({x:p.x+.18,z:p.z-.15,yaw:0});
  tick();assert.deepEqual(v.toArray(),[0,0,0,0],'a respawn cannot leave a sole mark');
  tick();strike();tick();assert.ok(v.z>0);
  ctx.settings.battery=true;tick();assert.ok(isQuiet(v));
  steps.dispose();
});
