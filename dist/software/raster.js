/*
 * Perspective-correct, scanline triangle rasterizer. Camera-space clipping
 * keeps doors, walls and terrain well behaved even centimetres from the eye.
 * Inverse depth doubles as the perspective interpolation divisor.
 */
import {visibleCells} from './scene.js';
import {TILE} from './surface.js';
import {resetCoverage,reduceCoverage,hiddenCell,hiddenFace} from './coverage.js';
const NEAR=1,FAR=2,LEFT=4,RIGHT=8,TOP=16,BOTTOM=32;
const clipView=new Float64Array(4*6), clipWorld=new Float64Array(4*8);
const round255=x=>x<0?0:x>255?255:x|0;

function project(p,i,f,near){
  const k=8*i,o=6*i, w=p.world, v=p.view,m=f.matrix;
  let x=w[k],z=w[k+2];
  let y=w[k+1];
  if(p.wind&&f.windActive) {
    const sw=p.wind[i],bend=f.wind[sw&1023]*((sw>>>10)&255);
    const press=sw>>>18;
    if(press&&f.brush){
      const dx=x-f.inv[12],dz=z-f.inv[14];
      const distance2=dx*dx+dz*dz;
      if(distance2<8){
        const initialY=y;
        const trail=f.brush;
        const along=Math.max(0,Math.min(1,(dx*trail.x+dz*trail.y)*trail.z));
        const u=dx-trail.x*along,v=dz-trail.y*along;
        const amount=1-2.29*(u*u+v*v);
        if(amount>0){
          const weight=amount*amount*(1-f.relax*along)*(press&255)/255;
          x+=(.93*u-.092*trail.x)*weight;
          z+=(.93*v-.092*trail.y)*weight;
          y-=Math.min(.31,.43*y)*weight;
        }
        const shoulder=press>>>8;
        if(shoulder&&distance2<2.42){
          const u=Math.max(0,(distance2-.24)/2.18);
          const contact=1-u*u*(3-2*u);
          const bend=Math.max(0,initialY-.67*f.inv[13]);
          y=Math.min(y,initialY-contact*bend*shoulder/63);
        }
      }
    }
    x+=bend;z-=bend*.37;
  }
  const vx=f.fx*(m[0]*x+m[4]*y+m[8]*z+m[12]);
  const vy=-f.fy*(m[1]*x+m[5]*y+m[9]*z+m[13]);
  const d=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
  const q=d>0?1/d:0;
  v[o]=f.hw+vx*q;v[o+1]=f.hh+vy*q;v[o+2]=q;
  v[o+3]=vx;v[o+4]=vy;v[o+5]=d;
  p.mask[i]=(d<near?NEAR:0)|(d>f.far?FAR:0)|(vx< -d*f.hw?LEFT:0)|
    (vx>d*f.hw?RIGHT:0)|(vy< -d*f.hh?TOP:0)|(vy>d*f.hh?BOTTOM:0);
  p.stamp[i]=f.stamp;
}

// A detached photograph may see just a handful of texels across a
// foreground leaf. Filter around texel centres, in premultiplied alpha:
// transparent padding in the cutout atlas must not make a dark halo.
function photoTexel(tex,tw,wm,hm,repeatS,repeatT,u,v) {
  const x=Math.floor(u),y=Math.floor(v),fx=u-x,fy=v-y;
  const x0=repeatS?x&wm:Math.max(0,Math.min(wm,x));
  const x1=repeatS?(x+1)&wm:Math.max(0,Math.min(wm,x+1));
  const y0=(repeatT?y&hm:Math.max(0,Math.min(hm,y)))*tw;
  const y1=(repeatT?(y+1)&hm:Math.max(0,Math.min(hm,y+1)))*tw;
  const a=tex[y0+x0],b=tex[y0+x1],c=tex[y1+x0],d=tex[y1+x1];
  if(a===b&&b===c&&c===d)return a;
  let p=(1-fx)*(1-fy),q=fx*(1-fy),s=(1-fx)*fy,t=fx*fy,alpha=255;
  if((a&b&c&d)>>>24!==255){
    p*=a>>>24;q*=b>>>24;s*=c>>>24;t*=d>>>24;
    alpha=p+q+s+t;
    if(alpha<.5)return 0;
    const gain=1/alpha;
    p*=gain;q*=gain;s*=gain;t*=gain;
  }
  const r=(a&255)*p+(b&255)*q+(c&255)*s+(d&255)*t;
  const g=(a>>>8&255)*p+(b>>>8&255)*q+(c>>>8&255)*s+(d>>>8&255)*t;
  const l=(a>>>16&255)*p+(b>>>16&255)*q+(c>>>16&255)*s+(d>>>16&255)*t;
  return (alpha+.5)<<24|(l+.5)<<16|(g+.5)<<8|(r+.5)|0;
}

