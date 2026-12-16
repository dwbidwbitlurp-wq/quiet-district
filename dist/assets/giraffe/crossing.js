/*
 * Дальний берег. Two very small animated meshes share one coat atlas.
 * This is a quiet one-way crossing after the encounter, not a looping
 * parade. Hooves stay planted in world space throughout the stance phase.
 */
import {silhouette} from './herd-surface.js';
import {curveBank} from './contour.js';
import {neck} from './neck.js';
import {HOOF_CENTERS} from './ornament.js';

const {sin,cos,PI,max,min,abs,floor}=Math;
const sat=x=>max(0,min(1,x));
const smooth=x=>(x=sat(x), x*x*(3-2*x));
const TAU=2*PI;
const HEAD=silhouette.headStart*3,TAIL=silhouette.tailStart*3;

function walkDistance(t,duration,ramp) {
  t=max(0,min(t,duration));
  const tail=duration-t,rate=1/(duration-ramp);
  if(t<ramp)return .5*rate*t*t/ramp;
  if(tail<ramp)return 1-.5*rate*tail*tail/ramp;
  return (t-.5*ramp)*rate;
}

// Reuse the opposite flank, so the two silhouettes do not show identical
// markings. Shorter ossicones and a slightly larger face distinguish the calf.
function calfGeometry(source) {
  const geo=source.clone();
  const p=geo.attributes.position.array,n=geo.attributes.normal.array,idx=geo.index.array;
  for(let i=0;i<p.length;i+=3) {
    p[i+2]*=-1;n[i+2]*=-1;
    if(i>=HEAD&&i<TAIL&&p[i+1]>.19&&abs(p[i+2])<.15)p[i+1]=.19+.57*(p[i+1]-.19);
  }
  for(let i=0;i<idx.length;i+=3) {
    const k=idx[i+1];idx[i+1]=idx[i+2];idx[i+2]=k;
  }
  return geo;
}

function legs(rest,mirror) {
  const data=[],hinges=[];
  for(let i=0;i<HEAD;i+=3) {
    const x=rest[i],y=rest[i+1],z=rest[i+2];
    if(y>=1.88||abs(z)<.032||abs(x)<.255)continue;
    const front=x<0;
    const side=z*mirror>0?0:2;
    const foot=3*(side+(front?1:0));
    const span=front?1.69:1.62;
    const gate=smooth((abs(x)-.255)/.16)*smooth((abs(z)-.032)/.088);
    const weight=sat(1-(y-.174)/span)*gate*smooth((1.875-y)/.38);
    const knee=smooth((y-.17)/.71)*smooth((1.68-y)/.52)*gate;
    data.push(i,foot,weight,knee*(front?-.225:.148));
    if(y<.35){
      const pivot=HOOF_CENTERS[hoofOrder[foot/3]][0]-.034;
      hinges.push(i,foot/3*2,smooth((.35-y)/.186),x-pivot,y-.085);
    }
  }
  const weights=new Float32Array(data),ankles=new Float32Array(hinges);
  return (p,n,feet,roll,bob,pitch)=>{
    for(let k=0;k<weights.length;k+=4) {
      const i=weights[k],j=weights[k+1],w=weights[k+2];
      p[i]+=w*feet[j]+weights[k+3]*feet[j+1];
      p[i+1]+=w*(feet[j+2]-bob);
      p[i+2]-=w*roll;
      n[i+1]+=n[i]*feet[j]*.55*min(1,w*5)*smooth((rest[i+1]-.16)/.2);
    }
    // Let the toe trail on lift-off, then level the hoof before planting.
    // No rotation or lighting drift during support, even as the knee bends.
    for(let k=0;k<ankles.length;k+=5){
      const i=ankles[k],j=ankles[k+1],w=ankles[k+2];
      const sn=pitch[j]*w,cs=pitch[j+1]*w;
      const x=ankles[k+3],y=ankles[k+4],nx=n[i],ny=n[i+1];
      p[i]+=x*cs-y*sn;p[i+1]+=y*cs+x*sn;
      n[i]+=nx*cs-ny*sn;n[i+1]+=ny*cs+nx*sn;
    }
  };
}

