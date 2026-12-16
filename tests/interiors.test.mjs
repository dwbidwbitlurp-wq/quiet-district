import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {buildInteriors} from '../dist/interiors.js';
import {canInspect,isFree,moveDisk,PLAYER_RADIUS} from '../dist/engine/physics.js';
import {bakeRoomShadows} from '../dist/inside/shadow.js';
import {roomShade} from '../dist/inside/softwareLight.js';

function build(software,options={}){
  const collected=[];
  const ctx={
    THREE, scene:new THREE.Scene(), camera:new THREE.PerspectiveCamera(64,1.8,.045,580),
    software, quality:'high', flashlight:{visible:false}, groundHeight:()=>.063,
    collect:id=>collected.push(id),...options
  };
  return {ctx,collected,...buildInteriors(ctx)};
}

const high=build(false), basic=build(true);
test('room variants share collision, clue locations, paths and prior street elevations',()=>{
  assert.deepEqual(high.ctx.colliders,basic.ctx.colliders);
  assert.deepEqual(high.ctx.vegetation,basic.ctx.vegetation);
  assert.deepEqual(high.ctx.interactables.map(({action,...rest})=>rest),
                   basic.ctx.interactables.map(({action,...rest})=>rest));
  for(const {ctx} of [high,basic]){
    const h=ctx.groundHeight;
    assert.equal(h(2,-11),.063);
    assert.equal(h(20,-12),.14);
    assert.equal(h(23.6,-12),.192);
    assert.equal(h(-13,-21),.14);
    assert.equal(h(-13,-33.5),.063);
    for(const [x,z,dx,dz] of [
      [5,-12,18,0],[22,-21,0,9],[-13,-18,0,-16],[-2,-24,-11,0]
    ]){
      for(const inset of [-.32,0,.32]){
        const a={x:x+(dz?inset:0),z:z+(dx?inset:0)};
        const p={...a};
        assert.ok(isFree(a.x,a.z,ctx));
        moveDisk(p,dx,dz,ctx);
        assert.ok(Math.hypot(p.x-a.x-dx,p.z-a.z-dz)<.001,'route failed at '+JSON.stringify(a));
        moveDisk(p,-dx,-dz,ctx);
        assert.ok(Math.hypot(p.x-a.x,p.z-a.z)<.001,'return failed at '+JSON.stringify(a));
      }
    }
  }
});

test('both clues can be inspected on their support, never through the partition',()=>{
  for(const {ctx,collected} of [high,basic]){
    const clue=id=>ctx.interactables.find(i=>i.id===id);
    for(const [id,x,z] of [['chapel',23.82,-12],['home',-8.4,-26.91]]){
      const obj=clue(id);
      const yaw=Math.atan2(x-obj.x,z-obj.z);
      assert.ok(isFree(x,z,ctx));
      assert.ok(canInspect({x,z,yaw},obj,ctx));
      assert.ok(!canInspect({x,z,yaw:yaw+Math.PI},obj,ctx));
      obj.action();
    }
    assert.deepEqual(collected,['chapel','home']);
    const behind={x:-8.4,z:-30.61,yaw:Math.PI};
    assert.ok(isFree(behind.x,behind.z,ctx));
    assert.ok(!canInspect(behind,clue('home'),ctx));
  }
});

test('the parlor sofa has recessed backing behind the cut cloth in both renderers',()=>{
  for(const {ctx,rooms} of [high,basic]){
    const parlor=rooms.find(room=>room.userData.area==='home');
    const meshes=parlor.children.filter(mesh=>mesh.name.startsWith('House · parlor furniture and fan'));
    const frontAt=z=>new THREE.Raycaster(new THREE.Vector3(-16.8,.446,z),
      new THREE.Vector3(-1,0,0),0,.8).intersectObjects(meshes,false)[0]?.point.x;
    const cut=frontAt(-23.124),cloth=frontAt(-23.46);
    assert.ok(cloth-cut>.045&&cloth-cut<.061,'recessed backing must remain visible through the physical opening');
    assert.ok(ctx.colliders.some(o=>o.minX===-18.55&&o.maxX===-17.196&&
      o.minZ===-25.424&&o.maxZ===-21.863&&o.sight===false));
  }
});

