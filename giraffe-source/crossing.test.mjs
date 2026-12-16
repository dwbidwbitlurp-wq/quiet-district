// Regression tests for the far bank. Run with node --test crossing.test.mjs.
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as T from '../dist/vendor/three.module.js';

const path=process.env.STAGE==='1'?'./work/stage/dist/':'../dist/';
const {buildGiraffe}=await import(path+'giraffe.js');
const {silhouette}=await import(path+'assets/giraffe/herd-surface.js');
const {headStart,tailStart}=silhouette;
function world(software=false) {
  const calls=[];
  const ctx={THREE:T,scene:new T.Scene(),camera:new T.PerspectiveCamera(54,16/9,.045,580),
    software,renderer:{software},mode:'play',settings:{motion:true},found:new Set(),
    isFound:id=>ctx.found.has(id),groundHeight:(x,z)=>z< -71.38?.67:0,
    collect:id=>calls.push(id)};
  ctx.camera.position.set(-14.08,1.83,-46.41);
  ctx.camera.lookAt(-5.8,4.2,-69.1);
  const animal=buildGiraffe(ctx);
  return {ctx,calls,animal,...animal.crossing};
}
function vertex(mesh,i,out=new T.Vector3()) {
  return out.fromBufferAttribute(mesh.geometry.attributes.position,i).multiply(mesh.scale).add(mesh.position);
}
const near=(a,b,tol=.0002)=>assert(Math.abs(a-b)<tol,'expected '+a+' ≈ '+b);
function unlock(s) {
  s.ctx.found.add('giraffe');
  s.update(0,0);
}

test('No new destination or collision: the two art meshes stay beyond the railing',()=>{
  const s=world(true);
  assert(!s.root.visible);
  assert(s.root.userData.softwareKind==='giraffe'&&s.root.userData.softwarePadding>=4.5);
  assert(s.ctx.colliders.length===1&&s.ctx.interactables.length===1);
  assert.equal(s.ctx.updates.length,1);
  assert.equal(s.adult.material,s.calf.material);
  assert.equal(s.adult.geometry.index.count,s.calf.geometry.index.count);
  assert(s.adult.geometry.index.count/3<=1900);
  assert.equal(s.adult.castShadow,false);
  const initA=s.adult.position.x,initB=s.calf.position.x;
  for(let i=0;i<60;i++)s.animal.update(.035,.035*i);
  assert(!s.root.visible&&s.calls.length===0);
  s.ctx.mode='finale';
  unlock(s);
  assert(s.root.visible);
  for(let i=0;i<150;i++)s.update(.05,.05*i);
  const a=s.adult.position.x,b=s.calf.position.x;
  s.ctx.mode='play';
  s.ctx.camera.position.set(6,1.64,-44);
  s.ctx.camera.lookAt(-6,2,-72);
  for(let i=0;i<180;i++)s.update(.05,8+.05*i);
  near(a,s.adult.position.x);near(b,s.calf.position.x);
  s.ctx.camera.position.set(-14.08,1.83,-46.41);
  s.ctx.camera.lookAt(-5.8,4.2,-69.1);
  for(let i=0;i<230;i++)s.update(.05,17+.05*i);
  assert(s.adult.position.x<a-5&&s.calf.position.x<b-5);
  near(initA,(a+s.adult.position.x)*.5);
  near(initB,(b+s.calf.position.x)*.5);
  const end=s.adult.position.x;
  for(let i=0;i<650;i++)s.update(.16,30+.16*i);
  near(end,s.adult.position.x);
  assert(s.calls.length===0);
  s.ctx.mode='title';s.update(.05,140);assert(!s.root.visible);
  s.ctx.mode='play';s.ctx.found.clear();s.update(.05,141);assert(!s.root.visible);
  unlock(s);near(a,s.adult.position.x);near(b,s.calf.position.x);
});

