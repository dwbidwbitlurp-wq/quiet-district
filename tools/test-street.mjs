/*
 * Exterior integration test. Runs directly in Node without a browser, image
 * decoder or GPU driver. See test-wakes.mjs for optional GLES verification.
 */
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import * as THREE from '../dist/vendor/three.module.js';
import {buildStreet} from '../dist/street.js';
import {pondPoint,pondRatio,wetAt} from '../dist/street/terrain.js';
import {FOOTBRIDGE} from '../dist/street/footbridge.js';
import {PUDDLES,CAR_PLOTS,localToWorld} from '../dist/street/layout.js';
import {isFree,canInspect,moveDisk} from '../dist/engine/physics.js';
const {Scene,PerspectiveCamera}=THREE;
const found=[];
const ctx={
  THREE,scene:new Scene(),camera:new PerspectiveCamera(64,1.6,.06,300),
  quality:'high',bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},groundHeight:()=>0,
  collect:id=>found.push(id)
};
const start=performance.now();
const root=ctx.street=buildStreet(ctx);
console.log('Build:',Math.round(performance.now()-start)+'ms',ctx.streetStats);
const totals={},images=new Set();
let bytes=0,vertices=0,tris=0;
for(const m of root.children){
  const g=m.geometry,mat=m.material,{position,normal,color,uv,probeIndex}=g.attributes;
  const count=g.index.count/3;
  const name=m.name.split('• ')[1].split('.')[0];
  totals[name]=(totals[name]||0)+count;
  assert(normal.normalized && normal.array instanceof Int16Array);
  assert(color.normalized||color.array instanceof Float32Array);
  if(mat.map||probeIndex)assert(uv,m.name+' is missing texture coordinates');
  assert(g.boundingBox&&Number.isFinite(g.boundingSphere.radius));
  for(const [k,v] of Object.entries(g.attributes)){
    assert.equal(v.count,position.count,m.name+': '+k);
    assert(v.array.every(Number.isFinite),m.name+': '+k+' contains nonfinite component');
    bytes+=v.array.byteLength;
  }
  for(let i=0;i<normal.count;i++){
    const length=normal.getX(i)**2+normal.getY(i)**2+normal.getZ(i)**2;
    assert(Math.abs(length-1)<.00015,m.name+' normal length '+length);
    if(probeIndex)assert(probeIndex.getX(i)>=0&&probeIndex.getX(i)<PUDDLES.length);
  }
  bytes+=g.index.array.byteLength;vertices+=position.count;tris+=count;
  assert(g.index.array.every(v=>v<position.count));
  for(const t of [mat.map,mat.normalMap,...Object.values(mat.userData)])if(t?.isTexture)images.add(t);
}
assert.equal(ctx.streetStats.images,images.size);
assert.equal(ctx.streetStats.draws,root.children.length);
assert.equal(ctx.streetStats.vertices,vertices);
assert.equal(ctx.streetStats.triangles,tris);
assert(tris<140000 && root.children.length<=200 && bytes<10*1048576,'street budget exceeded');
if(process.argv.includes('--detail'))console.table(totals);

const surfaces=new URL('../dist/street/surfaces/',import.meta.url),required=[];
let webp=0;
for(const texture of images){
  assert.match(texture.name,/^District \/ [a-z-]+$/);
  const name=texture.name.slice(11)+'.webp';
  required.push(name);
  const bytes=readFileSync(new URL(name,surfaces));
  assert.equal(bytes.toString('ascii',0,4),'RIFF',name);
  assert.equal(bytes.toString('ascii',8,12),'WEBP',name);
  assert.equal(bytes.readUInt32LE(4),bytes.length-8,name+' partial image');
  assert.equal(texture.colorSpace,name.endsWith('-n.webp')?THREE.NoColorSpace:THREE.SRGBColorSpace);
  webp+=bytes.length;
}
assert.deepEqual(required.sort(),readdirSync(surfaces).filter(f=>f.endsWith('.webp')).sort());
assert(webp<8*1048576,'surface budget exceeded');

