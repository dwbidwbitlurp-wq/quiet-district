import {clamp, mix, smooth, TAU, RIDGE_ARC, RIDGE_TOP} from './math.js';
import {byteLinear, linearByte, makeCloudSampler, cloudFractal, sampleOvercast, SNOW_ROCK, SNOW_BRIM, SNOW_TOP} from './weather.js';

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
  const noise=makeCloudSampler(),light=new Float32Array(3);
  const pack=([r,g,b])=>0xff000000|(linearByte(b)<<16)|(linearByte(g)<<8)|linearByte(r);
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
  for(let j=0;j<height;j++) {
    const phi=(.5-(j+.5)/height)*Math.PI;
    const y=Math.sin(phi),c=Math.cos(phi);
    const haze=smooth(.01,.13,y);
    // Below the horizon the scene uses the same bounced green-grey as
    // WebGL. Beyond the full blend it is genuinely independent of azimuth.
    if(y<-.46){
      sampleOvercast(0,y,-c,noise,light);
      pixels.fill(pack(light),j*width,(j+1)*width);
      continue;
    }
    for(let i=0;i<width;i++){
      const stratus=sampleOvercast(c*dx[i],y,c*dz[i],noise,light);
      const pale=pack(light);
      const depth=summits[i]-y;
      if(range){
        if(Math.abs(mx[i])<RIDGE_ARC&&y>0&&y<RIDGE_TOP){
          const xx=Math.floor((mx[i]/(2*RIDGE_ARC)+.5)*range.width);
          const yy=Math.floor((1-y/RIDGE_TOP)*range.height);
          const k=(yy*range.width+xx)*4;
          const strength=range.pixels[k+3]*(1-.19*stratus)/255;
          for(let col=0;col<3;col++)light[col]=mix(light[col],byteLinear(range.pixels[k+col]),strength);
        }
      }else if(depth>-.012 && y>0 && dz[i]<-.08){
        const x=mx[i],u=(x+y*.52)*35-13,v=y*8+31;
        const gullies=noise(u,v)*.56+noise(u*2.46,v*2.46)*.27+noise(u*4.8,v*4.8)*.16;
        const fine=cloudFractal(noise,(x+y*.27)*94+27,y*94+27);
        const snow=smooth(.30,.70,gullies*.88+fine*.76-depth*1.52);
        const opacity=smooth(-.003,.014,depth)*haze*(1-.40*stratus);
        for(let col=0;col<3;col++){
          const rock=mix(SNOW_ROCK[col],SNOW_BRIM[col],fine);
          light[col]=mix(light[col],mix(rock,SNOW_TOP[col],snow),opacity);
        }
      }
      const mountain=pack(light),at=j*width+i;
      pixels[at]=mountain;
      if(pale!==mountain)changes.push(at,pale,mountain);
    }
  }
  cached={width,height,pixels};relief=Uint32Array.from(changes);stage=32;
  range=null; // The source is not sampled again once the weather lookup exists.
  return cached;
}
