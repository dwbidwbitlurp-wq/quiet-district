/**
 * Produce three reflection atlases directly from the authored outdoor scene.
 * Five faces × ten local points for the fallback without a mirror pass.
 * Shared by the browser exporter and an optional offline WebGL2 renderer.
 */
import * as T from '../dist/vendor/three.module.js';
import {buildAtmosphere} from '../dist/atmosphere.js';
import {buildStreet} from '../dist/street.js';
import {buildInteriors} from '../dist/interiors.js';
import {PUDDLES} from '../dist/street/layout.js';
import {AUX_PROBES} from '../dist/street/water-field.js';
import {CLUES} from '../dist/engine/story.js';

const views=[...PUDDLES,...AUX_PROBES];
export const PROBE_COUNT=views.length;
export const PROBE_SIDE=640;
const S=PROBE_SIDE, TAU=2*Math.PI;
const orientations=[
  [[0,0,-1],[0,1,0]],[[1,0,0],[0,1,0]],[[0,0,1],[0,1,0]],[[-1,0,0],[0,1,0]],
  [[0,1,0],[0,0,1]]
];
async function capture(ctx,gl,x,z,y,step){
  const {camera,renderer,scene}=ctx;
  camera.position.set(x,y,z);
  const faces=[];
  Object.assign(ctx.player,{x,z});
  for(const [forward,up] of orientations){
    camera.up.set(...up);
    camera.lookAt(x+forward[0],y+forward[1],z+forward[2]);
    camera.updateMatrixWorld();
    for(const fn of ctx.updates)fn(.016,0,ctx);
    ctx.air.update(0,.016);
    renderer.render(scene,camera);
    const bytes=new Uint8Array(S*S*4);
    gl.readPixels(0,0,S,S,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    faces.push(bytes);
    await step();
  }
  return faces;
}
// The close pool can switch between this atlas and the live mirror.
// The latter blends mist and glass in a linear render target; rendering
// the former directly to an sRGB canvas loses the pale stone in shadow.
// Use that same opaque layer, then encode its linear bytes for WebP.
async function captureStreet(ctx,gl,p,step){
  const target=new T.WebGLRenderTarget(S,S,{
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,
    depthBuffer:true,stencilBuffer:false,generateMipmaps:false
  });
  const hidden=[];
  try{
    ctx.scene.traverse(m=>{
      if(!m.visible||!m.isMesh)return;
      const mat=m.material;
      if(mat?.transparent||m.userData?.softwareGrass||
        mat?.name==='District / bank'||mat?.name==='District / slick'){
        hidden.push(m);m.visible=false;
      }
    });
    ctx.renderer.setRenderTarget(target);
    const faces=await capture(ctx,gl,p.x,p.z,.099,step);
    const encode=new Uint8Array(256);
    for(let i=0;i<256;i++){
      const n=i/255;
      encode[i]=Math.round(255*(n<=.0031308?n*12.92:1.055*n**(1/2.4)-.055));
    }
    for(const face of faces)for(let k=0;k<face.length;k++)face[k]=encode[face[k]];
    return faces;
  }finally{
    ctx.renderer.setRenderTarget(null);
    target.dispose();
    for(const m of hidden)m.visible=true;
  }
}
function hemisphere(faces,W,H){
  const data=new Uint8Array(W*H*3);
  let k=0;
  for(let y=0;y<H;y++){
    const el=(1-(y+.5)/H)*Math.PI*.5, ry=Math.sin(el),xz=Math.cos(el);
    for(let x=0;x<W;x++){
      const az=((x+.5)/W-.5)*TAU,rx=Math.sin(az)*xz,rz=-Math.cos(az)*xz;
      const ax=Math.abs(rx),az0=Math.abs(rz);
      let face,u,v;
      if(ry>=ax&&ry>=az0){face=4;u=rx/ry;v=rz/ry;}
      else if(ax>az0){face=rx>0?1:3;u=rz/rx;v=ry/ax;}
      else {face=rz<0?0:2;u=-rx/rz;v=ry/az0;}
      const src=faces[face];
      const fx=Math.max(0,Math.min(S-1.0001,(u*.5+.5)*S-.5));
      const fy=Math.max(0,Math.min(S-1.0001,(v*.5+.5)*S-.5));
      const ix=Math.floor(fx),iy=Math.floor(fy),a=fx-ix,b=fy-iy;
      const p=4*(iy*S+ix),q=p+4*S;
      for(let j=0;j<3;j++){
        const c0=src[p+j]*(1-a)+src[p+j+4]*a;
        const c1=src[q+j]*(1-a)+src[q+j+4]*a;
        data[k++]=Math.round(c0*(1-b)+c1*b);
      }
    }
  }
  return data;
}

// A small separable low-pass prevents shimmer in the rippled reflection.
// Panoramas repeat horizontally, but neither pole wraps to the opposite edge.
function soften(data,width,height,sigma){
  const k=[1,Math.exp(-.5/sigma**2),Math.exp(-2/sigma**2)],total=k[0]+2*(k[1]+k[2]);
  const temp=new Uint8Array(data.length),row=3*width;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const a=3*(y*width+x);
    const l1=x?a-3:a+row-3,l2=x>1?a-6:a+row-6;
    const r1=x+1<width?a+3:a+3-row,r2=x+2<width?a+6:a+6-row;
    for(let i=0;i<3;i++)temp[a+i]=Math.round((data[a+i]+k[1]*(data[l1+i]+data[r1+i])+
      k[2]*(data[l2+i]+data[r2+i]))/total);
  }
  for(let y=0;y<height;y++){
    const a=row*y,l1=row*Math.max(0,y-1),l2=row*Math.max(0,y-2);
    const r1=row*Math.min(height-1,y+1),r2=row*Math.min(height-1,y+2);
    for(let x=0;x<row;x++)data[a+x]=Math.round((temp[a+x]+k[1]*(temp[l1+x]+temp[r1+x])+
      k[2]*(temp[l2+x]+temp[r2+x]))/total);
  }
  return data;
}

