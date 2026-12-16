// A granular, broken film, distinct from the still, contiguous pools.
// Reuse the road aggregate and the filtered city panorama. In particular,
// do not bind the live reflection to road surfaces seen in that reflection.
export function coatRoad(b){
  if(b.ctx.software)return;
  const panorama=b.texture('street-reflection');
  for(const name of ['asphalt','slick']){
    const mat=b.material(name),finish=mat.onBeforeCompile;
    mat.onBeforeCompile=shader=>{
      shader.uniforms.rainCity={value:panorama};
      shader.vertexShader='varying vec3 rainPosition;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nrainPosition=(modelMatrix*vec4(position,1.)).xyz;'
      );
      shader.fragmentShader='varying vec3 rainPosition; uniform sampler2D rainCity;\n'+shader.fragmentShader
        .replace('#include <roughnessmap_fragment>',binder)
        .replace('#include <opaque_fragment>',reflection);
      // The bank's final blend to submerged aggregate must be last.
      finish.call(mat,shader);
    };
    mat.customProgramCacheKey=()=>'district-film-'+name+'-v1';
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
