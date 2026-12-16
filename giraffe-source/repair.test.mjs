// Fail or delay only the image callbacks. Do not fetch any local files here.
import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as T from '../dist/vendor/three.module.js';
import {describeSurface} from '../dist/software/surface.js';
const path=process.env.STAGE==='1'?'./work/stage/dist/':'../dist/';
const {buildGiraffe}=await import(path+'giraffe.js');

function world(software){
  const pending=new Map(),normal=new Map();
  class TextureLoader {
    load(url,success) {
      const key=url.split('/').pop().split('.')[0];
      assert(!pending.has(key),'the same atlas must not be requested twice');
      const map=new T.Texture();
      normal.set(key,map);
      pending.set(key,()=>{
        pending.delete(key);map.image={width:4,height:3};success(map);
      });
      return map;
    }
  }
  const ctx={THREE:{...T,TextureLoader},scene:new T.Scene(),camera:new T.PerspectiveCamera(),
    software,renderer:{software},found:new Set(),mode:'play',settings:{motion:true},quality:'high'};
  ctx.camera.position.set(4,1.64,-40.85);
  const old=globalThis.document;let a;
  try {
    globalThis.document={createElement:()=>({getContext:()=>null})};
    a=buildGiraffe(ctx);
  }finally{
    if(old)globalThis.document=old;else delete globalThis.document;
  }
  const actors=[a.skin,a.face,a.crossing.adult,a.gesture.hand];
  const labels=actors.map(m=>m.material.name.slice('Meadow / '.length));
  const prints=ctx.scene.getObjectByName('Под сводом из веток');
  return {a,ctx,actors,prints,labels,pending,normal,arrive:()=>{
    for(const receive of [...pending.values()])receive();
  }};
}

test('no procedural map or material is replaced on a good load',()=>{
  for(const soft of [true,false]){
    const {a,actors,labels,normal,arrive}=world(soft);
    arrive();
    const before=actors.map(m=>m.material.version);
    a.repairAssets();
    assert.deepEqual(actors.map(m=>m.material.version),before);
    for(const [i,m] of actors.entries())assert.equal(m.material.map,normal.get(labels[i]));
  }
});

test('missing images recover once, with opaque spots and one shared atlas on the bank',()=>{
  for(const soft of [true,false]){
    const {a,actors,prints,pending,normal}=world(soft);
    const count=pending.size,now=actors.map(m=>m.geometry.attributes.position.array.slice());
    a.repairAssets();
    const maps=actors.map(m=>m.material.map);
    for(const [n,map] of maps.entries()){
      assert(map.isDataTexture);
      assert.equal(map.colorSpace,T.SRGBColorSpace);
      assert(!map.flipY&&map.generateMipmaps);
      assert(map.image.width<=512&&map.image.height<=512);
      const {data}=map.image;
      let cream=0,russet=0,transparent=0;
      for(let i=0;i<data.length;i+=4){
        if(data[i+1]>175)cream++;
        if(data[i+1]<110&&data[i]>96)russet++;
        if(data[i+3]!==255)transparent++;
      }
      assert.equal(transparent,0);
      if(!n||n===2){
        assert(cream>data.length*.003&&russet>data.length*.015,'missing coat contrast');
      }
      assert.deepEqual(actors[n].geometry.attributes.position.array,now[n]);
    }
    assert.equal(a.crossing.calf.material.map,maps[2]);
    if(!soft)assert.equal(a.crossing.distant.mesh.material.map,maps[2]);
    a.repairAssets();
    for(const [i,m] of actors.entries())assert.equal(m.material.map,maps[i]);
    assert.equal(pending.size,count);
    assert.equal(prints.material.map,normal.get('spoor'));
    assert.equal(prints.visible,false);
    const surface=describeSurface(prints.material,prints,{get:()=>null},T,false);
    assert.equal(surface.skip,true,'unloaded footprints must not bake into white squares');
  }
});

test('late images release only their own backup, never the active coat or pose',()=>{
  for(const soft of [false,true]){
    const {a,ctx,actors,labels,pending,normal,arrive,prints}=world(soft);
    pending.get(labels[1])();
    a.repairAssets();
    const coat=a.gesture.coat;
    const baked=describeSurface(coat.material,coat,{get:()=>null},T,true);
    const backups=actors.map(m=>m.material.map);
    assert.equal(backups[1],normal.get(labels[1]));
    const disposed=[];
    for(const [i,map] of backups.entries())map.addEventListener('dispose',()=>disposed.push(i));
    a.interaction.action();
    for(let i=1;i<=53;i++)a.update(1/30,i/30);
    const position=a.skull.position.clone();
    const points=a.skin.geometry.attributes.position.array.slice();
    arrive();a.repairAssets();
    assert.deepEqual(disposed.sort(),[0,2,3]);
    assert(a.skull.position.equals(position));
    assert.deepEqual(a.skin.geometry.attributes.position.array,points);
    assert.equal(pending.size,0);
    for(const [i,m] of actors.entries())assert.equal(m.material.map,normal.get(labels[i]));
    assert.equal(a.interaction.available(),false);
    assert.equal(prints.visible,true);
    assert.equal(baked.color.getHex(),0x56513a,'late sleeve map bleached the software snapshot');
    assert.equal(coat.material.map,normal.get('canvas'));
    assert.equal(ctx.interactables.length,1);
  }
});

