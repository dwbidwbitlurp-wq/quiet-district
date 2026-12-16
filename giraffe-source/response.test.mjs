import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as T from '../dist/vendor/three.module.js';
import {buildGiraffe} from '../dist/giraffe.js';
import {neck} from '../dist/assets/giraffe/neck.js';
import {silhouette} from '../dist/assets/giraffe/herd-surface.js';

function meadow(software=false){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,16/9,.045,580);
  scene.add(camera);camera.position.set(4.35,1.64,-44.95);camera.lookAt(5.24,2.4,-47.83);
  const events=[];
  const ctx={THREE:T,scene,camera,software,quality:software?'low':'high',settings:{motion:false},
    mode:'play',found:new Set(),air:{playSound:id=>events.push([id,tick])},collect:id=>events.push([id,tick])};
  let tick=0;
  const a=ctx.giraffe=buildGiraffe(ctx);
  const advance=until=>{while(tick<until)a.update(.02,++tick*.02);};
  return {a,ctx,events,advance};
}

test('one continuous sway keeps the feet fixed and the skull on the end of the chain',()=>{
  const pos=[.82,.15,.22,.71,.31,.23,.7,.85,.23,.72,1.66,.31,.66,2.25,.25,-.68,2.74,.19,-1.28,4.474,0];
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(pos.map((_,i)=>Number(i%3===2)),3));
  const body=new T.Mesh(geometry),mane=new T.Mesh(geometry.clone()),head=new T.Group();
  const pose=neck(T,body,mane,head);
  const {position:p,normal:n}=geometry.attributes;
  for(const bend of [0,.15,1.84]){
    pose(bend,.71,0);
    const orig=p.array.slice(),skull=head.position.clone();
    for(const shift of [.03,-.034,0]){
      pose(bend,.71,0,shift);
      assert.equal(head.position.x,skull.x);assert.equal(head.position.y,skull.y);
      assert(Math.abs(head.position.z-skull.z-shift)<1e-7);
      for(let j=0;j<p.count;j++){
        const u=Math.min(1,Math.max(0,(pos[j*3+1]-.31)/1.86));
        const expected=orig[j*3+2]+u*u*(3-2*u)*shift;
        assert(Math.abs(p.getZ(j)-expected)<1e-6);
        assert(Math.abs(mane.geometry.attributes.position.getZ(j)-expected)<1e-6);
        if(j<=3)assert(Math.abs(n.getY(j)+6*u*(1-u)*shift/1.86)<1e-6);
      }
    }
    assert.deepEqual(p.array,orig);
  }
});

for(const lite of [false,true])test('two breath pulses, one slow blink and one visit: '+(lite?'compact':'full'),t=>{
  const {a,ctx,events,advance}=meadow(lite);
  const {position:p,normal:n}=a.face.geometry.attributes;
  const rest=p.array.slice(),tail=a.root.getObjectByName('Хвост');
  const eyes=a.skull.children.filter(node=>node.name==='Глаз').map(node=>node.getObjectByName('Радужка'));
  function amplitude(tick){
    advance(tick);
    const side=[0,0];
    for(let i=0;i<rest.length;i+=3){
      if(rest[i]>-.48||rest[i+1]<-.164||rest[i+1]>-.056)continue;
      const d=Math.hypot(rest[i]-p.array[i],rest[i+1]-p.array[i+1],rest[i+2]-p.array[i+2]);
      const j=Number(rest[i+2]>0);
      side[j]=Math.max(side[j],d);
      assert(Math.abs(Math.hypot(n.array[i],n.array[i+1],n.array[i+2])-1)<.05);
    }
    return Math.min(...side);
  }
  ctx.settings.motion=true;a.interaction.action();
  assert(amplitude(87)<.0001);
  const first=amplitude(97);
  // A hard mask on the upper lip can invert a long, narrow triangle even
  // when the overall outline still looks plausible. Check the peak flare.
  const idx=a.face.geometry.index.array;
  const v=new T.Vector3(),w=new T.Vector3(),u=new T.Vector3(),old=new T.Vector3(),now=new T.Vector3();
  function cross(vertices,k,out){
    v.fromArray(vertices,idx[k]*3);
    w.fromArray(vertices,idx[k+1]*3);u.fromArray(vertices,idx[k+2]*3);
    return out.crossVectors(w.sub(v),u.sub(v));
  }
  for(let k=0;k<idx.length;k+=3){
    const j=idx[k]*3;
    if(rest[j]>-.465||rest[j+1]<-.181||rest[j+1]>-.054)continue;
    cross(rest,k,old);cross(p.array,k,now);
    if(old.lengthSq()<1e-14)continue;
    const ratio=now.length()/old.length();
    assert(ratio>.6&&ratio<1.7&&old.normalize().dot(now.normalize())>.74);
  }
  const dip=amplitude(105),second=amplitude(110);
  assert(first>.004&&first<.01&&second<first&&second>dip*1.6);
  assert(Math.abs(tail.position.z)>.012&&Math.abs(tail.position.z)<.05);
  assert(amplitude(128)<.0001);
  assert(eyes.length===2&&eyes.every(eye=>eye.visible));
  advance(153);assert(eyes.every(eye=>!eye.visible));
  advance(176);assert(eyes.every(eye=>eye.visible));
  assert.deepEqual(events,[['giraffe-bow',94],['giraffe',123]]);
  ctx.settings.motion=false;assert.equal(amplitude(179),0);
  assert.equal(tail.position.z,0);assert(!a.gesture.root.visible);
  t.diagnostic(JSON.stringify({first,dip,second}));
});

