import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createShutter,thumbnail} from '../dist/engine/prints.js';

function slot(){
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
}
function camera(){
  const controls=[{disabled:false},{disabled:false}];
  const shown=[],messages=[],frames=[];
  const ctx={mode:'photo',camera:{position:{x:0,z:30}},notify:text=>messages.push(text)};
  const shutter=createShutter(ctx,controls,(shot,page)=>shown.push([shot,page.id]),()=>{
    const deferred=slot();frames.push(deferred);return deferred.promise;
  });
  const busy=value=>assert.ok(controls.every(b=>b.disabled===value),'capture and gallery must switch together');
  return {controls,shown,messages,frames,ctx,shutter,busy};
}
test('a late photograph cannot open a panel in another photo session or unlock a new shot',async()=>{
  const {ctx,shutter,frames,busy,shown,messages}=camera();
  const first=shutter.take();
  busy(true);
  await shutter.take();
  assert.equal(frames.length,1);
  ctx.mode='play';shutter.cancel();
  busy(false);
  await shutter.take();
  assert.equal(frames.length,1);
  ctx.mode='photo';ctx.camera.position={x:22,z:-12};
  const second=shutter.take();
  // Page association belongs to the shutter time, not the encoding result.
  ctx.camera.position={x:0,z:30};
  frames[0].resolve('old');
  await first;busy(true);
  assert.deepEqual(shown,[]);
  frames[1].resolve('new');
  await second;busy(false);
  assert.deepEqual(shown,[['new','chapel']]);
  assert.deepEqual(messages,[]);
});
test('failed or interrupted shots do not leave controls disabled or report stale failures',async()=>{
  const {shutter,frames,busy,shown,messages}=camera();
  const first=shutter.take();
  shutter.cancel();
  frames[0].reject(new Error('interrupted'));
  await first;busy(false);
  assert.deepEqual(messages,[]);
  const next=shutter.take();
  frames[1].reject(new Error('invalid image'));
  await next;busy(false);
  assert.equal(messages.length,1);assert.deepEqual(shown,[]);
  const recovery=shutter.take();
  frames[2].resolve('ok');
  await recovery;busy(false);
  assert.deepEqual(shown,[['ok','street']]);
});
test('a stalled decoder or encoder cannot prevent keeping a full photograph',async()=>{
  const decode=slot(),jobs=[];
  const timers={setTimeout(fn,ms){assert.equal(ms,2500);jobs.push(fn);return jobs.length;},clearTimeout(i){jobs[i-1]=null;}};
  let canvases=0,painted=0,finish;
  const image={complete:false,naturalWidth:1200,naturalHeight:800,decode:()=>decode.promise};
  const doc={createElement(){
    canvases++;
    return {
      getContext:()=>({drawImage(){painted++;}}),
      toBlob(accept,type){
        assert.equal(type,'image/jpeg');
        assert.equal(this.width,360);assert.equal(this.height,240);
        finish=accept;
      }
    };
  }};
  const decoder=thumbnail(image,timers,doc);
  jobs[0]();
  assert.equal(await decoder,null);
  decode.resolve();await Promise.resolve();
  assert.equal(canvases,0);
  image.complete=true;
  const encoder=thumbnail(image,timers,doc);
  jobs[1]();
  assert.equal(await encoder,null);
  finish('late');await Promise.resolve();
  const done=thumbnail(image,timers,doc);
  finish('jpeg');
  assert.equal(await done,'jpeg');
  assert.equal(painted,2);
  assert.deepEqual(jobs,[null,null,null]);
});

test('JPEG encoding releases detached surfaces only after reading their original dimensions',async()=>{
  const {capturePhoto}=await import('../dist/engine/graphics.js');
  const view={width:320,height:576,toBlob:done=>done('visible')};
  let surface;
  const ctx={software:true,renderer:{domElement:view,captureFrame:()=>surface},settings:{},
    player:{syncCamera(){}},air:{update(){}},lens:{render(){}}};
  let finish;
  surface={width:729,height:1578,toBlob:fn=>{finish=fn;}};
  const exposing=capturePhoto(ctx);
  assert.equal(surface.width,729);assert.equal(surface.height,1578);
  finish('jpeg');
  const record=await exposing;
  assert.equal(record.width,729);assert.equal(record.height,1578);
  assert.equal(surface.width,1);assert.equal(surface.height,1);
  surface=view;
  assert.equal((await capturePhoto(ctx)).width,320);
  assert.equal(view.width,320);assert.equal(view.height,576);
  for(const toBlob of [()=>{throw Error('interrupted');},fn=>fn(null)]){
    surface={width:900,height:900,toBlob};
    await assert.rejects(capturePhoto(ctx));
    assert.equal(surface.width,1);assert.equal(surface.height,1);
  }
  const doc=globalThis.document;ctx.software=false;
  try{
    let lost=false;
    const paint={isContextLost:()=>lost,drawImage:()=>{lost=true;}};
    globalThis.document={createElement(){return surface={getContext:()=>paint,toBlob:done=>done('invalid')};}};
    await assert.rejects(capturePhoto(ctx),/Снимок недоступен/);
    assert.equal(surface.width,1);assert.equal(surface.height,1);
    assert.equal(view.width,320);assert.equal(view.height,576);
  }finally{globalThis.document=doc;}
});
test('thumbnail surfaces release their backing pixels even when encoding stalls',async()=>{
  const image={complete:true,naturalWidth:1440,naturalHeight:900};
  let timeout,canvas;
  const timers={setTimeout(fn){timeout=fn;return 1;},clearTimeout(){}};
  const doc={createElement(){return canvas={getContext:()=>({drawImage(){}}),toBlob(){}};}};
  const pending=thumbnail(image,timers,doc);
  assert.equal(canvas.width,360);
  timeout();
  assert.equal(await pending,null);
  assert.equal(canvas.width,1);assert.equal(canvas.height,1);
});
