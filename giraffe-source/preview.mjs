/* Offline encounter captures. Shared production renderer, real player and camera.
 * Default: node preview.mjs meadow step. Optional STAGE=1 selects work/stage.
 * This standalone QA helper is not shipped with the browser application.
 */
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import * as T from '../dist/vendor/three.module.js';
import {fieldViews,alternatives,placeField} from './fieldbook.mjs';
import {photoPage} from '../dist/engine/album.js';
import {Walker} from '../dist/engine/physics.js';
import {CLUES,defaultSettings} from '../dist/engine/story.js';
import {screenFov,prepareView} from '../dist/engine/graphics.js';
import {prepareSurfaces} from '../dist/engine/surfaces.js';
import {createEncounter} from '../dist/engine/encounter.js';
import {buildAtmosphere} from '../dist/atmosphere.js';
import {buildStreet} from '../dist/street.js';
import {buildInteriors} from '../dist/interiors.js';
import {createLens} from '../dist/engine/lens.js';
import {createSoftwareRenderer} from '../dist/software.js';
const env=process.env;
const dir=fileURLToPath(new URL('./',import.meta.url));
const root=path.resolve(dir,'../dist'),stage=path.resolve(dir,'work/stage/dist');
const wildlife=env.STAGE==='1'?stage:root;
const {buildGiraffe}=await import(pathToFileURL(path.join(wildlife,'giraffe.js')));
const require=createRequire(import.meta.url);
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const width=+env.WIDTH||960,height=+env.HEIGHT||540,aspect=width/height;
const quality=env.Q||'high',soft=!env.GLES;
const dest=path.resolve(dir,'work',env.OUT||(soft?'software':'gles'));
if(!dest.startsWith(path.resolve(dir,'work')+path.sep))throw new Error('Use an output folder under work/');
fs.mkdirSync(dest,{recursive:true});
const shots={
  glimpse:[1.6,-33.95,.069],arch:[3.49,-37.26,.125],meadow:[4,-43,.28],
  step:[4.35,-44.95,.24],close:[4.15,-45.67,.35],under:[4.4,-46.8,.67],
  front:[1.5,-47.87,.22],nose:[2.78,-47.5,.34],rear:[9.6,-49.35,.20],
  east:[8.95,-44.7,.26],back:[5.5,-52.55,.27],far:[4.23,-42.55,.21],
  crouch:[4.35,-44.95,.35,1.06],inspect:[4.13,-44.2,.41]
};
const field=env.FIELD==='1',far=env.HERD==='1',fixed=env.FIXED==='1'||field;
const booklet={...fieldViews,...alternatives};
if(field&&(env.DETAIL||env.VIEW||env.STEPS||env.PAN))throw new Error('Use natural field positions and timing');
const shore={
  tracks:[4.12,1.64,-38.81,4.0,0,-41.15],
  earth:[4.1,1.06,-40.46,4.21,.01,-40.82],
  trail:[4.06,1.64,-39.55,4.15,.02,-42.34],
  shade:[3.755,1.64,-37.72,4.23,1.58,-47.58],
  panorama:[-11.6,3.8,-39.8,-5.8,4.2,-69.1],
  pier:[-14.08,1.83,-46.41,-5.8,4.2,-69.1],
  floor:[-14.08,1.81,-46.7,-9.6,2.2,-71.2],
  river:[-9,1.64,-63,-9,2.2,-71.8],
  bank:[-5,1.64,-62.2,-5,2,-72],
  fence:[-10,1.64,-69.5,-10,2.3,-73.5],
  eastbank:[-3.48,1.64,-67.5,-6.5,2.8,-72.1],
  profile:[-8.6,1.64,-65.5,-8.6,3.24,-72.25],
  parkarch:[3.49,1.64,-37.26,5.24,2.55,-47.83],
  lookback:[4.35,1.64,-44.95,-5.8,4.2,-69.1]
};
const steps=(env.STEPS||'0,1.4,2.52,3.8,5.6').split(',').map(Number).sort((a,b)=>a-b);
const poses=process.argv.slice(2);if(!poses.length)poses.push(...(field?Object.keys(fieldViews):['meadow']));
const canvas=()=>{const c=createCanvas(1,1);c.style={};c.addEventListener=()=>{};c.removeEventListener=()=>{};return c;};
globalThis.OffscreenCanvas=class{constructor(w,h){return createCanvas(w,h)}};
globalThis.document={
  createElement(t){if(t==='canvas')return canvas();throw Error('Missing local element '+t)},
  createElementNS(_,t){return this.createElement(t)},
  baseURI:pathToFileURL(root+path.sep).href};
