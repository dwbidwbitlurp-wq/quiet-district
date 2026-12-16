import {resolutionTarget} from './cadence.js';
import {clamp} from './physics.js';
import {prepareSurfaces} from './surfaces.js';
const $ = id => document.getElementById(id);
const PRESETS = {
  low:{density:.77,pixels:980000,soft:.62,photo:1.2},
  medium:{density:1.04,pixels:1880000,soft:.8,photo:1.85},
  high:{density:1.65,pixels:3680000,soft:1,photo:2.2}
};

// The phone film pass already filters high-contrast edges. Allocating four
// copies of the final color and depth just to draw one full-screen triangle
// would waste memory without changing any pixels. Low favors motion speed.
export function graphicsOptions(mobile=false) {
  return {
    alpha:false, antialias:!mobile, stencil:false, depth:true, powerPreference:'high-performance',
    premultipliedAlpha:false, preserveDrawingBuffer:false, failIfMajorPerformanceCaveat:false
  };
}

export async function makeRenderer(canvas, THREE, softwareOnly=false, mobile=false) {
  const options=graphicsOptions(mobile);
  let context = null;
  if(!softwareOnly)try { context = canvas.getContext('webgl2', options); } catch {}
  if (context) {
    try {
      const renderer = new THREE.WebGLRenderer({...options, canvas, context});
      renderer.software = false;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      return renderer;
    } catch (error) {
      console.warn('Аппаратное ускорение недоступно.',error);
      // A canvas that has successfully acquired a GL context cannot be
      // rebound to 2D even if the driver fails a later capability check.
      const fresh = canvas.cloneNode(false);
      canvas.replaceWith(fresh);
      canvas = fresh;
    }
  }
  const {createSoftwareRenderer} = await import('../software.js');
  const renderer = await createSoftwareRenderer(canvas, THREE);
  renderer.software = true;
  return renderer;
}

/** On a tall display the landscape lens would show under 30° horizontally.
 * Open it progressively so that turning from a doorway to an object does
 * not require repeated swipes. The dedicated photo lens is always literal. */
export function screenFov(base,aspect){
  if (!(aspect > 0) || aspect >= 1) return base;
  const amount=clamp((1-aspect)/.55,0,1);
  return Math.min(101,360/Math.PI*Math.atan(Math.tan(base*Math.PI/360)*(1+amount*.43)));
}

export const TITLE_FOV=57;
// Share the exact still pose with the offline loading-cover exporter. A
// little headroom keeps the curved street light intact on wide displays.
export function titlePose(camera,spawn,elapsed=0,motion=true){
  const sway=motion?Math.sin(elapsed*.09)*.04:0;
  const lift=motion?Math.sin(elapsed*.07)*.004:0;
  const wide=clamp((camera.aspect-.82)/.45,0,1);
  camera.position.set(spawn.x-.22,1.56,spawn.z-.1);
  camera.rotation.set(.022+wide*.039+lift,.012+sway,0,'YXZ');
  camera.updateMatrixWorld();
}

// Photos are stationary and HUD-free. Give the lens its native budget
// instead of baking a temporary slowdown from the previous street into JPG.
export function outputScale(ctx,width,height,dpr=1,scale=1) {
  const q=PRESETS[ctx.settings.quality]||PRESETS.medium;
  const still=ctx.mode==='photo';
  const limit=ctx.mobile?Math.min(q.pixels,1590000):q.pixels;
  const density=ctx.mobile&&ctx.settings.quality==='medium'?1.2:q.density;
  let raw;
  if(ctx.software)raw=still?Math.max(q.soft,Math.min(dpr,1.42)):q.soft;
  else if(still)raw=Math.min(q.photo,Math.max(1.35,dpr),Math.sqrt(limit/(width*height)));
  else raw=Math.min(dpr,density,Math.sqrt(limit/(width*height)));
  return Math.max(.15,Math.round(raw*(still?1:scale)*1000)/1000);
}