// All architectural meshes are in world metres. Clip each triangle edge to
// the torso and full crouch-to-run head envelope and test every 9 cm. A point on a solid
// face must stay out of the near frustum. Its farthest corner is 15.3 cm
// from the eye at photo FOV 104 degrees on a 21:9 display.
// Transparent light shafts, floor shadows and halos intentionally have no tile.
function auditEyes(mesh,ctx){
  const geo=mesh.geometry;
  if(!geo?.attributes.roomTile)return 0;
  const p=geo.attributes.position.array,k=geo.index.array;
  const low=.46,high=1.946;
  let tested=0;
  for(let i=0;i<k.length;i+=3){
    const a=k[i]*3,b=k[i+1]*3,c=k[i+2]*3;
    if(Math.min(p[a+1],p[b+1],p[c+1])>high||Math.max(p[a+1],p[b+1],p[c+1])<low)continue;
    for(const [from,to] of [[a,b],[b,c],[c,a]]){
      const dx=p[to]-p[from],dy=p[to+1]-p[from+1],dz=p[to+2]-p[from+2];
      let lo=0,hi=1;
      if(Math.abs(dy)>.0001){
        const t1=(low-p[from+1])/dy,t2=(high-p[from+1])/dy;
        lo=Math.max(0,Math.min(t1,t2));hi=Math.min(1,Math.max(t1,t2));
      }else if(p[from+1]<low||p[from+1]>high)continue;
      if(lo>hi)continue;
      const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)*(hi-lo)/.09));
      for(let j=0;j<=n;j++){
        const w=lo+(hi-lo)*j/n;
        const x=p[from]+w*dx,z=p[from+2]+w*dz;
        tested++;
        const margin=p[from+1]+w*dy >= .901 ? .153 : .09;
        if(isFree(x,z,ctx,PLAYER_RADIUS-margin)){
          assert.fail(mesh.name+' intersects the camera near '+[x,p[from+1]+w*dy,z].join(', '));
        }
      }
    }
  }
  return tested;
}
for(const {ctx,rooms} of [high,basic]){
  test((ctx.software?'software':'WebGL')+' geometry leaves camera clearance standing, crouched or running',()=>{
    for(const room of rooms){
      let samples=0;
      for(const mesh of room.children)samples+=auditEyes(mesh,ctx);
      assert.ok(samples>1000,'expected a detailed mesh');
    }
  });
}

test('LOD changes cannot hide the shell or leave missing close props or stale flashlight',()=>{
  for(const {ctx,rooms,update} of [high,basic]){
    ctx.camera.position.set(0,1.6,32);
    ctx.quality='low';
    update();
    for(const room of rooms){
      assert.ok(room.children.some(m=>m.visible&&m.userData.detail===0));
      assert.ok(room.children.every(m=>m.userData.detail!==2||!m.visible));
    }
    for(const room of rooms){
      const item=ctx.interactables.find(i=>i.id===room.userData.area);
      ctx.camera.position.set(item.x-1,1.6,item.z+1);
      ctx.flashlight.visible=true;
      update();
      assert.ok(room.children.every(m=>m.visible));
      const mat=room.children.find(m=>m.geometry.attributes.roomTile).material;
      assert.equal(mat.userData.roomLamp.value,1);
      ctx.flashlight.visible=false;update();
      assert.equal(mat.userData.roomLamp.value,0);
    }
  }
});

test('finite material, vertex and software irradiance data for every batch',()=>{
  const col=new THREE.Color();
  for(const {ctx,rooms} of [high,basic])for(const room of rooms)for(const obj of room.children){
    const g=obj.geometry;
    if(!g)continue;
    for(const attr of Object.values(g.attributes))assert.ok(attr.array.every(Number.isFinite),obj.name);
    const {position:p,roomTile:t,normal:n,color:c,roomTrim:trim}=g.attributes;
    if(!t)continue;
    if(!ctx.software){
      assert.equal(trim.count,p.count);
      assert.equal(trim.itemSize,2);
      assert.ok(trim.array instanceof Int16Array);
      assert.ok(g.attributes.uv.array instanceof Float32Array);
      for(let i=0;i<t.count;i++){
        const a=trim.getX(i),b=trim.getY(i);
        if(t.getX(i)===6){assert.ok(a>=0&&b>=0&&b<=3);continue;}
        if(a||b)assert.ok(a&&b&&Math.abs(a)<32767&&Math.abs(b)<32767);
      }
    }
    assert.ok(g.index.array.every(v=>v<p.count));
    assert.equal(t.count,p.count);
    if(!ctx.software)continue;
    for(let i=0;i<p.count;i++){
      roomShade(t.getX(i),p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i),
                c.getX(i),c.getY(i),c.getZ(i),col);
      if(!Number.isFinite(col.r+col.g+col.b)||Math.min(col.r,col.g,col.b)<0)
        assert.fail('invalid colour in '+obj.name);
    }
  }
});


