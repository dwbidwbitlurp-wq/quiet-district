// Offline pose tests against the actual ES module and bundled Three.js.
import {writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {strict as assert} from 'node:assert';
import * as T from '../dist/vendor/three.module.js';
import {buildGiraffe} from '../dist/giraffe.js';
import {canInspect,isFree} from '../dist/engine/physics.js';
const work=new URL('./work/',import.meta.url);
const where={
  side:[6,1.64,-32,0,-1],
  portrait:[2.15,1.64,-44.5,0,-1],
  approach:[4,1.64,-43,0,-1],
  bow:[4,1.64,-43,0,1.55],
  touch:[4.35,1.64,-44.95,0,1.55],
  front:[1.5,1.64,-47.87,0,1.55],
  rear:[9.6,1.64,-49.35,0,1.55],
  blink:[6,1.64,-32,1.91903,-1],
  half:[6,1.64,-32,1.86303,-1]
};
const round=x=>Math.round(x*1e6)/1e6;
const vec=(v,m)=>[round(v.x-m.x),round(v.y-m.y),round(v.z-m.z)];
export function sim(software=false) {
  const calls=[];
  const ctx={THREE:T,scene:new T.Scene(),camera:new T.PerspectiveCamera(),software,
    renderer:{software},mode:'play',settings:{motion:true},colliders:[],collect(id){calls.push(id);return true;}};
  ctx.camera.position.set(0,1.64,32);
  const animal=buildGiraffe(ctx);
  return {ctx,animal,calls};
}
export function geometryCheck(ctx,animal) {
  let triangles=0,verts=0,meshes=0;
  ctx.scene.traverse(obj=>{
    if(!obj.geometry)return;
    const g=obj.geometry;meshes++;
    const p=g.attributes.position;
    triangles+=g.index.count/3;verts+=p.count;
    assert.equal(g.index.count%3,0);
    for(const i of g.index.array)assert(i>=0&&i<p.count);
    for(const attr of Object.values(g.attributes)){
      assert.equal(attr.count,p.count);
      assert(attr.array.every(Number.isFinite));
    }
  });
  assert(animal.root.userData.softwareKind==='giraffe');
  return {triangles,verts,meshes};
}
function writePose(name,animal,ctx) {
  const meshes=[];
  const zero=animal.root.position;
  ctx.scene.updateMatrixWorld(true);
  animal.root.traverseVisible(obj=>{
    if(!obj.geometry)return;
    const geo=obj.geometry;
    const v=new T.Vector3(),normal=new T.Matrix3().getNormalMatrix(obj.matrixWorld);
    const p=[],n=[];
    for(let i=0;i<geo.attributes.position.count;i++) {
      v.fromBufferAttribute(geo.attributes.position,i).applyMatrix4(obj.matrixWorld);
      p.push(...vec(v,zero));
      v.fromBufferAttribute(geo.attributes.normal,i).applyMatrix3(normal).normalize();
      n.push(round(v.x),round(v.y),round(v.z));
    }
    meshes.push({name:obj.name,skin:obj.material.name.split('/ ')[1],unlit:obj.material.isMeshBasicMaterial,
      roughness:obj.material.roughness,p,n,idx:Array.from(geo.index.array),
      uv:geo.attributes.uv&&Array.from(geo.attributes.uv.array,round),
      rgb:geo.attributes.color&&Array.from(geo.attributes.color.array,round)});
  });
  const eye=animal.skull.localToWorld(new T.Vector3(-.12,.06,0));
  const muzzle=animal.skull.localToWorld(new T.Vector3(-.6,-.18,0));
  const camera=vec(ctx.camera.position,zero);
  const result={meshes,eye:vec(eye,zero),muzzle:vec(muzzle,zero),camera};
  writeFileSync(new URL(name+'.json',work),JSON.stringify(result));
  console.log(name, 'muzzle at',result.muzzle.join('/'));
}
export function run(software=false,dump=false) {
  const {ctx,animal,calls}=sim(software);
  assert.equal(ctx.interactables.length,1); assert.equal(ctx.colliders.length,1);
  assert.equal(ctx.updates.length,1);
  assert(isFree(4,-43,ctx));
  assert(!isFree(6,-48,ctx));
  assert(canInspect({x:4,z:-43,yaw:-.257},animal.interaction,ctx));
  assert(!canInspect({x:4,z:-43,yaw:3},animal.interaction,ctx));
  const info=geometryCheck(ctx,animal);
  const p=new T.Vector3();
  const start=performance.now();
  ctx.camera.position.set(4,1.64,-43);
  let min=100,peak=0;
  for(let i=0;i<725;i++) {
    if(i===90||i===96)animal.interaction.action();
    animal.update(1/60,i/60);
    if(i%5===0){
      p.set(-.6,-.18,0);animal.skull.localToWorld(p);
      if(!Number.isFinite(p.x+p.y+p.z))throw Error('Non-finite pose');
      min=Math.min(min,p.y);peak=Math.max(peak,p.y);
    }
  }
  assert.equal(calls.length,1);
  assert.equal(calls[0],'giraffe');
  assert(animal.interaction.available());
  assert(min>1.3&&min<1.88);
  assert(peak>4);
  console.log(software?'Software':'Standard',info,round((performance.now()-start)/725),'ms/tick',
    'muzzle Y',round(min),'–',round(peak));
  if(!dump)return;
  mkdirSync(work,{recursive:true});
  for(const [name,[x,y,z,at,act]] of Object.entries(where)){
    const {ctx,animal}=sim(software);
    ctx.camera.position.set(x,y,z);
    for(let i=0;i<=Math.floor((at||4.65)*60);i++) {
      if(i===Math.round(act*60))animal.interaction.action();
      animal.update(1/60,i/60);
    }
    writePose(name+(software?'-lite':''),animal,ctx);
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  run(false,process.argv.includes('--dump'));
  run(true,process.argv.includes('--dump'));
}

