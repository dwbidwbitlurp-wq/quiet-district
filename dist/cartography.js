import {createViewport} from './mapViewport.js';
import {districtNavigator} from './journalRoute.js';
import {routeLength} from './navigation.js';
import {surveyBase,bearing,trail,marker} from './mapInk.js';
import {areaAt} from './engine/story.js';
import {OBSERVATIONS} from './engine/observations.js';
import {openViewpoints} from './engine/viewpoints.js';

const NS='http://www.w3.org/2000/svg';
const DIRECTIONS=['север','северо-восток','восток','юго-восток','юг','юго-запад','запад','северо-запад'];
const GLYPHS={
  alley:'<path d="M7.5 6V4a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v2M5 10c0-3.1 2.8-5.3 7-5.3s7 2.2 7 5.3v9.2A1.8 1.8 0 0 1 17.2 21H6.8A1.8 1.8 0 0 1 5 19.2Z"/><rect x="7.5" y="12" width="9" height="6" rx="1.25"/><path d="M8 14.5h8M3 11v6M21 11v6M10 8.7h4"/>',
  chapel:'<path d="M2 5l8 3 2 6 3.8-8L21 3l-2.1 7 2.6 1-3.2 1.5-2.2-.7-1.6 5.2-5 3.2.9-4.1-5.6.1L2 5Zm0 0 8.4 11.1L12 14m.3 3 2.1-1"/>',
  home:'<path d="M3 5.75h18v12.5H3zM12.5 8v8.25M15.5 8h3v2.75h-3zM15 13.25h3.5M15 15.5h2.5M5 15l2.2-3.1 1.6 1.9 1.6-2"/><circle cx="7" cy="9.3" r=".65"/>',
  giraffe:'<path d="M12 21v-7m0 1-3.6-3.7m3.6 2 3.1-3.5M5 17a3.7 3.7 0 0 1-1-6.7 4.3 4.3 0 0 1 3.8-5.2 4.6 4.6 0 0 1 8.4 0 4.3 4.3 0 0 1 3.8 5.2A3.8 3.8 0 0 1 18 17a5.8 5.8 0 0 1-6-.8 6.1 6.1 0 0 1-7 .8Z"/>',
  greenhouse:'<path d="M2.5 10 12 3l9.5 7v10h-19ZM3 10h18M8 10l4-7 4 7M7.5 10v10m9-10v10M11.9 20v-4.3m0 .6c-2.7-.5-2.8-3.1-2.8-3.1 3-.1 2.8 3.1 2.8 3.1Zm.2 1.1c3.1-1 2.9-3.5 2.9-3.5-2.1-.1-3 1.4-2.9 3.5Z"/>',
  bridge:'<path d="M2.5 16v-6c2.9-1 6-2 9.5-2s6.6 1 9.5 2v6m-19-2h3.2c1.7-5 10.9-5 12.6 0h3.2M3 19q2.25-2.3 4.5 0t4.5 0 4.5 0 4.5 0M3 10V7m18 3V7M3 7q9-4 18 0"/>',
  dock:'<path d="M2 9h20v3H2zM5 9V5h2v4m10 0V5h2v4M5 12v4m2-4v4m10-4v4m2-4v4M3 19q2.25-2.3 4.5 0t4.5 0 4.5 0 4.5 0"/>',
  nursery:'<path d="M12 17v4M7 21h10M4.5 4.5h15v12h-15zM12.1 14.2c-2.6-.4-4.1-1.6-4.3-4.2 2.4.1 4.1 1.4 4.3 4.2Zm0 0c-.5-2.7.7-5 4.1-6.3.8 2.7-.8 5-4.1 6.3Z"/>',
  walks:'<path d="M12 21S5.7 14.7 5.7 9a6.3 6.3 0 1 1 12.6 0C18.3 14.7 12 21 12 21Z"/><circle cx="12" cy="9" r="2.1"/>',
  zoom:'<circle cx="10.5" cy="10.5" r="6.9"/><path d="M15.5 15.5 21 21M7.4 10.5h6.2"/><path class="qd-plus" d="M10.5 7.4v6.2"/>',
  locate:'<circle cx="12" cy="12" r="7.5"/><path d="M12 1v5M12 18v5M1 12h5m12 0h5"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/>',
  fit:'<path d="M8 3H3v5m13-5h5v5M8 21H3v-5m13 5h5v-5M7 16h6a3 3 0 0 0 0-6h-2"/><circle cx="7" cy="16" r="1.7"/><path d="m13 7-3 3 3 3"/>',
  close:'<path d="M5 5l14 14m0-14L5 19"/>',
  check:'<path d="m4 12.5 5.1 5.2L20 6.2"/>',
  guide:'<circle cx="5" cy="18" r="2"/><path d="M7 18h10.75a3.25 3.25 0 0 0 0-6.5H7a3 3 0 0 1 0-6h10m-3.1-3.1L17 5.5l-3.1 3.1"/>',
  notes:'<path d="M6 3.5h12v17H6zM9 8h6M9 12h6M9 16h3M3.5 7H6m-2.5 5H6m-2.5 5H6"/>',
  player:'<path d="M12 2.5 4 21l8-4 8 4Z" fill="currentColor" stroke="none"/>'
};
function icon(name){
  const node=document.createElementNS(NS,'svg');
  const attrs={viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'};
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  node.innerHTML=GLYPHS[name]||GLYPHS.home;
  return node;
}
function el(tag,cls,text=''){
  const node=document.createElement(tag);node.className=cls;
  if(text)node.textContent=text;
  return node;
}
const isFound=(ctx,id)=>typeof ctx.isFound==='function'?ctx.isFound(id):!!ctx.found?.has(id);
const finalLocation={id:'giraffe',area:'Заросший парк',name:'Жираф на поляне',x:6,z:-48,
  hint:'Идите к поляне в северной части парка. Вглядитесь в просвет между деревьями.',
  description:'Над травой показалась длинная пятнистая шея. На рисунке в тетради был жираф.'};
export function journalState(ctx,preferred) {
  const sources=ctx.clues||[];
  const items=sources.map(item=>({...item,found:isFound(ctx,item.id)}));
  const count=items.reduce((sum,c)=>sum+Number(c.found),0);
  const unlocked=count>0 && count===items.length;
  if(unlocked)items.push({...finalLocation,found:isFound(ctx,'giraffe')});
  // A walk is optional, never another missing collectible. Its pin and
  // shortcut exist only after the encounter; don't expose the route earlier.
  const walks=openViewpoints(ctx);
  const locations=walks.length ? items.concat(walks) : items;
  const focus=locations.find(i=>i.id===preferred)||items.find(i=>!i.found)||items.at(-1);
  // Observations are kept apart from the three clues and never hint at
  // anything the player has not read yet.
  const notes=OBSERVATIONS.filter(entry=>ctx.observed?.has(entry.id));
  return {items,count,total:sources.length,focus,notes,walks,locations};
}
export function routeCaption(route) {
  if(!route?.length)return '';
  const meters=Math.ceil(routeLength(route));
  if(meters<2)return 'Уже рядом';
  const p=route[0];
  const next=route.find(v=>Math.hypot(v.x-p.x,v.z-p.z)>2.25)||route.at(-1);
  const a=Math.atan2(next.x-p.x,p.z-next.z);
  const dir=DIRECTIONS[(Math.round(a*4/Math.PI)+8)%8];
  return meters+' м · Сначала на '+dir;
}
export function nearestUnfound(items,routeFor) {
  let best=null,metres=Infinity;
  for(const item of items||[]){
    if(item.found||item.walkTo)continue;
    const path=routeFor(item);
    if(!path?.length)continue;
    const distance=routeLength(path);
    if(Number.isFinite(distance)&&distance<metres){best=item;metres=distance;}
  }
  return best?{item:best,metres}:null;
}
const cssHref=new URL('./journal.css',import.meta.url).href;
function addStyle() {
  if(!document.getElementById('qd-journal-style')) {
    const link=document.createElement('link');
    link.id='qd-journal-style';link.rel='stylesheet';link.href=cssHref;
    document.head.append(link);
  }
}

/** Open only while paused. The camera, clues and barriers are read on every open. */
export function createMap(ctx,{onClose,onGuide}={}) {
  addStyle();
  const dialog=el('dialog','qd-journal');
  dialog.setAttribute('aria-labelledby','qd-journal-heading');
  dialog.innerHTML=[
    '<div class="qd-book">',
    '<section class="qd-atlas" aria-label="Схема района">',
    '<div class="qd-lens"><button type="button" class="qd-zoom"></button>',
    '<button type="button" class="qd-locate" hidden></button>',
    '<button type="button" class="qd-fit" aria-label="Показать весь путь" title="Показать весь путь" aria-pressed="false" hidden></button></div>',
    '<div class="qd-cardinal" aria-label="Север"><span>С</span><svg viewBox="0 0 16 24" aria-hidden="true"><path d="M8 1 14 20 8 15 2 20Z"/></svg></div>',
    '<svg class="qd-plan" viewBox="-35 -73 70 114" aria-hidden="true" focusable="false">',
    '<g class="qd-plan-base"></g><g class="qd-plan-routes"></g></svg>',
    '<div class="qd-key"><span class="qd-here">Вы здесь</span><span class="qd-key-trail">Маршрут</span><span class="qd-map-scale" aria-hidden="true"></span></div>',
    '</section>',
    '<section class="qd-log">',
    '<header class="qd-title-row"><h2 id="qd-journal-heading">Полевой журнал</h2>',
    '<button type="button" class="qd-log-close" aria-label="Закрыть журнал" autofocus></button></header>',
    '<div class="qd-context"><span class="qd-area"></span><span class="qd-count"></span></div>',
    '<button type="button" class="qd-nearest" hidden></button>',
    '<div class="qd-places" role="group" aria-label="Места"></div>',
    '<article class="qd-entry" aria-live="polite" aria-atomic="true">',
    '<h3></h3><p class="qd-fragment"></p><p class="qd-note"></p><p class="qd-directions"></p></article>',
    '<button type="button" class="qd-guide" hidden></button>',
    '<details class="qd-margin qd-walks" hidden><summary>Места для прогулки</summary>',
    '<div class="qd-detours" role="group" aria-label="Прогулки по району"></div></details>',
    '<details class="qd-margin qd-notes" hidden><summary>На полях <span></span></summary><div></div></details>',
    '</section></div>'
  ].join('');
  const find=s=>dialog.querySelector(s);
  const book=find('.qd-book'), base=find('.qd-plan-base'), overlay=find('.qd-plan-routes');
  const log=find('.qd-log'), closeButton=find('.qd-log-close'), places=find('.qd-places');
  const line=find('.qd-area'), counter=find('.qd-count'), heading=find('.qd-entry h3');
  const fragment=find('.qd-fragment'),note=find('.qd-note'),instructions=find('.qd-directions');
  const keyTrail=find('.qd-key-trail'),guide=find('.qd-guide');
  const walks=find('.qd-walks'),detours=find('.qd-detours');
  walks.querySelector('summary').prepend(icon('walks'));
  const notes=find('.qd-notes'),notesCount=notes.querySelector('summary span'),notesList=notes.querySelector('div');
  notes.querySelector('summary').prepend(icon('notes'));
  find('.qd-here').prepend(icon('player'));closeButton.append(icon('close'));
  document.body.append(dialog);
  let index=null, selection=null, routeFinder=null, active=false, position=null, yaw=0;
  let previousFocus=null, lastCount=-1, disposed=false;
  const itemButtons=new Map();
  const paths=new Map();
  const zoom=find('.qd-zoom'),locate=find('.qd-locate'),fit=find('.qd-fit');
  const scaleBar=find('.qd-map-scale'),nearestButton=find('.qd-nearest');
  zoom.append(icon('zoom'));locate.append(icon('locate'));fit.append(icon('fit'));
  let nearest=null,currentRoute=null;
  const viewer=createViewport({plan:find('.qd-plan'),zoom,locate,position:()=>position,
    onScale(px){
      const metres=px>=5?5:px>=2.4?10:20;
      scaleBar.textContent=metres+' м';
      scaleBar.style.setProperty('--qd-scale',Math.round(px*metres)+'px');
    }});
  function routeFor(item){
    if(!paths.has(item.id))paths.set(item.id,routeFinder?.search(position,item)??null);
    return paths.get(item.id);
  }
  function syncFit(){fit.setAttribute('aria-pressed',String(viewer.routeShown));}
  function draw() {
    const item=index.locations.find(c=>c.id===selection);
    if(!item)return;
    const route=currentRoute=routeFor(item);
    for(const [id,b] of itemButtons)b.setAttribute('aria-pressed',String(id===selection));
    const markerInk=index.locations.map((c,i)=>marker(c.x,c.z,i,c.id===selection,c.found,c.walkTo)).join('');
    overlay.innerHTML=trail(route)+markerInk+bearing(position,yaw);
    const detailed=item.found||item.walkTo;
    heading.textContent=detailed?item.name:item.area;
    fragment.textContent=detailed?item.description:item.hint;
    walks.classList.toggle('qd-walking',!!item.walkTo);
    note.textContent=item.found&&item.note?item.note:'';
    instructions.textContent=routeCaption(route);
    keyTrail.hidden=!route||route.length<2;
    fit.hidden=!route||route.length<2;
    if(viewer.routeShown)viewer.showRoute(fit.hidden?null:route);
    syncFit();
    nearestButton.hidden=!nearest||nearest.item.id===selection;
    const guiding=ctx.activeGuide===item.id;
    guide.hidden=!onGuide||(!guiding&&(!route?.length||routeLength(route)<1));
    if(!guide.hidden){
      guide.replaceChildren(icon(guiding?'close':'guide'),guiding?'Выключить маршрут':'Вести по маршруту');
      guide.classList.toggle('qd-guiding',guiding);
    }
  }
  function select(id){
    const item=index.locations.find(i=>i.id===id);
    if(!item)return;
    viewer.focus(item);
    if(id!==selection){selection=id;draw();}
  }
  function populate(){
    const pos=ctx.camera?.position||ctx.spawn;
    position={x:pos.x,z:pos.z};yaw=ctx.camera?.rotation?.y??ctx.spawn.yaw??0;
    index=journalState(ctx,ctx.activeGuide??selection);
    if(index.count!==lastCount&&!ctx.activeGuide)index=journalState(ctx);
    selection=index.focus?.id;lastCount=index.count;
    routeFinder=districtNavigator(ctx);
    paths.clear();
    nearest=nearestUnfound(index.items,routeFor);
    if(nearest){
      const metres=Math.ceil(nearest.metres);
      nearestButton.replaceChildren(icon('walks'),el('span','',
        'Ближайшая цель · '+(metres<2?'рядом':metres+' м')));
      nearestButton.setAttribute('aria-label','Ближайшая цель: '+nearest.item.area);
    }
    line.textContent=areaAt(position.x,position.z);
    counter.textContent='Находки: '+index.count+' из '+index.total;
    walks.open=false;walks.hidden=!index.walks.length;
    notes.open=false;notes.hidden=!index.notes.length;
    notesCount.textContent=String(index.notes.length);
    notesList.replaceChildren();
    for(const entry of index.notes){
      const article=el('article','qd-entry');
      article.append(el('h3','',entry.name),el('p','qd-fragment',entry.description),el('p','qd-note',entry.note));
      notesList.append(article);
    }
    if(!base.childElementCount)base.innerHTML=surveyBase();
    places.replaceChildren();detours.replaceChildren();itemButtons.clear();
    places.style.setProperty('--qd-count',String(index.items.length||1));
    for(const c of index.locations){
      const b=el('button','qd-place'+(c.found?' qd-found':''));
      b.type='button';
      b.setAttribute('aria-label',c.area+(c.found?': '+c.name+', найдено':''));
      b.append(icon(c.id),el('span','qd-place-name',c.area));
      if(c.found){const check=icon('check');check.classList.add('qd-done');b.append(check);}
      b.addEventListener('click',()=>{
        select(c.id);
        // Keep the new caption and guide button in reach when the list
        // was opened below the fold on a short screen.
        if(c.walkTo)heading.scrollIntoView({block:'nearest'});
      });
      (c.walkTo?detours:places).append(b);itemButtons.set(c.id,b);
    }
    draw();log.scrollTop=0;book.scrollTop=0;
  }
  function open(){
    if(active||disposed)return;
    previousFocus=document.activeElement;
    populate();
    active=true;
    if(typeof dialog.showModal==='function')dialog.showModal();
    else dialog.setAttribute('open','');
    viewer.refresh();
    closeButton.focus({preventScroll:true});
  }
  function close(source='programmatic'){
    if(!active)return;
    active=false;viewer.reset();
    if(dialog.open&&typeof dialog.close==='function')dialog.close();
    else dialog.removeAttribute('open');
    if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
    previousFocus=null;routeFinder=null;index=null;nearest=null;currentRoute=null;paths.clear();
    onClose?.({source});
  }
  function onKey(e) {
    if(!active)return;
    if(e.code==='Escape'||e.key==='Escape'){
      e.preventDefault();e.stopPropagation();close('keyboard');return;
    }
    if(!['ArrowUp','ArrowDown','ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    const ids=(walks.open?index.locations:index.items).map(i=>i.id);
    if(!ids.length)return;
    const delta=e.key==='ArrowRight'||e.key==='ArrowDown'?1:-1;
    const at=ids.indexOf(selection);
    const next=e.key==='Home'?0:e.key==='End'?ids.length-1:at<0?(delta===1?0:ids.length-1):(at+delta+ids.length)%ids.length;
    select(ids[next]);itemButtons.get(ids[next]).focus();
  }
  overlay.addEventListener('click',e=>{
    if(!active)return;
    const pin=e.target.closest('[data-place]');
    if(pin){select(index.locations[Number(pin.dataset.place)]?.id);log.scrollTop=0;}
  });
  dialog.addEventListener('cancel',e=>{e.preventDefault();close('keyboard');});
  dialog.addEventListener('click',e=>{if(e.target===dialog)close('backdrop');});
  closeButton.addEventListener('click',()=>close('button'));
  nearestButton.addEventListener('click',()=>{
    if(!nearest||!active)return;
    const id=nearest.item.id;
    select(id);itemButtons.get(id)?.focus({preventScroll:true});
  });
  fit.addEventListener('click',()=>{
    if(!active||!currentRoute)return;
    viewer.showRoute(viewer.routeShown?null:currentRoute);syncFit();
  });
  for(const button of [zoom,locate])button.addEventListener('click',syncFit);
  for(const section of [walks,notes])section.addEventListener('toggle',()=>{
    if(section.open&&active)section.scrollIntoView({block:'nearest'});
  });
  guide.addEventListener('click',()=>{
    if(!active||!onGuide||guide.hidden)return;
    const item=index.locations.find(c=>c.id===selection);
    if(!item)return;
    onGuide(ctx.activeGuide===item.id?null:item);
    close('guide');
  });
  dialog.addEventListener('keydown',onKey);
  function destroy(){if(disposed)return;disposed=true;close();viewer.destroy();dialog.remove();}
  return {open,close,toggle:()=>active?close():open(),destroy,get isOpen(){return active;}};
}
