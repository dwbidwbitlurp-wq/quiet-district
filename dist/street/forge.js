import {streetVisibility} from './sightlines.js';
/*
 * Static scenery workshop.
 * Faces are written directly into indexed, material-sorted vertex buffers.
 * A whole avenue of windows, spandrels and reveals can cost one draw.
 */
export const PI=Math.PI, TAU=2*PI;
export const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n));
export const mix=(a,b,t)=>a+(b-a)*t;
export const smooth=(a,b,t)=>{const u=clamp((t-a)/(b-a));return u*u*(3-2*u)};
export const tint=(c,f)=> (clamp(Math.round((c>>16)*f),0,255)<<16)|
  (clamp(Math.round(((c>>8)&255)*f),0,255)<<8)|clamp(Math.round((c&255)*f),0,255);
export const lerpColor=(a,b,t)=> (Math.round(mix(a>>16,b>>16,t))<<16)|
  Math.round(mix(a>>8&255,b>>8&255,t))<<8|Math.round(mix(a&255,b&255,t));
export function rng(seed) {
  let s=seed|0;
  const r=(lo=0,hi=1)=>{
    s=s+0x6d2b79f5|0; let t=s;
    t=Math.imul(t^t>>>15,1|t); t=t+Math.imul(t^t>>>7,61|t)^t;
    return lo+(hi-lo)*((t^t>>>14)>>>0)/4294967296;
  };
  r.pick=a=>a[Math.floor(r(0,a.length))];
  r.sign=()=>r()<.5?-1:1;
  return r;
}
export function tile(i,cols=4,rows=cols,pad=.006){
  const u=(i%cols)/cols,v=1-Math.floor(i/cols)/rows, x=pad/cols, y=pad/rows;
  return [[u+x,v-1/rows+y],[u+1/cols-x,v-1/rows+y],[u+1/cols-x,v-y],[u+x,v-y]];
}
export function uvRect(u0,v0,u1,v1){return [[u0,v0],[u1,v0],[u1,v1],[u0,v1]]}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const scale=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
const norm=a=>scale(a,1/(Math.sqrt(a[0]*a[0]+a[1]*a[1]+a[2]*a[2])||1));
const plane=(a,b,c)=>norm(cross(sub(b,a),sub(c,a)));
const ortho=(a,b)=>{
  const t=norm(sub(b,a)); const u=norm(cross(Math.abs(t[1])>.96?[0,0,1]:[0,1,0],t));
  return [u,cross(t,u)];
};
const defs={
  flat:{}, 
  soot:{double:true},
  brick:{map:'brick',u:2.69,v:2.06,normal:.655},
  lime:{map:'lime',u:2.157,v:1.689,normal:.521,relief:'brick-n'},
  render:{map:'render',u:4.85,v:4.85,normal:.66},
  stone:{map:'render',u:2.5,v:2.7},
  metal:{map:'metal',u:2.15,v:2.15,rough:.73,met:.12},
  auto:{map:'auto',u:3.65,v:2.31,rough:.57,met:.14},
  enamel:{map:'enamel',u:3.24,v:2.16,rough:.48,met:.169,normal:.245},
  tread:{map:'tread',u:.74,v:.19,rough:.86,normal:.61},
  windscreen:{map:'glass',u:1.75,v:1.8,rough:.32,met:.135,double:true},
  plate:{map:'plates',cutout:.36},
  optic:{map:'optics',rough:.326,met:.082},
  sidewall:{map:'sidewall',rough:.847},
  canvas:{map:'canvas',u:.487,v:.493,rough:.981,normal:.571},
  timber:{map:'timber',u:2.55,v:.88},
  mesh:{map:'mesh',u:.671,v:.539,double:true,cutout:.322},
  glass:{map:'glass',u:1.75,v:1.8,rough:.26,met:.23,double:true},
  asphalt:{map:'asphalt',u:6.25,v:6.25,normal:.8,rough:.79},
  soil:{map:'soil',u:5.7,v:5.7},
  sign:{map:'signs',double:true,cutout:.36},
  bill:{map:'bills',double:true,cutout:.426,bias:-.51},
  ghost:{map:'signs',double:true,mask:true,bias:-.7,opacity:.446},
  marks:{map:'marks',double:true,cutout:.39,bias:-.7},
  ribbon:{map:'marks',double:true,mask:true,bias:-.64},
  stain:{map:'marks',double:true,mask:true,bias:-.64,opacity:.382},
  shadow:{map:'shades',mask:true,bias:-.66,unlit:true},
  skyline:{map:'skyline',u:16,v:22},
  distant:{map:'skyline',u:17,v:24,unlit:true},
  slum:{map:'windows',u:1.5,v:2.2},
};
// Long grazing samples are desirable on masonry, not on a wrapped sky.
// Several mobile/GLES drivers ignore the explicit seam-aware gradients
// when anisotropy is enabled, which leaves a dotted line across the water.
const filtering=(id,q)=>q==='low'||id.endsWith('-reflection')?1:q==='medium'?2:4;
// If the network stalls the engine can show the world before a map arrives.
// Keep its original vertex tint rather than sampling an incomplete black
// texture. Decals must remain transparent, not turn into opaque rectangles.
const fillColors={
  brick:'#9a7155',lime:'#d7b092',render:'#bdb5a8',metal:'#aaa18c',timber:'#b18960',
  glass:'#53636a',windows:'#475861',skyline:'#8794a2',asphalt:'#858177',soil:'#81775c',
  canvas:'#e2d4b8',auto:'#d8cdb8',enamel:'#ded5cb',sidewall:'#343432',tread:'#363534',
  optics:'#b7ab91','park-reflection':'#73877c','street-reflection':'#a1a5a9',
  'cross-reflection':'#98a19f',signs:null,bills:null,marks:null,mesh:null,shades:null,plates:null
};
function supplyPixel(texture,id){
  if(texture.image||typeof document==='undefined'||!document.createElementNS)return;
  try {
    const pixel=document.createElementNS('http://www.w3.org/1999/xhtml','canvas');
    pixel.width=pixel.height=1;
    const brush=pixel.getContext('2d');
    if(!brush)return;
    const color=id.endsWith('-n')?'#8080ff':fillColors[id];
    if(color!==null){
      brush.fillStyle=color||'#ffffff';brush.fillRect(0,0,1,1);
    }
    texture.userData.streetPixel=true;
    texture.image=pixel;
    texture.needsUpdate=true;
  }catch{ /* an unavailable canvas must not interrupt the world */ }
}
// Pivot local +Z toward world +X for yaw π/2. Matrices are 3x4 row-major.
function transform(mat,p){
  const [x,y,z]=p;
  return [
    x*mat[0]+y*mat[1]+z*mat[2]+mat[3],
    x*mat[4]+y*mat[5]+z*mat[6]+mat[7],
    x*mat[8]+y*mat[9]+z*mat[10]+mat[11]
  ];
}
function compound(a,x,y,z,yaw,pitch,roll,sx,sy,sz) {
  const C=Math.cos(yaw),S=Math.sin(yaw),c=Math.cos(pitch),s=Math.sin(pitch),q=Math.cos(roll),p=Math.sin(roll);
  const b=[
    (C*q+S*s*p)*sx,(-C*p+S*s*q)*sy,S*c*sz,x,
    c*p*sx,c*q*sy,-s*sz,y,
    (-S*q+C*s*p)*sx,(S*p+C*s*q)*sy,C*c*sz,z
  ];
  if(!a)return b;
  const m=new Array(12);
  for(let i=0;i<12;i+=4)for(let j=0;j<4;j++)
    m[i+j]=a[i]*b[j]+a[i+1]*b[4+j]+a[i+2]*b[8+j]+(j===3?a[i+3]:0);
  return m;
}
const previewUv=uvRect(0,0,1,1);
class Pack {
  constructor(name,type,shadow,far,mapped){
    this.name=name;this.type=type;this.shadow=shadow;this.far=far;
    this.capacity=0;this.verts=0;this.indices=0;
    this.liquid=type==='puddle'||type==='pond';
    this.hasUV=mapped||this.liquid;
    this.bright=false;
  }
  // Many tiny packs and a few very long facades. Grow only when needed;
  // no boxed JS-number arrays or per-triangle scene objects are retained.
  reserve(count){
    let size=this.capacity||32;
    while(size<count)size*=2;
    const grow=(old,ArrayType,n)=>{
      const dst=new ArrayType(n);
      if(old)dst.set(old);
      return dst;
    };
    this.pos=grow(this.pos,Float32Array,3*size);
    this.nor=grow(this.nor,Float32Array,3*size);
    this.col=grow(this.col,Float32Array,3*size);
    if(this.hasUV)this.uv=grow(this.uv,Float32Array,2*size);
    if(this.liquid)this.probe=grow(this.probe,Uint8Array,size);
    this.idx=grow(this.idx,size<65536?Uint16Array:Uint32Array,3*size);
    this.capacity=size;
  }
  write(points,normal,colors,uvs,shade) {
    const off=this.verts, n=points.length;
    this.verts+=n;
    if(this.verts>this.capacity)this.reserve(this.verts);
    const perVertex=Array.isArray(shade);
    for(let i=0;i<n;i++){
      const j=off+i,t=j*3,p=points[i],c=colors[i],s=perVertex?shade[i]:shade;
      this.pos[t]=p[0];this.pos[t+1]=p[1];this.pos[t+2]=p[2];
      this.nor[t]=normal[0];this.nor[t+1]=normal[1];this.nor[t+2]=normal[2];
      this.col[t]=c.r*s;this.col[t+1]=c.g*s;this.col[t+2]=c.b*s;
      if(s<0||this.col[t]>1||this.col[t+1]>1||this.col[t+2]>1)this.bright=true;
      if(this.uv){this.uv[j*2]=uvs[i][0];this.uv[j*2+1]=uvs[i][1];}
      if(this.probe)this.probe[j]=uvs[i][2]??0;
    }
    let k=this.indices;
    for(let j=1;j<n-1;j++){
      this.idx[k++]=off;this.idx[k++]=off+j;this.idx[k++]=off+j+1;
    }
    this.indices=k;
  }
  smoothSheets(){
    // UVs break at folded panels. Rather than welding them, share just the
    // normals across gentle bends, preserving hard edges and inset seams.
    const groups=new Map(),key=n=>Math.round(n*1e4),v=this.pos.subarray(0,this.verts*3),normal=this.nor;
    for(let i=0;i<v.length;i+=3){
      const label=key(v[i])+','+key(v[i+1])+','+key(v[i+2]);
      let a=groups.get(label);
      if(!a){a=[];groups.set(label,a);}
      a.push(i);
    }
    const original=normal.slice(0,this.verts*3);
    for(const a of groups.values()){
      if(a.length<2)continue;
      for(const i of a){
        let x=0,y=0,z=0;
        for(const j of a){
          const d=original[i]*original[j]+original[i+1]*original[j+1]+original[i+2]*original[j+2];
          if(d>.685){x+=original[j];y+=original[j+1];z+=original[j+2];}
        }
        const w=1/(Math.sqrt(x*x+y*y+z*z)||1);
        normal[i]=x*w;normal[i+1]=y*w;normal[i+2]=z*w;
      }
    }
  }
  bake(T,mat) {
    const geo=new T.BufferGeometry();
    if(['auto','enamel','tread','canvas','sidewall'].includes(this.type))this.smoothSheets();
    // Keep world positions and tiled UVs at full precision. Normalized
    // short channels save bandwidth without visibly quantising dark paint.
    // Bright path accents legitimately exceed linear 1.0; do not clip them.
    const normalized=(ArrayType,input,scale)=>{
      const out=new ArrayType(this.verts*3);
      for(let i=0;i<out.length;i++)out[i]=Math.round(input[i]*scale);
      return new T.BufferAttribute(out,3,true);
    };
    const exact=(ar,n)=>new T.BufferAttribute(ar.slice(0,n*this.verts),n);
    geo.setAttribute('position',exact(this.pos,3));
    geo.setAttribute('normal',normalized(Int16Array,this.nor,32767));
    geo.setAttribute('color',this.bright?exact(this.col,3):normalized(Uint16Array,this.col,65535));
    if(this.uv)geo.setAttribute('uv',exact(this.uv,2));
    if(this.probe)geo.setAttribute('probeIndex',exact(this.probe,1));
    geo.setIndex(new T.BufferAttribute(this.idx.slice(0,this.indices),1));
    this.pos=this.nor=this.col=this.uv=this.probe=this.idx=null;
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    const mesh=new T.Mesh(geo,mat);
    mesh.name='Улица • '+this.name;
    mesh.castShadow=this.shadow;
    mesh.receiveShadow=!mat.transparent && !mat.isMeshBasicMaterial;
    mesh.matrixAutoUpdate=false;mesh.updateMatrix();
    return mesh;
  }
}
export class Forge {
  constructor(ctx){
    this.ctx=ctx;
    this.T=ctx.THREE;
    this.root=new this.T.Group(); this.root.name='Тихий район • улицы и парк';
    this.zone='street';this.far=0;this.shadow=false;
    this.frame=null;this.packs=new Map();this.colors=new Map();
    this.mats=new Map();this.images=new Map();
    this.bound=(a,b,c,d,extras)=>ctx.colliders.push({minX:a,maxX:b,minZ:c,maxZ:d,enabled:true,...extras});
    this.veg=o=>(ctx.vegetation??=[]).push(o);
    this.area=(x,z,w,d,extras)=>this.bound(x-w*.5,x+w*.5,z-d*.5,z+d*.5,extras);
  }
  section(zone,action,shadow=false,far=0){
    const prev=[this.zone,this.shadow,this.far];
    this.zone=zone;this.shadow=shadow;this.far=far;
    action();
    [this.zone,this.shadow,this.far]=prev;
  }
  cast(s,fn){const old=this.shadow;this.shadow=s;fn();this.shadow=old;}
  // Remap a material and offset its seamless grain on one object only.
  finishAs(changes,fn){
    const old=this.changes;
    this.changes=changes;
    try {fn()}finally {this.changes=old;}
  }
  at(x,y,z,yaw,fn,pitch=0,roll=0,sx=1,sy=1,sz=1){
    const a=this.frame;
    this.frame=compound(a,x,y,z,yaw,pitch,roll,sx,sy,sz);
    fn();
    this.frame=a;
  }
  point(x,y,z){return this.frame?transform(this.frame,[x,y,z]):[x,y,z]}
  ivy(x,y,z,width,height,dx,dz,density=1) {
    let p=this.point(x,y,z),q=this.point(x+dx,y,z+dz);
    this.veg({type:'ivy',x:p[0],y:p[1],z:p[2],width,height,dx:q[0]-p[0],dz:q[2]-p[2],density});
  }
  grass(x,y,z,width,depth,height,density=1){
    const p=this.point(x,y,z);
    this.veg({type:'grass',x:p[0],y:p[1],z:p[2],width,depth,height,density});
  }
  color(v){
    if(!this.colors.has(v))this.colors.set(v,new this.T.Color(v));
    return this.colors.get(v);
  }
  texture(id,normal=false) {
    if(this.images.has(id))return this.images.get(id);
    const T=this.T;
    let map;
    if(typeof document!=='undefined' && document.createElementNS){
      map=new T.TextureLoader(this.ctx.loading).load(new URL('./surfaces/'+id+'.webp',import.meta.url).href,
        loaded=>{
          if(!loaded?.userData?.streetPixel)return;
          // A 1×1 WebGL2 backing store may be immutable. Dispose only that
          // temporary allocation before uploading the late full-size image.
          delete loaded.userData.streetPixel;
          loaded.dispose();loaded.needsUpdate=true;
          if(fillColors[id]===null)this.ctx.air?.refreshShadows?.();
          this.ctx.invalidate?.();
        },undefined,()=>console.warn('Missing street texture: '+id));
    }else map=new T.Texture();
    map.name='District / '+id;
    if(!normal)map.colorSpace=T.SRGBColorSpace;
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.anisotropy=filtering(id,this.ctx.quality);
    this.images.set(id,map);
    return map;
  }
  material(type){
    if(this.mats.has(type))return this.mats.get(type);
    const T=this.T;
    const def=defs[type]||{};
    const opts={color:0xffffff,vertexColors:true};
    if(def.map)opts.map=this.texture(def.map);
    if(def.double)opts.side=T.DoubleSide;
    if(def.mask){opts.transparent=true;opts.depthWrite=false;opts.opacity=def.opacity??1;}
    if(def.cutout)opts.alphaTest=def.cutout;
    if(def.bias){opts.polygonOffset=true;opts.polygonOffsetFactor=def.bias;opts.polygonOffsetUnits=-1;}
    let mat;
    if(def.unlit)mat=new T.MeshBasicMaterial(opts);
    else if(def.rough!==undefined || def.normal!==undefined) {
      opts.roughness=def.rough??.96;
      opts.metalness=def.met||0;
      if(def.normal) {
        opts.normalMap=this.texture(def.relief||def.map+'-n',true);
        opts.normalScale=new T.Vector2(def.normal,def.normal);
      }
      mat=new T.MeshStandardMaterial(opts);
    }else mat=new T.MeshLambertMaterial(opts);
    mat.name='District / '+type;mat.forceSinglePass=true;
    this.mats.set(type,mat);return mat;
  }
  getPack(type) {
    const useShadow=this.shadow&&!defs[type]?.mask;
    const key=this.zone+'.'+type+(useShadow?' [S]':'')+(this.far?' '+this.far+'m':'');
    if(!this.packs.has(key)){
      const mapped=!!(defs[type]?.map||this.mats.get(type)?.map);
      this.packs.set(key,new Pack(key,type,useShadow,this.far,mapped));
    }
    return this.packs.get(key);
  }
  face(type,col,points,uvs=null,shade=1){
    if(points.length<3)return;
    const replacement=this.changes?.[type];
    if(replacement)type=replacement[0];
    const def=defs[type]||{};
    const local=plane(points[0],points[1],points[2]);
    if(!uvs) {
      if(def.map){
        const x=Math.abs(local[0]),y=Math.abs(local[1]),z=Math.abs(local[2]);
        const du=def.u||1,dv=def.v||1;
        if(y>x&&y>z)uvs=points.map(p=>[p[0]/du,-p[2]/dv]);
        else if(x>z)uvs=points.map(p=>[-Math.sign(local[0])*p[2]/du,p[1]/dv]);
        else uvs=points.map(p=>[Math.sign(local[2])*p[0]/du,p[1]/dv]);
        if(replacement)for(const uv of uvs){uv[0]+=replacement[1];uv[1]+=replacement[2];}
      }else uvs=points.length<=4?previewUv:points.map(()=>[0,0]);
    }
    const p=this.frame?points.map(v=>transform(this.frame,v)):points;
    const n=this.frame?plane(p[0],p[1],p[2]):local;
    if(n[0]===0&&n[1]===0&&n[2]===0)return;
    const colors=Array.isArray(col)?col.map(c=>this.color(c)):Array(p.length).fill(this.color(col));
    this.getPack(type).write(p,n,colors,uvs,shade);
  }
  // Facing local +Z. Positive Y always points skyward.
  pane(m,c,x,y,z,w,h,uvs=null,shade=1){
    const l=x-w*.5,r=x+w*.5,a=y-h*.5,b=y+h*.5;
    this.face(m,c,[[l,a,z],[r,a,z],[r,b,z],[l,b,z]],uvs,shade);
  }
  floor(m,c,x,y,z,w,d,uvs=null,shade=1){
    const l=x-w*.5,r=x+w*.5,a=z+d*.5,b=z-d*.5;
    this.face(m,c,[[l,y,a],[r,y,a],[r,y,b],[l,y,b]],uvs,shade);
  }
  box(m,c,x,y,z,w,h,d,flags=63){
    const l=x-w*.5,r=x+w*.5,a=y-h*.5,b=y+h*.5,f=z+d*.5,k=z-d*.5;
    if(flags&1)this.face(m,c,[[l,a,f],[r,a,f],[r,b,f],[l,b,f]]);
    if(flags&2)this.face(m,c,[[r,a,k],[l,a,k],[l,b,k],[r,b,k]]);
    if(flags&4)this.face(m,c,[[r,a,f],[r,a,k],[r,b,k],[r,b,f]],null,.985);
    if(flags&8)this.face(m,c,[[l,a,k],[l,a,f],[l,b,f],[l,b,k]],null,.97);
    if(flags&16)this.face(m,c,[[l,b,f],[r,b,f],[r,b,k],[l,b,k]]);
    if(flags&32)this.face(m,c,[[l,a,k],[r,a,k],[r,a,f],[l,a,f]],null,.67);
  }
  beam(m,c,a,b,w,h=w,cap=true){
    const [u,v]=ortho(a,b);
    const d=scale(u,w*.5),e=scale(v,h*.5);
    const p=[add(d,e),sub(e,d),scale(add(d,e),-1),sub(d,e)];
    const A=p.map(l=>add(a,l)),B=p.map(l=>add(b,l));
    for(let i=0;i<4;i++){const j=(i+1)%4;this.face(m,c,[A[i],A[j],B[j],B[i]])}
    if(cap){this.face(m,c,B);this.face(m,c,A.reverse())}
  }
  tube(m,c,a,b,r0,r1=r0,n=8,cap=true,phase=0){
    const [u,v]=ortho(a,b);
    const A=[],B=[];
    for(let i=0;i<n;i++){
      const t=phase+i*TAU/n;
      const p=add(scale(u,Math.cos(t)),scale(v,Math.sin(t)));
      A.push(add(a,scale(p,r0)));B.push(add(b,scale(p,r1)));
    }
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      this.face(m,c,r1<=0?[A[i],A[j],B[j]]:[A[i],A[j],B[j],B[i]]);
    }
    if(cap) {
      if(r1>0)this.face(m,c,B);
      if(r0>0)this.face(m,c,A.reverse());
    }
  }
  oval(m,c,x,y,z,rx,ry,rz,n=8,h=6){
    let prev=null;
    for(let j=0;j<=h;j++){
      const a=PI*(j/h-.5),r=Math.cos(a),line=[];
      for(let i=0;i<n;i++){const t=TAU*i/n;line.push([x+r*Math.cos(t)*rx,y+Math.sin(a)*ry,z-r*Math.sin(t)*rz]);}
      if(prev)for(let i=0;i<n;i++){
        const k=(i+1)%n;
        if(j===1)this.face(m,c,[prev[i],line[k],line[i]]);
        else if(j===h)this.face(m,c,[prev[i],prev[k],line[k]]);
        else this.face(m,c,[prev[i],prev[k],line[k],line[i]]);
      }
      prev=line;
    }
  }
  decal(i,x,y,z,w,d,shade=1){this.floor('shadow',0x090d0d,x,y,z,w,d,tile(i,2),shade)}
  // Finalise transparent decals after all solid geometry has depth-tested.
  finish(){
    const T=this.T, lod=[];
    const stats={draws:0,triangles:0,vertices:0,images:0};
    for(const p of this.packs.values()){
      if(!p.indices)continue;
      stats.draws++;stats.triangles+=p.indices/3;stats.vertices+=p.verts;
      const mat=this.material(p.type),obj=p.bake(T,mat);
      obj.userData.street=true;
      if(mat.transparent)obj.renderOrder=p.type==='shadow'?1:2;
      if(p.far)lod.push({obj,far:p.far,bb:obj.geometry.boundingBox});
      this.root.add(obj);
    }
    stats.images=this.images.size;
    this.packs.clear();this.colors.clear();
    const visibility=streetVisibility(this.ctx,this.root,lod);
    if(visibility){
      let first=true;
      this.root.repairAssets=()=>{
        // Only allocate fallback pixels for unresolved WebGL images, after
        // the shared load queue's regular wait. Software handles its own.
        first=false;
        let count=0;
        for(const [id,image] of this.images)if(!image.image){
          supplyPixel(image,id);
          if(image.userData.streetPixel)count++;
        }
        return count;
      };
      this.root.reflectionVisibility=visibility;
      this.root.visibility=()=>{
        if(first)this.root.repairAssets();
        visibility();
      };
    }
    const lodUpdate=()=>{
      if(!this.ctx.camera)return;
      const k=this.ctx.quality==='low'?.62:this.ctx.quality==='medium'?.81:1;
      for(const {obj,far,bb} of lod)obj.visible=bb.distanceToPoint(this.ctx.camera.position)<k*far;
    };
    (this.ctx.updates??=[]).push(lodUpdate);
    (this.ctx.onQuality??=[]).push(q=>{
      for(const [id,image] of this.images){
        const n=filtering(id,q);
        if(image.anisotropy!==n){image.anisotropy=n;image.needsUpdate=true}
      }
    });
    this.ctx.streetStats=stats;
    this.ctx.scene.add(this.root);
    return this.root;
  }
}
