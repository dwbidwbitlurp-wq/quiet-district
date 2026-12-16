/*
 * Exterior meshes are merged by finish, so a single long ironwork batch
 * might contain the backs of eleven cars. Bound short contiguous spans once.
 * At draw time, trim only the hidden prefix and suffix: no index uploads, no
 * extra draws and no reordering of alpha layers. The canvas renderer has its
 * own finer tile hierarchy and always sees the unchanged geometry.
 */
import {SOLID_BLOCKS} from './layout.js';
const STRIDE=96*3;
function spans(T,g){
  const indices=g.index.array,xyz=g.attributes.position.array;
  const point=new T.Vector3(),out=[];
  for(let start=0;start<indices.length;start+=STRIDE){
    const box=new T.Box3(),end=Math.min(indices.length,start+STRIDE);
    for(let i=start;i<end;i++)box.expandByPoint(point.fromArray(xyz,indices[i]*3));
    out.push(box.expandByScalar(.035));
  }
  return out;
}

// Project all eight corners onto a single interior wall. The two endpoints
// along the wall normal bound the entire perspective interval. A partial
// overlap is not enough to cull a span; the base and roof must hide it too.
function covered(wall,eye,u,y,near,far,u0,u1,y0,y1,left,right,height){
  const a=(wall-eye)/(near-eye),b=(wall-eye)/(far-eye);
  const x0=u0-u,x1=u1-u;
  if(u+Math.min(a*x0,b*x0)<left||u+Math.max(a*x1,b*x1)>right)return false;
  const low=y0-y,high=y1-y;
  return y+Math.min(a*low,b*low)>.006 && y+Math.max(a*high,b*high)<height;
}
function occluded(eye,box){
  const {x,y,z}=eye,p=box.min,q=box.max;
  for(let i=0;i<SOLID_BLOCKS.length;i++){
    const wall=SOLID_BLOCKS[i],a=wall[0],b=wall[1],d=wall[2],e=wall[3],h=wall[4];
    if(x<a&&p.x>a&&covered(a,x,z,y,p.x,q.x,p.z,q.z,p.y,q.y,d,e,h))return true;
    if(x>b&&q.x<b&&covered(b,x,z,y,p.x,q.x,p.z,q.z,p.y,q.y,d,e,h))return true;
    if(z<d&&p.z>d&&covered(d,z,x,y,p.z,q.z,p.x,q.x,p.y,q.y,a,b,h))return true;
    if(z>e&&q.z<e&&covered(e,z,x,y,p.z,q.z,p.x,q.x,p.y,q.y,a,b,h))return true;
  }
  return false;
}

export function streetVisibility(ctx,root,lod=[]){
  const {THREE:T,camera,renderer}=ctx;
  if(ctx.software||!renderer?.isWebGLRenderer||!camera?.isPerspectiveCamera)return;
  const limits=new Map(lod.map(v=>[v.obj,v.far]));
  const jobs=root.children.map(mesh=>{
    const g=mesh.geometry;
    return {mesh,g,limit:limits.get(mesh)||0,parts:spans(T,g)};
  });
  const matrix=new T.Matrix4(),frustum=new T.Frustum(),eye=new T.Vector3();
  const outside=box=>!frustum.intersectsBox(box)||occluded(eye,box);
  return function visibility(view=camera){
    // The final camera can differ from the walker's pose in the photo lens
    // and the encounter. Do not rely on a simulation tick for this pass.
    view.updateMatrixWorld();
    eye.setFromMatrixPosition(view.matrixWorld);
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
    // The small reflected image resolves shorter detail ranges than the main eye.
    const q=view!==camera ? .54 : ctx.quality==='low'?.62:ctx.quality==='medium'?.81:1;
    const sun=ctx.air?.sun;
    const shadow=sun?.castShadow&&(sun.shadow?.needsUpdate||sun.shadow?.autoUpdate||renderer.shadowMap?.needsUpdate);
    for(let j=0;j<jobs.length;j++){
      const {mesh,g,limit,parts}=jobs[j];
      // Retain every caster when the static sun map is populated or rebuilt,
      // including casters behind the eye which can shade the next street.
      if(shadow&&mesh.castShadow){
        mesh.visible=true;g.setDrawRange(0,g.index.count);continue;
      }
      if(limit&&g.boundingBox.distanceToPoint(eye)>=q*limit){
        mesh.visible=false;continue;
      }
      let start=0,end=parts.length;
      while(start<end&&outside(parts[start]))start++;
      if(start===end){mesh.visible=false;continue;}
      while(end>start+1&&outside(parts[end-1]))end--;
      mesh.visible=true;
      g.setDrawRange(start*STRIDE,Math.min(end*STRIDE,g.index.count)-start*STRIDE);
    }
  };
}
