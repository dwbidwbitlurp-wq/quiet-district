import {test} from 'node:test';
import assert from 'node:assert/strict';
import {footing,makeSound,directionFor,shoreSound,outdoorCutoff} from '../dist/atmosphere/sound.js';
import {pathsAt} from '../dist/atmosphere/meadow.js';
import {PATHS} from '../dist/street/layout.js';
import {pondRatio,wetAt} from '../dist/street/terrain.js';
import {smooth} from '../dist/atmosphere/math.js';

const worldAt=()=>({
  camera:{position:{x:0,z:30}},
  parkPaths:PATHS,
  groundHeight(x,z) {
    if(Math.abs(x+26.388)<1.5&&Math.abs(z+49.66)<4.15)return .61;
    if(Math.abs(x+14.08)<1.02&&Math.abs(z+45.44)<1.54)return .188;
    if(z<-43 && z>-61 && x<-.5 && x>-25.5)
      return -.317*smooth(1.01,.793,pondRatio(x,z));
    if(x>4&&x<15&&z<-22&&z>-31)return .072;
    return 0;
  }
});
const cases=[
  [0,32,'road'],[-.73,28.05,'pool'],[14,-12,'chapel'],[-13,-28,'hall'],
  [-14.08,-46.72,'dock'],[-14.08,-44.18,'dock'],[-11.46,-47.06,'wade'],
  [7.56,-24.12,'glasshouse'],[-1.88,-29.68,'path'],[-28,-34,'grass'],
  [-26.388,-49.66,'road']
];

test('footsteps follow paths and walkable surfaces above the water',()=>{
  const world=worldAt(),trail=pathsAt(world.parkPaths,[]);
  assert.ok(wetAt(-14.08,-46.72)?.pond);
  for(const [x,z,id] of cases)
    assert.equal(footing(world,x,z,trail),id,'surface '+x+', '+z);
});

test('spatial sources pan with the view and cross gently through the centre',()=>{
  const world=worldAt();
  world.player={yaw:0};
  assert.ok(directionFor(world,6,30)>.8);
  assert.ok(directionFor(world,-6,30)<-.8);
  assert.equal(directionFor(world,0,30),0);
  world.player.yaw=Math.PI;
  assert.ok(directionFor(world,6,30)<-.8);
  world.camera.matrixWorld={elements:[0,0,-1]};
  assert.ok(directionFor(world,0,21)>.9);
  assert.ok(Math.abs(directionFor(world,0,29.9,5))<.021);
});

test('water ambience follows the nearer bank and falls quiet in town',()=>{
  const east=shoreSound(-3.13,-50.82),west=shoreSound(-23.1,-54.1);
  assert.ok(east.level>.7&&west.level>.7);
  assert.ok(east.x-west.x>5,'bank source should not stay at the same pond centre');
  assert.equal(shoreSound(0,32).level,0);
  for(let i=0;i<40;i++){
    const a=shoreSound(-28+i*.5,-45),b=shoreSound(-27.9+i*.5,-45);
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.3,'windward shoreline must crossfade continuously');
  }
});
test('outdoor ambience brightness crosses doorways continuously without muffling a whole alley',()=>{
  assert.equal(outdoorCutoff({}),12400);
  assert.ok(outdoorCutoff({alley:1})>7500);
  assert.ok(outdoorCutoff({chapel:1})<2000);
  assert.ok(outdoorCutoff({hall:.51})<outdoorCutoff({hall:.5}));
  assert.ok(outdoorCutoff({hall:.5})-outdoorCutoff({hall:.51})<100);
});

