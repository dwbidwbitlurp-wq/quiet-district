import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createLens} from '../dist/engine/lens.js';
import {prepareView} from '../dist/engine/graphics.js';
import {defaultSettings} from '../dist/engine/story.js';

// The real Three materials, targets, camera and atmospheric uniforms. Only
// the GL calls are replaced here; offscreen GL tests exercise shader code.
function makeOptics(enabled=true) {
  const size=new THREE.Vector2(468,1012);
  const scene=new THREE.Scene();
  scene.fog=new THREE.FogExp2(0xdddddd,.01675);
  const camera=new THREE.PerspectiveCamera(83,size.x/size.y,.045,580);
  camera.position.set(0,1.64,33.35);
  const checks=[],calls=[],destroys=[];
  const observed=new Set();
  let active=null,breakPass=0;
  const renderer={
    isWebGLRenderer:true,autoClear:true,extensions:{has:name=>enabled&&name==='EXT_color_buffer_float'},
    info:{reset(){}},toneMappingExposure:1.15,
    getContext:()=>({FRAMEBUFFER:3,FRAMEBUFFER_COMPLETE:1,
      checkFramebufferStatus(){
        checks.push(active);
        return 1;
      }
    }),
    getDrawingBufferSize:s=>s.copy(size),
    setRenderTarget(t){
      active=t;
      if(t&&!observed.has(t)){
        observed.add(t);
        t.addEventListener('dispose',()=>destroys.push(t));
      }
    },
    render(src,cam) {
      calls.push({scene:src===scene,camera:cam,target:active,density:scene.fog?.density,
        clear:this.autoClear,alpha:src.children[0]?.material?.uniforms?.strength?.value.w,
        blend:src.children[0]?.material?.blending,offset:cam.projectionMatrix.elements.slice(8,10),
        exposure:this.toneMappingExposure,material:src.children[0]?.material});
      if(breakPass===calls.length)throw Error('interrupted draw');
    }
  };
  const ctx={THREE,renderer,camera,scene,quality:'medium',settings:defaultSettings(true)};
  const lens=createLens(ctx);
  return {ctx,lens,checks,calls,destroys,size,observed,
    get target(){return active;},failAt:n=>{breakPass=n;}};
}

test('balanced optics use only one render target and one fullscreen draw, with reversible fog',()=>{
  const rig=makeOptics();
  const {lens,ctx,calls,checks,observed,size}=rig;
  const density=ctx.scene.fog.density;
  lens.render();
  assert.ok(lens.active);
  assert.equal(checks.length,1);
  assert.equal(calls.length,2);
  assert.equal(observed.size,1);
  assert.ok(calls[0].scene&&calls[0].target.depthTexture);
  assert.equal(calls[0].target.width,468);assert.equal(calls[0].target.height,1012);
  assert.ok(calls[0].density<density);
  assert.equal(calls[1].density,density);assert.equal(calls[1].target,null);
  assert.equal(calls[1].material.defines.LIGHTWEIGHT,1);
  assert.equal(ctx.scene.fog.density,density);
  lens.render();assert.equal(checks.length,1);
  size.set(1012,468);lens.render();assert.equal(checks.length,2);
  const pixel=calls.at(-1).material.uniforms.pixel.value;
  assert.equal(pixel.x,1/1012);assert.equal(pixel.y,1/468);
  lens.dispose();assert.equal(lens.active,false);
});

