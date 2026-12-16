/*
 * Conservative exterior culling regression. Compares nearest solid surfaces
 * before/after clipping. Supplying a local GLES test adapter also verifies
 * the complete rendered RGBA frame, including cutouts and transparent decals.
 *   node tools/test-sightlines.mjs [gles-adapter.mjs]
 */
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import * as T from '../dist/vendor/three.module.js';
import {buildStreet} from '../dist/street.js';
import {streetVisibility} from '../dist/street/sightlines.js';
const w=576,h=324;
let wait,gl,info,renderer,shutdown;
if(process.argv[2]){
  const api=await import(pathToFileURL(resolve(process.argv[2])));
  wait=api.setupDOM(T);
  const driver=api.createGL(w,h,0);
  ({gl,info,shutdown}=driver);
  renderer=new T.WebGLRenderer({canvas:driver.canvas,context:gl,alpha:false,antialias:false,premultipliedAlpha:false});
  renderer.shadowMap.enabled=true;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.15;
}else renderer={isWebGLRenderer:true,shadowMap:{enabled:true}};
const camera=new T.PerspectiveCamera(64,w/h,.045,580),scene=new T.Scene();
const sun=new T.DirectionalLight(0xffe6c1,2.1);
sun.position.set(34,31,-24);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-67,right:67,bottom:-51,top:51,near:.1,far:205});
sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(1024,1024);
sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;
scene.background=new T.Color(0xd3ddd8);
scene.add(camera,sun,sun.target,new T.HemisphereLight(0xdce9fe,0x897157,2));
const ctx={THREE:T,scene,camera,renderer,quality:'high',air:{sun},groundHeight:()=>0,
  bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},loading:new T.LoadingManager(),
  settings:{motion:false},elapsed:1.75,updates:[],onQuality:[],software:false};
const poses=[
 ['street',0,1.64,32,0,1.93,14],
 ['portrait',0,1.64,33.35,0,1.93,15.4,9/16,80],
 ['turn',0,1.64,32,0,1.69,39],
 ['crouch',-.85,1.06,24.3,-2.62,.92,22.72],
 ['pile-up',0,1.64,17,0,1.98,7],
 ['right curb',7.31,1.71,10,7.99,2.07,8.5],
 ['crosswalk',0,1.64,-1.55,-13,1.8,-1.55],
 ['near face',-7.17,1.64,-3.64,-7.42,1.74,-4],
 ['alley',-13,1.64,-5,-14,2,-13],
 ['lettering',-13.6,1.64,-7.6,-16.03,1.88,-7.63,1,71],
 ['satchel',-13.2,1.64,-12.5,-15.35,1.2,-12.5],
 ['corner',-15,1.64,-12,0,2,9],
 ['east',16.2,1.64,-1.55,0,1.64,2],
 ['west',-21.2,1.64,-1.55,-1.27,1.64,-4],
 ['underpass',3.24,1.09,.98,1.8,5.64,3.713],
 ['conservatory',9.5,1.64,-23,10,2.14,-28],
 ['seeds',12.23,1.7,-27.65,12.3,.951,-28.4,390/844,83],
 ['return',3,1.64,-35,3,1.8,14],
 ['park',-12,1.64,-40,-13,2.1,-54],
 ['horizon',-12,1.64,-40,-13,5.1,-54,2.3,88],
 ['gate',2,1.64,-33,6,2,-48],
 ['water',-14.08,1.825,-46.25,-14.5,.04,-51.7],
 ['bridge',-26.39,2.24,-49.67,1,2.1,-42],
 ['distant spires',7.57,1.65,-47.33,13.7,22,-82,1,48],
 ['low sun',25.01,1.61,-41.79,31,5.75,-47.99]
];
try{
  const root=ctx.street=buildStreet(ctx);
  await wait?.();scene.updateMatrixWorld(true);
  const meshes=root.children;
  const visibility=root.visibility;
  assert.equal(typeof visibility,'function');
  assert.equal(streetVisibility({...ctx,software:true},root),undefined);
  const frustum=new T.Frustum(),matrix=new T.Matrix4(),cast=new T.Raycaster(),ndc=new T.Vector2();
  const triangles=()=>meshes.reduce((sum,m)=>sum+(m.visible&&frustum.intersectsObject(m)
    ?Math.min(m.geometry.index.count,m.geometry.drawRange.count)/3:0),0);
  const probes=()=>{
    const targets=meshes.filter(m=>m.visible&&!m.material.transparent&&!m.material.alphaTest);
    const distances=[];
    for(const [x,y] of [[-.939,.69],[.939,.69],[-.65,-.65],[.65,-.65],[0,.32],[.27,-.093],[-.44,.233],[0,0],[0,-.84]]){
      cast.setFromCamera(ndc.set(x,y),camera);
      cast.near=camera.near;cast.far=camera.far;
      const hit=cast.intersectObjects(targets,false)[0];
      distances.push(hit?Math.round(hit.distance*1e5):null);
    }
    return distances;
  };
  const rgba=()=>{
    renderer.render(scene,camera);
    const bytes=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    return bytes;
  };
  camera.position.set(0,1.64,32);camera.lookAt(0,1.93,14);visibility();
  for(const m of meshes)if(m.castShadow)assert(m.visible&&m.geometry.drawRange.count===m.geometry.index.count,m.name+' incomplete sun caster');
  if(gl)rgba();
  sun.shadow.needsUpdate=false;
  let before=0,after=0,total=0;
  for(const [id,x,y,z,tx,ty,tz,aspect=w/h,fov=64] of poses){
    camera.position.set(x,y,z);camera.lookAt(tx,ty,tz);
    camera.aspect=aspect;camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const m of meshes){m.visible=true;m.geometry.setDrawRange(0,m.geometry.index.count);}
    for(const update of ctx.updates)update(.016,ctx.elapsed,ctx);
    const full=triangles(),rays=probes(),reference=gl?rgba():null;
    visibility();
    const visible=triangles();
    assert(visible>0&&visible<=full,id+' invalid extent');
    for(const m of meshes)if(m.visible){
      const g=m.geometry,{start,count}=g.drawRange;
      assert(start>=0&&count>0&&start+count<=g.index.count&&start%3===0&&count%3===0,m.name);
    }
    assert.deepEqual(probes(),rays,id+' lost a surface');
    if(gl){
      const clipped=rgba();
      let changed=0,peak=0;
      for(let i=0;i<reference.length;i++){
        const d=Math.abs(reference[i]-clipped[i]);if(d)changed++;peak=Math.max(peak,d);
      }
      if(changed)console.warn(id,changed,'changed channels, peak:',peak);
      total+=changed;
    }
    after+=visible;before+=full;
    if(process.env.DETAIL)console.log(id,full,'->',visible);
  }
  assert(after<before*.82,'unexpectedly few triangles culled');
  assert.equal(total,0,'inexact frame');
  if(gl)assert.equal(info.failed.length+info.glErrors.length,0);
  console.log(poses.length,'views,',poses.length*9,'identical solid hit distances;',
    Math.round(before/poses.length),'->',Math.round(after/poses.length),'average exterior triangles',
    '('+(100-100*after/before).toFixed(2)+'% culled)');
  if(gl)console.log('Exactly equal RGBA:',poses.length*w*h,'pixels,',info.programs,'shaders, no GL errors.');
}finally{
  renderer.dispose?.();shutdown?.();
}
