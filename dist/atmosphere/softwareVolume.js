import {gladeOpening,localVeil,viewVolume} from './volume.js';

// Vapor is low-frequency in both world position and depth. Evaluate the
// analytic HUD-free sky profile on a small camera-ray lattice, then sample
// the actual winning depth at each pixel. This keeps silhouettes and close
// grass sharp without solving three slanted integrals a million times.
const STEP=2.7, STEPS=48;
const LAST=STEPS-1;
function match(c,f,mist) {
  if(!c||c.w!==f.width||c.h!==f.height||c.fx!==f.fx||c.fy!==f.fy||c.quality!==f.quality||c.mist!==mist)return false;
  const inv=f.inv;
  for(let i=0;i<16;i++)if(c.inv[i]!==inv[i])return false;
  return true;
}
export function prepareSoftwareVolume(f,mist=0) {
  let c=f.vaporGrid;
  if(match(c,f,mist))return c.any?c:null;
  const w=f.width,h=f.height,{fx,fy,inv}=f,quality=f.quality;
  const nx=quality>1?18:13,ny=quality>1?13:10,stride=nx*STEPS;
  if(!c||w!==c.w||h!==c.h||quality!==c.quality){
    const indexesX=new Uint16Array(w),ratiosX=new Float32Array(w);
    const indexesY=new Uint16Array(h),ratiosY=new Float32Array(h);
    for(let i=0;i<w;i++){
      const v=i*(nx-1)/Math.max(1,w-1),index=Math.min(nx-2,v|0);
      indexesX[i]=index*STEPS;ratiosX[i]=v-index;
    }
    for(let i=0;i<h;i++){
      const v=i*(ny-1)/Math.max(1,h-1),index=Math.min(ny-2,v|0);
      indexesY[i]=index*stride;ratiosY[i]=v-index;
    }
    c=f.vaporGrid={w,h,fx,fy,quality,mist,
      indexesX,ratiosX,indexesY,ratiosY,
      values:new Float32Array(nx*ny*STEPS),
      inv:Float64Array.from(inv),nx,ny,stride,any:false};
  }else{
    c.fx=fx;c.fy=fy;c.mist=mist;c.inv.set(inv);
  }
  const {values}=c,x0=inv[12],y0=inv[13],z0=inv[14];
  const bands=viewVolume(z0);
  let at=0,any=false;
  for(let y=0;y<ny;y++){
    const up=(f.hh-y*(h-1)/(ny-1)-.5)/fy;
    for(let x=0;x<nx;x++){
      const right=(x*(w-1)/(nx-1)+.5-f.hw)/fx;
      const rx=inv[0]*right+inv[4]*up-inv[8],ry=inv[1]*right+inv[5]*up-inv[9],rz=inv[2]*right+inv[6]*up-inv[10];
      const length=Math.hypot(rx,ry,rz);
      values[at++]=0;
      for(let k=1;k<STEPS;k++){
        const d=k*STEP;
        const x1=x0+rx*d,y1=y0+ry*d,z1=z0+rz*d;
        let fog=localVeil(bands,x0,y0,z0,x1,y1,z1,d*length);
        if(mist>0)fog+=(1-fog)*mist*gladeOpening(x0,y0,z0,x1,y1,z1);
        any ||= fog>.0001;
        values[at++]=fog;
      }
    }
  }
  c.any=any;
  return any?c:null;
}

export function sampleSoftwareVolume(cache,x,y,depth,rowBase=cache.indexesY[y],rowWeight=cache.ratiosY[y]) {
  const z=Math.min(LAST,depth/STEP),k=Math.min(LAST-1,z|0),fz=z-k;
  const {indexesX,ratiosX,values,stride}=cache;
  const i=rowBase+indexesX[x]+k,j=i+STEPS,k0=i+stride,k1=j+stride;
  const fx=ratiosX[x],fy=rowWeight;
  const a=values[i]+(values[i+1]-values[i])*fz,b=values[j]+(values[j+1]-values[j])*fz;
  const c=values[k0]+(values[k0+1]-values[k0])*fz,d=values[k1]+(values[k1+1]-values[k1])*fz;
  const near=a+(b-a)*fx,far=c+(d-c)*fx;
  return near+(far-near)*fy;
}