// A lateral sequence: each hind foot is followed by the forefoot on the
// same side. For the middle of the walk the duty factor is 0.70. Start and
// finish steps are shortened to reach a quiet, four-footed standing pose.
const phase=[-.2,-.06,.3,.44],hoofOrder=[2,0,3,1];
const stagger=[-.136,.144,.136,-.145];
const EASE=1.04,SWING=.30;
// Shrink the leading and trailing steps instead of stretching a foreleg
// from its last contact point when the body slows to a halt.
function anchor(s,leg,scale,end,total) {
  const staggered=stagger[leg]*scale*sat(min(s,end-s)/EASE);
  return min(total,max(0,total*walkDistance(s,end,EASE)-staggered));
}
function steps(feet,travel,total,stride,scale,q,end,pitch) {
  for(let leg=0;leg<4;leg++) {
    const offset=phase[leg],cycle=floor(q-offset),j=leg*3;
    const last=floor(end-offset-.17);
    let plant=0,lift=0,angle=0;
    if(cycle>last)plant=total;
    else if(cycle>=0) {
      const start=cycle+offset;
      const from=cycle===0?0:anchor(start-.35,leg,scale,end,total);
      const to=cycle===last?total:anchor(start+.65,leg,scale,end,total);
      const depart=max(0,start);
      const u=sat((q-depart)/(min(end,start+SWING)-depart));
      plant=from+(to-from)*smooth(u);
      lift=sin(PI*u)**2*sat((to-from)/stride);
      angle=lift*(.039+.39*sin(TAU*u));
    }
    pitch[2*leg]=sin(angle);pitch[2*leg+1]=cos(angle)-1;
    feet[j]=(travel-plant)/scale;
    feet[j+1]=lift;
    feet[j+2]=lift*(leg%2?.164:.153);
  }
}

// Transform the small head range in the same position/normal buffers. Each
// actor remains a single opaque draw, including ears, mane, hooves and tail.
function face(p,n,rest,normal,skull,scale) {
  skull.updateMatrix();
  const m=skull.matrix.elements;
  for(let i=HEAD;i<TAIL;i+=3) {
    const x=rest[i]*scale,y=rest[i+1]*scale,z=rest[i+2]*scale;
    const a=normal[i],b=normal[i+1],c=normal[i+2];
    p[i]=m[0]*x+m[4]*y+m[8]*z+m[12];
    p[i+1]=m[1]*x+m[5]*y+m[9]*z+m[13];
    p[i+2]=m[2]*x+m[6]*y+m[10]*z+m[14];
    n[i]=m[0]*a+m[4]*b+m[8]*c;
    n[i+1]=m[1]*a+m[5]*b+m[9]*c;
    n[i+2]=m[2]*a+m[6]*b+m[10]*c;
  }
}


// From the pier the bank occupies only a few pixels. Close to the fence,
// a single translucent strip adds weight under both bodies and the eight
// hooves. It follows each planted foot instead of freezing a shadow map.
function contacts(T,root) {
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=128;canvas.height=64;
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  for(let i=0;i<2;i++) {
    const x=32+64*i;
    const brush=ctx.createRadialGradient(x,32,1,x,32,31);
    brush.addColorStop(0,i?'rgba(255,255,255,.91)':'rgba(255,255,255,.48)');
    brush.addColorStop(.45,i?'rgba(255,255,255,.51)':'rgba(255,255,255,.32)');
    brush.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=brush;ctx.fillRect(x-32,0,64,64);
  }
  const geo=new T.BufferGeometry(),positions=new T.BufferAttribute(new Float32Array(120),3);
  const uv=[],idx=[];
  for(let j=0;j<10;j++) {
    const l=j%5?.501:.001,r=l+.498,i=j*4;
    uv.push(l,.999,l,.001,r,.001,r,.999);
    idx.push(i,i+1,i+2,i,i+2,i+3);
  }
  geo.setAttribute('position',positions.setUsage(T.DynamicDrawUsage));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  geo.boundingSphere=new T.Sphere(new T.Vector3(-6.3,.67,-72.2),7.25);
  const mat=new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),color:0x1b1b10,transparent:true,
    depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const mesh=new T.Mesh(geo,mat);
  mesh.name='Тень у ограды';root.add(mesh);mesh.visible=false;
  const dab=(k,x,z,y,w,h)=>{
    const p=k*4;
    positions.setXYZ(p,x-w,y,z-h);positions.setXYZ(p+1,x-w,y,z+h);
    positions.setXYZ(p+2,x+w,y,z+h);positions.setXYZ(p+3,x+w,y,z-h);
  };
  return {
    mesh,
    write(calf,actor,height,feet,z){
      const o=calf?5:0,x=actor.position.x,s=actor.scale.x,side=calf?-1:1;
      dab(o,x-.07*s,z,height+.008,1.67*s,.71*s);
      for(let leg=0;leg<4;leg++){
        const [hx,hz]=HOOF_CENTERS[hoofOrder[leg]];
        const w=s*(1-2.85*feet[leg*3+2]);
        dab(o+leg+1,x+(hx-.034+feet[leg*3])*s,z+hz*side*actor.scale.z,
          height+.010,.414*w,.24*w);
      }
      positions.needsUpdate=true;
    }
  };
}

