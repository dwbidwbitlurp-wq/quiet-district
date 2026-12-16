import {canInspect,isFree,hasSight,PLAYER_RADIUS} from './engine/physics.js';
import {createNavigator,segmentFree} from './navigation.js';

export function districtNavigator(ctx) {
  // Avoid checking every chair on the far side of the district for each
  // half-metre step. A per-open index also respects opened gates and doors.
  const {minX,maxX,minZ,maxZ}=ctx.bounds, size=6;
  const cols=1+Math.ceil((maxX-minX)/size);
  const rows=1+Math.ceil((maxZ-minZ)/size);
  const col=x=>Math.max(0,Math.min(cols-1,Math.floor((x-minX)/size)));
  const row=z=>Math.max(0,Math.min(rows-1,Math.floor((z-minZ)/size)));
  const cells=Array.from({length:cols*rows},()=>({bounds:ctx.bounds,colliders:[]}));
  const pad=PLAYER_RADIUS+.001;
  for (const w of ctx.colliders) {
    if (w.enabled===false) continue;
    const left=col(w.minX-pad),right=col(w.maxX+pad);
    const top=row(w.minZ-pad),bottom=row(w.maxZ+pad);
    for(let z=top;z<=bottom;z++){
      for(let x=left;x<=right;x++)cells[z*cols+x].colliders.push(w);
    }
  }
  const cell=(x,z)=>cells[row(z)*cols+col(x)];
  const canStand=(x,z)=>isFree(x,z,cell(x,z));
  const canReach=(x,z,tx,tz,goal)=>{
    if(goal.walkTo)return Math.hypot(x-tx,z-tz)<=goal.radius;
    const yaw=Math.atan2(x-tx,z-tz);
    return canInspect({x,z,yaw},goal,ctx);
  };
  const walkable=(a,b,spacing=.03)=>{
    const local=cell(a.x,a.z);
    const context=local===cell(b.x,b.z)?local:ctx;
    // Slabs are conservative at rounded corners. Fall back to the controller's
    // circle test for a player already brushing the edge of a vehicle.
    if(hasSight(a.x,a.z,b.x,b.z,context,PLAYER_RADIUS-.00001))return true;
    return segmentFree(a,b,canStand,spacing);
  };
  const solver=createNavigator(ctx.bounds,canStand,canReach,.5,walkable);
  // A 50 cm grid can miss an entire narrow gap between two pews. Only if
  // ordinary planning failed, walk a bounded 5 cm lattice out of the gap
  // until a regular node has a verified onward route. This never relocates
  // the player. Compress the connector into turns with full-body clearance.
  function leaveGap(from,dest,reach) {
    if(!from||!Number.isFinite(from.x+from.z+dest.x+dest.z)||!canStand(from.x,from.z))return null;
    const steps=20,offset=200,size=2*offset+1;
    const x0=Math.round(from.x*steps)-offset,z0=Math.round(from.z*steps)-offset;
    const parent=new Int32Array(size*size),queue=new Int32Array(8192);
    const origin={x:from.x,z:from.z};
    let aligned=true;
    const point=i=>aligned
      ? {x:(x0+i%size)/steps,z:(z0+Math.floor(i/size))/steps}
      : {x:origin.x+(i%size-offset)/steps,z:origin.z+(Math.floor(i/size)-offset)/steps};
    let head=0,end=0;
    function add(i,prev,p){
      if(parent[i]||end===queue.length)return;
      const q=point(i);
      if(!canStand(q.x,q.z)||!walkable(p,q,.008))return;
      queue[end++]=i;parent[i]=prev+1;
    }
    const mid=offset*size+offset;
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)add(mid+dz*size+dx,-2,origin);
    // If even the first lattice square misses a very tight clearance,
    // start a local lattice at the exact player position instead.
    if(!end){aligned=false;parent[mid]=-1;queue[end++]=mid;}
    while(head<end){
      const i=queue[head++],x=i%size,z=Math.floor(i/size),p=point(i);
      if((x+x0)%10===0&&(z+z0)%10===0){
        const tail=solver.search(p,dest,reach);
        if(tail){
          const chain=[];
          for(let j=i;j>=0;j=parent[j]-1)chain.push(point(j));
          chain.reverse();chain.push(...tail.slice(1,2));
          const path=[origin];
          for(let k=0;k<chain.length;){
            let next=chain.length-1;
            while(next>k&&!walkable(path.at(-1),chain[next],.004))next--;
            path.push(chain[next]);k=next+1;
          }
          return path.concat(tail.slice(2));
        }
      }
      if(x>0)add(i-1,i,p);
      if(x+1<size)add(i+1,i,p);
      if(z>0)add(i-size,i,p);
      if(z+1<size)add(i+size,i,p);
    }
    return null;
  }
  function search(from,clue) {
    const item=ctx.interactables?.find(i=>i.id===clue.id);
    // Retain a path to already examined objects as well as undiscovered ones.
    const dest={...clue,...item,available:null,enabled:true};
    // At arm's reach the HUD and journal must agree: no extra walk to a
    // preset approach point. Leave a small margin when planning from afar
    // so smoothing a turn will not strand the player just outside reach.
    if(from&&Number.isFinite(from.x+from.z)&&canStand(from.x,from.z)&&
      canReach(from.x,from.z,dest.x,dest.z,dest))return [{x:from.x,z:from.z}];
    const radius=dest.radius||2.8;
    const reach=radius>1?radius-.25:radius;
    return solver.search(from,dest,reach) || leaveGap(from,dest,reach);
  }
  return {search};
}
