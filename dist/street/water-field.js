// The last two rows of the existing eight-strip street atlas belong to
// structures that stand *in* the pond. A single panorama from the middle
// cannot see the arch's underside or the planks along the western jetty.
export const INLET={x:-24.38,z:-49.82,row:7};
export const PIER={x:-15.79,z:-47.56,row:8};
export const AUX_PROBES=[INLET,PIER];

/*
 * A periodic slope field, shared by the GPU and CPU versions of the water.
 * Each pair of channels is the gradient of one seeded wave spectrum, not
 * two independent noise channels. Integer wave numbers keep the seam
 * continuous. Separate scales and drift rates break up the repeating tile.
 */
const SIZE=128,MASK=SIZE-1,TAU=2*Math.PI;
let spectrum;

export function windField(){
  if(spectrum)return spectrum;
  const field=new Float32Array(SIZE*SIZE*4),wave=new Float32Array(SIZE);
  let seed=94283;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(const band of [0,2]){
    for(let i=0;i<44;i++){
      const radius=band?11+random()*16:3+random()*10;
      const angle=Math.PI*.413+(random()-.5)*(band?3.14:2.52);
      const kx=Math.round(radius*Math.cos(angle)),kz=Math.round(radius*Math.sin(angle));
      const phase=random()*TAU,gain=(.32+.68*random())/radius;
      for(let i=0;i<SIZE;i++)wave[i]=Math.cos(TAU*i/SIZE+phase)*gain;
      for(let z=0,j=band;z<SIZE;z++){
        for(let x=0;x<SIZE;x++,j+=4){
          const h=wave[(x*kx+z*kz)&MASK];
          field[j]+=kx*h;field[j+1]+=kz*h;
        }
      }
    }
  }
  const bytes=new Uint8ClampedArray(field.length);
  for(const band of [0,2]){
    let variance=0;
    for(let j=band;j<field.length;j+=4)variance+=field[j]**2+field[j+1]**2;
    const gain=43*Math.sqrt(SIZE*SIZE*2/variance);
    for(let j=band;j<field.length;j+=4){
      bytes[j]=127.5+gain*field[j];
      bytes[j+1]=127.5+gain*field[j+1];
    }
  }
  spectrum=new Uint8Array(bytes.buffer);
  return spectrum;
}

export function windTexture(T){
  const map=new T.DataTexture(windField(),SIZE,SIZE,T.RGBAFormat,T.UnsignedByteType);
  map.name='Ветер · капиллярная рябь';
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

function readPair(data,u,v,channel,out,offset){
  const s=u*SIZE-.5,t=v*SIZE-.5,x=Math.floor(s),z=Math.floor(t);
  const a=s-x,b=t-z,xx=(x&MASK)*4+channel,xx1=((x+1)&MASK)*4+channel;
  const row=(z&MASK)*4*SIZE,row1=((z+1)&MASK)*4*SIZE;
  const i=row+xx,j=row+xx1,k=row1+xx,l=row1+xx1;
  const w=(1-a)*(1-b),p=a*(1-b),q=(1-a)*b,r=a*b;
  out[offset]=(data[i]*w+data[j]*p+data[k]*q+data[l]*r)/255-.5;
  out[offset+1]=(data[i+1]*w+data[j+1]*p+data[k+1]*q+data[l+1]*r)/255-.5;
}
export function readWind(out,x,z,phase,detail){
  const data=spectrum||windField();
  readPair(data,x*.157+phase*8,z*.207-phase*31,0,out,0);
  if(detail>0)readPair(data,x*.248-phase*32,z*.319-phase*61,2,out,2);
  else out[2]=out[3]=0;
}
