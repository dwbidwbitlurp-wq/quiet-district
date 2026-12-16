import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SKY_NOISE_SIZE,makeSkyNoise,makeCloudSampler,sampleOvercast,linearByte,SUN_UNIT} from '../dist/atmosphere/weather.js';
import {canopyShelter,gladeOpening,gladeSunbelt,gladeBladeShoulder,parkAirWindow,parkDryRelief,localVeil,viewVolume,vaporOpacity,VAPOR_DISPLAY} from '../dist/atmosphere/volume.js';

test('glade backlight accumulates behind the subject and fades in real space',()=>{
  const eye=[7.085,1.06,-36.95];
  const sample=(x,y,z)=>gladeOpening(...eye,x,y,z);
  assert.equal(sample(6,3,-40),0);
  assert.equal(sample(6,5,-48.9),0,'never washes the animal at the opening');
  assert.equal(sample(6,3,-36),0);
  assert.ok(sample(5,5,-58)>.43,'midground behind the head keeps silver light');
  assert.equal(sample(-4,5,-58),0,'lateral treeline is outside the opening');
  assert.equal(sample(6,18,-58),0,'does not reach sky or high roofs');
  assert.ok(sample(5,5,-51)<sample(5,5,-58),'entrance feathers monotonically');
  assert.ok(Math.abs(sample(5,5,-49.45-1e-4)-sample(5,5,-49.45+1e-4))<1e-8);
  assert.equal(gladeOpening(0,2,-51,5,4,-72),0,'cannot sit behind a viewer already beyond it');
});

test('glade sunlight catches a small blade-height belt, not the roots or the animal',()=>{
  assert.ok(gladeSunbelt(5.48,.78,-42)>.35);
  for(const [x,y,z] of [[5.48,.1,-42],[5.48,1.8,-42],[5.48,.78,-48],[1,.78,-42],[5.48,.78,-38]])
    assert.equal(gladeSunbelt(x,y,z),0);
});

test('soft grass shoulder leaves roots, giraffe and overstory out of the extra light',()=>{
  const v=gladeBladeShoulder;
  assert.ok(v(6.14,1.12,-40.09)>.48);
  assert.ok(v(5.52,1.12,-40.13)>.15,'spread to the left of the original near opening');
  for(const p of [[6.14,.28,-40.09],[6.14,1.64,-40.09],[7.64,1.12,-40.09],
    [.84,1.12,-40.09],[6.14,1.12,-43.1],[6.14,1.12,-37.4],[5.79,1.12,-46.5]])
    assert.equal(v(...p),0,p.join(','));
  for(let i=0;i<200;i++){
    const x=5.1+i*.01,a=v(x,1.14,-40.15),b=v(x+.01,1.14,-40.15);
    assert.ok(a>=0&&a<.92&&Math.abs(a-b)<.023,'continuous low light at '+x);
  }
});

test('pond lateral relief is visible from its bank but excludes water, skyline and other views',()=>{
  assert.ok(parkAirWindow(-5.116,-42.006)>.85);
  for(const [x,z] of [[0,32],[7.085,-36.95],[-12.17,-25.5],[-17.579,-25.797]])
    assert.equal(parkAirWindow(x,z),0);
  assert.ok(parkDryRelief(4,3,-61)>.75);
  for(const [x,y,z] of [[4,.3,-61],[4,10,-61],[-5,3,-61],[4,3,-44],[4,3,-81]])
    assert.equal(parkDryRelief(x,y,z),0);
});

test('overcast cloud lookup is deterministic, tileable, seam-free and softly directional',()=>{
  const values=makeSkyNoise();
  assert.equal(values.length,SKY_NOISE_SIZE**2);
  assert.deepEqual(makeSkyNoise(),values);
  assert.ok(new Set(values).size>250);
  const noise=makeCloudSampler(values),rgb=new Float32Array(3);
  assert.equal(noise(3.125,-21.875),noise(3.125+SKY_NOISE_SIZE,-21.875-SKY_NOISE_SIZE));
  assert.ok(Math.abs(noise(15.99999,32.13)-noise(16.00001,32.13))<1e-4);
  const take=(x,y,z,t=0)=>{
    const stratus=sampleOvercast(x,y,z,noise,rgb,t);
    assert.ok(stratus>=0&&stratus<=1);
    assert.ok(rgb.every(v=>Number.isFinite(v)&&v>=0&&v<=1.09));
    return Array.from(rgb,linearByte);
  };
  const top=take(0,1,0),glow=take(...SUN_UNIT);
  assert.ok(glow[0]>top[0]+8&&glow[1]>top[1]+4,'small sun lobe brightens the cloud break');
  const west=take(-.9998,.0200,0),forty=take(-.9998,.0200,0,40);
  assert.ok(west.every(c=>c>=203&&c<=242),'horizon remains in a pale roll-off');
  assert.ok(west.every((v,i)=>Math.abs(v-forty[i])<=7),'wind cannot flash the exposure');
  const a=take(1e-8,.27,.96285),b=take(-1e-8,.27,.96285);
  assert.deepEqual(a,b,'panorama rear seam crosses no visual discontinuity');
});

