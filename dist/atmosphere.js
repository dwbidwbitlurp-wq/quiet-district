import {makeSky, makeMotes} from './atmosphere/sky.js';
import {makeSound} from './atmosphere/sound.js';
import {makeFlora} from './atmosphere/flora.js';
import {loadFoliage} from './atmosphere/atlas.js';
import {loadBark} from './atmosphere/wood.js';
import {makeSwifts} from './atmosphere/swifts.js';
import {clamp, localAir, smooth} from './atmosphere/math.js';
import {SKY_HORIZON, SUN_VECTOR} from './atmosphere/weather.js';

export function buildAtmosphere(ctx) {
  const {THREE:T,scene,camera,renderer} = ctx;
  ctx.vegetation ??= [];
  const qualityNames = ['low','medium','high'];
  let quality, flora, done=false, visualClock=0, previousElapsed=0, mist=0;
  const env = new T.HemisphereLight(0xbeccd0,0x8e8673,1.65);
  env.name='Небесный свет';
  const sun = new T.DirectionalLight(0xffe0aa,2.2);
  sun.name='Свет за облаками';
  const ray = new T.Vector3(...SUN_VECTOR);
  sun.target.position.set(0,5,-16);
  sun.position.copy(ray).multiplyScalar(2.15).add(sun.target.position);
  env.position.set(0,1,0);
  scene.add(env,sun,sun.target);
  const oldBackground=scene.background, oldFog=scene.fog;
  scene.background=new T.Color(SKY_HORIZON);
  const fog=scene.fog=new T.FogExp2(0xd5d9d9,.01625);
  const fogDay=new T.Color(0xd5d9d9), fogPark=new T.Color(0xcfd9e0);
  const fogAmber=new T.Color(0xe7d2b1), fogMist=new T.Color(0xe4e7e5);
  const view=new T.Vector3(0,0,-1);
  const shadow=sun.shadow;
  Object.assign(shadow.camera,{left:-67, right:67, top:51,bottom:-51,near:1.2,far:206});
  shadow.camera.updateProjectionMatrix();
  shadow.normalBias=.038;
  shadow.bias=-.0002;
  shadow.radius=1.5;
  shadow.autoUpdate=false;
  shadow.needsUpdate=true;
  const sky=makeSky(T,scene,ray,ctx);
  const motes=makeMotes(T,scene);
  const swifts=makeSwifts(ctx);
  const atlas=loadFoliage(ctx);
  const bark=loadBark(ctx);
  const sound=makeSound(ctx);
  if(renderer){
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.15;
    renderer.outputColorSpace=T.SRGBColorSpace;
    if(renderer.shadowMap)renderer.shadowMap.type=T.PCFSoftShadowMap;
  }
  // A restored WebGL context has a new texture manager. Retire the sun
  // targets before the same LightShadow is used by a second manager.
  function releaseShadows(){
    shadow.map?.dispose();
    shadow.mapPass?.dispose();
    shadow.map=shadow.mapPass=null;
    shadow.needsUpdate=true;
  }
  const canvas=renderer?.isWebGLRenderer?renderer.domElement:null;
  canvas?.addEventListener?.('webglcontextlost',releaseShadows);
  function setQuality(q='high') {
    if(!qualityNames.includes(q))q='medium';
    if(q===quality) return;
    quality=q;
    if(renderer?.shadowMap){
      renderer.shadowMap.enabled=q!=='low';
      const maxRes=renderer.capabilities?.maxTextureSize || 2048;
      const res=Math.min(maxRes,q==='high'?2048:1024);
      // The low and medium profiles share the nominal 1024 size. A change
      // between them must still free the unused colour and depth surfaces.
      if(q==='low'||shadow.mapSize.x!==res){
        releaseShadows();
        shadow.mapSize.set(res,res);
      }
    }
    sun.castShadow=q!=='low';
    shadow.needsUpdate=true;
    motes.setQuality(q);
    swifts.setQuality(q);
    flora?.setQuality(q);
  }
  setQuality(ctx.quality||'high');

  // World components append plant anchors to ctx.vegetation during setup.
  // Bake once, after all entrances, vehicle footprints and paths are known.
  function finishWorld(){
    if(done)return;
    const made=makeFlora(ctx,atlas,bark);
    flora=made;
    flora.setQuality(quality);
    shadow.needsUpdate=true;
    done=true;
  }
  // Called before the first upload/CPU packing, after the loader deadline.
  // Pending requests can still complete; keep the original Texture objects.
  function repairAssets(){
    for(const tex of [atlas,bark]){
      if(tex&&(!tex.image?.width||!tex.image?.height))tex.userData?.softwareFallback?.();
    }
  }
  function update(elapsed=0,dt=.0167) {
    // Pausing wind must not teleport the canopy, pollen and clouds to a
    // different pose. Camera-dependent culling and fog remain responsive.
    if(Number.isFinite(elapsed)){
      if(ctx.settings?.motion!==false)
        visualClock=elapsed<previousElapsed?elapsed:visualClock+elapsed-previousElapsed;
      previousElapsed=elapsed;
    }
    const t=visualClock;
    const p=camera?.position||{x:0,z:32};
    const a=localAir(p.x,p.z);
    const inside=Math.max(a.hall,a.chapel);
    // Bounce off the pale, rain-washed frontages. This does not alter the
    // camera exposure selected by the player or the warm light indoors.
    // Leaf and wall shade have a cooler sky bounce; only the direct break
    // in the clouds keeps its amber. This leaves real light contrast before
    // the film response, including in the low setting.
    env.intensity=1.65+.445*a.street+.08*a.park-.16*a.alley-.15*a.grove;
    sun.intensity=2.28+.17*a.street+.06*a.park;
    // A bank of light mist sits across the far side of the opening. It
    // thins as the player walks through or turns back toward the greenhouse.
    if(a.clearing)camera?.getWorldDirection?.(view);
    a.mist=mist=a.clearing*smooth(.18,.91,-view.z);
    fog.color.copy(fogDay).lerp(fogPark,a.park).lerp(fogAmber,.34*a.chapel+.10*a.hall).lerp(fogMist,a.mist);
    // The wind clears the western bank and opens a narrow sightline under
    // the footbridge. Keep the warm room and the glade's mist independent.
    const bank=smooth(-29,-40,p.z)*smooth(1,-6,p.x)*(1-a.hall);
    const day=.01565-.0044*a.street-.0042*a.park-.0024*bank;
    // Retain broad damp air, but move the luminous part behind the arch
    // into the directional pocket. The direct/low renderer keeps the
    // established average because it cannot integrate a separate layer.
    const pocket=ctx.software||(quality!=='low'&&ctx.lens?.supported===true&&ctx.settings?.lens!==false);
    fog.density=clamp(day+a.grove*.0035-inside*.0041+(pocket?.0016:.0123)*a.mist,.008,.039);
    if(!ctx.software&&(ctx.lens?.supported===false||quality==='low'||ctx.settings?.lens===false))
      fog.density+=.0032*a.mist+.0009*a.street;
    sky.update(t,a);
    motes.update(t,a);
    swifts.update(t);
    flora?.update(t,p,!!(sun.castShadow&&shadow.needsUpdate));
    sound.update(a);
  }
  function dispose() {
    scene.remove(env,sun,sun.target);
    if(scene.fog===fog)scene.fog=oldFog;
    scene.background=oldBackground;
    canvas?.removeEventListener?.('webglcontextlost',releaseShadows);
    shadow.dispose?.();
    sky.dispose();motes.dispose();swifts.dispose();sound.dispose();
    if(flora)flora.dispose();else {atlas.dispose();bark?.dispose();}
  }
  return {
    finishWorld, repairAssets, update, setQuality, dispose,
    unlockAudio:sound.unlockAudio, suspendAudio:sound.suspendAudio,
    setVolume:sound.setVolume, playSound:sound.playSound,
    sun, sky, fog, get flora(){return flora;},
    get mist(){return mist;},
    get brushTrail(){return flora?.brushTrail;},
    refreshShadows(){shadow.needsUpdate=true;}
  };
}
