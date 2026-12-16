import {clamp} from './physics.js';
const PITCH_LIMIT=1.34; // keep room to decelerate before Walker's hard stop
const ease=(lo,hi,x)=>{
  const t=clamp((x-lo)/(hi-lo),0,1);
  return t*t*(3-2*t);
};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

/**
 * Follow the face as the visitor bows. This is a soft, opt-out framing aid,
 * not a cutscene. No translation, teleport or change to the user's lens is
 * allowed. Camera input or walking away immediately returns full control.
 */
export function createEncounter(ctx){
  const target=new ctx.THREE.Vector3();
  let active=false, age=0, x=0, z=0, yaw=0, pitch=0;
  let movement=0, pan=0, tilt=0;
  function setActive(value){
    active=value;
    ctx.giraffe?.gesture?.assist?.(active);
  }
  function cancel(){setActive(false);}
  function start(item=ctx.giraffe?.interaction) {
    const p=ctx.player;
    setActive(Boolean(item?.id==='giraffe' && ctx.giraffe?.face && ctx.settings.motion!==false &&
                     ctx.settings.follow!==false && ctx.mode==='play'));
    if(!active)return;
    age=movement=pan=tilt=0;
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
    const tx=clamp(.89-proj[0]*sphere.radius/distance,0,.12);
    const ty=clamp(.91-proj[5]*sphere.radius/distance,0,.38);

    // Directly overhead a few centimetres of drift can reverse the bearing.
    // Yield yaw there and compensate pitch in the current viewing plane.
    // A tall phone has less spare room at the sides than a landscape lens.
    const span=d/distance;
    const bearing=wrap(Math.atan2(-target.x,-target.z)-p.yaw);
    const vertical=Math.atan2(target.y,d*Math.cos(bearing));
    const framing=span*Math.max(.6,proj[0]*Math.min(1.4,.6*proj[0]));
    // A zoomed portrait lens still needs a little lead on the way back.
    const retain=.3*ease(2.4,4,proj[0]);
    const align=ease(.10,.45,framing)*(1-ease(4,5,age)*(1-retain));
    // As the face lifts away, let it move within the shot. Resume panning
    // near the sides or the pitch limit, never at the pole itself.
    const across=Math.abs(Math.sin(bearing))*span*proj[0];
    const over=Math.max(0,Math.abs(vertical)-PITCH_LIMIT)*proj[5];
    const edge=ease(.40,.74,Math.max(across,over))*ease(0,.10,span);
    const offset=Math.atan2(tx,proj[0]*Math.max(.5,span));
    const base=vertical+(Math.atan2(target.y,d)-vertical)*align;
    const dx=wrap(bearing+align*offset)*Math.max(align,edge);
    const dy=clamp(base-Math.atan2(ty,proj[5]),-PITCH_LIMIT,PITCH_LIMIT)-p.pitch;

    // Share one angular speed and acceleration budget between pan and tilt.
    // Use the step midpoint so even a fast display has a gentle first frame.
    const rate=ease(0,.23,age-.5*dt)*clamp((7.45-age)/.43,0,1);
    const follow=(1-Math.exp(-7.5*dt))/Math.max(.0001,dt);
    const gain=rate*Math.min(follow,1.94/Math.max(.0001,Math.hypot(dx,dy)));
    const da=dx*gain-pan, db=dy*gain-tilt;
    const k=Math.min(1,13*dt/Math.max(.0001,Math.hypot(da,db)));
    pan+=da*k;tilt+=db*k;
    p.aim(pan*dt,tilt*dt);
    yaw=p.yaw;pitch=p.pitch;
    p.syncCamera(settings);
  }
  return {start,cancel,update,get active(){return active;}};
}
