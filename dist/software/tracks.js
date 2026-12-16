import {treadLevels} from '../street/tracks.js';
import {TILE} from './surface.js';

// Half extents of the oriented .16 × .32 m print in the camera basis.
// Leave enough height for the raised, cracked slabs on top of the road.
function extent(m,i,c,s){
  return .08*Math.abs(m[i]*c-m[i+2]*s)+.16*Math.abs(m[i]*s+m[i+2]*c)+.054*Math.abs(m[i+1]);
}

// Apply deposits to the current lit pixels only. The cached plate remains
// dry and camera motion, blades and opaque foregrounds still win on depth.
export function shadePrints(f,tracks){
  const {pixels,role,depth,inv,fx,fy,hw,hh,width,height}=f;
  const levels=treadLevels();
  for(let i=0;i<tracks.amount.value;i++){
    const p=tracks.prints[i];
    const x=p.x-inv[12],z=p.y-inv[14],y=.026-inv[13];
    const d=-inv[8]*x-inv[9]*y-inv[10]*z;
    if(d<.23||d>10)continue;
    const c=Math.cos(p.z),s=Math.sin(p.z),side=p.w<0?-1:1;
    const u=(inv[0]*x+inv[1]*y+inv[2]*z)/d;
    const v=(inv[4]*x+inv[5]*y+inv[6]*z)/d;
    const dz=extent(inv,8,c,s),scale=1/(d-dz);
    const sx=hw+fx*u,sy=hh-fy*v;
    const dx=fx*scale*(extent(inv,0,c,s)+Math.abs(u)*dz);
    const dy=fy*scale*(extent(inv,4,c,s)+Math.abs(v)*dz);
    const left=Math.max(0,Math.floor(sx-dx)),right=Math.min(width,Math.ceil(sx+dx));
    const top=Math.max(0,Math.floor(sy-dy)),bottom=Math.min(height,Math.ceil(sy+dy));
    if(left>=right||top>=bottom)continue;
    const energy=Math.abs(p.w)*Math.min(1,(10-d)*.375)/255;
    const mip=Math.max(0,Math.min(4,Math.log2(400*d/fx)));
    const lo=mip|0,hi=Math.min(lo+1,4),mix=mip-lo;
    const fine=levels[lo],coarse=levels[hi];
    const ax=inv[0]/fx,az=inv[2]/fx;
    for(let j=top;j<bottom;j++){
      const off=(hh-j-.5)/fy;
      let rx=ax*(left+.5-hw)+inv[4]*off-inv[8];
      let rz=az*(left+.5-hw)+inv[6]*off-inv[10];
      for(let col=left,k=j*width+left;col<right;col++,k++,rx+=ax,rz+=az){
        if((role[k]&15)!==TILE.asphalt||!depth[k])continue;
        const t=1/depth[k],a=rx*t-x,b=rz*t-z;
        const tx=(a*c-b*s)*400*side+32,tz=64-(a*s+b*c)*400;
        if(tx<0||tx>=64||tz<0||tz>=128)continue;
        const near=fine[(tz>>lo)*(64>>lo)+(tx>>lo)];
        const far=coarse[(tz>>hi)*(64>>hi)+(tx>>hi)];
        const ink=(near+(far-near)*mix)*energy;
        if(ink<=0)continue;
        const src=pixels[k],r=(src&255)*(1-.423*ink),g=(src>>>8&255)*(1-.382*ink);
        const blue=(src>>>16&255)*(1-.337*ink);
        pixels[k]=0xff000000|(blue<<16)|(g<<8)|r;
      }
    }
  }
}
