/*
 * Offline scene regression helper. No browser server, automation, GL or
 * device required. Uses the same software rendering code as the live game.
 * Optional dev dependency: @napi-rs/canvas. Outputs go outside the checkout.
 * node tests/frames.mjs spawn chapel park
 */
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {readFile,writeFile,mkdir,access} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import * as THREE from '../dist/vendor/three.module.js';
import {createSoftwareRenderer} from '../dist/software.js';
import {buildAtmosphere} from '../dist/atmosphere.js';
import {buildStreet} from '../dist/street.js';
import {buildInteriors} from '../dist/interiors.js';
import {CLUES} from '../dist/engine/story.js';
import {repairAssets} from '../dist/engine/loading.js';
const require=createRequire(import.meta.url);
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const root=fileURLToPath(new URL('../dist/',import.meta.url));
const dest=resolve(process.env.FRAME_DIR||join(tmpdir(),'quiet-district-frames'));
const width=Number(process.env.WIDTH)||1280,height=Number(process.env.HEIGHT)||800;
const quality=process.env.QUALITY||'high';
const mode=process.env.PHOTO==='1'?'photo':'play';
const frames=Math.max(1,Math.min(120,Number(process.env.FRAMES)||1));
const shots={
 spawn:[0,1.64,32,0,.018],ground:[0,1.64,30,0,-.27],cars:[0,1.64,20,0,.015],cross:[0,1.64,1.2,.72,.08],
 alley:[-12,1.64,-5.7,.26,.02],bag:[-13.2,1.64,-12.5,Math.PI/2,-.12],
 home:[-13,1.80,-20.4,0,.08],card:[-8.3,1.64,-26.5,0,-.17],
 chapel:[7.2,1.62,-12.1,-Math.PI/2,.09],crane:[23.25,1.64,-12,-Math.PI/2,-.23],
 nave:[11.2,1.64,-11.2,-1.47,.18],rose:[20,1.64,-12.1,-Math.PI/2,.45],
 hall2:[-8.84,1.78,-22.3,.495,.06],gate:[-13,1.78,-30,0,.05],arch:[3.49,1.64,-37.26,-.157,.115],
 approach:[5.3,1.64,-39,.06,.153],pier:[-14.08,1.81,-46.7,0,.15],
 park:[-13,1.64,-34,0,.07],grove:[6,1.64,-36,0,.09],giraffe:[4,1.64,-43,-.10,.26],
 bridge:[-26.77,1.64,-44.12,-.067,-.17],family:[-14.08,1.81,-46.41,-.35,.092],
 puddle:[0,1.64,30,.211,-.75],wade:[-11.46,1.44,-46.24,0,-.96],
 pond:[-4,1.64,-46,.78,.06],skyline:[6,1.64,-56,0,.24],greenhouse:[9.5,1.64,-23,0,.10]
};
if(process.env.POSE)shots.custom=process.env.POSE.split(',').map(Number);
const names=process.argv.slice(2).length?process.argv.slice(2):Object.keys(shots);
await mkdir(dest,{recursive:true});
const jobs=[];
const chooseFiles=key=>new Set((process.env[key]||'').split(',').filter(Boolean));
const fail=chooseFiles('FAIL_IMAGES'),late=chooseFiles('LATE_IMAGES'),faults=[];
const matches=(list,file)=>list.has('*')||list.has(file.split('/').at(-1));
globalThis.OffscreenCanvas=class {constructor(w,h){return createCanvas(w,h);}};
globalThis.document={createElement(type){
  if(type==='canvas')return createCanvas(1,1);
  throw new Error('Unsupported render element: '+type);
},createElementNS(ns,type){return this.createElement(type);}};
THREE.TextureLoader.prototype.load=function(url,success,_progress,onError) {
  const texture=new THREE.Texture();
  const job=(async()=>{
    try {
      const file=url.startsWith('file:')?fileURLToPath(url):join(root,url);
      if(!file.startsWith(root))throw new Error('Unexpected nonlocal texture URL');
      // Project-local fault injection only. A late image has called neither
      // callback by the time the scene must open, an error calls onError.
      if(matches(late,file)){faults.push(['pending',file]);return;}
      if(matches(fail,file)){
        faults.push(['rejected',file]);
        await Promise.resolve();
        onError?.(new Error('Synthetic local decode failure'));return;
      }
      const pixels=await loadImage(await readFile(file));
      texture.image=pixels;texture.needsUpdate=true;
      success?.(texture);
    }catch(error){onError?.(error);throw error;}
  })();
  jobs.push(job);return texture;
};
let t=performance.now();
const canvas=createCanvas(width,height);
const renderer=createSoftwareRenderer(canvas,THREE);
const camera=new THREE.PerspectiveCamera(Number(process.env.FOV)||64,width/height,.045,580);
const scene=new THREE.Scene();scene.add(camera);
const ctx={THREE,renderer,camera,scene,loading:THREE.DefaultLoadingManager,
  bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},quality,settings:{quality,lens:process.env.LENS!=='0'},software:true,mobile:process.env.MOBILE==='1',
  colliders:[],interactables:[],landmarks:[],updates:[],onQuality:[],vegetation:[],
  clues:CLUES,found:new Set(process.env.FOUND==='1'?CLUES.map(c=>c.id):[]),
  elapsed:7,mode,groundHeight:()=>0,isFound:id=>ctx.found.has(id),notify:()=>{},invalidate:()=>{},
  spawn:{x:0,z:32,yaw:0},flashlight:{visible:process.env.LAMP==='1'},player:{x:0,z:32}
};
renderer.setPixelRatio(quality==='high'?1:quality==='medium'?.8:.62);
renderer.setSize(width,height);
camera.position.set(0,1.64,32);
ctx.air=buildAtmosphere(ctx);
ctx.street=await buildStreet(ctx);
ctx.interiors=await buildInteriors(ctx);
const wildlife=join(root,'giraffe.js');
if(await access(wildlife).then(()=>true,()=>false) && process.env.NOGIRAFFE!=='1'){
  ctx.giraffe=await (await import(pathToFileURL(wildlife))).buildGiraffe(ctx);
}
ctx.air.finishWorld();await Promise.all(jobs);
if(process.env.FINALE==='1'){
  for(const c of CLUES)ctx.found.add(c.id);
  ctx.found.add('giraffe');
}
if(process.env.REPAIR!=='0'){
  const errors=repairAssets(ctx);if(errors.length)throw Error(errors.join('; '));
}
const materialTime=performance.now();
let lastStage=materialTime;
const progress=process.env.STAGED==='1'?async(percent,name)=>{
  const at=performance.now();
  console.log('Progress',percent,name,Math.round(at-lastStage)+' ms');lastStage=at;
  await new Promise(resolve=>setImmediate(resolve));
}:undefined;
await renderer.prepare(ctx,progress);
console.log('Build ms',Math.round(materialTime-t),'prepare ms',Math.round(performance.now()-materialTime),'size',canvas.width,canvas.height,'colliders',ctx.colliders.length);
console.log(renderer.info.world);
if(late.size||fail.size){
  if(!faults.length)throw Error('No matching images in this quality preset');
  const canopy=faults.some(([,name])=>name.includes('/canopy'));
  let masked=0;
  scene.traverse(o=>{
    if(o.geometry?.attributes.flex&&o.material?.map?.image?.width)masked++;
  });
  if(canopy&&!masked)throw Error('No usable foliage after a delayed or failed atlas request');
  console.log('Fault results',faults.length,'images affected;',masked,'masked plant groups usable');
}
for(const label of names) {
  if(!Object.hasOwn(shots,label))throw new Error('Unknown view: '+label);
  const [x,y,z,yaw,pitch]=shots[label];camera.position.set(x,y,z);camera.rotation.set(pitch,yaw,0,'YXZ');
  Object.assign(ctx.player,{x,z,yaw,pitch});
  const times=[],cpuTimes=[];
  const setPose=()=>{ctx.air.update(ctx.elapsed,1/30);
    for(const fn of ctx.updates)fn(1/30,ctx.elapsed,ctx);};
  if(process.env.PET==='1'&&ctx.giraffe?.interaction) {
    ctx.giraffe.interaction.action();
    for(let i=0;i<Math.round(30*(Number(process.env.PET_TIME)||2.8));i++){ctx.elapsed+=1/30;setPose();}
  }
  if(process.env.RIPPLE==='1'){
    const [u,v]=label==='puddle'?[-.565,28.072]:[-11.46,-47.16];
    if(!ctx.street.ripple(u,v,1.16))throw new Error('No water at test point');
  }
  for(let i=0;i<frames;i++) {
    const start=process.threadCpuUsage?.();
    t=performance.now();ctx.elapsed+=1/30;setPose();
    renderer.render(scene,camera);times.push(performance.now()-t);
    if(start){const used=process.threadCpuUsage(start);cpuTimes.push((used.user+used.system)*.001);}
  }
  times.sort((a,b)=>a-b);cpuTimes.sort((a,b)=>a-b);
  console.log(label,renderer.info.render.triangles,'tris, median',times[times.length>>1].toFixed(2)+'ms, p90',times[Math.floor(times.length*.9)].toFixed(2)+'ms',cpuTimes.length?'cpu '+cpuTimes[frames>>1].toFixed(2)+'ms':'');
  let output=canvas;
  if(process.env.SHUTTER==='1'){
    const at=performance.now();
    output=renderer.captureFrame(scene,camera);
    if(!output)throw new Error('High-resolution shutter fell back to the preview');
    console.log('Shutter',output.width,output.height,'in',Math.round(performance.now()-at),'ms');
  }
  await writeFile(join(dest,label+'.png'),output.toBuffer('image/png'));
}
console.log(dest);
