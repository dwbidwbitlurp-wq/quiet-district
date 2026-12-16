/* Offline skin-compression and first-person clearance diagnostics.
 * No web service, real-world motion input, or renderer is involved.
 */
import * as T from '../dist/vendor/three.module.js';
import {pathToFileURL} from 'node:url';
import {strict as assert} from 'node:assert';
import {body,bodyLite} from '../dist/assets/giraffe/surface.js';
import {neck} from '../dist/assets/giraffe/neck.js';
import {isFree} from '../dist/engine/physics.js';
import {sim} from './pose.mjs';
const {min,max,sqrt,hypot,cos,sin,PI}=Math;
const r=x=>Math.round(x*1e4)/1e4;
const rounded=v=>v.map(r);
function restoreBody(geo,asset){
  const blob=atob(asset.data);
  let k=0;
  const read=()=>blob.charCodeAt(k++)|(blob.charCodeAt(k++)<<8);
  const a=geo.attributes.position.array,n=geo.attributes.normal.array;
  for(let i=0;i<a.length;i++)a[i]=asset.min[i%3]+read()*(asset.span[i%3]/65535);
  k+=4*asset.size;
  for(let i=0;i<n.length;i++)n[i]=((blob.charCodeAt(k++)<<24)>>24)/127;
}
function basics(p,f,i,n=null) {
  const x=f[i]*3, y=f[i+1]*3, z=f[i+2]*3;
  const ax=p[y]-p[x],ay=p[y+1]-p[x+1],az=p[y+2]-p[x+2];
  const bx=p[z]-p[x],by=p[z+1]-p[x+1],bz=p[z+2]-p[x+2];
  const cx=ay*bz-az*by, cy=az*bx-ax*bz, cz=ax*by-ay*bx;
  const len=hypot(cx,cy,cz);
  const a=hypot(ax,ay,az), b=hypot(bx,by,bz), c=hypot(bx-ax,by-ay,bz-az);
  const center=[0,1,2].map(j=>(p[x+j]+p[y+j]+p[z+j])/3);
  const normal=n?[0,1,2].map(j=>n[x+j]+n[y+j]+n[z+j]):[1,0,0];
  const agreement=(normal[0]*cx+normal[1]*cy+normal[2]*cz)/max(1e-14,len*hypot(...normal));
  return {a,b,c,area:len*.5,center,agreement};
}
const percentile=(v,p)=>r(v[Math.floor((v.length-1)*p)]);
export function evaluate(bindRig,software=false,options={}) {
  const {animal}=sim(software);
  const {skin,skull}=animal, geo=skin.geometry;
  if(options.surface) {
    const {p,n,f}=options.surface;
    geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(n,3));
    geo.setIndex(f);
  } else restoreBody(geo,software?bodyLite:body);
  const carrier=skin.clone();carrier.geometry=geo.clone();
  const rig=bindRig(T,skin,carrier,skull);
  const p=geo.attributes.position.array,n=geo.attributes.normal.array,f=geo.index.array;
  const triangles=[];
  for(let i=0;i<f.length;i+=3) {
    const rest=basics(p,f,i,n),[x,y]=rest.center;
    if(rest.area>1e-6&&rest.agreement>.3&&y>2.05&&x<.3)triangles.push({i,rest});
  }
  const metrics=[];
  const poses=options.poses||[[0,0],[.18,.63],[.28,1.53],[.89,.63],[1.87,0],[1.9,.75],[1.89,1.43],[1.965,-1.59]];
  for(const [bend,yaw] of poses) {
    rig(bend,yaw,0);
    const vals=[],strains=[],areas=[],flipped=[];
    let excess=0,stressed=0,fold=0,compress=0;
    for(const {i,rest} of triangles) {
      const current=basics(p,f,i,n);
      const {agreement}=current;
      const ratio=current.area/rest.area;
      const stretch=max(rest.a/current.a,rest.b/current.b,rest.c/current.c,current.a/rest.a,current.b/rest.b,current.c/rest.c);
      if(agreement<=.05) {
        flipped.push({t:i/3,from:rounded(rest.center),to:rounded(current.center),area:r(ratio),agreement:r(agreement)});
        fold+=rest.area;
      }
      if(agreement<.75)excess+=rest.area;
      if(ratio<.24)compress+=rest.area;
      if(stretch>2.3)stressed+=rest.area;
      areas.push(ratio);
      vals.push(agreement);
      strains.push(stretch);
    }
    for(const set of [areas,vals,strains])set.sort((a,b)=>a-b);
    const pos=skull.position;
    const m={bend,yaw,Y:r(pos.y),extension:r(hypot(pos.x+.62,pos.z)),
      folded:flipped.length,fold:r(fold),poor:r(excess),compressed:r(compress),stressed:r(stressed),
      dot01:percentile(vals,.01),area01:percentile(areas,.01),strain99:percentile(strains,.99)};
    metrics.push(m);
    if(flipped.length&&options.debug) {
      const samples=flipped.length<5?flipped:[0,.25,.5,.75,1].map(t=>flipped[Math.floor(t*(flipped.length-1))]);
      console.log('Folds',bend,yaw,samples);
    }
  }
  if(options.report!==false)console.table(metrics);
  return metrics;
}
// Distance to the jaw, facial skin and brow, not simply the skull pivot.
// Vertex proximity is adequate for clearance because the muzzle is finely meshed.
function clearance(animal,point) {
  const v=point.clone();
  animal.face.worldToLocal(v);
  const {x,y,z}=v;
  const p=animal.face.geometry.attributes.position.array;
  let d=99;
  for(let i=0;i<p.length;i+=3) {
    const a=x-p[i],b=y-p[i+1],c=z-p[i+2];
    d=min(d,a*a+b*b+c*c);
  }
  return sqrt(d);
}
export function cameraTest(fast=false) {
  const {ctx,animal}=sim(true);
  const cam=ctx.camera.position, point=new T.Vector3(), muzzle=new T.Vector3();
  const rows=[];
  const run=(angle,distance,approach,label)=>{
    const deg=angle*PI/180,heading=.156;
    const tx=6-.62*cos(heading),tz=-48+.62*sin(heading);
    let closest=Infinity,at=-1,position=[],minY=100,minEye=100;
    const fps=fast?12:25,dt=1/fps;
    for(let i=0;i<fps*6.4;i++){
      const t=i/fps;
      const dist=distance-max(0,t-3.1)*approach;
      const x=tx-dist*cos(deg+heading),z=tz+dist*sin(deg+heading);
      if(isFree(x,z,ctx))cam.set(x,1.64,z);
      if(i===fps)animal.interaction.action();
      animal.update(dt,t);
      if(t<1.6)continue;
      muzzle.set(-.6,-.18,0);animal.skull.localToWorld(muzzle);
      minY=min(minY,muzzle.y);
      minEye=min(minEye,animal.skull.position.y);
      point.copy(cam);
      const d=clearance(animal,point);
      if(d<closest){closest=d;at=t;position=rounded(cam.toArray());}
    }
    ctx.mode='title'; animal.update(dt,8);ctx.mode='play';
    // Reset the optical pose after a discontinuous test teleport.
    cam.set(0,1.64,32);
    for(let i=0;i<14;i++)animal.update(.25,8+.25*i);
    rows.push({label,angle,distance,approach,closest:r(closest),at:r(at),minY:r(minY),skullY:r(minEye),
      camera:position.join(',')});
  };
  for(const a of (fast?[0,45,80,130,175]:[-175,-150,-105,-85,-65,-30,0,30,50,65,75,90,120,165,179])) {
    for(const d of (fast?[1.1,2.1,2.5,2.75,3,3.5,5]:[1.1,1.55,1.9,2,2.2,2.4,2.56,2.65,2.75,2.85,3,3.25,3.5,4,5.4]))
      run(a,d,0,'still');
    for(const speed of (fast?[3.4]:[1.7,3.4,5.85]))run(a,4.2,speed,'moving');
  }
  rows.sort((a,b)=>a.closest-b.closest);
  for(const label of ['still','moving']) {
    const cases=rows.filter(v=>v.label===label);
    console.log(label,cases.length,'cases under 0.1m:',cases.filter(v=>v.closest<.1).length,
      'under 0.25m:',cases.filter(v=>v.closest<.25).length);
    console.table(cases.slice(0,7));
  }
  assert(rows.every(v=>Number.isFinite(v.closest)));
  return rows;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2);
  if(!args.length||args.includes('skin'))evaluate(neck,args.includes('lite'),{debug:args.includes('debug')});
  if(!args.length||args.includes('walk'))cameraTest(args.includes('fast'));
}
