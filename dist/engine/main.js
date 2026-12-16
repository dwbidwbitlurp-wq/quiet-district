// Keep the recovery screen independent of the scene's import graph.
// A missing game module should produce a useful retry, not a 0% loader.
const $ = id => document.getElementById(id);
let dialogs=null,recovery=null;
function fatal(error) {
  console.error(error);
  for(const dialog of document.querySelectorAll('dialog[open]'))dialogs?.hideModal(dialog);
  for(const id of ['title','utilities','pause','settings','confirm','hud','clue','photo','help','finale']) $(id).hidden=true;
  if(document.pointerLockElement)document.exitPointerLock();
  document.documentElement.dataset.mode='error';
  document.documentElement.dataset.loading='false';
  $('error').hidden=false;
  $('error-text').textContent=location.protocol==='file:'?
    'Откройте игру по ссылке или через локальный веб-сервер. Браузер не загружает игровые модули из папки напрямую.':
    'Не загрузилась часть игрового мира. Проверьте соединение и перезагрузите страницу.';
  $('retry').onclick=()=>location.reload();
  $('retry-safe').hidden=!recovery||document.documentElement.dataset.renderer!=='webgl';
  $('retry-safe').onclick=()=>recovery?.retryInCanvas();
  $('retry').focus({preventScroll:true});
}
Promise.all([import('./game.js'),import('./modal.js'),import('./recovery.js')])
  .then(([game,modal,safe])=>{
    dialogs=modal;recovery=safe;
    return game.boot({fatal});
  })
  .catch(fatal);
