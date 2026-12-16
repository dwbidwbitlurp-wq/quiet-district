/** Build the shipping world without a DOM, image decoder or hardware GPU. */
import * as THREE from '../dist/vendor/three.module.js';
import {Walker} from '../dist/engine/physics.js';
import {CLUES,defaultSettings,complete} from '../dist/engine/story.js';
import {buildAtmosphere} from '../dist/atmosphere.js';
import {buildStreet} from '../dist/street.js';
import {buildInteriors} from '../dist/interiors.js';
import {buildGiraffe} from '../dist/giraffe.js';

export function makeWorld({quality='high',software=false}={}) {
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(64,1.6,.045,580);scene.add(camera);
  const ctx={
    THREE,scene,camera,quality,software,mode:'play',
    settings:{...defaultSettings(),quality},colliders:[],interactables:[],landmarks:[],updates:[],
    onQuality:[],vegetation:[],spawn:{x:0,z:32,yaw:0,pitch:.018},
    bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},
    groundHeight:()=>0,clues:CLUES,found:new Set(),events:[],time:0,elapsed:0,distance:0,
    flashlight:{visible:false},invalidate(){},
    isFound:id=>ctx.found.has(id),
    collect:id=>{
      if(id==='giraffe'&&!complete(ctx.found))return false;
      if(!ctx.found.has(id))ctx.events.push([id,ctx.elapsed]);
      ctx.found.add(id);return true;
    }
  };
  ctx.player=new Walker(ctx);
  ctx.air=buildAtmosphere(ctx);
  ctx.street=buildStreet(ctx);
  ctx.interiors=buildInteriors(ctx);
  ctx.animal=buildGiraffe(ctx);
  ctx.air.finishWorld();
  ctx.player.place(ctx.spawn);
  ctx.player.syncCamera(ctx.settings);
  return ctx;
}
