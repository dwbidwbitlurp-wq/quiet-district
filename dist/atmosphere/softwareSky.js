import {random, clamp, smooth, TAU, RIDGE_ARC, RIDGE_TOP} from './math.js';

// Equirectangular sky for the CPU renderer. Baking once makes the cost of
// the clouds and snowy ridges independent of both camera motion and FPS.
let cached,range,relief,stage=32;
export function setSoftwareMountain(image){
  // The CPU renderer retains a reference to the baked sky across resizes.
  // If the request exceeded the loading deadline, keep the working procedural
  // range and its weather lookup rather than detaching them while walking.
  if(!image||typeof document==='undefined'||range||cached)return;
  try{
    const canvas=document.createElement('canvas');
    const width=canvas.width=768,height=canvas.height=240;
    const g=canvas.getContext('2d');
    g.imageSmoothingQuality='high';
    g.drawImage(image,0,0,width,height);
    const pixels=g.getImageData(0,0,width,height).data;
    range={width,height,pixels};
  }catch{
    // Keep the procedural skyline on a restricted canvas.
  }
}
// Only texels that contain a piece of the mountain change. Quantisation
// keeps this off the hot path when the viewer walks along either plateau.
export function adjustSoftwareRidge(amount){
  const step=Math.round(clamp(amount)*32);
  if(!cached||!relief||step===stage)return;
  const px=cached.pixels,k=32-step;
  for(let i=0;i<relief.length;i+=3){
    const l=relief[i+1],h=relief[i+2];
    const rb=(((l&0xff00ff)*k+(h&0xff00ff)*step+0x100010)>>>5)&0xff00ff;
    const g=(((l&0xff00)*k+(h&0xff00)*step+0x1000)>>>5)&0xff00;
    px[relief[i]]=0xff000000|rb|g;
  }
  stage=step;
}
export function bakeSky(){
  if(cached)return cached;
  const width=1024, height=512;
  const pixels=new Uint32Array(width*height);
  const changes=[];
  const seed=random(0xdacada);
  const tile=new Float32Array(128*128);
  for(let i=0;i<tile.length;i++)tile[i]=seed();
  const noise=(x,y)=>{
    const a=Math.floor(x),b=Math.floor(y);
    let s=x-a,t=y-b;s*=s*(3-2*s);t*=t*(3-2*t);
    const l=a&127,r=(a+1)&127,m=(b&127)<<7,n=((b+1)&127)<<7;
    return (tile[m+l]*(1-s)+tile[m+r]*s)*(1-t)+(tile[n+l]*(1-s)+tile[n+r]*s)*t;
  };
  const fractal=(x,y)=>.525*noise(x,y)+.274*noise(2.07*x+3.46,2.07*y+3.46)
    +.134*noise(4.21*x+17.9,4.21*y+17.9)+.067*noise(8.43*x,8.43*y);
  const dx=new Float32Array(width),dz=new Float32Array(width);
  const mx=new Float32Array(width),summits=new Float32Array(width);
  for(let i=0;i<width;i++){
    const theta=((i+.5)/width-.5)*TAU;
    dx[i]=Math.sin(theta);dz[i]=-Math.cos(theta);mx[i]=theta;
    const summit=Math.max(
      .567-Math.abs(theta+.34)*.637,
      .43-Math.abs(theta+.044)*.477,
      .356-Math.abs(theta+.74)*.67,
      .289-Math.abs(theta-.47)*.43
    );
    summits[i]=summit+.085*(noise(theta*19,58.7)-.5)
      +.037*(noise(theta*53,84.6)-.5)+.023*(noise(theta*133,128.52)-.5)
      +.019*(noise(theta*302,182.8)-.5);
  }
  const len=Math.hypot(34,31,24),sx=34/len,sy=31/len,sz=-24/len;
  const pack=(r,g,b)=>(255<<24)|(clamp(b+.5,0,255)<<16)|(clamp(g+.5,0,255)<<8)|clamp(r+.5,0,255);
  for(let j=0;j<height;j++) {
    const phi=(.5-(j+.5)/height)*Math.PI;
    const y=Math.sin(phi),c=Math.cos(phi);
    const k=c/(Math.max(0,y)+.24);
    const mix=smooth(.03,.93,y),haze=smooth(.02,.20,y);
    const airBelow=smooth(.045,.47,-y);
    if(y<-.03){
      pixels.fill(pack(226-33*airBelow,225-24*airBelow,230-30*airBelow),j*width,(j+1)*width);
      continue;
    }
    for(let i=0;i<width;i++){
      const tx=dx[i]*k,tz=dz[i]*k;
      const stratus=fractal(tx*2.7+57.4,tz*2.7+22.87);
      const volume=fractal((tx-.2)*4.8+57.4,(tz+.3)*4.8+22.87);
      const thin=smooth(.17,.85,.58*stratus+.42*volume);
      const res=Math.max(0,c*(sx*dx[i]+sz*dz[i])+sy*y);
      const s2=res*res,s4=s2*s2,s8=s4*s4,s16=s8*s8,s32=s16*s16;
      const s64=s32*s32,s128=s64*s64,s256=s128*s128;
      const sun=10*s2+22*s16+17*s128+29*s256*s256;
      let R=226+(-58+63*thin)*mix+sun;
      let G=225+(-41+47*thin)*mix+sun*.86;
      let B=230+(-32+36*thin)*mix+sun*.5;
      const pale=pack(R,G,B);
      const depth=summits[i]-y;
      if(range){
        if(Math.abs(mx[i])<RIDGE_ARC&&y>0&&y<RIDGE_TOP){
          const xx=Math.floor((mx[i]/(2*RIDGE_ARC)+.5)*range.width);
          const yy=Math.floor((1-y/RIDGE_TOP)*range.height);
          const k=(yy*range.width+xx)*4;
          const strength=range.pixels[k+3]*(.81-.13*thin)/255;
          R+=(range.pixels[k]-R)*strength;
          G+=(range.pixels[k+1]-G)*strength;
          B+=(range.pixels[k+2]-B)*strength;
        }
      }else if(depth>-.012 && y>0 && dz[i]<-.08){
        const x=mx[i],u=(x+y*.52)*35-13,v=y*8+31;
        const gullies=noise(u,v)*.56+noise(u*2.46,v*2.46)*.27+noise(u*4.8,v*4.8)*.16;
        const fine=fractal((x+y*.27)*94+27,y*94+27);
        const snow=smooth(.28,.75,gullies*.88+fine*.76-depth*1.52);
        const rock=153+fine*45;
        const opacity=smooth(-.004,.012,depth)*haze*(.81-.35*thin);
        R+=((rock+(229-rock)*snow)-R)*opacity;
        G+=((rock+7+(225-rock)*snow)-G)*opacity;
        B+=((rock+18+(215-rock)*snow)-B)*opacity;
      }
      const mountain=pack(R,G,B),at=j*width+i;
      pixels[at]=mountain;
      if(pale!==mountain)changes.push(at,pale,mountain);
    }
  }
  cached={width,height,pixels};relief=Uint32Array.from(changes);stage=32;
  range=null; // The source is not sampled again once the weather lookup exists.
  return cached;
}
