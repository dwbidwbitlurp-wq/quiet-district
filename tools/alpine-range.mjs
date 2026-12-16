/** Original distant terrain. Run with Node and @napi-rs/canvas. No input images. */
import {writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {field,clamp,smooth,mix,RIDGE_ARC as RAD,RIDGE_TOP as TOP} from '../dist/atmosphere/math.js';
const {createCanvas}=createRequire(import.meta.url)('@napi-rs/canvas');
const W=2048,H=640,D=1280;
// Azimuth, radial distance, sine of peak elevation, directional slopes.
const peaks=[
  [-1.12,1.22,.192,1.19,1.39],
  [-.91,1.22,.275,.92,1.36],
  [-.737,1.31,.372,1.23,1.38],
  [-.594,1.29,.418,.91,1.15],
  [-.501,1.22,.481,1.17,1.51],
  [-.345,1.26,.567,1.16,1.36],
  [-.264,1.18,.504,1.28,1.48],
  [-.186,1.36,.498,1.08,1.16],
  [-.071,1.34,.414,1.01,1.81],
  [.046,1.25,.373,.84,1.15],
  [.249,1.45,.261,.74,1.16],
  [.411,1.19,.317,1.08,1.12],
  [.56,1.28,.281,.81,1.1],
  [.741,1.52,.243,.64,1.35],
  [1.01,1.31,.143,.74,1.13],
].map(([t,d,s,m0,m1])=>[d*Math.sin(t),d*Math.cos(t),d*s/Math.sqrt(1-s*s),m0*m0,m1*m1]);
const ridged=(x,z,s)=>1-2*Math.abs(field(x,z,s)-.5);
// Domain-warped ridged relief, decreasing wavelength at each octave.
function elevation(x,z){
  const u=x+.081*(field(x*4.2,z*4.8,3271)-.5)+.028*(field(x*16.1,z*17.5,7765)-.5);
  const v=z+.063*(field(x*4.1,z*3.5,991)-.5);
  let y=-5;
  for(let i=0;i<peaks.length;i++){
    const p=peaks[i],du=u-p[0],dv=v-p[1];
    const h=p[2]-Math.sqrt(du*du*p[3]+dv*dv*p[4]);
    y=Math.max(y,h);
  }
  if(y<-.22)return -.13;
  let xx=u*5.2,zz=v*4.3;
  let amp=.107,weight=1;
  for(let j=0;j<7;j++){
    const crag=ridged(xx,zz,711+j*13);
    y+=amp*(crag-.53)*weight;
    weight=.31+.69*crag;
    const nx=xx*1.78+zz*.89;
    zz=zz*1.78-xx*.89;xx=nx;
    amp*=.49;
  }
  return y;
}
const pixels=createCanvas(W,H),g=pixels.getContext('2d'),img=g.createImageData(W,H),data=img.data;
const low=.37,high=1.84,dr=(high-low)/(D-1),dt=2*RAD/W;
const y=new Float32Array(W*D);
const ang=i=>(i+.5)*dt-RAD;
const idx=(ix,iz)=>clamp(ix,0,W-1)*D+clamp(iz,0,D-1);
const thetaX=new Float64Array(W),thetaZ=new Float64Array(W);
// Sample the surface on a polar grid radiating from the viewer.
for(let i=0;i<W;i++){
  const t=ang(i),a=thetaX[i]=Math.sin(t),b=thetaZ[i]=Math.cos(t);
  for(let j=0;j<D;j++){
    const dist=low+j*dr;
    y[i*D+j]=elevation(a*dist,b*dist);
  }
}
// March outwards per azimuth; only elevations above the horizon
// can contribute. Light the exposed faces and project snow onto slopes.
let written=0;
for(let i=0;i<W;i++){
  const t=ang(i),a=thetaX[i],b=thetaZ[i];
  const velT=(b*.79-a*.43)/dt,velR=(a*.79+b*.43)/dr;
  let horizon=-1;
  for(let j=1;j<D-1;j++){
    const r=low+j*dr,base=i*D+j,h=y[base];
    if(h<=0)continue;
    const elev=h/Math.sqrt(h*h+r*r);
    const top=Math.round(elev/TOP*H)-1;
    if(top<=horizon)continue;
    const dT=(y[idx(i+1,j)]-y[idx(i-1,j)])/(2*dt*r),dR=(y[base+1]-y[base-1])/(2*dr);
    const nx=-b*dT-a*dR,nz=a*dT-b*dR,inv=1/Math.sqrt(1+nx*nx+nz*nz);
    const ny=inv;
    const dot=clamp((nx*.645+.652+nz*.402)*inv);
    // Self-shadowing along the direction of the late afternoon sun.
    let shade=0;
    for(const k of [.005,.012,.021,.036,.059,.11,.21]){
      const x=Math.round(i+velT*k/r),z=Math.round(j+velR*k);
      if(x<0||x>=W||z<0||z>=D)continue;
      shade=Math.max(shade,(y[x*D+z]-h)/k);
    }
    const visible=1-smooth(.73,1.36,shade);
    const lit=dot*visible;
    const hollow=(h*.5-(y[idx(i+4,j)]+y[idx(i-4,j)]+y[idx(i,j+5)]+y[idx(i,j-5)])*.125)*142;
    const glacier=field(a*r*17,b*r*13,556);
    const snow=smooth(.19,.56,h+(glacier-.5)*.11+.15*(ny-.41))
      *smooth(.14,.54,ny-.12*hollow+.13*(glacier-.5));
    const rock=73+ny*32+lit*38+hollow*12;
    const ice=147+105*lit+ny*29+hollow*5;
    const rr=mix(rock,ice,snow);
    const gg=mix(rock+12,ice+18*(1-lit),snow);
    const bb=mix(rock+35,ice+37*(1-lit),snow);
    for(let row=horizon+1;row<=top&&row<H;row++){
      const y0=(row+.5)*TOP/H;
      const veil=smooth(.03,.31,y0)*(1-smooth(.96,1.25,Math.abs(t)));
      const opacity=veil*(.54-.075*r);
      const n=(i+(H-1-row)*W)*4;
      data[n]=rr;data[n+1]=gg;data[n+2]=bb;data[n+3]=255*opacity;
      written++;
    }
    horizon=top;
  }
}
g.putImageData(img,0,0);
const webp=pixels.toBuffer('image/webp',86);
await writeFile(new URL('../dist/atmosphere/alpine.webp',import.meta.url),webp);
console.log('alpine.webp',W+'×'+H,webp.length,'bytes,',written,'shaded samples');
const small=createCanvas(1280,400),ctx=small.getContext('2d');
ctx.imageSmoothingQuality='high';
ctx.drawImage(pixels,0,0,small.width,small.height);
const compact=small.toBuffer('image/webp',84);
await writeFile(new URL('../dist/atmosphere/alpine-compact.webp',import.meta.url),compact);
console.log('alpine-compact.webp','1280×400',compact.length,'bytes');