export function viewProfile(ctx) {
  const {renderer, camera} = ctx;
  let lastQuality='', previousAuto, previousBattery, scale=1, elapsed=0, frames=0, sampleCount=0;
  let w=0,h=0,ratio=0, pendingReadout=true, nextMeasure=0, goodWindows=0;
  function project(base=ctx.mode==='title'?TITLE_FOV:ctx.settings.fov) {
    camera.fov=screenFov(base,camera.aspect);
    camera.updateProjectionMatrix();
  }
  let resizeTimer=null;
  function measure() {
    const rect=$('game').getBoundingClientRect();
    const width=Math.round(rect.width),height=Math.round(rect.height);
    if(!(width>1&&height>1))return null;
    const pixelRatio=outputScale(ctx,width,height,Math.max(1,window.devicePixelRatio||1),scale);
    return {width,height,pixelRatio};
  }
  function aspect(value,force=false) {
    if(!force&&camera.aspect===value)return;
    camera.aspect=value;
    if(ctx.mode==='photo')camera.updateProjectionMatrix();
    else project();
    ctx.invalidate();
  }
  function fit(){
    if(resizeTimer!==null){window.clearTimeout(resizeTimer);resizeTimer=null;}
    const size=measure();
    if(!size)return;
    const {width,height,pixelRatio}=size;
    if(w===width&&h===height&&pixelRatio===ratio){aspect(width/height);return;}
    if(renderer.setDrawingBufferSize)renderer.setDrawingBufferSize(width,height,pixelRatio);
    else {
      if(pixelRatio!==ratio)renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width,height,false);
    }
    w=width;h=height;ratio=pixelRatio;
    aspect(width/height,true);
  }
  // Mobile toolbars and rotation can report dozens of different rectangles
  // in under a second. Reframe immediately, but do not allocate another set
  // of full-resolution render targets for each one-pixel change.
  function resized(){
    const size=measure();
    if(!size)return;
    const {width,height,pixelRatio}=size;
    aspect(width/height);
    if(resizeTimer!==null){window.clearTimeout(resizeTimer);resizeTimer=null;}
    if(w===width&&h===height&&pixelRatio===ratio)return;
    resizeTimer=window.setTimeout(()=>{
      resizeTimer=null;
      fit();resetSample();
    },88);
  }
  function apply() {
    const settings=ctx.settings;
    const q=settings.quality;
    const changed=q!==lastQuality;
    if(changed || settings.autoResolution!==previousAuto || settings.battery!==previousBattery) {
      scale=1;goodWindows=0;elapsed=0;frames=0;sampleCount=0;nextMeasure=performance.now()+900;
      previousAuto=settings.autoResolution;previousBattery=settings.battery;
    }
    ctx.quality=q;
    if(changed) {
      lastQuality=q;
      ctx.air?.setQuality?.(q);
      for(const listener of ctx.onQuality) listener(q);
    }
    $('grain').hidden=!settings.grain;
    $('meter').hidden=!settings.fps;
    if (ctx.mode !== 'photo') {
      renderer.toneMappingExposure = ctx.baseExposure * settings.exposure / 100;
      project();
    }
    fit();
    ctx.invalidate();
  }
  // Adapt resolution slowly on sustained load; don't mistake tab switches,
  // asset decoding, menus or an intentionally capped cinematic pan for GPU load.
  function sample(ms,now) {
    if (ms<2 || ms>800 || now<nextMeasure || resizeTimer!==null) return;
    elapsed+=ms;frames++;
    if(elapsed<900)return;
    const rate=frames*1000/elapsed;
    elapsed=0;frames=0;
    ctx.fps=rate;
    if(ctx.settings.fps || pendingReadout) {
      $('meter').textContent=Math.round(rate)+' кадр/с';
      pendingReadout=false;
    }
    if(!ctx.settings.autoResolution || ++sampleCount<2) return;
    const last=scale,targetFPS=resolutionTarget(ctx);
    if(rate<targetFPS*.72) {
      scale=Math.max(ctx.software ? .54 : .58, scale*(rate<targetFPS*.4 ? .84 : .935));
      goodWindows=0;
    } else if (rate>targetFPS*1.04 && scale<.999) {
      if (++goodWindows>=5){scale=Math.min(1,scale+.04);goodWindows=0;}
    } else goodWindows=0;
    if(Math.abs(last-scale)>.01){
      fit();
      nextMeasure=now+600;
    }
  }
  function resetSample() {
    elapsed=0;frames=0;sampleCount=0;nextMeasure=performance.now()+480;
  }
  window.addEventListener('resize',resized,{passive:true});
  if('ResizeObserver' in window) new ResizeObserver(resized).observe($('game'));
  return {fit,apply,sample,resetSample,project};
}

/** The interaction lamp is attached to the camera. No shadowmap must be
 * regenerated on every look; the distant sunlight remains baked separately.
 */
