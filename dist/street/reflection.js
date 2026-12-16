/*
 * A cropped, cached view from below the water line. The water material
 * projects a reflected ray into this camera's *last* image, so small turns
 * and wind waves need no second world render. The local panorama remains
 * available just outside the image and on handhelds and slower hardware.
 */
import {PUDDLES} from './layout.js';

const clamp=(x,low,high)=>Math.max(low,Math.min(high,x));
const noWater=()=>({map:{value:null},matrix:{value:null},amount:{value:0},drift:{value:0}});
const CITY_HEIGHT=.018, PARK_HEIGHT=.012;
const BLEND_TIME=.19;
const ease=t=>t*t*(3-2*t);

// Project bounding rectangles, not a 3D sphere. A sphere around the pond
// would cover the sky even when the walker is looking above the horizon.
// The inlet has its own bounds so it doesn't double the size of the crop.
const pads=PUDDLES.map(p=>{
  const c=Math.abs(Math.cos(p.yaw)),s=Math.abs(Math.sin(p.yaw));
  return {x:p.x,z:p.z,w:.65*(p.w*c+p.d*s),d:.65*(p.d*c+p.w*s),pond:p.pond};
});
pads.push({x:-26,z:-49.7,w:6.4,d:2.35,pond:true});

// Reject only when every outer vertex misses the same side of the
// frustum. Homogeneous clip space also works for points behind the eye.
// Keep a small margin for lens jitter and floating-point roundoff.
function offscreen(m,edge,y){
  let common=15;
  const u0=m[4]*y+m[12],v0=m[5]*y+m[13],w0=m[7]*y+m[15];
  for(let i=0;i<edge.length;i+=2){
    const x=edge[i],z=edge[i+1];
    const u=m[0]*x+m[8]*z+u0,v=m[1]*x+m[9]*z+v0;
    const w=m[3]*x+m[11]*z+w0,pad=w+.012+.008*Math.abs(w);
    common&=(u< -pad?1:0)|(u>pad?2:0)|(v< -pad?4:0)|(v>pad?8:0);
    if(!common)return false;
  }
  return !!common;
}

// Project the corners of a horizontal slab. Near-plane intersections span
// the edge of the screen conservatively, without dividing by a negative w.
export function reflectionBounds(matrix,eye,out,edges){
  const m=matrix.elements;
  let left=1,right=-1,bottom=1,top=-1,total=0;
  let nearest=Infinity;
  for(const p of pads){
    const dx=Math.max(0,Math.abs(eye.x-p.x)-p.w);
    const dz=Math.max(0,Math.abs(eye.z-p.z)-p.d);
    const d2=dx*dx+dz*dz;
    if(d2>(p.pond?26*26:18*18))continue;
    const y=p.pond?PARK_HEIGHT:CITY_HEIGHT;
    let x0=1,x1=-1,y0=1,y1=-1,front=false;
    for(let i=0;i<4;i++){
      const x=p.x+(i&1?p.w:-p.w),z=p.z+(i&2?p.d:-p.d);
      const w=m[3]*x+m[7]*y+m[11]*z+m[15];
      if(w>0)front=true;
      const scale=1/Math.max(.0001,w);
      const u=(m[0]*x+m[4]*y+m[8]*z+m[12])*scale;
      const v=(m[1]*x+m[5]*y+m[9]*z+m[13])*scale;
      x0=Math.min(x0,u);x1=Math.max(x1,u);
      y0=Math.min(y0,v);y1=Math.max(y1,v);
    }
    if(!front||x1< -1||x0>1||y1< -1||y0>1)continue;
    x0=Math.max(-1,x0);x1=Math.min(1,x1);
    y0=Math.max(-1,y0);y1=Math.min(1,y1);
    const area=(x1-x0)*(y1-y0);
    if(area<.003)continue;
    if(d2<nearest){nearest=d2;out.height=y;}
    total+=area;
    left=Math.min(x0,left);right=Math.max(x1,right);
    bottom=Math.min(y0,bottom);top=Math.max(y1,top);
  }
  if(total<.033)return false;
  // Do not change the existing crop or plane if *any* water is visible.
  // Include distant pools outside the crop search radius: reflections are
  // shared by every water mesh, including glimpses through a doorway.
  if(edges?.length===PUDDLES.length){
    let visible=false;
    for(let i=0;i<edges.length;i++){
      if(!edges[i]||!offscreen(m,edges[i],PUDDLES[i].pond?PARK_HEIGHT:CITY_HEIGHT)){
        visible=true;break;
      }
    }
    if(!visible)return false;
  }
  out.x=(left+right)*.5;
  out.y=-(top+bottom)*.5;
  out.sx=Math.max(.16,(right-left)*.5+.114);
  out.sy=Math.max(.13,(top-bottom)*.5+.081);
  out.area=total;
  return true;
}