// TextureLoader is intentionally asynchronous in a browser. Verify that all
// optional etchings disappear cleanly without a decoder while the dimensional
// models remain playable; no placeholder rectangles should replace the clues.
test('a missing optional print or atlas cannot hide the hand-built clue geometry',()=>{
  const existing=globalThis.document,load=THREE.TextureLoader.prototype.load;
  const jobs=new Map();
  try{
    globalThis.document={createElementNS(){throw Error('unexpected document access');}};
    THREE.TextureLoader.prototype.load=function(url,success,progress,error){
      const texture=new THREE.Texture();
      jobs.set(new URL(url).pathname.split('/').pop(),{texture,success,error});
      return texture;
    };
    const {ctx,rooms}=build(false);
    const surface=rooms[0].children.find(o=>o.geometry?.attributes?.roomTile).material;
    const shader={uniforms:{},vertexShader:THREE.ShaderLib.basic.vertexShader,fragmentShader:THREE.ShaderLib.basic.fragmentShader};
    surface.onBeforeCompile(shader);
    assert.ok(shader.uniforms.chapelAtlas.value.isDataTexture);
    assert.ok(shader.uniforms.roomShadow.value.isDataTexture);
    assert.ok(jobs.has('park.webp')&&jobs.has('ink.webp'));
    for(const record of jobs.values())record.error?.(Error('offline'));
    for(const room of rooms){
      assert.ok(room.children.some(o=>o.geometry?.attributes.roomTile?.array.includes(20)));
      for(const o of room.children)if(o.material.map)assert.equal(o.material.visible,false);
    }
    assert.equal(ctx.interactables.length,2);
    const atlas=jobs.get('wear.webp');
    atlas.success(atlas.texture);
    assert.equal(shader.uniforms.chapelAtlas.value,atlas.texture);
    assert.equal(atlas.texture.flipY,false);
  }finally{
    THREE.TextureLoader.prototype.load=load;
    if(existing===undefined)delete globalThis.document;else globalThis.document=existing;
  }
});

test('one packed texture shadows pews and sideboard, not the clear bays or software path',()=>{
  const material=world=>world.rooms[0].children.find(o=>o.geometry?.attributes.roomTile).material;
  assert.equal(material(basic).userData.roomShadow.value,null);
  const texture=material(high).userData.roomShadow.value;
  const {width,height,data}=texture.image;
  assert.equal(width,2*height);
  assert.ok(data.byteLength<=2*1024*1024);
  const pixel=(x,z)=>{
    const u=x>0?(x-4.5)/27:1+(x+20.5)/18,v=x>0?(z+21.5)/19:(z+34.5)/17;
    const i=4*(Math.floor(u*height)+width*Math.floor(v*height));
    return data.subarray(i,i+4);
  };
  assert.ok(pixel(25,-12)[2]>148);
  assert.ok(pixel(13.71,-8.22)[2]>140);
  assert.ok(pixel(-8.4,-28.3)[2]>150);
  assert.ok(pixel(13,-12)[2]<48);
  assert.ok(pixel(-13,-21.5)[2]<10);
  assert.ok(pixel(25-.96*34/31,-12+.96*24/31)[0]>24,'direct shadow of altar');
  assert.ok(pixel(25-.96/.449,-12-.96*.392/.449)[1]>24,'reflected shadow of altar');
});

test('suspended dust uses bounded world-space animation, respects motion setting and low mode',()=>{
  for(const {ctx,rooms,update} of [high,basic]){
    ctx.settings={motion:false};
    for(const g of rooms){
      const cloud=g.children.find(o=>o.isPoints);
      assert.ok(cloud);
      assert.equal(cloud.userData.softwareMotes,g.userData.area);
      assert.equal(cloud.geometry.attributes.phase.count,cloud.geometry.attributes.position.count);
      const age=cloud.material.uniforms.age;
      const old=age.value;
      ctx.quality='low';
      update(.7);
      assert.equal(cloud.geometry.drawRange.count,0);
      assert.equal(age.value,old);
      ctx.quality='high';ctx.settings.motion=true;
      update(4);
      assert.ok(age.value>old&&age.value<=old+.10001);
      assert.equal(cloud.geometry.drawRange.count,cloud.geometry.attributes.position.count);
      ctx.settings.motion=false;
    }
  }
});


// Flood all legal cells independently of the marked quest route. This also
// protects players loading into the recess behind the old collapsed boards.
test('no disconnected, walkable islands inside either room footprint',()=>{
  for(const [x0,z0,w,d] of [[6,-20,24,16],[-19,-33,15,14]]){
    const cols=w*10+1,rows=d*10+1;
    const floor=new Uint8Array(cols*rows);
    let pockets=0;
    for(let i=0;i<floor.length;i++){
      const x=x0+(i%cols)/10,z=z0+Math.floor(i/cols)/10;
      floor[i]=isFree(x,z,high.ctx)?1:0;
    }
    for(let i=0;i<floor.length;i++){
      if(!floor[i])continue;
      pockets++;
      const stack=[i];floor[i]=0;
      while(stack.length){
        const j=stack.pop();
        for(const k of [j-1,j+1,j-cols,j+cols]){
          if(floor[k]&&Math.abs(k%cols-j%cols)<=1){floor[k]=0;stack.push(k);}
        }
      }
    }
    assert.equal(pockets,1,'inaccessible free cells near '+x0+', '+z0);
  }
  const p={x:-13,z:-28.47};
  moveDisk(p,-4.76,0,high.ctx);
  moveDisk(p,0,2.52,high.ctx);
  assert.ok(Math.hypot(p.x+17.76,p.z+25.95)<.01,'passage behind the boards');
});