// Keep filtering and its perspective step outside the moving renderer.
// A shutter can spend longer on fine detail than an interactive frame.
function photoSpan(s,i,end,q,u,v,r,g,b){
  const {f,mat,tex,tw,wm,hm,cut,kind,qx,ux,vx,rx,gx,bxg,flat,ar,ag,ab}=s;
  const {depth,pixels,role}=f,{bias,repeatS,repeatT,depthWrite,transparent}=mat;
  for(;i<end;i++,q+=qx,u+=ux,v+=vx,r+=rx,g+=gx,b+=bxg){
    const z=q*bias;
    if(z<=depth[i])continue;
    const div=1/q;
    const sample=photoTexel(tex,tw,wm,hm,repeatS,repeatT,u*div-.5,v*div-.5);
    const coverage=sample>>>24;
    if(coverage<cut)continue;
    let red=(sample&255)*(flat?ar:r*div);
    let green=(sample>>>8&255)*(flat?ag:g*div);
    let blue=(sample>>>16&255)*(flat?ab:b*div);
    if(transparent){
      const alpha=coverage*mat.alpha/255;
      if(alpha<.005)continue;
      const dst=pixels[i],weight=mat.additive?1:1-alpha;
      red=red*alpha+(dst&255)*weight;
      green=green*alpha+(dst>>>8&255)*weight;
      blue=blue*alpha+(dst>>>16&255)*weight;
    }
    if(depthWrite){depth[i]=z;role[i]=kind;}
    pixels[i]=0xff000000|(round255(blue)<<16)|(round255(green)<<8)|round255(red);
  }
}

