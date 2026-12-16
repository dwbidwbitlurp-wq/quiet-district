import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createAssetQueue,repairAssets} from '../dist/engine/loading.js';

function setup(){
  let next=0;
  const pending=new Map(),progress=[];
  const clock={setTimeout(fn,delay){assert.equal(delay,35000);pending.set(++next,fn);return next;},
    clearTimeout(id){pending.delete(id);}};
  const q=createAssetQueue(THREE,(...args)=>progress.push(args),clock);
  return Object.assign(q,{progress,pending,expire(){for(const fn of pending.values())fn();}});
}

test('early textures cannot release the scene before later requests register',async()=>{
  const {manager,finish,pending,progress}=setup();
  manager.itemStart('sky');manager.itemEnd('sky');
  assert.equal(progress.length,0);
  manager.itemStart('park');manager.itemStart('city');
  const done=finish();assert.equal(finish(),done);
  assert.equal(pending.size,1);
  manager.itemEnd('park');
  assert.equal(pending.size,1);
  manager.itemEnd('city');
  assert.deepEqual(await done,[]);
  assert.equal(pending.size,0);
  assert.equal(progress.at(-1)[0],88);
});

test('one stalled image cannot trap the menu, nor can a late response rewrite its warning',async()=>{
  const {manager,finish,pending,progress,expire}=setup();
  manager.itemStart('canopy');manager.itemStart('bad');manager.itemError('bad');manager.itemEnd('bad');
  const done=finish();expire();
  const result=await done;
  assert.deepEqual(result,['bad','Превышено время ожидания']);
  const count=progress.length;
  assert.equal(pending.size,0);
  manager.itemError('canopy');manager.itemEnd('canopy');
  assert.deepEqual(result,['bad','Превышено время ожидания']);
  assert.equal(progress.length,count);
  assert.equal(await finish(),result);
});

test('progress is bounded, rounded, monotone and URLs are deduplicated',async()=>{
  const {manager,finish,pending,progress}=setup();
  for(let i=0;i<80;i++)manager.itemStart('asset');
  const done=finish();
  for(let i=0;i<80;i++){manager.itemError('asset');manager.itemEnd('asset');}
  assert.deepEqual(await done,['asset']);
  assert.equal(pending.size,0);assert.ok(progress.length<=14);
  let prev=74;
  for(const [p,label]of progress){
    assert.ok(p>prev&&p<=88);assert.equal(label,'Материалы');prev=p;
  }
  const empty=setup();assert.deepEqual(await empty.finish(),[]);
  assert.equal(empty.pending.size,0);
});

test('on timeout, repairs run before upload even if one optional painting fails',()=>{
  const log=[],ctx={};
  for(const part of ['air','street','interiors','giraffe'])ctx[part]={repairAssets(){
    log.push(part);if(part==='street')throw Error('canvas memory');
  }};
  assert.deepEqual(repairAssets(ctx),['street: canvas memory']);
  assert.deepEqual(log,['air','street','interiors','giraffe']);
  assert.deepEqual(repairAssets({}),[]);
});

test('late mobile atlases are batched before upload, without reopening the loader',async()=>{
  const {prepareView}=await import('../dist/engine/graphics.js');
  const job=setup();
  let scans=0;
  const ctx={air:{},renderer:{},software:false,mobile:true,scene:{traverse(){scans++;}}};
  job.onLate(()=>{ctx.pendingSurfaces=true;});
  for(const name of ['body','brick','metal','skyline'])job.manager.itemStart(name);
  job.manager.itemEnd('body');
  const pending=job.finish();
  assert.equal(job.timedOut,false);
  job.expire();
  assert.equal(job.timedOut,true);
  assert.equal((await pending).length,1);
  prepareView(ctx);assert.equal(scans,0);
  job.manager.itemEnd('metal');job.manager.itemEnd('brick');
  assert.equal(scans,0);
  prepareView(ctx);assert.equal(scans,1);
  prepareView(ctx);assert.equal(scans,1);
  job.manager.itemEnd('skyline');
  prepareView(ctx);assert.equal(scans,2);
  assert.equal(job.progress.length,1);
  const regular=setup();
  regular.onLate(()=>assert.fail('unrelated work cannot flag the first load'));
  await regular.finish();
  assert.equal(regular.timedOut,false);
  regular.manager.itemStart('other');regular.manager.itemEnd('other');
});
