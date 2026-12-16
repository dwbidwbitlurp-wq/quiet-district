import {bindGlaze} from './software/chapel.js';
/*
 * Non-WebGL rendering path. This is the same walkable 3D scene, same texture
 * sources, same doors and props, same camera. The CPU rasterizer hands one
 * opaque ImageData to the browser's native Canvas 2D compositor.
 */
import {packScene} from './software/scene.js';
import {cameraFrame,drawWorld} from './software/raster.js';
import {finishLight} from './software/light.js';
import {smoothEdges} from './software/edges.js';
import {sunMotes} from './software/beams.js';
import {bakeShadows} from './software/sun.js';
import {bakeFloors} from './software/floor.js';
import {TILE} from './software/surface.js';
import {bakeSky} from './atmosphere/softwareSky.js';
import {roomShade} from './inside/softwareLight.js';

const LEVEL={low:0,medium:1,high:2};
const BUDGET=[109000,194000,353000];

// Shutter-only resolution. Cap the work buffers independently of CSS zoom,
// display density, quality preset and the adaptive preview resolution.
export function stillSize(width,height,compact=false) {
  const budget=compact?1152000:2073600;
  const factor=Math.min(compact?2.25:1.75,2560/Math.max(width,height),Math.sqrt(budget/(width*height)));
  return {width:Math.max(1,Math.floor(width*factor)),height:Math.max(1,Math.floor(height*factor))};
}

