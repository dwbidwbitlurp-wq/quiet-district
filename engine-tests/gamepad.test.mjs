import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGamepad,radialStick,padAction} from '../dist/engine/gamepad.js';

const settings={sensitivity:100,invertY:false};
const make=()=>({
  index:0,connected:true,mapping:'standard',
  axes:[0,0,0,0],
  buttons:Array.from({length:17},()=>({pressed:false,value:0}))
});
const set=(pad,i,down)=>pad.buttons[i]={pressed:down,value:down?1:0};

test('centre drift is silent and saturated diagonals cannot walk faster than full tilt',()=>{
  assert.deepEqual(radialStick(.08,-.09),[0,0]);
  assert.deepEqual(radialStick(NaN,Infinity),[0,0]);
  assert.equal(Math.hypot(...radialStick(1,1)),1);
  assert.ok(Math.hypot(...radialStick(.5,0))<.5);
  assert.ok(radialStick(0,-.8)[1]<0);
});

test('gamepad preserves movement signs, look settings, photo framing and single press semantics',()=>{
  const pad=make(),input=createGamepad(()=>[pad]);
  const poll=(mode='play',overrides={})=>input.poll(1000,mode,{...settings,...overrides});
  assert.equal(poll(),null); // neutral arms a newly visible controller
  pad.axes=[.24,-.8,.65,-.42];set(pad,10,true);set(pad,0,true);
  assert.equal(poll(),'interact');
  assert.equal(poll(),null);
  let state=input.sample();
  assert.ok(state.forward>.65&&state.right>0&&state.turn<0&&state.tilt>0&&state.run);
  poll('play',{invertY:true,sensitivity:50});
  assert.equal(input.sample().turn,state.turn/2);
  assert.equal(input.sample().tilt,-state.tilt/2);
  poll('photo');state=input.sample();
  assert.equal(state.right,0);assert.equal(state.forward,0);assert.equal(state.run,false);
  assert.ok(state.turn<0&&state.tilt>0);
});

test('focus loss, unknown devices and reconnecting a held pad cannot leak actions',()=>{
  const pad=make();
  let now=1000,pads=[pad];
  const input=createGamepad(()=>pads),poll=(mode='play')=>input.poll(now+=500,mode,settings);
  assert.equal(poll(),null);
  set(pad,8,true);
  assert.equal(poll(),'journal');
  input.reset();
  assert.equal(poll('journal'),null,'held press would close the journal again');
  pads=[];poll();assert.equal(input.connected,false);
  pads=[pad];assert.equal(poll('journal'),null);
  assert.equal(input.connected,true);
  set(pad,8,false);poll('journal');
  set(pad,8,true);assert.equal(poll('journal'),'back');
  // The host can report a replacement at the same slot between animation
  // frames. Never interpret its already-depressed button as a new press.
  input.reconnect();
  assert.equal(poll('journal'),null);
  assert.deepEqual(input.sample(),{right:0,forward:0,turn:0,tilt:0,run:false});
  pad.mapping='';
  assert.equal(poll(),null);assert.equal(input.connected,false);
  const blocked=createGamepad(()=>{throw Error('permissions policy')});
  assert.equal(blocked.poll(1000,'play',settings),null);
});

test('pad intentions cannot take gameplay actions through menus or confirmation layers',()=>{
  const only=i=>button=>button===i;
  assert.equal(padAction('photo',only(0)),'capture');
  assert.equal(padAction('confirm',only(0)),null);
  assert.equal(padAction('help',only(8)),null);
  assert.equal(padAction('journal',only(2)),'mapGuide');
  assert.equal(padAction('title',only(13)),'menuDown');
});
