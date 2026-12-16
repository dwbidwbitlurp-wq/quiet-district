import {test} from 'node:test';
import assert from 'node:assert/strict';
import {watchGraphics,retryInCanvas,wantsCanvas} from '../dist/engine/recovery.js';
import {showModal,hideModal} from '../dist/engine/modal.js';

function fakeBrowser(storage=true) {
  const entries=new Map();
  const timers=new Map();
  const win={
    entries,timers,reloads:0,
    location:{hash:'',pathname:'/quiet/',search:'?color=warm',reload(){win.reloads++;}},
    history:{
      replaceState(state,title,next){assert.equal(next,'/quiet/?color=warm');win.location.hash='';}
    },
    setTimeout(cb,ms){timers.set(cb,ms);return cb;},
    clearTimeout(id){timers.delete(id);},
    advance(){for(const fn of [...timers.keys()]){timers.delete(fn);fn();}}
  };
  if(storage) win.sessionStorage={
    setItem:(k,v)=>entries.set(k,v),getItem:k=>entries.get(k),removeItem:k=>entries.delete(k)
  };
  else Object.defineProperty(win,'sessionStorage',{get(){throw new Error('restricted');}});
  return win;
}
function fakeDocument(legacy=false){
  const doc=new EventTarget();
  const nodes={};
  class Element extends EventTarget{
    constructor(){
      super();this.ownerDocument=doc;
      this.attr=new Set();this.style={};
      this.classList={add(){},remove(){}};
      if(!legacy){
        this.showModal=()=>{this.open=true;this.setAttribute('open');};
        this.close=()=>{this.open=false;this.removeAttribute('open');this.dispatchEvent(new Event('close'));};
      }
    }
    setAttribute(a){this.attr.add(a);}
    hasAttribute(a){return this.attr.has(a);}
    removeAttribute(a){return this.attr.delete(a);}
    querySelector(){return null;}
    focus(){doc.activeElement=this;}
    contains(){return false;}
    click(){this.dispatchEvent(new Event('click'));}
  }
  doc.getElementById=id=>nodes[id]??=new Element();
  return doc;
}

for(const storage of [true,false])test('compatibility reload is local and one-shot '+(storage?'with storage':'inside a restricted webview'),()=>{
  const win=fakeBrowser(storage);
  assert.equal(wantsCanvas(win),false);
  retryInCanvas(win);
  assert.equal(win.reloads,1);
  assert.equal(wantsCanvas(win),true);
  assert.equal(wantsCanvas(win),false);
  assert.equal(win.entries.size,0);
  assert.equal(win.location.hash,'');
});
test('unrelated fragment is not consumed',()=>{
  const win=fakeBrowser(false);win.location.hash='#other';
  assert.equal(wantsCanvas(win),false);
  assert.equal(win.location.hash,'#other');
});

function example(saveStatus='disk',legacy=false) {
  const doc=fakeDocument(legacy);
  const win=fakeBrowser(true);
  const get=doc.getElementById;
  const canvas=get('world');
  const signals=[];
  const gate=watchGraphics(canvas,{onPause(){signals.push('save');},onRestore(){signals.push('restore');},
    saveStatus:()=>saveStatus},doc,win);
  return {doc,get,win,canvas,signals,gate,
    lose:()=>canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true})),
    restore:()=>canvas.dispatchEvent(new Event('webglcontextrestored'))};
}

for(const legacy of [false,true])test('restoring the context releases loading exactly once '+(legacy?'with non-native dialogs':'with native dialogs'),async()=>{
  const e=example('disk',legacy);
  e.restore();
  assert.equal(e.lose(),false);
  e.lose();
  const ready=e.gate.ready();
  assert.equal(e.gate.paused,true);
  assert.deepEqual(e.signals,['save']);
  assert.ok(e.get('graphics-pause').hasAttribute('open'));
  assert.ok(e.get('graphics-options').hidden);
  assert.equal(e.win.timers.size,1);
  e.restore();e.restore();
  await ready;
  assert.equal(e.gate.paused,false);
  assert.deepEqual(e.signals,['save','restore']);
  assert.equal(e.win.timers.size,0);
  assert.equal(e.get('graphics-pause').hasAttribute('open'),false);
  e.lose();e.restore();
  assert.equal(e.signals.length,4);
  assert.equal(e.win.reloads,0);
});
test('long interruptions preserve the dialog and distinguish session-only saves',()=>{
  const e=example('memory');
  e.lose();e.win.advance();
  assert.equal(e.get('graphics-options').hidden,false);
  assert.match(e.get('graphics-message').textContent,/пропадёт/);
  assert.equal(e.get('graphics-pause').dispatchEvent(new Event('cancel',{cancelable:true})),false);
  assert.equal(e.doc.activeElement,e.get('canvas-graphics'));
  e.get('canvas-graphics').click();
  assert.equal(e.win.reloads,1);
  assert.equal(wantsCanvas(e.win),true);
  e.restore();
});
test('boot interruption offers normal retry without claiming an existing save',()=>{
  const e=example('none');
  e.lose();e.win.advance();
  assert.doesNotMatch(e.get('graphics-message').textContent,/Продолжить/);
  e.get('retry-graphics').click();
  assert.equal(e.win.reloads,1);
  assert.equal(wantsCanvas(e.win),false);
  e.restore();
});
test('older embedded browser dialogs close via Escape and release capture',()=>{
  const doc=fakeDocument(true);
  const panel=doc.getElementById('sample');
  let closeCount=0;
  panel.addEventListener('close',()=>closeCount++);
  function escape(){return doc.dispatchEvent(Object.assign(new Event('keydown',{cancelable:true}),{key:'Escape'}));}
  showModal(panel);showModal(panel);
  assert.equal(escape(),false);
  assert.equal(closeCount,1);
  assert.equal(escape(),true);
  hideModal(panel);assert.equal(closeCount,1);
});
