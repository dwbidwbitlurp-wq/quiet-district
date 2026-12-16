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

// In portrait at 18° the lower socket fills much of the picture. The
// perimeter of each moving eyelid must end *inside* the sculpt, with a
// continuous contact even between vertices and on the lower-density face.
test('the outer eyelid settles under the coat on both sides of the skull',t=>{
  for(const lite of [false,true]){
    const a=actor(lite);
    const ray=new T.Raycaster(),from=new T.Vector3(),v=new T.Vector3();
    const p=new T.Vector3(),q=new T.Vector3();
    let lowest=Infinity,checked=0;
    const eyes=a.skull.children.filter(n=>n.name==='Глаз');
    assert.equal(eyes.length,2);
    for(const eye of eyes){
      const side=Math.sign(eye.position.z);
      const axis=new T.Vector3(0,0,-side).transformDirection(eye.matrixWorld);
      const part=eye.children.find(n=>n.name.startsWith('Подвижные'));
      const geo=part.geometry,positions=geo.attributes.position;
      for(const group of islands(geo)){
        if(group.length<16)continue; // a lash, not the lid
        const rim=group.filter(i=>{
          v.fromBufferAttribute(positions,i);
          return (v.x/.060)**2+((v.y+.059*v.x)/.050)**2>.787;
        });
        assert.equal(rim.length,lite?8:23);
        for(let i=0;i<rim.length-1;i++){
          p.fromBufferAttribute(positions,rim[i]);
          q.fromBufferAttribute(positions,rim[i+1]);
          for(const alpha of [0,.5,1]){
            v.copy(p).lerp(q,alpha);
            from.copy(v);from.z+=.08*side;
            ray.set(eye.localToWorld(from),axis);
            const first=ray.intersectObject(a.face,false)[0];
            assert.ok(first&&first.distance<.079);
            lowest=Math.min(lowest,.08-first.distance);
            checked++;
          }
        }
      }
    }
    assert.ok(checked>=84);
    t.diagnostic(JSON.stringify({lite,checked,clearanceMM:+(lowest*1000).toFixed(2)}));
  }
});

