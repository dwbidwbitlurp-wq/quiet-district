import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {buildGiraffe} from '../dist/giraffe.js';
import {screenFov} from '../dist/engine/graphics.js';
import {CLUES} from '../dist/engine/story.js';
import {SEEDS,FRAMES} from '../dist/engine/observations.js';
import {createPickup} from '../dist/engine/pickup.js';
import {makeWorld} from '../tests/world.mjs';
import {canInspect,isFree} from '../dist/engine/physics.js';

const poses={
  alley:[-13.2,1.64,-12.5,Math.PI/2,-.12],
  home:[-8.3,1.64,-26.5,0,-.17],
  chapel:[23.25,1.64,-12,-Math.PI/2,-.23],
  seeds:[12.3,1.64,-26.5,0,-.28],
  frames:[-15.52,1.64,-22.9,Math.atan2(2.86,2.56),.05]
};
function stage(lite){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,16/9,.045,580);
  scene.add(camera);
  const ctx={THREE:T,scene,camera,software:lite,quality:lite?'low':'high',mode:'clue',
    settings:{motion:true},found:new Set(),time:23.1,elapsed:34.5};
  ctx.giraffe=buildGiraffe(ctx);
  const arm=ctx.giraffe.gesture,animations=[];
  const card={animate(frames,options){
    const anim={frames,options,currentTime:null,cancel(){this.cancelled=true;}};
    animations.push(anim);return anim;
  }};
  const take=createPickup(ctx,card);
  const target=id=>{
    const [x,y,z,yaw,pitch]=poses[id];
    camera.position.set(x,y,z);camera.rotation.set(pitch,yaw,0,'YXZ');
    camera.updateMatrixWorld();
  };
  return {ctx,camera,arm,animations,take,target};
}

test('reading is immediate without motion; leaving a clue cancels the glove and page together',()=>{
  const {ctx,camera,arm,animations,take,target}=stage(true);
  const item=CLUES[0];target(item.id);
  ctx.settings.motion=false;
  take.start(item);take.update(.3);
  assert.equal(animations.length,0);
  assert(!take.active&&!arm.root.visible);
  ctx.settings.motion=true;
  for(const mode of ['play','journal','title']){
    ctx.mode='clue';take.start(item);take.update(.31);
    assert(take.active&&arm.root.visible);
    ctx.mode=mode;take.cancel();
    assert(!take.active&&!arm.root.visible&&animations.at(-1).cancelled);
  }
  ctx.mode='clue';target('frames');take.start(FRAMES);take.update(.22);
  assert(!take.active&&!arm.root.visible);
  assert.equal(animations.at(-1).options.delay,0);
  target(item.id);camera.rotation.x=1.1;
  take.start(item);take.update(.32);
  assert(!take.active&&!arm.root.visible,'no reach toward an off-screen object');
  target(item.id);take.start(item);take.update(.21);
  animations.at(-1).currentTime=900;
  take.update(.01);
  assert(!take.active&&!arm.root.visible,'no late hand over an already open page');
  assert.equal(ctx.found.size,0);assert.equal(ctx.time,23.1);assert.equal(ctx.elapsed,34.5);
});