export function reflectedCamera(camera,mirror,area,clip,corner){
  const {height,x,y,sx,sy}=area;
  mirror.position.copy(camera.position);
  mirror.position.y=2*height-mirror.position.y;
  // Reflect the view vertically as well as the world. The pair of
  // reflections preserves triangle winding and leaves roll intact.
  const q=camera.quaternion;
  mirror.quaternion.set(-q.x,q.y,-q.z,q.w);
  mirror.near=camera.near;mirror.far=camera.far;
  mirror.updateMatrixWorld(true);
  const projection=mirror.projectionMatrix;
  projection.copy(camera.projectionMatrix);
  const e=projection.elements;
  e[0]/=sx;e[5]/=sy;e[8]=(e[8]+x)/sx;e[9]=(y-e[9])/sy;
  // Replace only the near clipping plane: neither the asphalt nor the
  // underground foundation may hide the architecture in the mirror.
  const v=mirror.matrixWorld.elements;
  clip.set(v[1],v[5],v[9],v[13]-height-.001);
  const inverse=mirror.projectionMatrixInverse.copy(projection).invert();
  corner.set(clip.x>=0?1:-1,clip.y>=0?1:-1,1,1).applyMatrix4(inverse);
  const divisor=clip.dot(corner);
  if(divisor<.0001)return false;
  clip.multiplyScalar(2/divisor);
  e[2]=clip.x;e[6]=clip.y;e[10]=clip.z+1;e[14]=clip.w;
  inverse.copy(projection).invert();
  return true;
}

