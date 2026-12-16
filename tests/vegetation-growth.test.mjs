import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {growIvy} from '../dist/atmosphere/climbers.js';
import {makeUnderstory} from '../dist/atmosphere/understory.js';
import {SPRITE} from '../dist/atmosphere/atlas.js';
import {bladeGeometry} from '../dist/atmosphere/blades.js';
import {paintMeadow} from '../dist/atmosphere/meadow.js';
import {registerLayout} from '../dist/street/layout.js';

test('masonry ivy follows tapered stems and stays on the planted side, without repeating one long sheet',()=>{
  const anchor={x:3,y:4.7,z:-3,dx:1,dz:0,width:1.55,height:4.6,density:1};
  const paint=(seed)=>{
    const cards=[],branches=[];
    growIvy(anchor,seed,(...c)=>cards.push(c),(...b)=>branches.push(b));
    return {cards,branches};
  };
  const full=paint(908);
  assert.deepEqual(full,paint(908),'render quality never relocates the attachment points');
  assert.notDeepEqual(full,paint(905),'different masonry gets different growth');
  let many=0;
  for(const [tile,x,y,z,w,h,angle,light,opts] of full.cards){
    assert.ok([tile,x,y,z,w,h,angle,light].every(Number.isFinite));
    assert.ok(x>=anchor.x&&x<=anchor.x+.38,'the stem stays with its wall');
    assert.ok(Math.abs(z-anchor.z)<1.02,'leaves did not grow across an unrelated opening');
    assert.ok(y>-.36&&y<anchor.y+.22);
    if(tile===SPRITE.ivyLeaf){
      assert.ok(opts.level>0&&Math.abs(opts.roll)>.09&&Number.isFinite(opts.warp));
      many++;
    }
    if(tile===SPRITE.ivyMat)assert.ok(h<1.6,'no continuous curtain');
  }
  assert.ok(many>8);
  const primary=full.branches.filter(([path])=>path.length>=4);
  assert.ok(primary.length>=2);
  for(const [path] of primary){
    assert.ok(path[0][1]<path.at(-1)[1]);
    assert.ok(path[0][3]>path.at(-1)[3]*3);
  }
  assert.ok(primary.every(([p])=>new Set(p.map(n=>n[2])).size>=4),'independently meandering vines');
});

test('ecological shade is smooth across planting cells, and combines overlapping crowns',()=>{
  const forest=makeUnderstory();
  assert.equal(forest.at(0,0),0);
  forest.add(5.2,-6.8,2.25,.78);
  const shaded=forest.at(5.2,-6.8);
  assert.ok(shaded>.57&&shaded<1);
  assert.ok(forest.at(6.6,-6.8)<shaded);
  assert.equal(forest.at(12,-6.8),0);
  assert.ok(Math.abs(forest.at(5.99,-6.8)-forest.at(6.01,-6.8))<.021,'no grid seam');
  forest.add(6.0,-6.8,2,.81);
  assert.ok(forest.at(5.2,-6.8)>shaded);
  assert.ok(forest.at(5.2,-6.8)<1);
});

test('near grass has a folded rib, longitudinal curl, and complete blades at every LOD',()=>{
  const a=bladeGeometry(T),b=bladeGeometry(T);
  const p=a.attributes.position,n=a.attributes.normal;
  const [low,medium,high]=a.userData.detailIndexCounts;
  assert.ok(low<medium&&medium<high&&high===a.index.count);
  assert.ok(a.index.array.every(v=>Number.isInteger(v)&&v>=0&&v<p.count));
  for(let i=0;i<high;i+=3){
    assert.ok(new Set(a.index.array.subarray(i,i+3)).size===3);
  }
  for(const end of [low,medium]){
    assert.ok(end%3===0);
    const last=Math.max(...a.index.array.subarray(0,end));
    assert.ok(a.index.array.subarray(end).every(v=>v>last),'no cut leaf or loose tip');
  }
  for(let i=0;i<n.count;i++){
    assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-5);
  }
  const ridge=(p.getY(0)+p.getY(2))*.5-p.getY(1);
  const x0=(p.getX(0)+p.getX(2))*.5,z0=(p.getZ(0)+p.getZ(2))*.5;
  assert.ok(ridge>0&&Math.hypot(x0-p.getX(9),z0-p.getZ(9))>.13);
  assert.deepEqual(a.attributes.position.array,b.attributes.position.array);
  a.dispose();b.dispose();
});

test('Canvas wood tiers hide complete branches without reallocating the scene',async()=>{
  const {woodPainter}=await import('../dist/atmosphere/wood.js');
  const group=new T.Group(),wood=woodPainter(T,group,null);
  for(const [x,level] of [[1,2],[2,0],[3,1]]) {
    wood.branch([[x,0,0,.1],[x,1,0,.071],[x+.15,1.4,0,.018]],5,1,.08,level);
  }
  wood.finish();
  const g=group.children[0].geometry,index=g.index;
  for(const [q,visible] of [['low',60],['medium',120],['high',180],['low',60]]){
    wood.setQuality(q);
    assert.equal(g.index,index);
    assert.equal(g.drawRange.count,visible);
    // Each group of 60 indices belongs to one whole branch.
    const expected=[2,3,1];
    const p=g.attributes.position;
    for(let i=0;i<visible;i+=60){
      assert.ok(Array.from(index.array.subarray(i,i+60)).every(v=>Math.abs(p.getX(v)-expected[i/60])<.21));
    }
  }
  assert.equal(wood.triangles,60,'full mesh remains available when quality increases');
  wood.dispose();
});


test('the crouched canopy portrait preserves the head and shoulder opening through the foreground grasses',()=>{
  const ctx={colliders:[],vegetation:[]};
  registerLayout(ctx);
  // Same eye as the fieldbook frame. Include a lower aim towards the
  // shoulder so a new tuft cannot close the entire band below the head.
  const eye=new T.Vector3(7.085,1.06,-36.95);
  const sights=[[4.43,4.52,-47.72],[5.7963,3.54,-47.6]].map(look=>{
    const to=new T.Vector3(...look).sub(eye);
    const reach=to.length();
    return {ray:new T.Ray(eye,to.normalize()),reach};
  });
  const q=Array.from({length:4},()=>new T.Vector3()),hit=new T.Vector3();
  let checked=0;
  paintMeadow(ctx,{card(id,x,y,z,w,h,yaw,_light,o){
    if(o.flat||z> -37.2||z< -43||x<5.4||x>8.5) return;
    const dx=Math.cos(yaw)*w,dz=Math.sin(yaw)*w;
    const root=id<=SPRITE.daisies?(o.root??.61):
      id===SPRITE.reeds||id===SPRITE.nettles||id===SPRITE.fern?.74:1;
    for(let i=0;i<4;i++){
      const high=i>1,side=(i%2?.5:-.5)*(high?1:root);
      q[i].set(x+dx*side+(high?o.leanX||0:0),
        y+(o.rise||0)*side+(high?h:0),z+dz*side+(high?o.leanZ||0:0));
    }
    // Deliberately test the complete card, not just its alpha silhouette.
    for(const {ray,reach} of sights){
      if(ray.intersectTriangle(q[0],q[1],q[2],false,hit)||
         ray.intersectTriangle(q[2],q[1],q[3],false,hit)){
        const d=hit.distanceTo(eye);
        assert.ok(d<.28||d>=reach,'foreground tuft crosses the portrait at '+hit.toArray().join(', '));
      }
    }
    checked++;
  }});
  assert.ok(checked>90,'still densely planted');
});
