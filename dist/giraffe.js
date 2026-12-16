/*
 * Тихий район — the visitor in the glasshouse meadow.
 * The animal, coat and details are original. No network services, external
 * model decoders, painted backplates or game captures are used here.
 */
import {body,head,bodyLite,headLite} from './assets/giraffe/surface.js';
import {hooves,mane,tail,buildFace,HOOF_CENTERS} from './assets/giraffe/ornament.js';
import {neck,jaw} from './assets/giraffe/neck.js';
import {dressCoat} from './assets/giraffe/nap.js';
import {paintCoat} from './assets/giraffe/repair.js';
import {silhouette} from './assets/giraffe/herd-surface.js';
import {buildSpoor} from './assets/giraffe/spoor.js';
import {buildCrossing} from './assets/giraffe/crossing.js';
import {buildGesture} from './assets/giraffe/gesture.js';

const X=6,Z=-48,HEADING=.156;
const {sin,cos,hypot,atan2,abs,min,max}=Math;
const clamp=(v,a,b)=>max(a,min(v,b));
const smooth=(a,b,t)=>{const u=clamp((t-a)/(b-a),0,1);return u*u*(3-2*u);};
const toward=(a,b,speed,dt)=>a+(b-a)*(1-Math.exp(-speed*dt));

function decode(T,source) {
  const count=source.size, data=atob(source.data);
  const x=new Float32Array(count*3),n=new Float32Array(count*3);
  const uv=new Float32Array(count*2),idx=new Uint16Array(source.tri*3);
  let k=0;
  const u16=()=>data.charCodeAt(k++)|(data.charCodeAt(k++)<<8);
  for(let i=0;i<x.length;i++)x[i]=source.min[i%3]+u16()*(source.span[i%3]/65535);
  for(let i=0;i<uv.length;i++)uv[i]=u16()/65535;
  for(let i=0;i<n.length;i++)n[i]=((data.charCodeAt(k++)<<24)>>24)/127;
  for(let i=0;i<idx.length;i++)idx[i]=u16();
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(x,3));
  g.setAttribute('normal',new T.BufferAttribute(n,3));
  g.setAttribute('uv',new T.BufferAttribute(uv,2));
  g.setIndex(new T.BufferAttribute(idx,1));
  g.computeBoundingSphere();
  return g;
}

function setCoat(material,map) {
  if(material.map?.isDataTexture)material.map.dispose();
  material.map=map;
  // CPU render packets retain the old colour with their old image. Do not
  // bleach the waxed sleeve if the real map arrives after that snapshot.
  material.color=material.color.clone().setHex(0xffffff).multiplyScalar(material.userData.albedoScale||1);
  material.needsUpdate=true;
}
function coatMesh(ctx,parent,data,path,name) {
  const T=ctx.THREE;
  const color=path==='canvas'?0x56513a:path.startsWith('glove')?0x93643f:0xbb8954;
  const material=new T.MeshStandardMaterial({roughness:.93,metalness:0,color});
  material.name='Meadow / '+path;
  if(typeof document!=='undefined' && T.TextureLoader) {
    const loader=new T.TextureLoader(ctx.loading);
    const url=new URL('./assets/giraffe/'+path+'.webp',import.meta.url).href;
    const texture=loader.load(url,()=>{
      setCoat(material,texture);
      ctx.invalidate?.();
    });
    texture.colorSpace=T.SRGBColorSpace;
    texture.anisotropy=min(4,ctx.renderer?.capabilities?.getMaxAnisotropy?.()||1);
    texture.name='Шерсть / '+path;
  }
  const mesh=new T.Mesh(data.isBufferGeometry?data:decode(T,data),material);
  dressCoat(ctx,mesh,path,data);
  mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}

