import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {reflectionBounds,reflectedCamera,makeReflection} from '../dist/street/reflection.js';
import {windField,windTexture,readWind,AUX_PROBES} from '../dist/street/water-field.js';
import {prepareWater} from '../dist/street/water-shader.js';
import {PUDDLES} from '../dist/street/layout.js';

function eye(){
  const view=new T.PerspectiveCamera(64,16/9,.045,540);
  view.position.set(.03,1.64,32);
  view.lookAt(-.52,.04,28);
  view.updateMatrixWorld(true);
  return view;
}
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
const viewProjection=view=>new T.Matrix4().multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);

test('the reflected projection clips the submerged world and keeps points on the water fixed',()=>{
  const camera=eye(),mirror=eye(),area={};
  for(const [x,y,z,roll,aspect,pond] of [
    [.03,1.64,32,.042,16/9,false],[-.35,1.05,29.3,-.08,9/16,false],
    [-23.25,1.4,-49.88,.086,1.3,true],[-16.61,1.64,-45.99,0,1.2,true]
  ]){
    const target=new T.Vector3(...(pond?(x< -20?[-25.2,.012,-49.5]:[-14.99,.012,-47.17]):[-.58,.018,28.32]));
    camera.position.set(x,y,z);
    camera.lookAt(target);camera.rotateZ(roll);camera.aspect=aspect;
    camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
    assert.ok(reflectionBounds(viewProjection(camera),camera.position,area));
    assert.equal(area.height,target.y);
    assert.ok(reflectedCamera(camera,mirror,area,new T.Vector4(),new T.Vector4()));
    close(mirror.position.y,2*target.y-y);
    for(const delta of [-.08,.12,.19]){
      const world=target.clone().add(new T.Vector3(delta,0,-delta*.42));
      const projected=world.clone().project(camera),sample=world.clone().project(mirror);
      close(sample.x,(projected.x-area.x)/area.sx);
      close(sample.y,(-projected.y-area.y)/area.sy);
      world.y+=.12;
      assert.ok(world.clone().project(mirror).z> -1);
      world.y-=.24;
      assert.ok(world.clone().project(mirror).z< -1);
    }
  }
  camera.position.set(1,1.64,37);camera.lookAt(0,8,50);camera.updateMatrixWorld(true);
  assert.equal(reflectionBounds(viewProjection(camera),camera.position,{}),false);
});

test('both slope bands tile in world space, carry no mean tilt and wrap time seamlessly',()=>{
  const field=windField();
  assert.strictEqual(windField(),field);
  const texture=windTexture(T);
  assert.equal(texture.image.data,field);
  assert.equal(texture.image.width,128);
  assert.equal(texture.wrapS,T.RepeatWrapping);
  assert.equal(texture.wrapT,T.RepeatWrapping);
  assert.equal(texture.generateMipmaps,true);
  for(let band=0;band<4;band++){
    let mean=0,energy=0;
    for(let i=band;i<field.length;i+=4){mean+=field[i];energy+=(field[i]-127.5)**2;}
    close(mean*4/field.length,127.5,.4);
    assert.ok(energy*4/field.length>350);
  }
  const a=new Float64Array(4),b=new Float64Array(4);
  readWind(a,-24.647,5.88,0,1);readWind(b,-24.647,5.88,1,1);
  a.forEach((v,i)=>close(v,b[i]));
  readWind(b,-24.647,5.88,.27,0);
  assert.ok(Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])>.001);
  assert.deepEqual(Array.from(b.subarray(2)),[0,0]);
  assert.deepEqual(AUX_PROBES.map(p=>p.row),[PUDDLES.length-1,8]);
  texture.dispose();
});

