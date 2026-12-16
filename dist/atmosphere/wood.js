import {random, clamp, TAU, mix} from './math.js';
import {indexBin} from './visibility.js';
import {requestPaint} from './atlas.js';

function configure(texture,T,renderer){
  texture.name='Кора · лишайник';texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.anisotropy=Math.min(4,renderer?.capabilities?.getMaxAnisotropy?.()||1);
  return texture;
}

// Small canvas fallback when local WebP decoding is unavailable.
function barkTexture(T){
  const c=typeof document!=='undefined'?document.createElement('canvas'):null;
  if(!c)return null;
  c.width=256;c.height=512;
  const g=c.getContext('2d',{alpha:false});
  if(!g||typeof g.bezierCurveTo!=='function')return null;
  const r=random(0xffed56), a=(lo,hi)=>lo+(hi-lo)*r();
  g.fillStyle='#81715c'; g.fillRect(0,0,256,512);
  for(let i=0;i<910;i++){
    let x=a(0,256), y=a(-96,544), h=a(8,157);
    const mid=x+a(-8,8),ex=x+a(-6,6);
    const light=r()>.62;
    g.strokeStyle=light?'rgba(234,218,156,'+a(.02,.24)+')':'rgba(24,22,18,'+a(.05,.46)+')';
    g.lineWidth=a(.38,3.8);
    for(const dy of [-512,0,512]){
      g.beginPath();g.moveTo(x,y+dy);
      g.bezierCurveTo(mid,y+h*.32+dy,mid,y+h*.58+dy,ex,y+h+dy);
      g.stroke();
    }
  }
  for(let j=0;j<147;j++){
    const x=r()*256,y=r()*512,sz=a(3,14);
    for(let i=0;i<17;i++){
      const gray=r()<.5;
      g.fillStyle=gray?'rgba(212,202,164,.16)':'rgba(88,113,55,.23)';
      g.beginPath();g.ellipse(x+a(-sz,sz),y+a(-sz,sz),a(.5,3),a(.4,3.8),r(),0,TAU);g.fill();
    }
  }
  return configure(new T.CanvasTexture(c),T);
}

export function loadBark(ctx){
  const {THREE:T,renderer,loading}=ctx;
  const limit=renderer?.capabilities?.maxTextureSize||2048;
  function recreate(){
    try{
      const texture=barkTexture(T);
      if(texture)return texture;
    }catch{/* No canvas backing store. */}
    const data=new Uint8Array([119,104,92,255]);
    const texture=new T.DataTexture(data,1,1,T.RGBAFormat);
    texture.needsUpdate=true;
    return texture;
  }
  if(typeof document==='undefined')return null;
  if(!loading||limit<768||!T.TextureLoader)return configure(recreate(),T,renderer);
  const url=new URL('./bark.webp',import.meta.url);
  return configure(requestPaint(ctx,url,recreate),T,renderer);
}

