import {showModal,hideModal} from './modal.js';
import {PAGES,createAlbum,photoPage,shotName} from './album.js';
import {capturePhoto,releaseStill} from './graphics.js';
import {contactMark} from './contactMarks.js';

const $=id=>document.getElementById(id);
const isOpen=el=>el.hasAttribute('open');
const focus=el=>el?.focus({preventScroll:true});
const button=(text,css)=>{const b=document.createElement('button');b.type='button';b.className=css;b.textContent=text;return b;};
const tag=(name,text,css)=>{const el=document.createElement(name);el.className=css;el.textContent=text;return el;};

// The canvas is copied immediately but a browser can deliver its JPEG much
// later. Leaving the camera or losing WebGL invalidates that exact shot. A
// stale encoder must never open a dialog or unlock a new shot in progress.
export function createShutter(ctx,controls,show,expose=capturePhoto) {
  let revision=0,busy=false,active=null;
  function setBusy(v){
    busy=v;
    for(const button of controls){
      button.disabled=v;
      const label=button.querySelector?.('[data-shutter-label]');
      if(label){
        label.textContent=v?'Готовим снимок…':'Снять';
        button.setAttribute('aria-busy',String(v));
      }
    }
  }
  function cancel(){
    revision++;
    active?.abort();active=null;
    if(busy)setBusy(false);
  }
  async function take(){
    if(busy||ctx.mode!=='photo')return;
    const token=++revision;
    const request=typeof AbortController==='function'?new AbortController():null;active=request;
    setBusy(true);
    try{
      const photograph=expose(ctx,request?.signal),page=photoPage(ctx);
      const shot=await photograph;
      if(token!==revision||ctx.mode!=='photo')return;
      active=null;
      // The modal opens synchronously; IndexedDB readiness must not block
      // the next exposure if the player immediately dismisses the modal.
      setBusy(false);
      await show(shot,page);
    }catch(error){
      if(token===revision&&ctx.mode==='photo'){
        // Keep the readable in-game error while retaining enough evidence
        // to distinguish renderer, codec and storage failures in QA.
        console.warn('Quiet District photo:',error?.name,error?.message);
        ctx.notify('Не удалось подготовить снимок. Попробуйте ещё раз.');
      }
    }finally{
      if(active===request)active=null;
      if(token===revision&&busy)setBusy(false);
    }
  }
  return {take,cancel};
}

export async function thumbnail(image,timers=globalThis,doc=document) {
  // A low-memory device may never resolve decode() or toBlob(). Saving
  // the full-resolution exposure remains possible without a thumbnail.
  let timer,canvas,expired=false;
  const timeout=new Promise(resolve=>{
    timer=timers.setTimeout(()=>{expired=true;resolve(null);},2500);
  });
  async function make(){
    if(!image.complete)await image.decode();
    if(expired)return null;
    const w=image.naturalWidth,h=image.naturalHeight;
    if(!w||!h)return null;
    const c=canvas=doc.createElement('canvas');
    const k=Math.min(1,360/Math.max(w,h));
    c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
    const paint=c.getContext('2d',{alpha:false});
    if(!paint||paint.isContextLost?.())return null;
    paint.imageSmoothingEnabled=true;paint.imageSmoothingQuality='high';
    paint.drawImage(image,0,0,c.width,c.height);
    if(paint.isContextLost?.())return null;
    return new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.81));
  }
  try{return await Promise.race([make(),timeout]);}
  catch{return null;}
  finally{timers.clearTimeout(timer);releaseStill(canvas);}
}

