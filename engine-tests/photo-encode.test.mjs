import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeStill} from '../dist/engine/photo-encode.js';
import {capturePhoto} from '../dist/engine/graphics.js';
import {createShutter} from '../dist/engine/prints.js';

const file=()=>new Blob([new Uint8Array([0xff,0xd8,0xff,0xd9])],{type:'image/jpeg'});
const deferred=()=>{
  let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
};
function controls(){return [{disabled:false},{disabled:false}];}
function encoder(run){
  const before=Object.fromEntries(['Worker','OffscreenCanvas','createImageBitmap','document'].map(key=>[key,globalThis[key]]));
  const held=deferred(),workers=[],native=[],snapshots=[];
  globalThis.OffscreenCanvas=class {convertToBlob(){}};
  globalThis.createImageBitmap=canvas=>{snapshots.push(canvas);return held.promise;};
  globalThis.Worker=class {
    constructor(url){assert.match(String(url),/\/jpeg-worker\.js$/);workers.push(this);}
    postMessage(data,transfer){this.out={data,transfer};}
    terminate(){assert(!this.closed);this.closed=true;}
  };
  const canvas={width:998,height:624,toBlob(callback,...format){
    native.push(format);assert(workers.every(w=>w.closed),'previous encoder must not overlap fallback');
    callback(file());
  }};
  return Promise.resolve().then(()=>run({held,workers,native,canvas,snapshots})).finally(()=>Object.assign(globalThis,before));
}

test('supported WebGL uses one transferred bitmap, preserves JPEG quality and terminates on success',()=>encoder(async({held,workers,native,canvas,snapshots})=>{
  const pending=encodeStill(canvas,{offload:true});
  const bitmap={close(){assert.fail('after transfer the worker owns the bitmap');}};
  held.resolve(bitmap);await Promise.resolve();
  assert.deepEqual(snapshots,[canvas]);assert.equal(workers.length,1);
  assert.deepEqual(workers[0].out,{data:{bitmap,quality:.94},transfer:[bitmap]});
  const jpg=file();workers[0].onmessage({data:jpg});
  assert.equal(await pending,jpg);assert.equal(workers[0].closed,true);assert.equal(workers[0].onmessage,null);
  assert.deepEqual(native,[]);
}));

test('worker errors or a null encoding fall back once using the same original still and release any late bitmap',()=>encoder(async({held,workers,native,canvas})=>{
  const pending=encodeStill(canvas,{offload:true});
  workers[0].onerror({preventDefault(){}});
  const result=await pending;
  assert.equal(result.type,'image/jpeg');assert.deepEqual(native,[['image/jpeg',.94]]);
  let closes=0;held.resolve({close(){closes++;}});await Promise.resolve();
  assert.equal(closes,1);assert.equal(workers[0].out,undefined);assert.equal(workers[0].closed,true);
}));

test('photo cancellation releases the still immediately, stops its worker, and drops late data',()=>encoder(async({held,workers,native,canvas})=>{
  const view={width:998,height:624};
  const ctx={mode:'photo',software:false,settings:{},renderer:{domElement:view},camera:{position:{x:0,z:30}},
    air:{update(){}},player:{syncCamera(){}},lens:{render(){}},notify(){assert.fail('cancel must stay silent');}};
  canvas.getContext=(kind,options)=>{
    assert.equal(kind,'2d');assert.deepEqual(options,{alpha:false,willReadFrequently:true});
    return {drawImage(source){assert.equal(source,view);}};
  };
  globalThis.document={createElement(){return canvas;}};
  const buttons=controls(),shutter=createShutter(ctx,buttons,()=>assert.fail('stale preview'),capturePhoto);
  const pending=shutter.take();assert(buttons.every(x=>x.disabled));
  const prior=workers[0].onmessage;
  ctx.mode='play';shutter.cancel();await pending;
  assert.equal(workers[0].closed,true);assert.deepEqual([canvas.width,canvas.height],[1,1]);
  assert.deepEqual([view.width,view.height],[998,624]);assert(buttons.every(x=>!x.disabled));
  let closes=0;held.resolve({close(){closes++;}});await Promise.resolve();prior({data:file()});
  assert.equal(closes,1);assert.deepEqual(native,[]);
}));