function fragmentTriangle(f,mat,w,v,a,b,c,kind){
  const A=a*6,B=b*6,C=c*6;
  const ax=v[A],ay=v[A+1],bx=v[B],by=v[B+1],cx=v[C],cy=v[C+1];
  const abx=bx-ax,aby=by-ay,acx=cx-ax,acy=cy-ay;
  const area=abx*acy-acx*aby;
  if((mat.side===0&&area>=0)||(mat.side===1&&area<=0)||Math.abs(area)<f.minArea)return;
  // Sort just the edge endpoints. Varyings keep their original winding.
  let x0=ax,y0=ay,x1=bx,y1=by,x2=cx,y2=cy,t;
  if(y1<y0){t=y0;y0=y1;y1=t;t=x0;x0=x1;x1=t;}
  if(y2<y0){t=y0;y0=y2;y2=t;t=x0;x0=x2;x2=t;}
  if(y2<y1){t=y1;y1=y2;y2=t;t=x1;x1=x2;x2=t;}
  const width=f.width,start=Math.max(0,Math.ceil(y0-.5));
  const stop=Math.min(f.height,Math.ceil(y2-.5));
  if(start>=stop)return;
  const long=(x2-x0)/(y2-y0),short0=(x1-x0)/(y1-y0||1),short1=(x2-x1)/(y2-y1||1);
  const qa=v[A+2],qb=v[B+2],qc=v[C+2];
  if(f.ready&&hiddenFace(f,x0,x1,x2,start,stop-1,Math.max(qa,qb,qc))){f.occludedTris++;return;}
  const xB=acy/area,xC=-aby/area,yB=-acx/area,yC=abx/area;
  const qx=xB*(qb-qa)+xC*(qc-qa),qy=yB*(qb-qa)+yC*(qc-qa);
  const a8=a*8,b8=b*8,c8=c*8;
  const ar=w[a8+5],ag=w[a8+6],ab=w[a8+7];
  const br=w[b8+5],bg=w[b8+6],bb=w[b8+7];
  const cr=w[c8+5],cg=w[c8+6],cb=w[c8+7];
  const flat=ar===br&&ar===cr&&ag===bg&&ag===cg&&ab===bb&&ab===cb;
  const dbr=br*qb-ar*qa,dcr=cr*qc-ar*qa,dbg=bg*qb-ag*qa,dcg=cg*qc-ag*qa;
  const dbb=bb*qb-ab*qa,dcb=cb*qc-ab*qa;
  const rx=flat?0:xB*dbr+xC*dcr,ry=flat?0:yB*dbr+yC*dcr;
  const gx=flat?0:xB*dbg+xC*dcg,gy=flat?0:yB*dbg+yC*dcg;
  const bxg=flat?0:xB*dbb+xC*dcb,byg=flat?0:yB*dbb+yC*dcb;
  let tex=null,tw=0,th=0,wm=0,hm=0,detail=null;
  let uq=0,vq=0,ux=0,uy=0,vx=0,vy=0;
  let cut=mat.cutout;
  const pyramid=mat.texture;
  if(pyramid) {
    const au=w[a8+3],av=w[a8+4],bu=w[b8+3],bv=w[b8+4],cu=w[c8+3],cv=w[c8+4];
    const uvArea=(bu-au)*(cv-av)-(cu-au)*(bv-av);
    const density=Math.abs(uvArea/area)*pyramid[0].w*pyramid[0].h;
    let lod;
    if(kind===TILE.floor){
      // Narrow floorboards at a grazing angle cover many more texels in
      // depth than across. Use the long dimension, not just projected
      // area, to avoid a dotted moiré pattern through both window lights.
      const distance=3/(qa+qb+qc),eye=Math.max(.4,Math.abs(f.inv[13]-.14));
      lod=Math.floor(Math.log2(Math.max(1,density*(1+distance/eye)))*.5+.23);
    }else lod=density>2?Math.floor(Math.log2(density)*.5+f.mipBias):0;
    lod=Math.min(pyramid.length-1,Math.max(0,lod));
    const level=pyramid[lod];
    if(cut>0)cut=Math.max(34,cut-lod*5);
    tex=level.data;tw=level.w;th=level.h;wm=level.wm;hm=level.hm;
    uq=au*tw*qa;vq=av*th*qa;
    const dbu=bu*tw*qb-uq,dcu=cu*tw*qc-uq;
    const dbv=bv*th*qb-vq,dcv=cv*th*qc-vq;
    ux=xB*dbu+xC*dcu;uy=yB*dbu+yC*dcu;
    vx=xB*dbv+xC*dcv;vy=yB*dbv+yC*dcv;
    if(f.still&&lod===0&&density<1)
      detail={f,mat,tex,tw,wm,hm,cut,kind,qx,ux,vx,rx,gx,bxg,flat,ar,ag,ab};
  }
  const depth=f.depth,color=f.pixels,role=f.role;
  const bias=mat.bias,trans=mat.transparent,write=mat.depthWrite,opacity=mat.alpha;
  const repeatS=mat.repeatS,repeatT=mat.repeatT;
  const solidColor=flat&&!tex&&!trans;
  const packed=0xff000000|(round255(255*ab)<<16)|(round255(255*ag)<<8)|round255(255*ar);
  f.drawn++;
  for(let y=start;y<stop;y++){
    const py=y+.5;
    let l=x0+long*(py-y0),r=py<y1?x0+short0*(py-y0):x1+short1*(py-y1);
    if(l>r){t=l;l=r;r=t;}
    const from=Math.max(0,Math.ceil(l-.5)),to=Math.min(width,Math.ceil(r-.5));
    if(to<=from)continue;
    const dx=from+.5-ax,dy=py-ay;
    let q=qa+qx*dx+qy*dy;
    const end=y*width+to;
    let i=y*width+from;
    if(solidColor){
      for(;i<end;i++,q+=qx){
        const z=q*bias;
        if(z<=depth[i])continue;
        depth[i]=z;color[i]=packed;role[i]=kind;
      }
      continue;
    }
    let u=uq+ux*dx+uy*dy,tv=vq+vx*dx+vy*dy;
    let red=ar*qa+rx*dx+ry*dy,green=ag*qa+gx*dx+gy*dy,blue=ab*qa+bxg*dx+byg*dy;
    if(detail){
      photoSpan(detail,i,end,q,u,tv,red,green,blue);
      continue;
    }
    for(;i<end;i++,q+=qx,u+=ux,tv+=vx,red+=rx,green+=gx,blue+=bxg) {
      const z=q*bias;
      if(z<=depth[i])continue;
      const div=1/q;
      let rr=255,gg=255,bl=255,alpha=opacity;
      if(tex){
        const tx=Math.floor(u*div),ty=Math.floor(tv*div);
        const su=repeatS?(tx&wm):tx<0?0:tx>wm?wm:tx;
        const sv=repeatT?(ty&hm):ty<0?0:ty>hm?hm:ty;
        const sample=tex[sv*tw+su];
        const coverage=sample>>>24;
        if(coverage<cut)continue;
        rr=sample&255;gg=(sample>>>8)&255;bl=(sample>>>16)&255;
        if(trans)alpha*=coverage/255;
      }
      if(flat){rr*=ar;gg*=ag;bl*=ab;}
      else {rr*=red*div;gg*=green*div;bl*=blue*div;}
      if(trans) {
        if(alpha<.005)continue;
        const dst=color[i],weight=mat.additive?1:1-alpha;
        rr=rr*alpha+(dst&255)*weight;
        gg=gg*alpha+((dst>>>8)&255)*weight;
        bl=bl*alpha+((dst>>>16)&255)*weight;
      }
      if(write){depth[i]=z;role[i]=kind;}
      color[i]=0xff000000|(round255(bl)<<16)|(round255(gg)<<8)|round255(rr);
    }
  }
}