test('the meadow bank stays beyond the animal; its far, raised skyline is distinct',()=>{
  const eye=[7.09,1.1,-36.95],bands=viewVolume(eye[2]);
  const cast=(x,y,z)=>localVeil(bands,...eye,x,y,z,Math.hypot(x-eye[0],y-eye[1],z-eye[2]));
  assert.equal(cast(7.5,1.8,-39),0,'no filter on near grass');
  assert.equal(cast(5.8,3.8,-47.6),0,'warm animal stays in front of the layer');
  assert.equal(cast(6,1,-29),0,'turning back does not bring the bank with the camera');
  assert.ok(cast(7,3.4,-61)>.23,'far rise catches pale low mist');
  assert.ok(cast(7,16,-61)<cast(7,3.4,-61)*.36,'a cornice is above the bath of fog');
  assert.ok(cast(-29,4.0,-61)<cast(7,3.4,-61)*.59,'the neighboring basin is a separate, shallower layer');
  const deep=cast(6,4.0,-71);
  assert.ok(deep>0&&deep<.79);
  assert.ok(VAPOR_DISPLAY[0]<VAPOR_DISPLAY[1]&&VAPOR_DISPLAY[1]<231);
});

test('mist from the eastern ravine does not erase the opposite park shoreline',()=>{
  const eye=[-5.116,1.64,-42.006],bands=viewVolume(eye[2]);
  const cast=(x,y,z)=>localVeil(bands,...eye,x,y,z,Math.hypot(x-eye[0],y-eye[1],z-eye[2]));
  assert.ok(cast(5.3,4.2,-64.4)<.28,'right spires retain edge contrast above the bank');
  assert.ok(cast(0,2.5,-63)<.12,'the middle row of green trees is not in the ravine');
  assert.ok(cast(-8,2.5,-73)>.10,'the far pond bank keeps its own fine mist');
  assert.ok(cast(12,7,-66)>.27,'the deepest portion of the eastern stream is still visible');
});

test('sky occlusion follows only the established arbor roots and releases toward its tips',()=>{
  const under=canopyShelter(7.7,.06,-38.7);
  assert.ok(under>.7);
  assert.ok(canopyShelter(7.7,.63,-38.7)<under*.65);
  assert.equal(canopyShelter(7.7,1.2,-38.7),0);
  assert.equal(canopyShelter(4.1,.06,-38.7),0,'the brighter opening is unfiltered');
  assert.equal(canopyShelter(7.7,.06,-47.6),0,'the animal can be backlit independently');
  assert.equal(canopyShelter(7.7,.06,-32),0);
});
test('analytic optical depth has a stable, symmetric slanted integration around both boundaries',()=>{
  const bands={street:1,basin:0,ravine:0},a=[1,1.6,20],b=[1,5.2,-17],d=Math.hypot(3.6,37);
  const x=localVeil(bands,...a,...b,d);
  assert.ok(x>.14&&x<.38);
  assert.ok(Math.abs(x-localVeil(bands,...b,...a,d))<1e-8);
  assert.equal(localVeil(bands,24,1.6,12,24,1.6,-7,19),0);
  assert.equal(localVeil(bands,2,18,8,2,25,8,7),0);
  assert.ok(localVeil(bands,2,1.1,8,2,6,8,4.9)>0,'vertical ray within the street volume is finite');
  let prior=0;
  for(let i=0;i<800;i++){
    const z=20-i/20;
    const k=localVeil(bands,...a,1,1.6,z,Math.abs(a[2]-z));
    assert.ok(k>=prior-1e-7&&k-prior<.01);
    prior=k;
  }
  for(const [z,next] of [[-25,-25.1],[-28,-28.1],[-35,-35.1],[-40,-40.1]]){
    assert.ok(Object.entries(viewVolume(z)).every(([k,v])=>Math.abs(v-viewVolume(next)[k])<.018));
  }
  assert.equal(vaporOpacity(0),0);
  assert.ok(vaporOpacity(1)>vaporOpacity(.7));
  assert.ok(vaporOpacity(10)<=.78);
});

