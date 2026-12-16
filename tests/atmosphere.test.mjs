import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {registerLayout} from '../dist/street/layout.js';
import {isFree, moveDisk, canInspect} from '../dist/engine/physics.js';
import {districtNavigator} from '../dist/journalRoute.js';
import {CLUES} from '../dist/engine/story.js';
import {buildAtmosphere} from '../dist/atmosphere.js';
import {bakeSky, adjustSoftwareRidge} from '../dist/atmosphere/softwareSky.js';
import {makeSwifts} from '../dist/atmosphere/swifts.js';
import {paintMeadow} from '../dist/atmosphere/meadow.js';
import {makeBrush} from '../dist/atmosphere/brush.js';

const make = (q='high',webgl=false)=>{
  const ctx={
    THREE, scene:new THREE.Scene(), camera:new THREE.PerspectiveCamera(64,1.8,.05,160),
    renderer:{isWebGLRenderer:webgl,shadowMap:{},capabilities:{maxTextureSize:2048}},
    colliders:[],bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},quality:q
  };
  ctx.camera.position.set(0,1.64,32);
  const air=buildAtmosphere(ctx);
  registerLayout(ctx);
  ctx.vegetation.push(
    {type:'grass',x:5.1,y:.04,z:-7,width:.8,depth:2.6,height:.39,density:1.04},
    {type:'grass',x:12.71,y:1.127,z:-28.54,width:.19,depth:.19,height:.34,density:1.85,flowers:.81},
    {type:'ivy',x:-14.9,y:4.15,z:-28.8,width:1.35,height:3.71,dx:0,dz:1},
    {type:'ivy',x:5.93,y:9.51,z:-18.18,width:3.1,height:8.87,dx:-1,dz:0,density:1.1}
  );
  air.finishWorld();
  return {air,ctx};
};
const counted = (g)=>{
  let triangles=0;
  g.traverseVisible(o=>{if(o.geometry){
    const a=o.geometry;
    triangles+=Math.min(a.drawRange.count,a.index.count)/3;
  }});
  return triangles;
};
test('foliage is deterministic, finite, indexed, bounded by quality, and can be unmounted',()=>{
  const {ctx,air}=make();
  const stats=air.flora.stats;
  assert.ok(stats.woodTriangles<63000);
  assert.ok(stats.clumps>=7000);
  assert.ok(stats.ivy>=2);
  assert.ok(stats.trees>=30);
  const original=ctx.colliders.length;
  air.finishWorld(); // Must be safe if the engine finishes a second load pass.
  assert.equal(ctx.colliders.length,original);
  air.flora.parent.traverse(o=>{
    if(!o.geometry)return;
    const g=o.geometry;
    assert.ok(g.boundingSphere && Number.isFinite(g.boundingSphere.radius));
    const total=g.getAttribute('position').count;
    for(const a of Object.values(g.attributes)){
      assert.equal(a.count,total);
      if(a.array instanceof Float32Array) assert.ok(a.array.every(Number.isFinite));
    }
    assert.ok(g.index.array.every(k=>k>=0&&k<total));
    if(g.attributes.flex){
      assert.ok(g.getAttribute('uv').normalized);
      assert.ok(g.attributes.color.normalized);
      assert.ok(g.attributes.normal.normalized);
      assert.ok(o.material.alphaTest>0);
      assert.ok(g.index.count%6===0);
    }
  });
  const scene=[]; let time=0;
  for(const q of ['low','medium','high']){
    air.setQuality(q); air.update(time+=.1,.1);
    scene.push(counted(air.flora.parent));
    assert.equal(ctx.renderer.shadowMap.enabled,q!=='low');
    assert.equal(ctx.colliders.length,original);
  }
  assert.ok(scene[0]<scene[1]&&scene[1]<scene[2]);
  const all=ctx.colliders.filter(c=>c.source==='tree');
  const twin=make('medium');
  assert.deepEqual(twin.ctx.colliders.filter(c=>c.source==='tree'),all);
  assert.deepEqual(twin.air.flora.stats,stats);
  twin.air.dispose();
  air.dispose();
  assert.equal(ctx.scene.children.length,0);
  assert.equal(ctx.colliders.filter(c=>c.source==='tree').length,0);
});
test('WebGL loss retires both sun targets before the next renderer reuses the same light',()=>{
  const canvas=new THREE.EventDispatcher();
  const renderer={isWebGLRenderer:true,domElement:canvas,shadowMap:{},capabilities:{maxTextureSize:2048}};
  const air=buildAtmosphere({THREE,renderer,scene:new THREE.Scene(),quality:'high'});
  const shadow=air.sun.shadow;
  let count=0;
  function attach(){
    for(const key of ['map','mapPass']){
      const n=shadow.mapSize.x;
      shadow[key]=new THREE.WebGLRenderTarget(n,n);
      shadow[key].addEventListener('dispose',()=>count++);
    }
    shadow.needsUpdate=false;
  }
  const lose=()=>canvas.dispatchEvent({type:'webglcontextlost'});
  attach();lose();lose();
  assert.equal(count,2);
  assert.equal(shadow.map,null);
  assert.equal(shadow.mapPass,null);
  assert.equal(shadow.needsUpdate,true);
  assert.equal(renderer.shadowMap.enabled,true);
  assert.equal(shadow.mapSize.x,2048);
  air.setQuality('high');attach();
  air.setQuality('medium');
  assert.equal(count,4);
  assert.equal(shadow.mapSize.x,1024);
  attach();air.setQuality('high');
  assert.equal(count,6);
  attach();air.dispose();lose();
  assert.equal(count,8,'listener detached on disposal');
});

