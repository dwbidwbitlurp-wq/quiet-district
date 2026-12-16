import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeWorld} from '../tests/world.mjs';
import {CLUES} from '../dist/engine/story.js';
import {createGuide,turnDistance} from '../dist/engine/guide.js';
import {isFree,canInspect,moveDisk,clamp} from '../dist/engine/physics.js';
import {journalState} from '../dist/cartography.js';

const axis=(forward=0,turn=0)=>({right:0,turn,tilt:0,forward,run:false});
test('upcoming turn skips straight sampled vertices, and says nothing on the final approach',()=>{
  const path=[[0,0],[0,-3],[0,-6],[-4,-6],[-4,-10]].map(([x,z])=>({x,z}));
  assert.equal(turnDistance({x:.1,z:-1},path,1),6);
  assert.equal(turnDistance({x:0,z:-4.3},path,2),2);
  assert.equal(turnDistance({x:-4,z:-7},path,4),null);
  assert.equal(turnDistance({x:0,z:0},[{x:0,z:0},{x:0,z:-3},{x:0,z:-6}],1),null);
});
function walk(ctx,guide,entry,rate=24) {
  const p=ctx.player,dt=1/rate;
  const item=ctx.interactables.find(i=>i.id===entry.id);
  const known={...item,enabled:true,available:null};
  assert.ok(guide.set(entry),'missing route '+entry.id);
  assert.equal(ctx.activeGuide,entry.id);
  let frame=0,data,last,still=0;
  let distance=0;
  while((data=guide.step())&&frame++<rate*110){
    assert.ok(Number.isFinite(data.angle+data.meters));
    assert.ok(data.meters>=0&&data.meters<200);
    const turn=clamp(-data.angle/(1.74*dt),-1,1);
    const forward=data.meters>0?clamp((.77-Math.abs(data.angle))/.59,0,1):0;
    ctx.elapsed+=dt;
    const d=p.update(dt,axis(forward,turn),ctx.settings);
    distance+=d;
    if(d<.0002&&forward>.5)still++;else still=0;
    assert.ok(still<rate*3,'no progress near '+JSON.stringify([entry.id,p.x,p.z,p.yaw,data]));
    assert.ok(isFree(p.x,p.z,ctx));
    last=data;
  }
  assert.ok(frame<rate*110,'timeout '+JSON.stringify([entry.id,p.x,p.z,p.yaw,last]));
  assert.equal(ctx.activeGuide,null);
  assert.ok(canInspect(p,known,ctx),'did not reach '+entry.id);
  p.stop();
  return distance;
}

test('following only the guide arrow leads through actual doors and around solid obstacles',t=>{
  for(const [ids,rate] of [[['alley','home','chapel','giraffe'],24],[['chapel','alley','home','giraffe'],15],[['home','chapel','alley','giraffe'],60]]){
    const c=makeWorld({quality:'medium',software:true});
    const guide=createGuide(c);let total=0;
    for(const id of ids){
      const entry=journalState(c).items.find(v=>v.id===id);
      assert.ok(entry,'journal does not expose '+id);
      total+=walk(c,guide,entry,rate);
      c.found.add(id);
    }
    t.diagnostic(ids+' '+total.toFixed(1)+' m; '+guide.plans+' searches');
  }
});
test('a pinned route can be stopped, replanned from scratch and revisited after finding the item',()=>{
  const c=makeWorld();const g=createGuide(c);
  assert.equal(g.set({id:'missing'}),false);assert.equal(c.activeGuide,null);
  assert.ok(g.set(CLUES[0]));assert.ok(g.step());
  g.set(null);assert.equal(g.step(),null);
  g.set(CLUES[0]);c.found.add(CLUES[0].id);assert.equal(g.step(),null);
  c.player.place({x:-14.08,z:-46.65,yaw:3,pitch:0});
  assert.ok(walk(c,g,CLUES[0])>20);
});
test('after deliberately straying, guidance recovers without moving the player',()=>{
  const c=makeWorld();const g=createGuide(c);const p=c.player;
  g.set(CLUES[1]);g.step();
  moveDisk(p,4.7,0,c);c.elapsed=3;
  const start=[p.x,p.z,p.yaw,p.pitch];
  assert.ok(g.step());assert.deepEqual([p.x,p.z,p.yaw,p.pitch],start);assert.ok(g.plans>1);
});
test('the route stops as soon as the real interaction is available and the subject is faced',()=>{
  const c=makeWorld();
  for(const item of CLUES)c.found.add(item.id);
  const animal=journalState(c).items.find(v=>v.id==='giraffe');
  const g=createGuide(c);
  c.player.place({x:4,z:-43,yaw:Math.PI,pitch:.1});
  assert.ok(g.set(animal));
  assert.equal(g.step()?.meters,0);
  c.player.yaw=Math.atan2(c.player.x-animal.x,c.player.z-animal.z);
  assert.equal(g.step(),null);
  assert.equal(c.activeGuide,null);
});
test('a narrow phone keeps the final bearing until the subject is actually on screen',()=>{
  const c=makeWorld();
  c.camera.aspect=390/844;c.camera.fov=83;c.camera.updateProjectionMatrix();
  for(const item of CLUES)c.found.add(item.id);
  const animal=journalState(c).items.find(v=>v.id==='giraffe');
  const g=createGuide(c);
  c.player.place({x:4,z:-43,yaw:0,pitch:.1});
  const bearing=Math.atan2(c.player.x-animal.x,c.player.z-animal.z);
  c.player.yaw=bearing+.69;
  assert.ok(g.set(animal));
  assert.equal(g.step()?.meters,0);
  c.player.yaw=bearing+.20;
  assert.equal(g.step(),null);
  assert.equal(c.activeGuide,null);
});
test('a final stride beside the altar cannot silently consume a portrait bearing',()=>{
  const c=makeWorld();const g=createGuide(c);
  c.camera.aspect=390/844;c.camera.fov=83;c.camera.updateProjectionMatrix();
  const item=c.interactables.find(q=>q.id==='chapel');
  const p=c.player;
  p.place({x:item.x-2.08,z:item.z-.58,yaw:-Math.PI/2,pitch:0});
  assert.ok(canInspect(p,item,c));
  p.vx=3.4;
  assert.ok(g.set(CLUES.find(q=>q.id==='chapel')));
  assert.equal(g.step()?.meters,0,'at normal walking speed show final bearing');
  moveDisk(p,1.24,0,c);p.stop();
  assert.ok(canInspect(p,item,c));
  const final=g.step();
  assert.equal(final?.meters,0,'side of table');
  assert.ok(final.angle>.40);
  p.yaw-=final.angle;
  assert.equal(g.step(),null);
});
