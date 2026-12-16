/*
 * Compact rest-space skinning. The hooves stay anchored while a continuous
 * chain of moving frames carries the nape, the patterned coat and the mane.
 * Bending the position/normal buffers also works without a GPU skeleton.
 */
const {sin,cos,hypot}=Math;
const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>(t=clamp(t), t*t*(3-2*t));
// Shift the rotation axis slightly towards the throat near the withers.
// This spreads compression through the shoulder instead of forming a crease.
const LAST=36;
const x0=-.620,y0=2.360,xx=-1.280-x0,yy=4.474-y0;
const A=hypot(xx,yy), ux=xx/A,uy=yy/A;
const sections=LAST/A;

// Linear turn, with short, smooth acceleration and release margins.
function smoothRamp(t,end,margin){
  if(t<=0)return 0;
  if(t>=end)return 1;
  const rate=1/(end-margin);
  if(t<margin)return .5*rate*t*t/margin;
  if(t>end-margin)return 1-.5*rate*(end-t)*(end-t)/margin;
  return rate*(t-margin*.5);
}
const config={push:.088,length:.498,margin:.051,reserve:.018,twist:.61,trim:.094,hold:.09};
function bind(T,mesh,crest) {
  const geo=mesh.geometry, pos=geo.attributes.position, nor=geo.attributes.normal;
  const rest=pos.array.slice(), normals=nor.array.slice(), points=[],supports=[];
  // A soft weight shift rolls from the fetlocks into the shoulder. Below
  // the chest it's just a shear: z += shift*load, ny -= nz*shift*dLoad/dy.
  // Only bind the heavier chain of frames where it actually bends the skin.
  for(let i=0;i<rest.length;i+=3) {
    const x=rest[i],y=rest[i+1], p=ux*(x-x0)+uy*(y-y0);
    if(y<.31)continue;
    const h=clamp((y-.31)/1.86),load=ease(h),slope=6*h*(1-h)/1.86;
    const rib=crest?0:ease((y-1.42)/.44)*(1-ease((y-2.25)/.66))*(1-ease((Math.abs(x)-.35)/.56));
    const influence=ease((.096-x)/.712);
    if((p<0||influence===0)&&rib===0){
      supports.push(i,load,slope);continue;
    }
    const station=Math.max(0,Math.min(LAST,p*sections));
    const j=Math.min(LAST-1,Math.floor(station)),blend=station-j;
    points.push(i,j*12,blend,influence,rib,load,slope);
  }
  const weights=new Float32Array(points),legs=new Float32Array(supports);
  let shifted=false;
  pos.setUsage(T.DynamicDrawUsage);nor.setUsage(T.DynamicDrawUsage);
  geo.boundingSphere=new T.Sphere(new T.Vector3(-.69,2.17,0),3.7);
  return (m,breath,shift)=>{
    const a=pos.array,n=nor.array;
    if(shift||shifted){
      for(let k=0;k<legs.length;k+=3){
        const i=legs[k];
        a[i+2]=rest[i+2]+legs[k+1]*shift;
        n[i+1]=normals[i+1]-normals[i+2]*legs[k+2]*shift;
      }
      shifted=shift!==0;
    }
    for(let k=0;k<weights.length;k+=7) {
      const i=weights[k],j=weights[k+1],u=weights[k+2],active=weights[k+3],rib=breath*weights[k+4];
      const x=rest[i],y=rest[i+1],z=rest[i+2];
      const nx=normals[i],ny=normals[i+1],nz=normals[i+2];
      const r=active*(1-u),s=active*u,inv=1-active;
      const xx=inv+m[j]*r+m[j+12]*s, xy=m[j+1]*r+m[j+13]*s, xz=m[j+2]*r+m[j+14]*s;
      const yx=m[j+4]*r+m[j+16]*s, yy=inv+m[j+5]*r+m[j+17]*s;
      const zx=m[j+8]*r+m[j+20]*s,zy=m[j+9]*r+m[j+21]*s,zz=inv+m[j+10]*r+m[j+22]*s;
      a[i]=xx*x+xy*y+xz*z+m[j+3]*r+m[j+15]*s-.0035*rib;
      a[i+1]=yx*x+yy*y+m[j+7]*r+m[j+19]*s+.0046*rib;
      a[i+2]=zx*x+zy*y+zz*z+m[j+11]*r+m[j+23]*s+z*.019*rib+weights[k+5]*shift;
      n[i]=xx*nx+xy*ny+xz*nz;
      n[i+2]=zx*nx+zy*ny+zz*nz;
      n[i+1]=yx*nx+yy*ny-n[i+2]*weights[k+6]*shift;
    }
    pos.needsUpdate=true;nor.needsUpdate=true;
  };
}

