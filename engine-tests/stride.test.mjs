import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {Walker, CROUCH_HEIGHT, EYE_HEIGHT} from '../dist/engine/physics.js';

const idle={right:0,forward:0,turn:0,tilt:0,run:false};
const walk={...idle,forward:1},run={...walk,run:true};
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
function rig(motion=true){
  const ctx={camera:new THREE.PerspectiveCamera(),spawn:{x:0,z:30,pitch:0},groundHeight:()=>0,colliders:[]};
  const p=new Walker(ctx);p.place(ctx.spawn);
  const settings={motion};
  const contacts=[];
  const tick=(dt,input=idle)=>p.update(dt,input,settings,kind=>contacts.push([kind,p.walkCycle,p.x,p.z,p.stepSide]));
  return {ctx,p,c:ctx.camera,tick,contacts,settings};
}

test('heel strikes stay attached to the same phase through walk, sprint, crouch and tight stops',()=>{
  for(const hz of [15,30,60,120]) {
    const {p,tick,contacts}=rig();
    for(let i=0;i<14*hz;i++) {
      const now=i/hz;
      const active=now%2.1;
      p.crouched=active>1.13&&active<1.53;
      const input=active<.27||active>1.91?idle:active<.78?run:walk;
      const before=p.walkCycle,count=contacts.length;
      tick(1/hz,input);
      const landed=Math.floor(before/Math.PI)!==Math.floor(p.walkCycle/Math.PI);
      assert.equal(contacts.length-count,Number(landed&&!p.crouched),`phase error at ${hz} Hz, t=${now}`);
      if(contacts.length>count)assert.equal(contacts.at(-1)[4],p.walkCycle>=Math.PI?-1:1);
    }
    assert.ok(contacts.length>20);
  }
});

test('the foley callback sees the landing foot, alternating left/right from a fresh start',()=>{
  const {p,tick,contacts}=rig(false);
  for(let i=0;i<60;i++)tick(1/30,walk);
  assert.deepEqual(contacts.map(s=>s[4]),[-1,1,-1,1,-1]);
  assert.throws(()=>{p.stepSide=-1;},TypeError);
  p.stop();
  for(let i=0;i<15;i++)tick(1/30,run);
  assert.equal(contacts.at(-1)[4],-1);
});

test('one metre of running into a wall cannot animate a second step against the wall',()=>{
  const {p,tick,c,contacts,ctx}=rig();
  ctx.colliders.push({minX:-3,maxX:3,minZ:28.6,maxZ:28.7});
  for(let i=0;i<150;i++)tick(1/60,run);
  const phase=p.walkCycle,landed=contacts.length,matrix=c.matrixWorld.clone();
  for(let i=0;i<60;i++)tick(1/60,i%2?run:walk);
  assert.equal(contacts.length,landed);
  assert.equal(p.walkCycle,phase);
  assert.ok(c.matrixWorld.equals(matrix));
  assert.equal(p.amplitude,0);
});

test('gait has a restrained lateral weight transfer and is independent of render cap',()=>{
  const samples=[];
  for(const hz of [15,30,60,120]){
    const {c,p,tick,contacts}=rig();
    let maxSide=0,minSide=0,peakRoll=0,maxY=0;
    for(let i=1;i<=hz*3;i++){
      tick(1/hz,walk);
      maxSide=Math.max(maxSide,c.position.x-p.x);
      minSide=Math.min(minSide,c.position.x-p.x);
      maxY=Math.max(maxY,Math.abs(c.position.y-EYE_HEIGHT));
      peakRoll=Math.max(peakRoll,Math.abs(c.rotation.z));
    }
    assert.ok(maxSide>.006&&minSide<-.006&&maxSide<.025&&minSide>-.025);
    assert.ok(maxY>.009&&maxY<.023);
    assert.ok(peakRoll>.001&&peakRoll<.006);
    samples.push([p.x,p.z,p.walkCycle,c.position.x,c.position.y,c.rotation.z,contacts.length]);
    const frozen=c.matrixWorld.clone();
    for(let i=0;i<10;i++)p.syncCamera({motion:true});
    assert.ok(c.matrixWorld.equals(frozen));
  }
  for(const row of samples)row.forEach((value,i)=>near(value,samples.at(-1)[i],i<3?1e-6:.0015));
});

test('reduced motion, stopping and reloading the same save remove all animated offsets',()=>{
  const {p,c,tick,settings}=rig();
  for(let i=0;i<70;i++)tick(1/60,{...run,right:.8,turn:.3});
  const centred=()=>{
    assert.deepEqual(c.position.toArray(),[p.x,p.standing+p.floor,p.z]);
    assert.deepEqual(c.rotation.toArray(),[p.pitch,p.yaw,0,'YXZ']);
  };
  settings.motion=false;p.syncCamera(settings);centred();
  for(let i=0;i<12;i++){tick(.05,{...run,right:.7});centred();}
  settings.motion=true;p.stop();p.syncCamera(settings);centred();
  for(let i=0;i<10;i++)tick(.05,run);
  p.place({x:1,z:10,yaw:.71,pitch:.8},true);
  p.syncCamera(settings);centred();
  near(p.standing,CROUCH_HEIGHT);
});

test('crouching eases into motion, remains bounded on reversal and settles exactly',()=>{
  for(const hz of [15,30,60,120]){
    const {p,c,tick}=rig();
    p.crouched=true;
    tick(1/hz);
    const first=EYE_HEIGHT-p.standing;
    tick(1/hz);
    const second=EYE_HEIGHT-p.standing-first;
    if(hz>=60)assert.ok(first>0&&second>first,'avoid an instant velocity spike');
    for(let i=0;i<hz*2;i++){
      if(i<hz*.8&&i%3===0)p.crouched=!p.crouched;
      else if(i>=hz*.8)p.crouched=true;
      tick(1/hz);
      assert.ok(c.position.y>=CROUCH_HEIGHT&&c.position.y<=EYE_HEIGHT);
    }
    assert.equal(c.position.y,CROUCH_HEIGHT);
  }
});
