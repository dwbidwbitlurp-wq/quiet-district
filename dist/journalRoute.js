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
  const walkable=(a,b)=>{
    const local=cell(a.x,a.z);
    const context=local===cell(b.x,b.z)?local:ctx;
    // Slabs are conservative at rounded corners. Fall back to the controller's
    // circle test for a player already brushing the edge of a vehicle.
    if(hasSight(a.x,a.z,b.x,b.z,context,PLAYER_RADIUS-.00001))return true;
    return segmentFree(a,b,canStand,.03);
  };
  const solver=createNavigator(ctx.bounds,canStand,canReach,.5,walkable);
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
    return solver.search(from,dest,radius>1?radius-.25:radius);
  }
  return {search};
}