export async function renderProbes({gl,canvas,save,progress,wait}){
  if(!gl||!canvas||typeof save!=='function')throw new Error('WebGL2 and an output handler are required.');
  if(gl.drawingBufferWidth!==S||gl.drawingBufferHeight!==S)throw new Error('Expected a '+S+'×'+S+' drawing buffer.');
  const loading=new T.LoadingManager(),errors=[];
  // The receiving water is hidden. Use local neutral glass for the other
  // reflections so an earlier export cannot feed back into a new one.
  loading.setURLModifier(url=>url.replace(/(?:park|cross|street)-reflection\.webp$/, 'glass.webp'));
  const ready=new Promise(resolve=>{
    loading.onLoad=resolve;
    loading.onError=file=>errors.push(String(file).split('/').pop());
    loading.itemStart('probe-scene');
  });
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(90,1,.038,530);
  const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:false,antialias:false,premultipliedAlpha:false});
  const ctx={THREE:T,scene,camera,renderer,software:false,quality:'high',updates:[],
    colliders:[],vegetation:[],interactables:[],onQuality:[],
    bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},groundHeight:()=>0,
    loading,collect(){},invalidate(){},settings:{motion:false,quality:'high',exposure:100},
    clues:CLUES,found:new Set(),isFound:()=>false,mode:'play',elapsed:0,landmarks:[],player:{x:0,z:32,yaw:0,pitch:0},
    flashlight:{visible:false},spawn:{x:0,z:32,yaw:0},notify(){}};
  let done=0;
  const step=async()=>{
    if(gl.isContextLost?.())throw new Error('The WebGL2 context was lost.');
    await progress?.(++done,orientations.length*PROBE_COUNT);
  };
  try{
    scene.add(camera);
    ctx.air=buildAtmosphere(ctx);
    ctx.street=buildStreet(ctx);
    ctx.interiors=await buildInteriors(ctx);
    ctx.air.finishWorld();
    loading.itemEnd('probe-scene');
    if(wait)await wait();else await ready;
    if(errors.length)throw new Error('Missing local assets: '+errors.join(', '));
    scene.traverse(m=>{
      if(m.isPoints||['District / puddle','District / pond'].includes(m.material?.name))m.visible=false;
    });
    renderer.toneMapping=T.NoToneMapping;
    renderer.toneMappingExposure=1;
    const small=new Uint8Array(512*1024*3);
    for(const [i,p] of views.entries()){
      const faces=i===0?await captureStreet(ctx,gl,p,step):
        await capture(ctx,gl,p.x,p.z,(p.pond||p.row) ? .059 : .099,step);
      if(i===0||p.pond){
        const w=2048,h=w/4;
        const pixels=soften(hemisphere(faces,w,h),w,h,p.pond?.88:.81);
        await save(p.pond?'park':'street',w,h,pixels);
      }else{
        const pixels=soften(hemisphere(faces,512,128),512,128,.555);
        small.set(pixels,512*128*3*((p.row??i)-1));
      }
    }
    await save('cross',512,1024,small);
  }finally{
    ctx.air?.dispose?.();
    renderer.dispose();
  }
}