test('rest-space coat masks stay bound to the skin on both renderers, not to the camera',()=>{
  for(const lite of [false,true]){
    const {a,ctx,advance}=meadow(lite);
    const materials=[a.skin,a.face,a.crossing.adult];
    const original=materials.map(mesh=>mesh.geometry.attributes.color.array.slice());
    ctx.settings.motion=true;a.interaction.action();advance(97);
    for(const [index,mesh] of materials.entries()){
      const {color,position,wetLeather}=mesh.geometry.attributes;
      assert(mesh.material.vertexColors&&color.count===position.count);
      assert.deepEqual(color.array,original[index]);
      assert(Math.min(...color.array)>.43&&Math.max(...color.array)<1.12);
      if(lite){assert(!wetLeather);continue;}
      assert(wetLeather.normalized&&wetLeather.count===position.count);
      if(index===0)assert(!wetLeather.array.some(x=>x>0));
      else assert(wetLeather.array.some(x=>x>190));
      const shader={...T.ShaderLib.standard};
      mesh.material.onBeforeCompile(shader);
      assert(shader.vertexShader.includes('vLeather=wetLeather'));
      assert(shader.fragmentShader.includes('litPile')&&shader.fragmentShader.includes('vLeather'));
    }
    assert.equal(a.crossing.adult.material,a.crossing.calf.material);
  }
});

test('the eight hooves tip in flight but return fully flat at every landing',()=>{
  const {a,ctx}=meadow(true);
  ctx.settings.motion=true;ctx.found.add('giraffe');
  ctx.camera.position.set(-8.2,1.64,-64);ctx.camera.lookAt(-8,2,-72);
  const {adult,calf,update}=a.crossing;update(0,0);
  const feet=[];
  for(const mesh of [adult,calf]){
    const p=mesh.geometry.attributes.position;
    for(const fore of [-1,1])for(const side of [-1,1]){
      const sole=[];
      for(let k=0;k<silhouette.headStart;k++){
        if(p.getY(k)<.01&&p.getX(k)*fore>0&&p.getZ(k)*side>0)sole.push(k);
      }
      assert.equal(sole.length,7);
      sole.sort((a,b)=>p.getX(a)-p.getX(b));
      feet.push({mesh,p,toe:sole[0],heel:sole.at(-1),minimum:0,maximum:0});
    }
  }
  for(let i=1;i<=610;i++){
    update(1/60,i/60);
    for(const f of feet){
      const {p,mesh,toe,heel}=f;
      const dy=p.getY(toe)-p.getY(heel);
      const y=mesh.position.y+mesh.scale.y*(p.getY(toe)+p.getY(heel))*.5;
      if(y<.67+mesh.scale.y*.0031)assert(Math.abs(dy)<.0002);
      f.minimum=Math.min(f.minimum,dy);f.maximum=Math.max(f.maximum,dy);
    }
  }
  assert(feet.every(f=>f.minimum<-.026&&f.maximum>.017));
});