// Very soft contact at the feet and under the chest. Unlike a full projected
// shadow it remains legible between grass blades, even when shadows are off.
function contactShadow(T,root) {
  if(typeof document==='undefined')return;
  const c=document.createElement('canvas'),s=256;
  c.width=c.height=s;
  const g=c.getContext('2d');
  if(!g)return;
  const dab=(x,z,rx,rz,a)=>{
    g.save();
    g.translate((.5+x/4.5)*s,(.5+z/2.5)*s);
    g.scale(rx*s/4.5,rz*s/2.5);
    const ramp=g.createRadialGradient(0,0,0,0,0,1);
    ramp.addColorStop(0,'rgba(255,255,255,'+a+')');
    ramp.addColorStop(.52,'rgba(255,255,255,'+a*.46+')');
    ramp.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=ramp;g.fillRect(-1,-1,2,2);
    g.restore();
  };
  dab(-.18,.08,1.97,.94,.33);
  for(const [x,z] of HOOF_CENTERS) {
    dab(x-.07,z+.03,.44,.28,.53);
    dab(x-.025,z,.18,.12,.87);
  }
  const texture=new T.CanvasTexture(c);
  const mat=new T.MeshBasicMaterial({map:texture,color:0x201e12,transparent:true,
    opacity:.92,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const shadow=new T.Mesh(new T.PlaneGeometry(4.5,2.5),mat);
  shadow.name='Тень на траве';shadow.rotation.x=-Math.PI*.5;shadow.position.y=.019;
  root.add(shadow);
}

export function buildGiraffe(ctx) {
  const T=ctx.THREE;
  const lite=!!(ctx.software||ctx.renderer?.software||ctx.quality==='low');
  const root=new T.Group();
  root.name='Жираф в заросшем парке';
  root.userData.softwareKind='giraffe';
  root.position.set(X,ctx.groundHeight?.(X,Z)||0,Z);
  root.rotation.y=HEADING;
  ctx.scene.add(root);

  const skin=coatMesh(ctx,root,lite?bodyLite:body,lite?'bodyLite':'body','Туловище и шея');
  const skull=new T.Group();
  skull.name='Голова';root.add(skull);
  const face=coatMesh(ctx,skull,lite?headLite:head,lite?'headLite':'head','Морда');
  const faceMotion=buildFace(T,skull,lite,ctx);
  const tailMotion=tail(T,root,lite);
  const neckMotion=neck(T,skin,mane(T,root,lite),skull);
  const jawMotion=jaw(T,face);
  hooves(T,root,lite);
  contactShadow(T,root);
  const gesture=buildGesture(ctx,skull,face,lite,coatMesh);
  const crossing=buildCrossing(ctx,coatMesh);
  const spoor=buildSpoor(ctx);
  const distant=crossing?.distant;
  const details=distant?root.children.slice():null;
  if(distant)root.add(distant.mesh);

  (ctx.colliders??=[]).push({minX:X-1.10,maxX:X+1.21,minZ:Z-.58,maxZ:Z+.58,
    enabled:true,sight:false,id:'meadow-guest'});
  let poseTime=-100,turn=0,tilt=0,gaze=0,alert=0;
  let petTime=Infinity,reported=false,exhaled=false,previousRange=Infinity,approachSpeed=0;
  let shoulder=1,reachAt=-Infinity,reach=0;
  const interaction={
    id:'giraffe',x:X-.76,y:2.55,z:Z+.17,radius:5.7,lookCos:.30,sightTrim:1.55,
    label:'Протянуть ладонь',
    available:()=>petTime>6.85,
    action:()=>{
      if(petTime<=6.85)return;
      petTime=0;reported=false;exhaled=false;
      gesture?.start();
      ctx.invalidate?.();
    }
  };
  (ctx.interactables??=[]).push(interaction);

  // Preserve the detailed pose even on the first frozen photo frame.
  // Hysteresis and a focal-length margin avoid toggling at the threshold.
  let twist=0,breath=0,shift=0;
  function visibility() {
    gesture?.reframe();
    if(!distant)return;
    const was=distant.mesh.visible,cam=ctx.camera;
    const dx=cam.position.x-X,dz=cam.position.z-Z;
    const factor=clamp(.625*cam.projectionMatrix.elements[5],.86,1.42);
    const limit=((ctx.quality==='low'?30:34)+(was?0:3.5))*factor;
    // Warm up close materials and bake the detailed shadow while the
    // opening image is still on top, not when crossing into the park.
    const warm=ctx.mode==='title'&&ctx.elapsed<.1;
    const use=!warm&&ctx.mode!=='photo'&&petTime>7.1&&dx*dx+dz*dz>limit*limit;
    if(was===use)return;
    for(const obj of details)obj.visible=!use;
    distant.mesh.visible=use;
    if(use)distant.pose(tilt,twist,breath,skull,poseTime,shift);
  }

  function update(dt=0,t=0) {
    crossing?.update(dt,t);
    spoor?.();
    const observer=ctx.camera?.position||ctx.player||{x:0,z:30};
    const wx=observer.x-X,wz=observer.z-Z;
    const dx=wx*cos(HEADING)-wz*sin(HEADING)+.62;
    const dz=wx*sin(HEADING)+wz*cos(HEADING);
    const range=hypot(dx,dz);
    if(ctx.mode==='title'){
      petTime=Infinity;reported=false;reachAt=-Infinity;reach=0;
      if(gesture)gesture.root.visible=false;
    }
    if(petTime<8)petTime+=max(0,dt);
    const active=petTime<7.1;
    visibility();
    if(!active&&t>=poseTime&&t-poseTime<(range>30?.18:range>13?.055:.012))return;
    const step=clamp(t-poseTime,0,.32);
    poseTime=t;
    // Keep an unhurried broadside silhouette until the walker approaches.
    const bearing=atan2(dz,-dx);
    // Keep an approach from behind on the same side of the spine. Crossing
    // directly behind the tail must not cause a 180-degree snap of the neck.
    if(abs(bearing)<2.33||!active)shoulder=dz<0?-1:1;
    const facing=abs(bearing)>2.33&&active?shoulder*abs(bearing):bearing;
    const closing=step>0&&Number.isFinite(previousRange)?
      clamp((previousRange-range)/step,0,5.85):0;
    previousRange=range;
    approachSpeed=toward(approachSpeed,closing,closing>approachSpeed?14:6,step);
    const engagement=smooth(10.5,4.2,range);
    const easeIn=smooth(.08,2.43,petTime);
    const release=1-smooth(4.45,6.85,petTime);
    const request=active?easeIn*release:0;
    const turnTarget=clamp(facing,-1.47,1.47);
    const peep=engagement*(.32+.68*(1-smooth(1.7,3.0,abs(facing))));
    // Anticipate one short stride so the muzzle stays off the near plane
    // when the player walks or runs towards the animal during the bow.
    const near=smooth(1.37,3.21,range-min(.94,.19*approachSpeed));
    const behind=smooth(2.03,2.78,abs(facing));
    const bow=request*(.47+.53*near)*(1-.575*behind);
    alert=toward(alert,peep,3.25,step);
    // Visitors arriving beside the rump cannot see the front of the neck.
    // Keep the feet planted and turn the muzzle back over the nearer shoulder.
    const glanceBack=.89*request*behind;
    const swivel=clamp(facing*(1+.11*behind*request),-2.16-glanceBack,2.16+glanceBack);
    // A passing scent lifts the nose into the bright gap above the meadow.
    // Yield to a close approach without interrupting the player's camera.
    const calm=ctx.settings?.motion!==false&&!active&&ctx.mode==='play';
    if(calm&&wz>5&&range<15.75&&range>9.1&&t-reachAt>29+3*cos(.093*t))reachAt=t;
    const age=t-reachAt;
    const lift=calm?smooth(.08,1.43,age)*(1-smooth(2.78,4.88,age))
      *smooth(6.75,10,range)*(1-alert):0;
    reach=toward(reach,lift,lift>reach?6.25:3.85,step);
    const browse=Math.pow(.5+.5*cos(.245*t+2.17),17)*(1-alert)*(1-reach);
    const motion=ctx.settings?.motion!==false,quiet=motion?1:.53;
    // Let the ribs fill, then release the air in the two soft pulses heard
    // at 1.88 s and 2.12 s. Absolute age keeps the cues together at 15 Hz.
    const inhale=motion?smooth(.99,1.69,petTime)*(1-smooth(2.45,3.48,petTime)):0;
    const exhale=smooth(1.76,1.94,petTime)*(1-smooth(1.94,2.14,petTime))
      +.67*smooth(2.055,2.19,petTime)*(1-smooth(2.19,2.56,petTime));
    const idle=quiet*(.78*sin(t*1.72)+.22*sin(t*2.83+.18));
    breath=idle+(1.03-1.79*smooth(1.80,2.52,petTime)-idle)*inhale;
    const flare=motion?.11*(1+.87*idle)*(1-inhale)+exhale:0;
    // Only settle into the hand on an approach from the front or side.
    // There is no extra framing correction, and the feet stay planted.
    const nearHand=motion?request*(1-behind)*smooth(1.5,2.41,range)*smooth(4.91,3.81,range):0;
    const settle=nearHand*smooth(2.39,2.93,petTime)*(1-smooth(3.47,4.27,petTime));
    const slowBlink=nearHand*smooth(2.78,3.01,petTime)*(1-smooth(3.09,3.42,petTime));
    const yawTarget=turnTarget*(.37*alert+request*(1.12-.32*alert+.055*behind));
    const leanTarget=.026+.126*alert+.26*browse*quiet-.053*reach
      +bow*(1.72+.055*sin(t*2.12))+.023*quiet*sin(.84*t+.42)+.012*settle;
    const limit=1.54+.187*request*behind;
    const turnStep=toward(turn,clamp(yawTarget,-limit,limit),active?3.5:2.35,step);
    turn+=clamp(turnStep-turn,-1.49*step,1.49*step);
    tilt=toward(tilt,leanTarget,active?5.4:2.25,step);
    // A mild three-quarter turn shows the nearer eye instead of pointing
    // the bridge of the nose straight down the player's lens. When close
    // the animal looks down towards the offered palm on the right.
    const close=smooth(3.85,2.15,range);
    const offer=(.452+.33*close)*(.75+.25*smooth(.28,.92,abs(facing)))*
      (1-smooth(1.52,2.24,abs(facing)));
    const lookTarget=swivel*(.72*alert+request*(1-.66*alert))+offer*request;
    const lookStep=toward(gaze,clamp(lookTarget,-2.14-glanceBack,2.16+glanceBack),active?4.8:3.25,step);
    gaze+=clamp(lookStep-gaze,-2.14*step,2.14*step);
    twist=turn+.048*sin(t*.71)*quiet;
    shift=motion?(.024*sin(.55*t+.71)+.011*sin(.89*t-.55))*(1-.48*alert)+.021*request*sin(turn):0;
    neckMotion(tilt,twist,breath,shift);
    const glance=.103*quiet*sin(.47*t+.76)+.03*sin(t*1.11);
    const nod=-.065+quiet*(.045*sin(.75*t)+.014*sin(t*1.74))+.2*alert+.22*browse
      +(.31+.285*close+.172*behind)*request-(.735+.034*sin(2.67*t))*reach+.027*settle;
    skull.rotation.set(.049*quiet*sin(.69*t+.82)-.04*request+.041*reach-.033*settle,
      gaze+glance*(1-.7*request)+.016*reach+.023*settle,nod,'YZX');
    if(distant?.mesh.visible)distant.pose(tilt,twist,breath,skull,t,shift);
    tailMotion(t,shift);
    faceMotion(t,alert,request,inhale,settle,slowBlink);
    jawMotion(t,request,flare,max(inhale,settle));
    gesture?.update(dt,t,petTime,request);
    if(active && !exhaled && petTime>=1.88) {
      exhaled=true;
      if(ctx.mode==='play' && range<6.5 && petTime<2.32)ctx.air?.playSound?.('giraffe-bow');
    }
    if(active && !reported && petTime>=2.46) {
      reported=true;
      if(range<8.5)ctx.collect?.('giraffe');
    }
  }
  // Runs once after loading, before the first scene upload. A delayed image
  // may later replace its procedural substitute without a second request.
  function repairAssets() {
    function restore(mesh,source,part) {
      if(!mesh||mesh.material.map?.image?.width)return;
      const rest=source?decode(T,source):mesh.geometry;
      setCoat(mesh.material,paintCoat(T,rest,part));
      if(source)rest.dispose();
    }
    restore(skin,lite?bodyLite:body,'body');
    restore(face,lite?headLite:head,'head');
    restore(crossing?.adult,silhouette,'herd');
    restore(gesture?.hand,null,'glove');
  }
  (ctx.updates??=[]).push(update);
  update(0,0);
  return {root,skin,skull,face,interaction,update,lite,gesture,crossing,visibility,repairAssets};
}
