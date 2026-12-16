// Isolate the simulated cornea and fringe in a shared local depth plane.
// Positive overlap means that a bright strip of iris can leak through the
// moving lid even though the eyelid itself is present.
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as T from '../dist/vendor/three.module.js';
const path=process.env.STAGE==='1'?'./work/stage/dist/':'../dist/';
const {buildGiraffe}=await import(path+'giraffe.js');
const W=200,H=148,K=1/.00055;
const lens=new Float32Array(W*H),lid=new Float32Array(W*H),spec=new Float32Array(W*H);
const {floor,ceil,min,max,abs}=Math;
function depth(mesh,side,out) {
  out.fill(-Infinity);
  if(!mesh.visible)return;
  const g=mesh.geometry,f=g.index.array,p=g.attributes.position.array;
  const ox=W*.5+K*mesh.position.x,oy=H*.5+K*mesh.position.y;
  for(let i=0;i<f.length;i+=3) {
    const a=3*f[i],b=3*f[i+1],c=3*f[i+2];
    const ax=p[a]*K+ox,ay=p[a+1]*K+oy,az=side*(p[a+2]+mesh.position.z);
    const bx=p[b]*K+ox,by=p[b+1]*K+oy,bz=side*(p[b+2]+mesh.position.z);
    const cx=p[c]*K+ox,cy=p[c+1]*K+oy,cz=side*(p[c+2]+mesh.position.z);
    const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
    if(abs(det)<1e-8)continue;
    const x0=max(0,ceil(min(ax,bx,cx))),x1=min(W-1,floor(max(ax,bx,cx)));
    const y0=max(0,ceil(min(ay,by,cy))),y1=min(H-1,floor(max(ay,by,cy)));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const u=((x-ax)*(cy-ay)-(cx-ax)*(y-ay))/det;
      const v=((bx-ax)*(y-ay)-(x-ax)*(by-ay))/det;
      if(u<0||v<0||u+v>1)continue;
      const z=az+(bz-az)*u+(cz-az)*v;
      out[y*W+x]=max(out[y*W+x],z);
    }
  }
}
function inspect(pivot) {
  const globe=pivot.children.find(e=>e.name==='Радужка');
  const fringe=pivot.children.find(e=>e.name.startsWith('Подвижные'));
  const glint=pivot.children.find(e=>e.name==='Отблеск');
  const s=Math.sign(pivot.position.z);
  depth(globe,s,lens);depth(fringe,s,lid);depth(glint,s,spec);
  let count=0,maxLeak=0,area=0,where=[],glare=0;
  for(let i=0;i<lens.length;i++){
    const cornea=Math.max(lens[i],spec[i]);
    if(cornea===-Infinity)continue;
    if(lid[i]===-Infinity){area++;continue;}
    const over=cornea-lid[i];
    if(over>.00005)count++;
    if(spec[i]>lid[i]+.00005)glare++;
    if(over>maxLeak){
      maxLeak=over;
      where=[(i%W-W*.5)/K,(floor(i/W)-H*.5)/K].map(a=>Math.round(a*1000));
    }
  }
  return {count,glare,area,where,peak:+(maxLeak*1e3).toFixed(2),blink:+(abs(globe.position.z)/.0065).toFixed(3)};
}
for (const software of [false,true])test('no corneal glint cuts through a closing '+(software?'lite':'detailed')+' eyelid',t=>{
  const ctx={THREE:T,scene:new T.Scene(),camera:new T.PerspectiveCamera(),software,
    renderer:{software},settings:{motion:true},mode:'play'};
  ctx.camera.position.set(4.35,1.64,-44.95);
  const a=buildGiraffe(ctx);
  const eyes=a.skull.children.filter(node=>node.name==='Глаз');
  const summary=[];
  for(let i=0;i<38;i++){
    const t=8.77+i/80;a.update(1/80,t);
    for (const eye of eyes) {
      const globe=eye.children.find(e=>e.name==='Радужка');
      for(const x of [-.00113,-.00075,.00038]){
        globe.position.x=x;summary.push(inspect(eye));
      }
    }
  }
  const bad=summary.filter(s=>s.count>0||s.glare>0);
  assert(summary.some(s=>s.blink<.001&&s.area>8000),'eye did not open');
  assert(summary.some(s=>s.blink>.97&&s.area===0),'eye did not close');
  assert(summary.some(s=>s.blink>.35&&s.blink<.92&&s.area>200));
  t.diagnostic(summary.length+' eye poses including both gaze extremes');
  assert.deepEqual(bad.slice(0,4),[]);
});