test('a folded corner comes up from the projected page on both glove rigs, with no camera or near-plane jumps',t=>{
  let views=0,samples=0,minDepth=2,maxError=0;
  const point=new T.Vector3(),clip=new T.Vector3();
  for(const lite of [false,true]){
    const {arm,camera,ctx,animations,take,target}=stage(lite);
    const hand=arm.hand.geometry.attributes.position,coat=arm.coat.geometry.attributes.position;
    for(const [w,h,fov,rate] of [[1440,900,64,60],[390,844,64,24],[568,320,88,15],[320,720,48,30]]){
      camera.aspect=w/h;camera.fov=screenFov(fov,w/h);camera.updateProjectionMatrix();
      for(const item of [...CLUES,SEEDS]){
        target(item.id);ctx.found.add(item.id);
        const fixed=camera.matrixWorld.clone();
        take.start(item);assert(take.active,item.id+' '+w);
        const {options,frames}=animations.at(-1);
        assert(options.delay>0&&options.delay+options.duration<800);
        assert.equal(frames.at(-1).opacity,1);
        const [,x,y]=frames[0].transform.match(/translate\(([^v]+)vw,([^v]+)vh/);
        let contact=false;
        for(let i=1;i<=rate;i++){
          take.update(1/rate);camera.updateMatrixWorld();
          assert(camera.matrixWorld.equals(fixed),'camera moved on inspecting '+item.id);
          if(!arm.root.visible)continue;
          samples++;
          const check=Math.abs(i/rate-.336)<.016;
          let closest=2;
          for(const data of [hand,coat])for(let j=0;j<data.count;j+=check?1:7){
            point.fromBufferAttribute(data,j).applyMatrix4(arm.root.matrix);
            clip.copy(point).applyMatrix4(camera.projectionMatrix);
            if(point.z>=0||Math.abs(clip.x)>1||Math.abs(clip.y)>1)continue;
            minDepth=Math.min(minDepth,-point.z);
            if(check&&data===hand)closest=Math.min(closest,Math.hypot(clip.x-Number(x)/42,clip.y+Number(y)/42));
          }
          if(check){contact=true;maxError=Math.max(maxError,closest);}
        }
        assert(contact&&ctx.found.has(item.id));
        assert(!take.active&&!arm.root.visible);
        take.cancel();views++;
      }
    }
  }
  t.diagnostic(JSON.stringify({views,samples,minDepth,maxError}));
  assert(minDepth>.045&&maxError<.035);
});

test('closing the thumb around the page does not turn the leather seam inside out',t=>{
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),surface=new T.Vector3(),normal=new T.Vector3();
  let samples=0,minArea=1,minDot=1;
  for(const lite of [false,true]){
    const {arm,take,target}=stage(lite);
    const mesh=arm.hand.geometry,idx=mesh.index.array;
    const {position:p,normal:n}=mesh.attributes;
    function inspect(i){
      a.fromBufferAttribute(p,idx[i]);
      b.fromBufferAttribute(p,idx[i+1]);c.fromBufferAttribute(p,idx[i+2]);
      surface.crossVectors(b.sub(a),c.sub(a));
      normal.fromBufferAttribute(n,idx[i]).add(b.fromBufferAttribute(n,idx[i+1]))
        .add(c.fromBufferAttribute(n,idx[i+2])).normalize();
      const area=surface.length(),dot=surface.normalize().dot(normal);
      return {area,dot};
    }
    const original=[];
    for(let i=0;i<idx.length;i+=3){
      const {area,dot}=inspect(i);
      if(area>1e-7&&dot>.5&&a.y>.045)original.push([i,area]);
    }
    target('alley');take.start(CLUES.find(item=>item.id==='alley'));
    for(let tick=0;tick<21;tick++){
      take.update(1/30);
      if(!arm.root.visible)continue;
      for(const [i,rest] of original){
        const {area,dot}=inspect(i);
        samples++;minArea=Math.min(minArea,area/rest);minDot=Math.min(minDot,dot);
      }
    }
  }
  t.diagnostic(JSON.stringify({samples,minArea,minDot}));
  assert(samples>70000&&minArea>.25&&minDot>.2);
});

test('the sleeve clears a wide lens when reading the satchel at crouching height',t=>{
  const item=CLUES.find(entry=>entry.id==='alley'),point=new T.Vector3();
  let closest=2,inside=0;
  for(const lite of [true,false]){
    const {arm,camera,take}=stage(lite);
    const sleeve=arm.coat.geometry.attributes.position;
    for(const [angle,r,yaw,tilt] of [[Math.PI/2,.38,0,0],[Math.PI/6,.60,-.38,-.24],
      [Math.PI/3,.5,0,0],[2*Math.PI/3,1.6,-.38,-.24]]){
      const eye=1.147;
      camera.position.set(item.x+r*Math.sin(angle),eye,item.z+r*Math.cos(angle));
      camera.rotation.set(Math.atan2(item.y-eye,r)+tilt,angle+yaw,0,'YXZ');
      camera.fov=88;camera.aspect=32/9;camera.updateProjectionMatrix();
      const p=camera.projectionMatrix.elements;
      take.start(item);
      assert(take.active);
      for(let tick=0;tick<36;tick++){
        take.update(1/60);
        if(!arm.root.visible)continue;
        arm.root.updateMatrix();
        for(let i=0;i<sleeve.count;i++){
          point.fromBufferAttribute(sleeve,i).applyMatrix4(arm.root.matrix);
          const z=-point.z;
          if(Math.abs(point.x*p[0])>=z||Math.abs(point.y*p[5])>=z)continue;
          closest=Math.min(closest,z);inside++;
        }
      }
      take.cancel();
    }
  }
  t.diagnostic(JSON.stringify({inside,closest}));
  assert(inside>1000&&closest>.045,'open sleeve on the near plane: '+closest);
});

