import {TAU, random, hash, clamp, byAnimal} from './math.js';
import {brushVertex} from './brush.js';
import {wetAt} from '../street/terrain.js';
import {daisyGeometry} from './daisy.js';

// Individual curved blades break the hard bottom edge of the painted drifts.
// The same small tuft is instanced only around the camera. It vanishes into
// the base layer before a cell can leave the streaming window.
const CELL=4, CAPACITY=1200;

function bladeGeometry(T){
  const rng=random(0x891403),a=(l,h)=>l+rng()*(h-l);
  const p=[],n=[],c=[],indices=[];
  for(let i=0;i<12;i++){
    const theta=i*2.39996+a(-.39,.39),radius=a(.06,.68);
    const dx=Math.cos(theta),dz=Math.sin(theta);
    const x=dx*radius,z=dz*radius,h=a(.61,1.14)*(1-radius*.29);
    const lean=a(.13,.5),turn=theta+a(-1.04,1.04);
    const w=a(.011,.026),wx=-Math.sin(turn)*w,wz=Math.cos(turn)*w;
    const hue=a(.86,1.14);
    const base=p.length/3;
    for(let k=0;k<5;k++){
      const tip=k===4,middle=k===2||k===3;
      const side=tip?0:(k%2?1:-1)*(middle?.68:1);
      const v=tip?1:middle?.52:0;
      const arc=lean*v*v;
      p.push(x+arc*dx+wx*side,h*v,z+arc*dz+wz*side);
      n.push(dx*.38+side*.17,.911+.08*v,dz*.38-side*.13);
      if(tip)c.push(.441*hue,.544*hue,.132*hue);
      else if(middle)c.push(.163*hue,.237*hue,.041*hue);
      else c.push(.037*hue,.056*hue,.014*hue);
    }
    indices.push(base,base+1,base+2,base+2,base+1,base+3,base+2,base+3,base+4);
  }
  const g=new T.BufferGeometry();
  for(const [name,data] of [['position',p],['normal',n],['color',c]])
    g.setAttribute(name,new T.Float32BufferAttribute(data,3));
  g.setIndex(indices);g.computeBoundingSphere();
  return g;
}

export function makeBlades(ctx,parent,view,brush){
  const T=ctx.THREE;
  if(ctx.software||ctx.renderer?.software||!T.InstancedMesh)return null;
  const radius={value:6.9},time={value:0};
  const geometry=bladeGeometry(T);
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  material.name='Тонкие стебли';
  material.customProgramCacheKey=()=> 'quiet-blades-2';
  material.onBeforeCompile=shader=>{
    shader.uniforms.bladeTime=time;shader.uniforms.bladeRadius=radius;
    shader.uniforms.brushTrail=brush.uniform;
    shader.vertexShader=brushVertex+'uniform float bladeTime, bladeRadius;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 root=instanceMatrix[3].xz;
        float distanceXZ=length(root-cameraPosition.xz);
        float fade=1.-smoothstep(bladeRadius-1.65,bladeRadius,distanceXZ);
        float phase=dot(root,vec2(.57,.74))+position.x*.38;
        float gust=sin(phase+bladeTime*.93)+.36*sin(phase*2.1+bladeTime*2.38);
        vec2 breeze=vec2(.117,-.061)*gust*position.y*position.y;
        transformed.xz+=vec2(dot(instanceMatrix[0].xz,breeze),dot(instanceMatrix[2].xz,breeze));
        if(distanceXZ<2.8 && position.y>0. && instanceMatrix[3].y<.15){
          vec3 touch=footPressure(root,min(1.,position.y*1.35));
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
    high=q==='high';
    radius.value=q==='high'?6.9:q==='medium'?5.1:3.8;
    geometry.setDrawRange(0,9*(q==='high'?12:q==='medium'?8:5));
    heldX=heldZ=Infinity;
    update(time.value,ctx.camera?.position||{x:0,z:32});
  }
  function update(t,pos){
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
    for(const group of [grass,petals])if(group){
      const {mesh,cells}=group;
      cells.clear();parent.remove(mesh);mesh.geometry.dispose();mesh.dispose();
    }
    material.dispose();
  }
  return {plant,blossom,setQuality,update,dispose,
    get plants(){return grass.count;},get flowers(){return petals?.count||0;}};
}
