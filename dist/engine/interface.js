import {liftPrompt} from './framing.js';
import {printRoom} from './prints.js';
import {canInspect,hasSight} from './physics.js';
import {countClues,complete,objective,areaAt} from './story.js';
import {drawSketch} from './sketch.js';

const $ = id => document.getElementById(id);
const $$ = selector => [...document.querySelectorAll(selector)];
const fieldName = input => input.dataset.pref || input.id;

function setRange(input){
  input.style.setProperty('--value', (100*(input.valueAsNumber-Number(input.min))/(Number(input.max)-Number(input.min)))+'%');
  const output = document.querySelector('output[for="'+input.id+'"]');
  if(output){
    output.value=input.value+(input.dataset.unit||'');
    output.setAttribute('aria-label',input.getAttribute('aria-label')||input.id);
    input.setAttribute('aria-valuetext',output.value);
  }
}
function icon(button,name,title) {
  button.title=title;button.setAttribute('aria-label',title);
  button.querySelector('use').setAttribute('href','#i-'+name);
}

export function buildInterface(ctx, action) {
  const {camera,settings,air,archive} = ctx;
  const screens = ['title','pause','settings','help','hud','clue','finale','photo','confirm','error'];
  const inputs = $$('#settings input');
  let toastTimer, areaTimer, helpTimer, mapTipTimer, lastArea='', previousMaster=70;
  let lastHover, displayedQuality = '', raised=false;
  let currentTab = 'video';
  const projected = new ctx.THREE.Vector3();
  function notify(message, duration = 3150) {
    if (!message) return;
    clearTimeout(toastTimer);
    $('toast').textContent=message;
    $('toast').hidden=false;
    toastTimer=setTimeout(()=>{$('toast').hidden=true;},duration);
  }
  ctx.notify=notify;

  function applyVolume() {
    air?.setVolume?.(settings.master/100, settings.ambience/100, settings.effects/100);
    const muted=settings.master===0;
    icon($('sound'), muted?'muted':'sound', muted?'Включить звук':'Отключить звук');
    $('sound').setAttribute('aria-pressed',String(muted));
  }

  function movementTip(){
    $('touch-tip').textContent=settings.steering?'Стик: вперёд и назад для ходьбы, в стороны для поворота':
      settings.rightStick?'Справа ходите, слева осматривайтесь':'Слева ходите, справа осматривайтесь';
  }
  function showSettings() {
    for(const input of inputs){
      const value=settings[fieldName(input)];
      if(input.type==='range'){
        input.value=value;setRange(input);
      } else input.checked=!!value;
    }
    for(const button of $$('[data-quality]'))button.setAttribute('aria-pressed',String(button.dataset.quality===settings.quality));
    const right=settings.rightStick;
    document.documentElement.dataset.stick=right?'right':'left';
    document.documentElement.dataset.steering=String(settings.steering);
    $('stick-name').textContent=right?'Правый стик':'Левый стик';
    $('look-side').textContent=settings.steering?'Поворот стиком':right?'Проведите слева':'Проведите справа';
    document.documentElement.dataset.hints=String(settings.hints);
    movementTip();
    $('follow').disabled=!settings.motion;
    $('follow').parentElement.hidden=!settings.motion;
    const cpuGrade=ctx.software&&ctx.renderer.colorGrading;
    $('lens-label').textContent=cpuGrade?'Цветокоррекция':'Киносвет и цветокоррекция';
    $('lens-control').hidden=!cpuGrade&&(!ctx.lens.supported||settings.quality==='low');
    $('battery').parentElement.hidden=ctx.software;
    if(displayedQuality!==settings.quality) {
      displayedQuality=settings.quality;
      $('quality-label').textContent=ctx.software?
        'Качество графики · Canvas 2D':'Качество графики · WebGL 2';
      const hints=ctx.software?{
        low:'Невысокое разрешение для плавного движения.',
        medium:'Средняя детализация и чёткость.',
        high:'Высокая чёткость в запасном режиме. Некоторые эффекты WebGL 2 недоступны.'
      }:{
        low:'Меньше растительности, без динамических теней. Для слабых устройств.',
        medium:'Мягкие тени и средняя дальность мелких деталей.',
        high:'Чёткие тени, густая трава и дальняя прорисовка.'
      };
      $('quality-hint').textContent=hints[settings.quality];
    }
    applyVolume();
  }

  function selectTab(id) {
    currentTab=id;
    for(const b of $$('[data-tab]')) {
      const match=b.dataset.tab===currentTab;
      b.setAttribute('aria-selected',String(match));
      b.tabIndex = match?0:-1;
      $(b.dataset.tab).hidden=!match;
    }
    $('settings').querySelector('.scroller').scrollTop=0;
  }
  function updateSave() {
    const save=archive.readSave();
    $('start').textContent=save?'Продолжить':'Начать игру';
    $('restart').hidden=!save;
    $('save-status').hidden=!save;
    if(save) {
      const count=countClues(new Set(save.found));
      $('save-status').textContent=areaAt(save.position.x,save.position.z)+' · '+count+' из 3';
    }
    $('pause-save').textContent = archive.conflict?'Другая вкладка продолжила игру. Здесь прогресс доступен до перезагрузки.':
      archive.persistent?'Прогресс сохранён в этом браузере':'Прогресс доступен до перезагрузки вкладки';
  }
  function intro() {
    clearTimeout(helpTimer);clearTimeout(mapTipTimer);
    if(!settings.hints || ctx.hoverItem || ctx.activeGuide)return;
    movementTip();
    $('intro-help').hidden=false;
    if(ctx.time<2&&!ctx.found.size){
      mapTipTimer=setTimeout(()=>{
        if(ctx.mode==='play'&&!$('intro-help').hidden&&!ctx.activeGuide)
          $('touch-tip').textContent='Нажмите на цель вверху слева, чтобы открыть карту';
      },4100);
    }
    helpTimer=setTimeout(()=>{$('intro-help').hidden=true;},8200);
  }
  function refreshGoal(){
    $('objective').textContent=objective(ctx.found);
    $('goal-progress').textContent=complete(ctx.found)?'':' '+countClues(ctx.found)+'/3';
    $('goal-progress').hidden=complete(ctx.found);
    $('hud-journal').setAttribute('aria-description', objective(ctx.found)+'. Находок: '+countClues(ctx.found)+' из 3.');
  }
  let previousGuide='',previousMeters=-1,previousAngle=Infinity,previousHint='';
  function showGuide(data){
    if(!data){
      if(previousGuide){
        $('hud-route').hidden=true;
        const hint=$('route-hint');
        if(hint){hint.textContent='';hint.hidden=true;}
        previousGuide='';previousMeters=-1;previousAngle=Infinity;previousHint='';
      }
      return;
    }
    if(previousGuide!==data.id){
      $('intro-help').hidden=true;
      $('route-label').textContent=data.title;
      $('hud-route').hidden=false;
      previousGuide=data.id;
    }
    if(previousMeters!==data.meters){
      $('route-distance').textContent=data.meters>0?data.meters+' м':'Рядом';
      previousMeters=data.meters;
    }
    const hint=data.look?'Повернитесь к цели':data.turn&&data.turn<=9?'Поворот через '+data.turn+' м':'';
    if(previousHint!==hint){
      const el=$('route-hint');
      if(el){el.textContent=hint;el.hidden=!hint;}
      previousHint=hint;
    }
    if(Math.abs(data.angle-previousAngle)>.006){
      $('route-direction').style.transform='rotate('+data.angle+'rad)';
      previousAngle=data.angle;
    }
  }
  function showClue(clue){
    $('clue-name').textContent=clue.name;
    $('clue-story').textContent=clue.description;
    $('clue-footnote').textContent=clue.note || '';
    $('clue-counter').textContent=clue.heading||('Находка '+countClues(ctx.found)+' из '+ctx.clues.length);
    $('clue-sketch').innerHTML=drawSketch(clue.id);
  }
  function show(mode) {
    document.documentElement.dataset.mode=mode;
    for(const id of screens)$(id).hidden=(id!==(mode==='play'?'hud':mode));
    $('utilities').hidden=!(mode==='title'||mode==='pause');
    if(mode!=='play') {
      clearTimeout(helpTimer);clearTimeout(mapTipTimer);
      $('intro-help').hidden=true;
      $('district').classList.remove('visible');
      $('toast').hidden=true;
      $('interact').hidden=true;
      $('marker').hidden=true;
      ctx.hoverItem=null;lastHover=null;
    }
    if(mode==='title'||mode==='pause')updateSave();
    if(mode==='pause')$('pause-area').textContent=areaAt(ctx.player.x,ctx.player.z);
    if(mode==='settings') {showSettings();selectTab(currentTab);}
    if(mode==='help')$('help').querySelector('.scroller').scrollTop=0;
    if(mode==='play'||mode==='finale')refreshGoal();
    if(mode==='photo'){
      $('photo-fov').value=Math.round(camera.fov);
      $('photo-light').value=settings.exposure;
      setRange($('photo-fov'));setRange($('photo-light'));
      $('photo').dataset.grid='false';
      $('toggle-grid').setAttribute('aria-pressed','false');
    }
    const modalDest={confirm:'decline',clue:'close-clue',finale:'roam',error:'retry'}[mode];
    if(modalDest)$(modalDest).focus({preventScroll:true});
  }
  function updateArea(p) {
    const area=areaAt(p.x,p.z);
    if(lastArea===area)return;
    lastArea=area;
    if(!settings.hints)return;
    clearTimeout(areaTimer);
    $('district').textContent=area;
    $('district').classList.add('visible');
    areaTimer=setTimeout(()=>$('district').classList.remove('visible'),2450);
  }
  function updateTargets() {
    const p=ctx.player;
    let active=null,best=Infinity,focus=null,focusScore=Infinity;
    for(const item of ctx.interactables){
      if(item.enabled===false || (item.id!=='giraffe' && ctx.found.has(item.id)))continue;
      if(typeof item.available==='function' && !item.available())continue;
      const dx=item.x-p.x,dz=item.z-p.z,dist=Math.hypot(dx,dz);
      if(dist>Math.max(14,item.radius||0))continue;
      const a=(-Math.sin(p.yaw)*dx-Math.cos(p.yaw)*dz)/(dist || 1);
      const score=dist*(1.15-.4*a);
      if(score<best && canInspect(p,item,ctx)) {best=score;active=item;}
      if(settings.hints && !item.read && (!item.optional||dist<=(item.hintRange??5)) && score<focusScore && a>(item.hintCos??.30) &&
         (item.id!=='giraffe' || complete(ctx.found)) &&
         !ctx.found.has(item.id) && dist<=10.5) {
        const trim=item.sightTrim ?? (item.id==='giraffe'?1.35:.78);
        const t=Math.max(0,1-trim/(dist||1));
        if(t===0||hasSight(p.x,p.z,p.x+dx*t,p.z+dz*t,ctx)){
          focusScore=score;focus=item;
        }
      }
    }
    ctx.hoverItem=active;
    if(active!==lastHover){
      $('interact').hidden=!active;
      if(active){
        $('interact').querySelector('span').textContent=active.label || 'Осмотреть';
        $('intro-help').hidden=true;
      }
      lastHover=active;
    }
    const button=$('interact');
    if(active && active.id!=='giraffe' && innerHeight>innerWidth &&
       document.documentElement.dataset.touch==='true'){
      projected.set(active.x,active.y??1.15,active.z).project(camera);
      const next=liftPrompt(projected,innerWidth,innerHeight,raised);
      if(next!==raised&&!button.matches(':active')){
        raised=next;
        button.dataset.above=String(raised);
      }
    } else if(raised) {
      raised=false;
      button.dataset.above='false';
    }
    const marker=$('marker');
    let display=false;
    if(focus){
      projected.set(focus.x,(focus.y ?? 1.15)+(focus.markerOffset??.25),focus.z).project(camera);
      if(projected.z<1 && projected.z>-1 && Math.abs(projected.x)<.985 && Math.abs(projected.y)<.96){
        const x=(projected.x+1)*50,y=(1-projected.y)*50;
        const left=x.toFixed(3)+'%',top=y.toFixed(3)+'%',kind=focus.optional?'study':'clue';
        if(marker.style.left!==left)marker.style.left=left;
        if(marker.style.top!==top)marker.style.top=top;
        if(marker.dataset.kind!==kind)marker.dataset.kind=kind;
        display=true;
      }
    }
    if(marker.hidden===display)marker.hidden=!display;
    const reticle=$('reticle'),hide=display && Math.hypot(projected.x,projected.y)<.06;
    if(reticle.hidden!==hide)reticle.hidden=hide;
    updateArea(p);
  }
  function setPhoto(){
    const fov=$('photo-fov'),light=$('photo-light');
    setRange(fov);setRange(light);
    camera.fov=fov.valueAsNumber;camera.updateProjectionMatrix();
    ctx.renderer.toneMappingExposure=ctx.baseExposure*light.valueAsNumber/100;
    ctx.invalidate();
  }

  const shutter=printRoom(ctx);
  $('start').addEventListener('click',()=>action('start'));
  $('accept').addEventListener('click',()=>action('new'));
  $('restart').addEventListener('click',()=>action('confirm'));
  $('decline').addEventListener('click',()=>action('back'));
  $('resume').addEventListener('click',()=>action('resume'));
  $('exit-game').addEventListener('click',()=>action('title'));
  $('close-clue').addEventListener('click',()=>action('back'));
  $('roam').addEventListener('click',()=>action('resume'));
  $('hud-pause').addEventListener('click',()=>action('pause'));
  $('route-cancel').addEventListener('click',()=>action('stopGuide'));
  $('light').addEventListener('click',()=>action('flashlight'));
  $('interact').addEventListener('click',()=>action('interact'));
  $('reset-settings').addEventListener('click',()=>{action('defaults');showSettings();});
  $('test-audio').addEventListener('click',()=>{
    if(!settings.master || !settings.effects) {notify('Увеличьте общую громкость и громкость действий.');return;}
    air?.unlockAudio?.();
    air?.playSound?.('clue');
  });
  $('sound').addEventListener('click',()=>{
    if(settings.master>0){previousMaster=settings.master;settings.master=0;}
    else {settings.master=previousMaster;air?.unlockAudio?.();}
    applyVolume();archive.writeSettings(settings);
  });
  const fullscreen=$('fullscreen');
  if(!document.fullscreenEnabled || !document.documentElement.requestFullscreen)fullscreen.hidden=true;
  fullscreen.addEventListener('click',async()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{notify('В этом окне недоступен полноэкранный режим.');}
  });
  document.addEventListener('fullscreenchange',()=>{
    const active=!!document.fullscreenElement;
    icon(fullscreen,active?'window':'full',active?'Выйти из полноэкранного режима':'На весь экран');
    ctx.profile.fit();
  });
  for (const button of $$('[data-open]')) button.addEventListener('click',()=>action(button.dataset.open));
  for (const button of $$('[data-back]')) button.addEventListener('click',()=>action('back'));
  const tabLayout=matchMedia('(min-width:500px) and (max-height:490px) and (orientation:landscape)');
  const orientTabs=()=>$('settings').querySelector('.tabs').setAttribute('aria-orientation',tabLayout.matches?'vertical':'horizontal');
  tabLayout.addEventListener?.('change',orientTabs);
  orientTabs();
  for (const button of $$('[data-tab]')) {
    button.addEventListener('click',()=>selectTab(button.dataset.tab));
    button.addEventListener('keydown',e=>{
      const step=tabLayout.matches?['ArrowUp','ArrowDown']:['ArrowLeft','ArrowRight'];
      if(!step.includes(e.key) && e.key!=='Home' && e.key!=='End')return;
      const tabs=$$('[data-tab]');
      const next=(tabs.indexOf(button)+tabs.length+(e.key===step[1]?1:-1))%tabs.length;
      const target=tabs[e.key==='Home'?0:e.key==='End'?tabs.length-1:next];
      target.focus();selectTab(target.dataset.tab);
      e.preventDefault();
    });
  }
  for(const button of $$('[data-quality]')) button.addEventListener('click',()=>{
    settings.quality=button.dataset.quality;action('preferences');showSettings();
  });
  for (const input of inputs)input.addEventListener('input',()=>{
    const key=fieldName(input);
    settings[key]=input.type==='range'?input.valueAsNumber:input.checked;
    if(input.type==='range')setRange(input);
    if(['motion','rightStick','steering','hints'].includes(key))showSettings();
    if(['master','ambience','effects'].includes(key)){
      applyVolume();
      air?.unlockAudio?.();
    }
    action('preferences');
  });
  $('photo-fov').addEventListener('input',setPhoto);
  $('photo-light').addEventListener('input',setPhoto);
  $('end-photo').addEventListener('click',()=>action('back'));
  $('toggle-grid').addEventListener('click',()=>{
    const value=$('photo').dataset.grid!=='true';
    $('photo').dataset.grid=String(value);
    $('toggle-grid').setAttribute('aria-pressed',String(value));
  });
  $('capture').addEventListener('click',()=>action('capture'));
  showSettings();refreshGoal();updateSave();
  return {show,refreshGoal,showGuide,showClue,shutter,notify,updateTargets,updateSave,intro,applyVolume,showSettings};
}
