/* Regression tests of the optional first-person gesture against actual camera
 * framing. Uses only Node and the production Three.js modules. STAGE=1 selects
 * a temporary candidate build if one is being reviewed in work/stage.
 */
import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as T from '../dist/vendor/three.module.js';
import {Walker,isFree} from '../dist/engine/physics.js';
import {screenFov} from '../dist/engine/graphics.js';
import {createEncounter} from '../dist/engine/encounter.js';
const {buildGiraffe}=await import(process.env.STAGE==='1'?'./work/stage/dist/giraffe.js':'../dist/giraffe.js');

function field(software=false) {
  const found=[];
  const camera=new T.PerspectiveCamera(64,16/9,.045,580);
  const scene=new T.Scene();scene.add(camera);
  const ctx={THREE:T,scene,camera,quality:'high',software,renderer:{software},
    colliders:[],interactables:[],updates:[],mode:'play',
    settings:{follow:true,motion:true},time:0,spawn:{x:4,z:-43,yaw:0,pitch:.23},
    groundHeight:()=>0,collect:id=>{found.push(id);return true;}};
  const p=ctx.player=new Walker(ctx);
  p.place(ctx.spawn);p.syncCamera(ctx.settings);
  const animal=ctx.giraffe=buildGiraffe(ctx);
  const follow=createEncounter(ctx);
  const {gesture,interaction}=animal;
  const advance=(dt)=>{
    ctx.time+=dt;
    p.syncCamera(ctx.settings);
    for(const f of ctx.updates)f(dt,ctx.time,ctx);
    follow.update(dt);animal.visibility();
  };
  const walk=(n,dt)=>{for(let i=0;i<n;i++)advance(dt);};
  const at=(x,z,standing=1.64)=>{
    follow.cancel();ctx.mode='title';advance(1/30);
    assert(!gesture.root.visible,'no gesture over title');
    p.place({x,z,yaw:Math.atan2(x-interaction.x,z-interaction.z),pitch:.31});
    p.standing=standing;
    ctx.mode='play';walk(18,.0667);
  };
  function offer(){
    assert(interaction.available());follow.start(interaction);interaction.action();
  }
  return {ctx,camera,p,found,animal,gesture,follow,advance,walk,at,offer};
}

function projectHand(stage) {
  const {gesture:g,camera:c,animal:a}=stage;
  const point=new T.Vector3(),v=new T.Vector3();
  g.root.updateMatrix();
  const mat=g.root.matrix,proj=c.projectionMatrix;
  let far=0,left=2,right=-2,top=-2,bottom=2,near=2,nearCuts=0;
  let visible=0;
  for(const geo of [g.hand.geometry,g.coat.geometry]){
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      point.fromBufferAttribute(p,i).applyMatrix4(mat);
      const depth=-point.z;
      v.copy(point).applyMatrix4(proj);
      if(Math.abs(v.x)<=1&&Math.abs(v.y)<=1&&depth>0){
        if(depth<=c.near)nearCuts++;
        visible++;
        near=Math.min(near,depth);
        far=Math.max(far,point.length());
        left=Math.min(left,v.x);right=Math.max(right,v.x);
        top=Math.max(top,v.y);bottom=Math.min(bottom,v.y);
      }
    }
  }
  const obs=a.skull.worldToLocal(c.position.clone());
  const face=a.face.geometry.attributes.position;
  let front=99;
  for(let i=0;i<face.count;i++){
    point.fromBufferAttribute(face,i);
    front=Math.min(front,point.distanceToSquared(obs));
  }
  const nose=a.skull.localToWorld(point.set(-.6,-.16,0));
  const dist=nose.distanceTo(c.position);
  return {near,nearCuts,visible,far,left,right,top,bottom,
          front:Math.sqrt(front),clearance:Math.sqrt(front)-far,dist};
}