test('the reaching fingertip lands on the seed packet’s green print rather than the table',t=>{
  let samples=0;
  for(const lite of [true,false]){
    const ctx=makeWorld({quality:lite?'low':'high',software:lite});
    ctx.mode='clue';ctx.giraffe=ctx.animal;
    const {player,camera}=ctx,arm=ctx.giraffe.gesture,bend=arm.bend;
    const take=createPickup(ctx,{animate:()=>({currentTime:0,cancel(){}})});
    const labels=ctx.street.children.filter(m=>m.material.name==='District / sign');
    const ray=new T.Raycaster(),pad=new T.Vector3();
    arm.bend=(...args)=>{bend(...args);pad.copy(args[4]);};
    ctx.scene.updateMatrixWorld(true);
    for(const angle of [-.61,0,.61])for(const crouch of [false,true]){
      const x=SEEDS.x+1.6*Math.sin(angle),z=SEEDS.z+1.6*Math.cos(angle);
      assert(isFree(x,z,ctx));
      player.place({x,z,yaw:angle,pitch:crouch?-.12:-.42},crouch);
      assert(canInspect(player,SEEDS,ctx));player.syncCamera(ctx.settings);
      for(const [w,h,fov] of [[1440,900,64],[390,844,48],[568,320,88]]){
        camera.aspect=w/h;camera.fov=screenFov(fov,w/h);camera.updateProjectionMatrix();
        take.start(SEEDS);take.update(1/3);camera.updateMatrixWorld();
        assert(arm.root.visible);
        pad.applyMatrix4(arm.root.matrixWorld);
        ray.set(camera.position,pad.sub(camera.position).normalize());ray.far=3;
        const hit=ray.intersectObjects(labels,false)[0];
        // The small thumbprint is near the bottom right of the sunflower
        // packet, not on the shorter, older label underneath it.
        assert(hit&&Math.abs(hit.uv.x-.951)<.022&&Math.abs(hit.uv.y-.54)<.021);
        take.cancel();samples++;
      }
    }
  }
  t.diagnostic(samples+' contacts on the actual print, with both glove rigs');
});

test('a close or oblique grip still points at the notebook drawing and the written wing',t=>{
  let samples=0;
  for(const lite of [true,false]){
    const ctx=makeWorld({quality:lite?'low':'high',software:lite});
    ctx.mode='clue';ctx.giraffe=ctx.animal;
    const {player,camera}=ctx,arm=ctx.giraffe.gesture,bend=arm.bend;
    const take=createPickup(ctx,{animate:()=>({currentTime:0,cancel(){}})});
    const bag=ctx.street.children.filter(m=>m.name.includes('schoolbag.'));
    const crane=ctx.interiors.rooms.flatMap(room=>room.children.filter(m=>m.name.startsWith('Paper crane')));
    const ray=new T.Raycaster(),pad=new T.Vector3();
    arm.bend=(...args)=>{bend(...args);pad.copy(args[4]);};
    ctx.scene.updateMatrixWorld(true);
    for(const [id,r,angle] of [['alley',.95,Math.PI/2],['alley',1.6,0],
        ['chapel',.95,-Math.PI/2],['chapel',1.6,-13*Math.PI/16]]){
      const item=ctx.interactables.find(m=>m.id===id);
      const x=item.x+r*Math.sin(angle),z=item.z+r*Math.cos(angle);
      assert(isFree(x,z,ctx));
      for(const crouch of [false,true])for(const [aspect,fov] of [[1.6,64],[390/844,48]]){
        const height=ctx.groundHeight(x,z)+(crouch?1.06:1.64);
        player.place({x,z,yaw:angle,pitch:Math.atan2(item.y-height,r)},crouch);
        assert(canInspect(player,item,ctx));player.syncCamera(ctx.settings);
        camera.aspect=aspect;camera.fov=screenFov(fov,aspect);camera.updateProjectionMatrix();
        take.start(item);take.update(1/3);camera.updateMatrixWorld();
        assert(arm.root.visible);
        pad.applyMatrix4(arm.root.matrixWorld);
        ray.set(camera.position,pad.sub(camera.position).normalize());
        const hit=ray.intersectObjects(id==='alley'?bag:crane,false)[0];
        if(id==='alley'){
          assert.equal(hit?.object.material.name,'District / marks');
          assert(Math.hypot(hit.uv.x*1536-218,(1-hit.uv.y)*1536-1304)<3);
        }else{
          // Without a DOM the optional ink is absent. Aim at the actual
          // folded paper just beneath the middle line of handwriting.
          assert(hit&&hit.point.distanceTo(new T.Vector3(24.852,1.284,-11.951))<.008);
        }
        take.cancel();samples++;
      }
    }
  }
  t.diagnostic(samples+' grips on the drawing and folded wing');
});
