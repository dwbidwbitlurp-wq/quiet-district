// Real Walker speeds from the street into the reveal, including sprinting
// across both the moving-pose throttle and the start of the interaction.
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as T from '../dist/vendor/three.module.js';
import {Walker,canInspect,isFree} from '../dist/engine/physics.js';
const path=process.env.STAGE==='1'?'./work/stage/dist/':'../dist/';
const {buildGiraffe}=await import(path+'giraffe.js');
function rig(soft=true,motion=true,x=4,z=-28,crouch=false) {
  const calls=[];
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,16/9,.045,580);
  const ctx={THREE:T,scene,camera,renderer:{software:soft},software:soft,quality:'high',
    settings:{motion},colliders:[],interactables:[],mode:'play',
    bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},groundHeight:()=>0,
    collect:id=>calls.push(id),spawn:{x,z,yaw:0,pitch:.23}};
  scene.add(camera);
  const p=ctx.player=new Walker(ctx);p.place(ctx.spawn,crouch);p.syncCamera(ctx.settings);
  const a=ctx.giraffe=buildGiraffe(ctx);
  return {a,ctx,calls,p};
}

test('the upward glance rises gently, settles and yields to contact from all three speeds',t=>{
  const peak={tilt:0,degrees:0,omega:0,nose:0};let runs=0,poses=0;
  let minPeak=9,maxContactPitch=-9;
  for(const speed of ['walk','run','crouch'])for(const rate of [12,30,60]){
    for(const start of [1.1,11.74,16.9,41.63]){
      const {p,ctx,a,calls}=rig(rate!==12,true,4,-28,speed==='crouch');
      const dt=1/rate,quat=new T.Quaternion(),muzzle=new T.Vector3(),prior=new T.Vector3();
      const input={turn:0,tilt:0,right:0,run:speed==='run',forward:1};
      let now=start,last=-1,version=-1,highest=-9;
      for(let i=0;i<rate*16;i++){
        p.update(dt,input,ctx.settings);a.update(dt,now+=dt);
        if(version===a.skin.geometry.attributes.position.version)continue;
        version=a.skin.geometry.attributes.position.version;poses++;
        muzzle.set(-.6,-.16,0).applyQuaternion(a.skull.quaternion).add(a.skull.position);
        if(last>0&&p.z< -30){
          const angle=quat.angleTo(a.skull.quaternion);
          peak.degrees=Math.max(peak.degrees,angle*180/Math.PI);
          peak.omega=Math.max(peak.omega,angle/(now-last));
          peak.nose=Math.max(peak.nose,muzzle.distanceTo(prior)/(now-last));
        }
        highest=Math.max(highest,-a.skull.rotation.z);
        quat.copy(a.skull.quaternion);prior.copy(muzzle);last=now;
        if(p.z<=-43.1)break;
      }
      runs++;
      assert(p.z<=-43.1&&p.z>-44);
      assert(canInspect(p,a.interaction,ctx));
      minPeak=Math.min(minPeak,highest);
      maxContactPitch=Math.max(maxContactPitch,-a.skull.rotation.z);
      peak.tilt=Math.max(peak.tilt,highest);
      assert(calls.length===0&&!a.gesture.root.visible);
      a.interaction.action();input.forward=0;
      for(let i=0;i<rate*3;i++){p.update(dt,input,ctx.settings);a.update(dt,now+=dt);}
      assert.deepEqual(calls,['giraffe']);
      assert(a.skull.position.y<2.8);
    }
  }
  t.diagnostic(JSON.stringify({runs,poses,minPeak,maxContactPitch,peak}));
  assert(minPeak>.24&&peak.tilt<1.05);
  assert(peak.omega<3.1&&peak.degrees<14.9);
  assert(maxContactPitch<.2);
});

test('motion reduction, other approaches and lingering near the animal remain quiet',()=>{
  for(const [x,z,motion] of [[4,-37,false],[5,-41,true],[6,-61,true],[26,-48,true]]){
    const {ctx,a,calls}=rig(true,motion,x,z);
    for(let i=0;i<360;i++){
      a.update(.1,i*.1);
      assert(a.skull.rotation.z>-.24);
    }
    assert(calls.length===0&&ctx.settings.motion===motion);
  }
  const {a,calls}=rig(true,true,7.7,-38.58,true);
  let rises=0,raised=false;
  for(let i=0;i<900;i++){
    a.update(.1,i*.1);
    const high=a.skull.rotation.z<-.4;
    if(high&&!raised)rises++;raised=high;
  }
  assert(rises>=2&&rises<=4);assert(!calls.length);
});

test('the visitor looks back at walkers on either side of the tail',t=>{
  for(const software of [true,false]){
    const {ctx,a}=rig(software),{scene,camera}=ctx;
    const world=new T.Vector3(),forward=new T.Vector3(),person=new T.Vector3(),axis=new T.Quaternion(),ray=new T.Raycaster();
    let trials=0,minDot=1,sumDot=0,occluded=0,hmin=10,maxSpeed=0;
    for(const range of [2.4,3.8,5.25])for(const side of [-1,1])for(const angle of [2.27,2.4,2.53,2.67,2.72,2.84,2.93,3.02,3.13]){
      const place=a.root.localToWorld(world.set(-.62-range*Math.cos(angle),1.64,side*range*Math.sin(angle)));
      const {x,z}=place,yaw=Math.atan2(x-a.interaction.x,z-a.interaction.z);
      ctx.mode='title';a.update(.05,0);ctx.mode='play';
      assert(isFree(x,z,ctx)&&canInspect({x,z,yaw},a.interaction,ctx));
      camera.position.copy(place);camera.rotation.set(.19,yaw,0,'YXZ');camera.updateMatrixWorld(true);
      for(let i=1;i<=30;i++)a.update(.05,i*.05);
      a.interaction.action();
      const last=a.skull.quaternion.clone();
      for(let i=1;i<=57;i++){
        a.update(1/20,1.5+i/20);
        const speed=a.skull.quaternion.angleTo(last)*20;
        maxSpeed=Math.max(maxSpeed,speed);last.copy(a.skull.quaternion);
      }
      scene.updateMatrixWorld(true);
      a.skull.getWorldPosition(world);hmin=Math.min(hmin,world.y);
      forward.set(-1,0,0).applyQuaternion(a.skull.getWorldQuaternion(axis));
      person.copy(camera.position).sub(world).normalize();
      const dot=forward.dot(person);minDot=Math.min(dot,minDot);sumDot+=dot;
      trials++;
      const muzzle=a.skull.localToWorld(world.set(-.54,-.14,0));
      ray.far=camera.position.distanceTo(muzzle)-.04;
      ray.set(camera.position,person.subVectors(muzzle,camera.position).normalize());
      if(ray.intersectObject(a.skin,false).length>0)occluded++;
    }
    assert.equal(trials,54);
    assert(minDot>.8&&sumDot/trials>.94,'turn toward either shoulder, not away');
    assert.equal(occluded,0,'the muzzle should clear the flank');
    assert(hmin>2.42,'the head should stay above the shoulder');
    assert(maxSpeed<2.35,'smooth head turn');
    t.diagnostic(JSON.stringify({software,trials,minDot,avg:sumDot/trials,occluded,hmin,maxSpeed}));
  }
});

