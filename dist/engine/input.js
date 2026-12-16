import {clamp} from './physics.js';
import {createGamepad} from './gamepad.js';
const $ = id => document.getElementById(id);
const MOVEMENT = new Set([
  'KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
  'PageUp','PageDown','ShiftLeft','ShiftRight'
]);
const ACTIONS = {
  KeyM:'journal', KeyE:'interact', KeyF:'flashlight', KeyP:'photo', KeyC:'crouch',
  Escape:'pause', KeyJ:'journal', KeyX:'stopGuide'
};
const isMouse = e => e.pointerType === 'mouse';
const activeMode = mode => mode === 'play' || mode === 'photo';

/** Optional one-thumb driving. A small angular deadzone lets a player push
 * straight ahead on a bus or in portrait without slowly veering off course. */
export function steer(x){
  const u=clamp((Math.abs(x)-.105)/.895,0,1);
  return -Math.sign(x)*Math.pow(u,1.30)*1.28;
}

/** One input source feeds the controller, whether the mouse can be captured,
 * the game is embedded in an iframe, or the player uses two touches at once.
 */
export function bindInput(ctx, action) {
  const view = ctx.renderer.domElement;
  const keys = new Set(), pad = $('joystick'), thumb = $('stick-thumb');
  const stickController=createGamepad(()=>globalThis.navigator?.getGamepads?.());
  let drag = null, stickID = null, baseX = 0, baseY = 0, range = 1;
  let sx = 0, sy = 0, runToggle = false, didLock = false;
  let ignoreEscapeUntil = 0, requestedLock = 0, pending = false;
  const locked = () => document.pointerLockElement === view;
  const isTouch = () => document.documentElement.dataset.touch === 'true';
  const actionMode = () => activeMode(ctx.mode);
  const look = (x, y, touch = false) => {
    // Limit a browser's occasional first-event pointer warp after capture.
    if (!Number.isFinite(x+y) || Math.abs(x) > 1024 || Math.abs(y) > 1024) return;
    const gain = (ctx.settings.sensitivity / 100) * (touch ? 2.4 / Math.max(360, Math.min(innerWidth,innerHeight)) : 0.00222);
    const lens = ctx.mode === 'photo' ? Math.min(1, ctx.camera.fov / 63) : 1;
    ctx.player.aim(-x * gain * lens, y * gain * lens * (ctx.settings.invertY ? 1 : -1));
    ctx.invalidate();
  };
  const clearStick = () => {
    if (stickID !== null && pad.hasPointerCapture?.(stickID)) pad.releasePointerCapture(stickID);
    stickID = null;
    sx = sy = 0;
    thumb.style.transform = 'none';
  };
  function reset() {
    keys.clear();
    stickController.reset();
    if (drag && view.hasPointerCapture?.(drag.id)) view.releasePointerCapture(drag.id);
    drag = null;
    clearStick();
    runToggle = false;
    $('run').setAttribute('aria-pressed','false');
    ctx.player.stop();
  }
  function updateLookLabel() {
    document.documentElement.dataset.lock=String(locked());
    $('look-text').textContent = locked() ? 'Мышь · Обзор' : 'Зажмите мышь для обзора';
  }
  function fallback() {
    pending = false;
    updateLookLabel();
  }
  function requestLock() {
    if (!actionMode() || ctx.mode === 'photo' || !ctx.settings.lock || isTouch() || locked() || !view.requestPointerLock || pending) return;
    requestedLock = performance.now();
    pending = true;
    try {
      const result = view.requestPointerLock();
      if (result?.catch) result.catch(fallback);
      setTimeout(() => {
        if (pending && performance.now() - requestedLock > 700) fallback();
      }, 800);
    } catch { fallback(); }
  }
  function unlock() {
    didLock = false;
    pending = false;
    if (locked()) try { document.exitPointerLock(); } catch {}
  }
  function keydown(e) {
    if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
    if (e.target.closest?.('#graphics-pause')) return;
    const code = e.code || e.key;
    if (code === 'Escape' && performance.now() < ignoreEscapeUntil) {
      e.preventDefault(); return;
    }
    const play = ctx.mode === 'play';
    if (!play) {
      if (ctx.mode === 'journal') {
        if ((code === 'KeyM' || code === 'KeyJ') && !e.repeat) { e.preventDefault(); action('journal'); }
        return;
      }
      if (ctx.mode === 'photo') {
        if (e.target.closest?.('#print-sheet,#album-sheet')) return;
        if (code === 'Escape' || code === 'KeyP') {
          if (!e.repeat) action('back');
          e.preventDefault();return;
        }
        if (e.target.closest?.('input,button') && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','Enter'].includes(code)) return;
        if (MOVEMENT.has(code)) { keys.add(code); e.preventDefault(); }
        return;
      }
      if (code === 'Escape' && ctx.mode !== 'title') {
        if (!e.repeat) action('back');
        e.preventDefault(); return;
      }
      if (ctx.mode === 'clue' && (code === 'KeyE' || code === 'KeyM') && !e.repeat) {
        action(code === 'KeyE' ? 'back' : 'journal'); e.preventDefault(); return;
      }
      if (ctx.mode === 'pause' && (code === 'KeyM' || code === 'KeyP') && !e.repeat) {
        action(code === 'KeyM' ? 'journal':'photo'); e.preventDefault(); return;
      }
      if (ctx.mode === 'title' || ctx.mode === 'pause') {
        const nav = ctx.mode === 'title' ? $('title-actions') : $('pause');
        if (nav.hidden) return;
        const buttons = [...nav.querySelectorAll('button:not([hidden]):not(:disabled)')];
        if (!buttons.length) return;
        const active = buttons.indexOf(document.activeElement);
        if (code === 'ArrowDown' || code === 'ArrowUp') {
          const index = active < 0 ? 0 : (active + (code === 'ArrowDown'?1:-1) + buttons.length) % buttons.length;
          buttons[index].focus();e.preventDefault();
        }
        if (code === 'Enter' && active < 0 && !e.target.closest?.('button') && !e.repeat) {
          e.preventDefault();buttons[0].click();
        }
      }
      return;
    }
    if (MOVEMENT.has(code)) {
      keys.add(code); e.preventDefault(); return;
    }
    if (ACTIONS[code]) {
      e.preventDefault();
      if (!e.repeat) action(ACTIONS[code]);
      return;
    }
    if (code === 'Space') {
      if(e.target.closest?.('button'))return;
      e.preventDefault();
      if (!e.repeat) action('interact');
    }
  }
  document.addEventListener('keydown',keydown);
  document.addEventListener('keyup', e => keys.delete(e.code || e.key));
  document.addEventListener('pointerlockchange', () => {
    pending = false;
    if (locked()) {
      if (ctx.mode !== 'play') { unlock(); return; }
      didLock = true;
      drag = null;
    } else if (didLock && ctx.mode === 'play') {
      didLock = false;
      ignoreEscapeUntil = performance.now() + 180;
      action('pause');
    }
    updateLookLabel();
  });
  document.addEventListener('pointerlockerror',fallback);
  document.addEventListener('mousemove', e => {
    if (locked() && ctx.mode === 'play') look(e.movementX, e.movementY);
  });
  // A phone can rotate while a finger is still captured. The old stick
  // center and drag coordinates are then invalid, even without cancellation.
  if(globalThis.screen?.orientation?.addEventListener)screen.orientation.addEventListener('change',reset);
  else window.addEventListener('orientationchange',reset);
  window.addEventListener('gamepadconnected',stickController.reconnect);
  window.addEventListener('gamepaddisconnected',stickController.reconnect);
  window.addEventListener('blur', () => {
    reset();
    if (ctx.mode === 'play') action('pause');
  });
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      document.documentElement.dataset.touch = 'true';
      ctx.mobile=true;
      if (locked()) unlock();
    }
  }, {capture:true, passive:true});
  view.addEventListener('contextmenu', e => e.preventDefault());
  view.addEventListener('pointerdown', e => {
    if (!actionMode() || drag || e.button !== 0) return;
    if (locked()) {
      if (ctx.mode === 'play') action('interact');
      return;
    }
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, moved:0};
    try { view.setPointerCapture(e.pointerId); } catch {}
    e.preventDefault();
    view.focus({preventScroll:true});
  });
  view.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId || !actionMode() || locked()) return;
    const x = e.clientX-drag.x, y = e.clientY-drag.y;
    drag.x = e.clientX;drag.y = e.clientY;
    drag.moved += Math.abs(x)+Math.abs(y);
    look(x,y,!isMouse(e));
  });
  const dragEnd = e => {
    if (drag?.id !== e.pointerId) return;
    const click = e.type === 'pointerup' && drag.moved <= 5 && ctx.mode === 'play';
    drag = null;
    if (click) {
      if (ctx.hoverItem) action('interact');
      else if (isMouse(e)) requestLock();
    }
  };
  for (const ev of ['pointerup','pointercancel','lostpointercapture']) view.addEventListener(ev,dragEnd);
  function stick(e) {
    if (e.pointerId !== stickID) return;
    const rawX = (e.clientX-baseX) / range, rawY = (baseY-e.clientY) / range;
    const r = Math.hypot(rawX,rawY), n = Math.max(1,r);
    const amount = clamp((r-.10)/.90,0,1);
    sx = r ? rawX / r * amount : 0;
    sy = r ? rawY / r * amount : 0;
    thumb.style.transform = 'translate('+(rawX/n*range)+'px,'+(-rawY/n*range)+'px)';
    e.preventDefault();
  }
  pad.addEventListener('pointerdown', e => {
    if (stickID !== null || ctx.mode !== 'play') return;
    const rect = pad.getBoundingClientRect();
    baseX = rect.x + rect.width * .5; baseY = rect.y + rect.height * .5;
    range = Math.max(24,(rect.width - thumb.offsetWidth) * .5);
    stickID = e.pointerId;
    try { pad.setPointerCapture(stickID); } catch {}
    stick(e);
  });
  pad.addEventListener('pointermove', stick);
  for (const ev of ['pointerup','pointercancel','lostpointercapture']) {
    pad.addEventListener(ev,e=>{if(e.pointerId === stickID) clearStick();});
  }
  $('run').addEventListener('click', () => {
    runToggle = !runToggle;
    if (runToggle && ctx.player.crouched) action('crouch');
    $('run').setAttribute('aria-pressed',String(runToggle));
  });
  $('crouch').addEventListener('click', () => {
    runToggle=false;$('run').setAttribute('aria-pressed','false');action('crouch');
  });
  function sample() {
    const held = key => keys.has(key) ? 1 : 0;
    const p=stickController.sample();
    return {
      right:(ctx.settings.steering?0:sx) + held('KeyD') - held('KeyA') + p.right,
      forward:sy + Math.max(held('KeyW'),held('ArrowUp')) - Math.max(held('KeyS'),held('ArrowDown')) + p.forward,
      turn:held('ArrowLeft') - held('ArrowRight') + (ctx.settings.steering?steer(sx):0) + p.turn,
      tilt:held('PageUp') - held('PageDown') + p.tilt,
      run:runToggle || keys.has('ShiftLeft') || keys.has('ShiftRight') || p.run
    };
  }
  function pollGamepad(now) {
    const intent=stickController.poll(now,ctx.mode,ctx.settings);
    if(!stickController.connected)return;
    // An open photo or graphics dialog must still own its buttons; a
    // controller press must not discard a picture or resume in the back layer.
    const printOpen=document.querySelector?.('#print-sheet[open]');
    const albumOpen=document.querySelector?.('#album-sheet[open]');
    if(printOpen||albumOpen||document.querySelector?.('#graphics-pause[open]')){
      stickController.maskMotion();
      if(intent==='back'){
        // Back always goes through that dialog's existing handler. If a
        // replace/remove prompt is displayed, dismiss only the prompt.
        if(printOpen)$($('print-prompt')?.hidden?'print-back':'print-keep')?.click();
        else if(albumOpen)$('album-close')?.click();
      }
      return;
    }
    if(!intent)return;
    if(intent==='menuUp'||intent==='menuDown'){
      const key=intent==='menuUp'?'ArrowUp':'ArrowDown';
      const target=document.activeElement||document;
      target.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key,code:key}));
    }else if(intent==='menuChoose'){
      if(ctx.mode==='finale')$('roam')?.click();
      else if(document.activeElement?.matches?.('button:not(:disabled)'))document.activeElement.click();
      else if(ctx.mode==='pause')$('resume')?.click();
      else if(ctx.mode==='title'&&!$('title-actions').hidden)$('start')?.click();
    }else if(intent==='mapGuide'){
      document.querySelector?.('.qd-journal[open] .qd-guide:not([hidden])')?.click();
    }else action(intent);
  }
  const photoTurning=()=>keys.has('ArrowLeft')||keys.has('ArrowRight')||keys.has('PageUp')||keys.has('PageDown')
    ||!!(stickController.sample().turn||stickController.sample().tilt);
  return {sample,reset,requestLock,unlock,locked,updateLookLabel,photoTurning,pollGamepad};
}
