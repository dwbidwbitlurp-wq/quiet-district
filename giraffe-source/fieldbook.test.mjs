// The camera sheet is only useful if a player can stand there. Drive the
// shipping Walker along the journal's route and open the ordinary photo lens.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeWorld} from '../tests/world.mjs';
import {createEncounter} from '../dist/engine/encounter.js';
import {districtNavigator} from '../dist/journalRoute.js';
import {routeLength,segmentFree} from '../dist/navigation.js';
import {isFree,canInspect,EYE_HEIGHT,CROUCH_HEIGHT} from '../dist/engine/physics.js';
import {photoPage,PAGES} from '../dist/engine/album.js';
import {fieldViews,aimField} from './fieldbook.mjs';

const idle={turn:0,tilt:0,run:false,right:0,forward:0};
const dt=1/30;
const formats=[390/844,1,16/9];
function walkSegment(ctx,to,tick){
  const p=ctx.player,dx=p.x-to.x,dz=p.z-to.z,d=Math.hypot(dx,dz);
  if(d<1e-5)return;
  p.aim(Math.atan2(dx,dz)-p.yaw,0);
  // One sustained analogue-stick input, followed by an unassisted stop.
  // Reserve the short coast in the Walker's acceleration/deceleration curve.
  const bias=1/13-1/19,frames=Math.ceil((d/3.4+bias)/dt);
  const reach=3.4*(frames*dt-bias*(1-Math.exp(-13*frames*dt)));
  const input={...idle,forward:d/reach};
  assert.ok(input.forward>0&&input.forward<=1);
  for(let i=0;i<frames;i++){p.update(dt,input,ctx.settings);tick?.();}
  for(let i=0;i<26;i++){p.update(dt,idle,ctx.settings);tick?.();}
  assert.ok(Math.hypot(p.x-to.x,p.z-to.z)<.001,'must stop within 1 mm');
}
function make(){
  const ctx=makeWorld({quality:'medium',software:true});
  ctx.giraffe=ctx.animal;
  return ctx;
}
function lens(ctx,aspect,fov){
  ctx.camera.aspect=aspect;ctx.camera.fov=fov;ctx.camera.updateProjectionMatrix();
  ctx.mode='photo';ctx.giraffe.visibility();
}
test('all seven compositions are walkable and cover the six album pages in three formats',t=>{
  const ctx=make(),nav=districtNavigator(ctx);
  const {player:p,camera,giraffe:g,spawn,settings}=ctx;
  const pages=new Set(),lengths={};
  for(const [name,view] of Object.entries(fieldViews)){
    const {x,z,fov,light=100}=view;
    assert.ok(Number.isInteger(fov)&&fov>=18&&fov<=104);
    assert.ok(Number.isInteger(light)&&light>=50&&light<=180);
    ctx.mode='title';g.update(dt,0);ctx.mode='play';
    p.place(spawn);p.syncCamera(settings);
    const route=nav.search(spawn,{x,z,walkTo:true,radius:.58});
    assert.ok(route?.length,name+' needs a complete route');
    route.push({x,z});
    for(let i=1;i<route.length;i++){
      assert.ok(segmentFree(route[i-1],route[i],(x,z)=>isFree(x,z,ctx),.025),name);
      walkSegment(ctx,route[i]);
    }
    lengths[name]=+routeLength(route).toFixed(2);
    p.crouched=!!view.crouch;
    for(let i=1;i<=60;i++){
      p.update(dt,idle,settings);
      g.update(dt,7+i*dt);
    }
    aimField(ctx,view);
    assert.ok(Math.abs(camera.position.y-ctx.groundHeight(x,z)-
      (view.crouch?CROUCH_HEIGHT:EYE_HEIGHT))<.001,name);
    assert.ok(Math.hypot(camera.position.x-x,camera.position.z-z)<.001,name);
    for(const aspect of formats){
      lens(ctx,aspect,fov);
      const page=photoPage(ctx).id;
      assert.equal(page,view.page,name+' aspect='+aspect);
      pages.add(page);
    }
  }
  assert.equal(Object.keys(lengths).length,7);
  assert.deepEqual(pages,new Set(PAGES.map(p=>p.id)));
  t.diagnostic('Path metres from the street: '+JSON.stringify(lengths));
});

