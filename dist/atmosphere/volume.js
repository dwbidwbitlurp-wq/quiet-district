import {clamp,smooth} from './math.js';

/**
 * Optical depth of low air in the wet parts of this world. Each stratum is
 * [near Z, far Z, center X, inner width, outer width, floor Y, top Y,
 * extinction/metre, eastward drift/metre]. These are vapor banks, not
 * location/camera filters.
 * Integrate an oblique ray's actual span, then fade that span through both
 * soft ends. The coarser fog behind the skyline still comes from FogExp2.
 */
export const STRATA=Object.freeze({
  street:Object.freeze([12,-13, .8,4.7,13.2,1.9,13.2,.012,0]),
  basin:Object.freeze([-51,-96,-13,12,35,1.65,13.8,.0068,0]),
  // The tighter stream bends east beyond the arbor. Seen end-on from
  // the green arch it is still pale and deep; across the pond it stands
  // behind the tree line, instead of blanketing the entire eastern bank.
  ravine:Object.freeze([-48.6,-71,7.72,3.55,9.85,2.3,11.4,.035,.11])
});
export const VAPOR=0xdce3e4;
const decode=v=>v<.04045?v/12.92:((v+.055)/1.055)**2.4;
export const VAPOR_LINEAR=Object.freeze([16,8,0].map(shift=>decode(((VAPOR>>shift)&255)/255)));
export const VAPOR_DISPLAY=Object.freeze([16,8,0].map(shift=>(VAPOR>>shift)&255));

const rampArea=(x,width)=>{
  const t=clamp(x/width);
  return width*t*t*t*(1-.5*t)+Math.max(0,x-width);
};
const wetArea=(x,width)=>rampArea(x,5.5)-rampArea(x-(width-8.5),8.5);

function stratum(p,ox,oy,oz,x,y,z,distance) {
  // Indexed reads avoid constructing an iterator in the CPU lattice bake.
  const front=p[0],back=p[1],center=p[2],core=p[3],edge=p[4],floor=p[5],top=p[6],sigma=p[7],drift=p[8];
  if(Math.max(oz,z)<=back||Math.min(oz,z)>=front||Math.min(oy,y)>=top)return 0;
  const dz=z-oz,dy=y-oy,dx=x-ox;
  const a=Math.abs(dz)<.00001
    ? 0
    : clamp(Math.min((front-oz)/dz,(back-oz)/dz));
  const b=Math.abs(dz)<.00001
    ? 1
    : clamp(Math.max((front-oz)/dz,(back-oz)/dz));
  if(b<=a)return 0;
  // Two-point Gaussian integration across the slanted path. Sampling just
  // its midpoint incorrectly hid low trees where a ray climbed steeply.
  const span=b-a,mid=(a+b)*.5,delta=span*.288675135;
  const t0=mid-delta,t1=mid+delta;
  const h0=1-smooth(floor,top,oy+dy*t0),h1=1-smooth(floor,top,oy+dy*t1);
  const upwind=ox-center-drift*(front-oz),slope=dx+dz*drift;
  const x0=1-smooth(core,edge,Math.abs(upwind+slope*t0));
  const x1=1-smooth(core,edge,Math.abs(upwind+slope*t1));
  // Integrate the entrance and exit feathers exactly along Z. Two point
  // sampling of their narrow ramps can *remove* fog as an object recedes.
  const width=front-back;
  const integral=Math.abs(dz)<.00001
    ? span*smooth(0,5.5,front-oz)*smooth(0,8.5,oz-back)
    : Math.abs(wetArea(front-oz-dz*b,width)-wetArea(front-oz-dz*a,width))/Math.abs(dz);
  return integral*distance*sigma*.5*(h0*x0+h1*x1);
}

// Bounded approximation of Beer-Lambert. Both paths use the same curve.
// The evening just after rain shows a pale low bank, never solid grey.
export const vaporOpacity=tau=>Math.min(.78,tau/(1+.58*tau));

