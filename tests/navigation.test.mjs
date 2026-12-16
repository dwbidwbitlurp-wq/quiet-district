import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNavigator,segmentFree,routeLength} from '../dist/navigation.js';

const bounds={minX:-10,maxX:10,minZ:-10,maxZ:10};
const inside=(x,z)=>Math.abs(x)<10&&Math.abs(z)<10;
const traversable=(path,free)=>{
  assert.ok(path?.length,'reachable route');
  assert.ok(path.every(p=>free(p.x,p.z)),'unsnapped player and every turn are clear');
  for(let i=1;i<path.length;i++){
    assert.ok(segmentFree(path[i-1],path[i],free,.04),'no corner cutting or wall crossing');
  }
};
test('direct travel, distance in metres, origin exactly at unsnapped camera',()=>{
  const start={x:1.123,z:7.271,y:1.66},end={x:1,z:-6};
  const r=createNavigator(bounds,inside).search(start,end,1.5);
  traversable(r,inside);
  assert.deepEqual(r[0],{x:start.x,z:start.z});
  assert.ok(routeLength(r)>11.7&&routeLength(r)<12.4);
  assert.ok(r.length<5,'no grid stair-stepping');
});
test('closed building and then unlocked entrance; cache invalidation',()=>{
  let open=false;
  const free=(x,z)=>inside(x,z)&&(Math.abs(z)>.6||open&&Math.abs(x-5)<1.3);
  const a={x:-3,z:4},b={x:-3,z:-5};
  const n=createNavigator(bounds,free);
  assert.equal(n.search(a,b),null);
  open=true;n.reset();
  const r=n.search(a,b);traversable(r,free);
  assert.ok(r.some(p=>p.x>=3.7),'path goes around wall via actual gap');
  assert.ok(routeLength(r)>15);
});
test('approach a clue on furniture without collision or grabbing through a wall',()=>{
  const a={x:0,z:4},b={x:0,z:0};
  const free=(x,z)=>inside(x,z)&&Math.hypot(x,z)>.85;
  const fromNorth=(_x,z)=>z<-.5;
  const r=createNavigator(bounds,free,fromNorth).search(a,b,1.8);
  traversable(r,free);assert.ok(r.at(-1).z<-.5);
});
test('already close, invalid coordinates, blocked spawn, oversized grid',()=>{
  const s={x:-2.3,z:-1}, n=createNavigator(bounds,inside);
  assert.deepEqual(n.search(s,{x:-2,z:0}),[s]);
  assert.equal(n.search({x:10,z:5},s),null);
  assert.equal(n.search(s,{}),null);
  assert.equal(n.search(s,s,NaN),null);
  assert.throws(()=>createNavigator(bounds,inside,undefined,.001),RangeError);
  assert.equal(routeLength(null),0);
});
test('the 64 × 108 m district can be routed across three building openings',()=>{
  const district={minX:-32,maxX:32,minZ:-70,maxZ:38};
  const walls=[
    {x:0,z:0,gap:-12},{x:0,z:-19,gap:-13},{x:0,z:-33,gap:-10}
  ];
  const free=(x,z)=>Math.abs(x)<32&&z>-70&&z<38&&walls.every(w=>Math.abs(z-w.z)>.4||Math.abs(x-w.gap)<1.5);
  const r=createNavigator(district,free).search({x:0,z:32},{x:6,z:-48});
  traversable(r,free); assert.ok(routeLength(r)>80);
});