test('packed surfaces retain unit normals, dark colour precision and pinned fabric edges',()=>{
  const moving=[];
  for(const {ctx,rooms,update} of [high,basic]){
    let bytes=0,vertices=0,free=0,pinned=0;
    for(const obj of rooms.flatMap(g=>g.children)){
      const attrs=obj.geometry?.attributes;
      if(!attrs?.roomTile)continue;
      const {normal:n,color:c,position:p,roomTile:t,roomTrim:trim,flex}=attrs;
      for(const a of Object.values(attrs))bytes+=a.array.byteLength;
      vertices+=p.count;
      assert.ok(n.normalized&&c.normalized);
      assert.ok(c.array instanceof Uint16Array&&t.array instanceof Uint8Array);
      for(let i=0;i<p.count;i++){
        const magnitude=Math.hypot(n.getX(i),n.getY(i),n.getZ(i));
        if(Math.abs(magnitude-1)>.007)assert.fail('non-unit normal on '+obj.name);
        if(t.getX(i)!==6)continue;
        const f=ctx.software?flex?.getX(i)||0:trim.getX(i)/2048;
        if(!f){pinned++;continue;}
        assert.ok(f>0&&f<.65);
        free++;
      }
    }
    assert.ok(bytes/vertices<=(ctx.software?31:34));
    assert.ok(free>60&&pinned>10);
    moving.push(free);
    const mat=rooms[0].children.find(o=>o.geometry?.attributes.roomTile).material;
    const wind=mat.userData.roomWind.value;
    ctx.quality='high';ctx.settings={motion:true};update(.016,9.3);
    assert.deepEqual(wind.toArray(),[9.3,1]);
    ctx.settings.motion=false;update(.016,9.5);assert.equal(wind.y,0);
    ctx.quality='low';ctx.settings.motion=true;update(.016,9.7);assert.equal(wind.y,0);
    ctx.quality='high';update();
  }
  assert.ok(moving[1]<=moving[0]);
});

test('phone atlas keeps one scalar channel and a small readback surface; software keeps the source',()=>{
  const previous=globalThis.document,load=THREE.TextureLoader.prototype.load;
  try{
    let strips=0,y0=0,canvas=null,atlas=null;
    globalThis.document={
      createElementNS(){throw Error('unexpected document access');},
      createElement(tag){
        assert.equal(tag,'canvas');
        return canvas={width:0,height:0,getContext(){
          return {
            drawImage(im,x,y,w,h){y0=-y;assert.equal(w,1152);assert.equal(w,h);},
            getImageData(x,y,w,h){
              assert.equal(w,1152);assert.equal(h,96);assert.equal(y0,strips*96);
              const data=new Uint8Array(4*w*h);
              data[0]=++strips;
              data[1]=244;data[2]=198;data[3]=255;
              data[data.length-4]=87;
              return {data};
            }
          };
        }};
      }
    };
    THREE.TextureLoader.prototype.load=function(url,success){
      const texture=new THREE.Texture({width:1536,height:1536});
      if(url.endsWith('/wear.webp'))atlas={texture,success};
      return texture;
    };
    const surface=world=>world.rooms[0].children.find(o=>o.geometry?.attributes.roomTile).material.userData;
    const mobile=surface(build(false,{mobile:true,quality:'medium'}));
    let disposed=false;atlas.texture.addEventListener('dispose',()=>{disposed=true;});
    atlas.success(atlas.texture);
    const packed=mobile.softwareRoomAtlas;
    assert.ok(disposed&&packed.isDataTexture);
    assert.equal(packed.format,THREE.RedFormat);assert.equal(packed.flipY,false);
    assert.equal(packed.generateMipmaps,true);
    assert.equal(packed.image.data.byteLength,1152**2);
    assert.equal(mobile.roomShadow.value.image.data.byteLength,384*768*4);
    assert.equal(strips,12);assert.equal(canvas.width*canvas.height,1);
    for(let i=0;i<strips;i++)assert.equal(packed.image.data[1152*96*i],i+1);
    assert.equal(packed.image.data.at(-1),87);
    const software=surface(build(true,{mobile:true}));
    atlas.success(atlas.texture);
    assert.equal(software.softwareRoomAtlas,atlas.texture);
    assert.equal(software.roomShadow.value,null);
    assert.equal(strips,12);
  }finally{
    THREE.TextureLoader.prototype.load=load;
    if(previous===undefined)delete globalThis.document;else globalThis.document=previous;
  }
});

