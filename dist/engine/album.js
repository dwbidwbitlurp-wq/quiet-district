import {hasSight} from './physics.js';
import {areaAt} from './story.js';

/* A page is an invitation to frame a place, not another required quest. */
export const PAGES=Object.freeze([
  {id:'street',name:'После дождя',hint:'На главной улице посмотрите, как в лужах отражаются дома.'},
  {id:'alley',name:'Дикий виноград',hint:'У перекрёстка сверните на запад. За воротами плющ почти скрыл кирпичную стену.'},
  {id:'chapel',name:'Свет в часовне',hint:'Восточнее перекрёстка найдите часовню. Загляните под своды со стороны входа.'},
  {id:'home',name:'Открытые окна',hint:'Войдите в пустой дом между переулком и парком. Поймайте свет в разбитом окне.'},
  {id:'park',name:'Зелёный город',hint:'Снимите старую оранжерею изнутри или выйдите к пруду на западе парка.'},
  {id:'meadow',name:'Над травой',hint:'На восточной поляне парка дождитесь движения над травой. Пусть гость окажется в кадре.'}
].map(Object.freeze));
const pages=new Map(PAGES.map(page=>[page.id,page]));
const titleByArea={
  'Кирпичный переулок':'alley','Старая часовня':'chapel',
  'Пустой дом':'home','Заросший парк':'park','Старая оранжерея':'park'
};
// Recognise an intentional view *into* a room from its threshold. Positions
// match the real openings, so a sideways shot at a wall is not credited to
// whatever happens to be behind it. The greenhouse is glazed on all sides.
// [page, plane axis, plane, inward sign, span start/end, height, reach]
const openings=[
  ['alley','z',-5,-1,-16,-10,11,5.4],
  ['chapel','x',6.21,1,-14,-10,5.72,7.8],
  ['chapel','z',-19.79,1,20,24,5.31,6.1],
  ['home','z',-19.21,-1,-14.8,-11.2,3.82,4.2],
  ['home','x',-4.21,-1,-26,-22,3.52,5.4],
  ['home','z',-32.79,1,-16.6,-8.2,4.76,4.2],
  // The pane is itself the subject. Aim at its visible face, just clear
  // of the physical frame collider rather than inside the glass.
  ['park','x',3.88,1,-31,-22,4.84,5.5],
  ['park','x',15.12,-1,-31,-22,4.84,5.5],
  ['park','z',-21.88,-1,4,15,4.84,5.5]
];
function throughOpening(ctx,base){
  if(base==='chapel'||base==='home')return base;
  const m=ctx.camera.matrixWorld?.elements;
  if(!m||!ctx.colliders)return base;
  const {x,y,z}=ctx.camera.position;
  const dx=-m[8],dy=-m[9],dz=-m[10];
  let nearest=Infinity,page=base;
  for(const [id,axis,plane,sign,start,end,roof,reach] of openings){
    const direction=axis==='x'?dx:dz;
    if(direction*sign<.28)continue;
    const distance=(plane-(axis==='x'?x:z))/direction;
    if(distance<0||distance>reach||distance>=nearest)continue;
    const height=y+dy*distance;
    if(height<.1||height>roof)continue;
    const a=x+dx*distance,b=z+dz*distance;
    const along=axis==='x'?b:a;
    if(along<start||along>end||!hasSight(x,z,a,b,ctx))continue;
    nearest=distance;page=id;
  }
  return page;
}
export function photoPage(ctx) {
  const {camera,giraffe}=ctx;
  const {x,z}=camera.position;
  const base=titleByArea[areaAt(x,z)]||'street';
  if(z<-31&&giraffe?.root){
    // Photograph the animal itself, not just the X/Z address of its meadow.
    // Accept a body, a face through the leaves or a very close muzzle.
    const point=camera.position.clone();
    const visible=()=>{
      const dx=point.x-x,dz=point.z-z,d=Math.hypot(dx,dz);
      if(d>21)return false;
      const trim=Math.max(0,1-1.10/(d||1));
      if(trim&&!hasSight(x,z,x+trim*dx,z+trim*dz,ctx))return false;
      point.project(camera);
      return point.z>-1&&point.z<1&&Math.abs(point.x)<.99&&Math.abs(point.y)<.99;
    };
    if(giraffe.skull){
      // At 18° on a portrait screen an eye can fill the frame while both
      // the muzzle and the middle of the head lie outside the picture.
      const marks=[[0,0,0],[-.60,-.16,0],[-.127,.066,.16],[-.127,.066,-.16],
        [-.38,-.09,.116],[-.38,-.09,-.116],[-.56,-.1,.09],[-.56,-.1,-.09],
        [.095,.191,.32],[.095,.191,-.32]];
      for(const mark of marks){
        giraffe.skull.localToWorld(point.set(...mark));
        if(visible())return pages.get('meadow');
      }
    }
    giraffe.root.localToWorld(point.set(0,2.1,0));
    if(visible())return pages.get('meadow');
    // Unusual, tightly framed compositions (e.g. ear or patterned neck)
    // are still genuine when the centre ray strikes a live part of the
    // model. Ignore contact shadows, foliage, the hand and ground planes.
    if(ctx.THREE?.Raycaster&&camera.isPerspectiveCamera&&
       Math.hypot(giraffe.root.position.x-x,giraffe.root.position.z-z)<11){
      giraffe.root.updateWorldMatrix(true,true);
      const ray=new ctx.THREE.Raycaster();
      ray.setFromCamera({x:0,y:0},camera);
      const subjects=[giraffe.skull,giraffe.skin].filter(o=>o?.visible);
      for(const hit of ray.intersectObjects(subjects,true)){
        if(!hit.object.visible)continue;
        point.copy(hit.point);
        if(visible())return pages.get('meadow');
      }
    }
  }
  return pages.get(throughOpening(ctx,base));
}

