import {random, TAU, RIDGE_ARC, RIDGE_TOP} from './math.js';
import {setSoftwareMountain, adjustSoftwareRidge} from './softwareSky.js';

// Two layers of high stratus and a distant irregular alpine ridge. All colours
// are linear in this shader. The haze is balanced against the world's fog.
const skyVertex = `
varying vec3 vRay;
void main(){
  vRay = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix)*position,1.0);
  gl_Position = p.xyww;
}`;
const skyFragment = `
varying vec3 vRay;
uniform float time;
uniform vec3 sunDirection;
uniform sampler2D seedMap;
uniform sampler2D ridgeMap;
uniform vec2 ridgeScale;
uniform bool reliefReady;
uniform float airGold;
uniform float ridgePresence;
float noiseAt(vec2 uv) { return texture2D(seedMap,uv*(1.0/128.0)).r; }
float clouds(vec2 p) {
  return noiseAt(p)*.51 + noiseAt(2.07*p+3.46)*.28
       + noiseAt(4.21*p+17.9)*.145 + noiseAt(8.43*p)*.065;
}
float summit(float x,float at,float top,float slope){
  return top - abs(x-at)*slope;
}
void main() {
  vec3 d=normalize(vRay);
  float e=max(0.,d.y);
  float sunlight=clamp(dot(d,sunDirection),0.,1.);
  vec2 dome=d.xz/(e+.24);
  vec2 center=vec2(57.4,22.87);
  vec2 layer=dome*2.7 + center + vec2(time*.004, time*.001);
  float n=clouds(layer);
  float v=clouds((dome+vec2(-.2,.3))*4.8 + center + vec2(time*.006,0.));
  float stratus=smoothstep(.15,.83,n*.56+v*.44);
  vec3 horizon = mix(vec3(.775,.761,.803), vec3(.84,.80,.757), airGold);
  vec3 highCloud = mix(vec3(.394,.48,.56),vec3(.80,.797,.78),stratus);
  vec3 sky=mix(horizon, highCloud,smoothstep(.045,.94,e));
  sky+=vec3(.08,.069,.042)*sunlight*sunlight + vec3(.23,.188,.119)*pow(sunlight,21.);
  sky+=vec3(.16,.122,.071)*pow(sunlight,153.) + vec3(.66,.53,.27)*pow(sunlight,950.);
  // A snowfield behind the skyline, kept hazy so the buildings read in front.
  if(d.z<-.16 && e<.80 && d.y>-.025){
    float x=atan(d.x,-d.z);
    float y=d.y;
    if(reliefReady){
      vec2 uv=vec2(x,y)*ridgeScale+vec2(.5,0.);
      vec4 ridge=texture2D(ridgeMap,clamp(uv,vec2(0.),vec2(1.)));
      float mixRange=ridgePresence*(1.-.19*stratus);
      sky=mix(sky,ridge.rgb,ridge.a*mixRange);
    }else{
    float base=max(summit(x,-.35,.565,.64), summit(x,-.04,.43,.48));
    base=max(base,summit(x,-.73,.362,.67));
    base=max(base,summit(x,.47,.29,.43));
    vec2 xp=vec2(x*19.,58.7);
    base+=.082*(noiseAt(xp)-.5)+.035*(noiseAt(xp*2.8)-.5)+.018*(noiseAt(xp*7.)-.5)+.008*(noiseAt(xp*16.)-.5);
    float relief=base-y;
    float snowRim=smoothstep(-.003,.014,relief)*smoothstep(.01,.13,e);
    vec2 ridgeUV=vec2((x+y*.52)*35.,y*8.)+vec2(-13.,31.);
    float gully=noiseAt(ridgeUV)*.56 + noiseAt(ridgeUV*2.46)*.27 + noiseAt(ridgeUV*4.8)*.16;
    float scree=clouds(vec2(x+y*.27,y)*94.+27.);
    float snow=smoothstep(.30,.70,gully*.88+scree*.76-relief*1.52);
    vec3 rock=mix(vec3(.37,.445,.527),vec3(.60,.637,.693),scree);
    vec3 mountains=mix(rock,vec3(.786,.77,.799),snow);
    float m=ridgePresence*(1.-.40*stratus);
    sky=mix(sky,mountains,snowRim*m);
    }
  }
  sky=mix(sky,vec3(.55,.596,.576),smoothstep(.04,.40,-d.y));
  gl_FragColor=vec4(sky,1.);
  #include <colorspace_fragment>
}`;
export function makeSky(T, scene, sunlight,ctx) {
  const rng=random(0xdacada);
  const values=new Uint8Array(128*128);
  for(let i=0;i<values.length;i++) values[i]=Math.floor(rng()*256);
  const noise = new T.DataTexture(values,128,128,T.RedFormat);
  noise.magFilter=T.LinearFilter;
  noise.minFilter=T.LinearFilter;
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.needsUpdate=true;
  const u={time:{value:0}, sunDirection:{value:sunlight.clone().normalize()},
    seedMap:{value:noise},airGold:{value:0},ridgePresence:{value:.1},
    ridgeMap:{value:noise},reliefReady:{value:false},
    ridgeScale:{value:new T.Vector2(.5/RIDGE_ARC,1/RIDGE_TOP)}};
  // The range is computed from an original polar heightfield at build time.
  // One lookup replaces a large number of noise samples on mobile GPUs.
  let ridgeTexture=null,released=false;
  const limit=ctx?.renderer?.capabilities?.maxTextureSize||2048;
  if(ctx?.loading&&typeof document!=='undefined'&&T.TextureLoader&&limit>=1280){
    try {
      const small=ctx.mobile||ctx.quality==='low'||limit<2048;
      const url=small?new URL('./alpine-compact.webp',import.meta.url):new URL('./alpine.webp',import.meta.url);
      ridgeTexture=new T.TextureLoader(ctx.loading).load(url.href,tex=>{
        if(released)return;
        if(ctx.software||ctx.renderer?.software){
          setSoftwareMountain(tex.image);
        }else{
          tex.colorSpace=T.SRGBColorSpace;
          tex.name='Горный хребет';
          u.ridgeMap.value=tex;u.reliefReady.value=true;
        }
        ctx.invalidate?.();
      },undefined,()=>{u.reliefReady.value=false;});
    }catch{u.reliefReady.value=false;}
  }
  const mat = new T.ShaderMaterial({
    uniforms:u, vertexShader: skyVertex, fragmentShader: skyFragment,
    side:T.BackSide, depthWrite:false, depthTest:true,
    toneMapped:false, fog:false
  });
  const mesh = new T.Mesh(new T.BoxGeometry(2,2,2),mat);
  mesh.name='Небо · предгорье';
  mesh.renderOrder=990;   // after opaque geometry, before transparent haze
  mesh.frustumCulled=false;
  mesh.raycast=()=>{};
  scene.add(mesh);
  return {
    mesh,
    update(t,local){
      u.time.value=t;
      u.airGold.value=local.chapel*.72+local.hall*.67;
      // Low clouds hang over the street and behind the glade. They soften
      // the far snowfields without washing out the nearer glass and trees.
      const ridge=(.43+.58*local.park)*(1-.78*Math.max(local.street,local.mist));
      u.ridgePresence.value=ridge;
      if(ctx?.software||ctx?.renderer?.software)adjustSoftwareRidge(ridge);
    },
    dispose(){
      released=true;ridgeTexture?.dispose();
      scene.remove(mesh);
      mesh.geometry.dispose(); mat.dispose(); noise.dispose();
    }
  };
}

