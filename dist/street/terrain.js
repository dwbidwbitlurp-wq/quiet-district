import {PI,TAU,rng,mix,tint,lerpColor,clamp,tile,smooth} from './forge.js';
import {PUDDLES,PATHS,localToWorld} from './layout.js';

const angle=(a,b)=>Math.atan2(b,a);
const pond=PUDDLES[PUDDLES.length-1];
const creekAngle=2.9162;
function radiusAt(t,seed,pond,inlet=true) {
  const scale=pond?.72:1;
  let r=1+scale*(.115*Math.sin(t*3+seed)+.072*Math.sin(t*7-seed*.21)
    +.044*Math.cos(t*11+seed*.8)+.035*Math.sin(t*19+seed*3.1)
    +.022*Math.cos(t*27+seed)*Math.sin(t*9+seed)
    +(pond?0:.017*Math.sin(t*43+seed*.47)+.011*Math.cos(t*53-seed)));
  if(pond&&inlet){
    // Narrow, shallow arm of water under the footbridge. This is part of
    // the same contour (and reflection surface), not an overlay rectangle.
    const u=((t%TAU+TAU)%TAU-creekAngle)/.113;
    if(Math.abs(u)<4)r+=.968*Math.exp(-u*u);
  }
  return r;
}
export function pondPoint(t,out=1,inlet=true) {
  const r=radiusAt(t,pond.seed,true,inlet)*out;
  return localToWorld(Math.cos(t)*r*pond.w*.5,Math.sin(t)*r*pond.d*.5,pond.x,pond.z,pond.yaw);
}
// Inverse of pondPoint, including each small bay cut into the shore.
export function pondRatio(x,z,inlet=true){
  const c=Math.cos(pond.yaw),s=Math.sin(pond.yaw);
  const u=((x-pond.x)*c-(z-pond.z)*s)/(.5*pond.w);
  const v=((x-pond.x)*s+(z-pond.z)*c)/(.5*pond.d);
  return Math.hypot(u,v)/radiusAt(Math.atan2(v,u),pond.seed,true,inlet);
}
export function wetAt(x,z,margin=0){
  for(const p of PUDDLES) {
    if(Math.abs(x-p.x)>(p.pond?p.w*1.073+2*margin:p.w+margin)||Math.abs(z-p.z)>p.d+margin)continue;
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
    const u=((x-p.x)*c-(z-p.z)*s)/(p.w*.5+margin),
          v=((x-p.x)*s+(z-p.z)*c)/(p.d*.5+margin);
    if(u*u+v*v>(p.pond?5.08:1.8))continue;
    if(Math.hypot(u,v)<radiusAt(angle(u,v),p.seed,p.pond))return p;
  }
}
function patch(b,m,col,x,y,z,w,d,r,detail=9,depth=.03,light=1) {
  const points=[];
  for(let i=0;i<detail;i++){
    const a=-TAU*i/detail;
    points.push([x+w*.5*Math.cos(a)*r(.74,1.19),y+r(-.004,.003),z+d*.5*Math.sin(a)*r(.78,1.14)]);
  }
  for(let k=0;k<detail;k++){
    const a=points[k],f=points[(k+1)%detail];
    b.face(m,col,[[x,y,z],a,f],null,light);
    if(depth>0) b.face('stone',tint(col,.47),[[a[0],y-depth,a[2]],[f[0],y-depth,f[2]],f,a]);
  }
}
function baseGround(b,r) {
  // Overscan beyond the park and city to avoid a void at a distant horizon.
  b.floor('soil',0x939983,0,-.16,-21,355,342);
  const x0=-40,z0=-76,step=2.4,nx=34,nz=50;
  const verts=[];
  for(let j=0;j<=nz;j++){
    const row=[];verts.push(row);
    for(let i=0;i<=nx;i++){
      const x=x0+i*step,z=z0+j*step;
      const light=.64+.18*Math.sin(x*.29+z*.44)+.12*Math.cos(x*.17-z*.25)+r(-.08,.08);
      // Short grass and clover continue beneath the taller seed heads. Let
      // the cooler, darker wet soil show through by the water and in town.
      const lawn=smooth(-31.93,-37.72,z)*smooth(-76,-69,z)*
        smooth(39.3,30.77,Math.abs(x))*smooth(1.014,1.228,pondRatio(x,z));
      const low=lerpColor(0xa6a784,0xb4ca7e,lawn),high=lerpColor(0xfffcce,0xe9ffbd,lawn);
      row.push({p:[x,-.011,z],c:lerpColor(low,high,clamp(light)),shade:1+lawn*(.493+.485*light)});
    }
  }
  for(let j=1;j<=nz;j++)for(let i=1;i<=nx;i++){
    let q=[verts[j][i-1],verts[j][i],verts[j-1][i],verts[j-1][i-1]];
    b.face('soil',q.map(v=>v.c),q.map(v=>v.p),null,q.map(v=>v.shade));
  }
  // The paths use the same projected grain as the ground. Sampling the
  // triangle beneath each outer edge keeps naturally soft transitions,
  // even where the lawn fades to darker mud under the trees.
  return (x,z)=>{
    const tx=clamp((x-x0)/step,0,nx-.00001),tz=clamp((z-z0)/step,0,nz-.00001);
    const i=Math.floor(tx),j=Math.floor(tz),u=tx-i,v=tz-j;
    const a=verts[j+1][i],c=verts[j][i+1],far=u+v>1;
    const q=far?verts[j+1][i+1]:verts[j][i];
    const m=Math.abs(1-u-v),t=(far?1-v:u)/Math.max(1-m,.000001);
    return {c:lerpColor(lerpColor(a.c,c.c,t),q.c,m),shade:mix(mix(a.shade,c.shade,t),q.shade,m)};
  };
}
function street(b,r) {
  const joints=[],n=54,m=9;
  for(let j=0;j<=n;j++){
    const row=[];joints.push(row);
    let z=39.1-60.35*j/n;
    for(let i=0;i<=m;i++){
      const side=i==0?-1:i===m?1:0;
      const x=side?side*(5.68+r(-.23,.38)):mix(-5.4,5.4,i/m)+r(-.10,.10);
      let tinting= .913+.075*Math.sin(z*.62+x*.43)+r(-.091,.122);
      if(side)tinting*=r(.67,.89);
      const pl=[x,.001,z+(j===n?r(-.29,.50):r(-.085,.085))];
      const lane=smooth(4.112,.718,Math.abs(x-.339))*
        smooth(13.034,17.713,z)*smooth(33.63,27.28,z);
      const pale=lerpColor(0xfffffd,0xeef4ff,lane);
      const light=1+lane*(.396+.062*Math.cos(x*1.12+z*.894));
      row.push({p:pl,c:lerpColor(0x8c8272,pale,clamp(tinting)),light});
    }
  }
  for(let j=1;j<=n;j++)for(let i=1;i<=m;i++){
    let q=[joints[j-1][i-1],joints[j-1][i],joints[j][i],joints[j][i-1]];
    b.face('asphalt',q.map(v=>v.c),q.map(v=>v.p),null,q.map(v=>v.light));
  }
  // Old cross street and dark, secluded yard.
  for(const x of [-1,1]) {
    b.floor('asphalt',0xb5ab96,x*18.15,-.002,-1.62,25.9,5.69);
    for(let k=0;k<35;k++) {
      const px=x*r(6.7,30),pz=r(-4.3,1.1);
      patch(b,'soil',0xc7c8a9,px,.007,pz,r(.31,2.1),r(.21,1.2),r,7,0);
    }
  }
  b.floor('asphalt',0x938e7d,-13.21,-.004,-11.63,6.99,15.46);
  // Collapsed and heaved slabs: a physically legible, broken edge, not a grid.
  for(let k=0;k<72;k++) {
    const x=r.sign()*r(2.81,5.39),z=r(-19.1,38.2);
    if(wetAt(x,z,.36))continue;
    patch(b,'soil',r.pick([0xbeae92,0xb5b091,0xcac89b]),x,r(.011,.023),z,r(.68,2.11),r(.8,2.9),r,10,0);
  }
  for(let k=0;k<46;k++){
    const x=r(-5.29,5.29),z=r(-20.1,38.2);
    if(wetAt(x,z,.46))continue;
    patch(b,'asphalt',r.pick([0xd7d4ca,0xfcf9f4,0xece9df,0xc9c1b6]),x,r(.029,.059),z,r(.4,1.42),r(.33,1.24),r,7,.084,z>14&&z<31?1.193:1.034);
  }
  for(const [x,z,w,d] of [[-.58,25.54,1.64,.63],[.18,24.27,1.2,.82],[-1.81,25.35,.93,.84],[1.36,26.8,1.01,.5]]){
    patch(b,'asphalt',0xf3f7ff,x,.054,z,w,d,r,8,.065,1.307);
  }
  // Vestiges of a broken centre stripe; mostly erased by the rain.
  for(const z of [-18.2,-8.92,1.55,7.88,16.56,23.14,31.71,35.18]){
    b.floor('ribbon',0xc0ad7b,.16,.013,z,.097,r(.56,1.73),tile(8));
    if(r()<.53)b.floor('ribbon',0xbca775,-.11,.013,z-.11,.084,r(.56,1.62),tile(8));
  }
  for(let j=0;j<7;j++){
    const x=mix(-4.5,4.5,j/6);
    b.floor('ribbon',0x999480,x,.013,-2.61,.64,r(1.47,2.02),tile(9));
  }
  for(let k=0;k<78;k++){
    const x=r(-5.15,5.15),z=r(-20,37.9);
    if(wetAt(x,z,.24))continue;
    b.at(x,.008,z,r(0,PI),()=>{
      b.floor('ribbon',r.pick([0xa39278,0xbcb495,0xffedd5]),0,0,0,r(.51,2.28),r(.61,1.71),tile(r.pick([7,7,7,11,15])));
    });
  }
  // Match a drying fringe to the actual roadway, including its sun-bleached
  // centre and the uneven joints between slabs. This is a build-time lookup:
  // only neighbouring quads can straddle the test point.
  const inside=(a,d,c,x,z)=>{
    const dx=d.p[0]-a.p[0],dz=d.p[2]-a.p[2];
    const cx=c.p[0]-a.p[0],cz=c.p[2]-a.p[2];
    const det=dx*cz-dz*cx;
    const u=((x-a.p[0])*cz-(z-a.p[2])*cx)/det;
    const v=((z-a.p[2])*dx-(x-a.p[0])*dz)/det;
    if(u<0||v<0||u+v>1)return;
    const c0=lerpColor(a.c,d.c,u/Math.max(1-v,.000001));
    return {c:lerpColor(c0,c.c,v),shade:(1-u-v)*a.light+u*d.light+v*c.light};
  };
  return (x,z)=>{
    const i0=Math.floor((x+5.4)*m/10.8),j0=Math.floor((39.1-z)*n/60.35);
    for(let j=Math.max(j0-1,0);j<=Math.min(j0+1,n-1);j++){
      for(let i=Math.max(i0-1,0);i<=Math.min(i0+1,m-1);i++){
        const a=joints[j][i],c=joints[j+1][i+1];
        const out=inside(a,joints[j][i+1],c,x,z)||inside(a,c,joints[j+1][i],x,z);
        if(out)return out;
      }
    }
    return {c:x<-7?0x938e7d:0xb5ab96,shade:1};
  };
}
function sidewalk(b,r) {
  for(const s of [-1,1]){
    for(let i=0;i<23;i++){
      const z=1.23+(i+.5)*1.62;
      const uplift=r(-.013,.018);
      if(r()>.087){
        b.box('stone',r.pick([0xb4a997,0xc3b9a7,0xa39e92,0xa7a392]),s*6.86,.023+uplift,z,2.44,.101,1.606,31);
        if(r()<.49)b.floor('ribbon',0xc0b899,s*6.71,.078+uplift,z,r(.87,1.82),r(.83,1.62),tile(r.pick([7,11,15])));
      }
      if(r()>.17)b.box('stone',tint(0xbab5a5,r(.84,1.09)),s*5.49,.045,z,.28,.138,1.6,31);
      else {
        for(let j=0;j<3;j++)
          b.at(s*(5.44+r(-.11,.08)),.031,z-.61+j*.5,r(-.37,.37),()=>b.box('stone',0xaaa79a,0,0,0,.26,.18,r(.27,.44),31),r(-.09,.16));
      }
    }
    for(const z of [1.32,9.12,19.94,30.75]) {
      // Rusted slotted storm drains with narrow concrete surrounds.
      b.box('stone',0x787566,s*5.055,.019,z,.61,.039,1.11,31);
      b.floor('flat',0x2a2922,s*5.055,.040,z,.50,.96);
      for(let j=-5;j<=5;j++)b.box('metal',0x6d6959,s*5.055,.045,z+j*.087,.53,.025,.048,31);
      for(const x of [-.237,.237])b.box('metal',0x7b6e5e,s*5.055+x,.045,z,.03,.025,1.01);
    }
  }
  for(let i=0;i<10;i++){
    const z=-4.31-(i+.5)*1.42;
    const x=-14.63+r(-.3,.24);
    b.at(x,.038,z,r(-.1,.1),()=>{
      b.box('stone',r.pick([0xb8a789,0x998e78,0xb6ab95]),0,0,0,2.06,.104,1.38,31);
      b.floor('ribbon',0xcfbfa8,0,.054,0,r(.81,1.95),r(.82,1.34),tile(r.pick([7,11,15])));
    },r(-.016,.016),r(-.017,.017));
  }
  for(let i=0;i<32;i++){
    let x=r(-15.8,-10.0),z=r(-18.91,-4.01);
    if(!wetAt(x,z,.31))patch(b,'soil',0xbeb98d,x,r(.012,.026),z,r(.42,1.71),r(.41,2.4),r,9,0);
  }
  for(const [x,z] of [[-1.42,8.25],[3.25,28.46],[-11.53,-14.5],[1.59,-8.13]]) {
    b.tube('metal',0x49473f,[x,0,z],[x,.043,z],.421,.421,22,true);
    b.tube('metal',0x6d6655,[x,.04,z],[x,.053,z],.364,.364,22,true);
    for(let k=0;k<12;k++) {
      let a=k*TAU/12;
      b.at(x,.054,z,a,()=>{
        b.box('metal',0x514f48,0,0,.24,.048,.009,.155,16);
      });
    }
  }
}
function earthPaths(b,r,soil){
  // Fade the dark outer verge into the worn centre of an adjoining trail.
  // A straight ribbon edge would otherwise cut across each fork.
  const junction=(x,z,index)=>{
    let blend=0;
    for(let i=0;i<index;i++){
      const {width,points}=PATHS[i];
      for(let j=1;j<points.length;j++){
        const [ax,az]=points[j-1],[fx,fz]=points[j],dx=fx-ax,dz=fz-az;
        const u=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1));
        const q=Math.hypot(x-ax-dx*u,z-az-dz*u)/width;
        blend=Math.max(blend,smooth(.568,.217,q));
      }
    }
    return blend;
  };
  for(const [i,{width,points}] of PATHS.entries()){
    if(points.length<2)continue;
    const p=[];
    for(let j=1;j<points.length;j++){
      const [x0,z0]=points[j-1],[x1,z1]=points[j];
      let n=1+Math.floor(Math.hypot(x1-x0,z1-z0)/.68);
      for(let k=0;k<n;k++)p.push([mix(x0,x1,k/n),mix(z0,z1,k/n)]);
    }
    p.push(points.at(-1));
    let last;
    const y=.003+i*.0018;
    for(let k=0;k<p.length;k++){
      const [x,z]=p[k],a=p[Math.max(0,k-1)],f=p[Math.min(k+1,p.length-1)];
      const l=Math.hypot(f[0]-a[0],f[1]-a[1])||1, nx=(f[1]-a[1])/l,nz=-(f[0]-a[0])/l;
      const row=[];
      for(let w=-2;w<=2;w++){
        let o=width*.25*w*(Math.abs(w)===2?r(.71,1.22):r(.71,1.29));
        let color=Math.abs(w)===2?0xe0ddbb:r.pick([0xfff4e3,0xfff9ec,0xffefd7]);
        const px=x+nx*o,pz=z+nz*o,outer=Math.abs(w)===2;
        const blend=outer?junction(px,pz,i):0;
        let shade=outer?r(.89,1.21):r(1.73,2.1);
        if(outer) {
          const sample=soil(px,pz);
          shade=sample.shade;color=sample.c;
        }
        row.push({p:[px,y,pz],c:lerpColor(color,0xfff5e1,blend),s:mix(shade,1.932,blend),blend});
      }
      if(last)for(let w=0;w<4;w++){
        const q=[last[w],row[w],row[w+1],last[w+1]];
        // Vector tangent cross normal yields upward-facing trail ribbon.
        b.face('soil',q.map(a=>a.c),q.map(a=>a.p),null,q.map(a=>a.s));
      }
      if(k%2===0){
        const {p:edge,blend}=row[r()<.5?0:4],sx=r(.4,1.13),sz=r(.57,1.21);
        if(blend<.283)b.floor('ribbon',0x9ea554,edge[0],y+.012,edge[2],sx,sz,tile(11));
      }
      last=row;
    }
  }
}
function scatter(b,r) {
  // Sunlit curled leaves, aggregate, scraps and split pavers.
  const rockPalette=[0x635e51,0x7c7662,0xa4977f,0x716955,0x88816d,0x5d5849];
  for(let i=0;i<475;i++){
    const edge=i<260;
    const x=edge?r.sign()*r(3.2,5.59):r(-5.25,5.29),z=r(-20.2,37.7);
    if(wetAt(x,z,.06))continue;
    const size=r(.019,.142);
    if(i%4){
      const a=[x-size,.005,z-size*.5],e=[x+size*.7,.005,z-size*.4],c=[x,.005,z+size*.75],d=[x+size*.16,size*r(.35,.91),z];
      const col=r.pick(rockPalette);
      b.face('flat',col,[a,d,e]);b.face('flat',col,[e,d,c]);b.face('flat',col,[c,d,a]);
    }else{
      b.at(x,.018,z,r(0,PI),()=>b.floor('marks',r.pick([0xd9bf84,0xc6ce97,0xa4a680]),0,0,0,.19,.19,tile(r.pick([1,2]))));
    }
  }
  for(let i=0;i<165;i++){
    const lane=i%3===0;
    const x=lane?r(-15.76,-10.08):r(-5.15,5.28),z=lane?r(-18.92,-3.77):r(-20.6,37);
    const y=lane&&x<-13.59?.14:.022;
    if(wetAt(x,z,.09))continue;
    b.at(x,y,z,r(0,TAU),()=>{
      const k=r()<.04?0:r.pick([1,2,14]);
      if(k===0)b.floor('marks',0xd1c3ac,0,0,0,.37,.45,tile(k));
      else if(k===14)b.floor('marks',0xb09e82,0,0,0,.55,.68,tile(k));
      else b.floor('marks',r.pick([0xbeb579,0x999863,0xc6cfac]),0,0,0,.17,.22,tile(k));
    });
  }
}
export function terrain(b) {
  const r=rng(8707);
  let soil,road;
  b.section('ground',()=>{soil=baseGround(b,r)});
  b.section('high-street',()=>{road=street(b,r);sidewalk(b,r)});
  b.section('trails',()=>earthPaths(b,r,soil));
  b.section('aggregate',()=>scatter(b,r),false,39);
  const base=b.ctx.groundHeight||(()=>0);
  b.ctx.groundHeight=(x,z)=>{
    const y=base(x,z)||0;
    if(z>1&&Math.abs(x)>5.39&&Math.abs(x)<8.05)return Math.max(y,.074);
    if(z<-4&&z>-18.72&&x<-13.57&&x>-15.78)return Math.max(y,.087);
    return y;
  };
  return {soil,road};
}

