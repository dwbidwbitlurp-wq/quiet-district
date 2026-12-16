/*
 * Export the live, HUD-free opening shot. The game itself never loads this
 * tool. In a WebGL2 authoring page, import renderCover('wide'|'tall') and
 * save the returned canvas. The Node CLI uses the game's CPU renderer and
 * @napi-rs/canvas, or encodes existing lossless exports of those same views.
 */
import * as THREE from '../dist/vendor/three.module.js';
import {CLUES,defaultSettings} from '../dist/engine/story.js';
import {screenFov,addLamp,prepareView,TITLE_FOV,titlePose} from '../dist/engine/graphics.js';
import {prepareSurfaces} from '../dist/engine/surfaces.js';
import {createAssetQueue} from '../dist/engine/loading.js';
import {createLens} from '../dist/engine/lens.js';
import {buildAtmosphere} from '../dist/atmosphere.js';
import {buildStreet} from '../dist/street.js';
import {buildInteriors} from '../dist/interiors.js';
import {buildGiraffe} from '../dist/giraffe.js';

export const COVERS=Object.freeze({
  wide:{file:'dawn',width:960,height:540,z:32},
  tall:{file:'dawn-tall',width:520,height:1125,z:33.35}
});

export async function renderCover(variant='wide',suppliedRenderer=null){
  if(!Object.hasOwn(COVERS,variant))throw Error('Use wide or tall');
  const {width,height,z}=COVERS[variant];
  const mobile=variant==='tall';
  const settings=defaultSettings(mobile,false);
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(screenFov(TITLE_FOV,width/height),width/height,.045,580);
  scene.add(camera);
  titlePose(camera,{x:0,z});
  const renderer=suppliedRenderer||new THREE.WebGLRenderer({alpha:false,antialias:false,premultipliedAlpha:false});
  renderer.setSize(width,height,false);
  const software=!!renderer.software;
  const assets=createAssetQueue(THREE,()=>{});
  const ctx={
    THREE,scene,camera,renderer,mobile,software,settings,quality:settings.quality,mode:'title',
    elapsed:.001,clues:CLUES,found:new Set(),loading:assets.manager,
    colliders:[],interactables:[],landmarks:[],updates:[],onQuality:[],vegetation:[],
    spawn:{x:0,z:32,yaw:0,pitch:.018},player:{x:0,z:32,yaw:0,pitch:.018},
    bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},groundHeight:()=>0,
    isFound:()=>false,collect:()=>false,notify(){},invalidate(){}
  };
  addLamp(ctx);
  const lens=createLens(ctx);
  try{
    ctx.air=buildAtmosphere(ctx);
    ctx.street=buildStreet(ctx);
    ctx.interiors=buildInteriors(ctx);
    ctx.giraffe=buildGiraffe(ctx);
    ctx.air.finishWorld();
    const missing=await assets.finish();
    if(missing.length)throw Error('Missing local assets: '+missing.join(', '));
    if(mobile&&!software)prepareSurfaces(ctx);
    for(const fn of ctx.onQuality)fn(ctx.quality);
    scene.updateMatrixWorld(true);
    await renderer.prepare?.(ctx);
    for(const fn of ctx.updates)fn(.001,ctx.elapsed,ctx);
    prepareView(ctx,.001);
    lens.render();
    const output=document.createElement('canvas');
    output.width=width;output.height=height;
    const c=output.getContext('2d',{alpha:false});
    if(software){
      const large=renderer.captureFrame(scene,camera);
      c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
      c.drawImage(large||renderer.domElement,0,0,width,height);
    }else{
      // WebGL's origin is at the lower left. Read the completed frame
      // before returning to the event loop, then turn the rows upright.
      const gl=renderer.getContext();
      const raw=new Uint8Array(width*height*4),image=c.createImageData(width,height);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,raw);
      const stride=width*4;
      for(let y=0;y<height;y++)image.data.set(raw.subarray(y*stride,(y+1)*stride),(height-y-1)*stride);
      c.putImageData(image,0,0);
    }
    return output;
  }finally{
    lens.dispose();
    if(!suppliedRenderer)renderer.dispose();
  }
}

async function cli(){
  const {createRequire}=await import('node:module');
  const {fileURLToPath}=await import('node:url');
  const {readFile,mkdir,writeFile}=await import('node:fs/promises');
  const {join,resolve}=await import('node:path');
  const {createCanvas,loadImage}=createRequire(import.meta.url)('@napi-rs/canvas');
  const {createSoftwareRenderer}=await import('../dist/software.js');
  const out=resolve(process.argv[2]||'generated/menu');
  const originals=process.argv[3];
  await mkdir(out,{recursive:true});
  // The headless path decodes only files inside this project's dist/ tree.
  const dist=new URL('../dist/',import.meta.url);
  const createElement=kind=>{
    if(kind!=='canvas')throw Error('Unsupported art element '+kind);
    return createCanvas(1,1);
  };
  globalThis.document={createElement,createElementNS:(_,kind)=>createElement(kind)};
  globalThis.OffscreenCanvas=class {constructor(w,h){return createCanvas(w,h);}};
  THREE.ImageLoader.prototype.load=function(url,success,_progress,onError){
    const address=new URL(url,dist);
    if(!address.href.startsWith(dist.href))throw Error('Unexpected image outside dist/');
    this.manager.itemStart(url);
    readFile(fileURLToPath(address)).then(loadImage).then(success).catch(error=>{
      this.manager.itemError(url);onError?.(error);
    }).finally(()=>this.manager.itemEnd(url));
  };
  for(const [name,{width,height,file}] of Object.entries(COVERS)){
    let frame;
    if(originals){
      const png=await loadImage(await readFile(join(originals,file+'.png')));
      if(png.width!==width||png.height!==height)throw Error('Unexpected image dimensions for '+file);
      frame=createCanvas(width,height);
      frame.getContext('2d',{alpha:false}).drawImage(png,0,0);
    }else{
      const renderer=createSoftwareRenderer(createCanvas(1,1),THREE);
      try{frame=await renderCover(name,renderer);}finally{renderer.dispose();}
    }
    const filename=join(out,file+'.webp');
    await writeFile(filename,frame.toBuffer('image/webp',48));
    console.log(file,width+'×'+height,filename);
  }
}
if(typeof process!=='undefined'&&process.versions?.node&&process.argv[1]){
  const {pathToFileURL}=await import('node:url');
  if(pathToFileURL(process.argv[1]).href===import.meta.url)await cli();
}
