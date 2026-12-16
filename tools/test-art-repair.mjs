/*
 * Simulate an interrupted delivery of every exterior WebP, followed by
 * successful late arrivals. An optional GLES adapter additionally validates
 * the real texture storage transition (1×1 to full-resolution mip chains).
 *   node tools/test-art-repair.mjs [gles-adapter.mjs]
 */
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import * as T from '../dist/vendor/three.module.js';
import {buildStreet} from '../dist/street.js';

const w=504,h=315;
let wait,gl,info,renderer,shutdown;
if(process.argv[2]){
  const api=await import(pathToFileURL(resolve(process.argv[2])));
  wait=api.setupDOM(T);
  const driver=api.createGL(w,h,0);
  ({gl,info,shutdown}=driver);
  renderer=new T.WebGLRenderer({canvas:driver.canvas,context:gl,alpha:false,antialias:false,premultipliedAlpha:false});
  renderer.toneMapping=T.ACESFilmicToneMapping;
}else{
  renderer={isWebGLRenderer:true};
  globalThis.document={createElementNS(){
    const brush={value:null,fillRect(){this.value=this.fillStyle;}};
    return {getContext:()=>brush};
  }};
}
const actual=T.ImageLoader.prototype.load;
const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,w/h,.045,580);
scene.background=new T.Color(0xd3ddd8);
const sun=new T.DirectionalLight(0xffe6c1,2.1);
sun.position.set(34,31,-24);
scene.add(camera,sun,sun.target,new T.HemisphereLight(0xdce9fe,0x897157,2));
camera.position.set(0,1.64,32);camera.lookAt(0,1.93,14);
const pending=[];
T.ImageLoader.prototype.load=function(url,success,progress,error){
  pending.push({url,now:()=>{
    if(gl)actual.call(this,url,success,progress,error);
    else success({width:512,height:512});
  }});
};
let invalidated=0,shadows=0;
const ctx={THREE:T,scene,camera,renderer,quality:'high',air:{sun,refreshShadows(){shadows++;}},
  invalidate(){invalidated++;},groundHeight:()=>0,loading:new T.LoadingManager(),
  settings:{motion:false},elapsed:1.75,updates:[],onQuality:[],software:false};
const render=()=>{
  if(!gl)return;
  ctx.street.visibility();
  renderer.render(scene,camera);
  const data=new Uint8Array(w*h*4);
  gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
  return data;
};
try{
  const root=ctx.street=buildStreet(ctx);
  const maps=new Map();
  for(const {material:m} of root.children){
    for(const t of [m.map,m.normalMap,...Object.values(m.userData)])if(t?.isTexture)maps.set(t.name.slice(11),t);
  }
  assert.equal(maps.size,ctx.streetStats.images);
  assert.equal(pending.length,maps.size);
  assert.equal(root.repairAssets(),maps.size);
  assert.equal(root.repairAssets(),0,'repair must be idempotent');
  const transparent=['signs','marks','mesh','plates','shades','bills'];
  let disposed=0;
  for(const [id,map] of maps){
    assert(map.userData.streetPixel);
    assert.equal(map.image.width,1);assert.equal(map.image.height,1);
    const brush=map.image.getContext('2d');
    const opaque=gl?brush.getImageData(0,0,1,1).data[3]===255:!!brush.value;
    assert.equal(opaque,!transparent.includes(id),id+' wrong placeholder alpha');
    if(id.endsWith('-n')){
      if(gl)assert.deepEqual([...brush.getImageData(0,0,1,1).data],[128,128,255,255]);
      else assert.equal(brush.value,'#8080ff');
    }
    map.addEventListener('dispose',()=>disposed++);
  }
  const fallback=render();
  for(const job of pending)if(!job.url.endsWith('/tread-n.webp'))job.now();
  await wait?.();
  assert.equal(shadows,transparent.length);
  assert.equal(invalidated,maps.size-1);
  assert.equal(disposed,maps.size-1);
  assert.equal(root.repairAssets(),0);
  for(const [id,map] of maps){
    if(id==='tread-n')assert.equal(map.image.width,1,'unavailable map lost its fallback');
    else assert(!map.userData.streetPixel&&map.image.width>1&&map.image.height>1,id+' late image missing');
  }
  if(gl){
    const full=render();
    let changed=0,lit=0;
    for(let i=0;i<full.length;i+=4){
      if(fallback[i]+fallback[i+1]+fallback[i+2]>55)lit++;
      if(full[i]!==fallback[i]||full[i+1]!==fallback[i+1]||full[i+2]!==fallback[i+2])changed++;
    }
    assert(lit>w*h*.53,'unlit fallback');
    assert(changed>w*h*.15,'late upload did not reach framebuffer');
    assert.equal(info.glErrors.length+info.failed.length,0);
    console.log('Late GPU upload changed',changed,'pixels; no shader or GL errors.');
  }
  const software=buildStreet({THREE:T,scene:new T.Scene(),camera,renderer,software:true});
  assert.equal(software.repairAssets,undefined,'software retains its own fallback policy');
  console.log('Pass:',maps.size,'unresolved textures,',invalidated,'late replacements, 1 still missing,',shadows,'mask refreshes.');
}finally{
  T.ImageLoader.prototype.load=actual;
  renderer.dispose?.();shutdown?.();
}
