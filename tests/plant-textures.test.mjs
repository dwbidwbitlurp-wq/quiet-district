import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../dist/vendor/three.module.js';
import {buildAtmosphere} from '../dist/atmosphere.js';
import {loadFoliage} from '../dist/atmosphere/atlas.js';
import {makeSky} from '../dist/atmosphere/sky.js';
import {bakeSky, adjustSoftwareRidge, setSoftwareMountain} from '../dist/atmosphere/softwareSky.js';
import {loadBark} from '../dist/atmosphere/wood.js';

test('all vegetation and mountain atlases include alpha and constrained download sizes',async()=>{
  let bytes=0;
  for(const [name,width,height] of [
    ['canopy.webp',1536,1536],['canopy-compact.webp',1024,1024],
    ['alpine.webp',2048,640],['alpine-compact.webp',1280,400]
  ]){
    const data=await readFile(new URL('../dist/atmosphere/'+name,import.meta.url));
    assert.equal(data.toString('ascii',0,4),'RIFF');
    assert.equal(data.readUInt32LE(4),data.byteLength-8);
    assert.equal(data.toString('ascii',8,16),'WEBPVP8X');
    assert.ok(data[20]&0x10,'alpha');
    assert.equal(data.readUIntLE(24,3)+1,width);
    assert.equal(data.readUIntLE(27,3)+1,height);
    bytes+=data.length;
  }
  assert.ok(bytes<1024*1024);
});

test('close bark is local, tileable, small and has a decoder fallback',async()=>{
  const file=await readFile(new URL('../dist/atmosphere/bark.webp',import.meta.url));
  assert.equal(file.toString('ascii',8,16),'WEBPVP8X');
  assert.equal(file.readUIntLE(24,3)+1,448);
  assert.equal(file.readUIntLE(27,3)+1,768);
  assert.ok(file.length<125*1024);
  const original=globalThis.document,requests=[];
  globalThis.document={createElement:()=>({getContext:()=>null})};
  class Loader {
    load(url,success,progress,error){
      requests.push(url);
      error();
      return new THREE.Texture();
    }
  }
  try{
    const tex=loadBark({THREE:{...THREE,TextureLoader:Loader},loading:{}});
    assert.equal(requests.length,1);
    assert.ok(requests[0].endsWith('bark.webp'));
    assert.equal(tex.wrapS,THREE.RepeatWrapping);
    assert.equal(tex.wrapT,THREE.RepeatWrapping);
    assert.equal(tex.colorSpace,THREE.SRGBColorSpace);
    assert.equal(tex.isDataTexture,true);
    assert.equal(tex.image.data.length,4);
    assert.ok(tex.version>0);
    tex.dispose();
  }finally{
    if(original===undefined)delete globalThis.document;else globalThis.document=original;
  }
});

test('the compact atlas is selected on low, and a decode error recreates the texture locally',()=>{
  const original=globalThis.document,loads=[];
  globalThis.document={createElement(type){
    assert.equal(type,'canvas');
    return {getContext:()=>null};
  }};
  class Loader {
    load(url,success,progress,error){
      const texture=new THREE.Texture();
      loads.push({url,error,texture});return texture;
    }
  }
  const ctx={THREE:{...THREE,TextureLoader:Loader},quality:'low',loading:{},
    renderer:{capabilities:{maxTextureSize:2048}}};
  try{
    const low=loadFoliage(ctx);
    assert.ok(loads[0].url.endsWith('canopy-compact.webp'));
    assert.equal(low,loads[0].texture);
    assert.equal(low.colorSpace,THREE.SRGBColorSpace);
    loads[0].error();
    assert.equal(low.image.width,256); // The test environment has no Canvas2D.
    assert.ok(low.version>0);
    ctx.quality='high';
    const full=loadFoliage(ctx);
    assert.ok(loads[1].url.endsWith('canopy.webp'));
    ctx.renderer.capabilities.maxTextureSize=1024;
    const small=loadFoliage(ctx);
    assert.ok(loads[2].url.endsWith('canopy-compact.webp'));
    ctx.mobile=true;ctx.quality='medium';ctx.renderer.capabilities.maxTextureSize=4096;
    const phone=loadFoliage(ctx);
    assert.ok(loads[3].url.endsWith('canopy-compact.webp'));
    low.dispose();full.dispose();small.dispose();phone.dispose();
  }finally{
    if(original===undefined)delete globalThis.document;else globalThis.document=original;
  }
});

