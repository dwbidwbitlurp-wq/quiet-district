import {TAU, random, hash, clamp, byAnimal} from './math.js';
import {brushVertex} from './brush.js';
import {wetAt} from '../street/terrain.js';
import {daisyGeometry} from './daisy.js';
import {makeBladeSteps} from './footfall.js';

// Individual curved blades break the hard bottom edge of the painted drifts.
// The same small tuft is instanced only around the camera. It vanishes into
// the base layer before a cell can leave the streaming window.
const CELL=4, CAPACITY=1200;

export function bladeGeometry(T) {
  const rng=random(0x891403),a=(l,h)=>l+rng()*(h-l);
  const p=[],n=[],c=[],indices=[],grassDrawCounts=[0,0,0];
  // Curved, folded ribbons, then progressively finer blades and straw. The
  // medium and low tiers retain the broad silhouettes, not scattered tips.
  const type=[0,1,1,0,1,2,0,1,2];
  const palette=[
    [[.033,.052,.017],[.119,.185,.049],[.318,.442,.152]],
    [[.036,.053,.019],[.158,.213,.049],[.359,.445,.142]],
    [[.057,.069,.023],[.187,.234,.065],[.432,.437,.193]]
  ];
  for(let i=0;i<type.length;i++){
    const th=i*2.399963+a(-.39,.39),radius=a(.026,.57);
    const dx=Math.cos(th),dz=Math.sin(th);
    const x=dx*radius,z=dz*radius;
    const species=type[i],h=a(.71,1.08)*(1-radius*.31)*(species===2?1.06:1);
    const lean=a(.15,.63)*(species===0?1.07:.84),flex=a(-.21,.26);
    const yaw=th+a(-1.06,.92), twist=a(-.78,.53);
    const width=species===0?a(.019,.032):species===1?a(.010,.019):a(.0055,.0105);
    const tint=palette[species],tone=a(.75,1.23);
    const base=p.length/3, fold=species===0;
    const lanes=fold?3:2,rows=fold?[0,.35,.72]:species===1?[0,.42,.78]:[0,.62];
    function row(v,tip=false){
      const bend=lean*v*v;
      const curl=flex*v*(1-v)+.068*(v**5);
      const dir=yaw+twist*v;
      const sx=-Math.sin(dir),sz=Math.cos(dir);
      const bladeWidth=width*(v<.04?.84:(1.24-.89*v))*(1+.12*Math.sin(i+v*9.));
      const y=h*(v-.115*v*v*v);
      const ax=x+bend*dx-curl*dz,az=z+bend*dz+curl*dx;
      const g=v<.4?v/.4:(v-.4)/.6;
      const j=v<.4?0:1;
      for(let k=0;k<(tip?1:lanes);k++){
        const side=tip?0:2*k/(lanes-1)-1;
        const rib=tip||side===0?0:fold?bladeWidth*.42*(.81+.37*v):0;
        p.push(ax+sx*side*bladeWidth*.5-rib*dx,y+rib*.27,az+sz*side*bladeWidth*.5-rib*dz);
        const nx=dx*(.23+.46*v)+sx*side*.31,nz=dz*(.23+.46*v)+sz*side*.31;
        const ny=.97-.21*v;
        const normal=1/Math.hypot(nx,ny,nz);
        n.push(nx*normal,ny*normal,nz*normal);
        const value=tone*(1-.14*side)*(1+.09*(fold&&side===0));
        c.push(...tint[j].map((q,k)=>(q+(tint[j+1][k]-q)*g)*value));
      }
    }
    for(const v of rows)row(v);
    row(1,true);
    for(let j=0;j<rows.length-1;j++){
      for(let k=0;k<lanes-1;k++){
        const a=base+j*lanes+k,b=a+lanes;
        indices.push(a,a+1,b,b,a+1,b+1);
      }
    }
    const last=base+(rows.length-1)*lanes,tip=last+lanes;
    for(let k=0;k<lanes-1;k++)indices.push(last+k,last+k+1,tip);
    if(i===2)grassDrawCounts[0]=indices.length;
    if(i===5)grassDrawCounts[1]=indices.length;
  }
  grassDrawCounts[2]=indices.length;
  const g=new T.BufferGeometry();
  for(const [name,data] of [['position',p],['normal',n],['color',c]])
    g.setAttribute(name,new T.Float32BufferAttribute(data,3));
  g.setIndex(indices);g.computeBoundingSphere();
  g.userData.detailIndexCounts=grassDrawCounts;
  return g;
}

