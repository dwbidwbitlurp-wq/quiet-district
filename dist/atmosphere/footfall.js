const release=.215;
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);

// One transient footprint driven by the same real step event as water and
// sound, including in a muted walk. No per-plant state or new geometry.
export function makeBladeSteps(ctx){
  if(ctx.mobile||ctx.software||!ctx.renderer?.isWebGLRenderer||ctx.renderer.software)return null;
  const value=new ctx.THREE.Vector4(0,0,0,0);
  let high=false,pending=false,last=NaN,start=NaN;
  let x=0,z=0,gain=0,inverse=0;
  let playerX=0,playerZ=0;
  const enabled=()=>high&&ctx.mode==='play'&&ctx.settings?.motion!==false&&!ctx.settings?.battery;
  function clear(){
    pending=false;start=last=NaN;
    if(value.z!==0||value.w!==0)value.set(0,0,0,0);
  }
  function strike(px,pz,fast){
    const p=ctx.player;
    if(!enabled()||!p||!Number.isFinite(px+pz+p.x+p.z)||p.crouched||p.floor>.19)return;
    const dx=px-p.x,dz=pz-p.z;
    if(dx*dx+dz*dz>.20)return;
    x=px;z=pz;pending=true;
    playerX=p.x;playerZ=p.z;
    const radius=fast?.41:.37;
    inverse=1/(radius*radius);
    gain=fast?.85:.76;
  }
  function setQuality(q){
    const next=q==='high';
    if(high===next)return;
    clear();high=next;
    if(high)ctx.grassSole=strike;
    else if(ctx.grassSole===strike)delete ctx.grassSole;
  }
  function update(t){
    if(!high)return;
    if(!enabled()||!Number.isFinite(t)||t<last){
      clear();return;
    }
    const p=ctx.player;
    if(!p||p.crouched||p.floor>.19||(p.walkCycle===0&&p.amplitude===0)){
      clear();return;
    }
    if(pending){
      pending=false;
      // The sound event precedes this frame's scene update. A short ramp
      // starts a fraction into the step without snapping the blade tips.
      start=t-(Number.isFinite(last)?Math.min(.012,.85*(t-last)):.008);
    }
    const age=t-start;
    if(age>=0&&age<release&&p){
      const dx=p.x-playerX,dz=p.z-playerZ;
      if(dx*dx+dz*dz<1.78){
        const pressure=gain*smooth(age/.031)*smooth((release-age)/(release-.031));
        value.set(x,z,pressure,inverse);
      }else clear();
    }else if(Number.isFinite(start)){
      start=NaN;
      if(value.z!==0||value.w!==0)value.set(0,0,0,0);
    }
    last=t;
  }
  function dispose(){setQuality('low');}
  return {uniform:{value},setQuality,update,dispose};
}