globalThis.window={innerWidth:width,innerHeight:height,devicePixelRatio:1,addEventListener(){},removeEventListener(){}};
globalThis.self={requestAnimationFrame:()=>0,cancelAnimationFrame:()=>{}};
const jobs=[],delayed=[];
const missing=new Set((env.MISS||'').split(',').filter(Boolean));
function source(url){
  const u=new URL(String(url),globalThis.document.baseURI);
  if(u.protocol!=='file:')throw Error('Expected local project assets');
  const filename=path.resolve(fileURLToPath(u));
  if(![root,wildlife].some(p=>filename.startsWith(p+path.sep)))throw Error('Asset not part of local build');
  return filename;
}
globalThis.fetch=async url=>new Response(fs.readFileSync(source(url.url||url)),{status:200});
T.ImageLoader.prototype.load=function(url,success,progress,error){
  const filename=source(String(this.path||'')+String(url));
  const c=canvas();this.manager?.itemStart(filename);
  const miss=filename.includes(path.sep+path.join('assets','giraffe')+path.sep)&&
    (missing.has('all')||missing.has(path.basename(filename,'.webp')));
  if(miss&&env.LATE!=='1'){
    error?.(new Error('Deliberate local atlas omission'));this.manager?.itemError(filename);
    this.manager?.itemEnd(filename);return c;
  }
  jobs.push(loadImage(fs.readFileSync(filename)).then(img=>{
    c.width=img.width;c.height=img.height;
    c.getContext('2d').drawImage(img,0,0);
    const arrive=()=>{success?.(c);this.manager?.itemEnd(filename);};
    if(miss)delayed.push(arrive);else arrive();
  }).catch(e=>{error?.(e);this.manager?.itemError(filename);throw e;}));
  return c;
};
let renderer,save,gl;
if(soft){
  const surface=createCanvas(width,height);
  renderer=createSoftwareRenderer(surface,T);
  renderer.setPixelRatio(quality==='high'?1:quality==='medium'?.8:.62);
  renderer.setSize(width,height);
  save=file=>fs.writeFileSync(file,surface.toBuffer('image/png'));
}else{
  const {createGL}=await import(pathToFileURL(path.resolve(env.GLES)));
  const aa=+env.AA||0;
  gl=createGL(width,height,aa);
  renderer=new T.WebGLRenderer({canvas:gl.canvas,context:gl.gl,alpha:false,antialias:aa>0,premultipliedAlpha:false});
  save=gl.snap;
}
try{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(screenFov(+env.FOV||64,aspect),aspect,.045,580);
  scene.add(camera);camera.position.set(0,1.64,32);
  const ctx={THREE:T,scene,camera,renderer,software:soft,mobile:env.MOBILE==='1',quality,updates:[],colliders:[],
    vegetation:[],interactables:[],onQuality:[],bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},
    loading:new T.LoadingManager(),collect:id=>{if(id==='giraffe'&&env.FINALE==='1')ctx.mode='finale';return true;},invalidate(){},
    settings:{...defaultSettings(),motion:env.MOTION!=='0',follow:env.FOLLOW!=='0',quality,exposure:100,lens:env.LENS==='1'},
    clues:CLUES,found:new Set(CLUES.map(c=>c.id)),isFound:id=>ctx.found.has(id),mode:'play',elapsed:0,landmarks:[],
    flashlight:{visible:false},spawn:{x:0,z:32,yaw:0,pitch:.018},notify(){},groundHeight:()=>0};
  const p=ctx.player=new Walker(ctx);
  const air=ctx.air=buildAtmosphere(ctx);
  ctx.street=await buildStreet(ctx);
  ctx.interiors=await buildInteriors(ctx);
  const animal=ctx.giraffe=await buildGiraffe(ctx);
  air.finishWorld();
  const follow=createEncounter(ctx);
  await Promise.all(jobs);
  const begin=performance.now();
  animal.repairAssets?.();
  const recovered=performance.now()-begin;
  if(missing.size){
    const materials=[animal.skin,animal.face,animal.crossing?.adult,animal.gesture.hand,animal.gesture.coat];
    console.log('recovery',recovered.toFixed(2)+'ms',
      materials.map(m=>m.material.map?.name||m.material.color.getHexString()));
  }
  if(ctx.mobile&&!soft)console.log('mobile maps:',prepareSurfaces(ctx));
  if(soft)await renderer.prepare(ctx);
  if(delayed.length){for(const receive of delayed)receive();console.log('late',delayed.length);}
  const lens=createLens(ctx);
  const baseExposure=renderer.toneMappingExposure;
  if(env.INTRO==='1') {
    ctx.mode='title';
    p.place(ctx.spawn);p.syncCamera(ctx.settings);air.update(0,0);
    animal.update(0,0);lens.render();
    // In the game the title remains live after its first sun-shadow pass.
    // In a diagnostic jumping straight to t=+10 s, warm that frame too:
    // r170 caches shadow casters for the next projection by frame number.
    if(!soft&&env.ONE_TITLE_FRAME!=='1')lens.render();
    ctx.mode='play';
  }
  const rate=+env.RATE||30,dt=1/rate;
  const tick=()=>{
    ctx.elapsed+=dt;
    p.syncCamera(ctx.settings);
    for(const fn of ctx.updates)fn(dt,ctx.elapsed,ctx);
    follow.update(dt);
    animal.visibility?.();
    if(env.RENDER_TICKS==='1'){
      prepareView(ctx,dt);lens.render();
    }
  };
  for(const name of poses){
    if(!/^[-.,a-zA-Z0-9]+$/.test(name))throw Error('Invalid pose label');
    const view=field?booklet[name]:null;
    if(field&&!view)throw new Error('Unknown field view: '+name);
    const focus=field?null:(far||fixed)?(shore[name]||name.split(',').map(Number)):null;
    const [x,z,pitch=0,eye=1.64]=focus?[
      focus[0],focus[2],Math.atan2(focus[4]-focus[1],Math.hypot(focus[0]-focus[3],focus[2]-focus[5])),focus[1]
    ]:view?[view.x,view.z]:(shots[name]||name.split(',').map(Number));
    if(!(Number.isFinite(x+z+pitch+eye)))throw Error('Unknown view: '+name);
    renderer.toneMappingExposure=baseExposure;
    follow.cancel();ctx.mode='title';animal.update(.01,ctx.elapsed);ctx.mode='play';
    const item=animal.interaction;
    if(view){
      camera.fov=screenFov(ctx.settings.fov,aspect);camera.updateProjectionMatrix();
      placeField(ctx,view);
    }else{
      p.place({x,z,yaw:focus?Math.atan2(x-focus[3],z-focus[5]):Math.atan2(x-item.x,z-item.z),pitch});
      p.standing=eye-(focus?p.floor:0);
    }
    ctx.elapsed=+env.T||7;
    ctx.found.delete('giraffe');
    for(let i=0;i<rate*2;i++)tick();
    if(far||view?.after){ctx.found.add('giraffe');tick();}
    else if(!fixed){follow.start(item);item.action();}
    let index=0;
    for(const at of view?[view.after||0]:steps){
      while(index<Math.round(at*rate)){tick();index++;}
      if(env.PHOTO==='1'||view){
        ctx.mode='photo';camera.fov=+env.ZOOM||view?.fov||38;camera.updateProjectionMatrix();p.syncCamera(ctx.settings);
        const light=+env.LIGHT||view?.light||100;
        if(light<50||light>180||!Number.isInteger(light))throw Error('Photo light range 50–180%');
        renderer.toneMappingExposure=baseExposure*light/100;
        if(env.PAN&&!field){
          const [yaw,pitch]=env.PAN.split(',').map(Number);
          p.aim(yaw,pitch);p.syncCamera(ctx.settings);
        }
        if(env.SUBJECT&&!field){
          const [a,b,c]=env.SUBJECT.split(',').map(Number);
          const goal=animal.skull.localToWorld(new T.Vector3(a,b,c));
          const dx=p.x-goal.x,dz=p.z-goal.z;
          p.aim(Math.atan2(dx,dz)-p.yaw,Math.atan2(goal.y-camera.position.y,Math.hypot(dx,dz))-p.pitch);
          p.syncCamera(ctx.settings);
          console.log('photo',photoPage(ctx).id,[p.x,p.z,p.yaw,p.pitch]);
        }
      }
      if(env.DETAIL){
        const [cx,cy,cz,tx,ty,tz,fov=38]=env.DETAIL.split(',').map(Number);
        const eye=animal.skull.localToWorld(new T.Vector3(cx,cy,cz));
        const target=animal.skull.localToWorld(new T.Vector3(tx,ty,tz));
        camera.position.copy(eye);camera.fov=fov;camera.updateProjectionMatrix();camera.lookAt(target);
        camera.updateMatrixWorld();animal.gesture.root.visible=false;
      }
      if(env.VIEW){
        const [cx,cy,cz,tx,ty,tz,fov=64]=env.VIEW.split(',').map(Number);
        camera.position.set(cx,cy,cz);camera.fov=fov;camera.updateProjectionMatrix();camera.lookAt(tx,ty,tz);
        camera.updateMatrixWorld();animal.gesture.root.visible=false;
      }
      if(env.SHADOW==='1')air.refreshShadows?.();
      animal.visibility?.();
      prepareView(ctx,ctx.mode==='photo'?0:dt);
      const tag=view?name:name+'-'+String(Math.round(at*100)).padStart(3,'0');
      lens.render();
      const file=path.join(dest,tag+'.png');
      const shutter=soft&&env.SHUTTER==='1'?renderer.captureFrame(scene,camera):null;
      if(shutter)fs.writeFileSync(file,shutter.toBuffer('image/png'));
      else save(file);
      if(view){
        const id=photoPage(ctx).id;
        console.log(tag,id===view.page?'page OK':('page mismatch: '+id),camera.fov+'°',Math.round(100*renderer.toneMappingExposure/baseExposure)+'%',
          'eye',camera.position.y.toFixed(3),'yaw',p.yaw.toFixed(5),'pitch',p.pitch.toFixed(5),
          'pixels',shutter?.width??renderer.domElement?.width,shutter?.height??renderer.domElement?.height);
        continue;
      }
      if(env.COMPARE_LOD==='1'){
        const proxy=animal.crossing?.distant?.mesh;
        if(!proxy)throw Error('No proxy to compare');
        const simpler=proxy.visible;
        const mode=ctx.mode,tri=renderer.info.render.triangles,draw=renderer.info.render.calls;
        ctx.mode='photo';animal.visibility();ctx.mode=mode;
        renderer.info.reset?.();lens.render();
        const file=path.join(dest,tag+'-full.png');save(file);
        const delta=[renderer.info.render.triangles-tri,renderer.info.render.calls-draw];
        const diff=await difference(path.join(dest,tag+'.png'),file);
        console.log(tag,simpler,'saved',delta, 'distance',camera.position.distanceTo(animal.root.position).toFixed(2),diff);
        if(env.BENCH&&simpler){
          const toggle={set visible(high){
            ctx.mode=high?'photo':'play';animal.visibility();ctx.mode=mode;
          }};
          benchmark(+env.BENCH,toggle,lens,renderer,gl);
        }
        animal.visibility();
        continue;
      }
      if(env.PROFILE_HERO==='1'){
        const group=animal.root,shown=group.visible;
        const pathOn=path.join(dest,tag+'-on.png'),pathOff=path.join(dest,tag+'-off.png');
        const info={};
        for(const [visible,file] of [[false,pathOff],[true,pathOn]]){
          group.visible=visible;
          renderer.info.reset?.();lens.render();save(file);
          info[visible]=[renderer.info.render.triangles,renderer.info.render.calls];
        }
        const changes=await difference(pathOff,pathOn);
        console.log(tag,shown,'delta tris/draws',info[true].map((n,k)=>n-info[false][k]),
          'distance',camera.position.distanceTo(group.position).toFixed(2),changes);
        if(env.BENCH)benchmark(+env.BENCH,group,lens,renderer,gl);
        group.visible=shown;
        continue;
      }
      if(far&&animal.crossing){
        const {adult,calf,root:group}=animal.crossing;
        console.log(tag,group.visible,'x',adult.position.x.toFixed(2),calf.position.x.toFixed(2),
          'y',adult.position.y.toFixed(2),calf.position.y.toFixed(2),'triangles',renderer.info.render.triangles);
        if(env.BENCH)benchmark(+env.BENCH,group,lens,renderer,gl);
        continue;
      }
      const nose=animal.skull.localToWorld(new T.Vector3(-.6,-.16,0));
      const d=nose.distanceTo(camera.position);
      const point=nose.project(camera);
      console.log(tag,(d).toFixed(2)+'m',((1+point.x)*.5).toFixed(2),((1-point.y)*.5).toFixed(2),
        'framing',follow.active,'triangles',renderer.info.render.triangles);
    }
  }
  lens.dispose();
  if(gl){
    const status=gl.info;
    console.log(status.hardware,'programs',status.programs,'draws',status.drawCalls,'failures',status.failed,'errors',status.glErrors);
    if(status.failed.length||status.glErrors.length)process.exitCode=2;
    renderer.dispose();
  }
}finally{gl?.shutdown();}