// Footfalls and the final drops draining from the roofs share five short
// pulses. Storage lives on the scene; neither rendering path allocates a
// texture or casts a secondary camera to animate the rings.
function surfaceMotion(b) {
  const r=rng(521827),time={value:0},active={value:0};
  const waves=Array.from({length:5},()=>new b.T.Vector4(0,0,-2,0));
  let nextDrop=.673,step=0;
  b.root.ripple=(x,z,strength=1)=>{
    if(!Number.isFinite(x+z+strength)||strength<=0||b.ctx.settings?.motion===false)return false;
    const pool=wetAt(x,z,.021);
    if(!pool||(pool.pond&&b.ctx.groundHeight?.(x,z)>.025))return false;
    const t=Number.isFinite(b.ctx.elapsed)?b.ctx.elapsed:time.value;
    waves[step].set(x,z,t,Math.min(strength,1.28));
    step=(step+1)%4;active.value=1;
    return true;
  };
  const lastDrop=t=>{
    const point=b.ctx.camera?.position;
    if(!point||b.ctx.quality==='low')return;
    let nearest=null,d=74;
    for(const p of PUDDLES){
      const dx=Math.max(0,Math.abs(point.x-p.x)-p.w*.5),
            dz=Math.max(0,Math.abs(point.z-p.z)-p.d*.5);
      const q=dx*dx+dz*dz;
      if(q<d){nearest=p;d=q}
    }
    if(!nearest)return;
    const p=nearest;
    for(let i=0;i<4;i++){
      const a=p.pond?Math.atan2((point.z-p.z)/p.d,(point.x-p.x)/p.w)+r(-.381,.381):r(0,TAU);
      const q=p.pond?r(.342,.832):r(.113,.668);
      const [x,z]=localToWorld(Math.cos(a)*q*p.w*.5,Math.sin(a)*q*p.d*.5,p.x,p.z,p.yaw);
      if(!wetAt(x,z)||b.ctx.groundHeight?.(x,z)>.025)continue;
      waves[4].set(x,z,t,r(.235,.407));break;
    }
  };
  b.ctx.updates.push((dt,t)=>{
    if(b.ctx.settings?.motion===false){
      if(active.value)for(const v of waves)v.w=0;
      time.value=active.value=0;
      return;
    }
    if(t<time.value){
      for(const v of waves)v.w=0;
      nextDrop=t+.673;
    }
    time.value=t;
    if(t>=nextDrop){
      lastDrop(t);
      nextDrop=t+r(3.263,7.144);
    }
    active.value=0;
    for(const v of waves){
      if(t-v.z>1.68)v.w=0;
      if(v.w>0)active.value=1;
    }
  });
  return {time,active,waves};
}

