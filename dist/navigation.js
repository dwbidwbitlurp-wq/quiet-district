/*
 * The field journal draws a line only along walkable ground. The walking
 * controller supplies the footprint and sight predicates, including its
 * treatment of doorways, furniture and the edge of the playable area.
 * All coordinates below are world metres (east x, south z).
 */
const SQRT2 = Math.SQRT2;
const DIRECTIONS = [
  [0,-1,1], [1,0,1], [0,1,1], [-1,0,1],
  [1,-1,SQRT2], [1,1,SQRT2], [-1,1,SQRT2], [-1,-1,SQRT2]
];
const finitePoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const clamp = (n,min,max) => Math.max(min, Math.min(n, max));

function frontier() {
  const values = [];
  function push(index,priority,cost) {
    const next = {index,priority,cost}; let n = values.length;
    while (n > 0) {
      const parent = (n-1) >> 1;
      if (values[parent].priority <= priority) break;
      values[n] = values[parent]; n = parent;
    }
    values[n] = next;
  }
  function pop() {
    if (!values.length) return undefined;
    const min = values[0], end = values.pop();
    if (values.length) {
      let i = 0;
      while (i*2+1 < values.length) {
        let c = i*2+1;
        if (c+1<values.length && values[c+1].priority<values[c].priority) c++;
        if (values[c].priority >= end.priority) break;
        values[i]=values[c]; i=c;
      }
      values[i] = end;
    }
    return min;
  }
  return {push,pop};
}

export function segmentFree(a,b,canStand,spacing=.025) {
  const n = Math.max(1,Math.ceil(distance(a,b)/spacing));
  for (let i=0; i<=n; i++) {
    const u=i/n;
    if (!canStand(a.x+(b.x-a.x)*u,a.z+(b.z-a.z)*u)) return false;
  }
  return true;
}

export function routeLength(path) {
  if (!path || path.length<2) return 0;
  let length=0;
  for(let i=1;i<path.length;i++) length+=distance(path[i-1],path[i]);
  return length;
}

/** Find a traversable approach to an object, not a way through its table. */
export function createNavigator(bounds,canStand,canSee=()=>true,step=.5,canTravel=null) {
  const {minX,maxX,minZ,maxZ}=bounds;
  if (![minX,maxX,minZ,maxZ,step].every(Number.isFinite) || step<=0 ||
      maxX<=minX || maxZ<=minZ) throw new RangeError('Invalid walking bounds');
  const cols=1+Math.floor((maxX-minX)/step);
  const rows=1+Math.floor((maxZ-minZ)/step);
  const count=cols*rows;
  if (count>500_000) throw new RangeError('Walking grid too large');
  const travel=canTravel||((a,b)=>segmentFree(a,b,canStand));
  const occupancy=new Int8Array(count);
  const point=i=>({x:minX+(i%cols)*step,z:minZ+Math.floor(i/cols)*step});
  function free(i) {
    if(occupancy[i]===0){
      const p=point(i); occupancy[i]=canStand(p.x,p.z)?1:-1;
    }
    return occupancy[i]>0;
  }
  function search(start,goal,reach=1.5) {
    if (!finitePoint(start)||!finitePoint(goal)||!Number.isFinite(reach)||reach<0 ||
        !canStand(start.x,start.z)) return null;
    const inReach = p=> distance(p,goal)<=reach && canSee(p.x,p.z,goal.x,goal.z,goal);
    const origin={x:start.x,z:start.z};
    if(inReach(origin)) return [origin];
    const g = new Float64Array(count); g.fill(Infinity);
    const parent = new Int32Array(count); parent.fill(-1);
    const queue=frontier();
    const cx=clamp(Math.round((origin.x-minX)/step),0,cols-1);
    const cz=clamp(Math.round((origin.z-minZ)/step),0,rows-1);
    const estimate=p=>Math.max(0,distance(p,goal)-reach);
    for(let dz=-1; dz<=1; dz++) for(let dx=-1; dx<=1; dx++) {
      const col=cx+dx,row=cz+dz;
      if(col<0||col>=cols||row<0||row>=rows)continue;
      const i=row*cols+col;
      if(!free(i))continue;
      const p=point(i);
      if(!travel(origin,p))continue;
      const cost=distance(origin,p); g[i]=cost;
      queue.push(i,cost+estimate(p),cost);
    }
    for (let entry; (entry=queue.pop()); ) {
      const {index:i,cost}=entry;
      if (cost!==g[i]) continue;
      const p=point(i);
      if (inReach(p)) {
        const path=[];
        for(let j=i;j>=0;j=parent[j]) path.push(point(j));
        if(distance(origin,path.at(-1))>.0001)path.push(origin);
        path.reverse();
        // Keep the chalk line legible while retaining tested corners.
        const simple=[origin];
        let k=0;
        while(k<path.length-1) {
          let next=Math.min(path.length-1,k+20);
          while(next>k+1&&!travel(simple.at(-1),path[next]))next--;
          simple.push(path[next]); k=next;
        }
        return simple;
      }
      const col=i%cols, row=Math.floor(i/cols);
      for(const [dx,dz,weight] of DIRECTIONS){
        const x=col+dx,z=row+dz;
        if(x<0||x>=cols||z<0||z>=rows)continue;
        const j=z*cols+x, score=cost+step*weight;
        if(score>=g[j]||!free(j))continue;
        if(dx&&dz&&(!free(row*cols+x)||!free(z*cols+col)))continue;
        const next=point(j);
        if(!travel(p,next))continue;
        g[j]=score; parent[j]=i;
        queue.push(j,score+estimate(next),score);
      }
    }
    return null;
  }
  return { search, reset:()=>occupancy.fill(0) };
}
