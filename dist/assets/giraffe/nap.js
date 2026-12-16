/*
 * Rest-space occlusion and pile response for the existing spotted coat.
 * Attachment coordinates match sculpt.py. Nothing is sampled from a camera
 * or copied from the environment, and no new textures or draws are required.
 */
const sat=x=>Math.max(0,Math.min(1,x));
const ease=(a,b,x)=>(x=sat((x-a)/(b-a)),x*x*(3-2*x));

export function dressCoat(ctx,mesh,path,source) {
  const fullHead=path.startsWith('head'),herd=path==='herd';
  if(!fullHead&&!herd&&!path.startsWith('body'))return;
  const T=ctx.THREE,geo=mesh.geometry,mat=mesh.material;
  const {position:p,normal:n}=geo.attributes;
  const colors=new Float32Array(p.count*3);
  const film=ctx.software||ctx.renderer?.software?null:new Uint8Array(p.count);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=Math.abs(p.getZ(i)),ny=n.getY(i);
    const head=fullHead||(herd&&i>=source.headStart&&i<source.tailStart);
    let shade=1,cool=0;
    if(head){
      // A soft recess under the eye, the hinge of the jaw and the base
      // of the ossicones. The pale nasal bridge keeps its sky light.
      const orbit=((x+.125)/.081)**2+((y-.062)/.047)**2+((z-.148)/.064)**2;
      const jaw=ease(-.083,-.18,y)*ease(-.39,-.18,x);
      const ear=ease(-.02,.08,x)*ease(.025,.11,z)*ease(.19,.12,y);
      const horn=ease(.24,.16,y)*ease(.10,.18,y)*ease(.035,.07,z);
      shade-=.20*ease(2,0,orbit)+.18*jaw+.15*ear+.105*horn;
      cool=.58*jaw+.57*ease(-.36,-.56,x);
      if(film){
        const muzzle=ease(-.48,-.583,x)*ease(-.062,-.134,y)*ease(-.248,-.198,y);
        const lip=ease(.026,.004,Math.abs(y+.198-(x+.56)**2))*ease(-.392,-.483,x);
        film[i]=Math.round(255*Math.max(muzzle,lip*.78));
      }
    }else{
      // The inner legs and armpits see less sky than the outer flank.
      // Weight by rest normals rather than world position so it stays put
      // through the bow and the distant pair's walking cycle.
      const legs=ease(1.95,1.30,y),inside=ease(.26,.12,z);
      const belly=ease(2.20,1.68,y)*ease(.72,.20,Math.abs(x));
      const soil=ease(.58,.08,y);
      const downward=ease(.10,-.83,ny);
      shade-=.23*legs*inside+.16*soil+.20*belly+.08*downward;
      cool=Math.max(legs*inside,belly,.33*downward);
    }
    const j=i*3;
    colors[j]=shade*(1-.055*cool);
    colors[j+1]=shade*(1+.013*cool);
    colors[j+2]=shade*(1.025+.085*cool);
  }
  geo.setAttribute('color',new T.BufferAttribute(colors,3));
  mat.vertexColors=true;
  if(!film)return;
  geo.setAttribute('wetLeather',new T.BufferAttribute(film,1,true));
  mat.customProgramCacheKey=()=> 'meadow-pile-1';
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float wetLeather; varying float vLeather;\n'+shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLeather=wetLeather;');
    shader.fragmentShader='varying float vLeather;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor, .41, vLeather);
        // Keep the deep chestnut patches readable against the light.
        float russet = (1.0-smoothstep(.075,.46,diffuseColor.g))
                     * smoothstep(.024,.125,diffuseColor.r);
        diffuseColor.rgb *= mix(vec3(.985,1.0,1.025),vec3(1.18,1.23,1.28),russet);
      `)
      .replace('#include <opaque_fragment>',`
        // Light scattered along raised guard hairs softens the silhouette.
        // Scale by actual illumination, not by a constant emissive rim.
        float edge = 1.0 - saturate(dot(normal,geometryViewDir));
        float fuzz = (1.0-vLeather)*(.093+.907*edge*edge);
        vec3 litPile=sqrt(max(totalDiffuse,vec3(0.)));
        outgoingLight+=litPile*vec3(.255,.205,.157)*fuzz;
        // A thin film on the nose catches a broad cool strip of skylight.
        vec3 skyRay=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
        float sky=smoothstep(-.12,.60,skyRay.y)*smoothstep(.004,.045,totalDiffuse.r);
        outgoingLight+=vec3(.73,.84,.96)*vLeather*sky*(.022+.105*edge*edge);
        #include <opaque_fragment>
      `);
  };
}
