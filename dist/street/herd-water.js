/*
 * A distant crossing can take place after the fixed park panorama was
 * captured. For renderers with no second eye, project the actual posed
 * animals onto a little window on the far bank. Its two channels contain
 * broad coat irradiance and coverage, not another scene colour buffer.
 */
const W=128,H=64,LEFT=-12.35,SPAN=13.2,Z=-72.25;
const SCALE=W/SPAN;
const cache=new WeakMap();

function allocate(count){
  return {
    u:new Float32Array(count),v:new Float32Array(count),z:new Uint8Array(count),
    data:new Uint8Array(2*W*H),depth:new Uint8Array(W*H),
    time:-1,version:0,x:0,y:0,back:0,adult:0,calf:0
  };
}

function cover(s,mesh,eye){
  if(!mesh.visible)return;
  const g=mesh.geometry,idx=g.index.array;
  const p=g.attributes.position.array,n=g.attributes.normal.array;
  const m=mesh.matrixWorld.elements,ex=eye.x,ey=.024-eye.y,ez=eye.z;
  const {u,v,z,data,depth}=s;
  for(let i=0,k=0;i<p.length;i+=3,k++){
    const a=p[i],b=p[i+1],c=p[i+2];
    const x=m[0]*a+m[4]*b+m[8]*c+m[12];
    const y=m[1]*a+m[5]*b+m[9]*c+m[13];
    const back=m[2]*a+m[6]*b+m[10]*c+m[14];
    const t=(Z-ez)/(back-ez);
    u[k]=(ex+(x-ex)*t-LEFT)*SCALE-.5;
    v[k]=(ey+(y-ey)*t)*SCALE-.5;
    z[k]=Math.max(1,Math.min(255,(back-Z)*72+127));
  }
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i],b=idx[i+1],c=idx[i+2];
    const x=u[a],y=v[a],ax=u[b]-x,ay=v[b]-y,bx=u[c]-x,by=v[c]-y;
    const determinant=ax*by-bx*ay;
    if(Math.abs(determinant)<.016)continue;
    const left=Math.max(0,Math.ceil(Math.min(x,u[b],u[c]))),right=Math.min(W-1,Math.floor(Math.max(x,u[b],u[c])));
    if(right<left)continue;
    const top=Math.max(0,Math.ceil(Math.min(y,v[b],v[c]))),bottom=Math.min(H-1,Math.floor(Math.max(y,v[b],v[c])));
    if(bottom<top)continue;
    const inv=1/determinant;
    const nx=n[3*a]+n[3*b]+n[3*c],ny=n[3*a+1]+n[3*b+1]+n[3*c+1];
    const level=Math.min(255,195+ny*13+nx*8);
    for(let row=top;row<=bottom;row++){
      const dy=row-y;
      for(let col=left,j=left+row*W;col<=right;col++,j++){
        const dx=col-x;
        const s=(dx*by-dy*bx)*inv,t=(dy*ax-dx*ay)*inv;
        if(s<0||t<0||s+t>1)continue;
        const d=(z[a]+(z[b]-z[a])*s+(z[c]-z[a])*t)|0;
        if(d<=depth[j])continue;
        depth[j]=d;
        data[j*2]=level;
        data[j*2+1]=255;
      }
    }
  }
}

export function crossingAt(ctx){
  const pair=ctx.giraffe?.crossing;
  if(!pair?.root?.visible||ctx.settings?.battery||ctx.mode==='title'||
     !(ctx.isFound?.('giraffe')??ctx.found?.has('giraffe')))return null;
  const eye=ctx.camera.position;
  if(eye.z< -59.5||eye.z> -31||eye.x< -28||eye.x>6||ctx.camera.matrixWorld.elements[10]<.03)return null;
  const {adult,calf}=pair;
  if(!adult?.geometry?.index||!calf?.geometry?.index||(!adult.visible&&!calf.visible))return null;
  let state=cache.get(ctx);
  if(!state){
    state=allocate(Math.max(adult.geometry.attributes.position.count,calf.geometry.attributes.position.count));
    cache.set(ctx,state);
  }
  const time=ctx.elapsed||0;
  const frozen=ctx.mode==='photo'||ctx.settings?.motion===false;
  const age=time-state.time;
  if(state.time>=0&&age>=0&&state.frozen===frozen&&
     state.showAdult===adult.visible&&state.showCalf===calf.visible){
    const dx=Math.abs(state.x-eye.x),dy=Math.abs(state.y-eye.y),dz=Math.abs(state.back-eye.z);
    // The bank is at most 1 m away from the animals and at least 12 m
    // from the eye. One normal stride moves the image by <1 mask texel.
    // In a paused photograph, let all the detail settle immediately.
    if(frozen){
      if(dx<.02&&dy<.02&&dz<.02&&state.adult===adult.position.x&&state.calf===calf.position.x)return state;
    }else if(dx<.82&&dy<.27&&dz<.86&&age<(ctx.quality==='low'?.15:.102))return state;
  }
  state.depth.fill(0);state.data.fill(0);
  pair.root.updateWorldMatrix(true,true);
  cover(state,adult,eye);
  cover(state,calf,eye);
  state.version++;state.time=time;state.frozen=frozen;
  state.showAdult=adult.visible;state.showCalf=calf.visible;
  state.x=eye.x;state.y=eye.y;state.back=eye.z;state.adult=adult.position.x;state.calf=calf.position.x;
  return state;
}

