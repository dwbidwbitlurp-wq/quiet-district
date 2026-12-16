import {SOLID_BLOCKS as OCCLUDERS} from '../street/layout.js';

// Four draw calls for the entire landscape on WebGL: crowns, two grass
// regions and the woody branches. Only a short index stream changes when a
// cell enters view. The software renderer owns its own independent bins.
const CELL=7.5;
export function indexBin(bins,x,z,level=0){
  const key=Math.floor(x/CELL+.5)*8192+Math.floor(z/CELL+.5);
  let parts=bins.get(key);
  if(!parts){parts=[[],[],[]];bins.set(key,parts);}
  return parts[level];
}

// Project the *entire* eight-corner cell onto a plane inside a wall.
// Reject it only when the projected interval fits within the solid. Margin
// includes wind displacement and the movement before the next visibility pass.
function behind(cut,a,b,y,a0,a1,b0,b1,top,lo,hi,height){
  const p=(cut-a)/(a0-a),q=(cut-a)/(a1-a);
  const u=b0-b,v=b1-b;
  if(b+Math.min(p*u,q*u)<=lo+.77||b+Math.max(p*v,q*v)>=hi-.77)return false;
  const dy=top-y;
  return y+Math.max(p*dy,q*dy)<height-.57;
}
function hidden(x,y,z,c){
  for(const [a,b,d,e,h] of OCCLUDERS){
    if(x<a-.59&&c.x0>a+.18&&behind(a,x,z,y,c.x0,c.x1,c.z0,c.z1,c.y1,d,e,h))return true;
    if(x>b+.59&&c.x1<b-.18&&behind(b,x,z,y,c.x0,c.x1,c.z0,c.z1,c.y1,d,e,h))return true;
    if(z<d-.59&&c.z0>d+.18&&behind(d,z,x,y,c.z0,c.z1,c.x0,c.x1,c.y1,a,b,h))return true;
    if(z>e+.59&&c.z1<e-.18&&behind(e,z,x,y,c.z0,c.z1,c.x0,c.x1,c.y1,a,b,h))return true;
  }
  return false;
}
function outside(planes,c,margin){
  for(const p of planes){
    const n=p.normal;
    const dot=n.x*(n.x>0?c.x1:c.x0)+n.y*(n.y>0?c.y1:c.y0)+n.z*(n.z>0?c.z1:c.z0);
    if(dot+p.constant< -margin)return true;
  }
  return false;
}
function boxFor(indices,xyz) {
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,z0=Infinity,z1=-Infinity;
  for(let i=0;i<indices.length;i++){
    const k=indices[i]*3,x=xyz[k],y=xyz[k+1],z=xyz[k+2];
    if(x<x0)x0=x;if(x>x1)x1=x;
    if(y<y0)y0=y;if(y>y1)y1=y;
    if(z<z0)z0=z;if(z>z1)z1=z;
  }
  return {x0,x1,y0,y1,z0,z1};
}

export function createPlantView(ctx) {
  if(ctx.software||!ctx.renderer?.isWebGLRenderer||!ctx.camera?.isPerspectiveCamera)return null;
  const T=ctx.THREE, camera=ctx.camera;
  const batches=[];
  const frustum=new T.Frustum(),matrix=new T.Matrix4(),rotation=new T.Quaternion();
  const eye=new T.Vector3(Infinity,Infinity,Infinity);
  let previousShadow=false,quality=2,revision=0,zoomX=0,zoomY=0;
  function bind(mesh,bins,kind){
    const g=mesh.geometry,xyz=g.attributes.position.array;
    const Index=xyz.length/3>=65535?Uint32Array:Uint16Array;
    let length=0;
    for(const parts of bins.values())for(const part of parts)length+=part.length;
    const source=new Index(length),cells=[];
    let start=0;
    for(const parts of bins.values()){
      const levels=[];
      let end=start;
      for(const part of parts){
        source.set(part,end);end+=part.length;
        levels.push(source.subarray(start,end));
      }
      if(end>start)cells.push({...boxFor(levels[2],xyz),levels,level:2});
      start=end;
    }
    bins.clear();
    const attr=new T.BufferAttribute(source.slice(),1);
    attr.setUsage(T.DynamicDrawUsage);
    g.setIndex(attr);
    g.setDrawRange(0,length);
    // The full bounding sphere would retain every district behind the camera.
    // The finer tests below replace Three's one-sphere test for this mesh.
    mesh.frustumCulled=false;
    batches.push({mesh,cells,kind,attr});
  }
  function setQuality(q){
    quality=q==='high'?2:q==='medium'?1:0;
    eye.set(Infinity,Infinity,Infinity);
  }
  function desired(c,kind,shadow){
    if(shadow&&kind!=='grass')return 2;
    const dx=Math.max(c.x0-eye.x,0,eye.x-c.x1);
    const dz=Math.max(c.z0-eye.z,0,eye.z-c.z1);
    const distance=Math.sqrt(dx*dx+dz*dz);
    const limit=kind==='grass'?(quality===0?36:quality===1?52:69):(quality===0?87:108);
    if(distance>limit)return -1;
    if(outside(frustum.planes,c,1.62+distance*.062))return -1;
    if(hidden(eye.x,eye.y,eye.z,c))return -1;
    if(kind==='wood'){
      const fine=quality===0?4.7:quality===1?11:16;
      return distance<fine?2:distance<fine*2.7?1:0;
    }
    if(kind==='grass')
      return distance>39?0:distance>23?Math.min(1,quality):quality;
    return distance>49?0:distance>28?Math.min(1,quality):quality;
  }
  function upload(batch,shadow){
    const {mesh,cells,kind,attr}=batch;
    let dirty=false;
    for(const c of cells){
      const level=desired(c,kind,shadow);
      if(c.level!==level){
        if((c.level<0?0:c.levels[c.level].length)!==(level<0?0:c.levels[level].length))dirty=true;
        c.level=level;
      }
    }
    if(!dirty)return;
    let at=0;
    for(const c of cells)if(c.level>=0){
      const indices=c.levels[c.level];
      attr.array.set(indices,at);at+=indices.length;
    }
    mesh.visible=at>0;
    mesh.geometry.setDrawRange(0,at);
    if(at>0){
      attr.clearUpdateRanges();attr.addUpdateRange(0,at);attr.needsUpdate=true;
    }
  }
  function update(pos,shadow=false) {
    const p=camera.projectionMatrix.elements;
    if(shadow===previousShadow&&zoomX===p[0]&&zoomY===p[5]&&
       eye.distanceToSquared(pos)<.16&&Math.abs(rotation.dot(camera.quaternion))>.99978)return;
    zoomX=p[0];zoomY=p[5];previousShadow=shadow;
    eye.copy(pos);rotation.copy(camera.quaternion);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const group of batches)upload(group,shadow);
    revision++;
  }
  function nearCamera(x,y,z,size) {
    // Keep an extra metre for walks between blade-buffer refreshes.
    const margin=1.09+size*1.41;
    for(const p of frustum.planes){
      const n=p.normal;
      if(x*n.x+y*n.y+z*n.z+p.constant < -margin)return false;
    }
    return true;
  }
  return {bind,setQuality,update,nearCamera,get revision(){return revision;}};
}