const jpeg=(value,limit)=>value instanceof Blob&&value.type==='image/jpeg'&&value.size>0&&value.size<=limit;
const isShot=shot=>!!shot&&jpeg(shot.blob,12*1024*1024)&&Number.isSafeInteger(shot.width)&&
  Number.isSafeInteger(shot.height)&&shot.width>0&&shot.height>0&&shot.width*shot.height<=6500000;
function validate(row) {
  if(!row||row.version!==1||!pages.has(row.id)||!Number.isSafeInteger(row.stamp)||row.stamp<1||
      row.stamp>8640000000000000||!isShot(row))return null;
  const {stamp,id,width,height,blob}=row;
  const thumb=jpeg(row.thumb,180*1024)?row.thumb:null;
  return {version:1,id,width,height,stamp,blob,thumb};
}
export function shotName(record) {
  return 'Тихий район — '+pages.get(record.id).name+' — '+
    new Date(record.stamp).toISOString().slice(0,19).replaceAll(':','-')+'.jpg';
}

/** The app stores only six game-rendered JPEGs. No webcam, device photos,
 * account or upload service is involved. A disabled IndexedDB is optional:
 * access to the game and saving a regular JPG must always keep working. */
export function openPrintStore() {
  return new Promise((resolve,reject)=>{
    const req=globalThis.indexedDB.open('quiet-district:prints',1);
    let expired=false;
    const fail=()=>{
      expired=true;clearTimeout(timer);
      reject(new Error('Хранилище недоступно'));
    };
    const timer=setTimeout(fail,2600);
    req.onerror=req.onblocked=fail;
    req.onupgradeneeded=()=>{
      if(!req.result.objectStoreNames.contains('photos'))req.result.createObjectStore('photos',{keyPath:'id'});
    };
    req.onsuccess=()=>{
      clearTimeout(timer);
      const db=req.result;
      if(expired){db.close();return;}
      db.onversionchange=()=>db.close();
      function transaction(mode,start){
        return new Promise((done,fail)=>{
          const tx=db.transaction('photos',mode);
          const table=tx.objectStore('photos');
          let result;
          const timeout=setTimeout(()=>{
            try{tx.abort();}catch{}
            fail(new Error('Браузер не ответил'));
          },3800);
          tx.oncomplete=()=>{clearTimeout(timeout);done(result);};
          tx.onabort=()=>{clearTimeout(timeout);fail(tx.error||new Error('Не удалось записать снимок'));};
          try{
            start(table,r=>{result=r;},()=>tx.abort());
          }catch{
            tx.abort();
          }
        });
      }
      resolve({
        read:()=>transaction('readonly',(table,set)=>{
          const rows=table.getAll();rows.onsuccess=()=>set(rows.result);
        }),
        // Compare and write in the same transaction. An open photograph in
        // another tab must not get replaced without the player's knowledge.
        change:(id,previous,next)=>transaction('readwrite',(table,set,abort)=>{
          const entry=table.get(id);
          entry.onsuccess=()=>{
            const current=validate(entry.result);
            if((current?.stamp??null)!==previous){set({conflict:true,current});return;}
            try{
              if(next)table.put(next);else table.delete(id);
              set({current:next,conflict:false});
            }catch{abort();}
          };
        }),
        close:()=>db.close()
      });
    };
  });
}

export function createAlbum(access=openPrintStore) {
  const entries=new Map();
  let db=null,loading=null;
  let queue=Promise.resolve();
  function task(work) {
    const next=queue.then(work);
    queue=next.catch(()=>{});
    return next;
  }
  async function load(){
    const rows=await db.read();
    entries.clear();
    for(const entry of rows){
      const record=validate(entry);
      if(record)entries.set(record.id,record);
    }
  }
  async function init(){
    try{
      db=await access();
      await load();
    }catch{
      db?.close?.();db=null;
    }
  }
  function ready(refresh=false) {
    if(!loading)loading=task(init);
    else if(refresh)return task(async()=>{if(db)await load();});
    return loading;
  }
  function get(id){return entries.get(id)||null;}
  function change(id,shot,previous) {
    if(!pages.has(id)||previous===undefined||!(previous===null||Number.isSafeInteger(previous))||
      (shot!==null&&!isShot(shot)))return Promise.reject(new Error('Снимок недоступен'));
    ready();
    return task(async()=>{
      if((get(id)?.stamp??null)!==previous)return {conflict:true,current:get(id)};
      const stamp=Math.max(1,Date.now(),(previous||0)+1);
      const next=shot?validate({...shot,id,stamp,version:1}):null;
      if(shot&&!next)throw new Error('Снимок недоступен');
      const result=db?await db.change(id,previous,next):{conflict:false,current:next};
      const current=validate(result.current);
      if(current&&current.id===id)entries.set(id,current);
      else entries.delete(id);
      return {conflict:result.conflict,current};
    });
  }
  return {ready,get,change,get size(){return entries.size;},get persistent(){return !!db;}};
}