test('switching a phone to low releases shadow maps even when the requested size is unchanged',()=>{
  const renderer={shadowMap:{},capabilities:{maxTextureSize:1024}};
  const air=buildAtmosphere({THREE,renderer,scene:new THREE.Scene(),quality:'medium'});
  const shadow=air.sun.shadow;
  assert.equal(shadow.mapSize.x,1024);
  let releases=0;
  for(const key of ['map','mapPass']){
    shadow[key]=new THREE.WebGLRenderTarget(1024,1024);
    shadow[key].addEventListener('dispose',()=>releases++);
  }
  air.setQuality('medium');
  assert.equal(releases,0);
  air.setQuality('low');
  assert.equal(shadow.map,null);
  assert.equal(shadow.mapPass,null);
  assert.equal(releases,2);
  assert.equal(renderer.shadowMap.enabled,false);
  shadow.needsUpdate=false;
  air.setQuality('high');
  assert.equal(renderer.shadowMap.enabled,true);
  assert.equal(shadow.needsUpdate,true);
  assert.equal(shadow.mapSize.x,1024,'still respects the device limit');
  air.dispose();
  assert.equal(releases,2);
});

test('all paths remain usable with tree colliders: both bypasses, all clues and the giraffe',()=>{
  const {ctx,air}=make('low');
  for(const x of [-6.42,7]){
    const p={x,z:16.5};assert.ok(isFree(x,p.z,ctx));
    moveDisk(p,0,-6,ctx);assert.ok(Math.abs(p.z-10.5)<.001);
  }
  const route=districtNavigator(ctx);
  let p={x:0,z:32};
  for(const clue of [...CLUES,{id:'giraffe',x:6,z:-48,radius:4.5}]){
    const path=route.search(p,clue);
    assert.ok(path && path.length>1,clue.id);
    for(const waypoint of path.slice(1)){
      moveDisk(p,waypoint.x-p.x,waypoint.z-p.z,ctx);
      assert.ok(Math.hypot(p.x-waypoint.x,p.z-waypoint.z)<.02);
    }
    p.yaw=Math.atan2(p.x-clue.x,p.z-clue.z);
    assert.ok(canInspect(p,clue,ctx));
    ctx.camera.position.set(p.x,1.64,p.z);
    air.update(24,.016);
    assert.ok(air.fog.density>.006 && air.fog.density<.025);
  }
  air.dispose();
});
test('software sky is opaque, cached, softly overcast and has no wrap seam',()=>{
  const sky=bakeSky();
  assert.equal(sky.width,1024);assert.equal(sky.height,512);
  assert.equal(bakeSky().pixels,sky.pixels);
  assert.ok(sky.pixels instanceof Uint32Array);
  assert.ok(sky.pixels.every(x=>x>>>24===255));
  let seam=0;
  for(let j=0;j<sky.height;j++){
    const i=j*sky.width;
    const f=sky.pixels[i]&255, l=sky.pixels[i+sky.width-1]&255;
    seam+=Math.abs(f-l);
  }
  assert.ok(seam/sky.height<2);
  const ridge=sky.pixels.slice();
  adjustSoftwareRidge(.1);
  assert.ok(sky.pixels.some((p,i)=>p!==ridge[i]),'cloud cover over the street');
  assert.ok(sky.pixels.every(x=>x>>>24===255));
  assert.deepEqual(sky.pixels.subarray(sky.pixels.length/2),ridge.subarray(ridge.length/2));
  adjustSoftwareRidge(1);
  assert.deepEqual(sky.pixels,ridge,'the mountain remains at full resolution over the pond');
});
test('procedural sound can be disabled or absent without breaking the walk',()=>{
  const {air}=make();
  air.setVolume(0,0,0);
  if(!globalThis.AudioContext&&!globalThis.webkitAudioContext)
    assert.equal(air.unlockAudio(),false);
  for(const key of ['running','step','toggle','clue','finale'])air.playSound(key);
  air.suspendAudio();
  air.dispose();
});

