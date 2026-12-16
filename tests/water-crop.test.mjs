import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {fieldViews,placeField} from '../giraffe-source/fieldbook.mjs';
import {Walker} from '../dist/engine/physics.js';
import {water} from '../dist/street/terrain.js';
import {reflectionBounds} from '../dist/street/reflection.js';

test('a cropped mirror rejects only offscreen water, not doorways or wide views',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,1,.045,580),root=new T.Group();
  scene.add(root);
  let count=0,target=null;
  const renderer={isWebGLRenderer:true,render(){count++;},
    getContext:()=>({FRAMEBUFFER:1,FRAMEBUFFER_COMPLETE:2,checkFramebufferStatus:()=>2}),
    getRenderTarget:()=>target,setRenderTarget:t=>{target=t;}};
  const ctx={scene,camera,renderer,updates:[],settings:{motion:false},quality:'high',mode:'photo',
    groundHeight:()=>0,spawn:{x:0,z:32},bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},colliders:[]};
  ctx.player=new Walker(ctx);
  // Build real shore contours while omitting the heavy mesh buffers.
  const texture=new T.Texture(),mats=new Map([['asphalt',new T.MeshStandardMaterial()],
    ['soil',new T.MeshStandardMaterial()]]);
  const b={ctx,T,root,mats,section:(name,fn)=>fn(),at(){},floor(){},face(){},
    texture:()=>texture,material:name=>mats.get(name)};
  const ground=()=>({c:0x777777,shade:1});
  water(b,{road:ground,soil:ground});
  function check(name,expected,aspect=1){
    const pose=fieldViews[name];
    camera.fov=pose.fov;camera.aspect=aspect;camera.updateProjectionMatrix();placeField(ctx,pose);
    const vp=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    assert.ok(reflectionBounds(vp,camera.position,{}),name+' padded broad phase');
    const before=count;
    root.updateWater();
    assert.equal(count-before,expected,name+' at '+aspect);
  }
  check('street',1);check('canopy',0);check('windows',1);
  check('water',1);check('alley',1);check('fan',0);
  check('canopy',1,16/9);check('fan',1,16/9);
  root.disposeWater();
  mats.forEach(m=>m.dispose());texture.dispose();
});
