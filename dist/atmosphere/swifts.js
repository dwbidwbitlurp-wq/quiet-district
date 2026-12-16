import {smooth} from './math.js';

// Two swifts sharing a thermal, and a loose pair above the open water.
// The paths stay over the park, well above the foliage and the walking area.
// Centre X/Z, altitude, elliptical radii, rate, starting angle, body scale.
const paths=[
  [-11.2,-52.7,16.9,13.3,9.12,.484,2.38,1.08],
  [-11.5,-52.1,16.6,12.9,8.35,.484,2.02,.96],
  [-13.3,-50.6,12.4,10.6,9.91,-.551,.15,.93],
  [-11.7,-51.9,12.5,11.8,8.48,-.551,-.39,1]
];

// A small swept-back silhouette. Each wing has a leading and a trailing
// edge, a wrist and tapered primary feathers; a forked tail keeps the
// outline readable even while the wings are nearly horizontal.
function anatomy(){
  const points=[],indices=[];
  function point(side,h,forward,joint,colour){
    points.push([side,h,forward,joint,colour]);return points.length-1;
  }
  const nose=point(0,-.004,.114,0,0x645d50),back=point(0,.026,.027,0,0x4c5051);
  const throat=point(0,-.019,.044,0,0xb7b3a5),rump=point(0,.004,-.074,0,0x393e43);
  for(const s of [-1,1]){
    const shoulder=point(.024*s,0,.043,0,0x595858);
    const body=point(.021*s,-.004,-.048,0,0x56595a);
    const tail=point(.046*s,.001,-.137,0,0x454947);
    const a=point(.079*s,.008,.062,1,0x626664);
    const b=point(.088*s,.003,-.012,1,0x4c5253);
    const c=point(.158*s,.016,.051,2,0x505354);
    const d=point(.154*s,.004,-.006,2,0x585a59);
    const e=point(.232*s,.012,.012,3,0x373d42);
    const f=point(.215*s,.009,-.025,3,0x3c4045);
    const tip=point(.282*s,-.009,-.079,3,0x2d353b);
    indices.push(nose,shoulder,back,nose,throat,shoulder,shoulder,back,rump,
      shoulder,rump,body,shoulder,body,throat,rump,throat,body,body,rump,tail,
      shoulder,a,b,shoulder,b,body,a,c,d,a,d,b,c,e,f,c,f,d,e,tip,f);
  }
  return {points,indices};
}

export function makeSwifts(ctx){
  const T=ctx.THREE;
  const {points,indices}=anatomy();
  const bodyLength=points.length;
  const position=new T.BufferAttribute(new Float32Array(paths.length*bodyLength*3),3);
  const colours=[],faces=[],colour=new T.Color();
  for(let i=0;i<paths.length;i++){
    for(const p of points){
      colour.setHex(p[4]);
      colours.push(colour.r,colour.g,colour.b);
    }
    for(const k of indices)faces.push(k+i*bodyLength);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',position.setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  geometry.setIndex(faces);
  geometry.boundingSphere=new T.Sphere(new T.Vector3(-11.5,14,-52),20);
  const material=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true});
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Стрижи над прудом';
  mesh.userData.softwareDynamic=true;
  mesh.userData.softwarePadding=32;
  mesh.matrixAutoUpdate=false;mesh.raycast=()=>{};
  ctx.scene.add(mesh);
  let running=true,previous=-1;
  const bend=new Float32Array(4),fold=new Float32Array(4);
  fold[0]=1;
  function pose(t){
    const {sin,cos,hypot}=Math;
    for(let i=0;i<paths.length;i++){
      const [cx,cz,alt,rx,rz,speed,phase,size]=paths[i];
      const theta=t*speed+phase+.14*sin(.37*t+phase);
      const c=cos(theta),s=sin(theta),arc=2*theta+phase;
      const pitch=.69*t+2.17*i;
      const x=cx+rx*c+1.1*sin(arc),z=cz+rz*s+.89*cos(arc);
      const y=alt+1.04*sin(pitch)+.67*sin(theta+1.12);
      const dx=(-rx*s+2.2*cos(arc))*speed,dz=(rz*c-1.78*sin(arc))*speed;
      const dy=.72*cos(pitch)+.67*speed*cos(theta+1.12);
      const speed3=hypot(dx,dy,dz),speed2=hypot(dx,dz);
      const fx=dx/speed3,fy=dy/speed3,fz=dz/speed3;
      const sx=-dz/speed2,sz=dx/speed2;
      const ux=-sz*fy,uy=sz*fx-sx*fz,uz=sx*fy;
      const bank=speed*(.71+.25*sin(arc))+.107*cos(pitch);
      const cb=cos(bank),sb=sin(bank);
      // Short bursts of wing beats interleaved with longer glides.
      const active=smooth(.19,.89,sin(1.38*t+i*1.23)+.22*cos(.54*t));
      const flap=t*(25+i*.88)+i*3.1;
      for(let j=1;j<=3;j++){
        const angle=.08+.039*sin(pitch)+active*(.45+.112*j)*sin(flap-.35*j);
        bend[j]=sin(angle);fold[j]=cos(angle);
      }
      for(let k=0;k<bodyLength;k++){
        const [side,h,fore,joint]=points[k];
        const span=side*fold[joint],lift=h+Math.abs(side)*bend[joint];
        const right=cb*span+sb*lift,up=cb*lift-sb*span;
        const out=(i*bodyLength+k)*3,xyz=position.array;
        xyz[out]  =x+size*(fx*fore+sx*right+ux*up);
        xyz[out+1]=y+size*(fy*fore+uy*up);
        xyz[out+2]=z+size*(fz*fore+sz*right+uz*up);
      }
    }
    position.needsUpdate=true;
    previous=t;
  }
  pose(0);
  return {
    mesh,
    setQuality(q){running=q!=='low';mesh.visible=running&&ctx.settings?.motion!==false;},
    update(t){
      mesh.visible=running&&ctx.settings?.motion!==false;
      if(mesh.visible&&t!==previous)pose(t);
    },
    dispose(){ctx.scene.remove(mesh);geometry.dispose();material.dispose();}
  };
}
