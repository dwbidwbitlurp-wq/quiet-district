import {makeReflection} from './reflection.js';
import {streetRay} from './rain-view.js';
import {crossingTexture,crossingShader} from './herd-water.js';
import {windTexture,INLET,PIER} from './water-field.js';

export function prepareWater(b,motion){
  const mirror=makeReflection(b);
  const herd=b.ctx.software?null:crossingTexture(b,mirror);
  const wind=b.ctx.software?null:windTexture(b.T);
  // prepareView aligns the shoulder after world updates. Read the same
  // surface-to-eye axis as the room shaders, even for a frozen shutter.
  const lamp={get value(){return b.ctx.flashlight?.visible?1:0;}};
  const axis={value:b.ctx.flashlight?.axis||new b.T.Vector3(0,0,1)};
  for(const kind of ['puddle','pond']){
    const T=b.T,deep=kind==='pond';
    const mat=new T.MeshBasicMaterial({color:deep?0x6f7a58:0xb8b8b5,vertexColors:true});
    mat.name='District / '+kind;
    mat.userData.softwareColor=deep?0x6f7855:0xb1b5b6;
    mat.userData.softwareRipples=motion.waves;
    const horizon=b.texture(deep?'park-reflection':'street-reflection');
    horizon.wrapT=T.ClampToEdgeWrapping;
    mat.userData.softwareReflection=horizon;
    mat.userData.softwareBank=b.texture(deep?'soil':'asphalt');
    mat.userData.softwareBlockReflection=b.texture('cross-reflection');
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{
        streetTime:motion.time,streetActive:motion.active,streetWave:{value:motion.waves},
        streetHorizon:{value:horizon},streetBank:{value:mat.userData.softwareBank},
        streetBlocks:{value:mat.userData.softwareBlockReflection},streetWind:{value:wind},
        streetMirror:mirror.map,streetProjection:mirror.matrix,streetReflect:mirror.amount,streetDrift:mirror.drift,
        streetLamp:lamp,streetAxis:axis
      });
      if(deep&&herd){
        shader.uniforms.streetCrossing=herd.map;
        shader.uniforms.streetHerd=herd.active;
      }
      shader.vertexShader='attribute float probeIndex; varying vec3 quietWorld, quietProbe;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nquietWorld=(modelMatrix*vec4(position,1.0)).xyz; quietProbe=vec3(uv,probeIndex);'
      );
      shader.fragmentShader=waterHeader+(deep?'':streetRay)+shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n'+waterLight(deep)
      );
    };
    mat.customProgramCacheKey=()=>kind+'-projected-rain-v4';
    if(deep&&wind)mat.addEventListener('dispose',()=>{wind.dispose();b.root.disposeWater?.();});
    b.mats.set(kind,mat);
  }
  return mirror.edges;
}

const waterHeader=`
varying vec3 quietWorld,quietProbe;
uniform float streetTime,streetActive,streetReflect,streetLamp,streetDrift;
uniform vec3 streetAxis;
uniform sampler2D streetCrossing;
uniform float streetHerd;
uniform vec4 streetWave[5];
uniform mat4 streetProjection;
uniform sampler2D streetHorizon,streetBank,streetBlocks,streetMirror,streetWind;
vec2 waterBearing(vec3 v){
  vec3 n=normalize(v);
  return vec2(.5+atan(n.x,-n.z)*.15915494,clamp(asin(clamp(n.y,0.,1.))*.63661977,.008,.99));
}
vec3 waterStrip(vec2 uv,float row,vec2 dx,vec2 dy){
  vec2 address=vec2(uv.x,(8.-row+clamp(uv.y,.019,.981))*.125);
  dx.y*=.125;dy.y*=.125;
  return textureGrad(streetBlocks,address,dx,dy).rgb;
}
`;