test('individual blades stream in one bounded batch on all quality presets',()=>{
  const {ctx,air}=make();
  const grass=air.flora.parent.children.find(o=>o.isInstancedMesh);
  assert.ok(grass);
  const spans=[];
  let t=0;
  for(const q of ['low','medium','high']){
    air.setQuality(q);
    let peak=0;
    for(let z=-68;z<=36;z+=4)for(let x=-30;x<=30;x+=4){
      ctx.camera.position.set(x,1.64,z);air.update(t+=.016,.016);
      assert.ok(grass.count>=0&&grass.count<grass.instanceMatrix.count);
      peak=Math.max(peak,grass.count);
      if(grass.count){
        const m=grass.instanceMatrix.array;
        const maxRange=q==='low'?4.85:q==='medium'?6.15:7.95;
        for(let i=0;i<grass.count;i++){
          const a=i*16;
          assert.ok(Math.hypot(m[a+12]-x,m[a+14]-z)<=maxRange);
          assert.ok(m[a+5]>0&&m[a+15]===1);
        }
      }
    }
    spans.push(peak*grass.geometry.drawRange.count/3);
  }
  assert.ok(spans[0]<spans[1]&&spans[1]<spans[2]);
  assert.ok(spans[0]<8000&&spans[2]<39000);
  const version=grass.instanceMatrix.version;
  ctx.camera.position.x+=.053;air.update(t+=.016,.016);
  assert.equal(grass.instanceMatrix.version,version,'stationary camera requires no buffer upload');
  air.dispose();
});

test('the bright mist is localized beyond the canopy, not a global fog override',()=>{
  const {ctx,air}=make('medium');
  ctx.camera.position.set(3.54,1.64,-37.4);
  ctx.camera.lookAt(5,2.4,-48);
  air.update(0,.01);
  const entering=air.fog.density;
  assert.equal(air.mist,1,'lens sees the full bank of mist from the centre of the arch');
  ctx.lens={supported:true};air.update(0,0);
  assert.ok(air.fog.density<entering-.009,'only a supported film pass moves light out of the broad fog');
  delete ctx.lens;air.update(0,0);
  assert.equal(air.fog.density,entering,'no lens means the original broad fog');
  ctx.lens={supported:false};air.update(0,0);
  assert.ok(Math.abs(air.fog.density-entering-.0032)<1e-8,'the ordinary explicit fallback retains its slight compensation');
  delete ctx.lens;
  ctx.camera.lookAt(12,1.64,-42.5);air.update(1,0);
  assert.ok(air.mist>0&&air.mist<1,'photo rotations blend without advancing time');
  ctx.camera.lookAt(5,2.4,-20);air.update(1,.01);
  assert.equal(air.mist,0,'no lens adjustment when facing the street');
  const opacity=1-Math.exp(-((30*entering)**2));
  assert.ok(opacity>.48&&opacity<.58,'a soft tree line still visible thirty metres into the fog');
  assert.ok(entering>1.6*air.fog.density&&air.fog.density<.019);
  ctx.camera.position.set(4.05,1.64,-46.5);
  ctx.camera.lookAt(5,2.4,-48);air.update(3,.01);
  assert.ok(air.fog.density<.019,'walking into the clearing removes the mist');
  assert.equal(air.mist,0);
  ctx.camera.position.set(-12,1.64,-39);air.update(4,.01);
  assert.ok(air.fog.density<.014,'pond skyline remains clear');
  air.dispose();
});