test('desktop film coverage is bounded and a failed multisampled buffer does not lose optics',async()=>{
  const T=await import('../dist/vendor/three.module.js');
  const {createLens}=await import('../dist/engine/lens.js');
  function make(fails4=false,mobile=false){
    const source={w:900,h:700,draws:0};
    let active=null,attempts=0;
    const gl={FRAMEBUFFER:3,FRAMEBUFFER_COMPLETE:1,RENDERBUFFER:2,RGBA16F:4,DEPTH_COMPONENT24:5,
      getInternalformatParameter:(target,format)=>target===2&&[4,5].includes(format)?[4,2]:[],
      checkFramebufferStatus(){
        if(active?.samples){attempts++;if(fails4)return 0;}
        return 1;
      }
    };
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,1,.045,580);
    const renderer={isWebGLRenderer:true,extensions:{has:()=>true},autoClear:true,
      getDrawingBufferSize:s=>s.set(source.w,source.h),getContext:()=>gl,
      setRenderTarget:t=>{active=t;},render(){source.draws++;}
    };
    const ctx={THREE:T,scene,camera,renderer,mobile,quality:'high',mode:'photo',settings:{lens:true}};
    return {ctx,source,lens:createLens(ctx),get attempts(){return attempts;},get active(){return active;}};
  }
  const fast=make();fast.lens.render();
  assert.equal(fast.lens.samples,4);
  assert.equal(fast.source.draws,5,'coverage does not redraw the scene');
  fast.source.w=1920;fast.source.h=1080;fast.lens.render();assert.equal(fast.lens.samples,0,'large plate exceeds byte budget');
  fast.source.w=900;fast.source.h=700;fast.ctx.settings.battery=true;fast.lens.render();
  assert.equal(fast.lens.samples,0,'battery never creates multisample attachments');
  fast.ctx.settings.battery=false;fast.lens.render();assert.equal(fast.lens.samples,4);
  fast.ctx.fps=30;fast.lens.render();assert.equal(fast.lens.samples,0,'struggling hardware switches to ordinary resolve');
  fast.ctx.fps=57;fast.lens.render();assert.equal(fast.lens.samples,0,'do not oscillate after the switch');
  fast.lens.dispose();
  const live=make();live.ctx.mode='play';live.lens.render();
  assert.equal(live.lens.samples,0,'live keeps the inexpensive path before establishing headroom');
  live.ctx.fps=55;live.lens.render();assert.equal(live.lens.samples,4);
  live.lens.dispose();
  const rejected=make(true);rejected.lens.render();
  assert.equal(rejected.attempts,1);
  assert.equal(rejected.lens.samples,0);
  assert.equal(rejected.lens.active,true);
  assert.equal(rejected.active,null);
  assert.equal(rejected.source.draws,5);
  rejected.source.w+=30;rejected.lens.render();
  assert.equal(rejected.attempts,1,'incomplete multisample target is not retried on resize');
  rejected.lens.dispose();
  const phone=make(false,true);phone.lens.render();
  assert.equal(phone.attempts,0);
  assert.equal(phone.lens.samples,0);
  assert.equal(phone.lens.active,true);
  phone.lens.dispose();
});

test('Canvas interpolates volume at the actual geometry depth and resets the table on view changes',async()=>{
  const T=await import('../dist/vendor/three.module.js');
  const {cameraFrame}=await import('../dist/software/raster.js');
  const {prepareSoftwareVolume,sampleSoftwareVolume}=await import('../dist/atmosphere/softwareVolume.js');
  const f={width:468,height:512,pixels:new Uint32Array(468*512),depth:new Float32Array(468*512),role:new Uint8Array(468*512)};
  const camera=new T.PerspectiveCamera(36,f.width/f.height,.045,580);
  const x0=7.085,y0=1.06,z0=-36.95;
  camera.position.set(x0,y0,z0);
  camera.rotation.set(.215,.12,0,'YXZ');
  camera.updateMatrixWorld(true);
  cameraFrame(f,camera,2,1,{});
  const table=prepareSoftwareVolume(f);
  assert.ok(table);
  assert.equal(prepareSoftwareVolume(f),table);
  let error=0,n=0;
  const {inv,hw,hh,fx,fy}=f, bands=viewVolume(z0);
  for(const x of [2,36,71,122,198,256,308,393,438,467])
    for(const y of [0,34,152,239,319,405,511])
      for(const depth of [6,12,16,19,23,27,34,38,47,63,75,95]){
        const side=(x+.5-hw)/fx,up=(hh-y-.5)/fy;
        const rx=inv[0]*side+inv[4]*up-inv[8],ry=inv[1]*side+inv[5]*up-inv[9],rz=inv[2]*side+inv[6]*up-inv[10];
        const exact=localVeil(bands,x0,y0,z0,x0+rx*depth,y0+ry*depth,z0+rz*depth,depth*Math.hypot(rx,ry,rz));
        const sampled=sampleSoftwareVolume(table,x,y,depth);
        if(depth<11)assert.equal(sampled,0,'occluders in front of the bank stay clear');
        assert.ok(Math.abs(sampled-exact)<.0255,'lattice should approximate the bounded integral');
        error+=Math.abs(sampled-exact);n++;
      }
  assert.ok(error/n<.0044);
  const pivot=sampleSoftwareVolume(table,245,285,32);
  camera.rotation.y=Math.PI;camera.updateMatrixWorld(true);cameraFrame(f,camera,2,2,{});
  const turned=prepareSoftwareVolume(f);
  assert.ok(!turned||sampleSoftwareVolume(turned,245,285,32)<pivot*.05);
  camera.rotation.y=.12;camera.position.z=-39;camera.updateMatrixWorld(true);cameraFrame(f,camera,2,3,{});
  const moved=prepareSoftwareVolume(f);
  assert.ok(moved);
  assert.ok(Math.abs(sampleSoftwareVolume(moved,245,285,32)-pivot)>.009);
});
