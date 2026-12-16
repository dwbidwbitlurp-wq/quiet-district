import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {prepareSurfaces,atlasSize} from '../dist/engine/surfaces.js';

function setup(mobile=true,software=false) {
  const tex=(name,width,height)=>{
    const t=new THREE.Texture({width,height});t.name=name;return t;
  };
  const maps=[
    tex('District / brick',1024,768),
    tex('District / brick-n',1024,768),
    tex('District / marks',1536,1536),
    tex('District / signs',2048,1024),
    tex('District / plates',1024,392),
    tex('District / asphalt',1152,1152),
    tex('District / windows',1024,1280),
    tex('District / skyline',1280,1280),
    tex('Обложка',2048,2048)
  ];
  const materials=maps.map(map=>({map}));
  const ctx={mobile,software,scene:{traverse(fn){
    fn({material:materials});
    fn({material:{map:maps[0],normalMap:maps[1]}});
  }}};
  let canvases=0;
  let previous=null;
  const canvas=()=>{canvases++;return {getContext(){return {
    drawImage(image){previous=image;},
    getImageData(x,y,width,height){
      assert.ok(previous.width>width&&previous.height>height);
      return {width,height,data:{length:width*height*4}};
    }
  };}};};
  return {ctx,maps,canvas,get canvases(){return canvases;}};
}
test('only large repeating maps are reduced, once each, before upload',()=>{
  const s=setup();
  const stats=prepareSurfaces(s.ctx,s.canvas);
  assert.equal(stats.changed,5);
  assert.equal(stats.skipped,0);
  assert.ok(stats.freedPixels>2e6);
  assert.equal(s.canvases,1);
  assert.deepEqual(s.maps.map(m=>m.image.width),[768,576,1536,2048,1024,864,768,832,2048]);
  assert.deepEqual(s.maps.map(m=>m.version),[1,1,0,0,0,1,1,1,0]);
  assert.equal(prepareSurfaces(s.ctx,s.canvas).changed,0);
  assert.equal(s.canvases,1);
});
test('desktop, CPU path and protected textures keep their original resolution',()=>{
  for(const [mobile,software] of [[false,false],[false,true],[true,true]]) {
    const s=setup(mobile,software);
    assert.equal(prepareSurfaces(s.ctx,s.canvas).changed,0);
    assert.equal(s.canvases,0);
  }
  for(const id of ['__proto__','toString','District / plates','Шерсть / head','archive','']) {
    assert.equal(atlasSize(id,3000,4000),null);
  }
  assert.equal(atlasSize('District / lime',643,640),null);
  assert.equal(atlasSize('District / lime',Infinity,1080),null);
  assert.deepEqual(atlasSize('District / lime',1024,768),[768,576]);
  assert.deepEqual(atlasSize('Шерсть / body',2048,2048),[1280,1280]);
  assert.equal(atlasSize('Шерсть / bodyLite',1024,1024),null);
});
test('a browser denying readback does not remove a surface from the scene',()=>{
  const s=setup();
  const images=s.maps.map(m=>m.image);
  const stats=prepareSurfaces(s.ctx,()=>({getContext(){throw Error('disabled');}}));
  assert.equal(stats.changed,0);assert.equal(stats.skipped,5);
  for(const [i,t] of s.maps.entries())assert.equal(t.image,images[i]);
});
