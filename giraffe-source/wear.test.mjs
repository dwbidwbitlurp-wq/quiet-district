import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as T from '../dist/vendor/three.module.js';
const path=process.env.STAGE==='1'?'./work/stage/dist/':'../dist/';
const {buildGiraffe}=await import(path+'giraffe.js');

function stage(quality,software=false){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,1,.045,580);
  scene.add(camera);
  return buildGiraffe({THREE:T,scene,camera,quality,software,mode:'play',
    settings:{motion:true}}).gesture;
}

function shaderFor(mesh){
  const shader={...T.ShaderLib.standard,uniforms:{}};
  mesh.material.onBeforeCompile(shader);
  return shader;
}

test('cuff and leather share one program; grip tension survives a shader rebuild and stays local',()=>{
  for(const quality of ['high','low']){
    const arm=stage(quality),other=stage(quality);
    const leather=shaderFor(arm.hand),cloth=shaderFor(arm.coat);
    assert.equal(arm.root.children.length,2);
    assert.equal(arm.hand.material.customProgramCacheKey(),arm.coat.material.customProgramCacheKey());
    assert.equal(leather.fragmentShader,cloth.fragmentShader);
    assert.equal(leather.vertexShader,cloth.vertexShader);
    assert.match(leather.fragmentShader,/sampledDiffuseColor/);
    assert.doesNotMatch(leather.fragmentShader,/\btexture(?:2D)?\s*\(/);
    assert.equal(leather.uniforms.uLeather.value,1);
    assert.equal(cloth.uniforms.uLeather.value,0);
    const pull=leather.uniforms.uPull;
    assert.equal(cloth.uniforms.uPull,pull);
    arm.bend(2,1,1);
    assert.equal(pull.value,0);
    arm.bend(.35,1,0,.92);
    assert.equal(pull.value,.92);
    assert.equal(shaderFor(arm.hand).uniforms.uPull,pull);
    assert.equal(shaderFor(other.hand).uniforms.uPull.value,0);
    const fallback=stage(quality,true);
    for(const mesh of [fallback.hand,fallback.coat])assert(!mesh.geometry.attributes.wear);
  }
});

test('the wear field follows both UV seam edges without being re-uploaded on every bend',t=>{
  let joined=0,min=2,max=0;
  for(const quality of ['high','low']){
    const arm=stage(quality);
    for(const mesh of [arm.hand,arm.coat]){
      const {wear,position}=mesh.geometry.attributes;
      assert.equal(wear.count,position.count);
      const positions=new Map(),rest=wear.array.slice();
      for(let i=0;i<position.count;i++){
        const key=[position.getX(i),position.getY(i),position.getZ(i)]
          .map(x=>Math.round(x*1e6)).join(':');
        const value=[wear.getX(i),wear.getY(i),wear.getZ(i)];
        if(positions.has(key)){assert.deepEqual(value,positions.get(key));joined++;}
        else positions.set(key,value);
        const [ambient,sheen,tension]=value;
        assert(sheen>0&&sheen<1.3);
        min=Math.min(min,ambient,ambient+tension);
        max=Math.max(max,ambient,ambient+tension);
      }
      for(let i=0;i<36;i++)arm.bend(i/60,i/36,0,i/36);
      assert.deepEqual(wear.array,rest);
      assert.equal(wear.version,0);
    }
  }
  t.diagnostic(JSON.stringify({joined,min,max}));
  assert(joined>1000&&min>.70&&max<1.28);
});
