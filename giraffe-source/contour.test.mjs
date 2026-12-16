import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as T from '../dist/vendor/three.module.js';
import {buildGiraffe} from '../dist/giraffe.js';
import {silhouette} from '../dist/assets/giraffe/herd-surface.js';

function bank(quality,software=false){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(18,1.6,.045,580);
  camera.position.set(-13,1.64,-66);camera.lookAt(-7.25,2.77,-72.2);
  const ctx={THREE:T,scene,camera,quality,software,mode:'play',settings:{motion:true},found:new Set(['giraffe'])};
  const {crossing}=buildGiraffe(ctx);
  crossing.update(0,0);
  return crossing;
}

test('the high bank contour fits the original material, mesh and reflection budgets',()=>{
  for(const [quality,software] of [['high',false],['medium',false],['low',false],['high',true]]){
    const {adult,calf,distant}=bank(quality,software);
    assert.equal(adult.material,calf.material);
    if(distant)assert.equal(distant.mesh.geometry.index.count,silhouette.tri*3);
    for(const mesh of [adult,calf]){
      const {geometry:g}=mesh,p=g.attributes.position;
      assert(!mesh.castShadow&&g.groups.length===0);
      assert(Object.values(g.attributes).every(channel=>channel.count===p.count));
      if(quality==='high'&&!software){
        assert(p.count>silhouette.size&&g.index.count/3<=2100);
        // Temporary u,v,z arrays plus the two-channel bank image and its depth.
        assert(p.count*9+128*64*3<40960);
      }else{
        assert.equal(p.count,silhouette.size);assert.equal(g.index.count,silhouette.tri*3);
      }
    }
  }
});

test('the new neck segments stay welded through bends without shifting the original skin',()=>{
  const base=bank('medium'),fine=bank('high');
  const {size}=silhouette;
  const actors=['adult','calf'].map(key=>{
    const mesh=fine[key],g=mesh.geometry,{position:p,normal:n,uv}=g.attributes;
    const idx=g.index.array,vertices=new Map(),edges=new Map(),same=[],faces=[],ids=[];
    // Split UV islands must still form an oriented closed surface in 3D.
    for(let i=0;i<p.count;i++){
      const tag=[p.getX(i),p.getY(i),p.getZ(i)].join('/');
      if(!vertices.has(tag))vertices.set(tag,i);
      else if(i>=size)same.push([i,vertices.get(tag)]);
      ids.push(vertices.get(tag));
    }
    const start=new T.Vector3(),end=new T.Vector3();
    let longest=0;
    for(let k=0;k<idx.length;k+=3){
      if(uv.getX(idx[k])>.667)continue;
      if(Math.max(idx[k],idx[k+1],idx[k+2])>=size)faces.push(k);
      for(let j=0;j<3;j++){
        const left=idx[k+j],right=idx[k+(j+1)%3];
        const a=ids[left],b=ids[right],tag=Math.min(a,b)*p.count+Math.max(a,b);
        if(p.getY(left)>2.33&&p.getY(right)>2.33)longest=Math.max(longest,
          start.fromBufferAttribute(p,left).distanceTo(end.fromBufferAttribute(p,right)));
        const edge=edges.get(tag)||{count:0,sense:0};
        edge.count++;edge.sense+=Math.sign(a-b);edges.set(tag,edge);
      }
    }
    for(const edge of edges.values())assert(edge.count===2&&edge.sense===0);
    assert(longest<.54,'unsegmented neck span');
    assert(same.length>10&&faces.length>250);
    return {key,p,n,idx,same,faces};
  });
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),normal=new T.Vector3();
  let time=0;
  for(const t of [0,2.06,4.7,7.53,8.8,9.45,12.6,13.13,15.78,17,18.3,19.1,19.83,20.08,22,32,39.36,78.19]){
    for(const pair of [base,fine])pair.update(t-time,87.056+t);
    time=t;
    for(const {key,p,n,idx,same,faces} of actors){
      const before=base[key].geometry.attributes;
      assert.deepEqual(p.array.subarray(0,size*3),before.position.array);
      assert.deepEqual(n.array.subarray(0,size*3),before.normal.array);
      for(const [i,j] of same){
        for(const channel of [p,n])assert(a.fromBufferAttribute(channel,i).equals(b.fromBufferAttribute(channel,j)));
      }
      for(const k of faces){
        const i=idx[k],j=idx[k+1],l=idx[k+2];
        a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,j).sub(a);c.fromBufferAttribute(p,l).sub(a);
        normal.crossVectors(b,c).normalize();
        a.fromBufferAttribute(n,i).add(b.fromBufferAttribute(n,j)).add(c.fromBufferAttribute(n,l));
        assert(normal.dot(a.normalize())>.65,'folded neck at '+t);
      }
    }
  }
});