test('the lowering muzzle is visible through the plants from the chapel and main trails',()=>{
  const {ctx,air}=make('high',true);
  const point=new THREE.Vector3(),matrix=new THREE.Matrix4();
  const verify=p=>{
    if(p.x<3||p.x>10||p.z< -49||p.z> -43||p.y>4.7)return;
    // Lowest crouched camera is 1.06 minus .021 metres of bob. The
    // visitor's face is higher throughout the bow. Include all cards,
    // not just the vertices visible at the current detail setting.
    assert.ok(p.y<1,`clear the crouched eye at ${p.x}, ${p.y}, ${p.z}`);
  };
  let samples=0;
  for(const [x,z] of [[6.8,-44.2],[8.15,-45.28],[9.14,-46.17],
    [4.1,-43.1],[5.68,-45.12],[3.68,-44.28]]){
    ctx.camera.position.set(x,1.06,z);ctx.camera.lookAt(5,1.8,-45.83);air.update(2.46,0);
    air.flora.parent.traverse(o=>{
      const p=o.geometry?.attributes.position;
      if(!p)return;
      if(o.isInstancedMesh){
        for(let i=0;i<o.count;i++){
          o.getMatrixAt(i,matrix);
          for(let j=0;j<p.count;j++)verify(point.fromBufferAttribute(p,j).applyMatrix4(matrix));
          samples++;
        }
      }else if(o.geometry.attributes.flex && x===6.8){
        for(let i=0;i<p.count;i++)verify(point.fromBufferAttribute(p,i));
      }
    });
  }
  assert.ok(samples>200);
  air.dispose();
});

test('both poses see through the canopy at the main and eastern glade openings',()=>{
  const {air}=make();
  // Conservatively treat every canopy cutout as solid, even the holes
  // between individual leaves. The muzzle rises on the second pose.
  const tri=Array.from({length:4},()=>new THREE.Vector3());
  const rays=[];
  for(const [x,z] of [[4,-38.9],[5.3,-39],[7.085,-38.43],[7.085,-37.85],[7.085,-36.95]]){
    for(const y of [1.64,1.06])for(const point of [
      [4.43,4.52,-47.72],[4.13,4.34,-47.69],[4.61,4.51,-47.69],[4.77,3.8,-47.64]
    ]){
      const eye=new THREE.Vector3(x,y,z),goal=new THREE.Vector3(...point);
      const distance=eye.distanceTo(goal);
      rays.push({distance,ray:new THREE.Ray(eye,goal.sub(eye).normalize())});
    }
  }
  const hit=new THREE.Vector3();
  let tested=0;
  for(const mesh of air.flora.parent.children){
    if(mesh.userData.softwareGrass||!mesh.geometry?.attributes.flex)continue;
    const p=mesh.geometry.attributes.position;
    for(let i=0;i<p.count;i+=4){
      if(p.getZ(i)>-34||p.getZ(i)<-51||p.getX(i)<1||p.getX(i)>10)continue;
      for(let j=0;j<4;j++)tri[j].fromBufferAttribute(p,i+j);
      for(const {distance,ray} of rays){
        tested++;
        if(ray.intersectTriangle(tri[0],tri[1],tri[2],false,hit)||
           ray.intersectTriangle(tri[2],tri[1],tri[3],false,hit)){
          const d=hit.distanceTo(ray.origin);
          assert.ok(d<.28||d>=distance,'overhang at '+hit.toArray().join(', '));
        }
      }
    }
  }
  assert.ok(tested>1000);
  air.dispose();
});

test('flowers on the potting bench stay rooted above a crouched visitor',()=>{
  const {ctx,air}=make('high',true);
  ctx.camera.position.set(12.702,1.06,-27.68);
  ctx.camera.lookAt(12.69,1.34,-28.55);
  air.update(9,.016);
  let roots=0,tips=0;
  air.flora.parent.traverse(o=>{
    const attr=o.geometry?.attributes;
    if(!attr?.flex)return;
    const {position:p,flex}=attr;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)-12.71,z=p.getZ(i)+28.54;
      if(Math.abs(x)>.4||Math.abs(z)>.4||p.getY(i)<1.07||p.getY(i)>1.87)continue;
      assert.ok(flex.getX(i)<.09,'upper leaves move in the breeze, not with the player');
      if(p.getY(i)>1.15)tips++;
      else {roots++;assert.ok(Math.hypot(x,z)<.18,'roots remain inside the pot');}
    }
  });
  assert.ok(roots>=2&&tips>=2);
  air.dispose();
});

