/**
 * Regression test: the muted audio path drives real, localized water rings.
 * Supply the path of a local software GLES adapter (outside the game build)
 * to additionally compare real shader framebuffers pixel-by-pixel:
 *   node tools/test-wakes.mjs [gles-adapter.mjs]
 */
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';
import * as T from '../dist/vendor/three.module.js';
import {buildAtmosphere} from '../dist/atmosphere.js';
import {buildStreet} from '../dist/street.js';
import {makeSound,footing} from '../dist/atmosphere/sound.js';
import {CLUES} from '../dist/engine/story.js';
import {PUDDLES} from '../dist/street/layout.js';
import {FOOTBRIDGE} from '../dist/street/footbridge.js';
const w=736,h=414;
let canvas,renderer,gl,info,snap,shutdown,wait;
if(process.argv[2]){
  const api=await import(pathToFileURL(path.resolve(process.argv[2])));
  wait=api.setupDOM(T);
  ({canvas,gl,info,snap,shutdown}=api.createGL(w,h,0));
  renderer=new T.WebGLRenderer({canvas,context:gl,alpha:false,antialias:false,premultipliedAlpha:false});
}
const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,w/h,.05,580);scene.add(camera);
const ctx={THREE:T,scene,camera,renderer:renderer||{},software:false,quality:'high',updates:[],
  colliders:[],vegetation:[],interactables:[],onQuality:[],bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},
  loading:new T.LoadingManager(),collect:()=>{},invalidate(){},settings:{motion:true,quality:'high',exposure:100},
  clues:CLUES,found:new Set(),isFound:()=>false,mode:'play',elapsed:0,landmarks:[],player:{x:0,z:32,yaw:0,pitch:0},
  flashlight:{visible:false},spawn:{x:0,z:32,yaw:0},notify(){},groundHeight:()=>0};
const update=t=>{
  ctx.elapsed=t;
  for(const fn of ctx.updates)fn(.016,t,ctx);
  ctx.air?.update(t,.016);
};
try{
  if(gl)ctx.air=buildAtmosphere(ctx);
  const city=ctx.street=buildStreet(ctx);
  ctx.air?.finishWorld();await wait?.();
  const sound=makeSound(ctx);sound.setVolume(0,0,0);
  const mat=name=>city.children.find(o=>o.material?.name==='District / '+name).material;
  const rings=mat('pond').userData.softwareRipples;
  assert.equal(mat('puddle').userData.softwareRipples,rings);
  assert.equal(rings.length,5);
  const count=()=>rings.filter(v=>v.w>0).length;
  update(0);
  for(const [x,z] of [[0,32],[-14.08,-46.25],[FOOTBRIDGE.x,FOOTBRIDGE.z]]){
    assert.equal(city.ripple(x,z),false,'dry spot caused a pulse');
    Object.assign(ctx.player,{x,z});sound.playSound('step');
    assert.equal(count(),0,'dry footfall caused a ring at '+[x,z]);
  }
  assert.equal(footing(ctx,FOOTBRIDGE.x,FOOTBRIDGE.z),'road');
  assert.equal(city.ripple(NaN,17),false);
  for(const [i,p] of PUDDLES.entries()){
    if(!p.pond)assert(city.ripple(p.x,p.z),i+' does not disturb water');
  }
  assert.equal(count(),4);
  ctx.settings.motion=false;update(.07);
  assert.equal(count(),0);assert.equal(city.ripple(-.565,28.072),false);
  ctx.settings.motion=true;
  const folder=process.env.QD_TEST_OUT;
  if(folder)await fs.mkdir(folder,{recursive:true});
  const capture=(where,mark)=>{
    renderer.render(scene,camera);
    const bytes=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    if(folder)snap(path.join(folder,where+'-'+mark+'.png'));
    return bytes;
  };
  for(const [where,x,z,ox,oy,oz] of [['road',-.565,28.072,-.35,1.64,29.3],
    ['shore',-16.69,-46.925,-16.22,1.57,-45.997]]){
    ctx.quality='low';
    camera.position.set(ox,oy,oz);
    camera.lookAt(x,.02,z);camera.updateMatrixWorld();
    Object.assign(ctx.player,{x,z});
    update(.09);
    sound.playSound('running');
    assert.equal(count(),1,'expected one muted run pulse at '+where);
    const v=rings.find(a=>a.w>0);
    assert(v.w>.85&&v.w<1.27);
    assert.equal(v.z,.09);
    assert(Math.hypot(v.x-x,v.y-z)<.15);
    const strength=v.w;
    for(const age of [.12,.42,.763,1.339]){
      update(.09+age);
      assert.equal(count(),1);
      if(!gl)continue;
      v.w=0;
      const a=capture(where,'base-'+age);
      v.w=strength;
      const b=capture(where,'ring-'+age);
      let changed=0,peak=0,total=0;
      for(let j=0;j<a.length;j+=4){
        const d=Math.max(Math.abs(a[j]-b[j]),Math.abs(a[j+1]-b[j+1]),Math.abs(a[j+2]-b[j+2]));
        if(d>2)changed++;
        peak=Math.max(peak,d);total+=d;
      }
      console.log({where,age,changed,peak,total});
      if(age>.3&&age<1)assert(changed>80,'not visible: '+where);
      assert(changed<w*h*.5,'not localized: '+where);
    }
    update(1.799);assert.equal(count(),0,'stale pulse');
  }
  if(gl){
    assert.deepEqual(info.failed,[]);
    assert.deepEqual(info.glErrors,[]);
  }
  console.info('✓ Real footstep integration, deck filtering, lifetime and motion settings');
}finally{
  renderer?.dispose();
  shutdown?.();
}
