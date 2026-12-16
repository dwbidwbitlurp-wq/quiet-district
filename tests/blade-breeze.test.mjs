import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {makeBlades} from '../dist/atmosphere/blades.js';

const brush={uniform:{value:new T.Vector4()}};
function make(mobile=false,software=false){
  const parent=new T.Group();
  const ctx={THREE:T,mobile,software,mode:'play',settings:{motion:true},renderer:{isWebGLRenderer:!software,software},
    player:{x:4,z:28,amplitude:.45,walkCycle:.22},camera:new T.PerspectiveCamera()};
  const blades=makeBlades(ctx,parent,null,brush);
  return {ctx,blades,mat:parent.children[0]?.material};
}
function code(material){
  const shader={vertexShader:'#include <begin_vertex>',fragmentShader:'#include <normal_fragment_begin>',uniforms:{}};
  material.onBeforeCompile(shader);
  return shader;
}

test('near-blade breeze compiles only for desktop high, with unchanged low and touch stage',()=>{
  const desktop=make(),touch=make(true),canvas=make(false,true);
  assert.equal(canvas.blades,null);
  for(const q of ['low','medium','high','medium','low']){
    const version=desktop.mat.version,key=desktop.mat.customProgramCacheKey();
    desktop.blades.setQuality(q);touch.blades.setQuality(q);
    assert.equal(touch.mat.customProgramCacheKey(),'quiet-blades-3');
    assert.doesNotMatch(code(touch.mat).vertexShader,/bendWeight|crosswind/);
    const high=q==='high';
    const current=desktop.mat.customProgramCacheKey();
    assert.equal(current,high?'quiet-blades-5':'quiet-blades-4');
    assert.equal(desktop.mat.version-version,Number(current!==key));
    const shader=code(desktop.mat);
    if(high){
      assert.match(shader.vertexShader,/bendWeight=smoothstep\(\.04,\.40,bladeTime\)\*\(1\.-smoothstep\(2\.6,4\.72,distanceXZ\)\)/);
      assert.match(shader.vertexShader,/\*smoothstep\(\.012,\.28,position\.y\)/);
      assert.match(shader.vertexShader,/instanceColor\.b<\.94\*instanceColor\.g/);
      assert.match(shader.vertexShader,/breeze=\(wind\*gust\+.*\)\*position\.y\*position\.y/);
    }else assert.doesNotMatch(shader.vertexShader,/bendWeight|crosswind/);
    assert.ok(shader.uniforms.bladeContact,'existing sole still shares this material');
    assert.equal(shader.uniforms.brushTrail,brush.uniform);
  }
  desktop.blades.dispose();touch.blades.dispose();
});

test('the existing sole pulse remains independent of the breeze presentation',()=>{
  const {ctx,blades,mat}=make();blades.setQuality('high');
  const {bladeTime,bladeContact}=code(mat).uniforms;
  const camera={x:ctx.player.x,z:ctx.player.z};
  blades.update(.84,camera);
  assert.deepEqual(bladeContact.value.toArray(),[0,0,0,0]);
  assert.equal(bladeTime.value,.84);
  ctx.grassSole(4.10,28,false);
  blades.update(.856,camera);
  assert.ok(bladeContact.value.z>0);
  assert.equal(bladeTime.value,.856);
  ctx.mode='photo';blades.update(.856,camera);
  assert.deepEqual(bladeContact.value.toArray(),[0,0,0,0]);
  assert.equal(bladeTime.value,.856,'photo hold cannot advance the breeze');
  blades.dispose();assert.equal(ctx.grassSole,undefined);
});
