import {openViewpoints} from './viewpoints.js';
import {arrivalWindow} from './framing.js';
import {districtNavigator} from '../journalRoute.js';
import {segmentFree} from '../navigation.js';
import {PLAYER_RADIUS,canInspect,isFree,hasSight,clamp} from './physics.js';
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const north=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z);

/** Distance to the first real corner, not to the next sampled path vertex. */
export function turnDistance(position,path,index) {
  if(!path?.[index+1])return null;
  let distance=dist(position,path[index]);
  // The true incoming corridor starts at the last route vertex, not the
  // player's transient offset while looking around or avoiding a prop.
  for(let i=index;i<path.length-1;i++){
    const a=path[i-1]??position,b=path[i],c=path[i+1];
    if(dist(a,b)>=.65&&dist(b,c)>=.65){
      const angle=Math.abs(wrap(north(a,b)-north(b,c)));
      if(angle>=.62)return Math.max(1,Math.ceil(distance));
    }
    distance+=dist(b,c);
    if(distance>12)return null;
  }
  return null;
}

function fromLine(p,a,b){
  const u=b.x-a.x,v=b.z-a.z;
  const t=clamp(((p.x-a.x)*u+(p.z-a.z)*v)/Math.max(.000001,u*u+v*v),0,1);
  return Math.hypot(p.x-a.x-u*t,p.z-a.z-v*t);
}

/**
 * A route can be pinned explicitly in the journal. Nothing here translates
 * or rotates the player: the current bearing is displayed beside the journal
 * and silently disappears once the player reaches and faces the destination.
 */
export function createGuide(ctx){
  let nav=null,goal=null,path=null,index=1,nextCheck=0;
  let previous=null,remaining=0,plans=0;
  const canStand=(x,z)=>isFree(x,z,ctx);
  const line=(a,b)=>hasSight(a.x,a.z,b.x,b.z,ctx,PLAYER_RADIUS-.00001)||
    segmentFree(a,b,canStand,.05);
  function clear(){
    ctx.activeGuide=null;
    goal=null;
    path=null;
    index=1;
    previous=null;
    remaining=0;
    nextCheck=0;
    nav=null;
  }
  clear();
  function stopped(){
    clear();
    return null;
  }
  function cacheTail(){
    remaining=0;
    for(let i=index;i<path.length-1;i++)remaining+=dist(path[i],path[i+1]);
  }
  function plan(p) {
    plans++;
    path=nav.search(p,goal);
    if(!path?.length){clear();return false;}
    index=1;
    previous={x:p.x,z:p.z};
    nextCheck=(ctx.elapsed||0)+.19;
    cacheTail();
    return true;
  }
  function set(item){
    clear();
    if(!item)return true;
    const source=ctx.interactables.find(candidate=>candidate.id===item.id)||
      openViewpoints(ctx).find(place=>place.id===item.id);
    if(!source || !Number.isFinite(source.x+source.z))return false;
    goal={...item,...source,enabled:true,available:null,visited:ctx.found.has(item.id),walkTo:source.walkTo===true,
      title:item.area||item.name||source.label||'Маршрут'};
    ctx.activeGuide=goal.id;
    nav=districtNavigator(ctx);
    return plan(ctx.player);
  }
  function step(){
    if(!goal)return null;
    const p=ctx.player;
    if(!goal.visited&&ctx.found.has(goal.id))return stopped();
    const d=dist(p,goal);
    // A view is an open place, not an item to inspect. Arrival does not
    // require looking a particular way, and never alters story progress.
    if(goal.walkTo&&d<=goal.radius){
      ctx.notify?.('Вы на месте: '+goal.title.toLocaleLowerCase('ru')+'.');
      return stopped();
    }
    const heading=north(p,goal);
    const near=!goal.walkTo&&d<=(goal.radius||2.8)&&
      canInspect({x:p.x,z:p.z,yaw:-heading},goal,ctx);
    if(near){
      const angle=wrap(heading+p.yaw);
      // A stride can carry a phone player alongside the table after the
      // item first enters range. Keep the final bearing until they let go.
      const settled=Math.hypot(p.vx||0,p.vz||0)<.58;
      if(settled&&((Math.abs(angle)<arrivalWindow(ctx.camera)&&canInspect(p,goal,ctx)) || d<.45)){
        if(goal.visited)ctx.notify?.('Вы на месте: '+goal.title.toLocaleLowerCase('ru')+'.');
        return stopped();
      }
      return {id:goal.id,title:goal.title,angle,meters:0,look:true};
    }
    const now=ctx.elapsed||0;
    let point=path[index];
    if(!point || (previous&&dist(previous,p)>.24) || dist(p,point)<.72){
      // A sharp corner is advanced only if the next segment is clear for
      // the full player radius. This also handles backing out of doorways.
      const was=index;
      while(index+1<path.length && dist(p,path[index])<2.8 && line(p,path[index+1]))index++;
      if(was!==index)cacheTail();
      point=path[index];
      const drift=point?fromLine(p,path[index-1],point):Infinity;
      const obstructed=point&&!line(p,point);
      if(!point || ((drift>1.3 || obstructed || dist(p,point)<.13) && now>=nextCheck)){
        if(!plan(p))return null;
        point=path[index];
      }
      previous={x:p.x,z:p.z};
    }
    if(!point)return {id:goal.id,title:goal.title,angle:wrap(heading+p.yaw),meters:0};
    return {
      id:goal.id,title:goal.title,angle:wrap(north(p,point)+p.yaw),
      meters:Math.max(1,Math.ceil(remaining+dist(p,point))),
      turn:turnDistance(p,path,index)
    };
  }
  return {set,clear,step,get active(){return !!goal;},get plans(){return plans;}};
}
