import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {makeWorld} from '../tests/world.mjs';
import {canInspect,isFree} from '../dist/engine/physics.js';
import {addLamp,screenFov} from '../dist/engine/graphics.js';
import {createLens} from '../dist/engine/lens.js';
import {createEncounter} from '../dist/engine/encounter.js';
import {SEEDS,installObservations} from '../dist/engine/observations.js';
import {defaultSettings,validSettings,CLUES,countClues,complete,areaAt} from '../dist/engine/story.js';
import {districtNavigator} from '../dist/journalRoute.js';

test('widen a portrait lens gradually without altering landscape FOV',()=>{
  for(const angle of [48,64,70,88]){
    assert.equal(screenFov(angle,16/9),angle);
    assert.equal(screenFov(angle,1),angle);
    let last=angle;
    for(let i=100;i>34;i--){
      const next=screenFov(angle,i/100);
      assert.ok(next>=last-.001&&next<=101,'projection limit');
      assert.ok(next-last<.5,'no visible jump on resize');
      last=next;
    }
  }
  const aspect=390/844;
  const vertical=screenFov(64,aspect);
  const horizontal=360/Math.PI*Math.atan(Math.tan(vertical*Math.PI/360)*aspect);
  assert.ok(horizontal>44&&horizontal<50,'usable portrait view');
});

test('high-quality pipeline falls back cleanly when WebGL context is absent',()=>{
  let renders=0;
  const ctx={software:true,quality:'high',renderer:{render(){renders++;}}};
  const lens=createLens(ctx);
  assert.equal(lens.supported,false);
  lens.render();lens.dispose();lens.render();
  assert.equal(renders,2);assert.equal(lens.active,false);
});

test('failed HDR framebuffer restores the default draw target exactly once',()=>{
  let target=null,checks=0,renders=0;
  const ctx={THREE,quality:'high',settings:defaultSettings(),scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),
    renderer:{
      isWebGLRenderer:true,extensions:{has:()=>true},
      getDrawingBufferSize:s=>s.set(300,300),
      getContext:()=>({FRAMEBUFFER:3,FRAMEBUFFER_COMPLETE:1,checkFramebufferStatus(){checks++;return 0;}}),
      setRenderTarget(t){target=t;}, render(){assert.equal(target,null);renders++;}
    }};
  const lens=createLens(ctx);
  const warn=console.warn;
  try {console.warn=()=>{};lens.render();} finally {console.warn=warn;}
  assert.equal(lens.supported,false);assert.equal(lens.active,false);
  lens.render();
  assert.equal(checks,1);assert.equal(renders,2);assert.equal(target,null);
});

test('torch intensity does not repeatedly invalidate scene shaders',()=>{
  const ctx={THREE,camera:new THREE.PerspectiveCamera()};
  const lamp=addLamp(ctx);
  for(const value of [false,true,false,true,false]){
    ctx.flashlight.visible=value;
    assert.equal(ctx.flashlight.visible,value);
    assert.equal(lamp.visible,true);
    assert.equal(lamp.intensity>0,value);
    assert.equal(ctx.camera.children.filter(c=>c.isLight&&c.visible).length,1);
  }
});

test('the greenhouse supports a repeatable, optional reading, not a fourth required find',()=>{
  const ctx=makeWorld();
  const notes=[];
  const bonus=installObservations(ctx,note=>notes.push(note));
  const seeds=ctx.interactables.find(item=>item.id===SEEDS.id);
  const path=districtNavigator(ctx).search(ctx.spawn,seeds);
  assert.ok(path?.length);
  const p=path.at(-1),yaw=Math.atan2(p.x-seeds.x,p.z-seeds.z);
  assert.equal(areaAt(p.x,p.z),'Старая оранжерея');
  assert.ok(canInspect({...p,yaw},seeds,ctx));
  seeds.action();seeds.action();assert.equal(notes.length,2);
  assert.ok(seeds.read);assert.equal(ctx.found.size,0);
  assert.equal(countClues(ctx.found),0);
  bonus.reset();assert.equal(seeds.read,false);
});

