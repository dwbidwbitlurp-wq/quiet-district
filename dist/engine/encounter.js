import {clamp} from './physics.js';
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

/**
 * Follow the face as the visitor bows. This is a soft, opt-out framing aid,
 * not a cutscene. No translation, teleport or change to the user's lens is
 * allowed. Camera input or walking away immediately returns full control.
 */
export function createEncounter(ctx){
  const target=new ctx.THREE.Vector3();
  let active=false, age=0, x=0, z=0, yaw=0, pitch=0;
  let movement=0;
  function cancel(){active=false;}
  function start(item=ctx.giraffe?.interaction) {
    const p=ctx.player;
    active=Boolean(item?.id==='giraffe' && ctx.giraffe?.face && ctx.settings.motion!==false &&
                   ctx.settings.follow!==false && ctx.mode==='play');
    if(!active)return;
    age=movement=0;
    x=p.x;z=p.z;
    yaw=p.yaw;pitch=p.pitch;
  }
  function update(dt){
    if(!active)return;
    const {camera,player:p,giraffe,mode,settings}=ctx;
    movement+=Math.abs(wrap(yaw-p.yaw))+Math.abs(pitch-p.pitch);
    if((mode!=='play'&&mode!=='finale')||settings.motion===false||settings.follow===false||
        movement>.012||Math.hypot(x-p.x,z-p.z)>.48||!giraffe?.face||age>7.45) {
      cancel();return;
    }
    age+=dt;
    const face=giraffe.face;
    const sphere=face.geometry.boundingSphere;
    if(!sphere){cancel();return;}
    target.copy(sphere.center);
    face.localToWorld(target);
    target.sub(camera.position);
    const distance=target.length();
    const d=Math.hypot(target.x,target.z);
    if(distance<.45){cancel();return;}
    // Protect the horns at close range. At leisure distance the visitor
    // looks into the picture, with room below for the player's hand.
    const proj=camera.projectionMatrix.elements;
    const basePitch=Math.atan2(target.y,d);
    const tx=clamp(.89-proj[0]*sphere.radius/distance,0,.12);
    const ty=clamp(.91-proj[5]*sphere.radius/distance,0,.38);
    const targetYaw=Math.atan2(-target.x,-target.z)+Math.atan2(tx,proj[0]*Math.max(.5,Math.cos(basePitch)));
    const targetPitch=clamp(basePitch-Math.atan2(ty,proj[5]),-1.42,1.42);
    const rate=clamp(age/.25,.12,1);
    const coast=clamp((7.45-age)/.43,0,1);
    const maxTurn=dt*1.94*rate*coast;
    const correction=(1-Math.exp(-7.5*dt))*rate*coast;
    // If the animal reaches directly over the player's shoulder, azimuth
    // becomes undefined at the zenith. Look up rather than spinning around.
    const overhead=clamp((d-.05)/.40,0,1);
    const dx=clamp(wrap(targetYaw-p.yaw)*correction,-maxTurn,maxTurn)*overhead;
    const dy=clamp((targetPitch-p.pitch)*correction,-maxTurn,maxTurn);
    p.aim(dx,dy);
    yaw=p.yaw;pitch=p.pitch;
    p.syncCamera(settings);
  }
  return {start,cancel,update,get active(){return active;}};
}
