/*
 * Beyond the rails: silhouettes are fully modelled in the round. The long
 * rows use baked original curtain-wall panels so the city is cheap at scale.
 */
import {PI,TAU,rng,mix,tint,tile,lerpColor,uvRect} from './forge.js';
const caps=[0x69757a,0x646e79,0x8e8879,0x6a7476];

// x,z, footprint, height, façade family, yaw, roof profile, optional weather-darkening
const northBlocks=[
 [-66,-83,15.8,14.4,28.5,0, .13,0],
 [-57,-106,16.3,18.3,39.6,1,.04,1],
 [-47,-88,12.7,16.2,37.6,3,.14,2,.903],
 // Let the alpine ridge show through this lower stretch of the old port.
 [-38.4,-95.7,11,15,16.8,2,.19,0],
 [-29,-88.2,8.6,10.6,11.72,3,.08,3,.734],
 [-20.3,-99.2,15.1,13.3,15.9,0,.027,0,.852],
 [-19.45,-82,8.4,9.1,11.04,2,-.12,1,.876],
 [-10.7,-88.6,9.7,11.3,18.02,0,.17,3,.517],
 [ .87,-95.5,12.36,12.1,26.43,3,.158,2,.677],
 [ 1.808,-81.18,8.75,7.63,9.061,2,-.043,0,.71],
 [12.87,-111,12.74,16.13,29.04,1,-.14,1,.574],
 [18.06,-94.89,12.42,14.3,29.12,0,-.109,0,.592],
 [31.86,-91.45,14.8,18.48,33.76,1,-.183,1,.523],
 [40.97,-107.32,15.38,11.3,42.61,0,.074,2,.732],
 [43.87,-82.49,11.49,12.06,23.84,3,.283,1,.591],
 [53.8,-90.89,13.4,18.4,28.28,1,.11,3],
 [66.1,-74.7,16.4,13.1,36.03,0,-.19,1]
];
const eastBlocks=[
 [48,-67.43,15.3,11.2,22.79,1,-.04,3],
 [61.97,-53.12,11.3,16.1,37.7,3,-.08,1],
 [45.74,-49.67,10.37,12.33,16.9,2,.09,0],
 [56.76,-33.95,15.3,17.4,28.77,0,.31,3],
 [44.14,-26.91,8.76,13.98,14.29,2,.21,1],
 [58.7,-10.07,18.78,19.5,39.67,1,-.08,1],
 [42.52,-8,11.95,12.37,21.24,2,-.08,3],
 [48.61,8.72,16.2,13.51,18.76,0,.14,3],
 [64.05,31.7,17.54,16.41,26.22,2,.18,0],
 [40.56,44.38,14.1,21.2,20.36,2,-.16,0]
];
const westBlocks=[
 [-43.2,-64.62,10.12,16.77,18.66,2,.26,0],
 [-55.33,-62.14,11.23,17.78,27.47,3,.09,2],
 [-51.67,-43.1,17.89,15.14,28.01,0,-.14,2],
 [-39.23,-42.35,8.41,13.7,13.3,2,-.04,1],
 [-45.1,-23.32,15.2,19.2,18.3,0,.25,0],
 [-55.96,-8.07,16.6,13.32,29.3,2,.208,3],
 [-41.32,-4.56,13.3,16.54,13.72,2,-.111,1],
 [-47.75,16.74,16.77,19.58,22.44,2,.106,3],
 [-37.59,39.26,9.81,11.46,19.3,2,.064,0],
 [-63.57,42.15,17.51,14.76,32.69,0,.21,0]
];
const southBlocks=[
 [-24.2,61.92,12.43,16.36,17.72,2,.051,0],
 [-11.89,71.22,14.45,15.68,26.83,3,.16,1],
 [ .62,67.26,8.31,13.34,22.15,2,-.05,3],
 [13.66,61.14,12.55,14.21,16.37,0,-.077,0],
 [24.77,73.75,12.18,13.78,29.45,2,-.061,0]
];

