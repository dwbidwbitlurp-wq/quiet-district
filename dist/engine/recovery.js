import {showModal,hideModal} from './modal.js';
/*
 * A lost GPU context is often temporary (for example after switching apps).
 * Keep the real scene alive while the browser is recovering. If it never
 * comes back, the player can choose the canvas renderer for the next load.
 * Never switch without consent, or persist the change in quality settings.
 */
const key='quiet-district:software-once';
const fragment='#quiet-canvas';

export function retryInCanvas(win=window) {
  let recorded=false;
  try {
    win.sessionStorage.setItem(key,'1');
    recorded=win.sessionStorage.getItem(key)==='1';
  }catch{}
  // A restricted frame can have neither local nor session storage. The
  // fallback fragment is local to the same document, not sent to the server.
  if(!recorded)win.location.hash=fragment;
  win.location.reload();
}

export function wantsCanvas(win=window) {
  let requested=false;
  try {
    requested=win.sessionStorage.getItem(key)==='1';
    if(requested)win.sessionStorage.removeItem(key);
  }catch{}
  if(win.location.hash===fragment){
    requested=true;
    try{win.history.replaceState(win.history.state,'',win.location.pathname+win.location.search);}catch{}
  }
  return requested;
}

export function watchGraphics(canvas,{onPause,onRestore,saveStatus=()=>"disk"},doc=document,timers=window) {
  const panel=doc.getElementById('graphics-pause');
  const message=doc.getElementById('graphics-message');
  const options=doc.getElementById('graphics-options');
  const retry=doc.getElementById('retry-graphics');
  const safe=doc.getElementById('canvas-graphics');
  let slow=null,waiting=null,resume;
  function choices() {
    options.hidden=false;
    const notice={
      disk:' После перезагрузки нажмите «Продолжить».',
      memory:' В этом браузере при перезагрузке текущая прогулка пропадёт.'
    }[saveStatus()]||'';
    message.textContent='Дождитесь восстановления или откройте игру без 3D-ускорения.'+notice;
    safe.focus({preventScroll:true});
  }
  function interrupted(event) {
    event.preventDefault();
    if(waiting)return;
    waiting=new Promise(resolve=>{resume=resolve;});
    onPause();
    options.hidden=true;
    message.textContent='Браузер восстанавливает изображение. Игра приостановлена.';
    showModal(panel);
    slow=timers.setTimeout(choices,4200);
  }
  function restored() {
    if(!waiting)return;
    timers.clearTimeout(slow);
    try{onRestore();}
    catch(error){
      console.warn('Не восстановилась графика:',error);
      choices();
      return;
    }
    waiting=null;
    resume();
    hideModal(panel);
  }
  panel.addEventListener('cancel',e=>e.preventDefault());
  retry.addEventListener('click',()=>timers.location.reload());
  safe.addEventListener('click',()=>retryInCanvas(timers));
  canvas.addEventListener('webglcontextlost',interrupted);
  canvas.addEventListener('webglcontextrestored',restored);
  return {
    get paused(){return !!waiting;},
    ready(){return waiting||Promise.resolve();}
  };
}
