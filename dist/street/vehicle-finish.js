/* One local, authored panorama serves water, glazing and worn automotive
 * clearcoat. Keep opaque albedo detail in the shared paint atlases: Canvas
 * still gets the same chipped paint and can see the real cabin through the
 * tinted glass without needing a screen-space buffer or extra textures. */
const panorama=`
  uniform sampler2D vehiclePanorama;
  vec3 vehicleReflection(vec3 direction,float blur) {
    vec2 p=vec2(.5+atan(direction.x,-direction.z)*.15915494,
      clamp(asin(clamp(direction.y,0.,1.))*.63661977,.018,.96));
    vec2 dx=dFdx(p),dy=dFdy(p);
    dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
    return textureGrad(vehiclePanorama,p,dx*blur,dy*blur).rgb;
  }
  vec3 reflectedWorld(vec3 n,vec3 ray){
    return normalize((vec4(reflect(ray,n),0.)*viewMatrix).xyz);
  }
`;

function paintMaterial(mat,sky,key) {
  mat.userData.vehicleReflection=sky;
  mat.customProgramCacheKey=()=> 'district-clearcoat-'+key;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.vehiclePanorama={value:sky};
    shader.fragmentShader=panorama+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec3 finish=sampledDiffuseColor.rgb;
      float corrosion=smoothstep(.031,.158,finish.r-finish.b);
      float polish=smoothstep(.22,.74,dot(finish,vec3(.2126,.7152,.0722)))*(1.-corrosion);
      roughnessFactor=clamp(roughnessFactor+(corrosion*.296-polish*.123),.35,.93);
    `).replace('#include <opaque_fragment>',`
      vec3 eye=normalize(-vViewPosition);
      vec3 reflected=reflectedWorld(normal,eye);
      float fresnel=pow(1.-clamp(abs(dot(eye,normal)),0.,1.),3.8);
      vec3 localSky=vehicleReflection(reflected,4.+15.*roughnessFactor);
      // Rain beads return a narrow highlight, chalked oxide does not. Limit
      // the ground hemisphere of this horizontal panorama to a dull bounce.
      float gloss=(.018+.119*fresnel)*(.32+.68*polish)*
        smoothstep(-.16,.19,reflected.y)*(1.-.85*corrosion);
      outgoingLight+=localSky*gloss;
      #include <opaque_fragment>
    `);
  };
}

export function installVehicleMaterials(b){
  const sky=b.texture('street-reflection');
  for(const name of ['auto','enamel'])paintMaterial(b.material(name),sky,name);
  const glass=b.material('windscreen');
  glass.name='District / glass'; // Shared Canvas material classifier.
  glass.transparent=true;
  glass.opacity=.76;
  glass.side=b.T.FrontSide;
  glass.depthWrite=false;
  glass.userData.vehicleReflection=sky;
  glass.customProgramCacheKey=()=> 'district-auto-glass-v4';
  glass.onBeforeCompile=shader=>{
    shader.uniforms.vehiclePanorama={value:sky};
    shader.fragmentShader=panorama+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 eye=normalize(-vViewPosition);
      vec3 reflected=reflectedWorld(normal,eye);
      float facing=clamp(abs(dot(eye,normal)),0.,1.);
      float fresnel=.041+.34*pow(1.-facing,4.2);
      float dust=smoothstep(.19,.62,sampledDiffuseColor.g);
      vec3 reflectedScene=vehicleReflection(reflected,1.8+3.1*dust);
      float above=smoothstep(-.16,.22,reflected.y);
      float reflection=fresnel*(.56+.44*above)+.029*dust;
      float coverage=clamp(.65+.16*dust+reflection,.67,.91);
      outgoingLight=outgoingLight*(.41+.36*dust)+
        reflectedScene*vec3(.83,.94,1.01)*reflection/coverage;
      diffuseColor.a=coverage;
      #include <opaque_fragment>
    `);
  };
}
