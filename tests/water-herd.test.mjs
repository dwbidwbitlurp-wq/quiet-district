import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {buildGiraffe} from '../dist/giraffe.js';
import {crossingAt,bankColour,crossingTexture} from '../dist/street/herd-water.js';

function visit(motion=false) {
  const camera=new T.PerspectiveCamera(74,1,.04,580);
  camera.position.set(-5.116,1.64,-42.006);
  camera.rotation.set(.275,.034,0,'YXZ');
  camera.updateMatrixWorld(true);
  const ctx={THREE:T,scene:new T.Scene(),camera,elapsed:0,groundHeight:()=>.67,
    settings:{motion},mode:'play',found:new Set(['giraffe']),quality:'low',software:true,
    updates:[],colliders:[],interactables:[],invalidate(){}};
  ctx.giraffe=buildGiraffe(ctx);
  return ctx;
}
const count=s=>s.data.filter((v,i)=>i%2===1&&v).length;
const bytes=s=>s.u.byteLength+s.v.byteLength+s.z.byteLength+s.depth.byteLength+s.data.byteLength;

test('only revealed animals in the bank view can disturb the probe',()=>{
  const ctx=visit(),pair=ctx.giraffe.crossing;
  ctx.found.clear();assert.equal(crossingAt(ctx),null);
  ctx.found.add('giraffe');ctx.mode='title';assert.equal(crossingAt(ctx),null);
  ctx.mode='play';ctx.settings.battery=true;assert.equal(crossingAt(ctx),null);
  ctx.settings.battery=false;pair.root.visible=false;assert.equal(crossingAt(ctx),null);
  pair.root.visible=true;ctx.camera.position.z=31;assert.equal(crossingAt(ctx),null);
  ctx.camera.position.z=-42;ctx.camera.rotation.y=Math.PI;
  ctx.camera.updateMatrixWorld(true);assert.equal(crossingAt(ctx),null);
  ctx.camera.rotation.y=0;ctx.camera.updateMatrixWorld(true);
  const both=crossingAt(ctx),all=count(both);
  assert.ok(all>370&&all<850);
  assert.equal(both.data.byteLength,16384);
  assert.ok(bytes(both)<40960);
  pair.calf.visible=false;
  const adult=count(crossingAt(ctx));
  assert.ok(adult>all*.5&&adult<all*.9);
  pair.adult.visible=false;assert.equal(crossingAt(ctx),null);
});

test('far-bank coverage follows the animated meshes and freezes without cadence noise',()=>{
  const ctx=visit(true),pair=ctx.giraffe.crossing;
  const s=crossingAt(ctx),first=s.data.slice(),initial=s.version;
  for(let i=1;i<=180;i++){
    ctx.elapsed=i/30;
    ctx.camera.position.x=-5.116+.98*Math.sin(3.2*ctx.elapsed);
    pair.update(1/30,ctx.elapsed);
    assert.equal(crossingAt(ctx),s);
  }
  assert.ok(s.version-initial<=41);
  assert.notDeepEqual(s.data,first);
  ctx.mode='photo';const frozen=crossingAt(ctx).version;
  ctx.elapsed+=4;assert.equal(crossingAt(ctx).version,frozen);
  ctx.camera.position.z+=.2;assert.equal(crossingAt(ctx).version,frozen+1);
  ctx.elapsed=0;assert.equal(crossingAt(ctx).version,frozen+2);
});

test('bank samples keep the original panorama outside the occupied window',()=>{
  const s=crossingAt(visit()),base=0xff78654a|0;
  // A ray traced from the water towards the lowered adult shoulder.
  const probe=(x,z,X,Y)=>bankColour(s,base,x,z,(X-x)/(72.25+z),(Y-.012)/(72.25+z),-1);
  assert.notEqual(probe(-8,-50,-9,2.4),base);
  assert.equal(probe(-8,-50,-8,2.4),base);
  assert.equal(probe(-8,-50,-9,7),base);
  assert.equal(probe(-8,-50,-9,.45),base);
  assert.equal(probe(1,-50,-9,2.4),base,'willow occludes eastern rays');
  assert.equal(bankColour(s,base,-8,-50,0,.2,1),base);
});

test('the full mirror never requires the auxiliary texture and all resources dispose',()=>{
  const ctx=visit(),mirror={amount:{value:1}};
  let draws=0,disposals=0;
  const root={updateWater(){draws++;},disposeWater(){disposals++;}};
  const {active,map}=crossingTexture({ctx,root,T},mirror);
  root.updateWater();assert.equal(active.value,0);assert.equal(map.value,null);
  mirror.amount.value=0;root.updateWater();
  const texture=map.value,version=texture.version;
  assert.equal(texture.format,T.RGFormat);
  assert.equal(texture.image.data.byteLength,16384);
  assert.equal(active.value,1);
  root.updateWater();assert.equal(texture.version,version);
  mirror.amount.value=1;root.updateWater();
  assert.equal(active.value,0);assert.equal(draws,4);
  texture.addEventListener('dispose',()=>disposals++);
  root.disposeWater();
  assert.equal(disposals,2);assert.equal(map.value,null);assert.equal(active.value,0);
});