export function makeReflection(b){
  const {ctx,T,root}=b,{renderer,camera,scene}=ctx;
  const layer=noWater();
  layer.matrix.value=new T.Matrix4();
  if(ctx.software||ctx.mobile||!renderer?.isWebGLRenderer||!camera?.isPerspectiveCamera||
      !renderer.setRenderTarget||!renderer.getRenderTarget||!renderer.getContext)return layer;
  const edges=layer.edges=[];
  const mirror=new T.PerspectiveCamera();
  const vp=new T.Matrix4(),clip=new T.Vector4(),corner=new T.Vector4();
  const previousEye=new T.Vector3(),previousRotation=new T.Quaternion(),area={};
  let target=null,failed=false,ready=false,still=false,blocked=false;
  let previousT=-1,previousF=0,previousA=0,lastLamp=false;
  let lastMode,blendT=-1,blendFrom=0;
  const excluded=[],street=[];
  function prepare(){
    scene.traverse(m=>{
      if(!m.isMesh&&!m.isPoints)return;
      const g=m.geometry,mat=m.material;
      const skip=m.isPoints||m.userData.softwareGrass||mat?.transparent||
        mat===b.mats.get('puddle')||mat===b.mats.get('pond')||
        mat===b.mats.get('bank')||mat===b.mats.get('slick');
      if(m.parent===root&&m.userData.street){
        // The mirror and main view share the same static mesh batches.
        // Preserve the main eye's visibility and exact clipped index spans.
        street.push({m,g,visible:false,start:0,count:0,skip:skip||g.boundingBox?.max.y<=.023});
      }else if(skip)excluded.push({m,visible:false});
    });
    ready=true;
  }
  function release(){
    layer.map.value=null;layer.amount.value=0;layer.drift.value=0;
    target?.dispose();target=null;previousT=-1;
  }
  function invalidate(){release();failed=false;blendT=-1;}
  renderer.domElement?.addEventListener?.('webglcontextlost',invalidate);
  (ctx.onQuality??=[]).push(q=>{if(q!=='high'){release();blendT=-1;}});
  root.disposeWater=()=>{
    release();
    renderer.domElement?.removeEventListener?.('webglcontextlost',invalidate);
  };

  function draw(photo,gain){
    const resized=!target||still!==photo;
    if(resized){
      release();
      // One RGBA8 colour image and a depth buffer, never a full-res
      // mirror per puddle. The viewport/crop changes, not the allocation.
      target=new T.WebGLRenderTarget(photo?864:576,photo?512:288,{
        minFilter:T.LinearFilter,magFilter:T.LinearFilter,
        depthBuffer:true,stencilBuffer:false,generateMipmaps:false
      });
      target.texture.name='Дождь · отражение';
      still=photo;
    }
    if(!ready)prepare();
    const previous=renderer.getRenderTarget();
    const shadow=renderer.shadowMap,auto=shadow?.autoUpdate,pending=shadow?.needsUpdate;
    const sun=ctx.air?.sun?.shadow,sunPending=sun?.needsUpdate;
    for(const entry of excluded)entry.visible=entry.m.visible;
    for(const part of street){
      const {m,g}=part;
      part.visible=m.visible;part.start=g.drawRange.start;part.count=g.drawRange.count;
    }
    try{
      // The sun cache belongs to the main eye; never repopulate it from
      // a partially visible or clipped reflection.
      if(shadow)shadow.autoUpdate=shadow.needsUpdate=false;
      if(sun)sun.needsUpdate=false;
      root.reflectionVisibility?.(mirror);
      for(const entry of excluded)entry.m.visible=false;
      for(const part of street)if(part.skip)part.m.visible=false;
      renderer.setRenderTarget(target);
      if(resized){
        const gl=renderer.getContext();
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
          throw new Error('incomplete reflection target');
      }
      renderer.render(scene,mirror);
    }finally{
      for(const entry of excluded)entry.m.visible=entry.visible;
      for(const {m,g,visible,start,count} of street){
        m.visible=visible;g.setDrawRange(start,count);
      }
      if(shadow){shadow.autoUpdate=auto;shadow.needsUpdate=pending;}
      if(sun)sun.needsUpdate=sunPending;
      renderer.setRenderTarget(previous);
    }
    layer.matrix.value.copy(vp);
    layer.map.value=target.texture;
    layer.amount.value=gain;
  }

  root.updateWater=()=>{
    const prior=layer.amount.value;
    layer.drift.value=0;
    layer.amount.value=0;
    const photo=ctx.mode==='photo',t=ctx.elapsed||0;
    if(ctx.quality!=='high'||ctx.settings?.battery||failed||camera.position.y<=.1){
      if(target)release();
      blendT=-1;return;
    }
    const wasBlocked=blocked;
    if(ctx.fps>0&&ctx.fps<29)blocked=true;
    else if(ctx.fps>=44)blocked=false;
    const change=lastMode!==ctx.mode;
    lastMode=ctx.mode;
    if(change||ctx.mode!=='play'||ctx.settings?.motion===false||t<blendT)blendT=-1;
    else if(blocked!==wasBlocked){
      blendT=t;blendFrom=prior;
    }
    if(!photo&&blocked&&!target){blendT=-1;return;}
    const refresh=ctx.air?.sun?.shadow?.needsUpdate;
    const {position,quaternion,projectionMatrix}=camera;
    const e=projectionMatrix.elements;
    const age=t-previousT;
    const delta=previousEye.distanceToSquared(position);
    const turn=1-Math.abs(previousRotation.dot(quaternion));
    const valid=target&&still===photo&&previousT>=0&&age>=0&&previousF===e[5]&&previousA===e[0]&&
      lastLamp===!!ctx.flashlight?.visible;
    // At the slow threshold stop drawing the second eye immediately.
    // Fade its last world projection into the local probes. Advance the
    // fade faster while moving, and never resurrect an older silhouette.
    if(!photo&&blocked){
      if(valid&&!refresh&&blendT>=0&&prior>0){
        const fade=Math.max((t-blendT)/BLEND_TIME,(age-.29)/BLEND_TIME,
          (delta-.09)/.47,(turn-.0011)/.0066);
        if(fade<1){
          layer.amount.value=Math.min(prior,blendFrom*(1-ease(fade)));
          layer.drift.value=Math.min(1,delta*1600);
          return;
        }
      }
      release();blendT=-1;return;
    }
    if(refresh){previousT=-1;blendT=-1;return;}
    let gain=1;
    if(blendT>=0){
      const blend=(t-blendT)/BLEND_TIME;
      if(blend>=1)blendT=-1;
      else gain=blendFrom+(1-blendFrom)*ease(blend);
    }
    if(valid){
      const steady=delta<(photo?1e-8:.0016)&&turn<(photo?1e-9:.00009);
      const animate=ctx.settings?.motion!==false&&!photo;
      // The cached projection stays attached to the world during a pan.
      // Let out-of-frame rays fall through to their local panorama.
      if((steady&&(!animate||age<.29))||(!photo&&age<.105)){
        if(delta<1.6&&turn<.018){
          layer.amount.value=gain;
          // Rotation is exact without parallax. Use the local hit depth
          // only while the mirror is held across a translation.
          if(!photo)layer.drift.value=Math.min(1,delta*1600);
        }
        return;
      }
    }
    camera.updateMatrixWorld();
    vp.multiplyMatrices(projectionMatrix,camera.matrixWorldInverse);
    if(!reflectionBounds(vp,position,area,edges)||!reflectedCamera(camera,mirror,area,clip,corner))return;
    vp.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    try{
      draw(photo,gain);
      previousEye.copy(position);previousRotation.copy(quaternion);
      previousF=e[5];previousA=e[0];previousT=t;
      lastLamp=!!ctx.flashlight?.visible;
    }catch(error){
      release();failed=true;
      console.warn('Оставлены локальные отражения воды:',error);
    }
  };
  return layer;
}
