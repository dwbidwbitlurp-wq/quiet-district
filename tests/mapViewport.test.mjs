import {test} from 'node:test';
import assert from 'node:assert/strict';
import {atlasFrame,atlasRouteFrame,atlasDrag,createViewport} from '../dist/mapViewport.js';
import {surveyBase} from '../dist/mapInk.js';
import {FOOTBRIDGE} from '../dist/street/footbridge.js';
import {CLUES} from '../dist/engine/story.js';

const screens=[[320,255],[390,393],[239,285],[354,335],[440,621],[472,682],[660,235]];
const targets=[{x:0,z:32},...CLUES,{x:6,z:-48},FOOTBRIDGE,
  ...[[-32,-70],[32,-70],[-32,38],[32,38]].map(([x,z])=>({x,z}))];
const close=(a,b)=>assert.ok(Math.abs(a-b)<.00001,`${a} != ${b}`);

test('detail map frames retain the selected spot, clear floating controls and never pan past the district',()=>{
  for(const [w,h] of screens){
    assert.deepEqual(atlasFrame(w,h).box,[-35,-73,70,114]);
    for(const p of targets){
      const {scale,box:[x,z,width,height]}=atlasFrame(w,h,p,66);
      assert.ok(scale>=6.3);
      close(scale,Math.min(w/width,h/height));
      assert.ok(x>=-35&&x+width<=35.00001);
      assert.ok(z>=-73-66/scale&&z+height<=41.00001);
      assert.ok(p.x-x>2.9&&x+width-p.x>2.9);
      assert.ok((p.z-z)*scale>66&&z+height-p.z>2.9);
    }
    const a=atlasFrame(w,h,{x:-500,z:500});
    close(a.box[0],-35);close(a.box[1]+a.box[3],41);
  }
  assert.deepEqual(atlasFrame(0,0,targets[0]).box,[-35,-73,70,114]);
});

test('screen drag moves the underlying paper exactly, even with letterboxing',()=>{
  for(const [w,h] of screens){
    const frame=atlasFrame(w,h,{x:0,z:-16});
    const p=atlasDrag(frame,32,-71);
    const [x,z,width,height]=frame.box;
    close((p.x-x-width/2)*frame.scale,-32);
    close((p.z-z-height/2)*frame.scale,71);
  }
});

test('route fit shows both ends and bends beneath the floating toolbar in narrow and wide layouts',()=>{
  const route=[{x:-25,z:31},{x:22,z:20},{x:27,z:-8},{x:-21,z:-62}];
  for(const [w,h] of screens){
    const header=58;
    const {box:[x,z,width,height],scale}=atlasRouteFrame(w,h,route,header);
    close(width*scale,w);close(height*scale,h);
    for(const point of route){
      assert.ok((point.x-x)*scale>=10&&(x+width-point.x)*scale>=10);
      assert.ok((point.z-z)*scale>=header&&(z+height-point.z)*scale>=10);
    }
  }
  assert.deepEqual(atlasRouteFrame(0,0,route),atlasFrame(0,0));
  assert.deepEqual(atlasRouteFrame(300,300,[]),atlasFrame(300,300));
});

class Control extends EventTarget {
  constructor(w=0,h=0){
    super();
    this.width=w;this.height=h;
    this.classList={toggle(){},add(){},remove(){}};
    this.attrs=new Map();
  }
  setAttribute(k,v){this.attrs.set(k,v);}
  getAttribute(k){return this.attrs.get(k);}
  getBoundingClientRect(){return {width:this.width,height:this.height,top:0,bottom:this.height};}
  setPointerCapture(id){this.id=id;}
  hasPointerCapture(id){return this.id===id;}
  releasePointerCapture(id){if(this.id===id)this.id=null;}
  fire(type,props={}){
    const e=new Event(type,{cancelable:true});
    Object.assign(e,props);this.dispatchEvent(e);return e;
  }
}
test('detail map respects normal taps, swallows post-drag clicks, resets and keeps arrow navigation local',()=>{
  const backup=Object.getOwnPropertyDescriptor(globalThis,'ResizeObserver');
  let adjust,disconnects=0;
  try{
    globalThis.ResizeObserver=class {
      constructor(fn){adjust=fn;} observe(){} disconnect(){disconnects++;}
    };
    const plan=new Control(320,255),zoom=new Control(44,44),locate=new Control(44,44);
    const position=()=>({x:0,z:32}),view=createViewport({plan,zoom,locate,position});
    const box=()=>plan.getAttribute('viewBox').split(' ').map(Number);
    const motion=(name,x,y,id=4)=>plan.fire('pointer'+name,{pointerId:id,clientX:x,clientY:y,button:0,isPrimary:true});
    zoom.fire('click');
    assert.equal(locate.hidden,false);
    const street=box();
    close(street[1]+street[3],41);
    motion('down',8,20);motion('move',10,21);motion('up',10,21);
    assert.ok(!plan.fire('click').defaultPrevented);
    assert.deepEqual(box(),street);
    motion('down',8,20);motion('move',8,96);motion('up',8,96);
    assert.ok(plan.fire('click').defaultPrevented);
    assert.ok(box()[1]<street[1]-10);
    assert.equal(plan.id,null);
    assert.ok(zoom.fire('keydown',{key:'ArrowUp'}).defaultPrevented);
    assert.ok(box()[1]<street[1]-16);
    assert.ok(!zoom.fire('keydown',{key:'Escape'}).defaultPrevented);
    locate.fire('click');assert.deepEqual(box(),street);
    view.showRoute([{x:0,z:30},{x:-9,z:-42}]);assert.equal(view.routeShown,true);
    assert.ok(box().at(3)>65);
    zoom.fire('click');assert.equal(view.routeShown,false);
    assert.deepEqual(box(),[-35,-73,70,114]);
    zoom.fire('click');
    view.focus({x:6,z:-48});assert.ok(box()[1]<-60);
    plan.width=239;plan.height=285;adjust();assert.ok(box()[1]<-60);
    locate.fire('keydown',{key:'Home'});close(box()[1]+box()[3],41);
    motion('down',12,20);motion('move',68,35);motion('cancel',68,35);
    view.reset();
    assert.ok(!plan.fire('click').defaultPrevented);
    assert.ok(locate.hidden);
    assert.deepEqual(box(),[-35,-73,70,114]);
    assert.ok(!zoom.fire('keydown',{key:'ArrowDown'}).defaultPrevented);
    view.destroy();assert.equal(disconnects,1);
  }finally{
    if(backup)Object.defineProperty(globalThis,'ResizeObserver',backup);else delete globalThis.ResizeObserver;
  }
});

test('the printed map follows the surveyed inlet and the western footbridge',()=>{
  const svg=surveyBase();
  assert.ok(svg.includes('translate('+FOOTBRIDGE.x.toFixed(2)+' '+FOOTBRIDGE.z+')'));
  assert.ok(!/NaN|undefined|Infinity/.test(svg));
  const shore=svg.match(/<path d="M([^"]+)Z" fill="#4e7473"/)?.[1];
  assert.ok(shore);
  const pts=shore.split(' ').map(p=>p.split(',').map(Number));
  assert.ok(pts.length>170);
  assert.ok(pts.some(([x,z])=>x<-28&&Math.abs(z-FOOTBRIDGE.z)<1.9));
  assert.match(svg,/НАСТИЛ/);assert.match(svg,/МОСТ/);
});
