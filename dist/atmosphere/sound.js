import {random, clamp, localAir, smooth} from './math.js';
import {wetAt,pondPoint} from '../street/terrain.js';
import {pathsAt} from './meadow.js';

const shorePoints=Array.from({length:44},(_,i)=>pondPoint(2*Math.PI*i/44,1,true));
/** Resolve the murmur onto the real bank, not a stereo point at pond centre. */
export function shoreSound(x,z){
  let distance=Infinity,sum=0,sx=0,sz=0;
  for(const [u,v] of shorePoints){
    const d=Math.hypot(u-x,v-z);
    distance=Math.min(distance,d);
    const w=1/(1+(d*.31)**4);
    sx+=w*u;sz+=w*v;sum+=w;
  }
  return {x:sx/sum,z:sz/sum,level:1-smooth(1.05,12.5,distance)};
}
/** Stone and plaster muffle the top of the outdoor bed as the player
 * crosses an opening. The wet/indoor footstep buses remain independent. */
export function outdoorCutoff({chapel=0,hall=0,alley=0}={}){
  const seal=clamp(Math.max(chapel,hall)*.88+alley*.18);
  return 12400*Math.pow(.106,seal);
}

// Project a world-space sound onto the camera's right axis. The near-field
// spread keeps the image centred when a player walks right through a source.
export function directionFor(world,sx,sz,spread=2.2){
  const c=world.camera,origin=c?.position??world.player;
  if(!origin)return 0;
  const dx=sx-origin.x,dz=sz-origin.z;
  const e=c?.matrixWorld?.elements,yaw=world.player?.yaw??0;
  const rightX=e?.[0]??Math.cos(yaw),rightZ=e?.[2]??-Math.sin(yaw);
  return clamp((dx*rightX+dz*rightZ)/Math.sqrt(dx*dx+dz*dz+spread*spread+.0001),-1,1);
}

// Use the same path distances, sloping shore and deck height as the game.
// In particular, the wooden landing is dry even though water lies below.
export function footing(world,x,z,trail) {
  const a=localAir(x,z);
  if(a.chapel>.02) return 'chapel';
  if(a.hall>.02) return 'hall';
  const ground=world.groundHeight?.(x,z)??0;
  if(x< -25 && z< -45.15 && z> -54.18 && ground>.025)return 'road';
  if(z<-43 && z>-61 && x<-.5 && x>-25.5 && ground>.025)return 'dock';
  if(z<-21 && z>-32 && ground>.03)return 'glasshouse';
  const water=wetAt(x,z);
  if(water)return water.pond&&ground<-.07?'wade':'pool';
  if(z<-21)return trail && trail(x,z)<-.08?'path':'grass';
  if(Math.abs(x)>4.6 && Math.abs(x)<6.4 && z>1) return 'grass';
  return 'road';
}

