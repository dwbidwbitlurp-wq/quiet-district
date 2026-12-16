/*
 * Replay of an intentionally human-authored walk. No teleports, shortcuts,
 * or dependency on the journal's navigation algorithm. Uses the real input
 * listeners and Walker integrator with synthetic input events in Node.
 */
import assert from 'node:assert/strict';
import {bindInput} from '../dist/engine/input.js';
import {canInspect,isFree} from '../dist/engine/physics.js';
import {areaAt,createArchive} from '../dist/engine/story.js';

export const WALK = [
  [0,21],[7.32,17],[7.32,-1.55],[-13,-1.55],[-13,-12.5,'alley'],
  [-13,-23.9],[-8.35,-26.4,'home'],[-7.7,-23.9],[0,-23.9],[0,-12],
  [23.15,-12,'chapel'],[22.38,-12],[22.38,-22],[20.9,-26.5],
  [9.5,-26.5],[9.5,-34],[5.3,-39],[4,-43.1,'giraffe']
];

class Control extends EventTarget {
  constructor(){super();this.style={};this.pointers=new Set();this.attributes=new Map();this.offsetWidth=40;}
  focus(){}
  setAttribute(key,v){this.attributes.set(key,v);}
  setPointerCapture(id){this.pointers.add(id);}
  releasePointerCapture(id){this.pointers.delete(id);}
  hasPointerCapture(id){return this.pointers.has(id);}
  getBoundingClientRect(){return {x:20,y:600,width:128,height:128};}
  emit(name,props={}) {
    const event=Object.assign(new Event(name,{cancelable:true}),props);
    this.dispatchEvent(event);return event;
  }
}

function virtualDevice(ctx,touch,action,width,height) {
  const previous=new Map();
  function install(name,value) {
    previous.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
    Object.defineProperty(globalThis,name,{value,configurable:true});
  }
  const doc=new Control(),win=new Control(),view=new Control(),elements=new Map();
  doc.documentElement={dataset:{touch:'false'}};
  doc.getElementById=id=>{
    if(!elements.has(id))elements.set(id,new Control());
    return elements.get(id);
  };
  install('window',win);install('document',doc);install('innerWidth',width);install('innerHeight',height);
  const oldRenderer=ctx.renderer;ctx.renderer={...oldRenderer,domElement:view};
  const pad=doc.getElementById('joystick');
  const padX=ctx.settings.rightStick?width-84:84,padY=height-84;
  pad.getBoundingClientRect=()=>({x:padX-64,y:padY-64,width:128,height:128});
  ctx.settings.lock=false;
  const input=bindInput(ctx,action);
  const pointer=(e,kind,id,x,y,isTouch=touch)=>{
    const args={button:0,pointerType:isTouch?'touch':'mouse',pointerId:id,clientX:x,clientY:y};
    if(kind==='pointerdown')doc.emit('pointerdown',args);
    e.emit(kind,args);
  };
  const key=(code,down)=>doc.emit(down?'keydown':'keyup',{code});
  const moveStart=()=>touch?pointer(pad,'pointerdown',1,padX,padY-52):key('KeyW',true);
  const moveEnd=()=>touch?pointer(pad,'pointerup',1,padX,padY-52):key('KeyW',false);
  function face(targetX,targetZ,y=1.64) {
    const p=ctx.player,dx=targetX-p.x,dz=targetZ-p.z;
    const target=Math.atan2(-dx,-dz);
    const yaw=Math.atan2(Math.sin(target-p.yaw),Math.cos(target-p.yaw));
    const pitch=Math.atan2(y-ctx.camera.position.y,Math.hypot(dx,dz))-p.pitch;
    const sensitivity=ctx.settings.sensitivity/100*(touch?2.4/Math.max(360,Math.min(width,height)):.00222);
    const steps=Math.max(1,Math.ceil(Math.abs(yaw/sensitivity)/Math.min(width*.30,540)));
    for(let i=0;i<steps;i++){
      const x=width*.66,z=height*.5;
      pointer(view,'pointerdown',2,x,z);
      pointer(view,'pointermove',2,x-yaw/sensitivity/steps,z-pitch/sensitivity/steps);
      pointer(view,'pointerup',2,x-yaw/sensitivity/steps,z-pitch/sensitivity/steps);
    }
    const error=Math.abs(Math.sin(p.yaw-target));
    assert.ok(error<.00001,'failed turn to '+[targetX,targetZ]+': '+error);
  }
  function tap() {
    if(touch) {
      pointer(view,'pointerdown',3,width*.64,height*.46);
      pointer(view,'pointerup',3,width*.64,height*.46);
    }else{
      key('KeyE',true);key('KeyE',false);
    }
  }
  function dispose() {
    input.reset();ctx.renderer=oldRenderer;
    for(const [name,descriptor] of previous) {
      if(descriptor)Object.defineProperty(globalThis,name,descriptor);
      else delete globalThis[name];
    }
  }
  return {input,moveStart,moveEnd,tap,face,dispose,key,pad,padX,padY,view,doc,win,pointer};
}

