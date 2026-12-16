import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as T from '../dist/vendor/three.module.js';
const path=process.env.STAGE==='1'?'./work/stage/dist/':'../dist/';
const {buildFace}=await import(path+'assets/giraffe/ornament.js');

function actor(lite){
  const skull=new T.Group(),camera=new T.PerspectiveCamera(),settings={motion:true};
  const pose=buildFace(T,skull,lite,{camera,settings});
  const eyes=skull.children.filter(node=>node.name==='Глаз').map(node=>({
    side:Math.sign(node.position.z),
    iris:node.getObjectByName('Радужка').geometry,
    sky:node.getObjectByName('Отблеск').geometry
  }));
  assert.equal(eyes.length,2);
  return {skull,camera,settings,pose,eyes};
}
const positions=g=>g.attributes.position.array.slice();
const maxTravel=(a,b)=>a.reduce((m,p,i)=>Math.max(m,Math.abs(b[i]-p)),0);

test('the eye follows the visitor, then glances at the hand without dragging the sky along',()=>{
  for(const lite of [false,true]){
    const {camera,settings,pose,eyes}=actor(lite);
    for(const {iris,sky,side} of eyes){
      pose(1,0,0);
      const idle=positions(iris),cloud=positions(sky);
      camera.position.set(-1.65,-.27,side*1.8);
      pose(1,1,1);
      const gaze=positions(iris),light=positions(sky);
      pose(1,1,1,1);
      assert(iris.attributes.position.getY(0)<gaze[1]-.001);
      assert.deepEqual(positions(sky),light);
      camera.position.x=1.65;pose(1,1,1);
      assert(maxTravel(gaze,positions(iris))>.003);
      assert(maxTravel(light,positions(sky))>.004);
      camera.position.x=-1.65;pose(1,1,1);
      assert.deepEqual(positions(iris),gaze);
      assert.deepEqual(positions(sky),light);
      const version=g=>g.attributes.position.version;
      const before=[version(iris),version(sky)];
      camera.fov=18;camera.updateProjectionMatrix();pose(1,1,1);
      assert.deepEqual([version(iris),version(sky)],before,'zoom alone changed the pose');
      settings.motion=false;pose(1,1,1,1);
      assert.deepEqual(positions(iris),idle);
      assert.deepEqual(positions(sky),cloud);
      settings.motion=true;
    }
  }
});

test('both irises and reflections stay on their curved film without moving the limbus or folding',t=>{
  const depth=(x,y)=>.0259-.0144*(x/.047)**2-.0107*(y/.031)**2-x*.155;
  const area=(p,a,b,c)=>(p[b]-p[a])*(p[c+1]-p[a+1])-(p[c]-p[a])*(p[b+1]-p[a+1]);
  let minArea=1,maxError=0,triangles=0;
  for(const lite of [false,true]){
    const {skull,camera,pose,eyes}=actor(lite);
    const layers=eyes.flatMap(({iris,sky,side})=>[iris,sky].map(g=>({g,side,rest:positions(g)})));
    for(const y of [-3,0,3])for(let i=0;i<16;i++){
      const a=i*Math.PI/8;
      skull.rotation.z=.43*Math.cos(a+.1);
      camera.position.set(1.7*Math.cos(a),y,1.7*Math.sin(a));
      pose(1,1,1,1,.6);
      for(const {g,side,rest} of layers){
        const p=g.attributes.position.array,n=g.attributes.normal.array,f=g.index.array;
        for(let j=0;j<p.length;j+=3){
          const x=rest[j],h=rest[j+1];
          const old=side*rest[j+2]-depth(x,h),now=side*p[j+2]-depth(p[j],p[j+1]);
          maxError=Math.max(maxError,Math.abs(now-old));
          assert(Math.abs(Math.hypot(n[j],n[j+1],n[j+2])-1)<1e-5);
          if(Math.hypot(x/.039,(h+.059*x)/.0235)>1)assert(x===p[j]&&h===p[j+1]);
        }
        for(let j=0;j<f.length;j+=3){
          const a=3*f[j],b=3*f[j+1],c=3*f[j+2];
          minArea=Math.min(minArea,area(p,a,b,c)/area(rest,a,b,c));
          triangles++;
        }
      }
    }
  }
  t.diagnostic(JSON.stringify({triangles,minArea,maxError}));
  assert(minArea>.38&&maxError<2e-7);
});

test('a closing lid shades the glint before hiding it on both meshes',()=>{
  for(const lite of [false,true]){
    const {skull,camera,pose}=actor(lite);
    const iris=skull.getObjectByName('Радужка'),sky=skull.getObjectByName('Отблеск');
    camera.position.set(-1.68,.37,1.42);
    let light=1;
    for(const blink of [0,.08,.2,.3,.38,.399]){
      pose(1,1,1,.6,.4,blink);
      assert.equal(iris.position.z,sky.position.z);
      assert(sky.visible&&sky.material.color.r<=light);
      light=sky.material.color.r;
    }
    assert(light<.02);
    pose(1,1,1,0,1,1);assert(!iris.visible&&!sky.visible);
    pose(1,1,1,0,1,0);assert(iris.visible&&sky.visible&&sky.material.color.r===1);
  }
});
