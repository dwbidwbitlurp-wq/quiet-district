import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {Forge} from '../dist/street/forge.js';
import {quarter} from '../dist/street/architecture.js';
import {BREACH_LINTEL,SASH_CENTRES,breachTransmission,missingPane,sashFlux,northReflectedFlux,parlorObserverGain} from '../dist/inside/apertures.js';
import {PARLOR_AIR} from '../dist/inside/scattering.js';
import {illuminateAir} from '../dist/software/beams.js';
import {cameraFrame} from '../dist/software/raster.js';

test('parlor sheets fade from the distant alley, not from either inside view',()=>{
  assert.equal(parlorObserverGain(-25.5),1,'front windows');
  assert.equal(parlorObserverGain(-25.797),1,'ceiling fan');
  assert.equal(parlorObserverGain(-18.4),1,'near entrance');
  assert.ok(Math.abs(parlorObserverGain(-3.96)-.16)<1e-9,'distant alley');
  assert.equal(parlorObserverGain(-42.006),.1,'existing park-facing shade');
  for(let i=0;i<154;i++){
    const z=-18.4+i*.05,a=parlorObserverGain(z),b=parlorObserverGain(z+.05);
    assert.ok(a>=b&&a-b<.009,'soft movement into exterior at '+z);
  }
});

test('Willow’s street-facing apertures have dark recessed backing, not glass pasted onto plaster',()=>{
  const scene=new THREE.Scene();
  const forge=new Forge({THREE,scene,quality:'high',software:false,colliders:[]});
  quarter(forge);
  const quarterRoot=forge.finish();quarterRoot.updateMatrixWorld(true);
  for(const [x,z,width,height,west] of [[14.53,11.4215,10.744,16.56,false],[9.158,6.211,10.422,16.58,true]]){
    const d=new THREE.Vector3(west?1:0,0,west?0:-1);
    const gate=(row,bay,offset)=>{
      const u=(bay-1.5)*width/4+offset;
      const y=4.34+(row+.504)*(height-4.34-.38)/4+.187;
      const eye=new THREE.Vector3(x+(west?-1.6:u),y,z+(west?u:1.6));
      const ray=new THREE.Raycaster(eye,d,0,2);
      return ray.intersectObject(quarterRoot,true).filter(o=>!o.object.material.transparent);
    };
    const [glass,wall]=gate(0,0,.18);
    assert.equal(glass.object.material.name,'District / slum');
    assert.ok(glass.distance>1.82&&glass.distance<1.90);
    assert.ok(wall.distance-glass.distance>.01&&wall.distance-glass.distance<.10);
    const solid=gate(0,0,-1.185)[0];
    assert.ok(solid&&solid.distance<1.63,'plaster must join the side of each aperture');
  }
  // An actually missing pane has no glass sample along a ray through its
  // open centre. The inaccessible room is shaded behind it in both views.
  const h=4.34+1.504*(16.56-4.34-.38)/4+.187;
  const eye=new THREE.Vector3(14.53-1.5*10.744/4+.18,h,13.0215);
  const clip=new THREE.Raycaster(eye,new THREE.Vector3(0,0,-1),0,2);
  const open=clip.intersectObject(quarterRoot,true).filter(o=>!o.object.material.transparent);
  assert.equal(open[0].object.material.name,'District / flat');
  assert.ok(open[0].distance>1.82);
});

test('parlor transmission follows the jagged lintel, the repaired sash bars and empty shards',()=>{
  for(const [x,h] of BREACH_LINTEL.slice(1,-1)){
    assert.equal(breachTransmission(x,h-.16),1);
    assert.equal(breachTransmission(x,h+.16),0);
    assert.ok(Math.abs(.5-breachTransmission(x,h))<1e-10);
  }
  assert.equal(breachTransmission(-12.72,-1),0);
  assert.ok(northReflectedFlux(-10.55,2.52)<.005,'wood glazing bars keep just a trace of bounce');
  const left=SASH_CENTRES[0];
  const shard=left-1.15+2.3/6;
  const full=left-1.15+2.3/6+2.3/3;
  assert.ok(missingPane(0,0,0)&&!missingPane(0,0,1)&&missingPane(1,3,0));
  assert.ok(sashFlux(shard,1.395)>1.3*sashFlux(full,1.395), 'an empty pane transmits more sky');
  assert.ok(northReflectedFlux(-13.182,2.8)>northReflectedFlux(full,1.395)*3);
});

test('cool air and amber glass use separate depth-terminated channels',()=>{
  assert.equal(PARLOR_AIR.filter(p=>p.filtered).length,1);
  const camera=new THREE.PerspectiveCamera(64,1,.05,580);
  const n=8;
  const f={width:n,height:n,pixels:new Uint32Array(n*n),depth:new Float32Array(n*n),role:new Uint8Array(n*n)};
  camera.position.set(-12.49,1.78,-20.4);camera.lookAt(-12.855,2.215,-28.663);
  cameraFrame(f,camera,2,1,{});f.hw=f.hh=4.5;
  const channels=dist=>{
    f.depth.fill(1/dist);
    const warm=new Float32Array(1),cold=new Float32Array(1);
    illuminateAir(f,false,warm,1,1,1,cold);
    return [warm[0],cold[0]];
  };
  const [warm,cool]=channels(40);
  assert.ok(cool>3*warm&&cool>85);
  assert.deepEqual(channels(.44),[0,0]);
});