test('both mirrored walkers lean over their planted feet, not the airborne pair',t=>{
  const {a,ctx}=meadow();
  ctx.settings.motion=true;ctx.found.add('giraffe');
  ctx.camera.position.set(-13,1.64,-66);ctx.camera.lookAt(-7.25,2.77,-72.2);
  const {adult,calf,update}=a.crossing;update(0,0);
  const actors=[adult,calf].map(mesh=>{
    const p=mesh.geometry.attributes.position,feet=[[],[],[],[]],chest=[];
    for(let i=0;i<silhouette.headStart;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      if(y<.01)feet[(x<0?1:0)+(z<0?2:0)].push(i);
      if(x<-.29&&x>-.92&&y>2.18&&y<2.45)chest.push(i);
    }
    assert(chest.length&&feet.every(sole=>sole.length));
    const centre=()=>mesh.position.z+mesh.scale.z*chest.reduce((s,i)=>s+p.getZ(i),0)/chest.length;
    return {mesh,p,feet,centre,rest:centre(),supports:[0,0]};
  });
  for(let i=1;i<=450;i++){
    update(1/60,i/60);
    if(i<120)continue;
    for(const actor of actors){
      const {mesh,p,feet,centre,rest,supports}=actor;
      const y=feet.map(sole=>mesh.position.y-.67+mesh.scale.y*
        (sole.reduce((s,k)=>s+p.getY(k),0)/sole.length-.003));
      for(const pair of [0,2]){
        const other=2-pair;
        if(Math.max(y[pair],y[pair+1])>.0002||Math.min(y[other],y[other+1])<.018)continue;
        const amount=(centre()-rest)*(pair===0?1:-1);
        assert(amount>.001&&amount<.045,mesh.name+' misplaced weight at '+i+' / 60 s');
        supports[pair/2]++;
      }
    }
  }
  t.diagnostic(JSON.stringify(actors.map(a=>a.supports)));
  assert(actors.every(a=>a.supports.every(n=>n>12)));
});

test('the calf eases down after the adult and takes its last step without a second start',()=>{
  for(const fps of [15,60]){
    const {a,ctx,events}=meadow();
    ctx.settings.motion=true;ctx.found.add('giraffe');
    ctx.camera.position.set(-13,1.64,-66);ctx.camera.lookAt(-7.25,2.77,-72.2);
    const {adult,calf,update}=a.crossing;update(0,0);
    const walkers=[adult,calf].map(mesh=>{
      const p=mesh.geometry.attributes.position,soles=[];
      for(let k=0;k<silhouette.headStart;k++)if(p.getY(k)<.01)soles.push(k);
      return {mesh,p,soles,x:mesh.position.x,brake:0,stop:0,lift:0};
    });
    let remaining;
    for(let i=1;i<=10*fps;i++){
      const time=i/fps;
      update(1/fps,time);
      for(const walker of walkers){
        const {mesh,p,soles}=walker;
        const speed=(walker.x-mesh.position.x)*fps;
        walker.x=mesh.position.x;
        if(time>6){
          const deceleration=(walker.speed-speed)*fps;
          assert(speed>=0&&deceleration>=-1e-6&&deceleration<.75);
          if(deceleration>.01&&!walker.brake)walker.brake=time;
          if(speed<1e-8&&!walker.stop)walker.stop=time;
          if(soles.some(k=>mesh.position.y-.67+mesh.scale.y*(p.getY(k)-.003)>.002))walker.lift=time;
        }
        walker.speed=speed;
      }
      if(walkers[0].stop===time)remaining=calf.position.x+6.83;
    }
    const [lead,young]=walkers;
    assert(young.brake>lead.brake&&young.brake-lead.brake<.3);
    assert(young.stop-lead.stop>.35&&young.stop-lead.stop<.55);
    assert(young.lift>lead.stop&&young.lift<young.stop&&remaining>.02&&remaining<.08);
    assert(Math.abs(young.x+6.83)<1e-6&&Math.abs(lead.x+9.65)<1e-6);
    assert.deepEqual(events,[]);
  }
});