test('ripples follow alternating feet, even when muted, but skip a dry deck and reduced motion',()=>{
  const world=worldAt(),rings=[];
  world.street={ripple:(...event)=>rings.push(event)};
  world.settings={motion:true};
  world.player={x:-.73,z:28.05,yaw:0};
  const sound=makeSound(world);
  sound.setVolume(0,0,0);
  sound.playSound('step');sound.playSound('running');
  assert.equal(rings.length,2);
  assert.ok(rings[0][0]<-.73&&rings[1][0]>-.73);
  assert.ok(rings[0][2]<.86&&rings[1][2]>.98);
  for(const [x,z] of rings)assert.ok(wetAt(x,z));
  for(const [x,z] of [[-14.08,-46.72],[-26.388,-49.66],[0,32]]){
    Object.assign(world.player,{x,z});
    sound.playSound('step');
  }
  assert.equal(rings.length,2);
  Object.assign(world.player,{x:-11.46,z:-47.06,yaw:Math.PI*.5});
  sound.playSound('step');assert.equal(rings.length,3);
  assert.ok(Math.abs(rings[2][1]+47.06)>.09);
  world.settings.motion=false;sound.playSound('step');assert.equal(rings.length,3);
  sound.dispose();
});

// This models the Web Audio timing contract only. It deliberately exposes
// no real device and produces no audio, even on a developer workstation.
function audioDevice(){
  const contexts=[];
  class Param {
    set value(v){assert.ok(Number.isFinite(v));this.v=v;}
    get value(){return this.v;}
    setTargetAtTime(v,t,s){assert.ok(t>=0&&s>0);this.value=v;}
    setValueAtTime(v,t){assert.ok(t>=0);this.value=v;}
    linearRampToValueAtTime(v,t){assert.ok(t>=0);this.value=v;}
    exponentialRampToValueAtTime(v,t){assert.ok(t>=0&&v>0);this.value=v;}
  }
  class Device {
    constructor(){
      this.sampleRate=16000;this.state='suspended';this.currentTime=0;
      this.starts=[];this.stops=[];this.endTimes=[];this.destination={};
      contexts.push(this);
    }
    node(type,keys=[]){
      const owner=this;
      const n={
        connect(dest){assert.ok(dest);return dest;},
        start(at,offset=0){
          assert.ok(at>=0&&Number.isFinite(at));
          if(type==='sample')assert.ok(this.buffer&&offset>=0&&offset<this.buffer.duration);
          this.at=at;owner.starts.push(type);
        },
        stop(at){assert.ok(at>this.at);owner.stops.push(type);owner.endTimes.push(at);}
      };
      for(const k of keys)n[k]=new Param();
      return n;
    }
    createBuffer(ch,n,sr){
      assert.equal(ch,1);const data=new Float32Array(n);
      return {duration:n/sr,getChannelData:()=>data};
    }
    createBufferSource(){return this.node('sample',['playbackRate']);}
    createOscillator(){return this.node('oscillator',['frequency']);}
    createBiquadFilter(){return this.node('filter',['frequency','Q']);}
    createDelay(){return this.node('delay',['delayTime']);}
    createGain(){return this.node('gain',['gain']);}
    createStereoPanner(){return this.node('pan',['pan']);}
    createDynamicsCompressor(){return this.node('compressor',['threshold','knee','ratio','attack','release']);}
    async resume(){await Promise.resolve();this.state='running';}
    async suspend(){await Promise.resolve();this.state='suspended';}
    async close(){this.state='closed';}
  }
  return {contexts,Device};
}
const settle=async()=>{for(let i=0;i<6;i++)await Promise.resolve();};