test('software irradiance field separately controls sunlight, bounce, and contact on both floors',()=>{
  const at=(x,z,direct=1,bounce=1,contact=1,tile=3)=>
    roomShade(tile,x,.14,z,0,1,0,1,1,1,{},{direct,bounce,contact});
  for(const [x,z] of [[21,-16],[-16,-27],[-12,-27]]){
    const lit=at(x,z),dark=at(x,z,0),half=at(x,z,1,1,.5);
    assert.ok(lit.r>dark.r+.5);
    assert.ok(lit.g>dark.g+.3);
    assert.ok(Math.abs(half.r-.5*lit.r)<.0001);
    assert.equal(at(x,z,1,0,0,1).r,at(x,z,1,1,1,1).r,'walls unaffected');
  }
  assert.ok(at(21,-10).r>at(21,-10,1,0).r+.35);
  assert.equal(at(-12,-27).r,at(-12,-27,1,0).r);
});

test('the two local worktop silhouettes use only the spare channel of the house',()=>{
  const base=bakeRoomShadows(THREE,high.rooms,512);
  const texture=high.rooms[0].children.find(o=>o.geometry?.attributes.roomTile).material.userData.roomShadow.value;
  const {height:size,width,data}=texture.image;
  const plain=base.image.data;
  assert.equal(plain.byteLength,data.byteLength);
  let edgePixels=0;
  for(let i=0;i<plain.length;i++){
    if(data[i]===plain[i])continue;
    if((i&3)!==1||(i>>2)%width<size)assert.fail('table shape altered the room shadow field');
    if(data[i]>0&&data[i]<255)edgePixels++;
  }
  assert.ok(edgePixels>600);
  function density(x,z){
    const u=x>0?.5+.25*(x-24.36)/1.28:.75+.25*(z+28.96)/1.17;
    const v=x>0?(z+13.65)/3.3:(x+10.18)/3.5;
    return data[(Math.floor(v*size)*width+Math.floor(u*width))*4+1];
  }
  assert.ok(density(24.87,-11.93)>188,'shadow of wing');
  assert.ok(density(-8.56,-28.3)>188,'shadow of card');
  assert.ok(density(24.5,-12.5)<12,'unobstructed altar cloth');
  assert.ok(density(-8.87,-28.56)<12,'unobstructed sideboard');
  base.dispose();
});

test('portal visibility follows photo rotation, not stale world matrices or a frozen simulation tick',()=>{
  for(const software of [true,false]){
    const {ctx,rooms,visibility}=build(software);
    const camera=ctx.camera,initial=ctx.colliders.map(o=>({...o}));
    const find=id=>rooms.find(r=>r.userData.area===id);
    const props=id=>find(id).children.filter(o=>o.userData.detail>0);
    const shown=id=>props(id).some(o=>o.visible);
    for(const [id,x,z,tx,tz] of [
      ['chapel',0,-12,25,-12],['chapel',22,-24,22,-9],
      ['home',-13,-15,-13,-29],['home',0,-24,-11,-24],['home',-13,-37,-13,-24]
    ]){
      camera.position.set(x,1.68,z);
      camera.lookAt(tx,1.65,tz);visibility();
      assert.ok(shown(id),'expected at least one visible prop through '+id);
      // Do not call camera.updateMatrixWorld or any animation callback.
      camera.rotation.y+=Math.PI;visibility();
      assert.ok(!shown(id),'hidden aperture still drawing '+id);
      assert.ok(find(id).children.filter(o=>o.userData.detail===0).every(o=>o.visible));
      assert.ok(props(id).every(o=>o.userData.roomsPortalCull));
    }
    for(const [id,x,z,tx,tz] of [
      ['chapel',31.6,-12,12,-12],['chapel',15,-1,15,-9],['home',-24,-24,-13,-24]
    ]){
      camera.position.set(x,1.68,z);camera.lookAt(tx,1.65,tz);visibility();
      assert.equal(shown(id),false,'view through solid wall: '+id);
    }
    assert.deepEqual(ctx.colliders,initial);
  }
});

