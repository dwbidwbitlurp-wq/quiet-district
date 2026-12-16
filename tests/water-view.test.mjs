import test from 'node:test';
import assert from 'node:assert/strict';
import {CAR_PLOTS,PUDDLES,localToWorld} from '../dist/street/layout.js';
import {wetAt} from '../dist/street/terrain.js';
import {streetReach,streetHaze} from '../dist/street/rain-view.js';
import {vaporOpacity,STRATA} from '../dist/atmosphere/volume.js';

const car=CAR_PLOTS.find(p=>p.id==='moss');
const trace=(x,z,X,Y,Z)=>{
  const d=Math.hypot(X-x,Y-.018,Z-z);
  const ray=[x,z,(X-x)/d,(Y-.018)/d,(Z-z)/d];
  return {d,reach:streetReach(...ray,23),haze:streetHaze(...ray,d)};
};

test('the entire first pool faces the same two sides of the reflected vehicle',()=>{
  const [panelX,panelZ]=localToWorld(car.w*.5,-1.5,car.x,car.z,car.yaw);
  const c=Math.cos(car.yaw),s=Math.sin(car.yaw);
  let count=0;
  for(let z=26;z<30;z+=.075)for(let x=-3;x<1.6;x+=.075){
    if(wetAt(x,z)!==PUDDLES[0])continue;
    const dx=x-car.x,dz=z-car.z;
    assert.ok(c*dx-s*dz>car.w*.5&&s*dx+c*dz< -car.d*.5);
    const panel=trace(x,z,panelX,1.08,panelZ);
    assert.ok(Math.abs(panel.d-panel.reach)<1e-5);
    assert.equal(panel.haze,0);
    const wall=trace(x,z,5.15,12.48,3.749);
    assert.ok(Math.abs(wall.d-wall.reach)<1e-5);
    assert.ok(wall.haze>0&&wall.haze<vaporOpacity(STRATA.street[7]*wall.d));
    count++;
  }
  assert.ok(count>1000);
});

test('high sky, nearby rays and the opposite street stay clear of reflected mist',()=>{
  const {x,z}=PUDDLES[0];
  for(const [a,b,c] of [[0,33,3.749],[-3,1.4,23],[.5,1.4,38],[.5,2.1,14.4]]){
    assert.equal(trace(x,z,a,b,c).haze,0);
  }
  assert.equal(trace(x,z,0,33,3.749).reach,23);
  assert.equal(trace(x,z,.5,1.4,38).reach,23);
  for(let j=0;j<=96;j++){
    const angle=Math.PI*j/48;
    const d=streetReach(x,z,.8*Math.sin(angle),.6,.8*Math.cos(angle),23);
    assert.ok(Number.isFinite(d)&&d>0&&d<60);
  }
});