test('unavailable browser offload and Canvas both preserve native JPEG and pre-aborted requests do not start',()=>encoder(async({canvas,native,workers})=>{
  const controller=new AbortController();controller.abort();
  await assert.rejects(encodeStill(canvas,{offload:true,signal:controller.signal}),{name:'AbortError'});
  assert.deepEqual(workers,[]);assert.deepEqual(native,[]);
  assert.equal((await encodeStill(canvas)).type,'image/jpeg');
  globalThis.Worker=undefined;
  assert.equal((await encodeStill(canvas,{offload:true})).type,'image/jpeg');
  assert.deepEqual(native,[['image/jpeg',.94],['image/jpeg',.94]]);
}));

function mockedClock(run){
  const saved={setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,performance:globalThis.performance};
  const time={now:1200},records=[];
  globalThis.performance={now:()=>time.now};
  globalThis.setTimeout=(tick,ms)=>{records.push({tick,ms,cleared:false});return records.length;};
  globalThis.clearTimeout=id=>{if(id)records[id-1].cleared=true;};
  return Promise.resolve().then(()=>run({time,records})).finally(()=>Object.assign(globalThis,saved));
}

test('native fallback receives only the remaining shared budget and cancellation clears it',()=>encoder(({workers,canvas})=>mockedClock(async({time,records})=>{
  const controller=new AbortController();let stale;
  canvas.toBlob=(callback,type,quality)=>{assert.deepEqual([type,quality],['image/jpeg',.94]);stale=callback;};
  const pending=encodeStill(canvas,{offload:true,signal:controller.signal});
  assert.equal(records[0].ms,30000);
  time.now+=23700;workers[0].onmessage({data:null});await Promise.resolve();
  assert.equal(workers[0].closed,true);assert.equal(records[0].cleared,true);
  assert.equal(records[1].ms,6300,'must not give fallback a new 30-second budget');
  controller.abort();await assert.rejects(pending,{name:'AbortError'});
  assert.equal(records[1].cleared,true);stale(file());
})));

test('an expired or stalled worker terminates without starting a second encoder',()=>encoder(({workers,canvas,native,held})=>mockedClock(async({time,records})=>{
  let released=0;const pending=encodeStill(canvas,{offload:true});
  time.now+=30000;records[0].tick();
  await assert.rejects(pending,{name:'TimeoutError',message:'Обработка кадра прервана'});
  assert.equal(records[0].cleared,true);assert.deepEqual(native,[]);assert.equal(workers[0].closed,true);
  held.resolve({close(){released++;}});await Promise.resolve();assert.equal(released,1);
})));

test('worker closes the transferred bitmap and resets the offscreen backing on success and loss',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {runInNewContext}=await import('node:vm');
  const text=await readFile(new URL('../dist/engine/jpeg-worker.js',import.meta.url),'utf8');
  for(const lose of [false,true]){
    const output=[],canvases=[],jpeg=file();
    const self={postMessage(blob){output.push(blob);}};
    class OffscreenCanvas {
      constructor(width,height){this.width=width;this.height=height;canvases.push(this);}
      getContext(kind,options){
        assert.equal(kind,'2d');assert.equal(options.alpha,false);assert.equal(options.willReadFrequently,true);
        let drew=false;return {drawImage(image){assert.equal(image,bitmap);drew=true;},isContextLost(){return drew&&lose;}};
      }
      async convertToBlob(options){assert(!lose);assert.equal(options.type,'image/jpeg');assert.equal(options.quality,.94);return jpeg;}
    }
    let closes=0;
    const bitmap={width:998,height:624,close(){closes++;}};
    runInNewContext(text,{self,OffscreenCanvas});
    await self.onmessage({data:{bitmap,quality:.94}});
    assert.deepEqual(output,[lose?null:jpeg]);assert.equal(closes,1);
    assert.deepEqual(canvases.map(c=>[c.width,c.height]),[[1,1]]);
  }
});