// A tapered, slightly twisted sweep. Ring directions are transported to the
// next segment to avoid visible steps at every fork and every bend.
export function woodPainter(T,parent,view,texture){
  const material=new T.MeshLambertMaterial({
    map:texture||null,vertexColors:true,side:T.DoubleSide
  });
  if(view&&texture){
    // Reuse the original bark relief baked into albedo; no second image
    // request or mobile texture allocation. Small colour gradients become
    // visible on curved trunks at player height, not noisy at a distance.
    material.bumpMap=texture;
    material.bumpScale=.046;
  }
  const pts=[],nrm=[],uv=[],rgb=[],indicesByDetail=[[],[],[]],levels=[];
  const bins=view?new Map():null;
  const tmp=new T.Vector3(), tangent=new T.Vector3(), right=new T.Vector3();
  const up=new T.Vector3(), radial=new T.Vector3();
  let geometry;
  function branch(path,segments=6,brightness=1,rough=.052,level=0) {
    if(path.length<2)return;
    const base=pts.length/3, ring=segments+1;
    let length=0;
    const p0=path[0];
    const indices=view?indexBin(bins,p0[0],p0[2],level):indicesByDetail[level];
    const phase=(p0[0]*2.05+p0[2]*1.3+p0[1]*.83)%TAU;
    // Exactly one turn prevents a seam. The vertical scale follows the
    // trunk circumference; offsetting the origin avoids repeated knots.
    const repeats=clamp(.131/Math.max(.052,p0[3]),.38,1.66);
    for(let n=0;n<path.length;n++){
      const p=path[n],prev=path[Math.max(0,n-1)],next=path[Math.min(path.length-1,n+1)];
      tangent.set(next[0]-prev[0],next[1]-prev[1],next[2]-prev[2]).normalize();
      if(n===0){
        tmp.set(Math.abs(tangent.x)>.84?0:1,0,Math.abs(tangent.x)>.84?1:0);
        right.crossVectors(tangent,tmp).normalize();
      }else{
        right.addScaledVector(tangent,-right.dot(tangent)).normalize();
        length+=Math.hypot(p[0]-prev[0],p[1]-prev[1],p[2]-prev[2]);
      }
      up.crossVectors(tangent,right).normalize();
      const incline=clamp((next[3]-prev[3])/Math.max(.011,
        Math.hypot(next[0]-prev[0],next[1]-prev[1],next[2]-prev[2])),-1.27,1.27);
      const nScale=1/Math.hypot(1,incline);
      for(let j=0;j<=segments;j++){
        const th=TAU*j/segments;
        radial.copy(right).multiplyScalar(Math.cos(th)).addScaledVector(up,Math.sin(th));
        const grain=Math.cos(th*4+phase+n*.16)*.57+Math.sin(th*7-phase)*.43;
        const rr=p[3]*(1+grain*rough);
        pts.push(p[0]+radial.x*rr,p[1]+radial.y*rr,p[2]+radial.z*rr);
        const ridge=.21*rough*Math.sin(th*4+phase+n*.16);
        const rx=radial.x-incline*tangent.x+ridge*right.x,
          ry=radial.y-incline*tangent.y+ridge*right.y,
          rz=radial.z-incline*tangent.z+ridge*right.z;
        nrm.push(rx*nScale,ry*nScale,rz*nScale);
        const lum=brightness*(1+.14*grain)*mix(.65,1,clamp(n*.56));
        const damp=clamp(1.05-p[1])*clamp(.58+.42*grain-.26*radial.z);
        if(texture)rgb.push(lum*(1-.28*damp),lum*(1+.14*damp),lum*(.95-.34*damp));
        else rgb.push(lum*.185,lum*.15,lum*.1);
        uv.push(j/segments+phase/TAU,length*repeats+phase*.47);
        if(n>0&&j<segments) {
          const i=base+(n-1)*ring+j;
          indices.push(i,i+1,i+ring,i+ring,i+1,i+ring+1);
        }
      }
    }
  }
  function finish() {
    if(!pts.length)return;
    geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(pts,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(nrm,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    if(!view){
      // The Canvas backend has its own spatial bins, but can still avoid
      // rasterising the small rootlets and ivy twigs on lower profiles.
      // Keep tier boundaries as complete branches so changing a preset
      // never rebuilds geometry or changes the ecology or colliders.
      const Index=pts.length/3>=65535?Uint32Array:Uint16Array;
      const all=new Index(indicesByDetail.reduce((n,part)=>n+part.length,0));
      let offset=0;
      for(const part of indicesByDetail){
        all.set(part,offset);offset+=part.length;levels.push(offset);part.length=0;
      }
      geometry.setIndex(new T.BufferAttribute(all,1));
    }
    geometry.computeBoundingSphere();
    const mesh=new T.Mesh(geometry,material);
    mesh.name='Стволы и ветви';
    mesh.matrixAutoUpdate=false;
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.raycast=()=>{};
    if(view)view.bind(mesh,bins,'wood');
    parent.add(mesh);
    pts.length=nrm.length=rgb.length=uv.length=0;
  }
  function setQuality(q){
    if(geometry&&!view)geometry.setDrawRange(0,levels[q==='high'?2:q==='medium'?1:0]);
  }
  function dispose() {
    geometry?.dispose();
    texture?.dispose();
    material.dispose();
  }
  return {branch,finish,setQuality,dispose,get triangles(){return geometry?geometry.index.count/3:0;}};
}