export function viewVolume(oz) {
  // Volumes only matter for eyes on the walk and the immediate approach.
  // Leave the farther strata inactive if the camera is inside a remote
  // editor preview. Partial tails keep both sides of the house continuous.
  const park=smooth(-25,-40,oz);
  return {street:1-smooth(-24,-35,oz),basin:park,ravine:park};
}
export function localVeil(c,ox,oy,oz,x,y,z,distance) {
  if(!(distance>1))return 0;
  let amount=0;
  if(c.street>0)amount+=c.street*stratum(STRATA.street,ox,oy,oz,x,y,z,distance);
  if(c.basin>0)amount+=c.basin*stratum(STRATA.basin,ox,oy,oz,x,y,z,distance);
  if(c.ravine>0)amount+=c.ravine*stratum(STRATA.ravine,ox,oy,oz,x,y,z,distance);
  return vaporOpacity(amount)*smooth(1,8,distance);
}
// Keep broad occlusion under the established two-sided tree arch, not
// a screen vignette. Low roots and wet soil have little sky exposure;
// leaf tips and the lit gap between the limbs receive direct silver light.
export function canopyShelter(x,y,z) {
  if(y>=1.12||z>=-34||z<=-43.9||x< -2.2||x>10.9)return 0;
  const approach=smooth(-34,-37.5,z)*smooth(-43.9,-40.0,z);
  const height=1-smooth(.16,1.12,y);
  const east=1-smooth(.94,2.76,Math.abs(x-7.64));
  const west=.67*(1-smooth(.82,2.5,Math.abs(x-.84)));
  const dapple=.77+.23*smooth(.16,.83,.5+.28*Math.sin(1.38*x-.82*z)+.21*Math.cos(.64*x+1.91*z));
  return Math.max(east,west)*approach*height*dapple;
}

const glslNumber=n=>Number.isInteger(n)?n+'.':String(n);
const glslColor=n=>n.toFixed(7);
const shaderCall=([a,b,c,d,e,f,g,h,j])=>'vaporStratum(origin,point,distance,vec4('+[a,b,c,d].map(glslNumber).join(',')+'),vec4('+[e,f,g,h].map(glslNumber).join(',')+'),'+glslNumber(j)+')';
export const VOLUME_GLSL=`
const vec3 VAPOR_COLOR=vec3(${VAPOR_LINEAR.map(glslColor).join(',')});
float canopyShelter(vec3 p){
  if(p.y>=1.12||p.z>=-34.||p.z<=-43.9||p.x< -2.2||p.x>10.9)return 0.;
  float approach=smoothstep(34.,37.5,-p.z)*(1.-smoothstep(40.,43.9,-p.z));
  float height=1.-smoothstep(.16,1.12,p.y);
  float east=1.-smoothstep(.94,2.76,abs(p.x-7.64));
  float west=.67*(1.-smoothstep(.82,2.5,abs(p.x-.84)));
  float dapple=.77+.23*smoothstep(.16,.83,.5+.28*sin(1.38*p.x-.82*p.z)+.21*cos(.64*p.x+1.91*p.z));
  return max(east,west)*approach*height*dapple;
}

float vaporSample(vec3 p,vec4 stratum,vec4 shape,float drift){
  float height=1.-smoothstep(shape.y,shape.z,p.y);
  float axis=stratum.z+drift*(stratum.x-p.z);
  float sides=1.-smoothstep(stratum.w,shape.x,abs(p.x-axis));
  return height*sides;
}
float rampArea(float x,float width){
  float t=clamp(x/width,0.,1.);
  return width*t*t*t*(1.-.5*t)+max(0.,x-width);
}
float wetArea(float x,float width){
  return rampArea(x,5.5)-rampArea(x-(width-8.5),8.5);
}
float vaporStratum(vec3 origin,vec3 point,float len,vec4 stratum,vec4 shape,float drift){
  if(max(origin.z,point.z)<=stratum.y||min(origin.z,point.z)>=stratum.x||min(origin.y,point.y)>=shape.z)return 0.;
  float dz=point.z-origin.z;
  vec2 t=vec2(0.,1.);
  if(abs(dz)>=.00001){
    vec2 ends=(stratum.xy-origin.z)/dz;
    t=clamp(vec2(min(ends.x,ends.y),max(ends.x,ends.y)),0.,1.);
  }
  float span=max(0.,t.y-t.x);
  float mid=(t.x+t.y)*.5,delta=span*.288675135;
  vec3 p=mix(origin,point,mid-delta),q=mix(origin,point,mid+delta);
  float width=stratum.x-stratum.y;
  float area=abs(dz)<.00001
    ? span*smoothstep(0.,5.5,stratum.x-origin.z)*smoothstep(0.,8.5,origin.z-stratum.y)
    : abs(wetArea(stratum.x-origin.z-dz*t.y,width)-wetArea(stratum.x-origin.z-dz*t.x,width))/abs(dz);
  return area*len*shape.w*.5*(vaporSample(p,stratum,shape,drift)+vaporSample(q,stratum,shape,drift));
}
float worldVeil(vec3 origin,vec3 point,float distance,vec3 bands){
  if(distance<=1.)return 0.;
  float tau=0.;
  if(bands.x>0.)tau+=bands.x*${shaderCall(STRATA.street)};
  if(bands.y>0.)tau+=bands.y*${shaderCall(STRATA.basin)};
  if(bands.z>0.)tau+=bands.z*${shaderCall(STRATA.ravine)};
  return min(.78,tau/(1.+.58*tau))*smoothstep(1.,8.,distance);
}
`;
