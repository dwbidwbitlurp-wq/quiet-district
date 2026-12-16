/*
 * Original in-game compositions, not camera nodes or teleport points in
 * the shipped world. The same poses are used to verify both renderers.
 * Units: metres in the district, vertical photo FOV in whole degrees.
 */
export const fieldViews={
  street:{x:0,z:32,target:[0,1.93,14],fov:64,page:'street'},
  canopy:{x:7.085,z:-36.95,crouch:true,target:[5.7963,3.8422,-47.6],fov:36,page:'meadow'},
  windows:{x:-12.17,z:-25.5,crouch:true,yaw:-.114,pitch:.09,fov:92,light:55,page:'home'},
  chapel:{x:6.9,z:-10.53,crouch:true,yaw:-1.13377,pitch:.04296,fov:64,light:72,page:'chapel'},
  water:{x:-5.116,z:-42.006,yaw:.034,pitch:.275,fov:74,page:'park',after:12.60},
  alley:{x:-12.06,z:-3.96,target:[-16.319,2.635,-11.817],fov:64,page:'alley'},
  fan:{x:-17.579,z:-25.797,crouch:true,yaw:-1.249,pitch:.106,fov:64,light:78,page:'home'}
};
// Optional alternative viewpoints to verify the north bank, the approach
// and the same two openings from another part of the room.
export const alternatives={
  near:{x:7.085,z:-38.43,crouch:true,yaw:.13962,pitch:.29187,fov:38,page:'meadow'},
  dapple:{x:7.085,z:-37.85,crouch:true,target:[5.7963,3.8422,-47.6],fov:36,page:'meadow'},
  jetty:{x:-14.9,z:-38.09,yaw:-.125,pitch:.271,fov:71,page:'park',after:12.60},
  side:{x:-16.77,z:-23.12,crouch:true,yaw:-.816,pitch:.104,fov:60,light:62,page:'home'},
  parlor:{x:-13.873,z:-25.76,crouch:true,yaw:-.44794,pitch:.109,fov:90,light:55,page:'home'},
  entrance:{x:-15.47,z:-22.76,yaw:-.570238,pitch:.054843,fov:60,page:'home'},
  arch:{x:7.7,z:-38.58,crouch:true,target:[5.31,4.27,-47.6],fov:42,page:'meadow'},
  foliage:{x:-12.58,z:-5.078,target:[-16.319,2.635,-11.817],fov:68,page:'alley'},
  towers:{x:-6.089,z:-42.152,target:[-3.18,7.867,-64.117],fov:64,page:'park',after:12.60},
  dock:{x:-14.08,z:-46.41,target:[-5.8,4.2,-69.1],fov:54,page:'park',after:12.60}
};

export function placeField(ctx,view) {
  const {x,z,crouch}=view,player=ctx.player;
  player.place({x,z},!!crouch);
  if(player.x!==x||player.z!==z)throw new Error('Photo spot is not clear: '+[x,z]);
  aimField(ctx,view);
}

export function aimField(ctx,view) {
  const {player}=ctx,{x,z}=player;
  let {yaw=0,pitch=0,target}=view;
  if(target){
    const dx=x-target[0],dz=z-target[2];
    yaw=Math.atan2(dx,dz);
    pitch=Math.atan2(target[1]-player.standing-player.floor,Math.hypot(dx,dz));
  }
  player.aim(yaw-player.yaw,pitch-player.pitch);
  player.syncCamera(ctx.settings);
}
