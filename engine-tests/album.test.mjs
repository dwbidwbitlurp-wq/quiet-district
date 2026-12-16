import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PAGES,photoPage,createAlbum,shotName} from '../dist/engine/album.js';
import {makeWorld} from '../tests/world.mjs';
import {isFree} from '../dist/engine/physics.js';
const blob=()=>new Blob([new Uint8Array([255,216,255,1,2,3,255,217])],{type:'image/jpeg'});
const frame=()=>({width:1312,height:986,blob:blob(),thumb:blob()});
const mockDB=(data=[])=>{
  const records=new Map(data.map(row=>[row.id,row]));
  return {
    records,
    read:async()=>[...records.values()],
    async change(id,previous,current){
      const prior=records.get(id)||null;
      if((prior?.stamp??null)!==previous)return {current:prior,conflict:true};
      if(current)records.set(id,current);else records.delete(id);
      return {current,conflict:false};
    }
  };
};
test('only active game locations are mapped, and turning away from the animal yields a park print',()=>{
  const ctx=makeWorld();
  ctx.giraffe=ctx.animal;
  const {camera}=ctx;
  function site(x,z,tx,tz,ty=1.5) {
    camera.position.set(x,1.64,z);camera.lookAt(tx,ty,tz);camera.updateMatrixWorld(true);
    return photoPage(ctx).id;
  }
  assert.equal(PAGES.length,6);
  assert.equal(site(0,32,0,-12),'street');
  assert.equal(site(-13.5,-8,-15,-13),'alley');
  assert.equal(site(8,-12,25,-12),'chapel');
  assert.equal(site(-13,-21,-13,-31),'home');
  assert.equal(site(8,-25,12,-28),'park');
  assert.equal(site(-14.08,-46.7,-14,-65),'park');
  const pose=[4.19,-41.85];
  assert.ok(isFree(...pose,ctx));
  for(const [aspect,fov] of [[320/568,84],[1,62],[844/390,64]]){
    camera.aspect=aspect;camera.fov=fov;camera.updateProjectionMatrix();
    assert.equal(site(...pose,5.21,-47.6,2.77),'meadow');
    assert.equal(site(...pose,5.21,-34),'park');
    const wall={minX:-30,maxX:30,minZ:-44.2,maxZ:-44};
    ctx.colliders.push(wall);
    assert.equal(site(...pose,5.21,-47.6,2.77),'park');
    ctx.colliders.pop();
  }
  assert.equal(ctx.found.size,0);
});
test('album is lazy, persists approved saves, rejects unsupported data, and omits extraneous metadata',async()=>{
  let opened=0;
  const db=mockDB();
  const album=createAlbum(async()=>{opened++;return db;});
  assert.equal(opened,0);assert.equal(album.size,0);
  await Promise.all([album.ready(),album.ready()]);
  assert.equal(opened,1);
  assert.equal(album.persistent,true);
  for(const page of PAGES){
    const shot={...frame(),name:'untrusted.html',extra:'do not persist'};
    const saved=await album.change(page.id,shot,null);
    assert.equal(saved.conflict,false);
    assert.equal(saved.current.blob,shot.blob);
    assert.ok(shotName(saved.current).includes(page.name));
    assert.ok(shotName(saved.current).endsWith('.jpg'));
    assert.equal('name' in saved.current,false);
    assert.equal('extra' in saved.current,false);
  }
  assert.equal(album.size,6);assert.equal(db.records.size,6);
  const loaded=createAlbum(async()=>db);await loaded.ready();
  assert.equal(loaded.size,6);
  assert.equal(loaded.get('chapel').blob,album.get('chapel').blob);
  await assert.rejects(loaded.change('home',frame()));
  await assert.rejects(loaded.change('other',frame(),null));
  await assert.rejects(loaded.change('home',{...frame(),width:9999999},null));
  await assert.rejects(loaded.change('home',{...frame(),blob:new Blob(['<b>'],{type:'text/html'})},null));
  assert.equal(db.records.size,6);
});
test('a later tab cannot overwrite or delete a newer shot without a fresh confirmation',async()=>{
  const db=mockDB();
  const a=createAlbum(async()=>db),b=createAlbum(async()=>db);
  await Promise.all([a.ready(),b.ready()]);
  const first=(await a.change('street',frame(),null)).current;
  const race=await b.change('street',frame(),null);
  assert.equal(race.conflict,true);assert.equal(b.get('street').blob,first.blob);
  const second=(await b.change('street',frame(),first.stamp)).current;
  assert.ok(second.stamp>first.stamp);
  assert.equal((await a.change('street',null,first.stamp)).conflict,true);
  assert.equal(a.get('street').stamp,second.stamp);
  assert.equal((await a.change('street',null,second.stamp)).conflict,false);
  assert.equal(a.size,0);assert.equal(db.records.size,0);
  await b.ready(true);assert.equal(b.size,0);
});
test('denied storage still allows a session album, with repeat taps serialized',async()=>{
  const album=createAlbum(async()=>{throw new Error('restricted');});
  const [a,b]=await Promise.all([album.change('home',frame(),null),album.change('home',frame(),null)]);
  assert.equal(album.size,1);assert.equal(album.persistent,false);
  assert.equal(a.conflict,false);assert.equal(b.conflict,true);
  assert.equal(album.get('home').blob,a.current.blob);
  await album.change('home',null,a.current.stamp);assert.equal(album.size,0);
});
test('a quota failure cannot remove the prior image, or turn a failed write into a success',async()=>{
  const row={...frame(),id:'home',stamp:123,version:1};
  const db=mockDB([row,{...row,id:'unknown'},{...row,id:'park',width:-8}]);
  const album=createAlbum(async()=>db);await album.ready();
  assert.equal(album.size,1);
  db.change=async()=>{throw Error('quota');};
  await assert.rejects(album.change('home',frame(),123),/quota/);
  assert.equal(album.size,1);assert.equal(album.get('home').blob,row.blob);
  await assert.rejects(album.change('home',null,123),/quota/);
  assert.equal(album.get('home').blob,row.blob);
});