function fixture(overrides={}){
  const scene=new T.Scene(),camera=eye(),root=new T.Group();
  scene.add(root);
  const mats=new Map();
  function add(name){
    const mat=new T.MeshBasicMaterial();
    const m=new T.Mesh(new T.BoxGeometry(1,1,1),mat);
    m.userData.street=true;m.geometry.computeBoundingBox();m.geometry.setDrawRange(6,12);
    m.visible=name!=='tower';root.add(m);mats.set(name,mat);
    return m;
  }
  const tower=add('tower'),water=add('pond');
  const motes=new T.Points();scene.add(motes);
  const seen=[],prior=new T.WebGLRenderTarget(1,1);
  const gl={FRAMEBUFFER:1,FRAMEBUFFER_COMPLETE:2,checkFramebufferStatus:()=>2};
  const renderer={
    isWebGLRenderer:true,shadowMap:{autoUpdate:true,needsUpdate:true},
    getContext:()=>gl,domElement:new T.EventDispatcher(),
    current:prior,setRenderTarget(target){this.current=target;},
    getRenderTarget(){return this.current;},
    render(world,view){
      assert.equal(world,scene);
      assert.notEqual(view,camera);
      assert.equal(water.visible,false);
      assert.equal(motes.visible,false);
      assert.equal(tower.visible,true);
      assert.equal(tower.geometry.drawRange.start,0);
      assert.deepEqual(this.shadowMap,{autoUpdate:false,needsUpdate:false});
      seen.push(this.current);
    }
  };
  root.reflectionVisibility=mirror=>{
    assert.notEqual(mirror,camera);
    for(const m of root.children){
      m.visible=true;m.geometry.setDrawRange(0,m.geometry.index.count);
    }
  };
  const ctx={renderer,camera,scene,settings:{motion:true,battery:false},elapsed:1,fps:60,
    quality:'high',mode:'play',air:{sun:{shadow:{needsUpdate:false}}},onQuality:[],...overrides};
  const layer=makeReflection({ctx,T,root,mats});
  const restored=()=>{
    assert.equal(renderer.current,prior);
    assert.equal(tower.visible,false);
    assert.equal(water.visible,true);
    assert.equal(motes.visible,true);
    for(const m of [tower,water])assert.deepEqual(m.geometry.drawRange,{start:6,count:12});
    assert.deepEqual(renderer.shadowMap,{autoUpdate:true,needsUpdate:true});
    assert.equal(ctx.air.sun.shadow.needsUpdate,false);
  };
  return {ctx,root,layer,seen,restored,renderer,gl};
}

test('one cropped render per update interval, reused across small movements and stationary photos',()=>{
  const {ctx,root,layer,seen,restored}=fixture();
  root.updateWater();restored();
  assert.equal(layer.amount.value,1);
  assert.equal(seen.length,1);
  assert.equal(seen[0].width,576);
  assert.equal(seen[0].height,288);
  ctx.elapsed=1.04;ctx.camera.position.x+=.09;root.updateWater();
  assert.equal(seen.length,1);
  assert.equal(layer.amount.value,1);
  ctx.elapsed=1.12;root.updateWater();restored();
  assert.equal(seen.length,2);
  assert.equal(seen[0],seen[1]);
  ctx.elapsed=1.29;root.updateWater();assert.equal(seen.length,2);
  ctx.elapsed=1.51;root.updateWater();assert.equal(seen.length,3);
  ctx.settings.motion=false;ctx.elapsed=7;root.updateWater();assert.equal(seen.length,3);
  ctx.mode='photo';root.updateWater();restored();
  assert.equal(seen.length,4);assert.equal(seen[3].width,864);assert.equal(seen[3].height,512);
  ctx.elapsed=70;root.updateWater();assert.equal(seen.length,4);
  ctx.camera.rotateY(.01);root.updateWater();assert.equal(seen.length,5);
  root.disposeWater();
  assert.equal(layer.map.value,null);
});

test('mobile, low quality, low frame rate, battery and sun refresh retain the cheap probes',()=>{
  for(const option of [{mobile:true},{software:true}]){
    const {root,layer}=fixture(option);
    assert.equal(layer.amount.value,0);
    assert.equal(root.updateWater,undefined);
  }
  const {ctx,root,layer,seen,renderer}=fixture();
  ctx.quality='medium';root.updateWater();ctx.quality='high';
  ctx.air.sun.shadow.needsUpdate=true;root.updateWater();ctx.air.sun.shadow.needsUpdate=false;
  for(const fps of [22,30,39]){ctx.fps=fps;root.updateWater();}
  assert.equal(seen.length,0);
  ctx.fps=48;root.updateWater();
  assert.equal(seen.length,1);
  let disposals=0;
  seen[0].addEventListener('dispose',()=>disposals++);
  ctx.settings.battery=true;root.updateWater();
  assert.equal(disposals,1);assert.equal(layer.map.value,null);
  ctx.settings.battery=false;root.updateWater();
  assert.equal(seen.length,2);
  renderer.domElement.dispatchEvent({type:'webglcontextlost'});
  assert.equal(layer.map.value,null);
  root.updateWater();assert.equal(seen.length,3);
  ctx.onQuality.forEach(fn=>fn('low'));
  assert.equal(layer.map.value,null);
  root.disposeWater();
});

test('a failed target, visibility pass or render leaves the live eye and sun cache untouched',t=>{
  const warn=t.mock.method(console,'warn',()=>{});
  for(const fault of ['framebuffer','visibility','render']){
    const {root,layer,restored,gl,renderer}=fixture();
    if(fault==='framebuffer')gl.checkFramebufferStatus=()=>3;
    if(fault==='visibility'){
      const trim=root.reflectionVisibility;
      root.reflectionVisibility=view=>{trim(view);throw Error('visibility');};
    }
    if(fault==='render')renderer.render=()=>{throw Error('render');};
    root.updateWater();restored();
    root.updateWater();restored();
    assert.equal(layer.map.value,null);assert.equal(layer.amount.value,0);
    root.disposeWater();
  }
  assert.equal(warn.mock.callCount(),3);
});

