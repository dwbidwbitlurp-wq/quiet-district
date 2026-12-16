/** Deterministic software pipeline checks. No browser, canvas package or GPU. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {prepareScene} from '../dist/software/scene.js';
import {cameraFrame,drawWorld} from '../dist/software/raster.js';
import {createSoftwareRenderer,stillSize} from '../dist/software.js';
import {resetCoverage,reduceCoverage,hiddenFace} from '../dist/software/coverage.js';
import {TILE} from '../dist/software/surface.js';
import {bakeShadows,shadeAt,SUN_X,SUN_Z} from '../dist/software/sun.js';
import {finishLight} from '../dist/software/light.js';
import {PUDDLES} from '../dist/street/layout.js';

const red=0xff0000ff,green=0xff00ff00,blue=0xffff0000;
function plane(color=0xffffff,z=-1,width=2,height=2) {
  const mesh=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({color,side:T.DoubleSide}));
  mesh.position.z=z;return mesh;
}
function frame(width=128,height=128) {
  const size=width*height;
  return {width,height,pixels:new Uint32Array(size),depth:new Float32Array(size),role:new Uint8Array(size)};
}
function fixture(...meshes) {
  const f=frame(),camera=new T.PerspectiveCamera(90,1,.05,480);
  const scene=new T.Scene();scene.add(camera,...meshes);
  const world=prepareScene(scene,T);
  let stamp=0;
  return {world,scene,camera,render(opts={}){
    scene.updateMatrixWorld(true);
    f.still=!!opts.still;
    cameraFrame(f,camera,opts.quality??2,++stamp,opts);
    drawWorld(f,world);return f;
  }};
}
function texture(w,h,color) {
  return {w,h,wm:w-1,hm:h-1,data:new Uint32Array(w*h).fill(color)};
}
const center=64*128+64;

test('depth, alpha masks and hide/show do not reuse previous camera coverage',()=>{
  const front=plane(0xff0000),back=plane(0x0000ff,-12,28,28);
  const f=fixture(front,back);
  assert.equal(f.render().pixels[center],red);
  const mat=f.world.packets.find(p=>p.mesh===front).mat;
  const map=texture(2,2,0xffffffff);
  map.data[3]=0x00ffffff;mat.texture=[map];mat.cutout=128;
  const result=f.render();
  assert.equal(result.pixels[18*128+13],red);
  assert.equal(result.pixels[18*128+95],blue);
  assert.equal(result.pixels[95*128+95],red);
  front.visible=false;
  assert.ok(f.render().pixels.every(c=>c===blue));
  back.visible=false;
  assert.ok(f.render().depth.every(c=>c===0));
  front.visible=true;front.geometry.setDrawRange(0,0);
  assert.ok(f.render().depth.every(c=>c===0));
});
test('a transparent layer blends with visible geometry without overriding depth',()=>{
  const front=plane(0x00ff00),back=plane(0x0000ff,-3,6,6);
  Object.assign(front.material,{transparent:true,opacity:.5,depthWrite:false});
  const result=fixture(back,front).render();
  const px=result.pixels[center];
  assert.equal(px&255,0);assert.ok(Math.abs((px>>>8&255)-127)<=1);
  assert.ok(Math.abs((px>>>16&255)-127)<=1);
  assert.ok(Math.abs(result.depth[center]-1/3)<1e-6);
});
test('perspective UV interpolation stays correct on a steeply tilted panel',()=>{
  const panel=plane(0xffffff,-2,3,3);
  panel.rotation.y=Math.PI/4;
  const f=fixture(panel);
  const map=texture(16,1,0xff000000);
  map.data=map.data.map((value,i)=>value+i*8);
  f.world.packets[0].mat.texture=[map];
  const output=f.render();
  // Analytic ray/plane intersection: z=-2-x, x=-(pixelX/focus)*z.
  for(const sample of [15,25,40,59,64,69,76,82]){
    const a=(sample+.5-64)/64;
    const x=2*a/(1-a);
    const u=.5+x/(3*Math.cos(Math.PI/4));
    assert.equal(output.pixels[64*128+sample]&255,8*Math.floor(u*16));
  }
});
test('a detached photo smooths magnified texels without blurring the live pass',()=>{
  const f=fixture(plane()),mat=f.world.packets[0].mat;
  const map=texture(2,2,red);map.data.set([red,blue,green,0xffffffff]);
  mat.texture=[map];mat.repeatS=mat.repeatT=false;
  const normal=f.render().pixels.slice();
  assert.equal(new Set(normal).size,4);
  const still=f.render({still:true}).pixels;
  for(const [x,y] of [[0,0],[32,32],[63,63],[64,64],[95,95],[127,127]]){
    const c=still[y*128+x];
    const u=Math.min(1,Math.max(0,(x+.5)/64-.5));
    const v=Math.min(1,Math.max(0,(y+.5)/64-.5));
    // Blue rises across U. The untextured fixture has no flipY, so
    // green falls from bottom to top. Alpha is opaque at every corner.
    assert.ok(Math.abs((c>>>16&255)-255*u)<1);
    assert.ok(Math.abs((c>>>8&255)-255*(1-v))<1);
    assert.equal(c>>>24,255);
  }
  assert.deepEqual(f.render().pixels,normal,'the live pass should stay unchanged after a photo');
});

test('photo sampling respects wrap and alpha padding at cutout edges',()=>{
  const f=fixture(plane()),mat=f.world.packets[0].mat;
  const map=texture(2,1,red);
  mat.texture=[map];mat.repeatS=true;
  map.data[1]=blue;
  let still=f.render({still:true}).pixels;
  for(const x of [0,127]){
    const c=still[64*128+x];
    assert.ok(Math.abs((c&255)-127.5)<3);
    assert.ok(Math.abs((c>>>16&255)-127.5)<3);
  }
  // Transparent green is intentionally poisoned padding. It must not
  // darken, tint or take depth from the opaque red half of this leaf.
  map.data[1]=0x0000ff00;
  mat.cutout=128;mat.repeatS=false;
  const mask=f.render({still:true});
  assert.equal(mask.pixels[center-1],red);
  assert.equal(mask.depth[center],0);
  assert.equal(mask.depth[center-1],1);
  assert.equal(mask.depth[center+2],0);
});

test('filtered photo spans retain tint, depth, cutout transparency and additive light',()=>{
  const front=plane(0xffffff,-1),back=plane(0x040608,-3,6,6);
  front.material.transparent=true;front.material.opacity=.6;
  front.material.vertexColors=true;front.material.depthWrite=false;
  front.geometry.setAttribute('color',new T.Float32BufferAttribute([
    .4,.4,.7, .65,.93,.6, .8,.75,.9, .35,.12,.33
  ],3));
  const f=fixture(back,front);
  const surface=f.world.packets.find(p=>p.mesh===front).mat;
  surface.texture=[texture(4,4,0x88aa9977)];
  for(const additive of [false,true]){
    surface.additive=additive;
    const preview=f.render().pixels.slice();
    const still=f.render({still:true});
    assert.ok(new Set(still.pixels).size>90,'lost perspective tint');
    assert.ok(still.depth.every(x=>Math.abs(x-1/3)<1e-6),'lost underlying depth');
    for(let i=0;i<preview.length;i++)for(const shift of [0,8,16]){
      assert.ok(Math.abs((still.pixels[i]>>>shift&255)-(preview[i]>>>shift&255))<=1);
    }
  }
});

test('near clipping a triangle through the eye plane yields finite, bounded depth',()=>{
  const tri=new T.BufferGeometry();
  tri.setAttribute('position',new T.Float32BufferAttribute([-.45,-.55,-1,.45,-.55,-1,0,.40,.48],3));
  const result=fixture(new T.Mesh(tri,new T.MeshBasicMaterial({side:T.DoubleSide}))).render();
  assert.equal(result.drawn,2);
  assert.ok(result.depth[center]>.1);
  assert.ok(result.depth.every(q=>Number.isFinite(q)&&q>=0&&q<20.001));
  assert.ok(result.depth.some(q=>q===0));
});
test('occlusion is conservative for one-pixel holes and incomplete edge tiles',()=>{
  const f=frame(18,18);f.depth.fill(.5);
  resetCoverage(f);reduceCoverage(f);
  assert.equal(hiddenFace(f,0,9,15,0,15,.3),true);
  assert.equal(hiddenFace(f,0,9,15,0,15,.5),false);
  assert.equal(hiddenFace(f,0,9,17,0,15,.1),false);
  f.depth[7*18+10]=0;reduceCoverage(f);
  assert.equal(hiddenFace(f,0,9,15,0,15,.1),false);
  resetCoverage(f);assert.ok(f.coverage.every(n=>n===0));
});
test('camera-space props survive relocation and honour visibility and new vertex positions',()=>{
  const f=fixture(),prop=plane(0x00ff00,-.5,.4,.4);
  f.camera.add(prop);
  Object.assign(f.world,prepareScene(f.scene,T));
  assert.equal(f.render().pixels[center],green);
  f.camera.position.set(13.45,22.72,111.2);f.camera.rotation.set(.213,1.58,.3);
  assert.equal(f.render().pixels[center],green);
  prop.visible=false;assert.equal(f.render().depth[center],0);
  prop.visible=true;prop.geometry.translate(.8,0,0);
  assert.equal(f.render().depth[center],0);
});
for(const tag of ['giraffe','softwareDynamic'])test('moving wildlife can emerge from outside its initial view after scene setup: '+tag,()=>{
  const group=new T.Group();
  if(tag==='giraffe')group.userData.softwareKind=tag;
  else group.userData.softwareDynamic=true;
  group.userData.softwarePadding=9;
  group.position.x=8.5;group.visible=false;
  group.add(plane(0xff0000,-1,.3,.3));
  const f=fixture(group);
  assert.equal(f.render().depth[center],0);
  group.visible=true;group.position.x=0;assert.equal(f.render().pixels[center],red);
});
test('flex movement and reduced-motion rendering react to the same setting',()=>{
  const card=plane(0xffffff,-1,1.2,1.3);
  card.geometry.setAttribute('flex',new T.Float32BufferAttribute([1,1,0,0],1));
  const f=fixture(card);
  const still=f.render({settings:{motion:false},elapsed:1}).depth.slice();
  assert.deepEqual(f.render({settings:{motion:false},elapsed:3}).depth,still);
  assert.deepEqual(f.render({quality:0,elapsed:1}).depth,still);
  assert.notDeepEqual(f.render({elapsed:3}).depth,still);
});
test('static sun shadows have a ground offset and respect a fully transparent cutout',()=>{
  const canopy=plane(0xffffff,0,1.6,1.6);
  canopy.position.y=2;canopy.rotation.x=-Math.PI*.5;canopy.castShadow=true;
  const {world}=fixture(canopy),z=-SUN_Z*2,x=-SUN_X*2;
  const opaque=bakeShadows(world);
  assert.equal(shadeAt(opaque,x,0,z),1);assert.equal(shadeAt(opaque,0,0,0),0);
  Object.assign(world.packets[0].mat,{cutout:64,texture:[texture(2,2,0)]});
  assert.equal(shadeAt(bakeShadows(world),x,0,z),0);
});
test('each puddle selects its own panorama row without bleeding across atlas boundaries',()=>{
  const f=frame(1,1),camera=new T.PerspectiveCamera(70,1,.05,200);
  camera.rotation.x=-.3;
  const rows=texture(4,8,blue);
  for(let i=0;i<8;i++)rows.data.fill((0xff000000|((20+28*i)<<8))>>>0,i*4,i*4+4);
  f.water={reflection:texture(4,4,red),reflectionBlocks:rows};
  f.pond={reflection:texture(4,4,blue)};
  let prevG=0;
  for(const [probe,p] of PUDDLES.entries()){
    camera.position.set(p.x,1.64,p.z+5);
    cameraFrame(f,camera,1,probe+1,{});
    f.pixels[0]=0xffffffff;f.depth[0]=.2;f.role[0]=(probe<<4)|(p.pond?TILE.pond:TILE.water);
    finishLight(f,{scene:{},settings:{motion:false}},1.15);
    const px=f.pixels[0],r=px&255,g=px>>>8&255,b=px>>>16&255;
    if(p.pond)assert.ok(b>r+70);
    else if(probe===0)assert.ok(r>b+70);
    else {assert.ok(g>prevG+5);prevG=g;}
  }
});
test('a wet margin reaches the unlit bed exactly before fading into shadowed road or soil',()=>{
  const f=frame(1,1),camera=new T.PerspectiveCamera(54,1,.05,480);
  f.water=f.pond={bank:texture(8,8,0xff544b42),reflection:texture(8,8,0xffffffff)};
  const shot=(height,role)=>{
    camera.position.set(1,height,24);cameraFrame(f,camera,0,1,{});
    f.pixels[0]=role===TILE.pond||role===TILE.water?0xff000000:0xffcfbfa8;
    f.depth[0]=10;f.role[0]=role;
    finishLight(f,{scene:{},settings:{motion:false}},1.15);
    return f.pixels[0];
  };
  for(const [liquid,solid,y] of [[TILE.water,TILE.slick,.018],[TILE.pond,TILE.shore,.012]]){
    const bed=shot(y,liquid),damp=shot(y,solid);
    assert.equal(bed,damp,'hard outline at the waterline');
    let red=bed&255;
    for(let i=1;i<=30;i++){
      const current=shot(y-i*.0001,solid)&255;
      assert.ok(current>=red&&current-red<=8);
      red=current;
    }
    assert.ok(red>148);
  }
});

test('photo reflections wrap through the rear seam and keep narrow probe edges smooth',()=>{
  const f=frame(1,1),camera=new T.PerspectiveCamera(55,1,.05,480);
  const map=texture(512,32,0xffffffff);
  for(let y=0;y<map.h;y++)map.data.fill(0xff000000,y*map.w,y*map.w+map.w/2);
  f.water={reflection:map};
  const shot=(turn,still)=>{
    const p=PUDDLES[0];
    camera.position.set(p.x,1.64,p.z-3);camera.rotation.set(-.37,Math.PI+turn,0,'YXZ');
    cameraFrame(f,camera,1,1,{});f.still=still;
    f.pixels[0]=0xffffffff;f.depth[0]=1/3;f.role[0]=TILE.water;
    finishLight(f,{scene:{},settings:{motion:false}},1.15);
    return f.pixels[0]&255;
  };
  let largest=0,unfiltered=0;
  let previous,instant;
  for(let i=-50;i<=50;i++){
    const current=shot(i*.0004,true),motion=shot(i*.0004,false);
    if(i> -50){
      largest=Math.max(largest,Math.abs(current-previous));
      unfiltered=Math.max(unfiltered,Math.abs(motion-instant));
    }
    previous=current;instant=motion;
  }
  assert.ok(largest>0&&largest<14);
  assert.ok(unfiltered>70);
});

test('software quality and photo caps are physically distinct and independent of CSS canvas size',()=>{
  const canvas={style:{},getContext(type){
    assert.equal(type,'2d');return {createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}};
  }};
  const renderer=createSoftwareRenderer(canvas,T);
  const ctx={scene:new T.Scene(),settings:{quality:'low'},mode:'play'};
  renderer.setPixelRatio(3);renderer.setSize(2560,1440,true);renderer.prepare(ctx);
  const low=canvas.width*canvas.height;
  assert.ok(low<110000&&low>106000);
  ctx.settings.quality='medium';renderer.setSize(2560,1440);const mid=canvas.width*canvas.height;
  ctx.settings.quality='high';renderer.setSize(2560,1440);const high=canvas.width*canvas.height;
  ctx.mode='photo';renderer.setSize(2560,1440);const photo=canvas.width*canvas.height;
  assert.ok(mid>low*1.65&&high>mid*1.72&&photo>high*1.9&&photo<690000);
  assert.deepEqual(canvas.style,{width:'2560px',height:'1440px'});
  renderer.dispose();
});

test('a constrained preview keeps its framing through orientation, quality and photo changes',()=>{
  let limit=110000,cost=0,rejected=0;
  const canvas={style:{},getContext(){
    return {
      createImageData(w,h){
        cost++;
        if(w*h>limit){rejected++;throw new RangeError('temporary image budget');}
        return {data:new Uint8ClampedArray(w*h*4)};
      },putImageData(image){canvas.count=image.data.length;}
    };
  }};
  const renderer=createSoftwareRenderer(canvas,T);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,390/844,.05,480);
  scene.add(camera);
  const ctx={scene,settings:{quality:'high'},mode:'play'};
  renderer.setSize(390,844,true);renderer.prepare(ctx);
  function check(w,h){
    const count=canvas.width*canvas.height;
    assert.ok(count<=limit&&count>limit*.54);
    assert.ok(Math.abs((canvas.width/canvas.height)/(w/h)-1)<.008);
    assert.equal(canvas.count,count*4);
  }
  renderer.render(scene,camera);check(390,844);
  assert.ok(rejected>0);
  camera.aspect=844/390;camera.updateProjectionMatrix();renderer.setSize(844,390,true);
  ctx.mode='photo';renderer.render(scene,camera);check(844,390);
  const requests=cost;
  renderer.render(scene,camera);assert.equal(cost,requests,'retried every frame');
  assert.deepEqual(canvas.style,{width:'844px',height:'390px'});
  ctx.mode='play';ctx.settings.quality='low';renderer.render(scene,camera);check(844,390);
  limit=400000;ctx.settings.quality='high';renderer.render(scene,camera);
  assert.ok(canvas.width*canvas.height>300000,'a temporary failure became permanent');
  renderer.dispose();
});

test('compact and full room floor fields preserve sunlit windows and furniture shadows',async()=>{
  const {bakeFloors,floorGain}=await import('../dist/software/floor.js');
  const {makeWorld}=await import('./world.mjs');
  const ctx=makeWorld({software:true});
  assert.equal(bakeFloors(T,[]),null);
  for(const compact of [false,true]) {
    const fields=bakeFloors(T,ctx.interiors.rooms,compact);
    const chapel=floorGain(fields,21,-7);
    const chapelDark=floorGain(fields,11,-16);
    const home=floorGain(fields,-13,-28);
    const underTable=floorGain(fields,-15,-25);
    assert.ok((chapel&255)>(chapelDark&255)*1.5);
    assert.ok((chapel&255)>(chapel>>>16&255));
    assert.ok((home&255)>(underTable&255));
    for(const [x,z] of [[6,-20],[30,-4],[-19,-19],[-4,-33]]){
      const gain=floorGain(fields,x,z);
      assert.ok(gain>0&&gain<0x1000000&&Number.isInteger(gain));
    }
  }
});
test('shutter resolution is bounded, uncoupled from preview scaling and preserves framing',()=>{
  for(const [w,h] of [[320,568],[390,844],[844,390],[412,915],[1363,936],[1920,1080],[3840,2160],[6400,720]]) {
    for(const compact of [false,true]){
      const size=stillSize(w,h,compact);
      assert.ok(size.width*size.height<=(compact?1152000:2073600));
      assert.ok(Math.max(size.width,size.height)<=2560);
      assert.ok(Math.abs((size.width/size.height)/(w/h)-1)<.005);
    }
  }
  assert.deepEqual(stillSize(1920,1080),{width:1920,height:1080});
  assert.ok(stillSize(390,844,true).width>700);
});
test('shutter uses a separate surface; a failed large allocation preserves the active preview',()=>{
  const canvas=()=>({
    width:0,height:0,getContext(){
      return {createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:image=>this.pixels=new Uint32Array(image.data.buffer)};
    }
  });
  const backup=Object.getOwnPropertyDescriptor(globalThis,'document');
  const target=canvas(),renderer=createSoftwareRenderer(target,T);
  try{
    globalThis.document={createElement:()=>canvas()};
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,320/568,.05,480);
    scene.add(camera,plane(0xff0000,-1,3,3));
    const ctx={scene,camera,elapsed:12,settings:{quality:'medium'},mode:'photo',mobile:true};
    renderer.setPixelRatio(.49);renderer.setSize(320,568);renderer.prepare(ctx);
    renderer.render(scene,camera);
    const old=[target.width,target.height,target.pixels,renderer.info.render.frame];
    const shot=renderer.captureFrame(scene,camera);
    assert.ok(shot&&shot!==target);
    assert.equal(shot.pixels.length,shot.width*shot.height);
    assert.ok(shot.width>target.width*2);
    // The software colour transform can round pure red down by one step.
    assert.ok((shot.pixels[0]&255)>=254&&(shot.pixels[0]>>>8&65535)===0);
    assert.equal(ctx.elapsed,12);
    for(const mode of ['unavailable','lost','error']){
      const temporary=canvas();
      globalThis.document.createElement=()=>temporary;
      const context=temporary.getContext();
      context.isContextLost=()=>mode==='lost'&&!!temporary.pixels;
      if(mode==='error')context.createImageData=()=>{throw new RangeError('still image budget');};
      temporary.getContext=()=>mode==='unavailable'?null:context;
      assert.equal(renderer.captureFrame(scene,camera),null);
      assert.equal(temporary.width*temporary.height,1);
      assert.deepEqual([target.width,target.height,target.pixels,renderer.info.render.frame],old);
    }
    globalThis.document.createElement=()=>{throw new RangeError('canvas budget');};
    assert.equal(renderer.captureFrame(scene,camera),null);
    assert.deepEqual([target.width,target.height,target.pixels,renderer.info.render.frame],old);
    renderer.render(scene,camera);assert.ok(renderer.info.render.frame>old[3]);
  }finally{
    renderer.dispose();
    if(backup)Object.defineProperty(globalThis,'document',backup);else delete globalThis.document;
  }
});

test('expanding water rings follow a shared event, fade, and never leak into a still or distant pool',()=>{
  const uid=0,pool=PUDDLES[uid],pond=PUDDLES.findIndex(p=>p.pond);
  const event=new T.Vector4(pool.x,pool.z,4,0);
  const mat={reflection:texture(8,8,0xff767676),ripples:[event]};
  const f=frame(1,1);
  f.water=mat;f.pond={...mat};
  const paint=(x,age,{motion=true,id=uid,wide=false}={})=>{
    const camera=new T.PerspectiveCamera(wide?80:.1,1,.05,580);
    camera.position.set(x,1.64,pool.z);camera.rotation.x=-Math.PI*.5;
    cameraFrame(f,camera,2,1,{});
    f.pixels[0]=0xffffffff;f.depth[0]=1/1.64;
    f.role[0]=(id<<4)|(id===pond?TILE.pond:TILE.water);
    finishLight(f,{scene:{},settings:{motion},elapsed:event.z+age},1.15);
    return f.pixels[0]&255;
  };
  const crest=pool.x+.76*.5,baseline=paint(crest,.5),far=paint(crest,.5,{wide:true});
  event.w=1.15;
  assert.ok(paint(crest,.5)>baseline+5);
  assert.ok(paint(pool.x-.76*.5,.5)<baseline-5);
  assert.ok(paint(crest,.5,{id:pond})>paint(crest,2,{id:pond})+5);
  assert.equal(paint(crest,.5,{wide:true}),far);
  for(const [x,age] of [[pool.x,.5],[pool.x+1.6,.5],[crest,-.1],[crest,0],[crest,1.71]]){
    const c=paint(x,age);event.w=0;
    assert.equal(paint(x,age),c);event.w=1.15;
  }
  const muted=paint(crest,.5,{motion:false});event.w=0;
  assert.equal(paint(crest,.5,{motion:false}),muted);
});

test('foot pressure bends only low tips near the camera or its short trail',()=>{
  function paths(grass=true){
    const clump=plane(0xacc157,-.29,.21,.49);clump.position.y=.26;
    clump.userData.softwareGrass=grass;
    clump.geometry.setAttribute('flex',new T.Float32BufferAttribute([.67,.67,0,0],1));
    clump.geometry.setAttribute('normal',new T.Float32BufferAttribute([0,1,0,0,1,0,0,1,0,0,1,0],3));
    const f=fixture(clump);f.camera.position.y=.52;
    const packet=f.world.packets[0];
    return (enabled,motion=true,quality=2,z=0,trailZ=0)=>{
      f.camera.position.z=z;
      f.render({quality,elapsed:1.75,settings:{motion},air:{brushTrail:new T.Vector4(0,trailZ,1/(trailZ*trailZ+.012),enabled?1:0)}});
      return packet.view.slice();
    };
  }
  const grass=paths(),ivy=paths(false);
  const a=grass(false),b=grass(true);
  assert.ok(b[1]>a[1]+7,'grass tip did not bow');
  assert.deepEqual(a.slice(12),b.slice(12),'roots moved');
  assert.deepEqual(grass(true,false),grass(false,false));
  assert.deepEqual(grass(true,true,0),grass(false,true,0));
  assert.deepEqual(grass(true,true,1,1.3),grass(false,true,1,1.3));
  assert.notDeepEqual(grass(true,true,1,.76,-1),grass(false,true,1,.76,-1));
  assert.deepEqual(ivy(true),ivy(false));
});

test('tall stems fold around a crouched camera, unlike hanging ivy or raised planters',()=>{
  function paths(y=1.77,up=true){
    const leaves=plane(0x56722c,-.41,.2,1.4);
    leaves.position.y=y-.7;
    // Use the same normalized atlas coordinates as a real plant.
    const tip=up?15800:500;
    leaves.geometry.setAttribute('uv',new T.Uint16BufferAttribute([0,tip,3200,tip,0,500,3200,500],2,true));
    leaves.geometry.setAttribute('flex',new T.Float32BufferAttribute([.67,.67,0,0],1));
    leaves.geometry.setAttribute('normal',new T.Float32BufferAttribute([0,1,0,0,1,0,0,1,0,0,1,0],3));
    const f=fixture(leaves),packet=f.world.packets[0];
    return (enabled,eye=1.06,z=0)=>{
      f.camera.position.set(0,eye,z);
      f.render({quality:2,elapsed:1.75,air:{brushTrail:new T.Vector4(0,0,0,+enabled)}});
      return packet.view.slice();
    };
  }
  const broad=paths(),vine=paths(1.77,false),high=paths(2.28);
  const a=broad(false),b=broad(true),c=broad(true,1.65);
  assert.ok(a[1]<0&&b[1]>77,'the foreground leaf should lower visibly');
  const lowered=(raw,eye)=>eye-raw[4]/64;
  assert.ok(Math.abs(lowered(b,1.06)-1.06*.67)<.003,'crouched eye contact');
  assert.ok(Math.abs(lowered(c,1.65)-1.65*.67)<.003,'standing eye contact');
  assert.deepEqual(a.slice(12),b.slice(12),'roots moved');
  assert.deepEqual(broad(true,1.06,2),broad(false,1.06,2),'distant stems moved');
  assert.deepEqual(vine(true),vine(false),'dangling tips moved');
  assert.deepEqual(high(true),high(false),'upper planter moved');
});

test('damp boards reflect both chapel walls, not the mullions or non-reflective grain',async()=>{
  const {bindGlaze,glaze}=await import('../dist/software/chapel.js');
  const field={width:3,height:3,x0:6,z0:-20,scale:1};
  const atlas=Array.from({length:16},()=>[texture(8,8,0xffb8b8b8)]);
  const value=(X,Y,Z,red=106)=>{
    const x=12,y=.14,z=-12,rx=X-x,ry=y-Y,rz=Z-z;
    return glaze(field,x,y,z,rx,ry,rz,rx*rx+ry*ry+rz*rz,red);
  };
  assert.equal(value(29.63,4.7,-6.93),0);
  bindGlaze({chapel:field},atlas);
  const east=value(29.63,4.7,-6.93),north=value(12.4,3.2,-19.63);
  // The bright cloud above the altar has a soft return of its own,
  // even where no traced edge intersects a bright pane.
  const mist=value(29.63,4.364,-11.48);
  assert.ok(mist>.04&&mist>value(29.63,1.725,-11.48)*1.5);
  assert.ok(east>.04&&north>.02,'reflections missing');
  assert.ok(value(29.63,4.7,-7.55)<east*.26);
  assert.ok(value(13,3.2,-19.63)<north*.26);
  assert.equal(value(29.63,4.7,-6.93,42),0);
  assert.equal(value(6,4.7,-4),0);
  atlas[11][0].data.fill(0xff191919);bindGlaze({chapel:field},atlas);
  assert.equal(value(29.63,4.7,-6.93),0);
});

test('volumetric light stops at an opaque foreground object in both rooms',async()=>{
  const {illuminateAir}=await import('../dist/software/beams.js');
  for(const [chapel,eye,light] of [[true,[6.9,1.2,-10.53],[25.784,3.876,-8.843]],[false,[-12.49,1.78,-20.4],[-12.855,2.215,-28.663]]]){
    const camera=new T.PerspectiveCamera(64,1,.05,580);
    camera.position.set(...eye);camera.lookAt(...light);
    const f=frame(8,8);cameraFrame(f,camera,2,1,{});
    f.hw=f.hh=4.5;
    const power=d=>{
      f.depth.fill(1/d);
      const values=new Float32Array(1);
      illuminateAir(f,chapel,values,1,1,1);
      return values[0];
    };
    const close=power(.48),mid=power(eye[0]>0?17:6),open=power(40);
    assert.ok(open>85&&mid>close&&mid<open);
    assert.ok(close<open*.01,'light leaked into the foreground');
  }
});

test('temporary mip canvases are released without touching source textures or a decoded level',async()=>{
  const {textureBank}=await import('../dist/software/surface.js');
  const old=Object.getOwnPropertyDescriptor(globalThis,'OffscreenCanvas');
  const surfaces=[];
  let peak=0,broken=false,clears=0;
  const live=()=>surfaces.filter(c=>c.width*c.height>1).length;
  class Scratch {
    constructor(width,height){
      Object.assign(this,{width,height});surfaces.push(this);peak=Math.max(peak,live());
    }
    getContext(){
      return {
        drawImage(src){assert.ok(src.width>1&&src.height>1,'freed previous level too early');},
        clearRect(){clears++;},
        getImageData:(x,y,w,h)=>{
          if(broken)throw new Error('test canvas read failure');
          return {data:new Uint8ClampedArray(w*h*4).fill(91)};
        }
      };
    }
  }
  try{
    globalThis.OffscreenCanvas=Scratch;
    const bank=textureBank(true);
    const original={width:1024,height:512,data(){}};
    const tile=bank.get({name:'District / brick',image:original});
    assert.equal(tile[0].w,512);
    assert.ok(peak===1&&live()===0);
    assert.equal(surfaces.length,1);
    assert.equal(tile[0].data[0],0x5b5b5b5b);
    assert.deepEqual([original.width,original.height],[1024,512]);
    assert.equal(bank.get({image:original}),tile);
    const panorama=bank.get({name:'District / park-reflection',image:{width:1024,height:256}});
    assert.equal(panorama.length,1);assert.equal(panorama[0].w,1024);
    assert.ok(bank.getRoomBank({image:{width:1536,height:1536}}).length===16);
    assert.ok(peak===1&&live()===0);
    assert.equal(clears,15);assert.equal(surfaces.length,3);
    broken=true;
    const source={width:512,height:512};
    assert.equal(bank.get({image:source}),null);
    assert.equal(source.width,512);assert.equal(live(),0);
    assert.equal(bank.getRoomBank({image:source}),null);
    assert.equal(live(),0);
  }finally{
    if(old)Object.defineProperty(globalThis,'OffscreenCanvas',old);else delete globalThis.OffscreenCanvas;
  }
});

test('a missing or lost offscreen 2D context falls back without changing an input or retaining the backing stores',async()=>{
  const {textureBank}=await import('../dist/software/surface.js');
  const old=Object.getOwnPropertyDescriptor(globalThis,'OffscreenCanvas');
  const doc=Object.getOwnPropertyDescriptor(globalThis,'document');
  const surfaces=[],attempts=[];
  const describe=(width,height,dom)=>({
    width,height,getContext(type){
      assert.equal(type,'2d');attempts.push([dom,this.width,this.height]);
      if(!dom&&failure==='missing')return null;
      if(!dom&&failure==='constructor')throw new Error('partial canvas support');
      if(failure==='fixed'&&this.width>maximum)return null;
      let lost=false;
      return {
        isContextLost:()=>lost,
        drawImage(){},clearRect(){},
        getImageData:(x,y,w,h)=>{
          if(failure==='blocked')throw new DOMException('unsafe source','SecurityError');
          if(failure==='lost'&&!dom)lost=true;
          if(failure==='read'&&w>maximum)throw new RangeError('scratch surface too large');
          return {data:new Uint8ClampedArray(w*h*4).fill(lost?0:171)};
        }
      };
    }
  });
  let maximum=256,failure='missing';
  function make(w,h,dom){const surface=describe(w,h,dom);surfaces.push(surface);return surface;}
  const dimensions=()=>surfaces.every(c=>c.width===1&&c.height===1);
  try{
    globalThis.OffscreenCanvas=class {constructor(w,h){return make(w,h,false);}};
    globalThis.document={createElement(type){assert.equal(type,'canvas');return make(1,1,true);}};
    for(failure of ['missing','constructor','lost','fixed','read']){
      const bank=textureBank(),image={width:1024,height:512};
      attempts.length=0;
      const levels=bank.get({image});
      assert.ok(levels);
      assert.equal(levels[0].data[0],0xabababab);
      assert.equal(levels[0].w,attempts.length===2?1024:256);
      assert.equal(levels[0].h,levels[0].w/2);
      assert.ok(dimensions()&&image.width===1024&&image.height===512);
      assert.deepEqual(attempts.map(([dom])=>dom),['fixed','read'].includes(failure)
        ?[false,true,false,true,false]:[false,true]);
      assert.equal(bank.get({image}),levels);
      maximum=128;
      const atlas=bank.getRoomBank({image:{width:1536,height:1536}});
      assert.equal(atlas.length,16);
      for(const tile of atlas){
        assert.equal(tile[0].w,['fixed','read'].includes(failure)?128:256);
        assert.equal(tile[0].data[0],0xabababab);
      }
      maximum=256;
      assert.deepEqual(bank.warnings,[]);
      assert.equal(bank.stats.images,2);
      assert.ok(dimensions());
    }
    const bank=textureBank(),texture={image:{width:1024,height:512}};
    failure='blocked';attempts.length=0;
    assert.equal(bank.get(texture),null);
    assert.equal(bank.getRoomBank(texture),null);
    assert.equal(attempts.length,1,'an access denial must not be retried');
    assert.equal(bank.warnings.length,1);
    assert.match(bank.warnings[0],/SecurityError/);
    assert.ok(dimensions());
  }finally{
    if(old)Object.defineProperty(globalThis,'OffscreenCanvas',old);else delete globalThis.OffscreenCanvas;
    if(doc)Object.defineProperty(globalThis,'document',doc);else delete globalThis.document;
  }
});

test('opaque mips average each channel independently, including 1D textures',async()=>{
  const {textureBank}=await import('../dist/software/surface.js');
  const bank=textureBank(true);
  for(const [width,height] of [[128,128],[128,1],[1,128],[32,128],[128,32]]){
    const data=new Uint8Array(width*height*4);
    for(let k=0;k<data.length;k+=4){
      data[k]=255-(k%7);data[k+1]=(k*61+127)%256;data[k+2]=(k*5+10)%256;data[k+3]=255;
    }
    const levels=bank.get({image:{data,width,height}});
    for(let i=1;i<levels.length;i++){
      const before=levels[i-1],after=levels[i];
      for(let y=0;y<after.h;y++)for(let x=0;x<after.w;x++){
        const color=after.data[y*after.w+x];
        const from=2*y*before.w+2*x,step=before.w>1?1:0,down=before.h>1?before.w:0;
        for(const shift of [0,8,16,24]){
          const total=[from,from+step,from+down,from+down+step].reduce((sum,k)=>sum+(before.data[k]>>>shift&255),0);
          assert.equal(color>>>shift&255,Math.round(total*.25));
        }
      }
    }
  }
});

test('foliage cannot fill the lens at crouching range; a crossing blade is clipped, not discarded',()=>{
  function leaf(z,turn=0){
    const card=plane(0x00ff00,z,.92,.78);
    card.geometry.setAttribute('flex',new T.Float32BufferAttribute([0,0,0,0],1));
    card.rotation.y=turn;
    return card;
  }
  const opts={settings:{motion:false}},back=()=>plane(0x0000ff,-1,2.1,2.1);
  assert.equal(fixture(back(),leaf(-.22)).render(opts).pixels[center],blue);
  assert.equal(fixture(back(),leaf(-.29)).render(opts).pixels[center],green);
  const tilted=fixture(back(),leaf(-.28,.36)).render(opts);
  assert.equal(tilted.pixels[64*128+36],blue);
  assert.equal(tilted.pixels[64*128+96],green);
  assert.ok(tilted.depth.every(v=>v<=3.573));
  assert.equal(fixture(back(),leaf(-.21),plane(0xff0000,-.12)).render(opts).pixels[center],red);
});

test('one-row anti-aliasing smooths diagonals without a directional bias or a second image buffer',async()=>{
  const {smoothEdges}=await import('../dist/software/edges.js');
  const f=frame(29,17),{width:w,height:h,pixels:p}=f;
  const dark=0xff171517,pale=0xfff0eee2;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)p[y*w+x]=x<=y+4?dark:pale;
  const original=p.slice(),inverse=frame(w,h);
  inverse.pixels.set(original.slice().reverse());
  smoothEdges(f);smoothEdges(inverse);
  assert.deepEqual(inverse.pixels.reverse(),p);
  assert.equal(f.edgeRow.length,w);
  const old=f.edgeRow;
  let error=0,directError=0;
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x,value=p[i]>>>8&255;
    assert.equal(p[i]>>>24,255);
    if(Math.abs(x-y-4.5)>1){assert.equal(p[i],original[i]);continue;}
    const lum0=dark>>>8&255,lum1=pale>>>8&255;
    const target=x===y+4?(lum0*7+lum1)/8:(lum1*7+lum0)/8;
    error+=Math.abs(target-value);directError+=Math.abs(target-(original[i]>>>8&255));
    assert.ok(value>lum0&&value<lum1);
  }
  assert.ok(error<=directError);
  p.fill(0xff824a17);
  smoothEdges(f);
  assert.equal(f.edgeRow,old);
  assert.ok(p.every(c=>c===0xff824a17));
});

test('floor mip choice accounts for a grazing angle and leaves vertical materials sharp',()=>{
  const slab=plane(0xffffff,-8,16,16);
  const scene=fixture(slab),mat=scene.world.packets.find(p=>p.mesh===slab).mat;
  const levels=[0xff181818,0xff484848,0xff818181,0xffd0d0d0,0xffeeeeee];
  mat.texture=levels.map((color,i)=>texture(128>>i,128>>i,color));
  const vertical=scene.render().pixels[center];
  mat.kind=TILE.floor;
  const atFloor=scene.render().pixels[center];
  scene.camera.position.y=1.84;
  const standing=scene.render().pixels[center];
  assert.equal(vertical,levels[0]);
  assert.ok(atFloor>standing&&standing>vertical);
  mat.kind=TILE.solid;
  assert.equal(scene.render().pixels[center],vertical);
});

test('daylight, the shady arch and warm interiors have bounded, reversible display curves',()=>{
  const f=frame(256,1),camera=new T.PerspectiveCamera(.1,256,.05,580);
  function ramp(x,z,lens){
    camera.position.set(x,1.64,z);cameraFrame(f,camera,0,1,{});
    f.depth.fill(10);f.role.fill(TILE.noShade);
    for(let i=0;i<256;i++)f.pixels[i]=0xff000000|i*65793;
    finishLight(f,{scene:{},settings:{lens}},1.15);
    return Array.from(f.pixels,c=>((c&255)*54+(c>>8&255)*183+(c>>16&255)*19)/256);
  }
  for(const [x,z] of [[0,32],[-13,-11],[7.7,-38.58],[6,-48],[-13,-21],[9,-11],[-12,-46]]){
    const original=ramp(x,z,false),graded=ramp(x,z,true),curve=f.tone;
    assert.ok(Math.abs(original[100]-100)<=1);
    assert.deepEqual(ramp(x,z,false),original);
    assert.deepEqual(ramp(x,z,true),graded);
    assert.equal(f.tone,curve);
    assert.ok(graded[0]<2&&graded[255]>=238&&graded[120]>90);
    for(let i=1;i<256;i++)assert.ok(graded[i]>=graded[i-1]&&graded[i]-graded[i-1]<=5);
  }
  assert.ok(ramp(0,32,true)[100]>125);
  assert.ok(ramp(7.7,-38.58,true)[75]<50);
  assert.ok(ramp(9,-11,true)[50]<40);
  // A step through the east doorway must not cause an exposure pop.
  let previous=ramp(-5,-24,true);
  for(let i=1;i<=200;i++){
    const current=ramp(-5+i*.01,-24,true);
    assert.ok(current.every((v,k)=>Math.abs(v-previous[k])<=3));
    previous=current;
  }
});

test('the full exposure range keeps shadow detail monotone, and an aperture brighter than a wall',()=>{
  const f=frame(256,1),camera=new T.PerspectiveCamera(.1,256,.05,580);
  const scene={};f.sky={pixels:new Uint32Array(4).fill(0xffe6dcd8),width:2,height:2};
  function shot(light,lens=true){
    f.depth.fill(10);f.depth[255]=0;f.role.fill(TILE.noShade);
    for(let i=0;i<256;i++)f.pixels[i]=0xff000000|i*65793;
    finishLight(f,{scene,settings:{lens}},1.15*light/100);
    return Array.from(f.pixels,c=>((c&255)*54+(c>>8&255)*183+(c>>16&255)*19)/256);
  }
  for(const [x,z,yaw=0] of [[0,32],[-13,-11],[7.085,-36.95],[-12,-46],[-12.17,-25.5],[6.9,-10.53,-1.13]]){
    camera.position.set(x,1.64,z);camera.rotation.y=yaw;cameraFrame(f,camera,0,1,{});
    const reference=shot(100),dim=shot(55);
    assert.ok(dim[255]>205,'sky turned gray');
    assert.ok(dim[219]>reference[219]*.90,'daylight was clipped');
    assert.ok(dim[100]<reference[100]*.72,'no aperture response');
    assert.ok(shot(55,false)[255]<166,'ungraded view changed');
    let previous;
    for(let i=50;i<=180;i++){
      const ramp=shot(i);
      for(let j=1;j<255;j++){
        if(previous)assert.ok(ramp[j]>=previous[j],'raising exposure darkened a sample');
        assert.ok(ramp[j]>=ramp[j-1]-.25&&ramp[j]-ramp[j-1]<6,'luminance discontinuity');
      }
      previous=ramp;
    }
    assert.deepEqual(shot(55),dim);assert.deepEqual(shot(100),reference);
  }
});

test('portal grading follows a smooth turn and releases on looking back to the street',()=>{
  const f=frame(1,1),camera=new T.PerspectiveCamera(54,1,.05,580);
  camera.position.set(6.9,1.52,-10.53);
  let previous,first;
  function gray(yaw){
    camera.rotation.y=yaw;cameraFrame(f,camera,0,1,{});
    f.pixels[0]=0xff444444;f.depth[0]=1;f.role[0]=TILE.noShade;
    finishLight(f,{scene:{},settings:{lens:true}},1.15);
    return f.pixels[0]>>>8&255;
  }
  for(let i=0;i<=200;i++){
    const current=gray(-i*.008);
    if(!i)first=current;
    else assert.ok(Math.abs(current-previous)<=2,'portal exposure jumps with orientation');
    previous=current;
  }
  assert.ok(first>previous+7);
  assert.equal(gray(0),first);
});

test('the atmospheric opening blends distant rooftops with the sky, not with the player',()=>{
  const f=frame(3,1),camera=new T.PerspectiveCamera(.1,3,.05,580);
  const scene={fog:new T.FogExp2(0xdedce0,.03255)};
  camera.position.set(7.085,1.06,-38.43);
  camera.rotation.set(.29187,.13962,0,'YXZ');
  cameraFrame(f,camera,0,1,{});
  f.sky={pixels:new Uint32Array(4).fill(0xffe6dcd8),width:2,height:2};
  function shot(mist,lens,light=1.15){
    f.depth.set([1/152,0,2]);f.role.fill(TILE.noShade);f.pixels.fill(0xff685043);
    finishLight(f,{scene,air:{mist},settings:{lens}},light);
    return f.pixels.slice();
  }
  const gap=(a,b)=>Math.max(...[0,8,16].map(k=>Math.abs((a>>>k&255)-(b>>>k&255))));
  for(const lens of [true,false]){
    const clear=shot(0,lens),thick=shot(1,lens);
    assert.ok(gap(thick[0],thick[1])<8,'strong line between sky and fog');
    assert.ok(gap(thick[0],thick[1])<gap(clear[0],clear[1]),'mist increased the seam');
    assert.ok(gap(thick[2],clear[2])<2,'mist painted the foreground');
    assert.deepEqual(shot(0,lens),clear);
    let previous=clear;
    for(let i=1;i<=80;i++){
      const current=shot(i/80,lens);
      for(let j=0;j<3;j++)assert.ok(gap(current[j],previous[j])<=2,'abrupt weather transition');
      previous=current;
    }
  }
});

test('a late mask is redrawn once; undecodable masks or decals cannot become walls',()=>{
  let tries=0;
  const late=new T.Texture();
  late.userData.softwareFallback=()=>{tries++;throw Error('canvas at capacity');};
  const foreground=plane(0x00ff00,-.8),second=plane(0xff0000,-1),back=plane(0x0000ff,-1.5,4,4);
  Object.assign(foreground.material,{map:late,alphaTest:.32});
  Object.assign(second.material,{map:late,transparent:true});
  const setup=fixture(foreground,second,back);
  assert.equal(tries,1);
  assert.equal(setup.world.stats.warnings.length,1);
  assert.equal(setup.world.packets.length,1);
  assert.equal(setup.render().pixels[center],blue);
  // A solid facade without a diffuse image must keep its own albedo.
  back.material.map=new T.Texture();
  assert.equal(fixture(back).render().pixels[center],blue);
});

test('sun dust is depth tested, disabled on low and bounded by drawRange',async()=>{
  const {sunMotes}=await import('../dist/software/beams.js');
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([0,0,-1.95],3));
  g.setAttribute('phase',new T.Float32BufferAttribute([0,.77,.94],3));
  const mat=new T.ShaderMaterial({uniforms:{age:{value:0},tint:{value:new T.Vector3(1,.76,.35)}}});
  const cloud=new T.Points(g,mat);cloud.updateMatrixWorld(true);
  const camera=new T.PerspectiveCamera(60,1,.05,580),f=frame(96,96);
  function paint(q,z){
    cameraFrame(f,camera,q,1,{});f.pixels.fill(0xff121212);f.depth.fill(z);
    sunMotes(f,[cloud]);
    return f.pixels.filter(c=>c!==0xff121212);
  }
  assert.equal(paint(0,0).length,0);
  assert.equal(paint(2,.9).length,0);
  const drawn=paint(2,.2);
  assert.ok(drawn.length>=1&&drawn.length<=4);
  assert.ok(drawn.every(c=>(c&255)>=(c>>>16&255)));
  g.setDrawRange(0,0);assert.equal(paint(2,0).length,0);
  g.setDrawRange(0,1);cloud.visible=false;assert.equal(paint(2,0).length,0);
});

test('a late procedural RGBA replacement works without a second canvas and preserves cutout color',async()=>{
  const {textureBank}=await import('../dist/software/surface.js');
  const bank=textureBank(true),atlas=new T.Texture();
  let calls=0;
  atlas.userData.softwareFallback=()=>{
    calls++;
    const data=new Uint8Array(128*128*4);
    for(let i=0;i<128*128;i++)data[4*i]=255;
    data[0]=0;data[1]=170;data[2]=6;data[3]=255;
    atlas.image={data,width:128,height:128};
  };
  const maps=bank.get(atlas,true);
  assert.equal(bank.get(atlas,true),maps);
  assert.equal(calls,1);
  assert.equal(bank.warnings.length,0);
  assert.deepEqual(maps.map(m=>[m.w,m.h]),[[128,128],[64,64]]);
  const first=maps[1].data[0];
  assert.equal(first>>>24,64);
  assert.equal(first&255,0);
  assert.equal(first>>>8&255,170);
  assert.equal(first>>>16&255,6);
  assert.equal(maps[1].data[1],0);
});

test('staged startup yields before the expensive bakes and never draws a partial scene',async()=>{
  const canvas=()=>({
    width:0,height:0,getContext(){
      return {createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:image=>this.pixels=new Uint32Array(image.data.buffer)};
    }
  });
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,1,.05,480);
  scene.add(camera,plane(0x709057,-1,3,3));
  const game={scene,camera,elapsed:12,settings:{quality:'low',lens:true},mode:'title'};
  const direct=canvas(),interactive=canvas();
  const a=createSoftwareRenderer(direct,T),b=createSoftwareRenderer(interactive,T);
  a.setSize(64,64);b.setSize(64,64);
  a.prepare(game);a.render(scene,camera);
  const progress=[];
  await b.prepare(game,async(percent,name)=>{
    assert.ok(name.length>3);
    progress.push(percent);
    await Promise.resolve();
    b.render(scene,camera);
    assert.equal(interactive.pixels,undefined);
  });
  assert.equal(progress[0],90);assert.equal(progress.at(-1),93);
  assert.deepEqual(progress,[...progress].sort((a,b)=>a-b));
  b.render(scene,camera);
  assert.deepEqual(interactive.pixels,direct.pixels);
  assert.deepEqual(a.info.world,b.info.world);
});

test('the parlor sheen reflects the open wall, window grid and door, not dry tiles or walls',async()=>{
  const {bindGlaze,homeGlaze}=await import('../dist/software/chapel.js');
  const home={width:16,height:15,x0:-19,z0:-33,scale:1};
  const chapel={width:2,height:2,x0:6,z0:-20,scale:1};
  const atlas=Array.from({length:16},()=>[texture(8,8,0xffb8b8b8)]);
  const value=(X,Y,Z,{red=87,y=.14,z=-24}={})=>{
    const x=-13.21,rx=X-x,ry=y-Y,rz=Z-z;
    return homeGlaze(home,x,y,z,rx,ry,rz,rx*rx+ry*ry+rz*rz,red);
  };
  assert.equal(value(-13.18,2.1,-29.18),0);
  bindGlaze({home,chapel},atlas);
  const breach=value(-13.18,2.1,-29.18),door=value(-4.4,1.9,-24);
  const pane=value(-9.65,2.3,-29.18),rail=value(-9.65,2.52,-29.18);
  assert.ok(breach>.05&&door>.09&&pane>.01,JSON.stringify({breach,door,pane,rail}));
  assert.ok(rail<pane*.65);
  assert.equal(value(-16.1,1.9,-29.18),0);
  assert.equal(value(-13.18,2.1,-29.18,{y:.152}),0);
  assert.equal(value(-13.18,2.1,-29.18,{red:26}),0);
  assert.equal(value(-13.18,2.1,-29.18,{z:-20.81}),0);
  atlas[11][0].data.fill(0xff171717);bindGlaze({home,chapel},atlas);
  assert.equal(value(-13.18,2.1,-29.18),0);
});

test('the still-camera plate never persists across an eye, view, quality or visibility change',()=>{
  const front=plane(0xff0000),back=plane(0x0000ff,-12,28,28);
  const a=fixture(front,back);
  const prime=(opts={})=>{
    let f;
    for(let i=0;i<4;i++)f=a.render(opts);
    assert.ok(f.reused>0);
    return f;
  };
  assert.equal(prime().pixels[center],red);
  front.visible=false;
  let f=a.render();
  assert.equal(f.pixels[center],blue);assert.equal(f.reused,0);
  assert.equal(a.render().reused,2);
  front.visible=true;
  f=prime();
  front.geometry.setDrawRange(0,0);
  f=a.render();
  assert.equal(f.pixels[center],blue);assert.equal(f.reused,0);
  front.geometry.setDrawRange(0,Infinity);
  assert.equal(prime().pixels[center],red);
  a.camera.rotation.x=.000001;
  assert.equal(a.render().reused,0);
  prime();a.camera.position.x+=.01;
  assert.equal(a.render().reused,0);
  prime();a.camera.fov=65;a.camera.updateProjectionMatrix();
  assert.equal(a.render().reused,0);
  prime();assert.equal(a.render({quality:1}).reused,0);
  prime();assert.equal(a.render({settings:{motion:false}}).reused,0);
  prime();a.camera.near=1.5;
  f=a.render();
  assert.equal(f.pixels[center],blue);assert.equal(f.reused,0);
});

test('motion, transparencies, cached albedo and illumination stay independent while standing still',()=>{
  const screen=plane(0x82806a,-2,8,8),moving=plane(0xd61b22,-1,.6,.6);
  const overlay=plane(0x3fba20,-.9,.8,.8);
  overlay.material.transparent=true;overlay.material.depthWrite=false;overlay.material.opacity=.52;
  moving.userData.softwareDynamic=true;
  moving.position.x=-.8;overlay.visible=false;
  const a=fixture(screen,overlay,moving);
  const context={settings:{motion:true,lens:true},scene:a.scene,flashlight:{visible:false}};
  const lit=(gain=1.15)=>{
    const f=a.render(context);
    finishLight(f,context,gain);
    return f.pixels[center];
  };
  const neutral=lit();
  for(let i=0;i<5;i++)assert.equal(lit(),neutral);
  assert.ok(a.render().reused>0);
  moving.position.x=0;assert.notEqual(lit(),neutral);
  moving.position.x=.8;assert.equal(lit(),neutral);
  overlay.visible=true;assert.notEqual(lit(),neutral);
  overlay.visible=false;assert.equal(lit(),neutral);
  context.flashlight.visible=true;
  const brighter=lit();
  assert.ok((brighter&255)>(neutral&255));assert.equal(lit(),brighter);
  context.flashlight.visible=false;assert.equal(lit(),neutral);
  assert.notEqual(lit(.68),neutral);assert.equal(lit(),neutral);
  context.settings.lens=false;assert.notEqual(lit(),neutral);
  context.settings.lens=true;assert.equal(lit(),neutral);
  a.scene.fog=new T.FogExp2(0x10e002,.24);assert.notEqual(lit(),neutral);
  a.scene.fog=null;assert.equal(lit(),neutral);
});

test('stationary water reuses geometry but not animated reflection pixels',()=>{
  const pond=plane(0x808080,-4,12,12);
  pond.material.name='District / pond';
  const a=fixture(pond),env=texture(256,64,blue);
  for(let i=0;i<env.data.length;i++)env.data[i]=(i&1)?blue:green;
  const ctx={settings:{motion:true},scene:a.scene,elapsed:0};
  const shot=()=>{
    const f=a.render(ctx);
    f.pond={reflection:env};
    finishLight(f,ctx,1.15);
    return f;
  };
  for(let i=0;i<4;i++)shot();
  const f=shot(),pixels=f.pixels.slice();assert.ok(f.reused>0);
  ctx.elapsed=3;
  const g=shot();
  assert.ok(g.reused>0);
  assert.ok(g.pixels.some((p,i)=>p!==pixels[i]));
});