export function addLamp(ctx) {
  const {THREE:T,camera}=ctx;
  const spot = new T.SpotLight(0xffedc4, 33, 17, .50, .72, 1.65);
  spot.name='Фонарь';
  spot.position.set(.13,-.15,-.15);
  spot.castShadow=false;
  spot.intensity=0;
  camera.add(spot,spot.target);
  // The shoulder follows a turn, not the other way round. Share the
  // view-space surface-to-eye axis with both baked rooms and Canvas.
  const axis=new T.Vector3();
  let yaw,pitch,lagX=0,lagY=0;
  function point(x,y) {
    spot.target.position.set(.02+6.35*x,-.04+6.35*y,-6.5);
    axis.set(-x||0,-y||0,1).normalize();
  }
  function reset(){
    yaw=undefined;lagX=lagY=0;
    point(0,0);
  }
  reset();
  function align(dt){
    if(!spot.intensity)return;
    const p=ctx.player;
    if(!ctx.settings?.motion||ctx.mode!=='play'||!p){reset();return;}
    const {x:up,y:left}=camera.rotation;
    if(yaw!==undefined&&dt>0){
      // Integrate a constant turn rate over this frame, including a wrap
      // through north. At rest settle to exact zero for the CPU light cache.
      const t=16*dt, keep=Math.exp(-t), follow=.32*(1-keep)/t;
      const turn=Math.atan2(Math.sin(left-yaw),Math.cos(left-yaw));
      lagX=clamp(lagX*keep+turn*Math.cos(up)*follow,-.05,.05);
      lagY=clamp(lagY*keep-(up-pitch)*follow,-.04,.04);
      if(left===yaw&&Math.abs(lagX)<.00008)lagX=0;
      if(up===pitch&&Math.abs(lagY)<.00008)lagY=0;
    }
    yaw=left;pitch=up;
    const phase=p.walkCycle, a=p.amplitude;
    const x=lagX+a*(.013*Math.cos(phase-.9)+.008*p.bank);
    const y=lagY-a*(.008*Math.cos(2*phase-.84)+.010*p.drive)-.002*p.stanceVelocity;
    const scale=.052/Math.max(.052,Math.hypot(x,y));
    point(x*scale,y*scale);
  }
  // A change in the *number* of lights invalidates every lit shader in
  // Three. Keep a single slot ready and only change its photometric output.
  ctx.flashlight={
    light:spot,axis,align,
    get visible(){return spot.intensity>0;},
    set visible(on){
      if(!!on===this.visible)return;
      spot.intensity=on?33:0;
      reset();
      if(on&&ctx.mode==='play'&&ctx.settings?.motion)lagY=-.037;
    }
  };
  return spot;
}

// All view-dependent optimizations see the final camera after a gentle
// encounter pan, an orientation change or a frozen photo lens.
export function prepareView(ctx,dt=0) {
  if(ctx.pendingSurfaces){
    ctx.pendingSurfaces=false;
    prepareSurfaces(ctx);
  }
  ctx.flashlight?.align?.(dt);
  ctx.street?.visibility?.();
  ctx.interiors?.visibility?.();
  ctx.giraffe?.visibility?.();
  ctx.air.update?.(ctx.elapsed,dt);
  ctx.renderer.info?.reset?.();
  ctx.street?.updateWater?.();
}

// A detached 2 MP canvas can stay backed by ~8 MiB until the browser's
// next collection. Release it explicitly once the JPEG no longer needs it.
// Never resize the active renderer, even if a custom still path reuses it.
export function releaseStill(canvas,view) {
  if(!canvas||canvas===view||canvas.isConnected)return;
  try {canvas.width=1;canvas.height=1;} catch {}
}

/** The source canvas is drawn synchronously before encoding: WebGL is free
 * to discard its previous frame and no HUD layer can enter the file. */
export async function capturePhoto(ctx) {
  ctx.profile?.fit?.();
  const view=ctx.renderer.domElement;
  ctx.player.syncCamera(ctx.settings);
  prepareView(ctx,0);
  let shot;
  try {
    if(ctx.software&&ctx.renderer.captureFrame){
      try{shot=ctx.renderer.captureFrame(ctx.scene,ctx.camera);}catch{}
    }
    if(!shot?.toBlob||!shot.width||!shot.height){
      releaseStill(shot,view);
      ctx.lens.render(true);
      shot=document.createElement('canvas');
      shot.width=view.width;shot.height=view.height;
      const c=shot.getContext('2d',{alpha:false});
      if(!c||!shot.width||!shot.height||c.isContextLost?.())throw new Error('Снимок недоступен');
      c.drawImage(view,0,0);
      if(c.isContextLost?.())throw new Error('Снимок недоступен');
    }
    const {width,height}=shot;
    const blob=await new Promise((resolve,reject)=>{
      // toBlob may be queued behind a WebGL resolve or a phone background
      // transition. The controller already invalidates a late result on
      // cancel, so give the encoder time without blocking other photo controls.
      const timer=setTimeout(()=>reject(new Error('Обработка кадра прервана')),30000);
      try{
        shot.toBlob(image=>{clearTimeout(timer);resolve(image);},'image/jpeg',.94);
      }catch(error){clearTimeout(timer);reject(error);}
    });
    if(!blob)throw new Error('Браузер не смог сохранить кадр');
    const name='Тихий район — '+new Date().toISOString().slice(0,19).replaceAll(':','-')+'.jpg';
    // The actual save is initiated by pressing an ordinary download link.
    // On mobile, the visible image also supports the system's long-press menu.
    return {blob,name,width,height};
  } finally {releaseStill(shot,view);}
}