export function makeBlades(ctx,parent,view,brush){
  const T=ctx.THREE;
  if(ctx.software||ctx.renderer?.software||!T.InstancedMesh)return null;
  const radius={value:6.2},time={value:0};
  const tread=makeBladeSteps(ctx);
  let realBreeze=false;
  const breezeBase=`
        float gust=sin(phase+bladeTime*.93)+.36*sin(phase*2.1+bladeTime*2.38);
        float shiver=sin(bladeTime*3.12+phase*1.72+position.x*11.+position.z*7.);
        vec2 breeze=(vec2(.108,-.056)*gust+vec2(.012,.009)*shiver)*
          position.y*position.y;`;
  const breezeClose=`
        float tip=position.y*position.y;
        float lag=0.,body=1.,flutter=1.,crosswind=0.;
        #if defined(USE_COLOR) && defined(USE_INSTANCING_COLOR)
          if(distanceXZ<4.72&&instanceColor.b<.94*instanceColor.g){
            // The broad waxy blades and fine straw already have different
            // pigments. Use that baked trait rather than a new attribute.
            float straw=clamp(7.5*(color.r-.70*color.g),0.,1.);
            float shelter=.68+.32*clamp(instanceColor.g,0.,1.);
            float bendWeight=smoothstep(.04,.40,bladeTime)*(1.-smoothstep(2.6,4.72,distanceXZ))
              *smoothstep(.012,.28,position.y);
            lag=(.70-.22*straw)*tip*bendWeight;
            body=mix(1.,shelter*mix(.72,1.08,straw),bendWeight);
            flutter=mix(1.,.70+.58*straw,bendWeight);
            crosswind=.28*bendWeight*clamp(2.1*(position.x-position.z),-1.,1.)*(.36+.64*straw);
          }
        #endif
        // A gust still moves across all the plants. Damp blades lag and
        // hold their shape lower down; loose blades turn across the gust.
        // Nothing moves the base, and the distant hand-off is continuous.
        float gust=sin(phase+bladeTime*.93-lag)+.36*sin(phase*2.1+bladeTime*2.38-1.72*lag);
        float shiver=sin(bladeTime*3.12+phase*1.72+position.x*11.+position.z*7.);
        vec2 wind=vec2(.108,-.056)*body+vec2(.056,.108)*crosswind;
        vec2 breeze=(wind*gust+vec2(.012,.009)*(shiver*flutter))*position.y*position.y;`;
  const soleGLSL=tread?`
    #ifdef USE_INSTANCING_COLOR
            // The original blue-channel tint is .88 on blades and .99
            // on flower instances. Use it to avoid moving the flowers,
            // without a new instance attribute or material draw.
            if(bladeContact.z>0. && distanceXZ<1.17 && instanceColor.b<.94*instanceColor.g){
              vec2 radial=root-bladeContact.xy;
              float sole=max(0.,1.-dot(radial,radial)*bladeContact.w);
              float load=sole*sole*bladeContact.z*position.y*position.y;
              touch.xz+=radial*(.55*load);
              touch.y+=.31*load;
            }
          #endif
  `:'';
  const geometry=bladeGeometry(T);
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  material.name='Тонкие стебли';
  material.customProgramCacheKey=()=> realBreeze?'quiet-blades-5':tread?'quiet-blades-4':'quiet-blades-3';
  material.onBeforeCompile=shader=>{
    shader.uniforms.bladeTime=time;shader.uniforms.bladeRadius=radius;
    shader.uniforms.brushTrail=brush.uniform;
    if(tread)shader.uniforms.bladeContact=tread.uniform;
    shader.vertexShader=brushVertex+'uniform float bladeTime, bladeRadius;\n'+
      (tread?'uniform vec4 bladeContact;\n':'')+shader.vertexShader.replace(
      '#include <begin_vertex>',`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 root=instanceMatrix[3].xz;
        float distanceXZ=length(root-cameraPosition.xz);
        float fade=1.-smoothstep(bladeRadius-1.65,bladeRadius,distanceXZ);
        float phase=dot(root,vec2(.57,.74))+position.x*.38;
        ${realBreeze?breezeClose:breezeBase}
        transformed.xz+=vec2(dot(instanceMatrix[0].xz,breeze),dot(instanceMatrix[2].xz,breeze));
        if(distanceXZ<2.8 && position.y>0. && instanceMatrix[3].y<.15){
          vec3 touch=footPressure(root,min(1.,position.y*1.35));
          ${soleGLSL}
          float s=instanceMatrix[1].y;
          vec2 offset=touch.xz*min(1.,s*1.92)/(s*s);
          transformed.xz+=vec2(dot(instanceMatrix[0].xz,offset),dot(instanceMatrix[2].xz,offset));
          transformed.y*=1.-.53*touch.y;
        }
        transformed *= fade;
      #endif`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal*=faceDirection;`);
  };
  function pool(g,capacity,name,blue){
    const mesh=new T.InstancedMesh(g,material,capacity);
    mesh.name=name;
    mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(3*capacity),3);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    mesh.matrixAutoUpdate=mesh.frustumCulled=false;
    mesh.receiveShadow=true;mesh.count=0;mesh.raycast=()=>{};
    parent.add(mesh);
    return {mesh,blue,cells:new Map(),count:0};
  }
  const grass=pool(geometry,CAPACITY,'Поле · отдельные травинки',.88);
  const petals=view?pool(daisyGeometry(T),192,'Поле · ромашки',.99):null;
  let heldX=Infinity,heldZ=Infinity,seenRevision=-1,high=false;
  const key=(x,z)=>Math.floor(x/CELL)*8192+Math.floor(z/CELL);
  function place(group,x,y,z,s,cs,sn,lum){
    if(z> -47.18&&z< -43.49&&Math.abs(x+14.08)<1.17+.77*s)return;
    const cell=key(x,z),bins=group.cells;
    if(!bins.has(cell))bins.set(cell,[]);
    bins.get(cell).push(x,y-.013,z,s,cs*s,sn*s,lum);
    group.count++;
  }
  function plant(x,y,z,h,light,chance=.42){
    if(h<.13||h>1.3||y>.15)return;
    const ix=Math.round(x*198),iz=Math.round(z*198);
    if(hash(ix,iz,431)>chance)return;
    const theta=TAU*hash(ix,iz,2761),d=h*(.26+hash(ix,iz,191)*.62);
    const s=Math.min(h*(.78+hash(ix,iz,211)*.36),byAnimal(x,z)?.85:Infinity);
    const sn=Math.sin(theta),cs=Math.cos(theta);
    const px=x+d*cs,pz=z+d*sn;
    // The parent clump can be dry while the offset tuft lands in water.
    // Leave a narrow clear strip for the tips to lean across.
    if(y<.08&&wetAt(px,pz,s*.22))return;
    place(grass,px,y,pz,s,cs,sn,clamp(light,.45,1.65));
  }
  function blossom(x,y,z,h,light){
    if(!petals||h<.21||h>1.3)return;
    const ix=Math.round(x*198),iz=Math.round(z*198);
    if(hash(ix,iz,203)>.61)return;
    const theta=TAU*hash(ix,iz,9742);
    const sn=Math.sin(theta),cs=Math.cos(theta);
    const split=y>.15?0:.12;
    const px=x+cs*split,pz=z+sn*split;
    if(y<.08&&wetAt(px,pz,.043))return;
    const height=clamp(h*(.98+.23*hash(ix,iz,108)),.26,byAnimal(x,z)?.96:1.12);
    place(petals,px,y,pz,height,cs,sn,clamp(light*.83,.69,1.12));
  }
  function setQuality(q){
    tread?.setQuality(q);
    high=q==='high';
    const breeze=high&&!!tread;
    if(breeze!==realBreeze){realBreeze=breeze;material.needsUpdate=true;}
    radius.value=q==='high'?6.2:q==='medium'?5.05:3.64;
    geometry.setDrawRange(0,geometry.userData.detailIndexCounts[q==='high'?2:q==='medium'?1:0]);
    heldX=heldZ=Infinity;
    update(time.value,ctx.camera?.position||{x:0,z:32});
  }
  function update(t,pos){
    tread?.update(t);
    time.value=t;
    if((pos.x-heldX)**2+(pos.z-heldZ)**2<.81&&(!view||view.revision===seenRevision))return;
    seenRevision=view?.revision??0;
    heldX=pos.x;heldZ=pos.z;
    stream(grass);
    if(petals){
      if(high)stream(petals);
      else {petals.mesh.visible=false;petals.mesh.count=0;}
    }
  }
  function stream({mesh,cells,blue}){
    const range=radius.value+1.04,range2=range*range;
    const transforms=mesh.instanceMatrix.array,colors=mesh.instanceColor.array;
    let m=0,c=0;
    for(let i=Math.floor((heldX-range)/CELL);i<=Math.floor((heldX+range)/CELL);i++){
      for(let j=Math.floor((heldZ-range)/CELL);j<=Math.floor((heldZ+range)/CELL);j++){
        const nearby=cells.get(i*8192+j);
        if(!nearby)continue;
        for(let k=0;k<nearby.length&&m<transforms.length;k+=7){
          const x=nearby[k],z=nearby[k+2];
          if((x-heldX)**2+(z-heldZ)**2>=range2)continue;
          if(view&&!view.nearCamera(x,nearby[k+1],z,nearby[k+3]))continue;
          const cs=nearby[k+4],sn=nearby[k+5],lum=nearby[k+6];
          transforms[m++]=cs;transforms[m++]=0;transforms[m++]=-sn;transforms[m++]=0;
          transforms[m++]=0;transforms[m++]=nearby[k+3];transforms[m++]=0;transforms[m++]=0;
          transforms[m++]=sn;transforms[m++]=0;transforms[m++]=cs;transforms[m++]=0;
          transforms[m++]=x;transforms[m++]=nearby[k+1];transforms[m++]=z;transforms[m++]=1;
          colors[c++]=lum;colors[c++]=lum;colors[c++]=lum*blue;
        }
      }
    }
    mesh.count=m/16;mesh.visible=mesh.count>0;
    if(!mesh.count)return;
    mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,m);
    mesh.instanceColor.clearUpdateRanges();mesh.instanceColor.addUpdateRange(0,c);
    mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
  }
  function dispose(){
    tread?.dispose();
    for(const group of [grass,petals])if(group){
      const {mesh,cells}=group;
      cells.clear();parent.remove(mesh);mesh.geometry.dispose();mesh.dispose();
    }
    material.dispose();
  }
  return {plant,blossom,setQuality,update,dispose,
    get plants(){return grass.count;},get flowers(){return petals?.count||0;}};
}
