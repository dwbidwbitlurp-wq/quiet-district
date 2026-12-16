/*
 * A boot carries a little water out of a puddle. Each sole wets and dries
 * independently; deposits are scene-local, never saved as progress.
 * Use the same small, worn tread on both renderers. Row zero is the heel.
 */
const SIZE=64,COUNT=6,LIFE=9.6;
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
let mask;
export function tread(){
  if(mask)return mask;
  mask=new Uint8Array(SIZE*SIZE*2);
  let seed=3814;
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let y=0;y<SIZE*2;y++)for(let x=0;x<SIZE;x++){
    // The inside of the sole (negative u) leaves a broken arch; never
    // stamp the bounding rectangle, even at grazing angles.
    const u=(x+.5)/SIZE*2-1,v=(y+.5)/SIZE-1;
    const toe=((u+.10*v)/.738)**2+((v-.339)/.606)**2;
    const heel=((u-.04)/.621)**4+((v+.633)/.294)**4;
    const arch=((u-.36)/.235)**2+((v+.234)/.316)**2;
    const edge=Math.min(toe,heel,arch);
    if(edge>1.18)continue;
    const treadLine=(v+.123*Math.abs(u)+.016*Math.sin(6*u))*8.24;
    const notch=Math.abs(treadLine-Math.round(treadLine));
    const gap=smooth((notch-.041)/.146);
    const rim=smooth((edge-.61)/.29);
    const cut=1-.40*smooth((.07-Math.abs(Math.abs(u)-.364))/.047);
    const area=Math.sin(x*.467+y*.155)+Math.sin(y*.284-x*.081);
    const pressure=.84+.115*area+.32*(noise()-.5);
    const erosion=smooth((1.112-edge+.129*(noise()-.5))/.30);
    const gaps=noise()<.085+.055*area ? .26 : 1;
    const print=erosion*(.277+.637*gap*cut+.072*rim)*pressure*gaps;
    mask[y*SIZE+x]=Math.min(255,266*print)|0;
  }
  return mask;
}

// The GPU builds levels from the red texture. Cache the same short
// pyramid on Canvas so grooves do not flicker on distant road pixels.
let levels;
export function treadLevels(){
  if(levels)return levels;
  levels=[tread()];
  for(let w=SIZE;w>4;w>>=1){
    const src=levels[levels.length-1],next=new Uint8Array(w*w/2);
    for(let i=0,k=0;i<2*w;i+=2)for(let j=0;j<w;j+=2){
      const offset=i*w+j;
      next[k++]=(src[offset]+src[offset+1]+src[offset+w]+src[offset+w+1]+2)>>2;
    }
    levels.push(next);
  }
  return levels;
}

export function printMap(T){
  const texture=new T.DataTexture(tread(),SIZE,2*SIZE,T.RedFormat,T.UnsignedByteType);
  texture.name='Дождь · след подошвы';
  texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
  texture.generateMipmaps=true;texture.needsUpdate=true;
  return texture;
}

export function trackStreet(b){
  const {ctx,T,root}=b;
  if(ctx.software)treadLevels();
  const prints=Array.from({length:COUNT},()=>new T.Vector4(0,0,0,0));
  const strength=new Float64Array(COUNT),start=new Float64Array(COUNT);
  const wet=[0,0],until=[0,0],lastX=[0,0],lastZ=[0,0];
  const bounds=new T.Vector4(),amount={value:0};
  const tracks=root.tracks={amount,prints,bounds};
  let previous=0;
  const clear=()=>{
    wet[0]=wet[1]=0;
    amount.value=0;
  };
  const dropFirst=()=>{
    for(let i=1;i<amount.value;i++){
      prints[i-1].copy(prints[i]);
      strength[i-1]=strength[i];start[i-1]=start[i];
    }
    amount.value--;
  };
  root.printStep=(x,z,yaw,side,surface)=>{
    if(ctx.settings?.motion===false||ctx.mode!=='play'||!Number.isFinite(x+z+yaw))return;
    const t=ctx.elapsed||0;
    const k=side>0?1:0;
    if(z< -21||surface!=='pool'&&surface!=='road'){
      wet[k]=0;
      return;
    }
    if(surface==='pool'){
      lastX[k]=x;lastZ[k]=z;wet[k]=1;
      until[k]=t+4.6;
      return;
    }
    if(t>until[k]||wet[k]<.215)return;
    // Do not carry water across a teleport or a restarted walk.
    if((x-lastX[k])**2+(z-lastZ[k])**2>23){wet[k]=0;return;}
    lastX[k]=x;lastZ[k]=z;
    const px=x+.11*side*Math.cos(yaw),pz=z-.11*side*Math.sin(yaw);
    if((ctx.groundHeight?.(px,pz)||0)>.024){wet[k]=0;return;}
    if(amount.value===COUNT)dropFirst();
    const idx=amount.value++;
    strength[idx]=side*wet[k];
    wet[k]*=.54;
    start[idx]=t;
    prints[idx].set(px,pz,yaw-.064*side,strength[idx]);
  };
  ctx.updates.push((dt,t)=>{
    if(t<previous||ctx.settings?.motion===false||ctx.mode==='title')clear();
    previous=t;
    if(!amount.value)return;
    while(amount.value&&t-start[0]>=LIFE)dropFirst();
    if(!amount.value)return;
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(let i=0;i<amount.value;i++){
      const p=prints[i];
      p.w=strength[i]*(1-smooth((t-start[i]-1.2)/(LIFE-1.2)));
      left=Math.min(left,p.x);top=Math.min(top,p.y);
      right=Math.max(right,p.x);bottom=Math.max(bottom,p.y);
    }
    bounds.set(left-.187,top-.187,right+.187,bottom+.187);
  });
  return tracks;
}
