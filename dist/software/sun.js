/*
 * Static directional light from the upper east of the district. The light
 * map is projected onto ground space, so several walls and leafy tree crowns
 * can shadow the same floor point without per-frame ray casts.
 */
import {SUN_VECTOR} from '../atmosphere/weather.js';
export const SUN_X=SUN_VECTOR[0]/SUN_VECTOR[1],SUN_Z=SUN_VECTOR[2]/SUN_VECTOR[1];
const WIDTH=1024, SCALE=8, LEFT=64, TOP=80;
export function bakeShadows(world){
  const depths=new Float32Array(WIDTH*WIDTH);
  depths.fill(-500);
  for(const p of world.packets){
    const {mat,world:w,index,start,end}=p;
    if(!mat.casts)continue;
    const tex=mat.cutout&&mat.texture?mat.texture[Math.min(2,mat.texture.length-1)]:null;
    for(let i=start;i+2<end;i+=3) {
      const a=8*(index?index[i]:i),b=8*(index?index[i+1]:i+1),c=8*(index?index[i+2]:i+2);
      const h0=w[a+1],h1=w[b+1],h2=w[c+1];
      if(Math.max(h0,h1,h2)<.09)continue;
      const x0=(w[a]-h0*SUN_X+LEFT)*SCALE,y0=(w[a+2]-h0*SUN_Z+TOP)*SCALE;
      const x1=(w[b]-h1*SUN_X+LEFT)*SCALE,y1=(w[b+2]-h1*SUN_Z+TOP)*SCALE;
      const x2=(w[c]-h2*SUN_X+LEFT)*SCALE,y2=(w[c+2]-h2*SUN_Z+TOP)*SCALE;
      const xMin=Math.max(0,Math.floor(Math.min(x0,x1,x2))),xMax=Math.min(WIDTH-1,Math.floor(Math.max(x0,x1,x2)));
      const yMin=Math.max(0,Math.floor(Math.min(y0,y1,y2))),yMax=Math.min(WIDTH-1,Math.floor(Math.max(y0,y1,y2)));
      if(xMax<xMin||yMax<yMin)continue;
      const area=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0);
      if(Math.abs(area)<.12)continue;
      const ax=(y2-y0)/area,ay=(x0-x2)/area,bx=(y0-y1)/area,by=(x1-x0)/area;
      for(let y=yMin;y<=yMax;y++){
        let s=ax*(xMin+.5-x0)+ay*(y+.5-y0),t=bx*(xMin+.5-x0)+by*(y+.5-y0);
        for(let x=xMin,k=y*WIDTH+xMin;x<=xMax;x++,k++,s+=ax,t+=bx){
          if(s<0||t<0||s+t>1)continue;
          const weight=1-s-t,h=h0*weight+h1*s+h2*t;
          if(h<=depths[k])continue;
          if(tex){
            const u=w[a+3]*weight+w[b+3]*s+w[c+3]*t;
            const v=w[a+4]*weight+w[b+4]*s+w[c+4]*t;
            const pixel=tex.data[(Math.floor(v*tex.h)&tex.hm)*tex.w+(Math.floor(u*tex.w)&tex.wm)];
            if((pixel>>>24)<mat.cutout*.88)continue;
          }
          depths[k]=h;
        }
      }
    }
  }
  return depths;
}

export function shadeAt(d,x,y,z){
  const px=(x-y*SUN_X+LEFT)*SCALE-.5,py=(z-y*SUN_Z+TOP)*SCALE-.5;
  if(px<0||py<0||px>=WIDTH-1||py>=WIDTH-1)return 0;
  const u=px|0,v=py|0,fu=px-u,fv=py-v,k=u+v*WIDTH,limit=y+.135;
  return ((d[k]>limit?1-fu:0)+(d[k+1]>limit?fu:0))*(1-fv)+
         ((d[k+WIDTH]>limit?1-fu:0)+(d[k+WIDTH+1]>limit?fu:0))*fv;
}