test('sound only starts after unlock, scheduling is finite, mute and quick pause/resume are reliable',async()=>{
  const previous=globalThis.AudioContext;
  const {Device,contexts}=audioDevice();
  globalThis.AudioContext=Device;
  const world=worldAt(),sound=makeSound(world);
  world.colliders=[{source:'tree',minX:5,maxX:5.2,minZ:24,maxZ:24.2}];
  world.puddles=[{x:1.75,z:29},{x:-13,z:-52}];
  try{
    sound.playSound('step');
    assert.equal(contexts.length,0);
    assert.equal(sound.unlockAudio(),true);
    sound.suspendAudio(); // Pause while the very first resume is pending.
    await settle();
    const ac=contexts[0];
    assert.equal(ac.state,'suspended');
    assert.equal(sound.unlockAudio(),true);
    await settle();assert.equal(ac.state,'running');
    const beds=ac.starts.length;
    assert.ok(beds>0);
    for(let i=0;i<240;i++){
      const [x,z]=cases[i%cases.length];
      Object.assign(world.camera.position,{x,z});
      ac.currentTime+=.37;sound.update();
      const before=ac.starts.length;
      sound.playSound(i%3?'step':'running');
      assert.ok(ac.starts.length>before);
    }
    for(const cue of ['clue','toggle','finale'])sound.playSound(cue);
    const prior=ac.starts.length;
    world.camera.position={x:0,z:30};sound.playSound('giraffe-bow');
    assert.equal(ac.starts.length,prior);
    world.camera.position={x:4,z:-45};sound.playSound('giraffe-bow');
    assert.equal(ac.starts.length,prior+5);
    assert.ok(ac.endTimes.slice(-5).every(t=>t<ac.currentTime+.56));
    assert.equal(ac.starts.length-ac.stops.length,beds);
    assert.ok(ac.starts.length<3200,'bounded event count during a long walk');
    sound.setVolume(0,1,1);
    const before=ac.starts.length;
    ac.currentTime+=120;sound.update();sound.playSound('finale');
    assert.equal(ac.starts.length,before);
    sound.setVolume(1,1,0);sound.playSound('step');
    assert.equal(ac.starts.length,before);
    sound.suspendAudio();sound.unlockAudio();await settle();
    assert.equal(ac.state,'running');
    assert.equal(contexts.length,1);
    sound.dispose();await settle();
    assert.equal(ac.state,'closed');
  }finally{
    sound.dispose();
    if(previous===undefined)delete globalThis.AudioContext;
    else globalThis.AudioContext=previous;
  }
});

test('a partially initialized audio device is released and a second gesture can retry',async()=>{
  const previous=globalThis.AudioContext;
  const {Device,contexts}=audioDevice();
  globalThis.AudioContext=class extends Device{
    createGain(){if(contexts.length===1)throw Error('audio restricted');return super.createGain();}
  };
  const sound=makeSound(worldAt());
  try{
    assert.equal(sound.unlockAudio(),false);
    assert.equal(contexts[0].state,'closed');
    sound.update();sound.setVolume(.6,.7,.5);
    assert.equal(sound.unlockAudio(),true);await settle();
    assert.equal(contexts[1].state,'running');
    sound.playSound('step');
  }finally{
    sound.dispose();
    if(previous===undefined)delete globalThis.AudioContext;
    else globalThis.AudioContext=previous;
  }
});

test('a phone audio interruption does not queue hundreds of footsteps at the same instant',async()=>{
  const previous=globalThis.AudioContext;
  const {Device,contexts}=audioDevice();
  globalThis.AudioContext=Device;
  const world=worldAt(),sound=makeSound(world),water=[];
  world.player={x:-.73,z:28.05,yaw:0};
  world.street={ripple:(...event)=>water.push(event)};
  try{
    assert.ok(sound.unlockAudio());
    const ac=contexts[0],beds=ac.starts.length;
    // The menu immediately plays the sample in the same click handler.
    sound.playSound('clue');
    sound.playSound('clue');
    assert.equal(ac.starts.length,beds);
    await settle();
    assert.equal(ac.starts.length,beds+3);
    ac.state='interrupted';
    const before=ac.starts.length;
    for(let i=0;i<500;i++){
      sound.update();sound.playSound(i%2?'step':'running');
    }
    assert.equal(water.length,500);
    assert.equal(ac.starts.length,before);
    sound.suspendAudio();await settle();
    assert.equal(ac.state,'suspended');
    sound.unlockAudio();sound.playSound('clue');sound.suspendAudio();
    await settle();assert.equal(ac.starts.length,before);
    sound.unlockAudio();await settle();sound.update();
    assert.equal(ac.starts.length,before);
    sound.playSound('step');
    assert.ok(ac.starts.length>before);
  }finally{
    sound.dispose();
    if(previous===undefined)delete globalThis.AudioContext;
    else globalThis.AudioContext=previous;
  }
});