test('balanced to high to low releases depth and bloom targets on each transition',()=>{
  const {ctx,lens,calls,destroys,observed}=makeOptics();
  lens.render();
  const first=calls[0].target;
  ctx.quality='high';calls.length=0;
  lens.render();
  assert.equal(calls.length,5);assert.equal(observed.size,4);
  assert.ok(destroys.includes(first));
  assert.equal(calls[1].target.width,117);assert.equal(calls[1].target.height,253);
  assert.equal(calls.at(-1).target,null);
  ctx.quality='low';calls.length=0;
  lens.render();assert.equal(calls.length,1);
  assert.equal(calls[0].target,null);assert.equal(lens.active,false);
  assert.equal(new Set(destroys).size,observed.size);
  ctx.quality='medium';ctx.settings.lens=false;
  lens.render();assert.equal(lens.active,false);
  ctx.settings.lens=true;
  lens.render();assert.ok(lens.active);lens.dispose();
  assert.equal(new Set(destroys).size,observed.size);
});

test('warmed optics survive preset switches but never pin a retired image or depth buffer',()=>{
  const {ctx,lens,calls,destroys,observed}=makeOptics();
  const compiled=new Set();
  const disposed=new Set();
  function frame(q,length){
    ctx.quality=q;calls.length=0;
    lens.render();
    assert.equal(calls.length,length);
    for(const {material} of calls)if(material&&!compiled.has(material)){
      compiled.add(material);material.addEventListener('dispose',()=>disposed.add(material));
    }
    return calls.at(-1).material;
  }
  const compact=frame('medium',2);
  assert.ok(compact.uniforms.depthImage.value);
  const full=frame('high',5);
  assert.ok(full.uniforms.glow.value);
  assert.equal(compact.uniforms.image.value,null);
  assert.equal(compact.uniforms.depthImage.value,null);
  frame('low',1);
  assert.equal(full.uniforms.image.value,null);
  assert.equal(full.uniforms.depthImage.value,null);
  assert.equal(full.uniforms.glow.value,null);
  assert.equal(disposed.size,0);
  assert.equal(frame('medium',2),compact);
  assert.equal(frame('high',5),full);
  assert.equal(compiled.size,4);
  lens.dispose();
  assert.equal(disposed.size,4);
  assert.deepEqual(new Set(destroys),observed);
});

test('a thrown source draw restores fog and retries directly without any retained target',()=>{
  const rig=makeOptics();
  const {ctx,lens,calls,observed,destroys}=rig;
  const density=ctx.scene.fog.density,exposure=ctx.renderer.toneMappingExposure;
  rig.failAt(1);
  const warn=console.warn;
  try { console.warn=()=>{};lens.render(); } finally {console.warn=warn;}
  assert.equal(rig.target,null);
  assert.equal(lens.active,false);assert.equal(lens.supported,false);
  assert.equal(calls.length,2);
  assert.equal(calls[1].target,null);assert.equal(calls[1].density,density);
  assert.equal(ctx.scene.fog.density,density);
  assert.equal(ctx.renderer.toneMappingExposure,exposure);
  assert.equal(new Set(destroys).size,observed.size);
  lens.render();assert.equal(calls.length,3);
});

test('the direct path preserves configured exposure through every room and an interrupted frame',()=>{
  const rig=makeOptics(false);
  const {ctx,lens,calls}=rig;
  const settings=defaultSettings(true);
  for(const [x,z] of [[0,33],[-14,-9],[12,-12],[-12,-23],[5,-38],[-14,-45]]){
    ctx.camera.position.set(x,1.64,z);lens.render();
    assert.equal(ctx.renderer.toneMappingExposure,1.15);
    assert.ok(calls.at(-1).exposure>.8&&calls.at(-1).exposure<2.1);
  }
  rig.failAt(calls.length+1);
  assert.throws(()=>lens.render(),/interrupted/);
  assert.equal(ctx.renderer.toneMappingExposure,1.15);
  assert.deepEqual(ctx.settings,settings);
});

test('final camera view updates rooms and sky including on a frozen photo',()=>{
  const order=[];
  const ctx={elapsed:45.7,
    street:{visibility(){order.push('outside');}},interiors:{visibility(){order.push('rooms');}},giraffe:{visibility(){order.push('animal');}},
    air:{update(t,dt){order.push([t,dt]);}},renderer:{info:{reset(){order.push('clear');}}}
  };
  prepareView(ctx);prepareView(ctx,.03);
  assert.deepEqual(order,['outside','rooms','animal',[45.7,0],'clear','outside','rooms','animal',[45.7,.03],'clear']);
});

