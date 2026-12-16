/*
 * Optional readings sit at real locations, off the three-object route.
 * Their subtle markers disappear after the first visit. The player can
 * still reread the inscription or envelope on returning to that spot.
 */
export const SEEDS = Object.freeze({
  id:'seeds', x:12.30, y:.96, z:-28.4, radius:2.33, sightTrim:0,
  label:'Осмотреть конверты', optional:true,
  heading:'У стола в оранжерее', name:'Пакетики семян',
  description:'На одном приписка: «В этом году посеем подсолнухи внутри. Прошлым летом он обкусал все шляпки. Даже самые высокие».',
  note:'В углу конверта зелёный отпечаток пальца. За северной дверью видна тропа в парк.'
});

export const FRAMES = Object.freeze({
  id:'frames',x:-18.38,y:1.97,z:-25.46,radius:4.05,sightTrim:0,lookCos:.79,
  hintCos:.82,hintRange:4.05,markerOffset:.13,
  label:'Рассмотреть фотографии',optional:true,
  heading:'Над диваном',name:'Три фотографии',
  description:'Оранжерея, часовня и каменный мостик. На самом маленьком снимке едва видна карандашная стрелка к воде.',
  note:'Под рамкой надпись: «Здесь папа впервые посадил меня на плечи».'
});

export const OBSERVATIONS=Object.freeze([SEEDS,FRAMES]);

export function installObservations(ctx,read){
  const readIds=ctx.observed=new Set();
  const items=OBSERVATIONS.map(entry=>({
    ...entry,read:false,
    action(){
      if(ctx.mode!=='play')return false;
      this.read=true;
      readIds.add(entry.id);
      read(entry);
      return true;
    }
  }));
  ctx.interactables.push(...items);
  return {
    reset(completed=[]){
      readIds.clear();
      for(const item of items){
        item.read=completed.includes(item.id);
        if(item.read)readIds.add(item.id);
      }
    }
  };
}