const moteVertex = `
uniform float t;
attribute vec4 drift;
varying float vOpacity;
varying float vGold;
uniform float strength;
void main(){
  vec3 p=position;
  float k=drift.x;
  p.x+=sin(t*.19+k)*.45+t*.061;
  p.z+=cos(t*.17+k)*.38;
  p.y+=.24*sin(k+t*.63)+t*.017;
  p = mod(p-cameraPosition+vec3(12.,4.,12.),vec3(24.,8.,24.))-vec3(12.,4.,12.);
  float d=max(.001,length(p));
  vec4 mv = viewMatrix*vec4(p+cameraPosition,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp((drift.y+.6)*14./max(.65,-mv.z),1.,5.);
  float faceSun=max(0.,dot(p/d,vec3(.654,.596,-.462)));
  float scatter=.74+.92*faceSun*faceSun*faceSun;
  float edge=(1.-smoothstep(6.6,11.8,d))*(1.-smoothstep(2.84,3.98,abs(p.y)));
  vOpacity=edge*smoothstep(.42,1.75,d)*strength*(.68+.26*sin(t*.71+k))*scatter;
  vGold=drift.z;
}`;
const moteFragment = `
varying float vOpacity;
varying float vGold;
void main(){
  float a=length(gl_PointCoord-.5);
  gl_FragColor=vec4(mix(vec3(.88,.9,.80),vec3(1.,.79,.44),vGold),vOpacity*(1.-smoothstep(.06,.50,a)));
  #include <colorspace_fragment>
}`;

// Pollen is almost invisible except against the shadowed door frames.
export function makeMotes(T,scene) {
  const rng=random(0x9fe5cd);
  const count=178;
  const points=[],drifts=[];
  for(let i=0;i<count;i++){
    points.push((rng()-.5)*24,(rng()-.5)*8,(rng()-.5)*24);
    drifts.push(rng()*TAU,rng(),rng(),rng());
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('drift',new T.Float32BufferAttribute(drifts,4));
  const uni={t:{value:0},strength:{value:.22}};
  const mat=new T.ShaderMaterial({
    vertexShader:moteVertex,fragmentShader:moteFragment,
    uniforms:uni,transparent:true,depthWrite:false,depthTest:true,toneMapped:false,
    blending:T.AdditiveBlending
  });
  const particles=new T.Points(geo,mat);
  particles.name='Пыльца';
  particles.frustumCulled=false;
  particles.raycast=()=>{};
  scene.add(particles);
  return {
    update(t,local){
      uni.t.value=t;
      // Interiors already carry fine, localized particles in light shafts.
      // Only a few much larger airborne seeds drift across the thresholds.
      uni.strength.value=(.19+.085*local.park)*(1-.67*Math.max(local.hall,local.chapel));
    },
    setQuality(q){
      particles.visible=q!=='low';
      geo.setDrawRange(0,q==='high'?count:88);
    },
    dispose(){scene.remove(particles); mat.dispose(); geo.dispose();}
  };
}