export function neck(T,skin,mane,skull) {
  const {push,length,margin,reserve,twist,trim,hold}=config;
  const bodyPose=bind(T,skin,false),manePose=mane?bind(T,mane,true):null;
  const frames=new Float32Array((LAST+1)*12);
  const ax0=x0-push*uy,ay0=y0+push*ux;
  const pitch=t=>(1-reserve)*smoothRamp(t,length,margin)+reserve*t;
  const swivel=t=>(1-hold)*smoothRamp(t,twist,trim)+hold*t;
  return (bend,turn,breath,shift=0)=>{
    let x=ax0,y=ay0,z=0;
    for(let i=0;i<=LAST;i++) {
      const t=i/LAST,j=12*i;
      const ax=ax0+xx*t,ay=ay0+yy*t;
      if(i) {
        const half=(i-.5)/LAST;
        const alpha=bend*pitch(half),beta=turn*swivel(half);
        const out=(cos(alpha)*xx-sin(alpha)*yy)/LAST;
        x+=cos(beta)*out;z-=sin(beta)*out;
        y+=(sin(alpha)*xx+cos(alpha)*yy)/LAST;
      }
      const angle=bend*pitch(t),yaw=turn*swivel(t);
      const cb=cos(angle),sb=sin(angle),cy=cos(yaw),sy=sin(yaw);
      frames[j]=cy*cb;frames[j+1]=-cy*sb;frames[j+2]=sy;
      frames[j+3]=x-cy*(ax*cb-ay*sb);
      frames[j+4]=sb;frames[j+5]=cb;frames[j+6]=0;
      frames[j+7]=y-sb*ax-cb*ay;
      frames[j+8]=-sy*cb;frames[j+9]=sy*sb;frames[j+10]=cy;
      frames[j+11]=z+sy*(ax*cb-ay*sb);
    }
    bodyPose(frames,breath,shift);
    manePose?.(frames,breath,shift);
    const j=12*LAST;
    skull.position.set(frames[j+3]-1.28*frames[j]+4.474*frames[j+1],
      frames[j+7]-1.28*frames[j+4]+4.474*frames[j+5],
      frames[j+11]-1.28*frames[j+8]+4.474*frames[j+9]+shift);
  };
}

// Expand the small tilted bowls sculpted into the muzzle. Keep their lower
// edges pinned just above the whiskers and leave the mouth seam untouched.
function expand(v,x,y,z){
  const u=x+.551,w=y+.136+.33*u;
  const r=1-(u/.066)**2-(w/.046)**2-((Math.abs(z)-.102)/.051)**2;
  const weight=ease(r)*ease((y+.164)/.030);
  return v.set(.078*u,.26*w,Math.sign(z)*(.0042+.062*w)).multiplyScalar(weight);
}

function bindNose(T,pos,nor,rest){
  const data=[],v=new T.Vector3(),n=new T.Vector3(),b=new T.Vector3();
  const dx=new T.Vector3(),dy=new T.Vector3(),dz=new T.Vector3();
  const matrix=new T.Matrix4(),normal=new T.Matrix3(),h=.0001;
  for(let i=0;i<rest.length;i+=3){
    const x=rest[i],y=rest[i+1],z=rest[i+2];
    if(x>-.48||y<-.164||y>-.056||expand(v,x,y,z).lengthSq()<1e-14)continue;
    // Bake the inverse-transpose at full flare once. Interpolate between
    // normals instead of recomputing the whole face or splitting UV seams.
    expand(dx,x+h,y,z).sub(v).divideScalar(h);dx.x++;
    expand(dy,x,y+h,z).sub(v).divideScalar(h);dy.y++;
    expand(dz,x,y,z+h).sub(v).divideScalar(h);dz.z++;
    normal.getNormalMatrix(matrix.makeBasis(dx,dy,dz));
    b.fromArray(nor.array,i);
    n.copy(b).applyNormalMatrix(normal).sub(b);
    data.push(i,v.x,v.y,v.z,b.x,b.y,b.z,n.x,n.y,n.z);
  }
  const weights=new Float32Array(data);
  nor.setUsage(T.DynamicDrawUsage);
  let prior=0;
  return strength=>{
    if(strength===prior)return;
    prior=strength;
    for(let k=0;k<weights.length;k+=10){
      const i=weights[k];
      for(let j=0;j<3;j++){
        pos.array[i+j]=rest[i+j]+weights[k+1+j]*strength;
        nor.array[i+j]=weights[k+4+j]+weights[k+7+j]*strength;
      }
    }
    nor.needsUpdate=true;
  };
}

export function jaw(T,face) {
  const pos=face.geometry.attributes.position, rest=pos.array.slice(),moving=[];
  const flareNose=bindNose(T,pos,face.geometry.attributes.normal,rest);
  for(let i=0;i<rest.length;i+=3) {
    const x=rest[i],y=rest[i+1];
    if(x>-.15||y>-.12)continue;
    const seam=-.198+(x+.56)**2+.035*(x+.56)-.012*Math.exp(-(((x+.451)/.05)**2));
    const weight=ease((-.24-x)/.23)*ease((seam-y)/.016);
    if(weight>.0001)moving.push(i,weight);
  }
  pos.setUsage(T.DynamicDrawUsage);
  return (t,bow,flare=0,still=0)=>{
    const rate=4.25*t+.4*cos(2.4*t);
    const chew=(.6+.4*bow)*(.41+.59*powpulse(.67*t))*(1-.88*still);
    const drop=-chew*(.0048+.0056*sin(rate))-.0019*flare,turn=.0052*chew*cos(rate);
    for(let k=0;k<moving.length;k+=2) {
      const i=moving[k],weight=moving[k+1];
      pos.array[i]=rest[i]+weight*drop*.27;
      pos.array[i+1]=rest[i+1]+weight*drop;
      pos.array[i+2]=rest[i+2]+weight*turn;
    }
    flareNose(flare);
    pos.needsUpdate=true;
  };
}
function powpulse(t) {const y=.5+.5*sin(t);return y*y*y;}