function clippedTriangle(f,mat,w,v,a,b,c,kind,near) {
  let n=0,prev=c;
  for(let k=0;k<3;k++){
    const next=k===0?a:k===1?b:c;
    const pa=prev*6,pb=next*6,da=v[pa+5],db=v[pb+5];
    if((da<near)!==(db<near)) {
      const t=(near-da)/(db-da),q=1/near;
      clipView[n*6]=f.hw+(v[pa+3]+(v[pb+3]-v[pa+3])*t)*q;
      clipView[n*6+1]=f.hh+(v[pa+4]+(v[pb+4]-v[pa+4])*t)*q;
      clipView[n*6+2]=q;
      for(let j=3;j<8;j++)clipWorld[n*8+j]=w[prev*8+j]+(w[next*8+j]-w[prev*8+j])*t;
      n++;
    }
    if(db>=near) {
      clipView[n*6]=v[pb];clipView[n*6+1]=v[pb+1];clipView[n*6+2]=v[pb+2];
      for(let j=3;j<8;j++)clipWorld[n*8+j]=w[next*8+j];
      n++;
    }
    prev=next;
  }
  if(n>=3)fragmentTriangle(f,mat,clipWorld,clipView,0,1,2,kind);
  if(n===4)fragmentTriangle(f,mat,clipWorld,clipView,0,2,3,kind);
}
function drawCluster(f,cell) {
  const p=cell.head;
  const {world:w,view:v,mask,index,mat,flags,stamp}=p;
  const seq=cell.indices, frame=f.stamp;
  const first=p.first,last=p.last;
  // A leaf centimeters from a crouching eye should not turn into a giant
  // opaque screen. Move the clipping plane only for flexible foliage, not
  // for the hand, furniture, cloth trim, or any of the solid geometry.
  const near=p.wind&&!flags?Math.max(f.near,.28):f.near;
  for(let i=0;i<seq.length;i++) {
    const k=seq[i];
    if(k<first)continue;if(k>=last)break;
    const a=index?index[k]:k,b=index?index[k+1]:k+1,c=index?index[k+2]:k+2;
    if(stamp[a]!==frame)project(p,a,f,near);
    if(stamp[b]!==frame)project(p,b,f,near);
    if(stamp[c]!==frame)project(p,c,f,near);
    if(mask[a]&mask[b]&mask[c])continue;
    const kind=flags?flags[a]:mat.kind;
    if(p.roomTiles)mat.texture=mat.roomBank[p.roomTiles[a]];
    if((mask[a]|mask[b]|mask[c])&NEAR)clippedTriangle(f,mat,w,v,a,b,c,kind,near);
    else fragmentTriangle(f,mat,w,v,a,b,c,kind);
  }
}
export function cameraFrame(frame,camera,quality,stamp,ctx){
  // The same flex attribute and two frequencies as the WebGL foliage,
  // quantised into a small per-frame table rather than sin() per vertex.
  frame.windActive=quality>0&&ctx?.settings?.motion!==false;
  const trail=ctx?.air?.brushTrail;
  frame.brush=frame.windActive&&trail?.w>0?trail:null;
  if(frame.brush)frame.relax=.52*Math.min(1,(trail.x*trail.x+trail.y*trail.y)*2);
  if(frame.windActive) {
    if(!frame.wind)frame.wind=new Float32Array(1024);
    const t=ctx?.elapsed||0;
    for(let i=0;i<1024;i++){
      const phase=i*Math.PI*20/1024;
      frame.wind[i]=((Math.sin(phase+t*.93)+.36*Math.sin(phase*2.1+t*2.38))*.084+.023)/255;
    }
  }
  camera.updateMatrixWorld();
  const projection=camera.projectionMatrix.elements;
  frame.hw=frame.width*.5;frame.hh=frame.height*.5;
  frame.fx=projection[0]*frame.hw;frame.fy=projection[5]*frame.hh;
  frame.viewX=1/projection[0];frame.viewY=1/projection[5];
  frame.near=Math.max(.035,camera.near);frame.far=Math.min(240,camera.far);
  frame.matrix=camera.matrixWorldInverse.elements;frame.inv=camera.matrixWorld.elements;
  frame.minArea=quality===0?.85:quality===1?.44:.21;
  frame.mipBias=quality===0?.24:quality===1?.08:-.16;
  frame.stamp=stamp;frame.drawn=0;frame.quality=quality;
  frame.depth.fill(0);frame.pixels.fill(0xffdddacf);frame.role.fill(0);
}
// Fixed geometry can be reused on the third *identical* camera pose. We
// first compare the view and projection, then every visible cell and draw
// range: a hidden object or portal must not leave a ghost on the plate.
// The world can still move in front of this layer at the usual frame rate.
function reusable(p,frame){
  return !p.dynamic && !(p.wind&&frame.windActive) && p.mat.depthWrite;
}
function unchanged(frame,solids){
  const c=frame.plate;
  if(!c.current)return false;
  let j=0;
  for(const cell of solids){
    const p=cell.head;
    if(!reusable(p,frame))continue;
    if(c.sequence[j++]!==cell||c.sequence[j++]!==p.first||c.sequence[j++]!==p.last)return false;
  }
  return c.sequence.length===j;
}
function opaqueView(frame,cells,sequence=null){
  let barrier=6.5,reductions=0;
  for(const cell of cells){
    if(sequence){
      const p=cell.head;
      if(!reusable(p,frame))continue;
      sequence.push(cell,p.first,p.last);
    }
    if(cell.depth>barrier&&reductions<4) {
      reduceCoverage(frame);barrier=barrier*1.9;reductions++;
    }
    if(frame.ready&&hiddenCell(frame,cell)){frame.occludedCells++;continue;}
    drawCluster(frame,cell);
  }
}
function fixedView(frame,cells){
  const c=frame.plate;
  if(unchanged(frame,cells)){
    frame.depth.set(c.depth);frame.pixels.set(c.pixels);frame.role.set(c.role);
    frame.coverage.set(c.coverage);frame.ready=true;
    frame.occludedCells=c.omitted;frame.occludedTris=c.clipped;frame.drawn=c.drawn;
    frame.reused=c.drawn;
  }else{
    c.sequence.length=0;
    opaqueView(frame,cells,c.sequence);
    reduceCoverage(frame);
    c.coverage.set(frame.coverage);c.depth.set(frame.depth);c.pixels.set(frame.pixels);c.role.set(frame.role);
    c.omitted=frame.occludedCells;c.clipped=frame.occludedTris;c.drawn=frame.drawn;
    c.current=true;c.lightDirty=true;
  }
  // Wildlife and animated foliage still test against the full, opaque
  // depth surface; the transparent pass comes afterwards as usual.
  for(const cell of cells){
    if(reusable(cell.head,frame))continue;
    if(hiddenCell(frame,cell)){frame.occludedCells++;continue;}
    drawCluster(frame,cell);
  }
}
function steadyCamera(f){
  f.reused=0;
  // Never create another working set for a full-resolution still.
  if(f.width*f.height>355000||f.skipPlate)return false;
  const m=f.matrix;
  const d=f.plateView||(f.plateView=new Float64Array(22));
  let stable=d[16]===f.fx&&d[17]===f.fy&&d[18]===f.near&&d[19]===f.far&&
    d[20]===f.quality&&d[21]===+f.windActive;
  if(stable)for(let i=0;i<16;i++)if(m[i]!==d[i]){stable=false;break;}
  if(!stable){
    d.set(m);d[16]=f.fx;d[17]=f.fy;d[18]=f.near;d[19]=f.far;
    d[20]=f.quality;d[21]=+f.windActive;
    f.steady=0;
    if(f.plate)f.plate.current=false;
    return false;
  }
  if(++f.steady<2)return false;
  if(!f.plate){
    const n=f.depth.length;
    try{
      f.plate={
        depth:new Float32Array(n), pixels:new Uint32Array(n), role:new Uint8Array(n),
        coverage:new Float32Array(f.coverage.length), colors:new Uint32Array(n), sequence:[]
      };
    }catch{
      // The uncached path remains available on memory-limited browsers.
      f.skipPlate=true;return false;
    }
  }
  return true;
}
export function drawWorld(frame,world){
  const lists=visibleCells(world,frame,frame.quality);
  resetCoverage(frame);
  if(steadyCamera(frame))fixedView(frame,lists[0]);
  else opaqueView(frame,lists[0]);
  for(const cell of lists[1]){
    if(frame.ready&&hiddenCell(frame,cell)){frame.occludedCells++;continue;}
    drawCluster(frame,cell);
  }
  frame.calls=lists[0].length+lists[1].length-frame.occludedCells;
}
