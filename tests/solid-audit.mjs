/**
 * Independent collision audit. Intersect the actual scene geometry with
 * horizontal slices at player height, then look for overlap with the player's
 * reachable component. Unlike box containment, this catches a visible surface
 * whose collision volume is missing altogether.
 */
import {makeWorld} from './world.mjs';
import {isFree,PLAYER_RADIUS} from '../dist/engine/physics.js';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

export function connectedWalk(world,step=.10) {
  const {minX,maxX,minZ,maxZ}=world.bounds;
  const w=Math.round((maxX-minX)/step)+1,h=Math.round((maxZ-minZ)/step)+1;
  const rows=Array.from({length:h},(_,j)=>{
    const z=minZ+step*j;
    return {bounds:world.bounds,colliders:world.colliders.filter(b=>b.minZ<z+2&&b.maxZ>z-2)};
  });
  const col=x=>Math.round((x-minX)/step),row=z=>Math.round((z-minZ)/step);
  const mark=new Uint8Array(w*h),queue=new Uint32Array(mark.length);
  const idx=(x,z)=>col(x)+w*row(z);
  let open=0;
  for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k++) {
    if(isFree(minX+step*i,minZ+step*j,rows[j])){mark[k]=1;open++;}
  }
  let first=0,last=0;
  function add(i){if(mark[i]===1){mark[i]=2;queue[last++]=i;}}
  add(idx(world.spawn.x,world.spawn.z));
  const jumps=[1,-1,w,-w];
  while(first<last) {
    const k=queue[first++];
    for(const delta of jumps)add(k+delta);
  }
  function playable(x,z,radius=PLAYER_RADIUS) {
    const i=col(x),j=row(z);
    if(i<0||i>=w||j<0||j>=h||!isFree(x,z,rows[j],radius))return false;
    const k=i+j*w;
    if(mark[k]===2)return true;
    if(mark[k]===1)return false;
    return mark[k+1]===2||mark[k-1]===2||mark[k+w]===2||mark[k-w]===2;
  }
  function stray() {
    const found=[];
    for(let i=0;i<mark.length;i++){
      if(mark[i]!==1)continue;
      let a=0,b=0,x=0,z=0;
      queue[b++]=i;mark[i]=3;
      while(a<b){
        const k=queue[a++];x+=k%w;z+=Math.floor(k/w);
        for(const d of jumps)if(mark[k+d]===1){mark[k+d]=3;queue[b++]=k+d;}
      }
      found.push({x:minX+step*x/b,z:minZ+step*z/b,area:b*step*step});
    }
    for(let i=0;i<mark.length;i++)if(mark[i]===3)mark[i]=1;
    return found.sort((a,b)=>b.area-a.area);
  }
  return {open,reachable:last,playable,area:last*step*step,stray};
}
function tagAncestor(object){
  for(let node=object;node;node=node.parent){
    if(node.userData?.softwareKind==='giraffe'||node.userData?.softwareDynamic||node.isCamera)return true;
    // A portal/LOD optimisation must not hide a missing collider in rooms
    // initially out of view from the spawn point.
    if(!node.visible&&!node.userData?.roomsPortalCull)return true;
  }
  return false;
}
export function geometryAudit(world,{step=.10,stride=.04,levels=[.82,1.02,1.06,1.10,1.18,1.50,1.58,1.61,1.64,1.68,1.73],radius=PLAYER_RADIUS}={}){
  const grid=connectedWalk(world,step);
  const {THREE:T}=world,groups=new Map();
  const minLevel=Math.min(...levels),maxLevel=Math.max(...levels);
  const {minX,maxX,minZ,maxZ}=world.bounds;
  const tmp=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  const ab=new T.Vector3(),bc=new T.Vector3(),ca=new T.Vector3();
  const cut=(out,p,q,v)=>out.lerpVectors(p,q,(v-p.y)/(q.y-p.y));
  let triangles=0,slices=0,samples=0,overlaps=0;
  function scan(p,q,object,material,idx){
    const dx=q.x-p.x,dz=q.z-p.z,span=Math.sqrt(dx*dx+dz*dz);
    if(span<.001)return;
    const n=Math.max(1,Math.ceil(span/stride));slices++;
    for(let j=0;j<n;j++){
      const t=(j+.5)/n,x=p.x+t*dx,z=p.z+t*dz;
      if(x<minX||x>maxX||z<minZ||z>maxZ)continue;
      samples++;
      if(!grid.playable(x,z,radius))continue;
      overlaps++;
      const name=(object.name||object.parent?.name||'generic').trim();
      const key=[name,material.name,Math.floor(x+.5),Math.floor(z+.5)].join(':');
      let g=groups.get(key);
      if(!g){
        g={name,material:material.name||'',center:[x,z],height:p.y,peak:0,n:0,span:0,slices:new Set(),index:idx};
        groups.set(key,g);
      }
      g.n++;g.span+=span/n;g.slices.add(p.y);
      let lo=radius,hi=1.5;
      for(let k=0;k<8;k++){const m=(lo+hi)*.5;if(grid.playable(x,z,m))lo=m;else hi=m;}
      const clearance=lo-radius;
      if(clearance>g.peak){g.peak=clearance;g.center=[x,z];g.height=p.y;g.index=idx;}
    }
  }
  world.scene.updateMatrixWorld(true);
  world.scene.traverse(mesh=>{
    if(!mesh.isMesh||tagAncestor(mesh)||(mesh.geometry.attributes.flex&&!mesh.geometry.attributes.roomTile))return;
    const material=mesh.material;
    if(material.isShaderMaterial||material.transparent&&material.opacity<.25||material.name==='Тонкие стебли')return;
    const g=mesh.geometry,position=g.attributes.position,index=g.index?.array;
    if(!position)return;
    const v=new Float64Array(position.count*3);
    for(let i=0;i<position.count;i++){
      tmp.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
      tmp.y-=world.groundHeight(tmp.x,tmp.z)||0;
      tmp.toArray(v,i*3);
    }
    const last=Math.min((index?.length??position.count),g.drawRange.start+g.drawRange.count);
    for(let k=g.drawRange.start;k<last;k+=3){
      a.fromArray(v,3*(index?index[k]:k));b.fromArray(v,3*(index?index[k+1]:k+1));c.fromArray(v,3*(index?index[k+2]:k+2));
      if(Math.max(a.y,b.y,c.y)<minLevel||Math.min(a.y,b.y,c.y)>maxLevel)continue;
      if(Math.min(a.x,b.x,c.x)>maxX||Math.max(a.x,b.x,c.x)<minX||Math.min(a.z,b.z,c.z)>maxZ||Math.max(a.z,b.z,c.z)<minZ)continue;
      triangles++;
      for(const level of levels) {
        const loA=a.y<level,loB=b.y<level,loC=c.y<level;
        if(loA===loB&&loB===loC)continue;
        if(loA!==loB)cut(ab,a,b,level);
        if(loB!==loC)cut(bc,b,c,level);
        if(loC!==loA)cut(ca,c,a,level);
        scan(loA!==loB?ab:ca,loA!==loC&&loA!==loB?ca:bc,mesh,material,k);
      }
    }
  });
  const round=x=>Math.round(1000*x)/1000;
  const findings=[...groups.values()].map(g=>({...g,
    center:g.center.map(round),peak:round(g.peak),height:round(g.height),span:round(g.span),
    slices:[...g.slices].map(v=>v.toFixed(2)).filter((v,i,a)=>a.indexOf(v)===i).sort()}))
    .sort((a,b)=>b.peak-a.peak||b.span-a.span);
  return {step,stride,levels,walkable:grid.reachable,free:grid.open,area:round(grid.area),stray:grid.stray(),
    triangles,slices,samples,overlaps,findings};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const deep=process.argv.includes('--deep');
  const software=process.env.SOFT==='1';
  const options=deep?{step:.05,stride:.022,
    levels:[.82,.92,1,1.03,1.06,1.09,1.12,1.15,1.20,1.34,1.42,1.47,1.55,1.60,1.64,1.68,1.72,1.75]}:{};
  console.log(JSON.stringify(geometryAudit(makeWorld({software,quality:software?'low':'high'}),options)));
}