test('all pages have distinct local etched hints, with no external image or document references',async()=>{
  const {contactMark}=await import('../dist/engine/contactMarks.js');
  const pages=PAGES.map(p=>contactMark(p.id));
  assert.equal(new Set(pages).size,PAGES.length);
  for(const stamp of pages){
    assert.match(stamp,/^<svg/);assert.match(stamp,/<path d="M/);
    assert.doesNotMatch(stamp,/(script|href|image|onload|style|text)/i);
  }
});
test('shutter uses a detached full-resolution surface and falls back without resizing the visible scene',async()=>{
  const {capturePhoto}=await import('../dist/engine/graphics.js');
  let renders=0,synchronized=0,copies=0;
  const canvas=(width,height)=>({width,height,getContext(){return {drawImage(){copies++;}};},
    toBlob(done,type){assert.equal(type,'image/jpeg');done(blob());}});
  const view=canvas(320,568);
  const old=globalThis.document;globalThis.document={createElement:()=>canvas(1,1)};
  const ctx={software:true,renderer:{domElement:view,captureFrame:()=>canvas(800,1420)},settings:{},
    player:{syncCamera(){synchronized++;}},air:{update(t,dt){assert.equal(dt,0);}},lens:{render(){renders++;}}};
  try{
    const full=await capturePhoto(ctx);
    assert.equal(full.width,800);assert.equal(full.height,1420);
    assert.equal(view.width,320);assert.equal(copies,0);assert.equal(renders,0);
    ctx.renderer.captureFrame=()=>{throw new Error('memory');};
    const fallback=await capturePhoto(ctx);
    assert.equal(fallback.width,320);assert.equal(fallback.height,568);
    assert.equal(copies,1);assert.equal(renders,1);assert.equal(synchronized,2);
    ctx.software=false;ctx.renderer.captureFrame=()=>canvas(990,990);
    const gpu=await capturePhoto(ctx);
    assert.equal(gpu.width,320);assert.equal(copies,2);assert.equal(renders,2);
    ctx.software=true;ctx.renderer.captureFrame=()=>({width:1,height:1,toBlob:done=>done(null)});
    await assert.rejects(capturePhoto(ctx),/не смог сохранить/);
  }finally{globalThis.document=old;}
});
test('the six field compositions and their doorway approaches land on the intended page',()=>{
  const ctx=makeWorld({quality:'medium',software:true});
  ctx.giraffe=ctx.animal;
  const {camera}=ctx;
  function site(x,y,z,tx,ty,tz) {
    camera.position.set(x,y,z);camera.lookAt(tx,ty,tz);camera.updateMatrixWorld(true);
    return photoPage(ctx).id;
  }
  // Subjects at the centre, including the entrance *before* the alley.
  const compositions=[
    ['street',0,1.64,32,0,1.93,14],
    ['alley',-12.06,1.64,-3.96,-16.319,2.635,-11.817],
    ['chapel',6.9,1.20,-10.53,22,1.93,-17.4],
    ['chapel',-.45,1.64,-10.08,9.95,3.05,-12.47],
    ['home',-15.47,1.78,-22.76,-12,2,-28],
    ['home',-13,1.64,-17.68,-13,1.89,-25],
    ['home',-2.7,1.64,-24,-12,1.9,-24],
    ['park',-15.066,1.64,-37.752,-9.438,8.654,-62.557],
    ['park',.2,1.64,-23.7,9.1,2.99,-26.4],
    ['meadow',7.7,1.06,-38.58,5.31,4.27,-47.6]
  ];
  for(const [id,...params] of compositions)assert.equal(site(...params),id,'from '+params);
  assert.equal(site(-12.06,1.64,-3.96,-12,2,2),'street','turning south exits the composition');
  assert.equal(site(4,1.64,-8,17,2,-8),'street','solid chapel wall');
  assert.equal(site(4,1.64,-12,7,10,-12),'street','high above the doorway');
  ctx.colliders.push({minX:-20,maxX:-8,minZ:-4.8,maxZ:-4.6});
  assert.equal(site(...compositions[1].slice(1)),'street','a blocked passage is not an alley shot');
});

test('tight portrait photos of the visitor’s moving face still identify the animal',()=>{
  const ctx=makeWorld({quality:'medium',software:true});
  const {player,camera,animal:g}=ctx;
  ctx.giraffe=g;
  camera.aspect=390/844;camera.fov=18;camera.updateProjectionMatrix();
  const x=4.15,z=-45.67,i=g.interaction;
  player.place({x,z,yaw:Math.atan2(x-i.x,z-i.z),pitch:0});
  player.syncCamera(ctx.settings);
  for(let n=0;n<60;n++)g.update(1/30,7+(n+1)/30);
  i.action();
  for(let n=0;n<76;n++)g.update(1/30,9+(n+1)/30);
  ctx.mode='photo';
  const side=Math.sign(g.skull.worldToLocal(camera.position.clone()).z);
  for(const coords of [[-.127,.066,.16*side],[.095,.191,.32*side],[-.56,-.1,.09*side],[-.365,-.102,.135*side]]){
    const target=g.skull.localToWorld(camera.position.clone().set(...coords));
    camera.lookAt(target);camera.updateMatrixWorld(true);
    assert.equal(photoPage(ctx).id,'meadow');
  }
  camera.lookAt(x,1.3,z+5);camera.updateMatrixWorld(true);
  assert.equal(photoPage(ctx).id,'park');
});