// A folded note can look convincing head-on even when it floats above
// its support. Sample the front and back and the real cavity of the
// displaced drawer; both renderer variants must keep this relief.
test('the card has two seated folds above an open drawer, also without texture decoding',()=>{
  for(const {rooms} of [high,basic]){
    const home=rooms.find(g=>g.userData.area==='home');
    const ray=(x,y,z,dy=-1,dz=0)=>{
      const cast=new THREE.Raycaster(new THREE.Vector3(x,y,z),new THREE.Vector3(0,dy,dz),0,.68);
      return cast.intersectObject(home,true).filter(o=>o.object.geometry.attributes.roomTile);
    };
    const tile=hit=>hit.object.geometry.attributes.roomTile.getX(hit.face.a);
    const topAt=z=>ray(-8.409,1.3,z);
    for(const z of [-28.148,-28.757]){
      const [edge,support]=topAt(z);
      assert.equal(tile(support),0,'rests on timber');
      assert.ok(edge.point.y>=support.point.y&&edge.point.y-support.point.y<.006);
    }
    const front=topAt(-28.3)[0],back=topAt(-28.466)[0];
    assert.equal(tile(front),20);
    assert.equal(tile(back),12);
    assert.ok(back.point.y>front.point.y+.06);
    const start=[-8.39,.538,-27.804];
    const depth=ray(...start,0,-1)[0].distance+ray(...start,0,1)[0].distance;
    assert.ok(depth>.224&&depth<.27);
    const floor=ray(...start)[0],pack=ray(-8.6,.538,-27.804)[0];
    assert.equal(tile(floor),0);assert.equal(tile(pack),12);
    assert.ok(pack.point.y>floor.point.y+.12);
  }
});

test('a late print cannot hide the fallback geometry after the loading deadline',()=>{
  const existing=globalThis.document,load=THREE.TextureLoader.prototype.load;
  try{
    globalThis.document={createElementNS(){throw Error('unexpected document access');}};
    for(const software of [true,false]){
      const jobs=new Map();
      THREE.TextureLoader.prototype.load=function(url,success){
        const t=new THREE.Texture(), file=new URL(url).pathname.split('/').pop();
        jobs.set(file,()=>{t.image={width:256,height:192};success(t);});return t;
      };
      const {rooms,ctx,repairAssets}=build(software);
      const prints=rooms.flatMap(r=>r.children).filter(m=>m.material.userData.roomPrint);
      const count=()=>prints.filter(o=>o.material.visible).length;
      assert.equal(prints.length,3);assert.equal(count(),0);
      jobs.get('park.webp')();
      assert.equal(count(),1);
      assert.equal(repairAssets(),2);assert.equal(repairAssets(),0);
      assert.equal(count(),1);assert.equal(ctx.interactables.length,2);
      jobs.get('ink.webp')();jobs.get('archive.webp')();
      assert.equal(count(),software?1:3,'offline CPU packets remain untextured');
    }
  }finally{
    THREE.TextureLoader.prototype.load=load;
    if(existing===undefined)delete globalThis.document;else globalThis.document=existing;
  }
});

// In an oblique view a wood stop hides almost all of the stone return.
// Its last visible sliver still must not fight the edge of the plaster.
test('the 24 jambs face into the chapel openings with no coincident return',()=>{
  for(const {rooms} of [high,basic]){
    const chapel=rooms.find(g=>g.userData.area==='chapel');
    const check=(end,depth,sign,u,halfWidth)=>{
      const P=(a,b,c)=>new THREE.Vector3(...(end?[depth+sign*c,b,u+a]:[u+a,b,depth+sign*c]));
      for(const side of [-1,1]){
        const eye=P(-side*.628,1.78,1.35);
        const point=P(side*(halfWidth-.012),3.124,.172);
        const direction=point.clone().sub(eye).normalize();
        const cast=new THREE.Raycaster(eye,direction,0,eye.distanceTo(point)+.095);
        const hits=cast.intersectObject(chapel,true).filter(o=>o.object.geometry.attributes.roomTile);
        const name='jamb '+point.toArray();
        assert.ok(hits.length>0,name);
        assert.equal(hits[0].object.geometry.attributes.roomTile.getX(hits[0].face.a),13,name);
        assert.ok(hits[0].point.distanceTo(point)<.025,name);
        assert.ok(hits.length===1||hits[1].distance>hits[0].distance+.006,name);
      }
    };
    for(const sign of [-1,1]) for(const u of [8.35,13,17.68,22,27]){
      if(sign===1&&u===22)continue; // the north bay has collapsed
      check(false,-12-7.79*sign,sign,u,1.135);
    }
    for(const u of [-16.45,-7.55])check(true,29.79,-1,u,1.185);
    check(true,6.21,1,-12,2);
  }
});
// A continuous piece of coping used to protrude across the louvred vent.
// Probe the masonry gap as well as the forged drops on the opened leaves.
test('the vent clears the coping and each door pull stands off the old timber',()=>{
  for(const {rooms} of [high,basic]){
    const chapel=rooms.find(g=>g.userData.area==='chapel');
    const horizontal=(x,y,z,dx)=>{
      const cast=new THREE.Raycaster(new THREE.Vector3(x,y,z),new THREE.Vector3(dx,0,0),0,.87);
      const hits=cast.intersectObject(chapel,true).filter(o=>o.object.geometry.attributes.roomTile);
      return hits.map(h=>[h.object.geometry.attributes.roomTile.getX(h.face.a),h.point.x]);
    };
    for(const y of [9.339,9.578]){
      for(const z of [-12.62,-12.003,-11.38]){
        const traces=horizontal(5.41,y,z,1);
        assert.ok(traces.length>0);
        assert.ok(!traces.some(([m])=>m===9),'transom crosses the vent');
      }
    }
    for(const s of [-1,1]){
      const hits=horizontal(7.23,1.228,-12+3.739*s,-1);
      const [m,x]=hits[0],panel=hits.find(([m])=>m===0);
      assert.equal(m,21);
      assert.ok(panel&&x-panel[1]>.10&&x-panel[1]<.16);
    }
  }
});