test('both water shaders follow the live camera-space shoulder axis without a world tick',()=>{
  const flashlight={visible:false,axis:new T.Vector3(0,0,1)};
  const ctx={software:true,flashlight,updates:[]},mats=new Map(),sample=new T.Texture();
  prepareWater({T,ctx,mats,root:{},texture:()=>sample},{waves:[],time:{value:0},active:{value:0}});
  for(const name of ['puddle','pond']){
    const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>'};
    const material=mats.get(name);
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.streetLamp.value,0);
    flashlight.visible=true;
    flashlight.axis.set(.032,-.025,1).normalize();
    assert.equal(shader.uniforms.streetLamp.value,1);
    assert.strictEqual(shader.uniforms.streetAxis.value,flashlight.axis);
    assert.match(shader.fragmentShader,/-dot\(.*eyeRay.*streetAxis\)/);
    flashlight.axis.set(0,0,1);flashlight.visible=false;
    assert.equal(shader.uniforms.streetLamp.value,0);
    material.dispose();
  }
  sample.dispose();
});

test('throttling fades the last projection with no new draws and frees the held target',()=>{
  const {ctx,root,layer,seen,restored}=fixture();
  root.updateWater();
  let disposed=0;
  seen[0].addEventListener('dispose',()=>disposed++);
  const at=(t,fps)=>{
    ctx.elapsed=t;ctx.fps=fps;
    root.updateWater();restored();
    return layer.amount.value;
  };
  assert.equal(at(1.05,25),1);
  const a=at(1.10,25),b=at(1.15,30),c=at(1.20,37);
  assert.ok(a<1&&a>b&&b>c&&c>0);
  assert.equal(at(1.25,43),0);
  assert.equal(disposed,1);assert.equal(seen.length,1);
  assert.equal(layer.map.value,null);
  assert.equal(at(1.30,44),0);
  const d=at(1.36,49),e=at(1.43,54);
  assert.ok(d>0&&d<e&&e<1);
  assert.equal(at(1.52,60),1);
  assert.equal(seen.length,2);
  assert.notEqual(seen[0],seen[1]);
  root.disposeWater();
});

test('a stale hold never bleeds into a new lens, light, mode or reduced-motion view',()=>{
  for(const change of [
    ctx=>{ctx.camera.position.x+=1;},ctx=>ctx.camera.rotateY(.32),
    ctx=>{ctx.camera.fov=52;ctx.camera.updateProjectionMatrix();},
    ctx=>{ctx.flashlight={visible:true};},ctx=>{ctx.air.sun.shadow.needsUpdate=true;},
    ctx=>{ctx.mode='pause';},ctx=>{ctx.settings.motion=false;},ctx=>{ctx.elapsed=-1;}
  ]){
    const {ctx,root,layer,seen}=fixture();
    root.updateWater();ctx.elapsed=1.04;ctx.fps=23;root.updateWater();
    ctx.elapsed=1.08;change(ctx);root.updateWater();
    assert.equal(layer.amount.value,0,change.toString());
    assert.equal(layer.map.value,null);
    assert.equal(seen.length,1);root.disposeWater();
  }
  const {ctx,root,layer,seen}=fixture();
  root.updateWater();ctx.elapsed=1.03;ctx.fps=24;root.updateWater();
  ctx.elapsed=1.10;root.updateWater();assert.ok(layer.amount.value<1);
  ctx.mode='photo';root.updateWater();
  assert.equal(layer.amount.value,1);
  assert.equal(seen.length,2);assert.equal(seen[1].width,864);
  ctx.mode='play';root.updateWater();
  assert.equal(layer.amount.value,0);assert.equal(layer.map.value,null);
  root.disposeWater();
});

test('only translated cached frames use a near-object hit for reprojection',()=>{
  const {ctx,root,layer,seen}=fixture();
  root.updateWater();
  assert.equal(layer.drift.value,0);
  ctx.elapsed+=.021;
  ctx.camera.rotateY(.015);
  root.updateWater();
  assert.equal(layer.drift.value,0);
  ctx.elapsed+=.041;
  ctx.camera.position.x+=.22;
  root.updateWater();
  assert.equal(seen.length,1);
  assert.equal(layer.drift.value,1);
  ctx.elapsed+=.122;root.updateWater();
  assert.equal(layer.drift.value,0);
  assert.equal(seen.length,2);
  ctx.mode='photo';ctx.camera.position.x+=.15;
  root.updateWater();assert.equal(layer.drift.value,0);
  root.disposeWater();assert.equal(layer.drift.value,0);
});
