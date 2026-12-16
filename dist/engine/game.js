import * as THREE from '../vendor/three.module.js';
import {createMap,journalState} from '../cartography.js';
import {Walker,canInspect} from './physics.js';
import {CLUES,complete,defaultSettings,createArchive} from './story.js';
import {bindInput} from './input.js';
import {buildInterface} from './interface.js';
import {createAssetQueue,repairAssets} from './loading.js';
import {createGuide} from './guide.js';
import {openViewpoints} from './viewpoints.js';
import {createPacer,frameLimit} from './cadence.js';
import {createEncounter} from './encounter.js';
import {createPickup} from './pickup.js';
import {installObservations} from './observations.js';
import {createLens} from './lens.js';
import {prepareSurfaces} from './surfaces.js';
import {watchGraphics,wantsCanvas} from './recovery.js';
import {makeRenderer,viewProfile,addLamp,prepareView,titlePose} from './graphics.js';

const $ = id => document.getElementById(id);
const present = () => new Promise(resolve=>{
  if(document.hidden) setTimeout(resolve,0);
  else requestAnimationFrame(()=>resolve());
});

function progress(n,label) {
  const num=Math.min(100,Math.max(0,Math.round(n)));
  $('load-percent').textContent=num+'%';
  $('load-bar').style.width=num+'%';
  if(label)$('load-text').textContent=label;
}

async function resolveModules(custom={}) {
  const [air,street,rooms,wildlife]=await Promise.all([
    custom.buildAtmosphere||import('../atmosphere.js').then(m=>m.buildAtmosphere),
    custom.buildStreet||import('../street.js').then(m=>m.buildStreet),
    custom.buildInteriors||import('../interiors.js').then(m=>m.buildInteriors),
    custom.buildGiraffe||import('../giraffe.js').then(m=>m.buildGiraffe)
  ]);
  return {air,street,rooms,wildlife};
}