function makeLiquid(b,kind,motion) {
  const T=b.T,deep=kind==='pond';
  const mat=new T.MeshBasicMaterial({color:deep?0x6f7a58:0xb8b8b5,vertexColors:true});
  mat.name='District / '+kind;
  mat.userData.softwareColor=deep?0x6f7855:0xb1b5b6;
  const {time,active,waves}=motion;
  mat.userData.softwareRipples=waves;
  const sky={value:b.texture(deep?'park-reflection':'street-reflection')};
  const ground={value:b.texture(deep?'soil':'asphalt')};
  const block={value:deep?null:b.texture('cross-reflection')};
  sky.value.wrapT=b.T.ClampToEdgeWrapping;
  mat.userData.softwareReflection=sky.value;
  mat.userData.softwareBank=ground.value;
  if(!deep)mat.userData.softwareBlockReflection=block.value;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.streetTime=time;
    shader.uniforms.streetWave={value:waves};
    shader.uniforms.streetActive=active;
    shader.uniforms.streetHorizon=sky;
    shader.uniforms.streetBank=ground;
    if(!deep)shader.uniforms.streetBlocks=block;
    shader.vertexShader='attribute float probeIndex; varying vec3 quietWorld, quietProbe;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nquietWorld=(modelMatrix*vec4(position,1.0)).xyz; quietProbe=vec3(uv,probeIndex);'
    );
    shader.fragmentShader='varying vec3 quietWorld, quietProbe; uniform float streetTime, streetActive; uniform vec4 streetWave[5]; uniform sampler2D streetHorizon, streetBank, streetBlocks;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 eyeRay=normalize(quietWorld-cameraPosition);
      vec2 uv0=quietWorld.xz;
      float amount=${deep?'0.0059':'0.00155'};
      vec3 ripples=normalize(vec3(
          amount*(sin(uv0.x*6.17+uv0.y*12.1+streetTime*.73)
                 +sin(uv0.x*18.2+uv0.y*3.5+streetTime*1.04)
                 +sin(uv0.y*52.7+streetTime*.39)),
          1.0,
          amount*(cos(uv0.y*18.9-uv0.x*17.3+streetTime*.87)
                 +sin(uv0.x*9.39+uv0.y*12.3-streetTime*1.04))));
      // Surface gradients of the expanding, damped wave packets. The
      // angular term lights the sun-facing lip, not a white outline.
      float glint=0.;
      if(streetActive>.5) {
        float aa=1.-smoothstep(.043,.106,length(fwidth(uv0)));
        for(int i=0;i<5;i++){
          vec4 wave=streetWave[i];
          float age=streetTime-wave.z;
          if(wave.w<=0.||age<=0.||age>=1.68)continue;
          vec2 offset0=uv0-wave.xy;
          float d2=dot(offset0,offset0);
          if(d2>2.36||d2<.000003)continue;
          float d=sqrt(d2),crest=d-.76*age;
          if(abs(crest)>.213)continue;
          float weight=wave.w*smoothstep(0.,.068,age)*(1.-smoothstep(.27,1.68,age))*
            (1.-smoothstep(.026,.157+.032*age,abs(crest)))*aa;
          vec2 dir=offset0/d;
          float angle=weight*cos(56.*crest);
          ripples.xz+=dir*(.036*angle);
          glint+=.037*angle*dot(dir,vec2(.79,-.61));
        }
        ripples=normalize(ripples);
      }
      vec3 reflection=reflect(eyeRay,ripples);
      // Approximate parallax inside a local probe. Near-grazing reflections
      // pick up nearby windows and wheels, higher rays meet the far facade.
      vec2 offset=uv0-quietProbe.xy;
      float travel=${deep?'mix(19.,37.,smoothstep(.06,.32,reflection.y))':'mix(5.5,23.,smoothstep(.083,.31,reflection.y))'};
      reflection=normalize(reflection*travel+vec3(offset.x,-.063,offset.y));
      float az=.5+atan(reflection.x,-reflection.z)*.15915494;
      float el=clamp(asin(clamp(reflection.y,0.,1.))*.63661977,0.008,0.99);
      // Longitude wraps. A derivative across the cut must represent a
      // neighbouring texel, not a jump to the opposite side of the atlas.
      vec2 gx=dFdx(vec2(az,el)),gy=dFdy(vec2(az,el));
      gx.x-=floor(gx.x+.5);gy.x-=floor(gy.x+.5);
      vec3 env;
      ${deep?'env=textureGrad(streetHorizon,vec2(az,el),gx,gy).rgb;':`
      if(quietProbe.z<.5)env=textureGrad(streetHorizon,vec2(az,el),gx,gy).rgb;
      else {
        gx.y*=.125;gy.y*=.125;
        env=textureGrad(streetBlocks,vec2(az,(8.-quietProbe.z+clamp(el,.019,.981))*.125),gx,gy).rgb;
      }`}
      float grazing=1.0-clamp(-dot(eyeRay,ripples),0.,1.);
      float fresnel=pow(grazing,2.2);
      vec3 bed=texture2D(streetBank,uv0*vec2(1.,-1.)/${deep?'5.7':'6.25'}).rgb;
      float grain=dot(bed,vec3(.24,.62,.14));
      vec3 sediment=texture2D(streetBank,uv0*vec2(.51,-.47)+vec2(.19,.62)).rgb;
      float fleck=dot(sediment,vec3(.31,.53,.16));
      float edge=clamp(vColor.r+(.85-vColor.r*.74)*((grain-.214)*2.36+(fleck-.208)*2.14),0.,1.);
      vec3 silt=${deep?'vec3(.034,.051,.022)':'vec3(.078,.074,.069)'}+sediment*.085;
      vec3 wetBed=bed*${deep?'vec3(.41,.44,.28)':'vec3(.50,.454,.416)'};
      // The shallow shore is translucent when viewed from above; deeper
      // water still carries the skyline at a grazing angle.
      float skyLight=${deep?'mix(.103,.28,smoothstep(.04,.565,grazing))':'mix(.069,.362,smoothstep(.008,.524,grazing))'};
      ${deep?'':'silt=mix(silt,wetBed*1.16,.71*(1.-smoothstep(.01,.56,grazing)));'}
      float dust=${deep?'1.':'clamp(.839+.68*(grain-.213)+.36*(fleck-.223),.63,1.)'};
      vec3 colour=mix(silt,env*vec3(.94,.99,1.065),dust*(skyLight+(.84-skyLight)*fresnel));
      diffuseColor.rgb=mix(wetBed,max(vec3(.002),colour+glint*vec3(.89,.979,1.03)),smoothstep(.058,1.,edge));
      `
    );
  };
  mat.customProgramCacheKey=()=>kind+'-wakes-wrap';
  b.mats.set(kind,mat);
}
// Soil and asphalt run beneath the water. Use that same grain right across
// the tideline, blending from the unlit, damp bed to the shadowed bank.
// The two rings already sit 3 mm apart vertically, so no additional
// per-vertex stream or translucent overdraw is needed for the blend.
function makeShore(b,deep){
  const type=deep?'bank':'slick';
  const mat=b.material(deep?'soil':'asphalt').clone();
  mat.name='District / '+type;
  mat.onBeforeCompile=shader=>{
    // At the road the millimetre-high bevel is just a mask: keep the
    // carriageway's flat tangent plane all the way to its dark inner lip.
    if(!deep)shader.vertexShader=shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      '#include <beginnormal_vertex>\nobjectNormal=vec3(0.,1.,0.);'
    );
    shader.vertexShader='varying float quietShore;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nquietShore=clamp((position.y-'+(deep?'.009':'.015')+')/.003,0.,1.);'
    );
    shader.fragmentShader='varying float quietShore;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec3 bed=sampledDiffuseColor.rgb*${deep?'vec3(.41,.44,.28)':'vec3(.50,.454,.416)'};
      outgoingLight=mix(outgoingLight,bed,smoothstep(.04,.97,quietShore));
      #include <opaque_fragment>`
    );
  };
  mat.customProgramCacheKey=()=>'quiet-shore-'+type;
  b.mats.set(type,mat);
}
export function water(b,{soil,road}) {
  const motion=surfaceMotion(b);
  makeLiquid(b,'puddle',motion);makeLiquid(b,'pond',motion);
  makeShore(b,true);makeShore(b,false);
  const r=rng(1687);
  b.section('water',()=>{
    for(const [index,p] of PUDDLES.entries()){
      const kind=p.pond?'pond':'puddle';
      const count=p.pond?156:index?119:207,y=p.pond?.012:.018;
      const angles=Array.from({length:count},(_,i)=>-TAU*i/count);
      if(p.pond){
        // Keep the banks smooth where the radius changes fastest.
        for(let i=-24;i<=24;i++)angles.push(creekAngle-TAU+i*.0094);
        angles.sort((a,c)=>c-a);
      }
      const n=angles.length;
      const probe=[p.x,p.z,index],uv=[probe,probe,probe,probe];
      const ring=(i,amount,yy=y)=>{
        const t=angles[i%n],k=radiusAt(t,p.seed,p.pond)*amount;
        let [x,z]=localToWorld(Math.cos(t)*p.w*.5*k,Math.sin(t)*p.d*.5*k,p.x,p.z,p.yaw);
        return [x,yy,z];
      };
      for(let i=0;i<n;i++){
        const inner=p.pond?.873:.823,mid=p.pond?.946:.929;
        const a=ring(i,inner),c=ring(i+1,inner),d=ring(i,1),e=ring(i+1,1);
        const f=ring(i,mid),g=ring(i+1,mid);
        const middle=k=>tint(0xc0c0c0,1+.081*Math.sin(k*TAU*13/n)+.051*Math.cos(k*TAU*31/n));
        const border=k=>1+(p.pond?.043:.125)*(.91+.617*Math.sin(k*TAU*11/n)+.21*Math.sin(k*TAU*27/n));
        const outer=ring(i,border(i),y-.003),next=ring(i+1,border(i+1),y-.003);
        b.face(kind,0xffffff,[[p.x,y,p.z],a,c],uv);
        b.face(kind,[0xffffff,middle(i),middle(i+1),0xffffff],[a,f,g,c],uv);
        b.face(kind,[middle(i),0x111111,0x111111,middle(i+1)],[f,d,e,g],uv);
        const surface=p.pond?soil:road,repeat=p.pond?5.7:6.25,bed=p.pond?0xaabe92:0xb3a99a;
        const path=[d,outer,next,e],l=surface(outer[0],outer[2]),h=surface(next[0],next[2]);
        const grain=path.map(a=>[a[0]/repeat,-a[2]/repeat]);
        b.face(p.pond?'bank':'slick',[bed,l.c,h.c,bed],path,grain,[1,l.shade,h.shade,1]);
        if(r()<(p.pond?.41:.035)){
          const [x,,z]=ring(i,r(.89,1.15));
          b.at(x,y+.005,z,r(0,TAU),()=>{
            b.floor('marks',r.pick([0xc3c276,0x9b9865,0xc6bf7b]),0,0,0,r(.108,.177),r(.129,.197),tile(r.pick([1,2])));
          });
        }
      }
    }
  });
}