test('the palm is normally absent, reveals only on contact and lowers again',()=>{
  const s=field(true),g=s.gesture;
  assert.equal(g.root.parent,s.camera);
  assert(!g.root.visible);
  assert(!g.hand.castShadow&&!g.coat.castShadow);
  s.at(4.35,-44.95);s.offer();s.walk(3,.05);
  assert(!g.root.visible);
  s.walk(47,.05);
  assert(g.root.visible);assert.equal(s.found.length,1);
  const data=projectHand(s);
  assert(data.visible>200);assert(data.top<-.02);assert(data.left>-.22);
  s.walk(74,.05);
  assert(!g.root.visible);
  s.walk(20,.05);s.offer();s.walk(45,.05);
  assert(g.root.visible);
  s.p.z+=1;
  s.walk(12,.05);assert(!g.root.visible);
  s.walk(48,.05);assert(!g.root.visible);
});

test('the bow queues only one nearby breath, before the ending and once again on a repeat',()=>{
  const s=field(true),hits=[];
  let start=0;
  s.ctx.air={playSound:cue=>hits.push([cue,s.ctx.time-start])};
  for(let turn=0;turn<2;turn++){
    s.at(4.35,-44.95);s.offer();start=s.ctx.time;
    s.walk(37,.05);assert.equal(hits.length,turn);
    s.walk(10,.05);assert.equal(hits.length,turn+1);
    assert.equal(s.found.length,turn);
    assert.equal(hits[turn][0],'giraffe-bow');
    assert(hits[turn][1]>=1.88&&hits[turn][1]<1.94);
    s.walk(105,.05);assert.equal(hits.length,turn+1);
    assert.equal(s.found.length,turn+1);
  }
  s.at(4.35,-44.95);s.offer();s.walk(25,.05);
  s.p.z+=8;s.walk(100,.05);
  assert.equal(hits.length,2,'no sound after walking away');
  s.at(4.35,-44.95);s.offer();s.walk(25,.05);
  s.ctx.mode='title';s.walk(60,.05);
  assert.equal(hits.length,2,'no sound in title mode');
});

test('motion reduction, photo pause and changing modes do not leave a hand visible',()=>{
  const s=field(false);
  s.ctx.settings.motion=false;s.at(4.35,-44.95);s.offer();
  for(let i=0;i<150;i++){s.advance(.05);assert(!s.gesture.root.visible);}
  assert.deepEqual(s.found,['giraffe']);
  s.ctx.settings.motion=true;s.at(4.35,-44.95);s.offer();s.walk(50,.05);
  assert(s.gesture.root.visible);
  s.ctx.mode='photo';
  const prev=s.gesture.root.getWorldPosition(new T.Vector3());
  // Normal photo controls change the camera but do not advance world time.
  s.camera.fov=27;s.camera.updateProjectionMatrix();s.p.aim(.08,0);s.p.syncCamera(s.ctx.settings);
  s.animal.visibility();
  assert(prev.distanceTo(s.gesture.root.getWorldPosition(new T.Vector3()))<1e-8);
  s.ctx.mode='play';s.ctx.settings.motion=false;s.advance(.02);
  assert(!s.gesture.root.visible);
  s.ctx.settings.motion=true;s.ctx.mode='title';s.advance(.001);
  assert(!s.gesture.root.visible);
});

