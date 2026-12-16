import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeWorld} from '../tests/world.mjs';
import {createGuide} from '../dist/engine/guide.js';
import {VIEWPOINTS,openViewpoints} from '../dist/engine/viewpoints.js';
import {CLUES,validSave,countClues} from '../dist/engine/story.js';
import {isFree,clamp} from '../dist/engine/physics.js';
import {districtNavigator} from '../dist/journalRoute.js';

const complete=CLUES.map(entry=>entry.id);
const visited=[...complete,'giraffe'];
const start={x:5.2,z:-43.6,yaw:Math.PI,pitch:.1};
const base={version:1,position:start};

test('a scenic route cannot leak into a new walk or change the three-item goal',()=>{
  const ctx=makeWorld(),guide=createGuide(ctx);
  assert.equal(openViewpoints(ctx).length,0);
  assert.equal(VIEWPOINTS.length,3);
  assert.equal(guide.set({id:'outside',x:start.x,z:start.z,walkTo:true}),false);
  for(const entry of VIEWPOINTS){
    assert.equal(guide.set(entry),false);
    assert.ok(!ctx.interactables.some(i=>i.id===entry.id));
    for(const found of [[],['giraffe'],complete,[...complete,entry.id]]){
      const save=validSave({...base,found,activeGuide:entry.id});
      assert.equal(save.activeGuide,null);
      assert.ok(!save.found.includes(entry.id));
    }
    const reopened=validSave({...base,found:[...visited,entry.id],activeGuide:entry.id});
    assert.equal(reopened.activeGuide,entry.id);
    assert.deepEqual(reopened.found,visited);
    assert.equal(countClues(new Set(reopened.found)),3);
  }
  ctx.found=new Set(visited);
  assert.equal(openViewpoints(ctx),VIEWPOINTS);
});

test('each scenic point puts the player on usable ground, and none require camera movement at arrival',()=>{
  const ctx=makeWorld({quality:'medium',software:true});
  ctx.found=new Set(visited);
  const g=createGuide(ctx),messages=[];
  const nav=districtNavigator(ctx);
  ctx.notify=message=>messages.push(message);
  for(const v of openViewpoints(ctx)){
    assert.ok(isFree(v.x,v.z,ctx));
    ctx.player.place({...v,yaw:Math.PI,pitch:1.0});
    const p=ctx.player;
    const before=[p.x,p.z,p.yaw,p.pitch];
    assert.equal(nav.search(p,v).length,1);
    assert.ok(g.set(v));
    assert.equal(g.step(),null);
    assert.equal(ctx.activeGuide,null);
    assert.equal(g.step(),null);
    assert.deepEqual([p.x,p.z,p.yaw,p.pitch],before);
    assert.deepEqual([...ctx.found],visited);
    assert.ok(messages.at(-1).includes(v.name.toLowerCase()));
  }
  assert.equal(messages.length,VIEWPOINTS.length);
});

test('automatic directions really walk to the bridge, pier and greenhouse in either direction',t=>{
  for(const rate of [15,30,60]){
    const c=makeWorld({quality:'medium',software:true});
    const g=createGuide(c),p=c.player,dt=1/rate;
    c.found=new Set(visited);p.place(start);
    let meters=0;
    for(const index of [0,1,2,0,2,1,0]){
      const target=VIEWPOINTS[index];
      assert.ok(g.set(target));
      let step=0,n=0,previous;
      while((step=g.step())&&n++<rate*80){
        const turn=clamp(-step.angle/(1.74*dt),-1,1);
        const forward=step.meters>0?clamp((.77-Math.abs(step.angle))/.59,0,1):0;
        c.elapsed+=dt;
        meters+=p.update(dt,{forward,right:0,turn,tilt:0,run:false},c.settings);
        assert.ok(isFree(p.x,p.z,c));previous=step;
      }
      assert.ok(n<rate*80,JSON.stringify([p.x,p.z,previous]));
      assert.ok(Math.hypot(p.x-target.x,p.z-target.z)<=target.radius);
      assert.equal(c.activeGuide,null);assert.deepEqual([...c.found],visited);
      p.stop();
    }
    t.diagnostic(rate+' Hz: '+meters.toFixed(1)+' m; '+g.plans+' searches');
  }
});
