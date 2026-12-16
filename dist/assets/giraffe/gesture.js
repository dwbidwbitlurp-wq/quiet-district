/*
 * A quiet, optional first-person gesture. This is a separate camera child,
 * not a screen overlay or a permanently visible HUD. It contributes no draw
 * calls when hidden. The same geometry is used in the software render path.
 */
import {glove,gloveLite} from './glove-surface.js';
const {sin,cos,hypot,min,max,abs}=Math;
const sat=x=>min(1,max(0,x));
const smooth=(a,b,t)=>{const u=sat((t-a)/(b-a));return u*u*(3-2*u);};

function sleeve(T,lite){
  const pos=[],uv=[],faces=[],parts=lite?12:26;
  // Ribbed flannel half hidden under a broken-in, loose waxed canvas sleeve.
  const rings=[
    [0,.035,.021],[.008,.041,.027],[.032,.042,.028],[.101,.043,.028],
    [.128,.044,.026],[.133,.041,.026],[.142,.044,.030],[.153,.054,.041],
    [.185,.056,.043],[.195,.052,.041],[.231,.053,.043],
    [.284,.060,.045],[.317,.057,.044],[.357,.052,.041],[.407,.062,.047],
    [.477,.065,.049],[.535,.058,.044],[.602,.059,.046],[.721,.068,.053],
    [.798,.066,.052],[.925,.063,.050],[1,.062,.051]
  ];
  for(let i=0;i<rings.length;i++){
    const [v,rx,rz]=rings[i];
    // Extend the folds toward the shoulder, out of the widest photo lens.
    for(let j=0;j<=parts;j++){
      const u=j/parts,a=2*Math.PI*u;
      const fold=smooth(.108,.29,v);
      const ridge=.0041*fold*sin(a*6+v*15+sin(a*4+v*4))+.0012*sin(a*9+v*34);
      const puff=fold*(.008*cos(a*3+v*7)+.0035*sin(a*5-v*16));
      pos.push((rx+ridge)*cos(a)+.008*v*v,-.034-.225*v-.226*smooth(.60,1,v)+puff,(rz+ridge)*sin(a)-.012*v);
      uv.push(u,v);
      if(i&&j<parts){
        const x=(i-1)*(parts+1)+j,y=x+parts+1;
        faces.push(x,x+1,y,x+1,y+1,y);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(faces);geo.computeVertexNormals();
  // Share the geometric normal at the single texture seam.
  const n=geo.attributes.normal.array;
  for(let i=0;i<rings.length;i++){
    const k=3*i*(parts+1),q=k+3*parts;
    for(let j=0;j<3;j++)n[k+j]=n[q+j]=(n[k+j]+n[q+j])*.5;
  }
  geo.normalizeNormals();
  return geo;
}

const DIGITS=[
  [.073,.084,-.033,-.0548,.0036,.0340],
  [.081,.096,-.0128,-.0254,-.0012,.0245],
  [.084,.105,.0084,.0063,-.0024,.0201],
  [.080,.099,.0305,.0410,.0019,.0246],
  [.045,.071,.037,.068,.015,.026]
];

function fingers(T,mesh,pull) {
  const geo=mesh.geometry,p=geo.attributes.position,n=geo.attributes.normal;
  const rest=p.array.slice(),normal=n.array.slice(),points=[];
  let fingertip=0,nearest=Infinity;
  for(let i=0;i<rest.length;i+=3) {
    const x=rest[i],y=rest[i+1],z=rest[i+2];
    if(y<.052)continue;
    const pad=(x-.041)**2+(y-.178)**2+(z-.027)**2;
    if(pad<nearest){nearest=pad;fingertip=i/3;}
    let best=.00049,digit=-1,phase=0;
    for(let j=0;j<DIGITS.length;j++){
      const [base,len,start,end,z0,curl]=DIGITS[j];
      if(y<base+.003||y>base+len+.004)continue;
      const u=sat((y-base)/len);
      // The thumb splays early and runs almost straight at its tip.
      // A fifth straight finger would leave the outer seam unbound.
      const cx=start+(end-start)*(j===4?1-(1-u)**3.6:u+.1*u*(1-u));
      const cz=z0+curl*(j===4?u**1.18:.26*u+.74*u**2.5);
      const d=(x-cx)**2+(z-cz)**2;
      if(d<best){best=d;digit=j;phase=u;}
    }
    if(digit>=0){
      const joint=digit===4?smooth(.045,.057,x)*smooth(.067,.093,y)*smooth(.00049,.00028,best)
        :smooth(.092,.119,y);
      points.push(i,digit,smooth(.05,.87,phase)*joint,phase);
    }
  }
  const data=new Float32Array(points);
  p.setUsage(T.DynamicDrawUsage);n.setUsage(T.DynamicDrawUsage);
  const tension=new Float32Array(5);
  const curl=[.72,.67,.59,.51,.28];
  const lag=[.136,.064,.007,-.048,-.075];
  return (time,open,hold,grip=0,tip)=>{
    // Let the index uncurl before the little finger when offering a palm.
    // A precise pinch on paper uses its own timing and a tracked fingertip.
    pull.value=sat(grip+.33*(1-open));
    const opening=tip?0:4*open*(1-open);
    for(let i=0;i<5;i++){
      tension[i]=(1-open)*(.33-.038*i)+.038*sin(time*1.83+i*.81)+.024*hold*cos(time*1.1+i)
        +grip*curl[i]+opening*lag[i];
    }
    for(let k=0;k<data.length;k+=4){
      const i=data[k],digit=data[k+1],w=data[k+2],u=data[k+3];
      const b=DIGITS[digit],phi=w*tension[digit],cs=cos(phi),sn=sin(phi);
      const y=rest[i+1]-b[0],z=rest[i+2]-b[4];
      const thumb=digit===4?grip*w*u:0;
      p.array[i]=rest[i]-(1-open)*w*u*.16*b[3]-.023*thumb;
      p.array[i+1]=b[0]+y*cs-z*sn+.023*thumb;
      p.array[i+2]=b[4]+y*sn+z*cs;
      n.array[i+1]=normal[i+1]*cs-normal[i+2]*sn;
      n.array[i+2]=normal[i+1]*sn+normal[i+2]*cs;
    }
    p.needsUpdate=n.needsUpdate=true;
    // The reach solver follows the actual deformed fingertip on either LOD.
    if(tip)tip.fromBufferAttribute(p,fingertip);
  };
}

// The repaired palm and the waxed sleeve share one WebGL program. Keep the
// pressure masks in the glove's rest space: painted seams must not slide as
// the knuckles bend. We reuse the filtered stitch colour as shallow relief,
// so an oblique view has no extra imagery or high-frequency screen noise.
function weather(T,mesh,leather,pull){
  const geo=mesh.geometry,mat=mesh.material;
  const {position:p,normal:n,uv}=geo.attributes;
  const wear=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),nz=n.getZ(i),j=3*i;
    if(leather){
      const back=smooth(-.04,-.82,nz),edge=1-abs(nz);
      const palm=smooth(.05,.81,nz),cuff=smooth(-.019,-.046,y);
      const joint=min(abs(y-.116-.17*x),abs(y-.149-.11*x));
      const bend=smooth(.017,.004,joint)*smooth(.047,.031,x);
      const web=smooth(.016,.004,abs(y-.092))*edge;
      wear[j]=1+.065*back-.13*cuff-.105*web;
      wear[j+1]=.42+.45*back+.29*edge+.11*smooth(.115,.173,y);
      wear[j+2]=(.19*back-.21*palm)*bend;
    }else{
      const v=uv.getY(i),knit=smooth(.155,.12,v);
      const hem=smooth(.048,.014,abs(v-.129));
      wear[j]=1-.16*hem-.09*smooth(.03,.003,v);
      wear[j+1]=.54-.37*knit+.15*abs(n.getY(i));
      wear[j+2]=-.069*hem;
    }
  }
  geo.setAttribute('wear',new T.BufferAttribute(wear,3));
  mat.customProgramCacheKey=()=> 'meadow-stitch-1';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uPull=pull;
    shader.uniforms.uLeather={value:leather?1:0};
    shader.vertexShader='attribute vec3 wear; varying vec3 vWear;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n vWear=wear;');
    shader.fragmentShader='uniform float uPull,uLeather; varying vec3 vWear;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        diffuseColor.rgb *= vWear.x + vWear.z*uPull;
        #ifdef USE_MAP
          float height = sqrt(max(0.,dot(sampledDiffuseColor.rgb,vec3(.50,.37,.13))));
          float rub = smoothstep(.165,.52,height);
          diffuseColor.rgb *= .90+.19*rub;
          roughnessFactor = mix(.96-.09*rub,.89-.26*rub,uLeather);
          vec3 dx = -dFdx(vViewPosition), dy = -dFdy(vViewPosition);
          vec3 slope = dx*dFdx(height)/(.00000036+dot(dx,dx))
                     + dy*dFdy(height)/(.00000036+dot(dy,dy));
          slope -= normal*dot(normal,slope);
          normal = normalize(normal-slope*mix(.00041,.00063,uLeather));
        #endif
      `)
      .replace('#include <opaque_fragment>',`
        // A broad reflection from above, limited by the actual light
        // reaching the leather. No emissive outline inside a dark room.
        vec3 ray=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
        float sky=smoothstep(-.52,.83,ray.y);
        float edge=1.-saturate(dot(normal,geometryViewDir));
        float wax=vWear.y*((.052+.13*sky)*edge*edge+.034*sky*sky);
        vec3 bounce=max(totalDiffuse,vec3(0.));
        outgoingLight+=vec3(.72,.86,1.)*min(sqrt(bounce),bounce*4.4)*wax;
        #include <opaque_fragment>
      `);
  };
}

export function buildGesture(ctx,animal,face,lite,makeMesh) {
  const T=ctx.THREE,cam=ctx.camera;
  if(!cam?.isPerspectiveCamera)return null;
  const root=new T.Group();
  root.userData.softwareKind='giraffe';
  root.name='Протянуть ладонь';root.visible=false;cam.add(root);
  const hand=makeMesh(ctx,root,lite?gloveLite:glove,lite?'gloveLite':'glove','Чиненная садовая перчатка');
  const coat=makeMesh(ctx,root,sleeve(T,lite),'canvas','Рукав');
  for(const mesh of [hand,coat]){
    mesh.receiveShadow=false;mesh.castShadow=false;mesh.frustumCulled=false;
  }
  hand.material.roughness=.81;
  const pull={value:0};
  if(!ctx.software&&!ctx.renderer?.software){
    hand.material.userData.albedoScale=1.38;
    coat.material.userData.albedoScale=1.48;
    weather(T,hand,true,pull);weather(T,coat,false,pull);
  }
  const bend=fingers(T,hand,pull);
  const axis=new T.Vector3(),across=new T.Vector3(),normal=new T.Vector3();
  const matrix=new T.Matrix4(),point=new T.Vector3(),tip=new T.Vector3();
  let startX=0,startZ=0,stopped=0,offset=0,below=0,aside=0;
  let assisted=false,delay=0;
  function assist(active){assisted=active;}
  // The lens can turn freely while the world is paused. Anchor the offered
  // hand under the muzzle for small pans, and let it leave the frame when
  // looking elsewhere. Always recompute from the same pose, even on capture.
  const home=new T.Quaternion(),delta=new T.Quaternion(),identity=new T.Quaternion();
  const wrist=new T.Vector3(),turn=new T.Quaternion();
  let frozen=false,returning=false,size=1;
  function reproject(){
    const amount=smooth(.225,.86,2*Math.acos(min(1,abs(delta.w))));
    root.visible=amount<1;
    if(!root.visible)return;
    const span=root.position.length()+.21*root.scale.x;
    root.quaternion.premultiply(delta);
    root.position.applyQuaternion(delta);
    root.position.y-=1.44*amount*root.scale.x;
    // Do not move into a close muzzle when the arm leaves the frame.
    const ratio=span/(root.position.length()+.21*root.scale.x);
    root.position.multiplyScalar(ratio);root.scale.multiplyScalar(ratio);
  }
  function reframe(){
    if(ctx.mode!=='photo'){
      if(root.visible&&!frozen)home.copy(cam.quaternion);
      return;
    }
    if(!frozen){
      if(!root.visible)return;
      wrist.copy(root.position);turn.copy(root.quaternion);size=root.scale.x;
      frozen=true;
    }
    delta.copy(cam.quaternion).invert().multiply(home);
    root.position.copy(wrist);root.quaternion.copy(turn);root.scale.setScalar(size);
    reproject();
  }
  function start() {
    frozen=returning=false;
    delay=0;
    startX=cam.position.x;startZ=cam.position.z;stopped=0;offset=0;below=0;aside=0;
  }
  function update(dt,t,age,hold) {
    if(frozen){
      frozen=false;
      if(abs(delta.w)<.944)stopped=.56;
      returning=abs(delta.w)<.999999;
    }
    if(age<.36||age>=5.91||ctx.settings?.motion===false||ctx.mode==='title'){
      root.visible=false;return;
    }
    const distance=hypot(cam.position.x-startX,cam.position.z-startZ);
    point.set(-.6,-.16,0);animal.localToWorld(point);
    const nose=point.distanceTo(cam.position);
    point.project(cam);
    const offscreen=point.z>1||abs(point.x)>1.35||abs(point.y)>1.65;
    // Looking up from the ground can take longer than raising the palm.
    // Slow the reach partway through, but only while the framing aid
    // still has control. A deliberate turn or step away always wins.
    const waiting=assisted&&age>1.4&&age<2.8&&offscreen;
    delay=max(0,min(.70,delay+dt*(waiting?.7:-.5)));
    if(distance>.54||(age>1.4&&offscreen&&!waiting))stopped+=dt;
    else if(stopped<.1)stopped=0;
    else stopped+=dt;
    const reach=smooth(.37,2.38,age-delay)*(1-smooth(4.37,5.90,age))*(1-smooth(.09,.55,stopped));
    root.visible=reach>.001;
    if(!root.visible)return;
    const easeIn=smooth(.45,2.78,age-delay)*(1-smooth(4.12,5.74,age));
    const contact=smooth(1.7,1.05,nose)*smooth(.73,.995,reach);
    const cup=contact*smooth(2.42,3.04,age)*(1-smooth(3.57,4.35,age));
    const withdraw=smooth(.92,.44,nose);
    offset+=(withdraw-offset)*(1-Math.exp(-7*dt));
    const proj=cam.projectionMatrix.elements;
    const height=cam.aspect<1?.60:.64;
    const depth=.37+.068*reach-.064*offset;
    const x=min(.237,.404*depth/proj[0])+.055*(1-reach)+.022*offset;
    const y=-(height*depth/proj[5])-.31*(1-reach)-.042*offset;
    root.position.set(x+.003*sin(t*1.57),y+.0028*sin(t*2.02),-depth);
    axis.set(-.413-.124*(1-reach),.505+.013*sin(t*1.84),-.786).normalize();
    normal.set(.09+.09*(1-easeIn),.82,.57);
    across.crossVectors(axis,normal).normalize();
    normal.crossVectors(across,axis).normalize();
    root.quaternion.setFromRotationMatrix(matrix.makeBasis(across,axis,normal));
    root.rotateY(.125-.21*(1-easeIn)+.025*sin(t*.95)+.044*cup);
    // Follow the lower contour of the muzzle without placing the fingers
    // inside it. A very close encounter needs extra room for the lower lip.
    tip.set(.006,.186,.021).applyQuaternion(root.quaternion).add(root.position);
    const tipY=.5*(1+tip.y*proj[5]/tip.z),tipX=-tip.x*proj[0]/tip.z;
    const mouthY=.5*(1-point.y);
    const pad=.021+.032*smooth(1.18,.54,nose);
    const targetY=-2*tip.z*(mouthY+pad-tipY)/proj[5];
    const targetX=-tip.z*(point.x-.046-tipX)/proj[0];
    const catchUp=1-Math.exp(-11*dt);
    below+=(contact*max(-.093,min(.195,targetY))-below)*catchUp;
    // Never let an overhead approach or a narrow lens pull the fingertips
    // in front of the animal's eyes. Relax back down with the same damping.
    below=max(below,2*tip.z*max(0,tipY-.478)/proj[5]);
    aside+=(contact*max(-.046,min(.052,targetX))-aside)*catchUp;
    root.position.y-=below;root.position.x+=aside;
    // Keep the entire first-person model on the camera side of the nearest
    // facial surface. A uniform view-space adjustment leaves perspective
    // and screen-space size unchanged, even for narrow phone lenses.
    let scale=1;
    if(nose<1.27){
      point.copy(cam.position);animal.worldToLocal(point);
      const vertices=face.geometry.attributes.position.array;
      let sq=99;
      for(let i=0;i<vertices.length;i+=3){
        const x=vertices[i]-point.x,y=vertices[i+1]-point.y,z=vertices[i+2]-point.z;
        sq=min(sq,x*x+y*y+z*z);
      }
      scale=min(1,max(.27,(Math.sqrt(sq)-.029)/(root.position.length()+.21)));
    }
    root.scale.setScalar(scale);root.position.multiplyScalar(scale);
    if(returning){
      delta.slerp(identity,1-Math.exp(-11*dt));
      returning=abs(delta.w)<.999999;
      if(returning)reproject();
    }
    bend(t,easeIn,hold,.153*cup);
  }
  return {root,hand,coat,start,update,reframe,bend,assist};
}
