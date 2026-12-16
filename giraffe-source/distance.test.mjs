// Distance culling must never alter the pose or interactive state. The same
// visitor can be seen as a speck from the street and through an 18° photo lens.
import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as T from '../dist/vendor/three.module.js';

const path=process.env.STAGE==='1'?'./work/stage/dist/':'../dist/';
const {buildGiraffe}=await import(path+'giraffe.js');
const {silhouette}=await import(path+'assets/giraffe/herd-surface.js');
const {headStart,tailStart}=silhouette;
function world(software,quality='high',fov=64) {
  const calls=[];
  const ctx={THREE:T,scene:new T.Scene(),camera:new T.PerspectiveCamera(fov,16/9,.045,580),
    software,renderer:{software},mode:'play',settings:{motion:true,quality},found:new Set(),
    isFound:id=>ctx.found.has(id),groundHeight:(x,z)=>z< -71.38?.67:0,
    quality,collect:id=>calls.push(id)};
  ctx.camera.position.set(0,1.64,32);
  ctx.camera.lookAt(6,2.4,-48);
  const a=ctx.giraffe=buildGiraffe(ctx);
  const proxy=a.crossing.distant?.mesh;
  function set(distance,fov=64,mode='play') {
    ctx.camera.position.set(6,1.64,-48+distance);
    ctx.camera.fov=fov;ctx.camera.updateProjectionMatrix();ctx.mode=mode;a.visibility();
    if(proxy)assert.notEqual(proxy.visible,a.skin.visible);
    assert.equal(a.skin.visible,a.skull.visible);
    assert.equal(a.skull.parent,a.root);
  }
  function stats() {
    let calls=0,triangles=0;
    a.root.traverseVisible(obj=>{if(obj.isMesh){calls++;triangles+=obj.geometry.index.count/3;}});
    return {calls,triangles};
  }
  return {ctx,calls,a,proxy,set,stats};
}

test('the distant visitor shares one texture and one draw, never the moving bank geometry',()=>{
  for(const quality of ['high','medium','low']){
    const {ctx,a,calls,proxy,set,stats}=world(false,quality);
    assert.equal(proxy.parent,a.root);
    assert.equal(proxy.material,a.crossing.adult.material);
    assert.notEqual(proxy.geometry,a.crossing.adult.geometry);
    assert.notEqual(proxy.geometry.attributes.position.array,a.crossing.adult.geometry.attributes.position.array);
    assert.equal(proxy.geometry.index.count/3,1828);
    assert(proxy.visible&&!a.skin.visible);
    assert.deepEqual(stats(),{calls:1,triangles:1828});
    set(27);
    assert(!proxy.visible&&a.skin.visible);
    assert(stats().triangles>7000&&stats().calls>5);
    assert.equal(ctx.interactables.length,1);assert.equal(ctx.colliders.length,1);
    assert.deepEqual(calls,[]);
  }
});

test('far and detailed heads use the same pose, including when entering a paused photo',()=>{
  for(const quality of ['high','low']){
    const {ctx,calls,a,proxy,set,stats}=world(false,quality);
    set(65);
    const attr=proxy.geometry.attributes.position;
    const local=[],v=new T.Vector3(),w=new T.Vector3();
    const inverse=new T.Matrix4();
    a.skull.updateMatrix();inverse.copy(a.skull.matrix).invert();
    for(let i=headStart;i<tailStart;i++)local.push(v.fromBufferAttribute(attr,i).applyMatrix4(inverse).clone());
    for(let i=0;i<320;i++){
      const dt=[1/16,1/30,.05,.1][i%4];
      a.update(dt,i*.13);
      a.skull.updateMatrix();
      for(let j=0;j<local.length;j+=5){
        v.copy(local[j]).applyMatrix4(a.skull.matrix);w.fromBufferAttribute(attr,j+headStart);
        assert(v.distanceTo(w)<.000003,'head did not follow neck');
      }
      if(i%20!==0)continue;
      const pose=a.skull.matrix.clone(),stamp=a.skin.geometry.attributes.position.version;
      for(const fov of [18,35,64,100]){
        set(65,fov,'photo');
        assert.equal(proxy.visible,false);assert(stats().triangles>7000);
        a.skull.updateMatrix();
        assert(pose.equals(a.skull.matrix));
        assert.equal(a.skin.geometry.attributes.position.version,stamp);
      }
      set(65);assert(proxy.visible);
    }
    assert.equal(ctx.mode,'play');assert.deepEqual(calls,[]);
  }
});

test('hysteresis prevents popping and the closer encounter always uses the detail mesh',()=>{
  for(const [quality,near] of [['high',34],['medium',34],['low',30]]){
    const {a,calls,proxy,set}=world(false,quality);
    for(let i=0;i<60;i++){
      set(near+1.6+Math.sin(i));assert(proxy.visible);
    }
    set(near-.5);assert(!proxy.visible);
    for(let i=0;i<60;i++){
      set(near+1.6+Math.sin(i));assert(!proxy.visible);
    }
    set(near+4);assert(proxy.visible);
    set(4.5);assert(a.interaction.available());a.interaction.action();
    for(let i=0;i<28;i++){
      a.update(.1,i*.1);assert(!proxy.visible);
    }
    assert.deepEqual(calls,['giraffe']);
    set(58);assert(!proxy.visible);
    for(let i=28;i<95;i++)a.update(.1,i*.1);
    assert(proxy.visible);
    assert.deepEqual(calls,['giraffe']);
    set(4.2);assert(!proxy.visible&&a.interaction.available());
  }
});

test('software always keeps the sharper preselected lite animal',()=>{
  const {a,proxy,set,stats}=world(true,'medium');
  assert(!proxy);
  assert(a.lite);
  for(const mode of ['title','play','photo','play'])for(const distance of [4,27,83]){
    set(distance,64,mode);
    assert(a.skin.visible);
    assert.equal(stats().triangles,7878);
  }
});

test('the first title frame warms detailed materials, then switches to the distance mesh',()=>{
  const {ctx,proxy,set}=world(false);
  ctx.elapsed=.001;set(80,57,'title');assert(!proxy.visible);
  ctx.elapsed=.7;set(80,57,'title');assert(proxy.visible);
  set(45,48,'play');assert(!proxy.visible);
  set(70,80,'play');assert(proxy.visible);
});

