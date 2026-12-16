/*
 * The objects stay in the world: we read the page in the satchel, the
 * writing on a folded wing, etc. The hand briefly catches the paper and
 * the journal opens from that point. This does not own collection, the
 * camera, input, or the clock running the rest of the world.
 */
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u);};

// Offset from the gameplay marker to the visible paper. Grip is gentler
// on the crane than on the exposed corner of a tightly packed notebook.
const touches={
  // The calf's neck above the drawn trees, on the exposed notebook page.
  alley:[.09377,.10701,.21115,.96,-5],
  home:[.134,.043,-.043,.87,3.8],
  // A pencil stroke on the middle line of the folded wing.
  chapel:[-.14845,.14412,.04876,.56,5.6],
  // The green fingerprint on the top packet, not the table's centre.
  seeds:[.0473,-.0278,.1712,.79,-3.5],
  frames:[0,0,0,0,2.4]
};

export function createPickup(ctx,card) {
  const {THREE:T,camera:cam}=ctx;
  const arm=ctx.giraffe?.gesture;
  const ray=new T.Vector3(),goal=new T.Vector3(),tip=new T.Vector3();
  const axis=new T.Vector3(),across=new T.Vector3(),normal=new T.Vector3();
  const shoulder=new T.Vector3(),basis=new T.Matrix4();
  let age=0,strength=0,depth=0,turn=0,fold=null;

  function cancel(){
    if(strength)arm.root.visible=false;
    strength=0;
    fold?.cancel();fold=null;
  }

  function start(item){
    cancel();
    const touch=touches[item.id];
    if(!touch||ctx.settings.motion===false||ctx.mode!=='clue'||!card?.animate)return;
    const [dx,dy,dz,grip,slant]=touch;
    cam.updateMatrixWorld();
    ray.set(item.x+dx,item.y+dy,item.z+dz).applyMatrix4(cam.matrixWorldInverse);
    depth=-ray.z;
    if(depth<=cam.near)return;
    ray.multiplyScalar(1/depth);
    // At arm's length or looking up from a crouch, bring the elbow forward
    // and down. This keeps the raised sleeve out of even an ultrawide lens
    // without changing the fingertip target or the camera's near plane.
    const tuck=1-smooth(.72,1.44,depth)*(1-smooth(-.04,.36,ray.y));
    shoulder.set(.24+.014*tuck,-.31-.05*tuck,-.052-.109*tuck);
    const projection=cam.projectionMatrix.elements;
    const x=ray.x*projection[0],y=ray.y*projection[5];
    // A picture on a wall or a note examined out of the corner of the eye
    // calls for a reading, not an arm stretching across an empty screen.
    const onScreen=Math.abs(x)<.91&&y>-.83&&y<.83&&Math.abs(ray.x)<.72&&Math.abs(ray.y)<.69;
    if(onScreen&&arm?.bend&&!arm.root.visible)strength=grip;
    turn=slant*.035;
    age=0;
    // Only the paper moves. The focused Continue button, the journal and
    // keyboard shortcuts are available immediately, even during the reach.
    // Native timing also lets the text appear if a GPU frame stalls.
    const left=clamp(x,-.78,.78)*42,top=clamp(-y,-.72,.72)*42;
    fold=card.animate([
      {transform:'translate('+left+'vw,'+top+'vh) rotate('+slant+'deg) scale(.24)',opacity:0},
      {transform:'translate('+(left*.28)+'vw,'+(top*.31)+'vh) rotate('+(slant*.35)+'deg) scale(.78)',opacity:.91,offset:.55},
      {transform:'translate(0,0) rotate(-.7deg) scale(1)',opacity:1}
    ],{delay:strength?310:0,duration:strength?435:310,easing:'cubic-bezier(.17,.61,.27,1)',fill:'backwards'});
  }

  function update(dt){
    if(!strength)return;
    if(ctx.mode!=='clue'||ctx.settings.motion===false)return cancel();
    age=Math.max(age+dt,(fold.currentTime||0)*.001);
    if(age>=.735){arm.root.visible=false;strength=0;return;}
    const reach=smooth(.008,.33,age)*(1-smooth(.418,.735,age));
    const lift=smooth(.334,.51,age)*(1-smooth(.53,.71,age));
    const grip=strength*smooth(.224,.371,age)*(1-smooth(.439,.653,age));
    const root=arm.root;
    root.visible=reach>.005;
    if(!root.visible)return;

    // Intersect the item's view ray with an arm-length sphere. A straight
    // line from the shoulder to this point keeps the sleeve's open end
    // outside the lens. Aim the index pad, not the wrist, at the writing.
    const b=shoulder.dot(ray),a=ray.lengthSq();
    const distance=(b+Math.sqrt(b*b+a*(.616**2-shoulder.lengthSq())))/a;
    goal.copy(ray).multiplyScalar(distance);
    axis.subVectors(goal,shoulder).normalize();
    normal.set(-.42,-.91,-.12);
    across.crossVectors(axis,normal).normalize();
    normal.crossVectors(across,axis);
    root.quaternion.setFromRotationMatrix(basis.makeBasis(across,axis,normal));
    root.rotateY(turn+.39*(1-reach)-.24*lift);
    arm.bend(age,reach,0,grip,tip);
    tip.applyQuaternion(root.quaternion);
    root.position.subVectors(goal,tip);
    root.position.x+=(.276-root.position.x)*(1-reach)+.024*lift;
    root.position.y+=(-.59-root.position.y)*(1-reach)+.079*lift;
    root.position.z+=(-.255-root.position.z)*(1-reach)+.045*lift;
    // Crouching right by the counter must not push the hand into the top.
    const scale=clamp((depth-.055)/(distance+.075),.49,1);
    root.position.multiplyScalar(scale);root.scale.setScalar(scale);
  }
  return {start,update,cancel,get active(){return strength>0;}};
}