test('a late local WebP replaces the fallback once, with a fresh GPU allocation',()=>{
  const original=globalThis.document,requests=[];
  globalThis.document={createElement(){throw Error('refused canvas backing store');}};
  class Loader {
    load(url,success,progress,error){
      const texture=new THREE.Texture();
      requests.push({url,success,error,texture});return texture;
    }
  }
  const ctx={THREE:{...THREE,TextureLoader:Loader},quality:'medium',mobile:true,loading:{},
    scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),colliders:[],
    renderer:{capabilities:{maxTextureSize:2048}}};
  try{
    const air=ctx.air=buildAtmosphere(ctx);
    const leaves=requests.find(r=>r.url.endsWith('canopy-compact.webp'));
    const bark=requests.find(r=>r.url.endsWith('bark.webp'));
    const both=[leaves,bark];
    for(const {texture} of both){
      assert.ok(!texture.image?.width);
      assert.equal(typeof texture.userData.softwareFallback,'function');
    }
    air.repairAssets();
    for(const {texture,error} of both){
      assert.equal(texture.isDataTexture,true);
      assert.equal(texture.flipY,false);
      assert.ok(texture.image.width&&texture.image.height&&texture.version);
      const old=texture.version;
      air.repairAssets();
      texture.userData.softwareFallback();
      error();
      assert.equal(texture.version,old);
    }
    const {width:w,height:h,data}=leaves.texture.image;
    assert.equal(w,256);assert.equal(h,256);
    // Check cutouts in every tile, including the bottom-up DataTexture UVs.
    const filled=Array(16).fill(0);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      if(data[4*(j*w+i)+3])filled[(3-(j>>6))*4+(i>>6)]++;
    }
    for(const n of filled)assert.ok(n>90&&n<3500,'tile coverage '+n);
    let freed=0;
    for(const request of both){
      const {texture,success}=request;
      const fullSize=request===leaves?[1024,1024]:[448,768];
      texture.addEventListener('dispose',()=>freed++);
      const version=texture.version;
      texture.image={width:fullSize[0],height:fullSize[1]};
      texture.needsUpdate=true;success(texture);
      assert.equal(texture.userData.softwareFallback,undefined);
      assert.equal(texture.isDataTexture,undefined);
      assert.equal(texture.flipY,true);
      assert.ok(texture.version>version+1);
    }
    assert.equal(freed,2,'both small GL allocations released before late uploads');
    air.dispose();
    assert.equal(freed,4);
  }finally{
    if(original===undefined)delete globalThis.document;else globalThis.document=original;
  }
});

test('disposed plants do not repaint or request another frame',()=>{
  const original=globalThis.document,requests=[];
  globalThis.document={createElement(){throw Error('should not be called');}};
  class Loader{
    load(url,success,progress,error){
      const texture=new THREE.Texture();
      requests.push({texture,success,error});
      return texture;
    }
  }
  let calls=0;
  const ctx={THREE:{...THREE,TextureLoader:Loader},quality:'high',loading:{},invalidate(){calls++;}};
  try{
    loadBark(ctx);loadFoliage(ctx);
    for(const {texture,success,error} of requests){
      const repaint=texture.userData.softwareFallback;
      texture.dispose();repaint();error();success(texture);
      assert.equal(texture.userData.softwareFallback,undefined);
      assert.equal(texture.image,null);
      assert.equal(texture.version,0);
    }
    assert.equal(calls,0);
  }finally{
    if(original===undefined)delete globalThis.document;else globalThis.document=original;
  }
});

test('a late mountain decode leaves the active software sky and its weather linked',()=>{
  const documentBefore=globalThis.document;
  const sky=bakeSky();
  const original=sky.pixels.slice();
  let attempts=0;
  globalThis.document={createElement(){
    attempts++;
    return {getContext:()=>({drawImage(){},getImageData(){return {data:new Uint8Array(768*240*4)};}})};
  }};
  try{
    setSoftwareMountain({width:1280,height:400});
    assert.equal(attempts,0,'no decoded copy or bake during play');
    assert.equal(bakeSky().pixels,sky.pixels);
    adjustSoftwareRidge(.24);
    assert.ok(sky.pixels.some((p,i)=>p!==original[i]),'cloud cover still changes');
    adjustSoftwareRidge(1);
    assert.deepEqual(sky.pixels,original);
  }finally{
    if(documentBefore===undefined)delete globalThis.document;else globalThis.document=documentBefore;
  }
});

test('mountain texture is compact on phones, optional at runtime and safe during scene teardown',()=>{
  const documentBefore=globalThis.document,loads=[];
  globalThis.document={};
  class Loader {
    load(url,success,progress,error){
      const texture=new THREE.Texture();
      loads.push({url,success,error,texture});return texture;
    }
  }
  const ctx={THREE:{...THREE,TextureLoader:Loader},quality:'high',loading:{},
    renderer:{capabilities:{maxTextureSize:4096}}};
  const scene=new THREE.Scene(),sun=new THREE.Vector3(34,31,-24);
  const create=()=>makeSky(ctx.THREE,scene,sun,ctx);
  try{
    const full=create(),u=full.mesh.material.uniforms;
    assert.ok(loads[0].url.endsWith('alpine.webp'));
    assert.equal(u.reliefReady.value,false);
    loads[0].success(loads[0].texture);
    assert.equal(u.reliefReady.value,true);
    assert.equal(u.ridgeMap.value.colorSpace,THREE.SRGBColorSpace);
    full.dispose();
    ctx.mobile=true;
    const phone=create();
    assert.ok(loads[1].url.endsWith('alpine-compact.webp'));
    loads[1].error();
    assert.equal(phone.mesh.material.uniforms.reliefReady.value,false);
    phone.dispose();
    loads[1].success(loads[1].texture);
    assert.equal(phone.mesh.material.uniforms.reliefReady.value,false);
    ctx.mobile=false;ctx.quality='low';
    const low=create();
    assert.ok(loads[2].url.endsWith('alpine-compact.webp'));
    low.dispose();
    ctx.renderer.capabilities.maxTextureSize=1024;
    const fallback=create();
    assert.equal(loads.length,3);
    assert.equal(fallback.mesh.material.uniforms.reliefReady.value,false);
    fallback.dispose();
    assert.equal(scene.children.length,0);
  }finally{
    if(documentBefore===undefined)delete globalThis.document;else globalThis.document=documentBefore;
  }
});