export function createSoftwareRenderer(canvas,THREE) {
  const output=canvas.getContext('2d',{alpha:false,desynchronized:true});
  if(!output)throw new Error('Включите поддержку Canvas 2D или WebGL 2 в браузере.');
  let ctx=null,world=null,stamp=0,width=1,height=1,pixelRatio=1,frame=null;
  let sky=null,shadows=null,water=null,pond=null,floors=null;
  let lastQuality=-1,lastPhoto=false;
  const stats={render:{calls:0,triangles:0,frame:0},memory:{geometries:0,textures:0}};
  const quality=()=>LEVEL[ctx?.settings?.quality??ctx?.quality]??2;
  function buffer(ctx2d,w,h){
    const image=ctx2d.createImageData(w,h);
    return {width:w,height:h,image,still:false,pixels:new Uint32Array(image.data.buffer),
      depth:new Float32Array(w*h),role:new Uint8Array(w*h),shadows,sky,water,pond,floors};
  }
  function fit() {
    const q=quality(),photo=ctx?.mode==='photo';
    const cap=(photo?1.95:1)*BUDGET[q];
    const nativeRatio=q===0?.62:q===1?.8:1;
    const px=Math.min(pixelRatio,Math.sqrt(cap/(width*height))*Math.min(1,pixelRatio/nativeRatio));
    // Keep the existing preview intact while trying to allocate a photo-
    // mode or rotated buffer. On memory-constrained devices the next
    // smaller frame is preferable to abandoning a walk on a resize.
    let factor=px;
    while(true){
      const w=Math.max(1,Math.floor(width*factor)),h=Math.max(1,Math.floor(height*factor));
      try{
        if(!frame||frame.width!==w||frame.height!==h||canvas.width!==w||canvas.height!==h){
          const next=buffer(output,w,h);
          canvas.width=w;canvas.height=h;
          if(canvas.width!==w||canvas.height!==h)throw new RangeError('Размер холста недоступен');
          frame=next;
        }
        lastQuality=q;lastPhoto=photo;
        return;
      }catch(error){
        if(error?.name!=='RangeError'||w*h<=48000)throw error;
        factor*=.75;
      }
    }
  }
  function* stages(context) {
    ctx=context;
    sky=bakeSky();
    const memory=globalThis.navigator?.deviceMemory;
    const compact=!!ctx.mobile||(memory>0&&memory<=4);
    yield [90,'Свет в окнах'];
    floors=bakeFloors(THREE,ctx.interiors?.rooms,compact);
    yield [91,'Фактуры и объекты'];
    const packets=packScene(ctx.scene,THREE,roomShade,compact,floors);
    let step=packets.next();
    while(!step.done){
      yield step.value<.5?[91,'Фактуры и объекты']:[92,'Детали квартала'];
      step=packets.next();
    }
    yield [93,'Тени и отражения'];
    world=step.value;
    world.motes=[];
    ctx.scene.traverse(o=>{if(o.isPoints&&o.userData.softwareMotes)world.motes.push(o);});
    bindGlaze(floors,world.packets.find(p=>p.mat.roomBank)?.mat.roomBank);
    shadows=bakeShadows(world);
    water=world.packets.find(p=>p.mat.kind===TILE.water)?.mat;
    pond=world.packets.find(p=>p.mat.kind===TILE.pond)?.mat;
    stats.memory.geometries=world.stats.packets;
    stats.memory.textures=world.stats.textures.images;
    stats.world=world.stats;
    fit();Object.assign(frame,{sky,shadows,water,pond,floors});
  }
  function prepare(context,progress){
    const build=stages(context);
    if(!progress){
      for(const _ of build){ /* no display between stages */ }
      return;
    }
    return (async()=>{
      for(const [percent,label] of build)await progress(percent,label);
    })();
  }
  function draw(scene,camera,target,ctx2d,q) {
    scene.updateMatrixWorld();
    cameraFrame(target,camera,q,++stamp,ctx);
    drawWorld(target,world);
    finishLight(target,ctx,renderer.toneMappingExposure);
    if(q>0||target!==frame)smoothEdges(target);
    sunMotes(target,world.motes);
    ctx2d.putImageData(target.image,0,0);
  }
  function render(scene,camera) {
    if(!world||!ctx)return;
    const q=quality();
    if(lastQuality!==q||lastPhoto!==(ctx.mode==='photo'))fit();
    draw(scene,camera,frame,output,q);
    stats.render.occludedCells=frame.occludedCells;stats.render.occludedTris=frame.occludedTris;
    stats.render.reused=frame.reused;
    stats.render.calls=frame.calls;stats.render.triangles=frame.drawn;stats.render.frame=stamp;
  }
  function captureFrame(scene,camera) {
    if(!world||!ctx||typeof document==='undefined')return null;
    const size=stillSize(width,height,world.stats.textures.compact);
    if(size.width*size.height<=frame.width*frame.height)return null;
    let shot,ready=false;
    try {
      // Separate surface: no blank gameplay frame, position/FOV or animation
      // clock changes, and no resize to disrupt the active touch controls.
      shot=document.createElement('canvas');
      shot.width=size.width;shot.height=size.height;
      const c=shot.getContext('2d',{alpha:false});
      if(!c||!shot.width||!shot.height||c.isContextLost?.())return null;
      const target=buffer(c,shot.width,shot.height);
      target.still=true;
      draw(scene,camera,target,c,quality());
      if(c.isContextLost?.())return null;
      ready=true;
      return shot;
    }catch{
      // With tight canvas budgets the caller can still encode the preview.
      return null;
    }finally{
      if(shot&&!ready)try{shot.width=1;shot.height=1;}catch{}
    }
  }
  const renderer={
    software:true,colorGrading:true,domElement:canvas,info:stats,
    capabilities:{maxTextureSize:2048,getMaxAnisotropy:()=>1},
    shadowMap:{enabled:true,needsUpdate:false},
    outputColorSpace:THREE.SRGBColorSpace,toneMappingExposure:1.15,
    setPixelRatio(value){pixelRatio=Number.isFinite(value)&&value>0?value:1;},
    getPixelRatio(){return pixelRatio;},
    setSize(w,h,updateStyle=false){
      width=Math.max(1,w|0);height=Math.max(1,h|0);fit();
      if(updateStyle&&canvas.style){canvas.style.width=width+'px';canvas.style.height=height+'px';}
    },
    getSize:v=>v.set(width,height),
    getDrawingBufferSize:v=>v.set(canvas.width,canvas.height),
    prepare,render,captureFrame,
    dispose(){world=null;frame=null;ctx=null;sky=null;shadows=null;water=null;pond=null;floors=null;}
  };
  return renderer;
}