function waterLight(deep){
  return `
  vec3 eyeRay=normalize(quietWorld-cameraPosition);
  vec2 uv0=quietWorld.xz;
  float footprint=length(fwidth(uv0));
  float detail=1.-smoothstep(.013,.072,footprint);
  float phase=fract(streetTime/1024.);
  vec2 swell=texture2D(streetWind,uv0*vec2(.157,.207)+phase*vec2(8.,-31.)).rg-.5;
  vec2 chop=texture2D(streetWind,uv0*vec2(.248,.319)-phase*vec2(32.,61.)).ba-.5;
  float breeze=.777+.211*sin(dot(uv0,vec2(.921,.473))+phase*144.513262+1.23*swell.x);
  float shore=clamp(vColor.r,0.,1.);
  vec2 slope=(swell*.036+chop*(.019*detail))*breeze;
  slope*=${deep?'mix(.26,1.,smoothstep(.14,.81,shore))':'.194*mix(.19,1.,smoothstep(.19,.97,shore))'};
  // The footfall crest spreads into a faster narrow lip and slower ripples.
  // Fade detail across pixels wider than a ring to avoid distant flicker.
  float glint=0.;
  if(streetActive>.5){
    float aa=1.-smoothstep(.043,.106,footprint);
    for(int i=0;i<5;i++){
      vec4 wave=streetWave[i];
      float age=streetTime-wave.z;
      if(wave.w<=0.||age<=0.||age>=1.68)continue;
      vec2 offset0=uv0-wave.xy;
      float d2=dot(offset0,offset0);
      if(d2>2.36||d2<.000003)continue;
      float d=sqrt(d2),crest=d-.76*age;
      if(abs(crest)>.213)continue;
      float weight=wave.w*smoothstep(0.,.068,age)*(1.-smoothstep(.27,1.68,age))*
        (1.-smoothstep(.026,.157+.032*age,abs(crest)))*aa;
      vec2 dir=offset0/d;
      float angle=weight*cos(crest*(55.-46.*crest));
      slope+=dir*(.036*angle);
      glint+=.037*angle*dot(dir,vec2(.79,-.61));
    }
  }
  vec3 ripples=normalize(vec3(slope.x,1.,slope.y));
  vec3 ray=reflect(eyeRay,ripples);
  vec2 offset=uv0-quietProbe.xy;
  float travel=${deep?'mix(19.,37.,smoothstep(.06,.32,ray.y))':'mix(5.5,23.,smoothstep(.083,.31,ray.y))'};
  float reach=${deep?'travel':'quietProbe.z<.5?distanceToStreet(uv0,ray,travel):travel'};
  vec3 probeRay=ray*reach+vec3(offset.x,-${deep?'.047':'.081'},offset.y);
  vec2 bearing=waterBearing(probeRay);
  // A derivative crossing the longitude seam is one texel, not an atlas.
  vec2 gx=dFdx(bearing),gy=dFdy(bearing);
  gx.x-=floor(gx.x+.5);gy.x-=floor(gy.x+.5);
  vec3 env;
  ${deep?`env=textureGrad(streetHorizon,bearing,gx,gy).rgb;`
  :`if(quietProbe.z<.5)env=textureGrad(streetHorizon,bearing,gx,gy).rgb;
  else env=waterStrip(bearing,quietProbe.z,gx,gy);
  if(quietProbe.z<.5&&ray.x<-.55&&(streetDrift>.0||streetReflect<.999)){
    vec2 grille=lowPanel(uv0,ray);
    if(grille.y>.001){
      if(streetReflect<.999){
        vec3 panel=vec3(offset.x,-.081,offset.y)+ray*grille.x;
        float lod=clamp(log2(max(.01,footprint*174.)),.75,3.8);
        env=mix(env,textureLod(streetHorizon,waterBearing(panel),lod).rgb,grille.y);
      }
      reach=mix(reach,grille.x,grille.y);
    }
  }`}

  float localShade=0.;
  ${deep?`
  ${crossingShader}
  // Approximate the two nearby occluders with their actual portal planes.
  // Everywhere else the main panorama stays continuous across the pond.
  if(uv0.x< -18.){
    float nearSide=uv0.x+25.15;
    float hit=max(.01,nearSide)/max(.06,-ray.x);
    vec3 address=vec3(uv0.x+${-INLET.x},-.047,uv0.y+${-INLET.z})+hit*ray;
    float screen=1.-smoothstep(1.13,1.59,hit*ray.y);
    float bridge=screen*smoothstep(.04,.31,-ray.x)*smoothstep(-.23,.12,nearSide)
      *(1.-smoothstep(2.53,4.26,abs(uv0.y+49.58+ray.z*hit)));
    if(bridge>.001)env=mix(env,waterStrip(waterBearing(address),${INLET.row}.,gx,gy),bridge);
    localShade=(1.-smoothstep(1.07,1.77,abs(uv0.x+26.388)))*
      (1.-smoothstep(1.02,1.59,abs(uv0.y+49.66)));
    travel=mix(travel,max(.24,hit),bridge);
  }else if(uv0.x< -9.&&uv0.y> -51.){
    vec2 delta=uv0-vec2(-14.08,-45.44);
    vec2 extent=vec2(1.10,1.59);
    vec2 safe=mix(vec2(-1.),vec2(1.),step(vec2(0.),ray.xz))*max(abs(ray.xz),vec2(.001));
    vec2 a=(-extent-delta)/safe,b=(extent-delta)/safe;
    vec2 entry=min(a,b),leave=max(a,b);
    float hit=max(.01,max(entry.x,entry.y));
    float dock=smoothstep(-.12,.12,min(leave.x,leave.y)-hit)*(1.-smoothstep(.21,.49,hit*ray.y));
    vec3 address=vec3(uv0.x+${-PIER.x},-.047,uv0.y+${-PIER.z})+hit*ray;
    if(dock>.001)env=mix(env,waterStrip(waterBearing(address),${PIER.row}.,gx,gy),dock);
    localShade=1.-smoothstep(-.04,.42,max(abs(delta.x)-extent.x,abs(delta.y)-extent.y));
    travel=mix(travel,max(.15,hit),dock);
  }`:''}

  // The projected pass contains true geometry and moving silhouettes.
  // Sample the previous camera's ray rather than today's screen position.
  if(streetReflect>.0){
    float depth=${deep?'travel':'mix(travel,reach,streetDrift)'};
    vec4 mirrorPoint=streetProjection*vec4(quietWorld+ray*depth,1.);
    vec2 tap=mirrorPoint.xy/max(.01,mirrorPoint.w);
    float weight=streetReflect*(1.-smoothstep(.86,1.,max(abs(tap.x),abs(tap.y))));
    if(weight>0.)env=mix(env,texture2D(streetMirror,tap*.5+.5).rgb,weight);
  }

  float grazing=1.-clamp(-dot(eyeRay,ripples),0.,1.);
  float g2=grazing*grazing;
  float fifth=g2*g2*grazing;
  vec2 worldUV=uv0*vec2(1.,-1.);
  vec3 bed=texture2D(streetBank,worldUV/${deep?'5.7':'6.25'}).rgb;
  vec2 siltUV=worldUV*vec2(.51,.47)+vec2(.19,.62);
  vec3 sediment=texture2D(streetBank,siltUV+slope*${deep?'.58':'.13'}).rgb;
  float grain=dot(bed,vec3(.24,.62,.14));
  float fleck=dot(sediment,vec3(.31,.53,.16));
  // Displace only the transition band. Preserve clean reflections in
  // open water and exactly match the last texel of the damp bank.
  float heightNoise=clamp((grain-.191)*4.68+(fleck-.183)*2.59,-.84,.84);
  float film=shore+shore*(1.-shore)*heightNoise;
  float edge=smoothstep(.012,.826,film);
  vec3 wetBed=bed*${deep?'vec3(.41,.44,.28)':'vec3(.50,.454,.416)'};
  ${deep?`
  float spec=.047+.36*grazing+.422*fifth;
  vec3 volume=vec3(.023,.045,.033)+sediment*vec3(.055,.105,.065);
  float clear=(1.-smoothstep(.02,.94,film))*(1.-g2);
  vec3 floorLight=mix(volume,wetBed*vec3(1.32,1.29,1.15),clear);
  floorLight*=1.-.67*localShade;
  env*=vec3(.919,.963,.988)*(1.-.54*localShade);
  `:`
  if(quietProbe.z<.5) {
    float mist=streetHaze(uv0,ray,reach)*(1.-smoothstep(.38,.67,env.g));
    env=mix(env,secondLight,mist);
  }
  float spec=.049+.467*g2+.358*fifth+.197*smoothstep(.218,.676,grazing);
  spec*=clamp(.984+.336*(grain-.213)+.216*(fleck-.223),.756,1.);
  vec3 floorLight=mix(wetBed*.827,vec3(.035,.035,.034)+sediment*.064,.14+.61*grazing);
  env*=vec3(.934,.973,1.038);
  `}
  vec3 colour=mix(floorLight,env,min(.94,spec));
  // Glints belong to the brighter parts of the sky, not a solid building.
  float sun=dot(ray,vec3(.655,.597,-.462));
  float sheen=smoothstep(.988,1.,sun)*smoothstep(.46,.79,env.g);
  colour+=vec3(.142,.116,.084)*sheen;
  if(streetLamp>.5){
    float torch=smoothstep(.875,.993,-dot((viewMatrix*vec4(eyeRay,0.)).xyz,streetAxis));
    vec3 toEye=quietWorld-cameraPosition;
    colour+=vec3(.082,.071,.047)*torch*(1.-.63*grazing)/(1.+.086*dot(toEye,toEye));
  }
  colour+=glint*vec3(.89,.979,1.03);
  diffuseColor.rgb=mix(wetBed,max(vec3(.002),colour),edge);
  ${deep?'':`
  // The washed-out aggregate in the first pool stands proud of the
  // binder. Only raised chips interrupt reflected light near the rim.
  // Keep the dark joints, open water and damp outer lip untouched.
  if(quietProbe.z<.5&&shore<.77){
    float crown=smoothstep(.183,.296,grain);
    float shallow=smoothstep(.058,.187,shore)*(1.-smoothstep(.36,.77,shore));
    vec3 gleam=max(vec3(.0),diffuseColor.rgb-wetBed);
    diffuseColor.rgb-=gleam*(.727*crown*shallow*detail);
  }`}
  `;
}