// The ceiling beam and the fan used to overlap from the side of the sofa.
// Test actual blade-then-plaster rays, independent of the display resolution.
test('all five fan tips silhouette against the ceiling from both sides of the fallen slab',()=>{
  for(const {ctx,rooms} of [high,basic]){
    const home=rooms.find(g=>g.userData.area==='home');
    const tile=hit=>hit.object.geometry.attributes.roomTile.getX(hit.face.a);
    for(const [x,z] of [[-16.77,-23.12],[-17.52,-25.74]]){
      assert.ok(isFree(x,z,ctx));
      const eye=new THREE.Vector3(x,1.2,z);
      for(let j=0;j<5;j++){
        const angle=j*2*Math.PI/5+.895;
        const tip=new THREE.Vector3(-11.497+1.314*Math.cos(angle),3.751,-26.032-1.314*Math.sin(angle));
        const ray=new THREE.Raycaster(eye,tip.clone().sub(eye).normalize(),0,17);
        const hits=ray.intersectObject(home,true).filter(h=>h.object.geometry.attributes.roomTile);
        const background=hits.find(h=>h.point.y>4.18);
        assert.equal(tile(hits[0]),0);
        assert.ok(hits[0].point.distanceTo(tip)<.12);
        assert.ok(background&&tile(background)===1);
      }
    }
  }
});

test('paired shaft sections share one axis and cannot double the brightness edge-on',()=>{
  for(const g of basic.rooms)assert.ok(g.children.every(o=>!o.geometry.attributes.accent));
  for(const g of high.rooms){
    let pairs=0;
    for(const mesh of g.children){
      const {accent,beamPlane,beamCross}=mesh.geometry.attributes;
      if(!accent)continue;
      for(let j=0;j<accent.count;){
        if(accent.getX(j)<1.5){j+=4;continue;}
        assert.equal(accent.getX(j+4),2);
        assert.equal(accent.getY(j),accent.getY(j+4));
        const v=(a,j)=>new THREE.Vector4().fromBufferAttribute(a,j);
        const normal=v(beamPlane,j),across=v(beamCross,j);
        assert.ok(normal.clone().sub(v(beamCross,j+4)).length()<1e-4);
        assert.ok(across.clone().add(v(beamPlane,j+4)).length()<1e-4);
        const eye=new THREE.Vector4(-15.47,1.78,-22.76,1);
        const alpha=i=>{
          const x=v(beamPlane,i).dot(eye),y=v(beamCross,i).dot(eye);
          return x*x/Math.max(.039,x*x+y*y);
        };
        assert.ok(alpha(j)+alpha(j+4)<=1.0001);
        j+=8;pairs++;
      }
    }
    assert.ok(pairs>0);
  }
});

test('rose has leaded panes around two broad mullions; brass rests against the screen',()=>{
  for(const {rooms} of [high,basic]){
    const chapel=rooms.find(g=>g.userData.area==='chapel');
    const material=hit=>hit.object.geometry.attributes.roomTile.getX(hit.face.a);
    const ray=(y,z)=>{
      const cast=new THREE.Raycaster(new THREE.Vector3(26.55,y,z),new THREE.Vector3(1,0,0),0,3.54);
      return cast.intersectObject(chapel,true).filter(o=>o.object.geometry.attributes.roomTile);
    };
    for(const [y,z] of [[8.39,-11.167],[9.1,-11.884]]){
      const [mullion,glass]=ray(y,z);
      assert.equal(material(mullion),0);
      assert.equal(material(glass),17);
      assert.ok(glass.distance-mullion.distance>.12);
    }
    assert.equal(material(ray(8.952,-11.427)[0]),17);
    for(const [y,z] of [[3.116,-12.003],[4.053,-11.456]]){
      const [relief,board]=ray(y,z);
      assert.equal(material(relief),21);
      assert.equal(material(board),0);
      assert.ok(board.distance-relief.distance<=.13);
    }
  }
});

