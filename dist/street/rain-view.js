import {CAR_PLOTS} from './layout.js';
import {STRATA,VAPOR_LINEAR} from '../atmosphere/volume.js';

// A glass gallery across the block and the mossy vehicle next to the
// puddle are not at the same depth. Follow each reflected ray from the
// actual wet pixel to those surfaces before addressing the local panorama.
const vehicle=CAR_PLOTS.find(p=>p.id==='moss');
const saloon=CAR_PLOTS.find(p=>p.id==='silver');
const c=Math.cos(vehicle.yaw),s=Math.sin(vehicle.yaw);
const a=vehicle.w*.5,b=vehicle.d*.5,roof=1.85,wall=3.749;
const [front,,centre,core,edge,floor,top,sigma]=STRATA.street;
const ease=n=>n<=0?0:n>=1?1:n*n*(3-2*n);

export function streetReach(x,z,rx,ry,rz,far){
  if(rz<-.4&&rx>-.13){
    const t=(z-wall)/-rz;
    const east=x+rx*t;
    const face=ease((-rz-.4)/.27)*ease((east+2.3)/2)*(1-ease((east-9.16)/2.3));
    far+=(t-far)*face*ease((ry-.12)/.27)*(1-ease((ry*t-14.54)/2.21));
  }
  if(rx>.30||rz>-.1)return far;
  const dx=x-vehicle.x,dz=z-vehicle.z;
  const u=c*dx-s*dz,v=s*dx+c*dz;
  // The entire pool is outside the same pair of box faces.
  const du=c*rx-s*rz,dv=s*rx+c*rz;
  if(du>=-.0001||dv<=.0001)return far;
  const near=Math.max((a-u)/du,(-b-v)/dv);
  const leave=Math.min((-a-u)/du,(b-v)/dv);
  if(leave<=near-.2||near*ry>roof+.2)return far;
  const box=ease((leave-near+.2)/.4)*(1-ease((near*ry-roof+.218)/.4));
  return far+(near-far)*box;
}

// The screen lens sees the first segment (eye to pool) only. Integrate
// the second, oblique section inside the existing pale street stratum.
// The ray is short: use its midpoint and the entrance's soft falloff.
export function streetHaze(x,z,rx,ry,rz,d){
  if(rz>=-.4||z+rz*d>=front)return 0;
  const entrance=(z-front)/-rz;
  const mid=(d+entrance)*.5;
  const plume=1-ease((Math.abs(x+rx*mid-centre)-core)/(edge-core));
  const high=1-ease((.018+ry*mid-floor)/(top-floor));
  const span=d-entrance;
  const tau=sigma*span*plume*high*ease(-rz*span/5.5);
  return tau/(1+.58*tau);
}

export const streetDew=VAPOR_LINEAR;
const n=x=>x.toFixed(7);
export const streetRay= `
  float distanceToStreet(vec2 point,vec3 ray,float horizon) {
    if(ray.z<-.4&&ray.x>-.13){
      float t=(point.y-${n(wall)})/-ray.z;
      float east=point.x+ray.x*t;
      float face=smoothstep(.4,.67,-ray.z)*smoothstep(-2.3,-.3,east)*(1.-smoothstep(9.16,11.46,east));
      horizon=mix(horizon,t,face*smoothstep(.12,.39,ray.y)*(1.-smoothstep(14.54,16.75,ray.y*t)));
    }
    if(ray.x>.30||ray.z>-.1)return horizon;
    mat2 basis=mat2(${n(c)},${n(s)},${n(-s)},${n(c)});
    vec2 delta=basis*(point-vec2(${n(vehicle.x)},${n(vehicle.z)}));
    vec2 dir=basis*ray.xz;
    dir=mix(vec2(-1.),vec2(1.),step(vec2(0.),dir))*max(abs(dir),vec2(.0001));
    vec2 extent=vec2(${n(a)},${n(b)});
    vec2 a=(-extent-delta)/dir,b=(extent-delta)/dir;
    vec2 entry=min(a,b),leave=max(a,b);
    float hit=max(.02,max(entry.x,entry.y));
    float face=smoothstep(-.2,.2,min(leave.x,leave.y)-hit)*
      (1.-smoothstep(${n(roof-.218)},${n(roof+.182)},ray.y*hit));
    return mix(horizon,hit,face);
  }
  // A near-frontal ray hits the radiator before it reaches the opposite
  // wall. Feather the rounded shoulders back to the wider panorama.
  vec2 lowPanel(vec2 point,vec3 ray){
    vec2 axis=vec2(${n(Math.sin(saloon.yaw))},${n(Math.cos(saloon.yaw))});
    vec2 delta=point-vec2(${n(saloon.x)},${n(saloon.z)});
    float incidence=-dot(ray.xz,axis);
    float hit=(dot(delta,axis)-${n(saloon.d*.5+.068)})/max(.10,incidence);
    float side=dot(delta+ray.xz*hit,vec2(axis.y,-axis.x));
    float face=smoothstep(.64,.84,incidence)*smoothstep(.055,.218,hit)*
      (1.-smoothstep(.675,.853,.018+hit*ray.y))*
      (1.-smoothstep(${n(saloon.w*.42)},${n(saloon.w*.50)},abs(side)));
    return vec2(hit,face);
  }
  float streetHaze(vec2 point,vec3 ray,float d) {
    if(ray.z>=-.4||point.y+ray.z*d>=${n(front)})return 0.;
    float entrance=(point.y-${n(front)})/-ray.z;
    float mid=.5*(d+entrance),span=d-entrance;
    float plume=1.-smoothstep(${n(core)},${n(edge)},abs(point.x+ray.x*mid-${n(centre)}));
    float high=1.-smoothstep(${n(floor)},${n(top)},.018+ray.y*mid);
    float tau=${n(sigma)}*span*plume*high*smoothstep(0.,5.5,-ray.z*span);
    return tau/(1.+.58*tau);
  }
  const vec3 secondLight=vec3(${VAPOR_LINEAR.map(n).join(',')});
`;
