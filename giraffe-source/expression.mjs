// Optical QA: measure how much of the near eye is visible through a bow.
// Rays hit the actual face and articulated eyelid, not a head bounding sphere.
import * as T from '../dist/vendor/three.module.js';
import {Walker} from '../dist/engine/physics.js';
import {screenFov} from '../dist/engine/graphics.js';
import {createEncounter} from '../dist/engine/encounter.js';
const {buildGiraffe}=await import(process.env.STAGE==='1'?'./work/stage/dist/giraffe.js':'../dist/giraffe.js');
const env=process.env;
const shots={
  meadow:[4,-43,.28],step:[4.35,-44.95,.24],close:[4.15,-45.67,.35],under:[4.4,-46.8,.67],
  front:[1.5,-47.87,.22],nose:[2.78,-47.5,.34],rear:[9.6,-49.35,.20],east:[8.95,-44.7,.26],
  back:[5.5,-52.55,.27],far:[4.23,-42.55,.21],crouch:[4.35,-44.95,.35,1.06],inspect:[4.13,-44.2,.41]
};
const width=+env.WIDTH||960,height=+env.HEIGHT||540,aspect=width/height;
const camera=new T.PerspectiveCamera(screenFov(+env.FOV||64,aspect),aspect,.045,580);
const scene=new T.Scene();scene.add(camera);
const lite=env.LOW==='1';
const ctx={THREE:T,scene,camera,mode:'play',settings:{motion:true,follow:true},
  spawn:{x:0,z:32,yaw:0,pitch:.018},updates:[],groundHeight:()=>0,renderer:{software:lite},software:lite};
const player=ctx.player=new Walker(ctx);
const animal=ctx.giraffe=buildGiraffe(ctx),follow=createEncounter(ctx);
const rate=+env.RATE||30,dt=1/rate,rc=new T.Raycaster();
const ray=new T.Vector3(),v=new T.Vector3(),tip=new T.Vector3(),ear=new T.Vector3();
const eyes=animal.skull.children.filter(s=>s.name==='Глаз');
function eyeVisibility(eye) {
  const lens=eye.children.find(s=>s.name==='Радужка');
  if(!lens?.visible)return null;
  const fringe=eye.children.find(s=>s.name.startsWith('Подвижные'));
  const side=Math.sign(eye.position.z);
  let live=0,minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const x of [-.027,-.013,0,.013,.027])for(const y of [-.010,0,.010]) {
    const z=.0259-.0144*(x/.047)**2-.0107*(y/.031)**2-x*.155;
    v.set(x,y,side*z);
    lens.localToWorld(v);
    ray.copy(v).sub(camera.position);
    const depth=ray.length();
    rc.far=depth-.0007;rc.set(camera.position,ray.normalize());
    const hit=rc.intersectObject(animal.face,false).length||rc.intersectObject(fringe,false).length;
    if(hit)continue;
    v.project(camera);
    if(Math.abs(v.x)>1||Math.abs(v.y)>1||v.z>1)continue;
    minX=Math.min(minX,v.x);maxX=Math.max(maxX,v.x);minY=Math.min(minY,v.y);maxY=Math.max(maxY,v.y);
    live++;
  }
  return !live?{area:0,ratio:0}:{area:(maxX-minX)*width*.5*(maxY-minY)*height*.5,ratio:live/15};
}
const r=x=>Math.round(x*100)/100;
function inspect(t,name) {
  scene.updateMatrixWorld(true);
  const local=animal.skull.worldToLocal(camera.position.clone());
  const approach=Math.atan2(local.z,-local.x);
  const visible=eyes.map(eyeVisibility);
  const best=visible.filter(Boolean).sort((a,b)=>b.area-a.area)[0];
  const tip0=tip.set(-.6,-.16,0);animal.skull.localToWorld(tip0);
  const distance=tip.distanceTo(camera.position);
  tip.project(camera);
  ear.set(.006,.186,.021);animal.gesture.root.localToWorld(ear);ear.project(camera);
  return {name,t:r(t),range:r(distance),yaw:r(approach),iris:best?r(best.ratio):'-',pixels:best?r(best.area):'-',
    noseX:r(.5+.5*tip.x),noseY:r(.5-.5*tip.y),handX:r(.5+.5*ear.x),handY:r(.5-.5*ear.y)};
}
const tick=()=>{ctx.elapsed+=dt;player.syncCamera(ctx.settings);animal.update(dt,ctx.elapsed);follow.update(dt);};
const steps=(env.STEPS||'2.52,3.8').split(',').map(Number).sort((a,b)=>a-b);
const poses=process.argv.slice(2);
const results=[];
for(const name of poses.length?poses:Object.keys(shots)) {
  const [x,z,pitch=0,h=1.64]=shots[name]||name.split(',').map(Number);
  follow.cancel();ctx.mode='title';animal.update(.01,ctx.elapsed||0);ctx.mode='play';
  const item=animal.interaction;
  player.place({x,z,yaw:Math.atan2(x-item.x,z-item.z),pitch});player.standing=h;
  ctx.elapsed=+env.T||7;
  for(let i=0;i<rate*2;i++)tick();
  follow.start(item);item.action();
  let idx=0;
  for(const at of steps){
    while(idx<Math.round(at*rate)){tick();idx++;}
    results.push(inspect(at,name));
  }
}
if(env.DETAIL&&env.PROBE){
  const [cx,cy,cz,tx,ty,tz,fov=38]=env.DETAIL.split(',').map(Number);
  const position=animal.skull.localToWorld(new T.Vector3(cx,cy,cz));
  const target=animal.skull.localToWorld(new T.Vector3(tx,ty,tz));
  camera.position.copy(position);camera.fov=fov;camera.updateProjectionMatrix();camera.lookAt(target);
  camera.updateMatrixWorld();animal.gesture.root.visible=false;
  for(const sample of env.PROBE.split(';')){
    const [x,y]=sample.split(',').map(Number);
    rc.far=10;
    rc.setFromCamera(new T.Vector2(2*x/width-1,1-2*y/height),camera);
    const hits=rc.intersectObject(animal.skull,true).filter(h=>h.object.visible).slice(0,4);
    console.log(x,y,hits.map(h=>[h.object.name,h.faceIndex,r(h.distance*1000),animal.skull.worldToLocal(h.point).toArray().map(a=>Math.round(a*1000))]));
  }
}
console.table(results);
const valid=results.filter(s=>s.pixels!=='-');
console.log('open eyes',valid.length,'partially visible',valid.filter(s=>s.iris>=.55).length,'over 14 pixels²',valid.filter(s=>s.pixels>14).length);