function pose(T,mesh,calf,ground,shadow) {
  mesh.castShadow=false;mesh.receiveShadow=true;
  const start=calf?-1.03:-3.43,end=calf?-6.83:-9.65,z=calf?-71.84:-72.68;
  const total=start-end,duration=calf?8.25:9.14,delay=calf?1.08:.18;
  const sx=calf?.553:.965,sy=calf?.620:.97,sz=calf?.567:.965;
  mesh.scale.set(sx,sy,sz);
  const height=ground?.(.5*(start+end),z)??.67;
  const stride=calf?.965:1.535,cycles=total/stride+EASE;
  const skull=new T.Object3D(),bend=neck(T,mesh,null,skull);
  const p=mesh.geometry.attributes.position.array,n=mesh.geometry.attributes.normal.array;
  const rest=p.slice(),normal=n.slice(),feet=new Float32Array(12),pitch=new Float32Array(8);
  const moveLegs=legs(rest,calf?-1:1);
  function put(time,t) {
    const a=t*(calf?1.13:1)+(calf?3.48:0);
    // The smaller walker notices the adult slowing down and takes its
    // last short step a beat later. Ease the clock, not the planted hooves.
    const lag=calf?.45*smooth((time-7.58)/2.20):0;
    const q=sat((time-delay-lag)/duration)*cycles;
    const travel=total*walkDistance(q,cycles,EASE);
    const cycle=TAU*q;
    const walk=smooth(min(q,cycles-q)/EASE);
    // At mid-swing the opposite feet support the body. The forequarters
    // carry more weight. The calf uses a mirrored mesh, so its first pair
    // leaves the ground on the other side. Keep the standing pose intact.
    const hind=cos(cycle-TAU*(phase[0]+SWING*.5));
    const fore=cos(cycle-TAU*(phase[1]+SWING*.5));
    const roll=(calf?1:-1)*.036*walk*(.35*hind+.65*fore);
    const bob=.019*walk*sin(2*cycle+1.30);
    mesh.position.set(start-travel,height+bob*sy,z+roll*sz);
    p.set(rest);n.set(normal);
    const scan=smooth((time-9.6)/2.4);
    const glance=(.5+.5*cos(.274*a-.67))**8;
    const dip=scan*(.5+.5*cos(.159*a+1.87))**21;
    // The youngster lingers near the adult's hip, then dips toward the
    // grass. The adult pauses before glancing back at the sound of the steps.
    const seek=calf?smooth((time-8.28)/2.54)*(1-smooth((time-13.42)/2.48)):0;
    const nibble=calf?smooth((time-15.56)/3.08)*(1-smooth((time-20.12)/2.58)):0;
    const listen=calf?0:smooth((time-10.23)/2.97)*(1-smooth((time-16.15)/3.24));
    const quiet=1-seek-nibble-listen, idle=dip*quiet;
    const angle=(calf?-.04:.042)+.024*sin(.87*a)+walk*(.10+.042*sin(2*cycle-.78))
      +idle*(calf?1.12:.75)+(calf?.24:.012)*scan*quiet+.50*seek+1.44*nibble+.11*listen;
    const turn=(.095*sin(.48*a)+.11*glance+.19*scan*(1-dip))*quiet-.29*seek+1.28*nibble+.76*listen;
    const balance=.018*(1-walk)*sin(.56*a)+.014*listen+.021*nibble-.012*seek;
    bend(angle,turn,sin(1.71*a),balance);
    skull.rotation.set(.044*sin(1.36*a),
      (.04+.135*sin(.46*a)+.32*glance+scan*(calf?-.38:.38))*quiet-.56*seek+1.58*nibble+1.64*listen,
      (calf?-.126:-.041)+.041*sin(.71*a)+.038*walk*sin(2*cycle+.74)
        +.40*idle+.23*seek+.50*nibble+.14*listen,'YZX');
    face(p,n,rest,normal,skull,calf?1.165:1);
    steps(feet,travel,total,stride,sx,q,cycles,pitch);
    moveLegs(p,n,feet,roll,bob,pitch);
    shadow?.write(calf,mesh,height,feet,z);
    const flick=(.5+.5*cos(.63*a))**7;
    // The finer shoulder vertices are appended after the original tail.
    for(let i=TAIL;i<silhouette.size*3;i+=3) {
      const v=2.347-rest[i+1];
      p[i]+=(.06+.14*walk+.035*cos(1.44*a-v))*v;
      p[i+2]=rest[i+2]+balance+(.105*sin(1.37*a-v)+.20*flick*sin(4.36*a-2*v)+.095*walk*sin(cycle-.3))*v;
    }
  }
  // The software path sizes its culling volumes at prepare-time. Start each
  // hidden animal halfway along the trail, with expansion for either extreme.
  put(delay+duration*.5,0);
  return put;
}