test('mist is thinned only while facing the clearing and adds back exactly the missing far density',()=>{
  const rig=makeOptics();
  const {ctx,lens,calls}=rig;
  ctx.camera.position.set(4,1.64,-36);
  ctx.air={mist:1};
  ctx.scene.fog.density=.038;
  lens.render();
  const front=calls[0].density;
  const optical=calls[1].material.uniforms.optical.value.clone();
  assert.ok(optical.w>0);
  assert.equal(ctx.scene.fog.density,.038);
  ctx.air.mist=0;lens.render();
  const back=calls[2].density;
  assert.ok(front<back&&front>back*.65);
  assert.ok(Math.abs((front*front+optical.w)-back*back)<1e-10);
  assert.equal(calls[3].material.uniforms.optical.value.w,0);
  ctx.scene.fog=null;lens.render();assert.equal(lens.active,true);
  lens.dispose();
});

test('phone output skips unnecessary default multisample attachments',async()=>{
  const {graphicsOptions}=await import('../dist/engine/graphics.js');
  const mobile=graphicsOptions(true),desktop=graphicsOptions(false);
  assert.equal(mobile.antialias,false);assert.equal(desktop.antialias,true);
  assert.equal(mobile.preserveDrawingBuffer,false);assert.equal(mobile.depth,true);
  assert.deepEqual({...desktop,antialias:false},mobile);
});

test('the high shutter averages four balanced exposures using only the ordinary buffers',()=>{
  const rig=makeOptics(),{ctx,lens,calls,observed}=rig;
  ctx.quality='high';ctx.mode='photo';ctx.fps=48;
  ctx.camera.setViewOffset(640,960,14,24,532,924);
  const old=ctx.camera.projectionMatrix.clone(),inv=ctx.camera.projectionMatrixInverse.clone();
  lens.render();
  assert.equal(calls.length,5);assert.equal(observed.size,3);
  calls.length=0;
  lens.render(true);
  assert.equal(calls.length,20);
  assert.equal(observed.size,3);
  const views=calls.filter(c=>c.scene);
  const plates=calls.filter(c=>c.target===null);
  assert.deepEqual(plates.map(p=>p.alpha),[1,.5,1/3,.25]);
  assert.deepEqual(plates.map(p=>p.clear),[true,false,false,false]);
  assert.ok(plates.slice(1).every(p=>p.blend===THREE.CustomBlending));
  assert.equal(new Set(views.map(v=>v.offset.join(','))).size,4);
  for(const k of [0,1]) {
    const average=views.reduce((a,v)=>a+v.offset[k],0)/4;
    assert.ok(Math.abs(average-old.elements[8+k])<1e-12);
  }
  assert.ok(ctx.camera.projectionMatrix.equals(old));
  assert.ok(ctx.camera.projectionMatrixInverse.equals(inv));
  assert.equal(ctx.renderer.autoClear,true);
  calls.length=0;
  lens.render();assert.equal(calls.length,5);
  assert.equal(calls.at(-1).alpha,1);assert.equal(calls.at(-1).clear,true);
  assert.equal(rig.target,null);
});
test('software, economical, low FPS, ordinary previews and non-photo scenes do not supersample',()=>{
  for(const [quality,mode,battery,fps,n] of [
    ['high','play',false,55,5],['high','photo',true,60,5],
    ['high','photo',false,12,5],['medium','photo',false,46,2],['low','photo',false,60,1]
  ]){
    const {ctx,lens,calls}=makeOptics();
    Object.assign(ctx,{mode,quality,fps});ctx.settings.battery=battery;
    lens.render(true);assert.equal(calls.length,n);
  }
  const {ctx,calls}=makeOptics();ctx.software=true;ctx.mode='photo';ctx.quality='high';
  createLens(ctx).render(true);assert.equal(calls.length,1);
});
test('an interrupted photograph restores projection, fog and clearing before the fallback render',()=>{
  const rig=makeOptics(),{ctx,lens,calls}=rig;
  ctx.quality='high';ctx.mode='photo';
  const old=ctx.camera.projectionMatrix.clone(),inv=ctx.camera.projectionMatrixInverse.clone();
  const fog=ctx.scene.fog.density,warn=console.warn;
  rig.failAt(10);
  try{console.warn=()=>{};lens.render(true);}finally{console.warn=warn;}
  assert.equal(lens.active,false);
  assert.equal(rig.target,null);
  assert.equal(calls.length,11);
  assert.ok(calls.at(-1).scene&&calls.at(-1).clear);
  assert.ok(ctx.camera.projectionMatrix.equals(old));
  assert.ok(ctx.camera.projectionMatrixInverse.equals(inv));
  assert.equal(ctx.scene.fog.density,fog);
  assert.equal(ctx.renderer.autoClear,true);
});