export function printRoom(ctx) {
  const album=createAlbum();
  const gallery=$('album-sheet'),grid=$('album-grid'),advice=$('album-advice');
  const print=$('print-sheet'),save=$('print-save'),image=$('print-image');
  const change=$('print-album'),back=$('print-back'),message=$('print-message');
  const prompt=$('print-prompt'),actions=$('print-actions');
  let current=null,thumbURLs=[],gridRefresh=0;
  const touch=()=>document.documentElement.dataset.touch==='true';
  const pageName=page=>page.id==='meadow'&&(ctx.found.has('giraffe')||album.get(page.id))?'Жираф на поляне':page.name;
  function showMessage(text) {
    message.textContent=text;
    message.hidden=!text;
  }
  function releaseGrid(){
    grid.replaceChildren();
    for(const url of thumbURLs)URL.revokeObjectURL(url);
    thumbURLs=[];
  }
  function folderStatus(){
    $('album-count').textContent=album.size+' / '+PAGES.length;
    $('album-storage').textContent=album.persistent?'Снимки хранятся в этом браузере.':'Снимки доступны до перезагрузки. Скачайте их в формате JPG.';
  }
  function drawAlbum(selected) {
    releaseGrid();folderStatus();
    const complete=album.size===PAGES.length;
    advice.textContent=complete?'Все шесть мест в альбоме. Выберите кадр, чтобы открыть его.':'Выберите пустое место для подсказки или снимок, чтобы увеличить его.';
    let selectedButton;
    for(const [index,page] of PAGES.entries()){
      const shot=album.get(page.id),name=pageName(page);
      const card=button('','album-card');
      card.setAttribute('aria-label',(shot?'Открыть снимок: ':'Подсказка: ')+name);
      card.dataset.page=page.id;
      const frame=tag('span','','album-frame');
      if(shot){
        const thumb=tag('img','','album-thumb');
        thumb.alt='';thumb.decoding='async';thumb.draggable=false;
        thumb.src=URL.createObjectURL(shot.thumb||shot.blob);
        thumbURLs.push(thumb.src);
        frame.append(thumb);
      }else{
        const aperture=tag('span','','album-aperture');
        aperture.setAttribute('aria-hidden','true');
        aperture.innerHTML=contactMark(page.id);
        frame.append(aperture);
      }
      card.append(frame,tag('span',String(index+1).padStart(2,'0'),'album-number'),tag('span',name,'album-caption'));
      card.addEventListener('click',()=>{
        if(shot){openPrint(shot,page,true);return;}
        for(const entry of grid.children)entry.classList.toggle('picked',entry===card);
        advice.textContent=page.hint;
        advice.scrollIntoView({block:'nearest'});
      });
      if(selected===page.id)selectedButton=card;
      grid.append(card);
    }
    if(selectedButton)focus(selectedButton);
  }
  async function showAlbum(selected) {
    const serial=++gridRefresh;
    releaseGrid();
    advice.textContent='Открываем альбом…';
    $('album-count').textContent='';$('album-storage').textContent='';
    if(!isOpen(gallery))showModal(gallery);
    focus($('album-close'));
    try{await album.ready(true);}
    catch{
      if(serial===gridRefresh)advice.textContent='Не удалось прочитать альбом. Попробуйте снова.';
      return;
    }
    if(serial!==gridRefresh||!isOpen(gallery))return;
    drawAlbum(selected);
  }
  $('open-album').addEventListener('click',()=>showAlbum());
  $('album-close').addEventListener('click',()=>hideModal(gallery));
  gallery.addEventListener('close',()=>{
    gridRefresh++;releaseGrid();
    focus($('open-album'));
  });

  function resetPrompt(){
    actions.hidden=false;prompt.hidden=true;
    change.disabled=false;back.disabled=false;
  }
  function ask(remove) {
    $('print-question').textContent=remove?'Убрать кадр из альбома? Скачанные копии останутся на устройстве.':'В альбоме уже есть снимок «'+pageName(current.page)+'». Заменить его новым?';
    $('print-confirm').textContent=remove?'Убрать':'Заменить';
    actions.hidden=true;prompt.hidden=false;
    showMessage('');focus($('print-keep'));
  }
  async function openPrint(shot,page,fromAlbum=false){
    if(current||isOpen(print)||!page)return;
    const url=URL.createObjectURL(shot.blob);
    const record=current={shot,page,fromAlbum,url,previous:null,busy:false,saved:false,returnTo:null};
    save.download=fromAlbum?shotName(shot):shot.name;
    save.href=url;image.src=url;
    $('print-place').textContent=pageName(page);
    $('print-format').textContent='JPG · '+shot.width+' × '+shot.height;
    resetPrompt();
    change.textContent=fromAlbum?'Убрать':'В альбом';
    change.disabled=!fromAlbum;
    showMessage(touch()?'Удерживайте фото, чтобы сохранить его.':'');
    showModal(print);focus(save);
    if(fromAlbum){record.previous=shot.stamp;return;}
    try{
      await album.ready(true);
      if(current!==record)return;
      record.previous=album.get(page.id)?.stamp??null;
      change.textContent=record.previous?'Заменить':'В альбом';
      change.disabled=false;
    }catch{if(current===record)showMessage('Альбом недоступен. Снимок можно скачать.');}
  }
  async function commit() {
    const rec=current;
    if(!rec||rec.busy||rec.saved)return;
    rec.busy=true;
    resetPrompt();change.disabled=true;
    showMessage(rec.fromAlbum?'Убираем снимок…':'Сохраняем снимок…');
    try{
      const data=rec.fromAlbum?null:{...rec.shot,thumb:await thumbnail(image)};
      if(current!==rec)return;
      const result=await album.change(rec.page.id,data,rec.previous);
      if(current!==rec)return;
      if(result.conflict){
        if(rec.fromAlbum){rec.returnTo='refresh';hideModal(print);return;}
        rec.previous=result.current?.stamp??null;
        change.textContent=rec.previous?'Заменить':'В альбом';
        showMessage('Альбом изменился в другой вкладке. Попробуйте снова.');
        return;
      }
      if(rec.fromAlbum){rec.returnTo='removed';hideModal(print);return;}
      rec.saved=true;
      change.textContent='К альбому';
      showMessage(album.persistent?'В альбоме: '+album.size+' из '+PAGES.length+'.':'Снимок в альбоме до перезагрузки. Скачайте JPG, чтобы оставить его.');
    }catch{
      if(current===rec)showMessage(rec.fromAlbum?'Не удалось убрать снимок. Попробуйте снова.':'Не удалось сохранить в альбоме. Скачайте JPG.');
    }finally{
      rec.busy=false;
      if(current===rec)change.disabled=false;
    }
  }
  change.addEventListener('click',()=>{
    if(!current||current.busy)return;
    if(current.saved){current.returnTo='album';hideModal(print);}
    else if(current.fromAlbum||current.previous)ask(current.fromAlbum);
    else commit();
  });
  $('print-keep').addEventListener('click',()=>{resetPrompt();focus(change);});
  $('print-confirm').addEventListener('click',commit);
  back.addEventListener('click',()=>hideModal(print));
  print.addEventListener('cancel',e=>{
    if(!prompt.hidden){e.preventDefault();resetPrompt();focus(change);}
  });
  const retainDownload=()=>{if(current)current.downloading=true;};
  save.addEventListener('click',retainDownload);
  image.addEventListener('contextmenu',retainDownload);
  print.addEventListener('close',()=>{
    const rec=current;current=null;
    if(!rec)return;
    image.removeAttribute('src');save.removeAttribute('href');
    if(rec.downloading||touch())setTimeout(()=>URL.revokeObjectURL(rec.url),15000);
    else URL.revokeObjectURL(rec.url);
    if(rec.returnTo==='album'){showAlbum(rec.page.id);return;}
    if(rec.fromAlbum&&isOpen(gallery)){
      if(rec.returnTo){
        drawAlbum(rec.page.id);
        advice.textContent=rec.returnTo==='removed'?'Снимок убран из альбома.':'Альбом изменился в другой вкладке.';
      }else focus([...grid.children].find(el=>el.dataset.page===rec.page.id));
      return;
    }
    focus($('capture'));
  });
  return createShutter(ctx,[$('capture'),$('open-album')],openPrint);
}
