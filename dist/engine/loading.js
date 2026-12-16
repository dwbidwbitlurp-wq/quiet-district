/**
 * Hold a single ticket open during synchronous scene construction. Early
 * textures may already have loaded while a later district is still building.
 * Progress and warnings belong to one load, even if an old request arrives
 * after the player has entered the city.
 */
export function createAssetQueue(THREE,progress,timers=globalThis) {
  const marker='world', problems=new Set();
  let resolve,built=false,closed=false,timer,previous=-1,late=null,timedOut=false;
  const done=new Promise(finish=>{resolve=finish;});
  function settle(timeout=false){
    if(closed)return;
    closed=true;timedOut=timeout;
    if(timer!==undefined)timers.clearTimeout(timer);
    if(timeout)problems.add('Превышено время ожидания');
    resolve([...problems]);
  }
  const manager=new THREE.LoadingManager(
    ()=>settle(),
    (_item,loaded,total)=>{
      if(closed){
        // Successful late replacements can reach WebGL immediately. Give
        // the phone a chance to budget them before the next texture upload,
        // without ever reopening the progress indicator.
        if(timedOut)late?.();
        return;
      }
      if(!built||!total)return;
      const next=Math.round(75+loaded/total*13);
      if(next<=previous)return;
      progress(next,'Материалы');
      previous=next;
    },
    url=>{if(!closed)problems.add(url);}
  );
  manager.itemStart(marker);
  function finish(){
    if(!built){
      built=true;
      timer=timers.setTimeout(()=>settle(true),35000);
      manager.itemEnd(marker);
    }
    return done;
  }
  return {manager,finish,onLate(handler){late=handler;},get timedOut(){return timedOut;}};
}

/** A stalled TextureLoader has no onError callback yet. Give each artist
 * a chance to supply their painted fallback before mesh upload / CPU bake.
 * A failed optional replacement must not suppress the other districts. */
export function repairAssets(ctx) {
  const errors=[];
  for(const name of ['air','street','interiors','giraffe']){
    try {ctx[name]?.repairAssets?.();}
    catch(error){errors.push(name+': '+String(error?.message||error));}
  }
  return errors;
}