test('doorway exposure tracks orientation without reading a stale camera matrix',()=>{
  const {ctx,lens,calls}=makeOptics();
  const turn=(x,z,yaw,pitch=0)=>{
    ctx.camera.position.set(x,1.64,z);
    ctx.camera.rotation.set(pitch,yaw,0,'YXZ');
    // No updateMatrixWorld: pre-render balance runs before Three updates it.
    lens.render();
    const out=calls.at(-1).material.uniforms;
    const values=[...out.accent.value.toArray(),...out.region.value.toArray()];
    calls.length=0;
    assert.ok(values.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
    return values;
  };
  const alley=turn(-12.06,-3.96,.49673,.11088);
  assert.ok(alley[0]>.98&&alley[1]===0);
  assert.equal(turn(-12.06,-3.96,Math.PI)[0],0);
  assert.equal(turn(-12.06,-3.96,0,Math.PI*.49)[0],0);
  const chapel=turn(6.9,-10.53,-1.13377,.04296);
  assert.ok(chapel[1]>.95&&chapel[0]===0);
  assert.ok(turn(6.9,-10.53,Math.PI/2)[1]<.5);
  for(const [x,z] of [[0,32],[-3,-7],[-13,-28],[5,-38],[21,-16]]){
    assert.deepEqual(turn(x,z,0),turn(x,z,Math.PI));
  }
  for(const [x,z] of [[-12.06,-3.96],[6.9,-10.53]]){
    let previous=turn(x,z,0);
    for(let i=1;i<=360;i++){
      const values=turn(x,z,Math.PI*i/180);
      assert.ok(values.every((v,k)=>Math.abs(v-previous[k])<.045));
      previous=values;
    }
  }
  lens.dispose();
});

test('high uses the same glow buffers across thresholds and only veils an actual opening',()=>{
  const {ctx,lens,calls,observed}=makeOptics();
  ctx.quality='high';ctx.air={mist:0};
  function glow(x,z,mist=0) {
    ctx.air.mist=mist;
    ctx.camera.position.set(x,1.64,z);
    lens.render();
    assert.equal(calls.length,5);
    assert.equal(observed.size,3);
    const range=calls[1].material.uniforms.kneeRange.value.clone();
    const accent=calls[4].material.uniforms.accent.value;
    assert.equal(accent.w,mist);
    assert.ok(range.x>0&&range.x<range.y);
    calls.length=0;
    return range.x;
  }
  const cloudy=glow(0,32);
  assert.equal(cloudy,glow(4,-37,0));
  assert.ok(glow(-12,-4)<cloudy);
  const half=glow(4,-37,.5);
  assert.ok(glow(4,-37,1)<half&&half<cloudy);
  assert.equal(glow(0,32),cloudy);
  lens.dispose();
});
