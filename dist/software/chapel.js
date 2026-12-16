/*
 * Damp timber in each room reflects its real windows and open doors. The
 * viewing ray depends on the camera. The two masks and local water film do
 * not, so they can be sampled once as part of the room-light bake.
 */
import {northReflectedFlux,sideDoorFlux} from '../inside/apertures.js';
const unit=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const clamp=x=>x<0?0:x>1?1:x;
function pane(x,y,width,base,shoulder,tip){
  const u=Math.abs(x),h=tip-shoulder,k=(h*h-width*width)/(2*width);
  const a=u+k,b=Math.max(0,y-shoulder);
  const rim=width+k-Math.sqrt(a*a+b*b);
  return unit((Math.min(y-base,rim)+.037)/.094)*(.09+.91*unit((Math.min(u,Math.abs(y-base-(shoulder-base)*.56))-.042)/.053));
}
function east(z,y) {
  const u=Math.abs(z+12),dy=y-8.28;
  const r=Math.sqrt(u*u+dy*dy);
  const rose=(1-unit((r-1.775)/.07))*(.13+.87*unit((Math.min(u,Math.abs(dy))-.103)/.06))*
    (.37+.63*unit((Math.min(Math.abs(r-1.19),Math.abs(r-1.48))-.018)/.038));
  const paneLight=Math.max(pane(u-4.45,y,1.185,1.37,5.48,7.88),rose);
  // High byte: soft amber return from haze beyond the altar. Low byte:
  // sharp window silhouette. Sample both from one view-dependent ray.
  const a=(z+11.48)/2.392,b=(y-4.364)/2.77;
  const mist=Math.exp(-1.3024*(a*a+b*b));
  return Math.round(255*paneLight)|(Math.round(255*mist)<<8);
}
function side(x,y) {
  if(x>20&&x<24)return 1-unit((y-3.4)/1.3);
  const center=x<10.65?8.35:x<15.32?13:x<20?17.68:27;
  return pane(x-center,y,1.135,1.9,6.42,8.48);
}
function stencil(start,w,h,shape,combined=false) {
  const result=combined?new Uint16Array(w*h):new Uint8Array(w*h);
  for(let i=0,k=0;i<h;i++)for(let j=0;j<w;j++){
    const value=shape(start+(j+.5)/32,(i+.5)/32);
    result[k++]=combined?value:Math.round(255*value);
  }
  return result;
}
const sample=(tex,x,z)=>(tex.data[(Math.floor(z*tex.h)&tex.hm)*tex.w+(Math.floor(x*tex.w)&tex.wm)]&255)/255;
export function bindGlaze(floors,atlas){
  if(!floors?.chapel||!atlas?.[8]||!atlas?.[11])return;
  const field=floors.chapel;
  const {width,height,x0,z0,scale}=field;
  const film=field.film=new Uint16Array(width*height);
  const broad=atlas[11][0],streak=atlas[8][0];
  for(let j=0,k=0;j<height;j++)for(let i=0;i<width;i++,k++){
    const x=x0+i/scale,z=z0+j/scale;
    const pool=sample(broad,x*.165+.38,z*.165+.13);
    const texture=sample(streak,x/3.07,z/5.4);
    film[k]=Math.round(255*texture)|(Math.round(255*pool)<<8);
  }
  field.east=stencil(-20,512,336,east,true);
  field.side=stencil(6,768,278,side);
  if(floors.home)bindHome(floors.home,broad,streak);
}
export function glaze(field,x,y,z,rx,ry,rz,d2,red){
  if(!field.film||ry>-.002||red<57)return 0;
  const u=Math.max(0,Math.min(field.width-1,Math.round((x-field.x0)*field.scale)));
  const v=Math.max(0,Math.min(field.height-1,Math.round((z-field.z0)*field.scale)));
  const film=field.film[v*field.width+u];
  const pool=(film>>8)/255;
  if(pool<.214)return 0;
  const detail=red*(y>.16?180/(255*132):180/(255*104));
  const strength=clamp((detail-.418)*2.35);
  if(!strength)return 0;
  const k=1/Math.sqrt(d2);
  const vx=rx*k+((film&255)/255-.72)*.063,vy=-ry*k,vz=rz*k+(detail-.72)*.063;
  const pooling=unit((pool+.168*(detail-.65)-.28)/.55)*(.69+.31*unit((detail+((film&255)/255)*.162-.50)/.33));
  let amount=0,mist=0;
  if(vx>.04){
    const t=Math.min(80,(29.63-x)/vx),px=20+z+vz*t,py=y+vy*t;
    if(px>=0&&px<16&&py>=0&&py<10.5){
      const shape=field.east[(px*32|0)+512*(py*32|0)];
      amount+=(shape&255)*(.412/255)*unit((vx-.04)*5);
      mist=(shape>>>8)/255*unit((vx-.14)/.41)*(.056+.204*pooling);
    }
  }
  if(vz<-.04){
    const t=Math.min(80,(19.63+z)/-vz),px=x+vx*t-6,py=y+vy*t;
    if(px>=0&&px<23.9&&py>=0&&py<8.68)
      amount+=field.side[(px*32|0)+768*(py*32|0)]*(.234/255)*unit((-vz-.04)*5);
  }
  return (amount*pooling*Math.max(.01,pool-.214)+mist)*strength*(1-vy)*(1-vy);
}

function bindHome(field,broad,streak){
  const {width,height,x0,z0,scale,contact}=field;
  const film=field.film=new Uint16Array(width*height);
  for(let j=0,k=0;j<height;j++)for(let i=0;i<width;i++,k++){
    const x=x0+i/scale,z=z0+j/scale;
    if(z<=-29.18||z>=-21.2)continue;
    const pool=sample(broad,x*.165+.38,z*.165+.13);
    const texture=sample(streak,x/3.07,z/5.4);
    const gloss=unit((pool+.37*(texture-.673)-.39)/.398)*unit((z+29.18)/.42)*(1-unit((z+24.13)/2.93));
    film[k]=Math.round(255*texture)|(Math.round((contact?.[k]??255)*gloss)<<8);
  }
  field.north=stencil(-19,480,140,northReflectedFlux);
}
export function homeGlaze(field,x,y,z,rx,ry,rz,d2,red){
  if(!field.film||ry>-.002||red<47||z<=-29.18||z>=-21.2||y>.15)return 0;
  const u=Math.max(0,Math.min(field.width-1,Math.round((x-field.x0)*field.scale)));
  const v=Math.max(0,Math.min(field.height-1,Math.round((z-field.z0)*field.scale)));
  const film=field.film[v*field.width+u];
  const gloss=(film>>8)/255;if(gloss===0)return 0;
  const detail=red*(180/(255*85)),strength=gloss*clamp((detail-.39)*2.1);
  if(!strength)return 0;
  const k=1/Math.sqrt(d2);
  const vx=rx*k+((film&255)/255-.72)*.116,vy=-ry*k,vz=rz*k+(detail-.72)*.116;
  let amount=0;
  if(vx>.06){
    const t=Math.min(80,Math.max(0,-4.4-x)/vx),px=24+z+vz*t,py=y+vy*t;
    const door=sideDoorFlux(px,py);
    amount+=.54*door*unit((vx-.06)/.21);
  }
  if(vz<-.06){
    const t=Math.min(80,(29.18+z)/-vz),px=x+vx*t+19,py=y+vy*t;
    if(px>=0&&px<15&&py>=0&&py<4.375)
      amount+=field.north[(px*32|0)+480*(py*32|0)]/255*unit((-vz-.06)/.23);
  }
  return amount*strength*(1-vy)*(1-vy)*(1-vy);
}