for(const box of ctx.colliders){
  assert(box.minX<box.maxX && box.minZ<box.maxZ && Number.isFinite(box.minX+box.minZ+box.maxX+box.maxZ));
}
for(const {x,z,id} of CAR_PLOTS)assert(!isFree(x,z,ctx),id+' centre is walkable');
for(const [x,z] of [[0,32],[-13,-12.5],[-13,-18.6],[5.3,-12],[22,-21.5],[-3.3,-24],[-13,-34],[4,-42],[0,8],
  [9.5,-21.96],[9.5,-31.06],[3.86,-26.5],[15.18,-26.5]])assert(isFree(x,z,ctx),'blocked at '+[x,z]);
const bag=ctx.interactables.find(o=>o.id==='alley');
assert(canInspect({x:-13,z:-12.5,yaw:Math.PI*.5},bag,ctx));
assert(!canInspect({x:-13,z:-12.5,yaw:-Math.PI*.5},bag,ctx));
bag.action();assert.deepEqual(found,['alley']);

for(const p of PUDDLES)assert.equal(wetAt(p.x,p.z),p);
const pond=PUDDLES.at(-1);
assert(pond.pond&&!isFree(pond.x,pond.z,ctx));
for(const inlet of [true,false]){
  for(let i=-231;i<=520;i++){
    const a=2*Math.PI*i/423;
    for(const k of [.41,.69,.95,1.07]){
      const [x,z]=pondPoint(a,k,inlet);
      assert(Math.abs(pondRatio(x,z,inlet)-k)<1e-10,'pond inverse at '+[a,k,inlet]);
      if(inlet)assert.equal(wetAt(x,z),k<1?pond:undefined,'shore detection at '+[x,z]);
      if(!inlet&&k<.5)assert(!isFree(x,z,ctx),'walkable deep water at '+[x,z]);
    }
  }
}

const b=FOOTBRIDGE;
assert.equal(wetAt(b.x,b.z),pond,'bridge arch does not span water');
assert(pondRatio(b.x,b.z,false)>1,'inlet must not extend deep exclusion');
assert.equal(ctx.groundHeight(-14.08,-45.44),.188,'pier');
assert.equal(ctx.groundHeight(-8,-72.2),.67,'north terrace');
const deck=(u,q)=>localToWorld(u,q,b.x,b.z,b.yaw);
for(const dir of [-1,1])for(const u of [-.54,0,.54]){
  const [x,z]=deck(u,-dir*4.68),player={x,z};
  let last=ctx.groundHeight(x,z);
  for(let i=-116;i<=117;i++){
    const [tx,tz]=deck(u,dir*i*.04);
    moveDisk(player,tx-player.x,tz-player.z,ctx);
    assert(Math.hypot(player.x-tx,player.z-tz)<1e-7,'blocked deck '+[u,dir,i]);
    const h=ctx.groundHeight(tx,tz);
    assert(Math.abs(h-last)<.049,'abrupt deck step at '+[u,dir,i]);
    if(i===0)assert(Math.abs(h-.68)<1e-8,'bridge crown');
    last=h;
  }
}
for(const u of [-b.curb,b.curb])assert(!isFree(...deck(u,0),ctx),'walk-through parapet');

for(const [quality,anisotropy] of [['low',1],['medium',2],['high',4]]){
  ctx.quality=quality;
  for(const update of ctx.onQuality)update(quality);
  for(const map of images)assert.equal(map.anisotropy,map.name.endsWith('-reflection')?1:anisotropy);
  const pieces=root.children.filter(m=>m.name.includes('schoolbag.'));
  for(const [x,z,visible] of [[0,32,false],[-13,-12.5,true]]){
    ctx.camera.position.set(x,1.64,z);
    for(const fn of ctx.updates)fn(.016,0,ctx);
    assert(pieces.length&&pieces.every(m=>m.visible===visible),'bag LOD '+quality);
  }
}
console.log('Occupancy:',ctx.colliders.length,'flora:',ctx.vegetation.length,'objects:',ctx.interactables.length);
console.log('Buffers:',bytes,'bytes. WebP:',webp,'bytes. Peak RSS:',Math.round(process.resourceUsage().maxRSS/1024)+'MiB');
console.log('Pass: mesh, materials, budget, collisions, inspection, both pond contours, six bridge crossings, three quality profiles.');