test('bound hymnals sit on their shelves; loose end volumes rest against the stile',()=>{
  for(const {rooms} of [high,basic]){
    const chapel=rooms.find(g=>g.userData.area==='chapel');
    const rows=[12,12,3,12].map(n=>Array.from({length:n},()=>new THREE.Box3()));
    for(const obj of chapel.children.filter(o=>o.name.includes('hymn cupboard'))){
      const {roomTile:t,position:p}=obj.geometry.attributes;
      for(let k=0;k<t.count;k++){
        if(t.getX(k)!==6)continue;
        const x=p.getX(k),y=p.getY(k),z=p.getZ(k);
        if(z< -18.84||z> -18.214||x<9.236||x>10.556)continue;
        const i=Math.floor((y-.24)/.421);
        if(!rows[i]||(i===2&&x>9.584))continue;
        const j=Math.min(11,Math.round((x-9.289)/.093));
        rows[i][j].expandByPoint(new THREE.Vector3(x,y,z));
      }
    }
    rows.forEach((shelf,i)=>{
      const base=.2505+.421*i;
      let edge=9.234;
      for(const {min,max} of shelf){
        assert.ok(Math.abs(min.y-base)<1e-5&&max.y<base+.348);
        assert.ok(min.x>edge&&max.x<=10.55201);
        edge=max.x;
      }
      if(i!==2)assert.ok(Math.abs(edge-10.552)<1e-5);
    });
  }
});

test('reflected daylight models the enamel, upholstery and hymnals without a global exposure lift',()=>{
  const col=new THREE.Color();
  function luma(t,x,y,z,n){
    roomShade(t,x,y,z,...n,.2,.2,.2,col);
    return .213*col.r+.715*col.g+.072*col.b;
  }
  for(const [t,x,y,z,n] of [[4,-7.3,1.52,-20.13,[0,0,-1]],
                           [6,-17.83,1.16,-23.667,[1,0,0]],
                           [6,9.709,1.38,-18.31,[0,0,1]]]){
    const facing=luma(t,x,y,z,n);
    const back=luma(t,x,y,z,n.map(v=>-v));
    assert.ok(facing>back*1.35,JSON.stringify({t,x,y,z,facing,back}));
  }
});

test('the linen runner is continuous over the front arris and the carved aisle stays clear',()=>{
  for(const {rooms} of [high,basic]){
    const chapel=rooms.find(g=>g.userData.area==='chapel');
    const read=(x,y,z,dx,dy,dz,d)=>{
      const r=new THREE.Raycaster(new THREE.Vector3(x,y,z),new THREE.Vector3(dx,dy,dz),0,d);
      return r.intersectObject(chapel,true).filter(o=>o.object.geometry.attributes.roomTile);
    };
    for(let i=0;i<15;i++){
      const z=-12.81+.093*i;
      const top=read(24.517,1.02,z,0,-1,0,.1)[0];
      const edge=read(24.294,.888,z,1,0,0,.167)[0];
      for(const h of [top,edge])assert.equal(h.object.geometry.attributes.roomTile.getX(h.face.a),6);
      assert.ok(Math.abs(top.point.y-.9745)<.00001);
      assert.ok(edge.point.x<24.417);
    }
    for(const z of [-13.074,-12.946,-11.072,-10.995]){
      for(const y of [.418,.942])assert.equal(read(7.378,y,z,1,0,0,14.381).length,0);
    }
  }
});
test('quality changes resize the shared room shadow and release the old allocation',()=>{
  const rig=build(false,{quality:'low',onQuality:[]});
  const material=rig.rooms[0].children.find(o=>o.geometry?.attributes.roomTile).material;
  const uniform=material.userData.roomShadow, callbacks=rig.ctx.onQuality;
  assert.equal(callbacks.length,1);
  assert.equal(uniform.value.image.height,256);
  const watch=texture=>texture.addEventListener('dispose',()=>{released++;});
  let released=0;
  watch(uniform.value);
  for(const [q,span,fine,count] of [['high',512,1,1],['medium',512,.67,1],['low',256,0,2],
                                   ['low',256,0,2],['high',512,1,3],['low',256,0,4]]){
    const was=uniform.value;
    rig.ctx.quality=q;
    for(const apply of callbacks)apply(q);
    assert.equal(uniform.value.image.height,span);
    assert.equal(material.userData.roomFine.value,fine);
    assert.equal(released,count);
    if(was!==uniform.value)watch(uniform.value);
  }
  material.dispose();
  assert.equal(callbacks.length,0);
  assert.equal(uniform.value,null);
  assert.equal(released,5);
});
test('climbing ivy shades the jamb but not the sill, glass or exterior reveal',()=>{
  const lux=(tile,y,z=-28.978,nz=1)=>roomShade(tile,-11.284,y,z,0,0,nz,1,1,1,{}).r;
  assert.ok(lux(8,2.1)<.47*lux(1,2.1));
  assert.equal(lux(8,.19),lux(1,.19));
  assert.equal(lux(8,2.1,-29.406,-1),lux(1,2.1,-29.406,-1));
  assert.ok(lux(18,2.1)>lux(1,2.1)*6);
});