export async function boot({
  modules={},fatal=error=>{throw error;},prefersTouch=matchMedia('(pointer:coarse)').matches
}={}) {
  const root=document.documentElement;
  const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.dataset.touch=String(prefersTouch);
  const archive=createArchive();
  const defaults=defaultSettings(prefersTouch,reduceMotion);
  const settings=archive.readSettings(defaults);
  const canvas=$('world');
  progress(4,'Открываем район');
  const [renderer,builders]=await Promise.all([makeRenderer(canvas,THREE,wantsCanvas(),prefersTouch),resolveModules(modules)]);
  root.dataset.renderer=renderer.software?'canvas':'webgl';
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(settings.fov,1,.045,580);
  camera.rotation.order='YXZ';
  scene.add(camera);
  const assets=createAssetQueue(THREE,progress);
  let dirty=true, running=false;
  let ui,input,map,ctx;
  let backTo='title', journalReturn='play', photoReturn='play';
  let lastSave=0, forceDraw=true;
  const pacer=createPacer();
  const invalidate=()=>{dirty=true;};
  ctx={
    THREE,scene,camera,renderer,archive,settings,mobile:prefersTouch,software:!!renderer.software,
    loading:assets.manager,quality:settings.quality,baseExposure:1.15,
    colliders:[],interactables:[],landmarks:[],updates:[],onQuality:[],vegetation:[],
    spawn:{x:0,z:32,yaw:0,pitch:.018},bounds:{minX:-32,maxX:32,minZ:-70,maxZ:38},
    groundHeight:()=>0,mode:'title',clues:CLUES,found:new Set(),
    isFound:id=>ctx.found.has(id),collect,notify:(message,duration)=>ui?.notify(message,duration),
    time:0,distance:0,elapsed:0,fps:0,hoverItem:null,invalidate
  };
  if(ctx.mobile&&!ctx.software)assets.onLate(()=>{
    ctx.pendingSurfaces=true;
    invalidate();
  });
  ctx.player=new Walker(ctx);
  const player=ctx.player;
  if(!ctx.software&&renderer.info)renderer.info.autoReset=false;
  ctx.lens=createLens(ctx);
  ctx.profile=viewProfile(ctx);
  ctx.profile.fit();
  camera.position.set(ctx.spawn.x,1.64,ctx.spawn.z);
  addLamp(ctx);
  const graphics=ctx.software?null:watchGraphics(renderer.domElement,{
    onPause(){
      save();input?.reset();ui?.shutter.cancel();
      if(ctx.mode==='play')changeMode('pause');
      ctx.air?.suspendAudio?.();
      ctx.lens.dispose();
    },
    onRestore(){
      ctx.lens=createLens(ctx);
      ctx.air?.refreshShadows?.();
      if(ui){ctx.profile.apply();ctx.profile.resetSample();}
      invalidate();forceDraw=true;pacer.reset();
      ui?.notify('Изображение восстановлено.');
    },
    saveStatus:()=>!running?'none':archive.persistent?'disk':'memory'
  });
  progress(11,'Небо и свет');
  await present();
  ctx.air=(await builders.air(ctx))||{};
  ctx.baseExposure=Number.isFinite(renderer.toneMappingExposure)?renderer.toneMappingExposure:1.15;
  progress(24,'Главная улица');
  await present();
  ctx.street=await builders.street(ctx);
  const optional=installObservations(ctx,entry=>{
    ui.showClue(entry);
    sound('clue');
    changeMode('clue');
    pickup.start(entry);
  });
  progress(43,'Дом и часовня');
  await present();
  ctx.interiors=await builders.rooms(ctx);
  progress(57,'Старый парк');
  await present();
  ctx.giraffe=await builders.wildlife(ctx);
  const encounter=createEncounter(ctx);
  const pickup=createPickup(ctx,$('clue').querySelector('.field-note'));
  progress(67,'Трава и деревья');
  await present();
  await ctx.air.finishWorld?.();
  progress(75,'Материалы');
  const missing=await assets.finish();
  missing.push(...repairAssets(ctx));
  if(missing.length)console.warn('Не загрузились текстуры:',missing);
  if(ctx.mobile&&!ctx.software){
    progress(88,'Материалы');
    await present();
    prepareSurfaces(ctx);
  }
  player.place(ctx.spawn);
  player.syncCamera(settings);
  ctx.profile.apply();
  scene.updateMatrixWorld(true);
  progress(89,'Объединяем кварталы');
  await present();
  if(graphics?.paused)await graphics.ready();
  // CPU-only renderers build the textured scene in several short passes.
  // Yield between them so the loading panel keeps painting on older phones.
  await renderer.prepare?.(ctx,(percent,label)=>{
    progress(percent,label);
    return present();
  });
  progress(94,'Первый свет');
  await present();
  input=bindInput(ctx,action);
  ui=buildInterface(ctx,action);
  const guide=createGuide(ctx);
  map=createMap(ctx,{
    onGuide:item=>{
      journalReturn='play';
      if(!guide.set(item))ui.notify('Не удалось проложить маршрут. Отойдите немного и попробуйте снова.');
      save();
    },
    onClose:()=>{
      if(ctx.mode==='journal')changeMode(journalReturn);
    }
  });

  function save() {
    if(!running)return;
    const stored=archive.persistent;
    archive.writeSave(ctx);
    if(stored&&!archive.persistent)ui.notify(archive.conflict?
      'В другой вкладке другая прогулка. Эта останется здесь до перезагрузки.':
      'Браузер не записал прогресс. Прогулка доступна до перезагрузки.',6500);
    lastSave=ctx.time;
  }
  function sound(id) {ctx.air.playSound?.(id);}
  function setLamp(value) {
    ctx.flashlight.visible=value;
    $('light').setAttribute('aria-pressed',String(value));
    invalidate();
  }
  function teleport(position,crouched=false) {
    guide.clear();
    encounter.cancel();
    player.place(position,crouched);
    player.syncCamera(settings);
    ctx.profile.project(settings.fov);
    invalidate();
  }
  function collect(id) {
    if(!running || (ctx.mode!=='play'&&ctx.mode!=='finale')) return false;
    if(ctx.activeGuide===id)guide.clear();
    if(ctx.found.has(id))return true;
    if(id==='giraffe') {
      if(!complete(ctx.found)) {
        ui.notify('Два маленьких рожка над травой. В районе остались ещё не найденные вещи.',4400);
        return false;
      }
      ctx.found.add(id);sound('finale');save();
      changeMode('finale');
      return true;
    }
    const clue=CLUES.find(item=>item.id===id);
    if(!clue)return false;
    ctx.found.add(id);
    ui.showClue(clue);
    ui.refreshGoal();
    sound('clue');
    save();
    changeMode('clue');
    pickup.start(clue);
    return true;
  }
  const firstView=()=>camera.aspect<.79?{...ctx.spawn,z:ctx.spawn.z+1.35}:ctx.spawn;
  function begin(isNew=false) {
    const previous=archive.openWalk();
    const saveData=isNew?null:previous;
    ctx.found.clear();
    optional.reset(saveData?.observed);
    if(saveData)for(const id of saveData.found)ctx.found.add(id);
    ctx.time=saveData?.time||0;
    ctx.distance=saveData?.distance||0;
    teleport(saveData?.position||firstView(),saveData?.crouched);
    setLamp(!!saveData?.lamp);
    $('crouch').setAttribute('aria-pressed',String(player.crouched));
    if(saveData?.activeGuide) {
      // Replan against today's obstacles, not a stale chain of coordinates.
      const item=journalState(ctx).items.find(entry=>entry.id===saveData.activeGuide)||
        openViewpoints(ctx).find(place=>place.id===saveData.activeGuide);
      if(item)guide.set(item);
    }
    running=true;
    save();
    changeMode('play');
    ui.intro();
  }
  function changeMode(mode) {
    const prior=ctx.mode;
    if(prior==='clue')pickup.cancel();
    if(mode==='play' && !running)running=true;
    if(prior==='play'&&mode!=='play')save();
    if(prior==='photo'&&mode!=='photo') {
      ui.shutter.cancel();
      ctx.profile.project(settings.fov);
      renderer.toneMappingExposure=ctx.baseExposure*settings.exposure/100;
      player.syncCamera(settings);
    }
    ctx.mode=mode;
    if(mode==='photo'||prior==='photo')ctx.profile.fit();
    input.reset();
    if(mode!=='play')input.unlock();
    ui.show(mode);
    if(mode==='play') {
      renderer.domElement.focus({preventScroll:true});
      player.syncCamera(settings);
      ctx.air.unlockAudio?.();
      input.updateLookLabel();
      input.requestLock();
      ctx.profile.resetSample();
      ui.updateTargets();
      ui.showGuide(guide.step());
    } else if(mode==='title') {
      encounter.cancel();
      ctx.profile.project();
      ctx.air.suspendAudio?.();
    } else if (mode==='journal')map.open();
    else if(mode==='photo'){
      renderer.domElement.focus({preventScroll:true});
      player.syncCamera(settings);
    } else if(mode==='pause')ctx.air.suspendAudio?.();
    invalidate();forceDraw=true;
  }

  function action(id) {
    const mode=ctx.mode;
    if(id==='back'){
      if(mode==='settings'||mode==='help')changeMode(backTo);
      else if(mode==='pause'||mode==='clue'||mode==='finale')changeMode('play');
      else if(mode==='confirm')changeMode('title');
      else if(mode==='journal')map.close();
      else if(mode==='photo')changeMode(photoReturn);
      return;
    }
    if(id==='preferences'){
      archive.writeSettings(settings);
      ctx.profile.apply();
      return;
    }
    if(id==='defaults'){
      Object.assign(settings,defaults);
      archive.writeSettings(settings);
      ctx.profile.apply();
      return;
    }
    if(id==='settings'||id==='help'){
      backTo=mode;changeMode(id);return;
    }
    if(id==='start'||id==='new'){begin(id==='new');return;}
    if(id==='confirm'){changeMode('confirm');return;}
    if(id==='resume'){changeMode('play');return;}
    if(id==='pause'&&mode==='play'){changeMode('pause');return;}
    if(id==='title') {
      save();running=false;setLamp(false);changeMode('title');return;
    }
    if(id==='journal'){
      if(mode==='journal'){map.close();return;}
      if(!running)return;
      journalReturn=mode==='pause'?'pause':'play';
      changeMode('journal');return;
    }
    if(id==='photo'){
      if(!running)return;
      photoReturn=mode==='pause'?'pause':'play';
      changeMode('photo');return;
    }
    if(id==='capture'&&mode==='photo'){ui.shutter.take();return;}
    if(mode!=='play')return;
    if(id==='stopGuide'){guide.clear();ui.showGuide(null);save();return;}
    if(id==='flashlight') {
      setLamp(!ctx.flashlight.visible);
      sound('toggle');return;
    }
    if(id==='crouch') {
      player.crouched=!player.crouched;
      $('crouch').setAttribute('aria-pressed',String(player.crouched));
      return;
    }
    if(id==='interact'){
      ui.updateTargets();
      const item=ctx.hoverItem;
      if(item && canInspect(player,item,ctx)){
        if(item.id==='giraffe')encounter.start(item);
        item.action?.();
      }
    }
  }

  function updateWorld(dt) {
    ctx.elapsed+=dt;
    for(const fn of ctx.updates)fn(dt,ctx.elapsed,ctx);
    encounter.update(dt);
  }
  function draw(dt) {
    const moving=ctx.mode==='title'||ctx.mode==='play'||ctx.mode==='finale';
    if(ctx.mode==='title') {
      titlePose(camera,firstView(),ctx.elapsed,settings.motion);
      updateWorld(dt);
    } else if(ctx.mode==='play') {
      const travel=player.update(dt,input.sample(),settings,sound);
      ctx.time+=dt;
      ctx.distance+=travel;
      if(ctx.time-lastSave>=5)save();
      updateWorld(dt);
      if(ctx.mode==='play'){ui.updateTargets();ui.showGuide(guide.step());}
    } else if(ctx.mode==='photo') {
      const state=input.sample();
      if(state.turn||state.tilt)player.aim(state.turn*dt,state.tilt*dt);
      player.syncCamera(settings);
    } else if(ctx.mode==='finale') {
      updateWorld(dt);
    } else if(ctx.mode==='clue') {
      pickup.update(dt);
    }
    prepareView(ctx,moving?dt:0);
    ctx.lens.render();
  }
  function frame(now){
    if(document.hidden||graphics?.paused){pacer.reset();requestAnimationFrame(frame);return;}
    input.pollGamepad(now);
    const mode=ctx.mode;
    const ticking=mode==='play'||(mode==='photo'&&input.photoTurning())||mode==='finale'||mode==='title'||
      (mode==='clue'&&pickup.active);
    if(!ticking&&!dirty){pacer.reset();requestAnimationFrame(frame);return;}
    const ms=pacer.step(now,frameLimit(ctx),forceDraw||!ticking);
    if(ms>0){
      const dt=forceDraw ? .001 : Math.min(.22,ms/1000);
      if(!forceDraw&&mode==='play')ctx.profile.sample(ms,now);
      dirty=false;forceDraw=false;
      try{draw(dt);}catch(error){
        // A driver may throw one frame before the browser raises the
        // context-lost event. Do not let that frame kill the update loop.
        if(!renderer.getContext?.()?.isContextLost?.()){
          try {save();}catch{}
          running=false;
          ctx.mode='error';
          input.reset();
          ctx.air.suspendAudio?.();
          fatal(error);return;
        }
      }
    }
    requestAnimationFrame(frame);
  }
  window.addEventListener('pagehide',save);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      save();
      input.reset();
      if(ctx.mode==='play')changeMode('pause');
      ctx.air.suspendAudio?.();
    }else{
      pacer.reset();ctx.profile.resetSample();invalidate();
    }
  });
  if(graphics?.paused)await graphics.ready();
  changeMode('title');
  draw(.001);
  progress(100,'Район готов');
  root.dataset.ready='true';
  await present();
  $('loader').hidden=true;
  $('title-actions').hidden=false;
  root.dataset.loading='false';
  // Release the compressed initial view once the live frame fades in;
  // turning the phone later should not fetch the other loading image.
  setTimeout(()=>$('dawn')?.remove(),1050);
  if(missing.length)ui.notify(assets.timedOut&&missing.length===1&&!ctx.software?
    'Некоторые детали ещё загружаются. Играть уже можно.':
    'Часть деталей показана упрощённо. Чтобы повторить загрузку, обновите страницу.',6500);
  pacer.reset();
  requestAnimationFrame(frame);
  return {ctx,teleport,changeMode};
}