// Bilinear coverage carries the same ripple slope as branches and windows.
export function bankColour(state,env,x,z,rx,ry,rz){
  if(rz>-.35||ry<.012)return env;
  const hit=(Z-z)/rz,u=(x+rx*hit-LEFT)*SCALE-.5,v=(.012+ry*hit)*SCALE-.5;
  if(u<0||u>=W-1||v<7||v>=H-1)return env;
  const a=u|0,b=v|0,du=u-a,dv=v-b;
  const j=(b*W+a)*2,k=j+2*W,d=state.data;
  const aa=(1-du)*(1-dv),ab=du*(1-dv),ba=(1-du)*dv,bb=du*dv;
  const coverage=d[j+1]*aa+d[j+3]*ab+d[k+1]*ba+d[k+3]*bb;
  if(coverage<1)return env;
  // Broad mean of the authored coat. Skip the screen-sized spot detail.
  // Beyond the willow and the western canopy, only the underlying
  // panorama is trustworthy. Fade through that narrow frame of trees.
  const west=x+rx*(-67.12-z)/rz,east=x+rx*(-58.63-z)/rz;
  const opening=Math.min(1,(west+13.55)/.85,(-3.95-east)/1.33);
  if(opening<=0)return env;
  const fade=.81*Math.min(1,(v-7)/3)*opening/255;
  const ink=(d[j]*aa+d[j+2]*ab+d[k]*ba+d[k+2]*bb)*fade;
  const base=1-coverage*fade;
  const red=(env&255)*base+202*ink,green=(env>>>8&255)*base+149*ink,blue=(env>>>16&255)*base+104*ink;
  return 0xff000000|(blue<<16)|(green<<8)|red;
}

export function crossingTexture(b,mirror){
  const {ctx,root,T}=b,draw=root.updateWater,dispose=root.disposeWater;
  const map={value:null},active={value:0};
  let version=-1;
  root.updateWater=()=>{
    draw?.();
    const state=mirror.amount.value<.999?crossingAt(ctx):null;
    active.value=state?1:0;
    if(!state||version===state.version)return;
    if(!map.value){
      const texture=new T.DataTexture(state.data,W,H,T.RGFormat,T.UnsignedByteType);
      texture.name='Дальний берег · отражение';
      texture.magFilter=texture.minFilter=T.LinearFilter;
      map.value=texture;
    }
    version=state.version;
    map.value.needsUpdate=true;
  };
  root.disposeWater=()=>{
    map.value?.dispose();map.value=null;version=-1;active.value=0;
    dispose?.();
  };
  return {map,active};
}

export const crossingShader=`
  if(streetHerd>.5&&ray.z<-.35&&ray.y>.012){
    float hit=(-72.25-uv0.y)/ray.z;
    vec2 sampleUV=vec2((uv0.x+ray.x*hit+12.35)/13.2,(.012+ray.y*hit)/6.6);
    if(sampleUV.x>0.&&sampleUV.x<1.&&sampleUV.y>.117&&sampleUV.y<1.){
      vec2 mark=texture2D(streetCrossing,sampleUV).rg;
      if(mark.g>.001){
        float west=uv0.x+ray.x*(-67.12-uv0.y)/ray.z;
        float east=uv0.x+ray.x*(-58.63-uv0.y)/ray.z;
        float opening=clamp(min((west+13.55)/.85,(-3.95-east)/1.33),0.,1.);
        float shade=mark.r/mark.g;
        vec3 coat=vec3(.594,.303,.139)*(shade*shade);
        float coverage=.81*opening*mark.g*clamp((sampleUV.y*64.-7.5)/3.,0.,1.);
        env=mix(env,coat,coverage);
      }
    }
  }`;
