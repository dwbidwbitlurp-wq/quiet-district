import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {Walker,canInspect} from '../dist/engine/physics.js';
import {createEncounter} from '../dist/engine/encounter.js';
import {screenFov} from '../dist/engine/graphics.js';
import {makeWorld} from '../tests/world.mjs';

const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
function rig(yaw=0,pitch=0){
  const face=new THREE.Mesh(new THREE.SphereGeometry(.26));
  face.geometry.computeBoundingSphere();
  const camera=new THREE.PerspectiveCamera(48,16/9,.045,580);
  const ctx={THREE,camera,spawn:{x:0,z:0,yaw,pitch},mode:'play',settings:{motion:true,follow:true},
    colliders:[],groundHeight:()=>0,giraffe:{face,interaction:{id:'giraffe'}}};
  const p=ctx.player=new Walker(ctx);
  p.place(ctx.spawn);p.syncCamera(ctx.settings);
  const follow=createEncounter(ctx);
  follow.start();
  return {ctx,p,face,follow,camera};
}

function monitor(p,follow){
  let pan=0,tilt=0,total=0;
  return dt=>{
    const {yaw,pitch}=p;
    follow.update(dt);
    const x=wrap(p.yaw-yaw)/dt,y=(p.pitch-pitch)/dt;
    assert.ok(Math.hypot(x,y)<1.941,'combined turn speed');
    assert.ok(Math.hypot(x-pan,y-tilt)/dt<13.001,'hard reversal');
    pan=x;tilt=y;total+=Math.abs(x)*dt;
    return total;
  };
}

test('framing takes the short turn across both yaw seams; no spin at the pole',()=>{
  for(const hz of [15,30,60,144,240])for(const seam of [Math.PI,2*Math.PI]){
    const {p,face,follow,camera}=rig(seam-.24,-1.37);
    const step=monitor(p,follow);
    const matrix=camera.projectionMatrix.clone(),eye=camera.position.clone();
    let travel=0;
    for(let i=0;i<hz*3;i++){
      const a=seam+.18+.04*Math.sin(i/hz);
      face.position.set(-Math.sin(a),3.7,-Math.cos(a));
      travel=step(1/hz);
    }
    assert.ok(travel>.3&&travel<.9);
    const stop=p.yaw;
    for(let i=0;i<3*hz;i++){
      face.position.set(.0001*Math.cos(i),3.7,.0001*Math.sin(i));
      travel=step(1/hz);
    }
    assert.ok(Math.abs(wrap(p.yaw-stop))<.003&&travel<.9);
    assert.ok(eye.equals(camera.position)&&matrix.equals(camera.projectionMatrix));
  }
});

test('manual look, moving away, paused or photo mode and motion opt-outs cancel without inertia',()=>{
  for(const interrupt of ['look','walk','motion','follow','pause','photo']){
    const {p,ctx,face,follow}=rig();
    face.position.set(-3,4,0);
    for(let i=0;i<12;i++)follow.update(1/60);
    assert.ok(follow.active&&p.yaw>0);
    if(interrupt==='look')p.aim(-.009,.004);
    else if(interrupt==='walk')p.x+=.49;
    else if(interrupt==='motion'||interrupt==='follow')ctx.settings[interrupt]=false;
    else ctx.mode=interrupt;
    const pose=[p.x,p.z,p.yaw,p.pitch];
    follow.update(1/60);
    assert.ok(!follow.active);
    ctx.mode='play';ctx.settings.motion=ctx.settings.follow=true;
    follow.update(1/60);
    assert.deepEqual([p.x,p.z,p.yaw,p.pitch],pose);
  }
});

test('the real bow stays in a tight portrait shot through contact and release when standing or crouching',()=>{
  const ctx=makeWorld({quality:'medium',software:true});
  const {camera,player:p,animal:g}=ctx;
  ctx.giraffe=g;
  const follow=createEncounter(ctx),item=g.interaction;
  let time=30;
  for(const [aspect,hz] of [[.38,24],[390/844,30]])for(const crouch of [false,true]){
    camera.aspect=aspect;camera.fov=screenFov(48,aspect);camera.updateProjectionMatrix();
    for(const [r,i] of [[1.01,13],[1.35,12],[1.75,14],[2.4,11]]){
      const a=i/16*2*Math.PI;
      const x=item.x+Math.sin(a)*r,z=item.z+Math.cos(a)*r;
      ctx.mode='title';g.update(.05,time+=.05);ctx.mode='play';
      p.place({x,z,yaw:a+.47,pitch:-.11},crouch);
      p.syncCamera(ctx.settings);
      for(let k=0;k<18;k++)g.update(.06,time+=.06);
      assert.ok(canInspect(p,item,ctx));
      const eye=camera.position.clone(),step=monitor(p,follow);
      follow.start(item);item.action();
      for(let j=1;j/hz<=6.5;j++){
        g.update(1/hz,time+=1/hz);
        step(1/hz);
        if(j/hz<2.41)continue;
        const center=g.face.localToWorld(g.face.geometry.boundingSphere.center.clone()).project(camera);
        const limit=j/hz<=4.46?.9:1;
        assert.ok(follow.active&&Math.abs(center.x)<limit&&Math.abs(center.y)<limit&&center.z<1);
        assert.ok(eye.equals(camera.position)&&p.x===x&&p.z===z);
      }
    }
  }
});

test('a late look up can finish the reach; deliberate turns still lower the glove',()=>{
  const ctx=makeWorld({quality:'medium',software:true});
  const {camera,player:p,animal:g}=ctx;
  ctx.giraffe=g;
  const follow=createEncounter(ctx),item=g.interaction,arm=g.gesture.root;
  const a=13*Math.PI/8,dt=1/24;
  const start={x:item.x+Math.sin(a)*1.01,z:item.z+Math.cos(a)*1.01,yaw:a-.47,pitch:-1.39};
  camera.aspect=320/844;camera.fov=screenFov(48,camera.aspect);camera.updateProjectionMatrix();
  let time=0;
  function tick(n){
    for(let i=0;i<n;i++){
      p.syncCamera(ctx.settings);g.update(dt,time+=dt);follow.update(dt);g.visibility();
    }
  }
  for(const mode of ['follow','interrupt','manual']){
    follow.cancel();ctx.mode='title';tick(1);ctx.mode='play';
    ctx.settings.follow=mode!=='manual';
    p.place(start);tick(24);
    assert.ok(canInspect(p,item,ctx));
    follow.start(item);item.action();
    tick(37);
    if(mode==='interrupt')p.aim(1.2,-4);
    tick(23);
    assert.equal(follow.active,mode==='follow');
    assert.equal(arm.visible,mode==='follow');
    if(mode==='follow'){
      const hand=arm.position.clone();
      tick(14);
      assert.ok(arm.visible&&arm.position.y>=hand.y-.02);
    }else{
      p.aim(-1.2,2);
      tick(14);
      assert.ok(!arm.visible,'a withdrawn arm must not pop back into view');
    }
    tick(75);
    assert.ok(!arm.visible);
  }
});