// The park can be seen through a break between the vehicles at the far
// end of the district. Reuse this atlas and unposed topology for that
// sightline. The live animal's own hands-off pose drives the distant skin.
function distanceMesh(T,template) {
  const mesh=new T.Mesh(template.geometry.clone(),template.material);
  mesh.name='На краю поляны';
  mesh.castShadow=mesh.receiveShadow=true;mesh.visible=false;
  const skull=new T.Object3D(),bend=neck(T,mesh,null,skull);
  const p=mesh.geometry.attributes.position.array,n=mesh.geometry.attributes.normal.array;
  const rest=p.slice(),normal=n.slice();
  function pose(a,b,breath,head,t,shift=0) {
    bend(a,b,breath,shift);
    skull.quaternion.copy(head.quaternion);
    face(p,n,rest,normal,skull,1);
    const f=t*1.12,brush=(.5+.5*cos(.75*t+.45))**7;
    const dx=.03+.053*sin(f*.93-.8)+.19*brush;
    const dz=-.114*sin(f-.8)-.39*brush*sin(4.5*t-.7);
    for(let i=TAIL;i<rest.length;i+=3) {
      const v=2.347-rest[i+1];
      p[i]=rest[i]+dx*v;p[i+2]=rest[i+2]+dz*v+shift;
    }
  }
  return {mesh,pose};
}

export function buildCrossing(ctx,coatMesh) {
  if(!ctx.camera?.isCamera||!(ctx.isFound||ctx.found))return null;
  const T=ctx.THREE,root=new T.Group();
  root.name='На дальнем берегу';
  root.userData.softwareKind='giraffe';root.userData.softwarePadding=5.1;
  root.visible=false;ctx.scene.add(root);
  const adult=coatMesh(ctx,root,silhouette,'herd','У дальней ивы');
  // The software path has already chosen the 7.9k-triangle animal.
  // Its rasterizer culls small triangles and keeps the crisper neck here.
  const distant=(ctx.software||ctx.renderer?.software)?null:distanceMesh(T,adult);
  const calf=new T.Mesh(calfGeometry(adult.geometry),adult.material);
  calf.name='Детёныш';root.add(calf);
  if(distant&&ctx.quality==='high'){
    curveBank(T,adult.geometry);curveBank(T,calf.geometry);
  }
  const shadow=contacts(T,root);
  const first=pose(T,adult,false,ctx.groundHeight,shadow);
  const second=pose(T,calf,true,ctx.groundHeight,shadow);
  const view=new T.Vector3();
  let elapsed=0,started=false,posed=-100,still=false;
  function update(dt,t) {
    if(ctx.mode==='title'||!(ctx.isFound?.('giraffe')??ctx.found?.has('giraffe'))) {
      if(root.visible||started||posed>=0){root.visible=false;elapsed=0;started=false;posed=-100;still=false;}
      return;
    }
    const p=ctx.camera.position,dx=-6.32-p.x,dz=-72.18-p.z;
    const r2=dx*dx+dz*dz;
    // Large turn-around margin; the bank is behind solid city blocks beyond
    // this range. Keep the meshes visible while turning in paused photo mode.
    root.visible=r2<60*60;
    if(!root.visible)return;
    if(shadow)shadow.mesh.visible=r2<18*18;
    const reduced=ctx.settings?.motion===false;
    if(reduced) {
      if(!still){elapsed=14;started=true;first(14,0);second(14,0);still=true;}
      return;
    }
    still=false;
    ctx.camera.getWorldDirection(view);
    const toward=dx*view.x+dz*view.z;
    if(!started&&ctx.mode==='play'&&r2<39*39&&(p.x<.6||p.z< -52)&&
       (r2<8*8||toward>.875*Math.sqrt(r2)))started=true;
    if(started&&ctx.mode==='play')elapsed+=max(0,dt);
    if(posed>=0&&t>=posed) {
      if(toward< -7.5)return;
      const moving=started&&elapsed<10.5;
      if(t-posed<(r2<196?(moving?.0156:.041):(moving?.0315:.088)))return;
    }
    first(elapsed,t);second(elapsed,t);posed=t;
  }
  return {root,adult,calf,update,distant};
}