test('WebGL vegetation follows camera turns in photo mode and all casters return for shadow refresh',()=>{
  const {ctx,air}=make('medium',true);
  const root=air.flora.parent,cam=ctx.camera;
  const cells=root.children.filter(o=>!o.isInstancedMesh);
  const casters=cells.filter(o=>o.castShadow);
  const flowers=root.children.find(o=>o.name.includes('ромашки'));
  assert.equal(cells.length,4,'crowns, two ground zones, wood');
  assert.equal(casters.length,2);
  assert.equal(root.children.length,6,'one instanced tuft draw, plus close flowers only on high');
  assert.ok(flowers&&air.flora.stats.flowerHeads>250);
  assert.ok(flowers.geometry.index.count<=240);
  const lengths=()=>cells.map(o=>o.visible?o.geometry.drawRange.count:0);
  const versions=()=>cells.map(o=>o.geometry.index.version);
  const full=()=>{
    for(const o of casters){
      assert.equal(o.visible,true);
      assert.equal(o.geometry.drawRange.count,o.geometry.index.count);
    }
  };
  const check=()=>{
    for(const o of cells)if(o.visible){
      const {index,drawRange,attributes}=o.geometry;
      assert.ok(drawRange.count>0 && drawRange.count<=index.count);
      assert.equal(drawRange.count%3,0);
      assert.equal(index.usage,THREE.DynamicDrawUsage);
      assert.ok(index.array.subarray(0,drawRange.count).every(k=>k<attributes.position.count));
    }
  };
  air.update(0,0);full();
  for(const q of ['medium','high','low','high']){
    air.setQuality(q);air.update(2,0);
    if(q!=='low')full();
    air.sun.shadow.needsUpdate=false;
    cam.position.set(0,1.64,32);cam.lookAt(0,2,-20);
    cam.aspect=1.8;cam.fov=64;cam.updateProjectionMatrix();air.update(2,0);
    const lookingNorth=lengths(),firstVersions=versions();
    assert.equal(flowers.visible,q==='high');
    assert.equal(flowers.count>0,q==='high');
    assert.ok(flowers.count<flowers.instanceMatrix.count);
    assert.ok(flowers.instanceMatrix.array.every(Number.isFinite));
    check();
    assert.ok(lookingNorth.some(Boolean));
    for(let i=0;i<5;i++)air.update(2,0);
    assert.deepEqual(versions(),firstVersions,'no redundant buffer upload in a still photo');
    cam.lookAt(0,2,64);air.update(2,0);
    assert.notDeepEqual(lengths(),lookingNorth,'a 180 degree turn with time paused must refresh geometry');
    cam.lookAt(0,2,-20);air.update(2,0);assert.deepEqual(lengths(),lookingNorth);
    cam.aspect=.45;cam.fov=44;cam.updateProjectionMatrix();air.update(2,0);
    assert.ok(lengths().reduce((a,b)=>a+b)<lookingNorth.reduce((a,b)=>a+b));
    check();
    cam.position.set(4.5,1.64,-40);cam.lookAt(4,3,-48);air.update(2,0);
    assert.notDeepEqual(lengths(),lookingNorth);
    check();
    const visible=lengths();
    air.refreshShadows();air.update(2,0);
    if(q!=='low')full();else assert.deepEqual(lengths(),visible);
    air.sun.shadow.needsUpdate=false;air.update(2,0);
    assert.deepEqual(lengths(),visible);
  }
  air.dispose();
});

test('motion reduction freezes visual time without jumping after re-enabling',()=>{
  const {ctx,air}=make('low',true);
  const u=air.sky.mesh.material.uniforms;
  ctx.settings={motion:true};air.update(6.5,.1);
  assert.equal(u.time.value,6.5);
  assert.ok(u.ridgePresence.value<.1);
  ctx.settings.motion=false;air.update(6.6,.1);
  ctx.camera.position.set(-11,1.64,-40);air.update(26,.03);
  assert.equal(u.time.value,6.5);
  assert.ok(u.ridgePresence.value>.98,'the ridge responds to location, not the wind clock');
  ctx.settings.motion=true;air.update(26.125,.125);
  assert.equal(u.time.value,6.625);
  air.update(26.125,0);air.update(NaN,0);
  assert.equal(u.time.value,6.625);
  air.update(0,.01);
  assert.equal(u.time.value,0);
  air.dispose();
});