test('Idle pair holds its pose when motion is disabled and is culled beyond the park',()=>{
  const s=world();
  s.ctx.settings.motion=false;unlock(s);
  const frozen=s.calf.geometry.attributes.position.array.slice();
  for(let i=0;i<800;i++)s.update(.033,.033*i);
  assert.deepEqual(s.calf.geometry.attributes.position.array,frozen);
  s.ctx.camera.position.set(0,1.64,32);s.update(.03,27);assert(!s.root.visible);
  s.ctx.camera.position.set(-14,1.83,-46);s.update(.03,28);assert(s.root.visible);
  assert.deepEqual(s.calf.geometry.attributes.position.array,frozen);
});

function soles(mesh) {
  const sets=new Map();
  for(let i=0;i<headStart;i++) {
    const v=vertex(mesh,i);
    if(v.y>.677)continue;
    const key=(v.x>mesh.position.x?2:0)+(v.z>mesh.position.z?1:0);
    if(!sets.has(key))sets.set(key,[]);
    sets.get(key).push(i);
  }
  assert.equal(sets.size,4);
  return [...sets.values()].map(ids=>{
    assert.equal(ids.length,7);
    return {mesh,ids,world:new T.Vector3(),prior:new T.Vector3(),grounded:false,swings:0};
  });
}

test('Eight feet remain planted through support and lift without entering the playable area',()=>{
  const s=world(true);
  s.ctx.camera.position.set(-8.2,1.64,-64);s.ctx.camera.lookAt(-8,2,-72);
  unlock(s);
  const feet=[...soles(s.adult),...soles(s.calf)];
  const v=new T.Vector3();
  let slips=0,contacts=0,peakSlip=0,peakLift=0,minGround=1,closestZ=-100;
  for(let frame=0;frame<=60*23;frame++) {
    s.update(1/60,frame/60);
    for(const leg of feet) {
      const {world,mesh,ids,prior}=leg;
      world.set(0,0,0);
      for(const i of ids)world.add(vertex(mesh,i,v));
      world.multiplyScalar(1/ids.length);
      const ground=.67+.003*mesh.scale.y;
      const on=Math.abs(world.y-ground)<.00008;
      if(on&&leg.grounded){
        const d=world.distanceTo(prior);
        peakSlip=Math.max(peakSlip,d);contacts++;
        if(d>.0008)slips++;
      }
      if(!on&&leg.grounded)leg.swings++;
      prior.copy(world);leg.grounded=on;
      peakLift=Math.max(peakLift,world.y-ground);
      assert(world.x<0&&world.x> -13.34&&world.z< -71.38&&world.z> -73.43);
    }
    for(const mesh of [s.adult,s.calf]){
      const {position,normal}=mesh.geometry.attributes;
      for(let i=0;i<position.count;i++){
        vertex(mesh,i,v);
        minGround=Math.min(minGround,v.y);
        closestZ=Math.max(closestZ,v.z);
        assert(Number.isFinite(v.x+v.y+v.z+normal.getX(i)+normal.getY(i)+normal.getZ(i)));
      }
    }
  }
  console.log({contacts,slips,peakSlip,peakLift,minGround,closestZ,swings:feet.map(f=>f.swings)});
  assert(contacts>8000&&slips===0);assert(peakLift>.12);
  assert(feet.every(f=>f.swings>=4&&f.swings<=9));
  assert(minGround>=.668&&closestZ< -69.95);
});

test('Calf head and moving tail keep separation at every stop phase',()=>{
  const s=world();
  unlock(s);
  let nearest=Infinity;
  const v=new T.Vector3(),w=new T.Vector3();
  for(let tick=0;tick<760;tick++) {
    s.update(.14,.14*tick);
    if(tick<53||tick%2)continue;
    for(let i=headStart;i<tailStart;i+=5) {
      vertex(s.calf,i,v);
      for(let j=0;j<s.adult.geometry.attributes.position.count;j+=3) {
        if(j>=headStart&&j<tailStart)continue;
        vertex(s.adult,j,w);
        const d=v.distanceToSquared(w);
        if(d<nearest)nearest=d;
      }
    }
  }
  console.log('Minimum sampled separation',Math.sqrt(nearest));
  assert(nearest>.10*.10);
});