// The mirrored towers climb above the low layer of moisture over the lake.
// Leave the glass veiled when looking from town or through the dense grove.
// Reuse the engine's live fog uniforms so the change follows the walk.
function highGlass(b){
  const mat=b.material('distant');
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=`#if defined(USE_FOG) && defined(FOG_EXP2)
      uniform float fogDensity;
    #endif
    `+shader.vertexShader.replace('#include <fog_vertex>',`
      #include <fog_vertex>
      #if defined(USE_FOG) && defined(FOG_EXP2)
        float clearAir=(1.-smoothstep(.0127,.01569,fogDensity))*smoothstep(28.,36.,-cameraPosition.z);
        float highGlass=smoothstep(1.7,17.,position.y)*smoothstep(73.,80.,-position.z);
        vFogDepth*=1.-.408*clearAir*highGlass;
      #endif
    `);
  };
  mat.customProgramCacheKey=()=>'high-glass';
}
function cladding(b,r,w,h,kind,sun,roof){
  const tileUV=tile(kind,2,2,.0014);
  const a=tileUV[0][0],v=tileUV[0][1],du=tileUV[1][0]-a,dv=tileUV[3][1]-v;
  const cols=Math.max(1,Math.ceil(w/16.8)),rows=Math.max(1,Math.ceil(h/29));
  const slab=kind===2;
  const wash=slab?0xc2b7a4:kind===1?0xcad3e1:0xbac7d3;
  const ground=tint(slab?0x8e877e:0x626f77,sun),crown=tint(slab?0xffead1:0xe4f0fb,sun);
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
    const hi=(j+1)/rows,lo=j/rows;
    const px=-w*.5+(w/cols)*(i+.5);
    const light=lerpColor(ground,crown,hi),dark=lerpColor(ground,crown,lo);
    const uv=uvRect(a,v,a+du,v+dv);
    b.pane('distant',[dark,dark,light,light],px,h*(hi+lo)*.5,0,w/cols,h/rows,uv);
  }
  if(kind===3||kind===0){
    const count=Math.floor(w/3.8);
    for(let i=0;i<=count;i++){
      const x=-w*.5+w*i/count;
      b.box('stone',tint(kind===3?0xadaba3:0x727d80,sun),x,h*.502,.063,.133,h*1.013,.181,29);
    }
  }
  if(kind===2||roof===2){
    let floors=Math.round(h/3.1);
    for(let i=3;i<floors;i+=3){
      b.box('stone',tint(wash,.79*sun),0,i*h/floors,.063,w+.097,.131,.163,49);
    }
  }
  b.box('stone',tint(caps[kind],sun),0,h-.19,.041,w+.16,.39,.19,49);
  if(r()<.73)b.box('stone',tint(0xcccbc1,sun),0,h+.033,.055,w+.221,.107,.253,49);
}
function tower(b,r,[x,z,w,d,h,kind,yaw,roof,shade=1]) {
  b.at(x,-.211,z,yaw,()=>{
    b.at(0,0,d*.5,0,()=>cladding(b,r,w,h,kind,.95*shade,roof));
    b.at(0,0,-d*.5,PI,()=>cladding(b,r,w,h,kind,1.14*shade,roof));
    b.at(w*.5,0,0,PI*.5,()=>cladding(b,r,d,h,kind,1.13*shade,roof));
    b.at(-w*.5,0,0,-PI*.5,()=>cladding(b,r,d,h,kind,.79*shade,roof));
    b.floor('stone',caps[kind],0,h,0,w,d);
    let extra=0;
    if(roof===1) {
      b.box('stone',caps[kind],-.083*w,h+.61,.063*d,w*.58,1.233,d*.54,31);
      extra=1.22;
    }else if(roof===2){
      b.box('stone',caps[kind],0,h+.531,0,w*.84,1.065,d*.84,31);
      b.box('stone',tint(caps[kind],.84),0,h+1.81,0,w*.64,1.527,d*.64,31);
      b.box('stone',caps[kind],0,h+3.07,0,w*.35,1.091,d*.35,31);
      extra=3.62;
      b.tube('flat',0x727771,[0,h+extra,0],[0,h+extra+r(2.6,5.51),0],.083,.026,5,false);
    }else if(roof===3) {
      b.box('stone',tint(caps[kind],.84),w*.22,h+.89,0,w*.39,1.814,d*.74,31);
      b.box('stone',tint(caps[kind],1.16),w*.22,h+1.816,0,w*.411,.11,d*.775,31);
    }
    const n=1+Math.floor(w*.12);
    for(let k=0;k<n;k++){
      const v=r(.78,1.71);
      b.box('stone',tint(caps[kind],r(.70,1.27)),r(-.236,.25)*w,h+extra+.39*v,r(-.22,.19)*d,v,v*.78,v*.91,31);
    }
  });
}
function spire(b){
  // Cut limestone on eight facets. The lower courses have weathered to
  // gray while the last cap catches a stripe of evening light.
  const sides=8;
  const point=(k,v,r=1)=>[Math.cos(k*TAU/sides+PI/8)*(1.671-1.606*v)*r,18.29+6.48*v,
    Math.sin(k*TAU/sides+PI/8)*(1.671-1.606*v)*r];
  for(let k=0;k<sides;k++){
    const f=k+1;
    const gain=.931+.119*Math.cos((k+.48)*TAU/sides+1.23);
    const lower=tint(0xbeb9ac,gain),upper=tint(0xfaf1da,gain);
    b.face('flat',[lower,upper,upper,lower],[point(k,0),point(k,1),point(f,1),point(f,0)]);
    for(const v of [.158,.423,.744]){
      b.face('flat',tint(0x9c988b,gain),[point(k,v,1.008),point(k,v+.013,1.008),
        point(f,v+.013,1.008),point(f,v,1.008)]);
    }
    b.beam('flat',tint(0xfff1d8,gain),point(k,.003),point(k,.958),.053,.066,false);
  }
  b.tube('flat',0xf3cb87,[0,24.538,0],[0,24.859,0],.133,.075,6);
}
function gothic(b,r,x,z) {
  // A pair of narrow spires peeks through the blue commercial blocks.
  const cream=0xf2e5cf,gray=0xbeb9a3,slate=0x545e60;
  const lancet=(x,y,z,w,h,col=0x4c5755)=>{
    const l=x-w*.5,e=x+w*.5,u=y+h-w*.60;
    b.face('flat',col,[[l,y,z],[e,y,z],[e,u,z],[x,y+h,z],[l,u,z]]);
    b.box('stone',gray,x,u-.021,z+.033,w,.079,.063,49);
    b.box('stone',0xaea694,x,y+h*.45,z+.023,.037,h*.92,.053,13);
    b.beam('stone',cream,[l,u,z+.02],[x,y+h,z+.024],.058,.061);
    b.beam('stone',cream,[e,u,z+.02],[x,y+h,z+.024],.058,.061);
  };
  b.at(x,-.14,z,-.112,()=>{
    b.box('stone',cream,0,5.784,0,12.93,11.831,11.22,31);
    b.face('stone',0xe8dec7,[[-6.466,11.674,5.622],[6.461,11.674,5.622],[0,16.39,5.622]]);
    for(const s of [-1,1]){
      const x=s*5.061;
      b.at(x,0,4.21,0,()=>{
        b.box('stone',0xf3ebd7,0,7.143,0,3.713,14.515,3.956,31);
        for(const y of [5.66,10.446,13.87,14.577]){
          b.box('stone',tint(cream,r(.92,1.11)),0,y,0,3.983,.271,4.149);
        }
        b.box('flat',0xe2d6c3,0,15.779,0,3.231,2.597,3.513,31);
        b.box('stone',cream,0,17.104,0,3.454,.292,3.674);
        for(const q of [-1,1]){
          b.box('flat',0xeee7d4,q*1.713,7.18,1.992,.241,14.41,.349,29);
          b.tube('flat',0xe0d5c2,[q*1.51,14.51,1.497],[q*1.51,18.481,1.497],.231,.123,6,true);
          b.tube('flat',cream,[q*1.51,18.433,1.497],[q*1.51,20.131,1.497],.276,.014,5,false);
          lancet(q*.716,11.01,1.984,.853,2.57);
          lancet(q*.59,14.784,1.784,.819,2.064,0x353931);
        }
        for(const side of [-1,1]) b.at(side*1.658,0,0,side*PI*.5,()=>{
          for(const q of [-1,1])lancet(q*.61,14.779,.113,.783,2.06,0x464e4b);
        });
        b.tube('stone',0xd6cbb8,[0,17.245,0],[0,18.29,0],2.152,1.66,8,true,PI/8);
        spire(b);
        b.tube('flat',gray,[0,24.612,0],[0,25.86,0],.082,.041,6,false);
        b.box('flat',gray,0,25.481,0,.596,.08,.063,31);
      });
    }
    b.at(0,11.73,5.683,0,()=>{
      b.tube('stone',0xcbbea5,[0,0,.013],[0,0,.14],1.631,1.592,16,true);
      b.tube('flat',0x526266,[0,0,.151],[0,0,.17],1.324,1.356,16,true);
      for(let k=0;k<6;k++)b.at(0,0,.198,0,()=>b.box('stone',cream,0,0,0,2.715,.071,.069,1),0,k*PI/6);
    });
    for(const k of [-1,0,1])lancet(1.47*k,5.263,5.633,.818,3.994);
    b.face('stone',slate,[[-6.62,11.61,-5.7],[-6.62,11.61,5.7],[0,16.46,5.7],[0,16.46,-5.7]]);
    b.face('stone',slate,[[6.62,11.61,5.7],[6.62,11.61,-5.7],[0,16.46,-5.7],[0,16.46,5.7]]);
  },0,0,.836,.879,.836);
}
function lowRing(b,r){
  // Low peripheral structures ground the distant skyline behind moving trees.
  for(const [x,z,yaw,w,num] of [[-1,-77,0,72,8],[39,-43,-PI*.5,52,6],[-39,-50,PI*.5,51,6]]){
    b.at(x,0,z,yaw,()=>{
      const slot=w/num;
      for(let i=0;i<num;i++){
        const xx=(i-(num-1)*.5)*slot;
        const height=r(3.627,6.278);
        const shade=r.pick([0x6c7369,0x646959,0x797766,0x716e62]);
        b.box('render',shade,xx,height*.49,-.74,slot+.006,height,4.89,31);
        b.box('stone',tint(shade,1.34),xx,height+.015,-.06,slot+.054,.271,4.278);
        const n=Math.max(3,Math.floor(slot/2.1));
        for(let j=0;j<n;j++){
          b.pane('slum',0x7d8074,xx+(j-(n-1)*.5)*1.99,2.27,1.711,1.408,1.986,tile(r.pick([2,4,8,11,13])));
        }
        if(r()<.67)b.ivy(xx+r(-1.3,1.3),height+.046,1.895,r(2.3,3.76),height*.81,0,1,.64);
      }
    });
  }
}
export function skyline(b) {
  highGlass(b);
  const r=rng(52921);
  b.section('northern-skyline',()=>{
    for(const q of northBlocks)tower(b,r,q);
    gothic(b,r,12.764,-81.961);
  });
  b.section('east-blocks',()=>{for(const q of eastBlocks)tower(b,r,q)});
  b.section('west-blocks',()=>{for(const q of westBlocks)tower(b,r,q)});
  b.section('south-blocks',()=>{for(const q of southBlocks)tower(b,r,q)});
  b.section('horizon',()=>lowRing(b,r));
}