function benchmark(count,group,lens,renderer,gl) {
  const values=[[],[]],cpu=[[],[]],geometry=[0,0],calls=[0,0];
  const median=v=>[...v].sort((a,b)=>a-b)[Math.floor(v.length/2)];
  const pair=[];
  for(let k=-4;k<count;k++) {
    const sample=[];
    for(const enabled of k%2?[1,0]:[0,1]) {
      group.visible=!!enabled;
      renderer.info.reset?.();
      const before=process.threadCpuUsage?.(),start=performance.now();
      lens.render();
      gl?.gl.finish?.();
      const time=performance.now()-start,dt=before&&process.threadCpuUsage(before);
      const n=dt?(dt.user+dt.system)/1000:time;
      if(k<0)continue;
      sample[enabled]=time;
      values[enabled].push(time);cpu[enabled].push(n);
      geometry[enabled]=renderer.info.render.triangles;
      calls[enabled]=renderer.info.render.calls;
    }
    if(k>=0)pair.push(sample[1]-sample[0]);
  }
  group.visible=true;
  const [base,live]=values.map(median);
  console.log('benchmark pairs:',count,'tri',geometry,'calls',calls,
    'wall median',base.toFixed(3),live.toFixed(3),
    'paired delta',median(pair).toFixed(3),'ms', (100*median(pair)/base).toFixed(2)+'%',
    'CPU median',cpu.map(median).map(a=>a.toFixed(3)));
}

async function difference(pathOff,pathOn) {
  const images=await Promise.all([pathOff,pathOn].map(file=>loadImage(fs.readFileSync(file))));
  const {width:w,height:h}=images[0];
  const canvas=createCanvas(w,h),c=canvas.getContext('2d');
  const [a,b]=images.map(im=>{c.clearRect(0,0,w,h);c.drawImage(im,0,0);return c.getImageData(0,0,w,h).data;});
  let changed=0,readable=0,maxDelta=0,total=0;
  for(let i=0;i<a.length;i+=4){
    const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
    if(d>0)changed++;
    if(d>4)readable++;
    maxDelta=Math.max(d,maxDelta);total+=d;
  }
  return {changed,readable,maxDelta,total};
}
