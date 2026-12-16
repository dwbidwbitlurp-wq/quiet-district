import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {addLamp,prepareView} from '../dist/engine/graphics.js';
import {Walker} from '../dist/engine/physics.js';
import {prepareScene} from '../dist/software/scene.js';
import {cameraFrame,drawWorld} from '../dist/software/raster.js';
import {finishLight} from '../dist/software/light.js';

function fixture(){
  const camera=new THREE.PerspectiveCamera(90,1,.045,580);
  const ctx={THREE,camera,scene:new THREE.Scene(),air:{},renderer:{},
    settings:{motion:true},mode:'title',colliders:[],groundHeight:()=>0,
    spawn:{x:0,z:0,pitch:0,yaw:Math.PI*2-.005}};
  ctx.scene.add(camera);
  const player=ctx.player=new Walker(ctx), spot=addLamp(ctx);
  ctx.flashlight.visible=true;
  ctx.mode='play';
  function draw(dt){
    player.syncCamera(ctx.settings);
    const pose=camera.matrixWorld.clone();
    prepareView(ctx,dt);
    assert.ok(camera.matrixWorld.equals(pose),'lamp changed camera');
    const {x,y,z}=ctx.flashlight.axis, target=spot.target.position;
    assert.ok(Math.hypot(x,y)/z<=.052001,'beam exceeds three degrees');
    assert.ok(Math.abs((target.x-.02)/6.35+x/z)<1e-10);
    assert.ok(Math.abs((target.y+.04)/6.35+y/z)<1e-10);
    return [-x/z,-y/z];
  }
  draw(.001);
  return {ctx,player,draw,spot};
}

test('shoulder lag crosses north and settles at the same rate on touch and desktop',()=>{
  for(const hz of [15,24,30,60,120,240])for(const speed of [1.74,.02]){
    const {player,draw}=fixture();
    let offset;
    for(let i=0;i<hz;i++){player.aim(speed/hz,0);offset=draw(1/hz);}
    assert.ok(Math.abs(offset[0]-speed*.02*(1-Math.exp(-16)))<1e-8);
    for(let i=0;i<hz;i++)offset=draw(1/hz);
    assert.ok(!offset[0]&&!offset[1]);
  }
});

test('turn, stride, toggle and pause change neither aim nor light count; photos and motion-off are still',()=>{
  const {ctx,player,draw,spot}=fixture();
  player.aim(-2.2,.83);
  const turn=draw(1/60);
  assert.ok(turn[0]<0&&turn[1]<0);
  ctx.mode='photo';draw(0);
  assert.deepEqual(ctx.flashlight.axis.toArray(),[0,0,1]);
  ctx.mode='play';player.amplitude=1;
  const a=draw(1/30);
  player.walkCycle=Math.PI;
  const b=draw(1/30);
  assert.ok(a[0]>0&&b[0]<0,'shoulder should transfer weight');
  ctx.settings.motion=false;
  for(const mode of ['play','pause','play']){
    ctx.mode=mode;player.aim(.37,.08);draw(.03);
    assert.deepEqual(spot.target.position.toArray(),[.02,-.04,-6.5]);
  }
  player.stop();ctx.settings.motion=true;
  ctx.flashlight.visible=false;draw(.01);assert.equal(spot.intensity,0);
  ctx.flashlight.visible=true;assert.equal(spot.intensity,33);
  assert.ok(draw(.01)[1]<0,'switch rises from the shoulder');
  assert.equal(ctx.camera.children.filter(c=>c.isLight&&c.visible).length,1);
});

test('Canvas reuses fixed walls, but never a stale beam across a turn or its return to centre',()=>{
  const {ctx,draw,player}=fixture();
  const wall=new THREE.Mesh(new THREE.PlaneGeometry(10,10),
    new THREE.MeshBasicMaterial({color:0x303030}));
  wall.position.z=-2;
  ctx.scene.add(wall);
  const world=prepareScene(ctx.scene,THREE);
  const n=128*128, f={width:128,height:128,pixels:new Uint32Array(n),
    depth:new Float32Array(n),role:new Uint8Array(n)};
  let stamp=0;
  function read(){
    ctx.scene.updateMatrixWorld(true);
    cameraFrame(f,ctx.camera,2,++stamp,ctx);
    drawWorld(f,world);finishLight(f,ctx,1.15);
    return f.pixels[64*128+86]&255;
  }
  player.aim(.145,.08);draw(.02);
  const first=read();
  for(let i=0;i<5;i++)assert.equal(read(),first);
  assert.ok(f.reused>0);
  draw(1/30);
  const middle=read();
  for(let i=0;i<30;i++)draw(1/30);
  const centre=read();
  assert.ok(first>middle&&middle>centre);
  assert.ok(f.reused>0);
  ctx.settings.motion=false;draw(0);assert.equal(read(),centre);
});
