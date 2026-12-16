// These are ordinary walkable places, not more story objectives. Never
// append them to clues/interactables, nor turn their visit into a save flag.
export const VIEWPOINTS=Object.freeze([
  {
    id:'greenhouse',name:'Старая оранжерея',x:9.5,z:-26.5,
    description:'В проёмах крыши разрослась зелень. У восточной стены сохранился стол садовника.'
  },
  {
    id:'dock',name:'Настил у воды',x:-14.08,z:-46.25,
    description:'Отсюда видны дальний берег и просвет между деревьями. Присмотритесь к нему.'
  },
  {
    id:'bridge',name:'Каменный мостик',x:-26.388,z:-49.66,
    description:'С мостика видна поляна за прудом. Над ручьём на камне высечен цветок.'
  },
  {
    id:'nursery',name:'Тропа садовника',x:-16.95,z:-41.8,
    description:'В траве у берега осталась выцветшая табличка с листом. Здесь тихо: через воду видны деревья дальнего берега.'
  }
].map(place=>Object.freeze({...place,area:place.name,radius:1.10,walkTo:true})));
const NONE=Object.freeze([]);
export function openViewpoints(ctx) {
  return ctx.found?.has('giraffe')?VIEWPOINTS:NONE;
}
