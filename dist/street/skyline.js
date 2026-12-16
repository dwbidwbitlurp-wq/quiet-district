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
 [16.48,-94.89,12.42,14.3,25.61,0,-.109,0,.592],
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
        vFogDepth*=1.-.349*clearAir*highGlass;
      #endif
    `);
  };
  mat.customProgramCacheKey=()=>'high-glass';
}
function cladding(b,r,w,h,kind,sun,roof,az=0){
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
    // Break the cloned glazing rhythm at building scale. The opposite
    // elevations see a different patch of sky and different damaged bays.
    const u0=a+du*(.025+az*.021+i*.039),v0=v+dv*(.037+j*.059);
    const uv=uvRect(u0,v0,u0+du*.82,v0+dv*.83);
    const delta=Math.sin(az*2.35+i*2.41+h*.74)*.045;
    b.pane('distant',[tint(dark,1-delta),tint(dark,1+delta),tint(light,1+delta),tint(light,1-delta)],
      px,h*(hi+lo)*.5,0,w/cols,h/rows,uv);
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
    b.at(0,0,d*.5,0,()=>cladding(b,r,w,h,kind,.95*shade,roof,0));
    b.at(0,0,-d*.5,PI,()=>cladding(b,r,w,h,kind,1.14*shade,roof,2));
    b.at(w*.5,0,0,PI*.5,()=>cladding(b,r,d,h,kind,1.13*shade,roof,1));
    b.at(-w*.5,0,0,-PI*.5,()=>cladding(b,r,d,h,kind,.79*shade,roof,3));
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

// Seen beyond the park, this narrower, ribbed tower plays against the low
// mid-century blocks. Its back wing steps down instead of blocking the ridge.
// The recesses are folded planes in the existing skyline batches.
function steppedTower(b){
  b.at(-28.5,-.4,-124.7,.105,()=>{
    const glass=uvRect(.513,.019,.741,.438);
    for(const [x,z,w,d,h] of [[-2.9,0,5.98,9.4,41.25],[2.43,-.11,4.76,8.35,36.73],[6.68,-1.23,3.8,6.42,32.24]]){
      for(const [px,pz,yaw,span,shade] of [[0,d/2,0,w,1.04],[0,-d/2,PI,w,.86],[-w/2,0,-PI/2,d,.91],[w/2,0,PI/2,d,.79]]){
        b.at(x+px,0,z+pz,yaw,()=>{
          const low=tint(0x667277,shade),high=tint(0xc0ccd6,shade);
          b.pane('distant',[low,low,high,high],0,h*.5,0,span,h,glass);
          const n=Math.max(2,Math.round(span/1.53));
          for(let j=0;j<=n;j++){
            const u=span*(j/n-.5);
            const rib=tint(0xa8afb0,shade);
            if(j===0||j===n)b.box('flat',rib,u,h*.507,.13,.115,h*1.014,.23,29);
            else b.pane('flat',rib,u,h*.5,.055,.12,h);
          }
          for(const y of [h-2.78,h-5.8])b.pane('flat',tint(0x5c6973,shade),0,y,.031,span,.17);
          b.box('stone',tint(0xc9cbc5,shade),0,h+.016,.041,span+.18,.135,.285,49);
        });
      }
      b.floor('stone',0x83908f,x,h,z,w,d);
      b.box('stone',0x8a959a,x,h+.63,z,w*.51,1.23,d*.52,31);
    }
  });
}

// The northern blocks have an older skyline beneath the glass curtain
// walls. The brick stair tower, zinc crown and recessed banking hall use
// existing materials but have very different outlines from the four sides.
function upperCity(b){
  b.at(-5.876,-.194,-80.421,.067,()=>{
    b.box('stone',0x877970,0,7.328,0,4.582,14.894,3.535,31);
    b.pane('distant',[0x6a6862,0x7d7a76,0xbeb9a3,0xa69f94],
      -.486,9.163,1.778,3.559,10.887,uvRect(.006,.199,.255,.498));
    b.at(-2.294,0,0,-PI*.5,()=>{
      b.pane('distant',[0x545353,0x635f55,0x858078,0x797267],
        0,9.163,0,3.504,10.887,uvRect(.249,.149,.496,.448));
    });
    b.box('stone',0xd1c4a4,1.701,7.687,.779,1.631,15.557,2.489,31);
    for(const y of [5.801,7.499,9.197,10.895,12.593]){
      b.pane('flat',0x3e504d,1.399,y,2.037,.344,.832);
      b.box('stone',0xcfc0a7,1.399,y-.461,2.109,.453,.067,.194,17);
    }
    for(const y of [4.1,13.97,14.654]){
      b.box('stone',0xd5ccbb,0,y,1.868,4.73,.206,.325,61);
      b.box('stone',0x99978c,-2.324,y,0,.261,.179,3.773,57);
    }
    b.box('stone',0x6b6053,-.067,14.831,0,4.726,.183,3.719,31);
    b.box('stone',0xaba18e,1.701,15.421,.779,1.887,.232,2.726,31);
    b.box('stone',0x766e61,.916,15.697,.384,.428,.442,.729,31);
    for(const x of [-1.497,-1.239,-.812])
      b.tube('stone',0x858281,[x,14.853,-.373],[x,15.513-.333*x,-.373],.083,.091,6);
  });

  // A stone central bay rises just above the setbacks of the tall tower.
  // Bright fluting on its sides breaks the regular rhythm of glazing.
  b.at(.87,-.211,-95.5,.158,()=>{
    const cx=-1.582;
    b.box('stone',0x748184,cx,16.737,6.411,3.544,22.128,1.327,31);
    b.pane('distant',[0x514f47,0x4c5359,0x838991,0x9ca5b9],
      cx,16.406,7.084,2.916,21.384,uvRect(.506,.007,.672,.496));
    for(const s of [-1,1]){
      const x=cx+s*1.593;
      b.box('flat',s<0?0xc0c0ad:0xc9cdcf,x,16.933,7.264,.356,22.689,.43,29);
      b.box('stone',0x8a948f,x+.344*s,16.104,6.818,.345,21.248,.627,29);
      b.box('stone',0x929b99,x+1.231*s,15.439,6.415,.462,20.23,.559,29);
      b.box('flat',0xcccbc0,x+.344*s,26.739,6.818,.397,.122,.827,31);
      b.box('flat',0xc7c5c6,x,28.239,7.196,.594,.212,.686,31);
      for(const k of [1,2])b.box('stone',0x929c97,x+(.11+.138*k)*s,16.091,7.117,.089,20.887,.12,29);
    }
    for(const [w,h,y,d] of [[3.221,.524,27.977,1.64],[2.634,.673,28.56,1.558],[1.937,.517,29.095,1.357]]){
      b.box('stone',0xa8a092,cx,y,6.314,w,h,d,31);
      b.box('flat',0xd2cfc0,cx,y+h*.478,6.314,w+.151,.089,d+.142,31);
    }
    for(const y of [23.619,24.126,24.633]){
      b.box('flat',0x9ca4a7,2.976,y,6.301,6.321,.093,.259,49);
    }
  });

  // Condenser grilles, missing panes and staggered rooflights catch the
  // changing parallax behind the church, far beyond the garden boundary.
  b.at(16.48,-.211,-94.89,-.109,()=>{
    b.box('stone',0x626e76,-3.124,26.344,3.927,5.56,1.52,4.337,31);
    b.box('stone',0x9ca6a2,-3.124,27.173,3.927,5.871,.241,4.552,31);
    for(const x of [-5.01,-3.803,-2.596,-1.389]){
      b.pane('flat',0x384343,x,26.46,6.112,1.09,.836);
      for(const y of [26.247,26.476,26.708])b.pane('flat',0x889190,x,y,6.119,1.095,.071);
    }
    for(const [u,v] of [[0,9],[1,9],[2,5],[6,4],[8,11],[8,10]]){
      const x=(u-4.5)*1.242,y=(v+.5)*1.97;
      b.pane('distant',0x233141,x,y,7.198,1.153,1.764,uvRect(.017,.554,.061,.587));
      b.face('distant',0xc2c9c4,[[x-.569,y+.857,7.213],[x-.446,y+.228,7.213],[x+.441,y+.857,7.213]],
        [[.074,.943],[.097,.915],[.113,.943]]);
    }
  });
  b.at(-10.7,-.211,-88.6,.17,()=>{
    b.box('stone',0x586371,-2.773,18.994,3.56,2.33,2.03,1.791,31);
    b.box('stone',0x818b93,-2.773,20.073,3.56,2.618,.183,2.056,31);
    for(const x of [-3.467,-2.813,-2.159]){
      b.pane('flat',0x383d43,x,19.28,4.478,.531,1.06);
    }
    b.tube('flat',0x71706a,[-3.439,20.057,3.456],[-3.439,21.697,3.456],.056,.018,5,false);
    for(const a of [7.785,8.059,13.414,13.651,17.92]){
      b.pane('distant',0x242b2e,0,a,5.855,9.694,.124,uvRect(.008,.53,.483,.535));
    }
  });
  b.at(31.86,-.211,-91.45,-.183,()=>{
    for(const s of [-1,1]){
      for(let j=7;j<20;j+=2){
        b.at(s*7.493,0,0,s*PI*.5,()=>{
          b.pane('flat',0x394857,0,j*(33.76/20),.011,18.336,.167);
          b.pane('flat',0x899aa3,0,j*(33.76/20)+.113,.011,18.336,.063);
        });
      }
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

function gallery(b,x,w,y,index,front){
  // A low line of old covered shops frames the far bank. Run a shadow
  // strip inside the colonnade, then step the fascia above each shop.
  const ledge=front?0xb0a58c:0x9ca18d;
  const wall=front?0x857f6e:0x75796d;
  const h=Math.min(y-.37,3.407);
  const dim=index===5||index===1,arcade=front&&(index>=1&&index<=5);
  if(arcade){
    b.pane('stone',dim?0x303636:0x354040,x,(h+.861)*.5,1.729,w-.17,h-.861);
    for(const col of [-3.982,0,3.982]){
      const xx=x+col;
      b.box('stone',wall,xx,h*.5,1.858,.304,h,.379,29);
      b.box('stone',ledge,xx,h+.084,1.894,.52,.314,.446,61);
    }
    b.box('stone',0x33302a,x,h+.294,1.953,w-.068,.169,.422,61);
    b.box('stone',ledge,x,h+.405,1.947,w+.041,.109,.474,61);
  }else{
    b.box('stone',wall,x,h+.059,1.854,w+.023,.19,.351,61);
    b.box('stone',wall,x-w*.42,h*.483,1.763,.137,h,.221,29);
  }
  b.box('stone',wall,x,1.178,1.823,w,.163,.284,61);
  if(front&&y>4.421){
    const high=y-.713;
    b.pane('stone',0x443d33,x,high,1.738,w-.483,.521);
    for(let i=0;i<6;i++)b.pane('stone',ledge,x+(i-2.5)*1.409,high,1.764,.121,.557);
    b.box('stone',ledge,x,high-.275,1.868,w-.291,.134,.312,49);
  }
  if(index%3===0){
    // Weathered service rail and head of a stair.
    const bottom=y+.176,top=bottom+.62,span=w*.386;
    b.box('stone',wall,x-w*.074,y+.478,-.076,w*.423,.811,1.22,31);
    b.box('stone',ledge,x-w*.074,y+.91,-.076,w*.481,.112,1.498,31);
    for(let i=-2;i<=2;i++)
      b.pane('stone',0x636661,x+i*span*.5,(top+bottom)*.5,1.628,.061,.752);
    for(const a of [top,top-.318])b.pane('stone',0x75776b,x,a,1.638,2*span,.065);
  }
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
        gallery(b,xx,slot,height,i,num===8);
        const n=Math.max(3,Math.floor(slot/2.1));
        for(let j=0;j<n;j++){
          b.pane('slum',0x7d8074,xx+(j-(n-1)*.5)*1.99,2.27,1.758,1.408,1.986,tile(r.pick([2,4,8,11,13])));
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
    upperCity(b);
    gothic(b,r,12.764,-81.961);
  });
  b.section('far-civic-layer',()=>steppedTower(b));
  b.section('east-blocks',()=>{for(const q of eastBlocks)tower(b,r,q)});
  b.section('west-blocks',()=>{for(const q of westBlocks)tower(b,r,q)});
  b.section('south-blocks',()=>{for(const q of southBlocks)tower(b,r,q)});
  b.section('horizon',()=>lowRing(b,r));
}
