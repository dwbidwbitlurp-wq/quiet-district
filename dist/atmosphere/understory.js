import {smooth} from './math.js';

const CELL=6;
const key=(x,z)=>Math.floor(x/CELL)*8192+Math.floor(z/CELL);

// Ecological shade, not lighting: test once while planting, so it remains
// stable on a phone or with shadows disabled. The footprint is the turf
// under the whole crown, not a directional shadow that follows the sun.
export function makeUnderstory(){
  const cells=new Map();
  function add(x,z,radius,shade=1){
    const corona=radius*1.22;
    const tree={x,z,radius,shade};
    for(let i=Math.floor((x-corona)/CELL);i<=Math.floor((x+corona)/CELL);i++){
      for(let j=Math.floor((z-corona)/CELL);j<=Math.floor((z+corona)/CELL);j++){
        const id=i*8192+j;
        if(!cells.has(id))cells.set(id,[]);
        cells.get(id).push(tree);
      }
    }
  }
  function at(x,z){
    let light=1;
    const crowns=cells.get(key(x,z));
    if(crowns)for(const tree of crowns){
      const d=Math.hypot(tree.x-x,tree.z-z)/tree.radius;
      light*=1-.88*tree.shade*(1-smooth(.34,1.22,d));
    }
    return 1-light;
  }
  return {add,at};
}