test('one small airborne flock stays within the park and pauses for photographs',()=>{
  const ctx={THREE,scene:new THREE.Scene(),settings:{motion:true}};
  const birds=makeSwifts(ctx),g=birds.mesh.geometry;
  assert.equal(ctx.scene.children.length,1);
  assert.ok(g.index.count<=360);
  const p=g.attributes.position;
  const v=new THREE.Vector3(),w=new THREE.Vector3();
  for(let i=0;i<1200;i++){
    birds.update(i*.359);
    for(let n=0;n<p.count;n++){
      v.fromBufferAttribute(p,n);
      assert.ok(g.boundingSphere.containsPoint(v));
      assert.ok(v.y>10&&v.y<19.5&&v.z< -37&&v.z> -64);
    }
    for(let n=0;n<4;n++)for(let m=0;m<n;m++){
      v.fromBufferAttribute(p,n*p.count/4);
      w.fromBufferAttribute(p,m*p.count/4);
      assert.ok(v.distanceTo(w)>.64);
    }
  }
  birds.update(44.11);
  const stamp=p.version;
  birds.update(44.11);
  assert.equal(p.version,stamp);
  ctx.settings.motion=false;birds.update(55);
  assert.equal(birds.mesh.visible,false);assert.equal(p.version,stamp);
  ctx.settings.motion=true;birds.setQuality('low');birds.update(56);
  assert.equal(birds.mesh.visible,false);assert.equal(p.version,stamp);
  birds.setQuality('medium');birds.update(57);
  assert.ok(birds.mesh.visible&&p.version>stamp);
  birds.dispose();
  assert.equal(ctx.scene.children.length,0);
});

test('stone bridge and landing stay clear; late anchors do not change hero grass drifts',()=>{
  function sample(extra){
    const ctx={colliders:[],vegetation:extra};registerLayout(ctx);
    const hero=[];
    let west=0,verge=0;
    paintMeadow(ctx,{card(id,x,y,z,w,h,yaw,v,opts){
      if(Math.abs(x+26.388)<1.55&&Math.abs(z+49.66)<4.2)west++;
      if(z> -47.1&&z< -43.7&&Math.abs(x+14.08)<2.2&&!opts.flat){
        const reach=Math.abs(Math.cos(yaw)*w*.5)+Math.abs(opts.leanX||0);
        assert.ok(Math.abs(x+14.08)-reach>=1.04,'stems do not poke through the landing');
        verge++;
      }
      if(z>27.5||(x>1&&x<8&&z< -39&&z> -46))hero.push([id,x,z,h]);
    }});
    assert.equal(west,0);
    assert.ok(verge>=10);
    assert.ok(hero.length>300);
    return hero;
  }
  const reference=sample([]);
  const amended=sample([{type:'grass',x:-24,z:-60,width:3,depth:2,height:.55,density:1.2}]);
  assert.deepEqual(amended,reference);
});

test('grass trails recover smoothly, do not cross teleports and stay still in photos',()=>{
  const ctx={THREE,settings:{motion:true}};
  const brush=makeBrush(ctx),v=brush.uniform.value;
  const p={x:3,z:-42};
  brush.setQuality('medium');brush.update(0,p);
  assert.ok(v.w===1&&v.x===0&&v.y===0);
  p.z-=.34;brush.update(.10,p);
  assert.ok(v.y>0&&v.y<.34);
  const still=v.clone();
  brush.update(.10,p);assert.deepEqual(v,still);
  brush.update(.22,p);
  assert.ok(v.y<still.y&&v.y>0);
  p.z=32;brush.update(.25,p);
  assert.equal(v.y,0);
  brush.setQuality('low');brush.update(.43,p);
  assert.equal(v.w,0);
  ctx.settings.motion=false;brush.setQuality('high');brush.update(.61,p);
  assert.equal(v.w,0);
  ctx.settings.motion=true;brush.update(.67,p);
  assert.equal(v.w,1);
  assert.ok(v.toArray().every(Number.isFinite));
});