function setStage() {
  const ctx=makeWorld({quality:'medium',software:true});
  ctx.giraffe=ctx.animal;
  const {camera,settings,player:p,giraffe:g}=ctx;
  const follow=createEncounter(ctx);
  const angle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
  let time=0;
  function reset(x,z,yaw,pitch=0){
    time=0;
    ctx.mode='title';g.update(.05,time);ctx.mode='play';
    p.place({x,z,yaw,pitch});p.syncCamera(settings);
    for(let j=0;j<20;j++){time+=.05;g.update(.05,time);}
  }
  function tick(dt){
    const from=p.yaw;
    time+=dt;g.update(dt,time);follow.update(dt);
    assert.ok(Math.abs(angle(from,p.yaw))<=1.95*dt,'uncomfortable camera snap');
  }
  function interact(){follow.start(g.interaction);g.interaction.action();}
  return {ctx,g,p,reset,tick,interact,follow};
}
test('real animated visitor remains in frame for near, medium and far approaches on phones and desktops',t=>{
  const {ctx,g,p,reset,tick,interact,follow}=setStage();
  const {camera}=ctx;const item=g.interaction;
  let trials=0;
  for(const [w,h,rate] of [[390,844,24],[568,320,15],[1366,768,60]]) {
    camera.aspect=w/h;camera.fov=screenFov(64,w/h);camera.updateProjectionMatrix();
    for(const r of [1.1,1.3,1.9,2.4,3.8,5.2]) for(let i=0;i<16;i++){
      const a=i/16*Math.PI*2;
      const x=item.x+Math.sin(a)*r,z=item.z+Math.cos(a)*r;
      if(!isFree(x,z,ctx))continue;
      reset(x,z,a+.47,-.11);
      if(!canInspect(p,item,ctx))continue;
      interact();
      for(let j=0;j<Math.ceil(2.51*rate);j++)tick(1/rate);
      const center=g.face.localToWorld(g.face.geometry.boundingSphere.center.clone()).project(camera);
      assert.ok(follow.active,JSON.stringify({x,z,r,a,center}));
      assert.ok(Math.abs(center.x)<.88&&Math.abs(center.y)<.90&&center.z<1,JSON.stringify({w,h,x,z,r,a,center}));
      assert.equal(p.x,x);assert.equal(p.z,z);
      trials++;
    }
  }
  assert.ok(trials>170);
  t.diagnostic(trials+' legal approaches; no camera translation');
});

test('manual viewing, walking away and reduced motion all override the framing aid',()=>{
  const {ctx,p,reset,tick,interact,follow}=setStage();
  reset(4,-43,0);interact();tick(.05);
  assert.ok(follow.active);
  p.aim(.1,.04);
  const {yaw,pitch}=p;
  tick(.05);
  assert.equal(p.yaw,yaw);assert.equal(p.pitch,pitch);assert.ok(!follow.active);
  reset(4,-43,0);interact();p.z+=.6;tick(.05);
  assert.ok(!follow.active);
  for(const key of ['motion','follow']){
    ctx.settings[key]=false;
    reset(4,-43,0);interact();tick(.05);
    assert.equal(follow.active,false);assert.equal(p.yaw,0);
    ctx.settings[key]=true;
  }
  assert.equal(validSettings({follow:false}).follow,false);
});
test('early visits, all three real actions and a return visit report the ending exactly once',()=>{
  const {ctx,reset,tick,interact}=setStage();
  function visit(){
    reset(4,-43,0);interact();
    for(let i=0;i<49;i++)tick(.05);
    const prior=ctx.found.has('giraffe');tick(.05);
    return prior;
  }
  assert.equal(visit(),false);
  assert.ok(!ctx.found.has('giraffe'));
  for(const entry of CLUES){
    const item=ctx.interactables.find(i=>i.id===entry.id);
    item.action();
    assert.ok(ctx.found.has(item.id));
  }
  assert.ok(complete(ctx.found));
  assert.equal(visit(),false);
  assert.ok(ctx.found.has('giraffe'));
  assert.equal(visit(),true);
  assert.equal(ctx.events.filter(e=>e[0]==='giraffe').length,1);
});

test('one-thumb steering: no accidental turn, monotonic speed and mirrored preferences',async()=>{
  const {steer}=await import('../dist/engine/input.js');
  assert.equal(Math.abs(steer(.09)),0);
  assert.ok(steer(.55)<0&&steer(-.55)>0);
  assert.ok(Math.abs(steer(.3))<Math.abs(steer(.8)));
  assert.equal(steer(1),-steer(-1));
  assert.equal(steer(2),steer(1));
  const options=validSettings({steering:true,rightStick:true},defaultSettings(true));
  assert.ok(options.steering&&options.rightStick);
  assert.ok(!defaultSettings(true).steering);
});

test('two paths reach the framed bridge, and the optional reading persists independently',async()=>{
  const ctx=makeWorld();
  const {createArchive}=await import('../dist/engine/story.js');
  const archive=createArchive({getItem(){},setItem(){throw Error('session');}});
  let note;
  const bonus=installObservations(ctx,entry=>note=entry);
  const frames=ctx.interactables.find(item=>item.id==='frames');
  const nav=districtNavigator(ctx);
  assert.ok(nav.search(ctx.spawn,frames)?.length);
  for(const [x,z] of [[-15.52,-22.9],[-17.73,-25.825]]){
    assert.ok(isFree(x,z,ctx));
    assert.ok(nav.search(ctx.spawn,{x,z,radius:.4})?.length);
    const yaw=Math.atan2(x-frames.x,z-frames.z);
    assert.ok(canInspect({x,z,yaw},frames,ctx));
    assert.ok(!canInspect({x,z,yaw:yaw+Math.PI/2},frames,ctx));
  }
  ctx.mode='photo';assert.equal(frames.action(),false);
  ctx.mode='play';assert.equal(frames.action(),true);
  assert.equal(note.name,'Три фотографии');
  assert.equal(countClues(ctx.found),0);
  assert.equal(frames.read,true);
  archive.writeSave(ctx);
  bonus.reset();assert.equal(frames.read,false);
  bonus.reset(archive.readSave().observed);
  assert.equal(frames.read,true);
  assert.equal(ctx.interactables.find(c=>c.id==='seeds').read,false);
  assert.equal(countClues(ctx.found),0);
});