export function walkDistrict(ctx,{touch=false,fps=60,width=touch?390:1440,height=touch?844:900,steering=false,rightStick=false}={}) {
  Object.assign(ctx.settings,{steering,rightStick});
  const checkpoints=[],areas=new Set();
  const storage=new Map();
  const archive=createArchive({getItem:key=>storage.get(key),setItem:(key,v)=>storage.set(key,v),removeItem:key=>storage.delete(key)});
  const actions=[];let steps=0,frames=0;
  const action=name=>{
    const item=ctx.hoverItem;
    actions.push([name,item?.id]);
    if(name==='interact'&&item&&canInspect(ctx.player,item,ctx))item.action();
  };
  const device=virtualDevice(ctx,touch,action,width,height);
  const {input,moveStart,moveEnd,tap}=device;
  function tick(dt) {
    ctx.elapsed+=dt;ctx.time+=dt;
    const moved=ctx.player.update(dt,input.sample(),ctx.settings,()=>steps++);
    ctx.distance+=moved;frames++;
    assert.ok(isFree(ctx.player.x,ctx.player.z,ctx),'controller penetrated a surface');
    assert.ok(Number.isFinite(ctx.camera.position.y));
    areas.add(areaAt(ctx.player.x,ctx.player.z));
    for(const fn of ctx.updates) fn(dt,ctx.elapsed,ctx);
    ctx.air.update(ctx.elapsed,dt);
  }
  const advance=seconds=>{
    let t=seconds;
    while(t>.0000001){const dt=Math.min(1/fps,t);tick(dt);t-=dt;}
  };
  function face(x,z,y) {
    if(!steering){device.face(x,z,y);return;}
    const p=ctx.player,angle=Math.atan2(p.x-x,p.z-z)-p.yaw;
    const turn=Math.atan2(Math.sin(angle),Math.cos(angle));
    if(Math.abs(turn)<.00001)return;
    const {pointer,pad,padX,padY}=device;
    const x0=padX-50*Math.sign(turn);
    pointer(pad,'pointerdown',1,x0,padY);
    const inputState=input.sample();
    assert.equal(inputState.right,0,'single-thumb mode must not strafe');
    assert.equal(inputState.forward,0,'horizontal turn should not move the character');
    assert.equal(Math.sign(inputState.turn),Math.sign(turn),'wrong steering sign');
    advance(turn/(1.74*inputState.turn));
    pointer(pad,'pointerup',1,x0,padY);
    assert.ok(Math.abs(Math.sin(Math.atan2(p.x-x,p.z-z)-p.yaw))<.0005,'lost heading on one-thumb turn');
  }
  try {
    assert.ok(isFree(ctx.spawn.x,ctx.spawn.z,ctx));
    assert.equal(ctx.found.size,0);
    for(const [x,z,id] of WALK){
      const p=ctx.player;
      ctx.hoverItem=null;
      if(steering)face(x,z);
      moveStart();
      if(!steering)face(x,z);
      // Time held + residual coasting of the actual Walker, not a coordinate
      // write. Releasing W / the stick is part of every turn and interaction.
      const distance=Math.hypot(x-p.x,z-p.z);
      let seconds=distance/3.4;
      for(let j=0;j<4;j++)seconds=distance/3.4+(1-Math.exp(-13*seconds))*(1/13-1/19);
      advance(seconds);moveEnd();advance(.45);
      assert.ok(Math.hypot(p.x-x,p.z-z)<.015,
        'blocked at '+[p.x.toFixed(2),p.z.toFixed(2)]+' before '+[x,z]);
      assert.equal(input.sample().forward,0);
      if(!id)continue;
      const item=ctx.interactables.find(i=>i.id===id);
      assert.ok(item,'missing '+id);
      face(item.x,item.z,item.y);tick(1/fps);
      assert.ok(canInspect(p,item,ctx),'not in reach of '+id);
      ctx.hoverItem=item;tap();ctx.hoverItem=null;
      if(id==='giraffe') {
        advance(2.30);assert.ok(!ctx.found.has(id),'giraffe completes before its bow');
        advance(.4);
      }
      assert.ok(ctx.found.has(id),'failed interaction: '+id);
      archive.writeSave(ctx);
      const save=archive.readSave();
      assert.deepEqual(save.found,[...ctx.found]);
      assert.equal(save.position.x,p.x);
      assert.equal(save.position.z,p.z);
      checkpoints.push({id,distance:+ctx.distance.toFixed(2),time:+ctx.time.toFixed(2)});
    }
    assert.equal(device.doc.documentElement.dataset.touch,String(touch));
    assert.equal(ctx.found.size,4);
    assert.deepEqual(actions.map(a=>a[1]),['alley','home','chapel','giraffe']);
    assert.ok(steps>145,'missing footsteps');
    assert.ok(ctx.distance>=169&&ctx.distance<189,'unexpected detour');
    // Simultaneous movement and view drag above must not latch after cancel.
    if(touch) {
      moveStart();device.pointer(device.pad,'pointercancel',1,device.padX,device.padY-52);
      assert.equal(input.sample().forward,0);device.pointer(device.view,'pointerdown',33,225,230);
      device.pointer(device.view,'pointercancel',33,225,230);
      assert.equal(actions.length,4,'a cancelled tap must not interact');
    }
    moveStart();device.win.emit('blur');assert.equal(input.sample().forward,0);
    assert.equal(actions.at(-1)[0],'pause');
    return {touch,width,height,fps,steering,rightStick,frames,steps,areas:[...areas],checkpoints};
  }finally{device.dispose();}
}