test('portrait, panoramic, low-FPS and near approaches keep the palm below the face',t=>{
  let trials=0,frames=0,minimum=9,near=9,maxTop=-2,minLeft=2,empty=0;
  for(const software of [true,false]){
    const s=field(software);
    const cases=software?[[390,844,24,64],[844,390,15,48],[566,566,24,88]]:[[1366,768,60,64],[320,720,24,48]];
    for(const [w,h,rate,fov] of cases){
      const cam=s.camera;
      cam.aspect=w/h;cam.fov=screenFov(fov,w/h);cam.updateProjectionMatrix();
      for(const range of [1.32,2.1,2.54,2.75,3.18,4,5.25])for(const angle of [0,.82,1.35,-1.34,2.35]){
        const x=6-.62*Math.cos(.156)-range*Math.cos(angle+.156);
        const z=-48+.62*Math.sin(.156)+range*Math.sin(angle+.156);
        if(!isFree(x,z,s.ctx))continue;
        s.at(x,z);s.offer();trials++;
        for(let i=1;i<=Math.ceil(5.5*rate);i++){
          s.advance(1/rate);
          if(i%Math.ceil(rate*.17)||i<1.6*rate||i>4.65*rate||!s.gesture.root.visible)continue;
          const state=projectHand(s);
          assert.equal(state.nearCuts,0,JSON.stringify({w,h,range,angle,state}));
          if(!state.visible){empty++;continue;}
          near=Math.min(near,state.near);
          maxTop=Math.max(maxTop,state.top);minLeft=Math.min(minLeft,state.left);
          frames++;
          if(state.dist<1.25){
            minimum=Math.min(minimum,state.clearance);
            assert(state.clearance>.016,JSON.stringify({w,h,range,angle,state}));
          }
        }
      }
    }
  }
  assert(trials>140&&frames>1250);
  assert(maxTop<.18);assert(minLeft>-.61);
  t.diagnostic(JSON.stringify({trials,frames,minimum,near,maxTop,minLeft,empty}));
});

test('a frozen palm stays in the clearing during lens changes and turns',t=>{
  let cases=0;
  for(const software of [true,false]){
    const s=field(software),{camera:cam,animal:a,ctx,p,gesture:g}=s;
    const pos=new T.Vector3(),q=new T.Quaternion(),edge=new T.Vector3();
    const end=g.coat.geometry.attributes.position,uv=g.coat.geometry.attributes.uv;
    for(const aspect of [390/844,1,16/9]){
      cam.aspect=aspect;cam.fov=screenFov(64,aspect);cam.updateProjectionMatrix();
      s.at(4.35,-44.95);s.offer();s.walk(68,1/25);
      assert(g.root.visible);
      const frozenPosition=g.root.getWorldPosition(new T.Vector3());
      const frozenTurn=g.root.getWorldQuaternion(new T.Quaternion());
      const {yaw,pitch}=p;
      const at=(dx,dy,fov)=>{
        cam.fov=fov;cam.updateProjectionMatrix();
        p.aim(yaw+dx-p.yaw,pitch+dy-p.pitch);
        p.syncCamera(ctx.settings);a.visibility();a.visibility();
        g.root.updateMatrix();cases++;
      };
      ctx.mode='photo';
      for(const fov of [18,35,64,104]){
        for(const dx of [-.68,-.38,-.16,-.05,0,.08,.23,.47,1.1])
          for(const dy of [-.52,-.28,-.19,-.13,0,.11,.26,.38]){
            at(dx,dy,fov);
            if(Math.hypot(dx,dy)<.21){
              assert(g.root.visible);
              assert(g.root.getWorldPosition(pos).distanceTo(frozenPosition)<1e-8);
              assert(g.root.getWorldQuaternion(q).angleTo(frozenTurn)<1e-6);
            }
            if(dx>1)assert(!g.root.visible);
            if(!g.root.visible)continue;
            for(let i=end.count-1;i>=0&&uv.getY(i)>.999;i--){
              edge.fromBufferAttribute(end,i).applyMatrix4(g.root.matrix);
              if(edge.z>=0)continue;
              edge.applyMatrix4(cam.projectionMatrix);
              assert(Math.abs(edge.x)>1||Math.abs(edge.y)>1,'no open seam at the end of the sleeve');
            }
          }
      }
      at(0,0,64);assert(g.root.visible);
      assert(g.root.getWorldPosition(pos).distanceTo(frozenPosition)<1e-8);
      at(1.4,0,64);ctx.mode='play';s.walk(10,1/25);
      assert(!g.root.visible,'no sudden reappearance when resuming away from the animal');
    }
  }
  t.diagnostic(cases+' projections in portrait, square and landscape');
});