function aimAt(ctx,point){
  const p=ctx.player,dx=p.x-point.x,dz=p.z-point.z;
  p.aim(Math.atan2(dx,dz)-p.yaw,Math.atan2(point.y-ctx.camera.position.y,Math.hypot(dx,dz))-p.pitch);
  p.syncCamera(ctx.settings);
}
test('detail photography recognises either eye, the muzzle and coat, not an empty meadow',t=>{
  const ctx=make(),{player:p,giraffe:g,settings,camera,THREE:T}=ctx;
  const item=g.interaction,target=new T.Vector3();
  let poses=0,crops=0;
  for(const [x,z] of [[4.15,-45.67],[3,-47],[4.2,-48.3],[6.8,-49.9],[4,-43],[8.95,-44.7]]){
    assert.ok(isFree(x,z,ctx));
    ctx.mode='title';g.update(dt,7);ctx.mode='play';
    p.place({x,z,yaw:Math.atan2(x-item.x,z-item.z),pitch:0});p.syncCamera(settings);
    for(let i=1;i<=60;i++)g.update(dt,7+i*dt);
    assert.ok(canInspect(p,item,ctx));
    item.action();
    for(let i=1;i<=76;i++)g.update(dt,9+i*dt);
    const sign=Math.sign(g.skull.worldToLocal(camera.position.clone()).z)||1;
    for(const a of [[-.127,.066,.16],[-.56,-.1,.09],[.095,.191,.32],[-.3,-.025,.11],[-.445,-.134,.14]]){
      const point=g.skull.localToWorld(target.set(a[0],a[1],a[2]*sign));
      aimAt(ctx,point);
      for(const aspect of formats)for(const fov of [18,35]){
        lens(ctx,aspect,fov);
        const ndc=point.clone().project(camera);
        if(Math.max(Math.abs(ndc.x),Math.abs(ndc.y))>=.99)continue;
        assert.equal(photoPage(ctx).id,'meadow');
        crops++;
      }
    }
    poses++;
  }
  assert.ok(crops>=155);
  ctx.mode='title';g.update(dt,7);ctx.mode='play';
  p.place({x:6,z:-45.2,yaw:0,pitch:0});p.syncCamera(settings);
  for(let i=1;i<=4;i++)g.update(dt,7+i*dt);
  lens(ctx,formats[0],18);
  const ray=new T.Raycaster();
  for(const a of [[-.88,3.10,0],[.71,2.1,0]]){
    aimAt(ctx,g.root.localToWorld(target.set(...a)));
    g.root.updateWorldMatrix(true,true);
    ray.setFromCamera({x:0,y:0},camera);
    assert.ok(ray.intersectObject(g.skin).length>0,'missed the coat');
    assert.equal(photoPage(ctx).id,'meadow');
  }
  p.aim(Math.PI,0);p.syncCamera(settings);
  assert.equal(photoPage(ctx).id,'park');
  t.diagnostic(poses+' approaches, '+crops+' face compositions plus neck and flank');
});

test('one continuous walk from the street to the clues, the bow and the far shore',t=>{
  const ctx=make(),nav=districtNavigator(ctx);
  const {player,camera,giraffe:g,settings,THREE:T}=ctx;
  const encounter=createEncounter(ctx);
  const herd=g.crossing;
  let metres=0;
  // The headless world has no UI clock. Advance only the actor and camera
  // systems relevant to this encounter, in the same order as game.draw().
  function tick(){
    ctx.elapsed+=dt;
    g.update(dt,ctx.elapsed);encounter.update(dt);g.visibility();
  }
  function wait(n){
    for(let i=0;i<n;i++){player.update(dt,idle,settings);tick();}
  }
  function walk(goal,exact=false){
    ctx.mode='play';
    const point=exact?{x:goal.x,z:goal.z,walkTo:true,radius:.58}:goal;
    const route=nav.search(player,point);
    assert.ok(route?.length,'no journal path to '+(goal.id||'the shore'));
    if(exact)route.push(point);
    metres+=routeLength(route);
    for(const step of route.slice(1))walkSegment(ctx,step,tick);
  }
  for(const key of ['alley','chapel','home']){
    const item=ctx.interactables.find(v=>v.id===key);
    assert.ok(item);walk(item);aimAt(ctx,item);
    assert.ok(canInspect(player,item,ctx),key);
    item.action();assert.ok(ctx.isFound(key));
    assert(!herd.root.visible,'no far group before contact');
  }
  walk({x:4.35,z:-44.95},true);aimAt(ctx,g.interaction);
  assert.ok(canInspect(player,g.interaction,ctx));
  encounter.start(g.interaction);g.interaction.action();wait(56);
  assert(g.gesture.root.visible);assert(!ctx.isFound('giraffe'));
  const time=ctx.elapsed,head=g.skull.matrixWorld.clone();
  for(const aspect of formats){
    lens(ctx,aspect,64);assert.equal(photoPage(ctx).id,'meadow');
    g.skull.updateWorldMatrix(true,false);assert(head.equals(g.skull.matrixWorld));
  }
  assert.equal(ctx.elapsed,time);assert(!ctx.isFound('giraffe'));
  ctx.mode='play';wait(24);
  assert(ctx.isFound('giraffe'));assert(herd.root.visible);
  assert.deepEqual(ctx.events.map(e=>e[0]),['alley','chapel','home','giraffe']);
  ctx.mode='finale';
  for(let i=0;i<140;i++)tick();
  assert(!g.gesture.root.visible);
  const view=fieldViews.water;
  walk(view,true);aimField(ctx,view);wait(42);
  const first=herd.adult.position.x;
  assert(herd.root.visible);
  for(const aspect of formats){
    lens(ctx,aspect,view.fov);assert.equal(photoPage(ctx).id,'park');
    assert.equal(herd.adult.position.x,first,'photo cannot advance the crossing');
  }
  ctx.mode='play';wait(Math.round(view.after/dt));
  assert(herd.adult.position.x<first-.5,'adult has crossed the bank');
  assert(herd.calf.position.x>herd.adult.position.x+1.6,'calf follows later');
  for(const aspect of formats){
    lens(ctx,aspect,view.fov);
    for(const animal of [herd.adult,herd.calf]){
      const pos=animal.localToWorld(new T.Vector3(-.6,2.1,0)).project(camera);
      assert(Math.abs(pos.x)<.96&&Math.abs(pos.y)<.96&&Math.abs(pos.z)<1,'both animals in view');
    }
  }
  assert.equal(ctx.events.length,4,'no second reward for the far group');
  t.diagnostic(metres.toFixed(2)+' m; all four interactions, two photo pauses and the family in frame');
});
