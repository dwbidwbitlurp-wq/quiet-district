// One short trailing footprint shared by the painted grass drifts and
// instanced blades. No simulation texture or per-plant CPU state is needed.
export function makeBrush(ctx){
  const wake=new ctx.THREE.Vector4(0,0,1,0);
  let x=0,z=0,previous=-1,enabled=true;
  return {
    uniform:{value:wake},
    setQuality(q){enabled=q!=='low';},
    update(t,p){
      const active=enabled&&ctx.settings?.motion!==false;
      const dt=t-previous;
      const dx=x-p.x,dz=z-p.z;
      if(!active||previous<0||dt<0||dt>.45||dx*dx+dz*dz>6.25){
        // Never bend a strip across the map on loading a saved position.
        x=p.x;z=p.z;
      }else if(dt>0){
        const k=Math.exp(-5.3*dt);
        x=p.x+dx*k;z=p.z+dz*k;
      }
      const tx=x-p.x,tz=z-p.z;
      wake.set(tx,tz,1/(tx*tx+tz*tz+.012),active?1:0);
      previous=t;
    }
  };
}

export const brushVertex=`
uniform vec4 brushTrail;
vec3 footPressure(vec2 stem,float flexibility){
  vec2 offset=stem-cameraPosition.xz;
  float along=clamp(dot(offset,brushTrail.xy)*brushTrail.z,0.,1.);
  vec2 radial=offset-brushTrail.xy*along;
  float touch=max(0.,1.-2.29*dot(radial,radial));
  float release=1.-.52*along*min(1.,dot(brushTrail.xy,brushTrail.xy)*2.);
  float weight=touch*touch*release*flexibility*brushTrail.w;
  vec2 spread=(.93*radial-.092*brushTrail.xy)*weight;
  return vec3(spread.x,weight,spread.y);
}
`;
