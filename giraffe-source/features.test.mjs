// Inspect attachment points of small, procedural features at photo scale.
// All positions below use the local coordinates of the animated skull.
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as T from '../dist/vendor/three.module.js';
const path=process.env.STAGE==='1'?'./work/stage/dist/':'../dist/';
const {buildGiraffe}=await import(path+'giraffe.js');

function actor(software){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,16/9,.045,580);
  const ctx={THREE:T,scene,camera,renderer:{software},software,quality:'high',settings:{motion:true},mode:'play'};
  camera.position.set(4.35,1.64,-44.95);scene.add(camera);
  const a=buildGiraffe(ctx);
  a.interaction.action();
  for(let i=1;i<=76;i++)a.update(1/30,i/30);
  scene.updateMatrixWorld(true);
  return a;
}
function islands(geo){
  const tri=geo.index.array;
  const parent=new Uint32Array(geo.attributes.position.count);
  for(let i=0;i<parent.length;i++)parent[i]=i;
  function root(i){
    while(parent[i]!==i)i=parent[i];
    return i;
  }
  for(let k=0;k<tri.length;k+=3){
    const base=root(tri[k]);
    parent[root(tri[k+1])]=base;
    parent[root(tri[k+2])]=base;
  }
  const sets=new Map();
  for(let i=0;i<parent.length;i++){
    const key=root(i);
    if(!sets.has(key))sets.set(key,[]);
    sets.get(key).push(i);
  }
  return [...sets.values()];
}
function evaluateRoots(a) {
  const geo=a.skull.children.find(n=>n.name==='Кисточки на рожках').geometry;
  const groups=islands(geo),ray=new T.Raycaster(),v=new T.Vector3(),w=new T.Vector3();
  const axis=new T.Vector3(),u=new T.Vector3(),d=new T.Vector3();
  const hidden=[],free=[],contacts=[];
  const point=(i,out)=>out.fromBufferAttribute(geo.attributes.position,i);
  function offset(q) {
    u.copy(q).addScaledVector(axis,.20);
    a.skull.localToWorld(u);d.copy(axis).negate().transformDirection(a.skull.matrixWorld);
    ray.set(u,d);
    const first=ray.intersectObject(a.face,false)[0];
    return first?first.distance-.20:Infinity;
  }
  for(const g of groups){
    point(g[0],v).lerp(point(g[1],w),.5);
    const muzzle=v.x<-.45;
    if(muzzle)axis.set(0,0,Math.sign(v.z));else axis.set(0,1,0);
    const base=offset(v);
    let extent=-Infinity;
    for(const i of g){
      const h=point(i,w).dot(axis);
      if(h>extent){u.copy(w);extent=h;}
    }
    const tip=offset(u);
    if(base>.0001)free.push([g[0],base]);
    if(tip<0)hidden.push([g[0],tip]);
    contacts.push(base);
  }
  return {count:groups.length,free,hidden,depth:Math.max(...contacts)};
}

test('muzzle whiskers and crown tufts start below the coat, not in mid-air',t=>{
  for(const lite of [false,true]){
    const a=actor(lite);
    const {count,free,hidden,depth}=evaluateRoots(a);
    t.diagnostic(JSON.stringify({lite,count,depth,free,hidden}));
    assert(count>=30);
    assert.deepEqual(free,[]);
  }
});

test('both ears share their cloth and close the UV seam on the rear surface',()=>{
  for(const lite of [false,true]){
    const a=actor(lite);
    const ears=a.skull.children.filter(n=>n.name==='Ухо');
    assert.equal(ears.length,2);
    assert.equal(ears[0].material,ears[1].material);
    for(const e of ears){
      const {normal,position,uv}=e.geometry.attributes;
      assert(uv.count===position.count&&normal.count===position.count);
      let start=-1,rows=0;
      const p=new T.Vector3(),q=new T.Vector3();
      for(let i=0;i<uv.count;i++){
        if(uv.getY(i)===0)start=i;
        if(uv.getY(i)!==1)continue;
        assert(start>=0&&uv.getX(start)===uv.getX(i));
        p.fromBufferAttribute(position,start);q.fromBufferAttribute(position,i);
        assert(p.distanceTo(q)<1e-6);
        p.fromBufferAttribute(normal,start);q.fromBufferAttribute(normal,i);
        assert(p.distanceTo(q)<1e-6);
        start=-1;rows++;
      }
      assert(rows>=9);
    }
  }
});

