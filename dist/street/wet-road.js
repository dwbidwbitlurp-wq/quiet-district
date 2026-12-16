import {trackStreet,printMap} from './tracks.js';

// A granular, broken film, distinct from the still, contiguous pools.
// Reuse the road aggregate and the filtered city panorama. In particular,
// do not bind the live reflection to road surfaces seen in that reflection.
export function coatRoad(b){
  const tracks=trackStreet(b);
  if(b.ctx.software)return;
  const sole=printMap(b.T);
  const panorama=b.texture('street-reflection');
  for(const name of ['asphalt','slick']){
    const mat=b.material(name),finish=mat.onBeforeCompile;
    const acceptsPrints=name==='asphalt';
    if(acceptsPrints)mat.addEventListener('dispose',()=>sole.dispose());
    mat.onBeforeCompile=shader=>{
      if(acceptsPrints){
        Object.assign(shader.uniforms,{
          soleCount:{get value(){return b.ctx.settings?.motion===false?0:tracks.amount.value;}},
          soleMarks:{value:tracks.prints},
          soleBounds:{value:tracks.bounds},solePattern:{value:sole}
        });
        shader.fragmentShader=soleHeader+shader.fragmentShader;
      }
      shader.uniforms.rainCity={value:panorama};
      shader.vertexShader='varying vec3 rainPosition;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nrainPosition=(modelMatrix*vec4(position,1.)).xyz;'
      );
      shader.fragmentShader='varying vec3 rainPosition; uniform sampler2D rainCity;\n'+shader.fragmentShader
        .replace('#include <roughnessmap_fragment>',acceptsPrints?binder+outsole:binder)
        .replace('#include <opaque_fragment>',reflection);
      // The bank's final blend to submerged aggregate must be last.
      finish.call(mat,shader);
    };
    mat.customProgramCacheKey=()=>'district-film-'+name+'-v2';
  }
}

const binder=`
  #include <roughnessmap_fragment>
  vec2 groundXZ=rainPosition.xz;
  float lateral=abs(groundXZ.x-.12);
  float verge=smoothstep(2.42,4.76,lateral);
  float rut=1.-smoothstep(.19,.89,abs(lateral-1.42));
  vec2 runoffUV=mat2(.141,.047,.061,-.099)*groundXZ+vec2(.17,.61);
  float runoff=texture2D(map,runoffUV).g;
  float binderLuma=dot(sampledDiffuseColor.rgb,vec3(.23,.61,.16));
  float signal=.393+.118*verge+.107*rut
    +.167*sin(dot(groundXZ,vec2(.689,.464)))+.097*sin(dot(groundXZ,vec2(1.59,-.761)))
    +1.71*(.172-runoff)+.92*(.172-binderLuma);
  float coat=smoothstep(.327,.731,signal)*(1.-.67*smoothstep(.018,.056,rainPosition.y));
  // Absorption in the porous dark matrix. Stone chips stay relatively
  // rough while water fills the hollows and catches the bright sky.
  diffuseColor.rgb*=mix(vec3(.968,.959,.948),vec3(.317,.382,.445),coat);
  roughnessFactor=mix(roughnessFactor,.344-.139*coat,coat);
`;

const reflection=`
  if(coat>.025){
    vec3 surface=inverseTransformDirection(normal,viewMatrix);
    vec3 eye=normalize(cameraPosition-rainPosition);
    vec3 flow=normalize(mix(vec3(0.,1.,0.),surface,.224-.136*coat));
    vec3 refl=reflect(-eye,flow);
    vec2 rainBearing=vec2(.5+atan(refl.x,-refl.z)*.15915494,
                  clamp(asin(clamp(refl.y,0.,1.))*.63661977,.051,.966));
    vec3 cloud=textureLod(rainCity,rainBearing,5.63-1.91*coat).rgb;
    float grazing=1.-clamp(dot(eye,flow),0.,1.);
    float g2=grazing*grazing;
    float coverage=coat*coat*(.029+.147*g2+.211*g2*g2);
    outgoingLight=mix(outgoingLight,cloud*vec3(.82,.867,.921),coverage);
  }
  #include <opaque_fragment>
`;

const soleHeader=`
uniform int soleCount;
uniform vec4 soleMarks[6],soleBounds;
uniform sampler2D solePattern;
`;

const outsole=`
  if(soleCount>0){
    float span=length(fwidth(groundXZ));
    vec2 inside=min(groundXZ-soleBounds.xy,soleBounds.zw-groundXZ);
    if(min(inside.x,inside.y)>.0){
      float damp=0.;
      for(int i=0;i<6;i++){
        if(i>=soleCount)break;
        vec4 mark=soleMarks[i];
        vec2 delta=groundXZ-mark.xy;
        if(dot(delta,delta)>.033)continue;
        float c=cos(mark.z),s=sin(mark.z);
        vec2 local=vec2(dot(delta,vec2(c,-s))*sign(mark.w),-dot(delta,vec2(s,c)));
        vec2 address=local*vec2(6.25,3.125)+.5;
        if(any(greaterThan(abs(address-.5),vec2(.5))))continue;
        float lod=clamp(log2(max(1.,span*283.)),0.,4.);
        damp=max(damp,abs(mark.w)*textureLod(solePattern,address,lod).r);
      }
      damp*=1.-smoothstep(7.33,10.,length(rainPosition-cameraPosition));
      diffuseColor.rgb*=1.-damp*vec3(.685,.636,.579);
      roughnessFactor=mix(roughnessFactor,.24,.68*damp);
    }
  }
`;
