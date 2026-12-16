/*
 * Node-only regression for the real walking controller and journal routes.
 * Run from the project root: node tools/test-itineraries.mjs [--deep]
 *
 * After spawning, control is exclusively via aim() and update(): no direct
 * position writes, movement shortcuts, or replanning to evade an obstacle.
 * This tests locomotion and arrival, not the UI or the encounter cooldown.
 */
import assert from 'node:assert/strict';
import {makeWorld} from '../tests/world.mjs';
import {districtNavigator} from '../dist/journalRoute.js';
import {isFree,canInspect} from '../dist/engine/physics.js';
import {VIEWPOINTS} from '../dist/engine/viewpoints.js';
import {installObservations,OBSERVATIONS} from '../dist/engine/observations.js';
import {rng} from '../dist/street/forge.js';
import {wetAt} from '../dist/street/terrain.js';

const deep=process.argv.includes('--deep');
const random=rng(47699);
const world=makeWorld();
const observations=installObservations(world,()=>{});
const nav=districtNavigator(world),p=world.player;
const item=id=>world.interactables.find(v=>v.id===id);
const orders=items=>items.length===0?[[]]:items.flatMap((first,index)=>
  orders(items.filter((_,k)=>k!==index)).map(tail=>[first,...tail]));
const clues=orders(['alley','home','chapel'].map(item));
const routes=orders(VIEWPOINTS),readings=OBSERVATIONS.map(v=>item(v.id));
const rates=[15,25,30,60,90,'variable'];
const phases=['walk','run','crouch'];
const totals={routes:0,arrivals:0,metres:0,ticks:0,steps:0,ripples:0,maxFloorLag:0};
const idle={forward:0,right:0,turn:0,tilt:0,run:false};

function footstep(kind){
  totals.steps++;
  if(wetAt(p.x,p.z)&&world.street.ripple(p.x,p.z,kind==='step'?.8:1.04))totals.ripples++;
}
function advance(dt,input){
  totals.ticks++;world.elapsed+=dt;
  const distance=p.update(dt,input,world.settings,footstep);
  totals.metres+=distance;
  assert(isFree(p.x,p.z,world),'walked through a collider at '+[p.x,p.z]);
  const difference=Math.abs(world.camera.position.y-world.groundHeight(p.x,p.z)-p.standing);
  totals.maxFloorLag=Math.max(totals.maxFloorLag,difference);
  assert(difference<.37,'unexpected floor step at '+[p.x,p.z]);
  return distance;
}
function walkTo(goal,rate,phase){
  const label=phase+' @ '+rate+' Hz → '+goal.id;
  const path=nav.search(p,goal);
  assert(path?.length,'no journal route: '+label);
  for(let i=1;i<path.length;i++){
    const q=path[i];
    let blocked=0,elapsed=0;
    for(;;){
      const dt=rate==='variable'?1/random(13.45,75.02):1/rate;
      const dx=q.x-p.x,dz=q.z-p.z,d=Math.hypot(dx,dz);
      p.aim(Math.atan2(-dx,-dz)-p.yaw,0);
      // Let the walker brake before a tight turn rather than snapping it.
      const forward=Math.min(1,d/(p.crouched?.392:.628));
      const moved=advance(dt,{...idle,forward,run:phase==='run'&&d>2.489});
      const limit=i===path.length-1?.041:.076;
      if(Math.hypot(q.x-p.x,q.z-p.z)<limit)break;
      elapsed+=dt;blocked=moved<.0004?blocked+dt:0;
      if(blocked>.71||elapsed>95)assert.fail('stuck: '+label+' near '+[p.x,p.z]);
    }
  }
  for(let i=0;i<5;i++)advance(.05,idle);
  p.aim(Math.atan2(p.x-goal.x,p.z-goal.z)-p.yaw,0);
  if(goal.walkTo){
    assert(Math.hypot(p.x-goal.x,p.z-goal.z)<=goal.radius,'too far: '+label);
  }else{
    // Geometry and view angle are independent of clue UI / animation state.
    assert(canInspect(p,{...goal,enabled:true,available:null},world),'cannot inspect: '+label);
    if(goal.optional)assert(goal.action(),'cannot read: '+label);
    else assert(world.collect(goal.id),'cannot record: '+label);
  }
  totals.arrivals++;
}
function itinerary(index,rate,phase){
  world.found.clear();observations.reset();p.place(world.spawn);
  p.crouched=phase==='crouch';
  const route=routes[deep?index:Math.floor(index*routes.length/clues.length)];
  const stops=[...clues[index%clues.length],item('giraffe'),...route,...readings];
  for(const stop of stops)walkTo(stop,rate,phase);
  assert.equal(world.found.size,4);
  assert.equal(world.observed.size,readings.length);
  totals.routes++;
}
for(let n=0;n<(deep?routes.length:clues.length);n++){
  if(deep)for(const rate of rates)for(const phase of phases)itinerary(n,rate,phase);
  else itinerary(n,rates[n],phases[n%phases.length]);
}
assert.equal(totals.routes,deep?routes.length*rates.length*phases.length:clues.length);
assert.equal(totals.arrivals,totals.routes*(clues[0].length+1+VIEWPOINTS.length+readings.length));
assert(totals.ripples>0,'route did not exercise a wet step');
console.log('Pass:',JSON.stringify(totals));