// All beds, chirps, drips, footsteps and cadences are synthesised here.
// The graph is gesture-created and scheduling follows the game loop, not a
// separate timer: muting/pausing the game doesn't leave a hidden audio loop.
export function makeSound(world) {
  let ac, master, ambient, foley, outside, room, rustle, breeze, river, lapping, outdoorFilter, cutoff;
  let waterPan,songPan,roost,songEnd=0;
  let echoes=[];
  let perches=[];
  let noise, softNoise, trail, step = 0, idle = true, started = false;
  let previewUntil=0,previewPending=false;
  let nextCall=2, nextDrip=.9, nextUpdate=0, nextGust=.5;
  let volumes=[.65,.85,.85];
  const rand = random(0xd0c3);
  const placement=random(0xd108);
  const position = () => world.camera?.position || {x:0,z:30};
  const gainTargets=new WeakMap();
  const mixGain = (g,v,t=.085) => {
    if(!g||!ac||gainTargets.get(g)===v)return;
    g.gain.setTargetAtTime(v,ac.currentTime,t);
    gainTargets.set(g,v);
  };
  function setVolume(main=1,amb=1,fx=1){
    const value=(n)=>Number.isFinite(+n)?clamp(+n):0;
    volumes=[value(main),value(amb),value(fx)];
    if(!volumes[0]||!volumes[2])previewPending=false;
    mixGain(master,.75*volumes[0],.025);
    mixGain(ambient,volumes[1],.035);
    mixGain(foley,volumes[2],.035);
  }
  function gain(out,volume=1) {
    const n=ac.createGain();
    n.gain.value=volume;
    n.connect(out);
    return n;
  }
  function toneFilter(out,type,hz,q=.55){
    const n=ac.createBiquadFilter();
    n.type=type;
    n.frequency.value=hz;
    n.Q.value=q;
    n.connect(out);
    return n;
  }
  function pan(out,v=0) {
    if(!ac.createStereoPanner || v===0) return out;
    try{
      const node=ac.createStereoPanner();
      node.pan.value=clamp(v,-1,1);
      node.connect(out);
      return node;
    }catch{return out;}
  }
  function makeNoise(duration,damp=0) {
    const count=Math.floor(ac.sampleRate*duration);
    const buffer=ac.createBuffer(1,count,ac.sampleRate);
    const data=buffer.getChannelData(0);
    let y=0;
    const scale=Math.sqrt((1+damp)/(1-damp));
    for(let i=0;i<count;i++){
      y=damp*y+(1-damp)*(rand()*2-1);
      data[i]=clamp(y*scale,-1,1);
    }
    // A very small splice around the loop point attenuates any edge pop.
    for(let i=0;i<96;i++){
      data[i]*=i/96; data[count-1-i]*=i/96;
    }
    return buffer;
  }
  function bed(buffer,out,hz,q,speed,volume,panning) {
    const n=ac.createBufferSource();
    n.buffer=buffer; n.playbackRate.value=speed; n.loop=true;
    const envelope=gain(pan(out,panning),volume);
    n.connect(toneFilter(envelope,'bandpass',hz,q));
    n.start(0,rand()*buffer.duration);
    return envelope;
  }
  function reflections(){
    // Two short, single-pass room returns. No feedback loop and no long
    // convolver; the direct footstep stays distinguishable on small speakers.
    if(!ac.createDelay)return [];
    return [[.031,-.28,1410],[.059,.24,965]].map(([time,panning,cutoff])=>{
      const envelope=gain(pan(master,panning),0);
      const delay=ac.createDelay(.1);
      delay.delayTime.value=time;
      delay.connect(toneFilter(envelope,'lowpass',cutoff,.51));
      foley.connect(delay);
      return envelope;
    });
  }
  function graph(){
    trail=pathsAt(world.parkPaths||[],world.parks?.paths||[]);
    perches=(world.colliders||[]).filter(c=>c.source==='tree')
      .map(c=>({x:(c.minX+c.maxX)/2,z:(c.minZ+c.maxZ)/2}));
    const end=ac.createDynamicsCompressor();
    end.threshold.value=-12;
    end.knee.value=5; end.ratio.value=5;
    end.attack.value=.005; end.release.value=.19;
    end.connect(ac.destination);
    master=gain(end,0); ambient=gain(master,0);
    foley=gain(master,0);
    outdoorFilter=toneFilter(ambient,'lowpass',12400,.51);
    cutoff=12400;
    outside=gain(outdoorFilter,.95); room=gain(ambient,0);
    noise=makeNoise(3.43);
    softNoise=makeNoise(4.79,.94);
    breeze=bed(softNoise,outside,218,.75,.68,.038,-.33);
    rustle=bed(noise,outside,2370,.65,.95,.012,.22);
    waterPan=pan(outside,-.01);
    songPan=pan(outside,.01);
    river=bed(softNoise,waterPan,820,.63,1.3,0,0);
    lapping=bed(noise,waterPan,1760,.85,.66,0,.13);
    echoes=reflections();
    bed(softNoise,outside,440,.45,1.02,.024,.52);
    bed(softNoise,room,145,1.97,.41,.026,-.14);
    bed(softNoise,room,289,3.8,.77,.013,.26);
    setVolume(...volumes);
    nextCall=ac.currentTime+3.1;
    nextGust=ac.currentTime+.4;
    nextDrip=ac.currentTime+1.4;
    nextUpdate=0;
  }
  function release(){
    const old=ac;
    ac=null; started=false;
    previewPending=false;previewUntil=0;
    master=ambient=foley=outside=room=rustle=breeze=river=lapping=outdoorFilter=null;
    echoes=[];
    noise=softNoise=trail=null;
    waterPan=songPan=roost=null;songEnd=0;perches=[];
    try {if(old&&old.state!=='closed')old.close()?.catch?.(()=>{});}catch{}
  }
  function flushPreview(){
    if(!previewPending||idle||ac?.state!=='running')return;
    previewPending=false;
    if(performance.now()<=previewUntil)playSound('clue');
  }
  function requestState(method){
    const target=ac;
    try {
      // Older prefixed contexts can return void. In current browsers these
      // transitions are promises and a gesture can be followed by a pause
      // before resume has completed (or the other way round).
      const pending=target?.[method]?.();
      pending?.then?.(()=>{
        if(ac!==target || !target || target.state==='closed')return;
        if(idle&&method==='resume'&&target.state==='running')requestState('suspend');
        else if(!idle&&method==='suspend'&&target.state==='suspended')requestState('resume');
        else flushPreview();
      })?.catch?.(()=>{});
    }catch{}
  }
  function unlockAudio(){
    const Audio=globalThis.AudioContext || globalThis.webkitAudioContext;
    if(!Audio) return false;
    try {
      if(!ac || ac.state==='closed' || !started){
        if(ac)release();
        try {ac=new Audio({latencyHint:'interactive'});}
        catch {ac=new Audio();}
        graph();
        started=true;
      }
      idle=false;
      if(ac.state!=='running'){
        previewUntil=performance.now()+700;
        previewPending=false;
        requestState('resume');
      }
      return true;
    } catch {
      idle=true;release();
      // Devices with disabled/clamped WebAudio should still be able to play.
      return false;
    }
  }
  function suspendAudio(){
    idle=true;previewPending=false;
    if(ac && ac.state!=='closed'&&ac.state!=='suspended')requestState('suspend');
  }
  function ring(out,at,f0,f1,len,level,panning=0,attack=.011,type='sine'){
    const n=ac.createOscillator(), envelope=gain(pan(out,panning),0);
    n.type=type;
    n.frequency.setValueAtTime(f0,at);
    n.frequency.exponentialRampToValueAtTime(f1,at+len*.85);
    envelope.gain.setValueAtTime(.00001,at);
    envelope.gain.exponentialRampToValueAtTime(level,at+Math.min(attack,len*.45));
    envelope.gain.exponentialRampToValueAtTime(.00001,at+len);
    n.connect(envelope);
    n.start(at); n.stop(at+len+.009);
  }
  function breath(out,at,hz,q,len,level,stereo=0,soft=false,attack=.008) {
    const n=ac.createBufferSource(), envelope=gain(pan(out,stereo),0);
    n.buffer=soft?softNoise:noise;
    n.playbackRate.value=.87+rand()*.28;
    envelope.gain.setValueAtTime(.00001,at);
    envelope.gain.linearRampToValueAtTime(level,at+Math.min(attack,len*.39));
    envelope.gain.exponentialRampToValueAtTime(.0001,at+len);
    n.connect(toneFilter(envelope,'bandpass',hz,q));
    n.start(at,rand()*Math.max(0,n.buffer.duration-1.3*len));
    n.stop(at+len+.009);
  }
  function birds(at,park=0){
    const viewer=position();
    let score=Infinity,distance=14;
    roost=null;
    // Choose an actual tree in the middle distance, not a random point on
    // the stereo field. During a call the source stays at that tree.
    for(const tree of perches){
      const d=Math.hypot(tree.x-viewer.x,tree.z-viewer.z);
      const weight=Math.abs(d-13)+placement()*10;
      if(weight<score){score=weight;roost=tree;distance=d;}
    }
    if(roost){
      songPan.pan?.setTargetAtTime?.(.88*directionFor(world,roost.x,roost.z,4),ac.currentTime,.011);
      songEnd=at+1.35;
    }
    const base=1280+rand()*960, x=roost?0:(rand()-.5)*1.62;
    const bus=roost?songPan:outside;
    const level=(.014+.014*park)*(.48+rand()*.62)*(1-.42*smooth(14,32,distance));
    const speed=.7+rand()*.54, integer=Math.floor(rand()*3);
    const phrase=[
      [[0,.89,1.19,.20],[.144,1.09,.92,.19],[.31,1.16,.84,.35]],
      [[0,1.34,.98,.17],[.125,1.23,.89,.16],[.27,1.06,1.07,.26],[.54,1.12,1.37,.21]],
      [[0,.89,1.18,.21],[.23,1.21,.77,.42]]
    ][integer];
    for(const [delay,a,b,d] of phrase){
      const t=at+delay*speed;
      ring(bus,t,base*a,base*b,d*speed,level,x,.033);
      ring(bus,t+.003,base*a*2.03,base*b*2.02,d*speed*.79,level*.16,x,.02);
    }
  }
  function drip(out,at,x,g=.012) {
    const f=430+rand()*510;
    ring(out,at,f,f*2.3,.085,g,x,.004);
    ring(out,at+.008,f*.89,f*.55,.21,g*.43,x,.005);
    breath(out,at,2900,1.3,.053,g*1.1,x,false);
  }
  function stepEvent(fast){
    // Movement advances the feet one tick before the camera settles.
    const p=world.player;
    const {x,z}=p&&Number.isFinite(p.x+p.z)?p:position();
    const surface=footing(world,x,z,trail);
    const alternation=step++%2?1:-1;
    const side=p?.stepSide===1||p?.stepSide===-1?p.stepSide:alternation;
    const splash=(surface==='pool'||surface==='wade')&&world.street?.ripple;
    const press=world.mode==='play'&&world.grassSole;
    if((splash||press)&&world.settings?.motion!==false){
      const yaw=p?.yaw??0;
      const px=x+.11*side*Math.cos(yaw),pz=z-.11*side*Math.sin(yaw);
      if(splash){
        const wet=wetAt(px,pz)&&(world.groundHeight?.(px,pz)??0)<=.025;
        const strength=fast?1.06+.075*Math.sin(step*2.39):.8+.05*Math.sin(step*2.39);
        world.street.ripple(wet?px:x,wet?pz:z,strength);
      }
      if(press)world.grassSole(px,pz,fast);
    }
    world.street?.printStep?.(x,z,p?.yaw??0,side,surface);
    return {surface,panX:side*.112};
  }
  function footstep(at,fast,{surface,panX}) {
    const level=(.88+rand()*.22)*(fast?1.17:.96);
    const isGrass=surface==='grass';
    const hard=surface==='chapel'||surface==='hall'||surface==='glasshouse';
    const base=(hard?185:surface==='dock'?105:135)*(1+rand()*.13);
    breath(foley,at,base,1.2,.195,.22*level,panX,true);
    breath(foley,at+.044,base*1.46,.86,.132,.093*level,panX,true);
    if(isGrass){
      breath(foley,at+.007,2350,.82,.22,.077*level,panX);
      breath(foley,at+.088,5480,1.1,.145,.041*level,panX);
    } else if(surface==='path'){
      breath(foley,at+.006,1230,1.31,.10,.079*level,panX);
      breath(foley,at+.047,3880,.98,.15,.035*level,panX);
      if(rand()<.38)breath(foley,at+.066,5900,1.73,.056,.031*level,-panX);
    } else if(surface==='dock'){
      // Hollow timber: related, slightly inharmonic modes with a short tail.
      const pitch=96+rand()*18;
      ring(foley,at+.003,pitch,pitch*.88,.245,.052*level,panX,.004);
      ring(foley,at+.004,pitch*2.35,pitch*2.28,.157,.028*level,-panX,.006);
      breath(foley,at+.009,995,1.65,.095,.13*level,panX);
      if(rand()<.24)breath(foley,at+.062,610,6.1,.24,.046*level,panX,false,.027);
    } else if(surface==='pool'||surface==='wade'){
      const deep=surface==='wade';
      breath(foley,at+.002,deep?908:1520,.66,deep?.39:.257,.13*level,panX);
      if(deep){
        breath(foley,at+.065,386,.74,.43,.19*level,-panX,true,.037);
        breath(foley,at+.109,2540,1.05,.271,.074*level,panX);
      }
      for(let i=0;i<(deep?4:2);i++)
        drip(foley,at+.013+i*.035+rand()*.012,panX+(rand()-.5)*.24,(deep?.012:.009)*level);
    } else {
      breath(foley,at+.005,hard?780:1130,1.1,.089,.092*level,panX);
      breath(foley,at+.024,hard?1730:2990,1.6,.12,.034*level,panX);
      if(surface==='road'&&rand()<.37){
        // A squeeze against wet grit, slightly behind the heel impact.
        breath(foley,at+.032,2810+rand()*890,1.72,.078,.024*level,panX,false,.018);
      }
      if(surface==='glasshouse'){
        breath(foley,at+.041,4650,2.4,.15,.034*level,-panX);
        if(rand()<.21)ring(foley,at+.072,2210,2185,.18,.005*level,panX,.003);
      }else if(hard){
        breath(foley,at+.082,610,1.42,.34,.026*level,-panX,true,.021);
        breath(foley,at+.163,462,1.51,.44,.012*level,0,true,.029);
      }
    }
  }
  function nuzzle(at){
    const skull=world.giraffe?.skull;
    const head=skull?.localToWorld&&world.THREE?.Vector3?
      skull.localToWorld(new world.THREE.Vector3(-.57,-.14,0)):
      world.giraffe?.interaction||{x:5,z:-47.6};
    const p=position(),distance=Math.hypot(head.x-p.x,head.z-p.z,(head.y??1.8)-(p.y??1.64));
    if(!Number.isFinite(distance)||distance>8.5)return;
    const stereo=directionFor(world,head.x,head.z,1.3)*.65;
    const level=1-.78*smooth(1.3,6.6,distance);
    // Soft, slightly asymmetric double breath; it falls silent before
    // the first note of the musical coda. No loop or sampled vocalisation.
    breath(foley,at,191,.87,.445,.087*level,stereo,true,.103);
    breath(foley,at+.026,501,.64,.484,.063*level,stereo,true,.124);
    breath(foley,at+.062,912,.87,.311,.048*level,stereo,false,.071);
    breath(foley,at+.239,314,1.09,.231,.043*level,stereo,true,.049);
    breath(foley,at+.261,2350,1.15,.198,.021*level,stereo,false,.031);
  }
  function playSound(key) {
    // The movement callback also drives visible rings. They should still
    // appear if sound is muted or this device declined an AudioContext.
    const foot=key==='step'||key==='running'?stepEvent(key==='running'):null;
    if(!started||idle||!ac||ac.state==='closed'||!volumes[0]||!volumes[2])return;
    // On a phone a call, another app, or a lost audio route may freeze the
    // audio clock while the walk continues. Never queue a backlog of steps
    // at a single timestamp. Only the menu's immediate sound preview can
    // wait briefly for a gesture-triggered resume to finish.
    if(ac.state!=='running'){
      if(key==='clue'&&performance.now()<=previewUntil)previewPending=true;
      return;
    }
    const at=ac.currentTime+.008;
    if(foot)footstep(at,key==='running',foot);
    if(key==='giraffe-bow')nuzzle(at);
    if(key==='toggle'){
      breath(foley,at,1690,.88,.066,.027);
      ring(foley,at,810,620,.068,.018);
    }
    if(key==='clue'){
      ring(foley,at,523.25,522.8,1.05,.061,-.14,.017);
      ring(foley,at+.099,783.99,785.1,1.26,.046,.16,.022);
      ring(foley,at+.190,987.77,988.0,1.05,.013,0,.026);
    }
    if(key==='finale'){
      const chord=[196,293.665,392,493.88,587.33,659.255,783.99];
      chord.forEach((f,i)=>{
        const t=at + i*.27;
        ring(foley,t,f,f*.999,3.2-i*.09,.059-i*.004,(i%2?.28:-.24),.12);
        ring(foley,t+.052,f*1.003,f,3.1-i*.1,.013,(i%2?-.20:.20),.235);
      });
    }
  }
  function update(local) {
    if(!started||idle||ac.state!=='running')return;
    flushPreview();
    const now=ac.currentTime;
    if(now<nextUpdate)return;
    nextUpdate=now+.16;
    const {x,z}=position();
    const a=local||localAir(x,z);
    const indoors=Math.max(a.chapel,a.hall);
    const shore=z< -29?shoreSound(x,z):null,nearWater=shore?.level??0;
    const filter=outdoorCutoff(a);
    if(Math.abs(filter-cutoff)>25){
      outdoorFilter.frequency.setTargetAtTime(filter,now,.18);
      cutoff=filter;
    }
    mixGain(outside,1-.80*indoors-.15*a.alley,.19);
    mixGain(room,indoors,.23);
    mixGain(river,nearWater*.035,.25);
    mixGain(lapping,nearWater*(.006+.0025*Math.sin(now*1.72)+.002*Math.sin(now*2.56)),.19);
    if(echoes.length){
      mixGain(echoes[0],volumes[2]*(.15*a.chapel+.085*a.hall),.14);
      mixGain(echoes[1],volumes[2]*(.086*a.chapel+.033*a.hall),.20);
    }
    if(!volumes[0]||!volumes[1])return;
    if(nearWater>.001)waterPan.pan?.setTargetAtTime?.(.79*directionFor(world,shore.x,shore.z,4.2),now,.128);
    if(roost&&songEnd>now)songPan.pan?.setTargetAtTime?.(.88*directionFor(world,roost.x,roost.z,4),now,.072);
    if(now>nextGust){
      const swell=rand();
      mixGain(breeze,.016+swell*.026,.62);
      mixGain(rustle,.005+(.012+.006*a.park)*swell,.53);
      nextGust=now+1.5+rand()*2.9;
    }
    if(now>nextCall){
      birds(now+.05,a.park);
      nextCall=now+5+rand()*15-2*a.park;
    }
    if(now>nextDrip){
      if(a.park<.35||nearWater>.02){
        // Drips collect in actual puddles or under the broken roof.
        let sx,sz,range=Infinity;
        for(const water of world.puddles||[]){
          const d=(water.x-x)**2+(water.z-z)**2;
          if(d<range){range=d;sx=water.x;sz=water.z;}
        }
        if(a.hall>.5){sx=-10.6;sz=-27.3;}
        if(a.chapel>.5){sx=19.3;sz=-9.5;}
        const panX=sx==null?(rand()-.5)*1.55:
          directionFor(world,sx,sz,2.4)*.79+(rand()-.5)*.24;
        drip(indoors>.8?room:outside,now+.03,panX,.010+rand()*.009);
        if(rand()<.24)drip(ambient,now+.33,panX,.007);
      }
      nextDrip=now+3.2+rand()*10;
    }
  }
  function dispose() {
    idle=true; release();
  }
  return {unlockAudio,suspendAudio,setVolume,playSound,update,dispose};
}
