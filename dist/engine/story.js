import {openViewpoints} from './viewpoints.js';
import {OBSERVATIONS} from './observations.js';
import {clamp} from './physics.js';

export const CLUES = Object.freeze([
  {
    id: 'alley', name: 'Школьный рюкзак', area: 'Кирпичный переулок',
    x: -15.35, y: 1.20, z: -12.5,
    hint: 'У кирпичной стены за оградой висит жёлтый рюкзак.',
    description: 'В боковом кармане лежит тетрадь. На последней странице нарисованы деревья, а над кронами торчат два маленьких рожка.',
    note: 'Рисунок сделан сегодня. На краю листа ещё не высохли капли дождя.'
  },
  {
    id: 'chapel', name: 'Бумажный журавлик', area: 'Старая часовня',
    x: 25, y: 1.14, z: -12,
    hint: 'Войдите под высокие своды и осмотрите стол у дальнего окна.',
    description: 'На крыле карандашом выведено: «Я жду у старой оранжереи».',
    note: 'Вместо подписи на сгибе остался маленький зелёный отпечаток пальца.'
  },
  {
    id: 'home', name: 'Выцветшая открытка', area: 'Пустой дом',
    x: -8.4, y: 1.07, z: -28.3,
    hint: 'В доме у парка найдите освещённый солнцем буфет.',
    description: 'На обороте: «Здесь опять так зелено. Приходи утром, пока они кормятся у деревьев».',
    note: 'На лицевой стороне тот самый парк. Только деревья теперь выше домов.'
  }
]);
const ids = new Set([...CLUES.map(c => c.id), 'giraffe']);
export const countClues = found => CLUES.reduce((n, c) => n + Number(found.has(c.id)), 0);
export const complete = found => countClues(found) === CLUES.length;

export function areaAt(x,z) {
  if (x > 6 && z < -4 && z > -20) return 'Старая часовня';
  if (x < -4 && z < -19 && z > -33) return 'Пустой дом';
  if (x < -7 && z < -5 && z >= -19) return 'Кирпичный переулок';
  if (z < -33) return 'Заросший парк';
  if (x >= 4 && x <= 15 && z <= -22 && z >= -31) return 'Старая оранжерея';
  if (z < -20) return 'Дорога к парку';
  if (z < 1) return 'Перекрёсток';
  return 'Главная улица';
}

export function objective(found) {
  if (found.has('giraffe')) return 'Свободная прогулка';
  if (complete(found)) return 'Загляните в парк';
  return 'Найдите три вещи';
}

const defaults = Object.freeze({
  quality:'high', fov:64, exposure:100, sensitivity:100, invertY:false, motion:true,
  hints:true, master:70, ambience:80, effects:75, grain:true, autoResolution:true,
  lock:true, fps:false, battery:false, lens:true, follow:true, rightStick:false, steering:false
});
export function defaultSettings(mobile=false, reduceMotion=false) {
  return {...defaults, quality:mobile?'medium':'high', motion:!reduceMotion, lock:!mobile};
}

export function validSettings(raw, base = defaults) {
  const clean = {...base};
  if (!raw || typeof raw !== 'object') return clean;
  for (const key of ['motion','hints','grain','invertY','autoResolution','lock','fps','battery','lens','follow','rightStick','steering']) {
    if (typeof raw[key] === 'boolean') clean[key] = raw[key];
  }
  for (const [k,min,max] of [['fov',48,88],['exposure',65,145],['sensitivity',20,225],
      ['master',0,100],['ambience',0,100],['effects',0,100]]) {
    if (Number.isFinite(raw[k])) clean[k] = clamp(Math.round(raw[k]),min,max);
  }
  if (['low','medium','high'].includes(raw.quality)) clean.quality = raw.quality;
  return clean;
}

export function validSave(raw) {
  if (!raw || raw.version !== 1 || !raw.position || !Array.isArray(raw.found)) return null;
  const {x,z,yaw,pitch} = raw.position;
  if (![x,z,yaw,pitch].every(Number.isFinite) || Math.abs(x) > 500 || Math.abs(z) > 500) return null;
  const found = new Set(raw.found.filter(id => ids.has(id)));
  if (!complete(found)) found.delete('giraffe');
  const itemRoute=ids.has(raw.activeGuide)&&(raw.activeGuide!=='giraffe'||complete(found));
  const route=itemRoute||openViewpoints({found}).some(p=>p.id===raw.activeGuide)?raw.activeGuide:null;
  return {
    version:1,
    position: {x,z,yaw:yaw % (2 * Math.PI),pitch:clamp(pitch,-1.42,1.42)},
    found:[...found],
    activeGuide:route,
    lamp:raw.lamp===true,
    crouched:raw.crouched===true,
    observed:OBSERVATIONS.filter(c=>Array.isArray(raw.observed)&&raw.observed.includes(c.id)).map(c=>c.id),
    time: Number.isFinite(raw.time) ? Math.max(0,raw.time) : 0,
    distance:Number.isFinite(raw.distance) ? Math.max(0,raw.distance) : 0,
    lastSaved:Number.isSafeInteger(raw.lastSaved) && raw.lastSaved>0 && raw.lastSaved<8640000000000000 ? raw.lastSaved : 0
  };
}

/**
 * A browser may permit reads even when writes are denied or its quota is
 * full. Preserve both records in the tab before attempting the first write.
 * A resumed walk also remembers what it last wrote: a second, older tab
 * must not silently overwrite a different tab's more recent progress.
 */
export function createArchive(store) {
  const prefix='quiet-district:1:';
  const fallback=new Map();
  let persistent=true,conflict=false,receipt;
  try {
    if(!store)store=globalThis.localStorage;
    for(const key of ['walk','settings'])fallback.set(key,store.getItem(prefix+key)??null);
    store.setItem(prefix+'probe','1');
    store.removeItem(prefix+'probe');
  }catch{persistent=false;}
  function raw(key) {
    if(persistent)try{
      const latest=store.getItem(prefix+key)??null;
      fallback.set(key,latest);
      return latest;
    }catch{persistent=false;}
    return fallback.get(key)??null;
  }
  const parse=entry=>{
    try{return entry?JSON.parse(entry):null;}catch{return null;}
  };
  function set(key,value){
    const encoded=JSON.stringify(value);
    fallback.set(key,encoded);
    if(persistent)try{
      store.setItem(prefix+key,encoded);
    }catch{persistent=false;}
    return encoded;
  }
  function openWalk(){
    receipt=raw('walk');
    return validSave(parse(receipt));
  }
  function writeSave({player,found,observed=[],time,distance,activeGuide,flashlight}) {
    const latest=raw('walk');
    if(persistent&&receipt!==undefined&&latest!==receipt){
      conflict=true;
      persistent=false;
    }
    const previous=validSave(parse(receipt??latest));
    const lastSaved=Math.max(Date.now(),(previous?.lastSaved||0)+1);
    receipt=set('walk',{
      version:1,position:{x:player.x,z:player.z,yaw:player.yaw,pitch:player.pitch},
      found:[...found],observed:[...observed],time,distance,lastSaved,
      activeGuide:activeGuide||null,crouched:!!player.crouched,lamp:!!flashlight?.visible
    });
  }
  return {
    get persistent(){return persistent;},
    get conflict(){return conflict;},
    readSettings:base=>validSettings(parse(raw('settings')),base),
    writeSettings:settings=>set('settings',validSettings(settings)),
    readSave:()=>validSave(parse(raw('walk'))),
    openWalk,writeSave
  };
}
