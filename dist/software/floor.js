/**
 * A small local irradiance field captures narrow bands of light through
 * mullions and shadows under furniture. It uses the same visibility map and
 * window projections as the main renderer. All geometry and light work
 * happens once, not as the player walks through the room.
 */
import {bakeRoomShadows} from '../inside/shadow.js';
import {roomShade} from '../inside/softwareLight.js';

const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const srgb=l=>l<.0031308?l*12.92:1.055*Math.pow(l,1/2.4)-.055;
const gain=new Float32Array(4096);
for(let i=0;i<gain.length;i++)gain[i]=128*srgb(i/2048);
const byte=(value,ref)=>Math.min(255,Math.round(gain[Math.min(4095,Math.round(value*2048))]/ref));

function grid(occlusion,chapel,scale) {
  const size=occlusion.height,pitch=2*size,depth=occlusion.data;
  const x0=chapel?6:-19,z0=chapel?-20:-33;
  const width=(chapel?24:15)*scale+1,height=(chapel?16:14)*scale+1;
  const sx=size/(chapel?27:18),sz=size/(chapel?19:17);
  const xScale=1.5-x0,zScale=1.5-z0,offset=chapel?0:size;
  function index(x,z) {
    const col=Math.max(0,Math.min(size-1,Math.floor((x+xScale)*sx)));
    const row=Math.max(0,Math.min(size-1,Math.floor((z+zScale)*sz)));
    return (col+offset+pitch*row)*4;
  }
  const pixels=new Uint32Array(width*height);
  const contact=chapel?null:new Uint8Array(width*height);
  const light={direct:1,bounce:1,contact:1},out={r:0,g:0,b:0};
  const R=chapel?.138:.091,G=chapel?.068:.061,B=chapel?.036:.034;
  const r0=srgb(R),g0=srgb(G),b0=srgb(B);
  for(let j=0,k=0;j<height;j++)for(let i=0;i<width;i++,k++) {
    const x=x0+i/scale,z=z0+j/scale;
    const y=chapel&&x>=23.54?.192:.14;
    const a=index(x-y*34/31,z+y*24/31),b=index(x,z);
    const blocked=smooth((depth[a]/30-y-.043)/.063);
    light.direct=1-.88*(blocked*.56+depth[a+3]*.44/255);
    light.contact=1-.52*depth[b+2]/255;
    if(contact)contact[k]=Math.round(255*light.contact);
    if(chapel) {
      const c=index(x-y/.449,z-y*.392/.449);
      light.bounce=1-.81*smooth((depth[c+1]/30-y-.046)/.078);
    }
    roomShade(3,x,y,z,0,1,0,R,G,B,out,light);
    pixels[k]=byte(out.r,r0)|(byte(out.g,g0)<<8)|(byte(out.b,b0)<<16);
  }
  return {x0,z0,width,height,pixels,scale,contact};
}
export function bakeFloors(THREE,rooms,compact=false) {
  if(!rooms?.length)return null;
  const depth=bakeRoomShadows(THREE,rooms,compact?192:320);
  const scale=compact?15:23;
  const fields={chapel:grid(depth.image,true,scale),home:grid(depth.image,false,scale)};
  depth.dispose();
  return fields;
}
export function floorGain(fields,x,z) {
  const f=x>0?fields.chapel:fields.home;
  const {pixels,width,height,scale}=f;
  const u=Math.max(0,Math.min(width-1.00001,(x-f.x0)*scale));
  const v=Math.max(0,Math.min(height-1.00001,(z-f.z0)*scale));
  const ix=u|0,iy=v|0,dx=u-ix,dz=v-iy,i=iy*width+ix;
  const a=pixels[i],b=pixels[i+1],c=pixels[i+width],d=pixels[i+width+1];
  const aa=(1-dx)*(1-dz),bb=dx*(1-dz),cc=(1-dx)*dz,dd=dx*dz;
  const r=(a&255)*aa+(b&255)*bb+(c&255)*cc+(d&255)*dd;
  const g=(a>>>8&255)*aa+(b>>>8&255)*bb+(c>>>8&255)*cc+(d>>>8&255)*dd;
  const l=(a>>>16)*aa+(b>>>16)*bb+(c>>>16)*cc+(d>>>16)*dd;
  return ((l+.5)<<16)|((g+.5)<<8)|((r+.5)|0);
}
