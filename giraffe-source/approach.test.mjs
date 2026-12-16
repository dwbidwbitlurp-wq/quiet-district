// Real Walker speeds from the street into the reveal, including sprinting
// across both the moving-pose throttle and the start of the interaction.
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as T from '../dist/vendor/three.module.js';
import {Walker,canInspect} from '../dist/engine/physics.js';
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

