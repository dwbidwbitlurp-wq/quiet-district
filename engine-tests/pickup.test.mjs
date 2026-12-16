import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {buildGiraffe} from '../dist/giraffe.js';
import {screenFov} from '../dist/engine/graphics.js';
import {CLUES} from '../dist/engine/story.js';
import {SEEDS,FRAMES} from '../dist/engine/observations.js';
import {createPickup} from '../dist/engine/pickup.js';

const poses={
  alley:[-13.2,1.64,-12.5,Math.PI/2,-.12],
  home:[-8.3,1.64,-26.5,0,-.17],
  chapel:[23.25,1.64,-12,-Math.PI/2,-.23],
  seeds:[12.3,1.64,-26.5,0,-.28],
  frames:[-16.2,1.64,-25.46,Math.PI/2,.12]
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
