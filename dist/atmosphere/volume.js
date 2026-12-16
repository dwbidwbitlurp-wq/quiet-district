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
// Place the brightest part of the backlight through the existing opening.
// A ray sees it after entering the moist pocket, not on the near canopy or
// actor. Both renderers intersect the same soft cross-section in world space.
const GLADE=Object.freeze({
  front:-49.45, depth:-58.8, section:-50.2,
  axis:5.72, lean:.19, core:.86, edge:3.35,
  low:.45, waist:2.60, shoulder:5.45, crown:8.45, opacity:.48
});
export function gladeOpening(ox,oy,oz,x,y,z) {
  const g=GLADE;
  if(z>=g.front||z>=oz||oz<=g.section)return 0;
  const t=clamp((g.section-oz)/(z-oz));
  const h=oy+(y-oy)*t;
  const u=ox+(x-ox)*t-g.axis-g.lean*(h-2.6);
  const gate=smooth(g.low,g.waist,h)*(1-smooth(g.shoulder,g.crown,h));
  return g.opacity*gate*(1-smooth(g.core,g.edge,Math.abs(u)))*smooth(g.front,g.depth,z);
}

// A low, broken ribbon where the leaf cover actually opens. This is
// spatial sunlight, not an exposure lift on every shaded blade.
const BELT=Object.freeze({
  front:39.8, enter:41.55, exit:43.72, back:46.15,
  axis:5.48, drift:.27, core:.66, edge:2.33,
  low:.18, mid:.67, high:1.04, top:1.66
});
export function gladeSunbelt(x,y,z) {
  const b=BELT,d=-z;
  if(y<=b.low||y>=b.top||d<=b.front||d>=b.back)return 0;
  const u=x-b.axis-b.drift*(d-42);
  if(Math.abs(u)>=b.edge)return 0;
  const grass=smooth(b.low,b.mid,y)*(1-smooth(b.high,b.top,y));
  const lane=smooth(b.front,b.enter,d)*(1-smooth(b.exit,b.back,d));
  const leaves=.48+.52*smooth(.17,.83,.5+.48*Math.sin(1.62*x+.91*z));
  return grass*lane*leaves*(1-smooth(b.core,b.edge,Math.abs(u)));
}

// A dimmer, softer shoulder where the worn branch opens over the left
// verge. Its visible light falls on the existing grass tips, not the
// roots, the actor beyond the trail, or the rest of the crown. The CPU
// path keeps its original ribbon; this shoulder uses the film depth.
const BLADE_SHOULDER=Object.freeze({
  x:6.14,depth:40.09,rx:1.04,rz:1.52,drift:.145,
  bottom:.60,full:.95,upper:1.27,top:1.62,energy:.91
});
export function gladeBladeShoulder(x,y,z) {
  const b=BLADE_SHOULDER,d=-z-b.depth;
  if(y<=b.bottom||y>=b.top||Math.abs(d)>=b.rz)return 0;
  const u=(x-b.x-b.drift*d)/b.rx,v=d/b.rz;
  const plan=1-smooth(.06,1,u*u+v*v);
  if(!plan)return 0;
  const height=smooth(b.bottom,b.full,y)*(1-smooth(b.upper,b.top,y));
  const dapple=.63+.37*smooth(.17,.85,.51+.35*Math.sin(2.31*x+.97*z)+.115*Math.cos(.74*x-1.6*z));
  return b.energy*height*plan*dapple;
}

// The east bank can be read through the haze from the near pond rim.
// Stop above the waterline and below the skyline: their light and the
// existing reflections should be identical to the surrounding shore.
const PARK_REVEAL=Object.freeze({
  low:.33, floor:1.55, shoulder:4.6, top:9.4,
  front:49.9, near:55.8, far:66.8, back:79.4,
  left:-3.24, side:2.7, crown:15.4, edge:28.2
});
export function parkAirWindow(x,z) {
  return smooth(-35,-40,z)*smooth(-53,-46.5,z)*smooth(-23,-15.6,x)*(1-smooth(-5.4,-1.7,x));
}
export function parkDryRelief(x,y,z) {
  const b=PARK_REVEAL,d=-z;
  if(y<=b.low||y>=b.top||d<=b.front||d>=b.back||x<=b.left||x>=b.edge)return 0;
  const leaves=smooth(b.low,b.floor,y)*(1-smooth(b.shoulder,b.top,y));
  const trees=smooth(b.front,b.near,d)*(1-smooth(b.far,b.back,d));
  const east=smooth(b.left,b.side,x)*(1-smooth(b.crown,b.edge,x));
  return leaves*trees*east;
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
const gladeValue=key=>glslNumber(GLADE[key]);
const beltValue=key=>glslNumber(BELT[key]);
const bladeValue=key=>glslNumber(BLADE_SHOULDER[key]);
const parkValue=key=>glslNumber(PARK_REVEAL[key]);
const glslColor=n=>n.toFixed(7);
const shaderCall=([a,b,c,d,e,f,g,h,j])=>'vaporStratum(origin,point,distance,vec4('+[a,b,c,d].map(glslNumber).join(',')+'),vec4('+[e,f,g,h].map(glslNumber).join(',')+'),'+glslNumber(j)+')';
export const VOLUME_GLSL=`
const vec3 VAPOR_COLOR=vec3(${VAPOR_LINEAR.map(glslColor).join(',')});
float gladeOpening(vec3 origin,vec3 point){
  if(point.z>=${gladeValue('front')}||point.z>=origin.z||origin.z<=${gladeValue('section')})return 0.;
  float t=clamp((${gladeValue('section')}-origin.z)/(point.z-origin.z),0.,1.);
  vec3 air=mix(origin,point,t);
  float u=air.x-${gladeValue('axis')}-${gladeValue('lean')}*(air.y-2.6);
  float gate=smoothstep(${gladeValue('low')},${gladeValue('waist')},air.y)*
    (1.-smoothstep(${gladeValue('shoulder')},${gladeValue('crown')},air.y));
  return ${gladeValue('opacity')}*gate*(1.-smoothstep(${gladeValue('core')},${gladeValue('edge')},abs(u)))*
    smoothstep(${glslNumber(-GLADE.front)},${glslNumber(-GLADE.depth)},-point.z);
}
float gladeSunbeltCore(vec3 p){
  float d=-p.z;
  if(p.y<=${beltValue('low')}||p.y>=${beltValue('top')}||d<=${beltValue('front')}||d>=${beltValue('back')})return 0.;
  float u=p.x-${beltValue('axis')}-${beltValue('drift')}*(d-42.);
  if(abs(u)>=${beltValue('edge')})return 0.;
  float grass=smoothstep(${beltValue('low')},${beltValue('mid')},p.y)*(1.-smoothstep(${beltValue('high')},${beltValue('top')},p.y));
  float lane=smoothstep(${beltValue('front')},${beltValue('enter')},d)*(1.-smoothstep(${beltValue('exit')},${beltValue('back')},d));
  float leaves=.48+.52*smoothstep(.17,.83,.5+.48*sin(1.62*p.x+.91*p.z));
  return grass*lane*leaves*(1.-smoothstep(${beltValue('core')},${beltValue('edge')},abs(u)));
}
float gladeSunbelt(vec3 p){
  float core=gladeSunbeltCore(p);
  float d=-p.z-${bladeValue('depth')};
  if(p.y<=${bladeValue('bottom')}||p.y>=${bladeValue('top')}||abs(d)>=${bladeValue('rz')}||core>=1.)return core;
  vec2 v=vec2((p.x-${bladeValue('x')}-${bladeValue('drift')}*d)/${bladeValue('rx')},d/${bladeValue('rz')});
  float plan=1.-smoothstep(.06,1.,dot(v,v));
  if(plan<=0.)return core;
  float tips=smoothstep(${bladeValue('bottom')},${bladeValue('full')},p.y)*(1.-smoothstep(${bladeValue('upper')},${bladeValue('top')},p.y));
  float leaves=.63+.37*smoothstep(.17,.85,.51+.35*sin(2.31*p.x+.97*p.z)+.115*cos(.74*p.x-1.6*p.z));
  return mix(core,1.,${bladeValue('energy')}*tips*plan*leaves);
}
float parkDryRelief(vec3 p){
  float d=-p.z;
  if(p.y<=${parkValue('low')}||p.y>=${parkValue('top')}||d<=${parkValue('front')}||d>=${parkValue('back')}||
    p.x<=${parkValue('left')}||p.x>=${parkValue('edge')})return 0.;
  float leaves=smoothstep(${parkValue('low')},${parkValue('floor')},p.y)*(1.-smoothstep(${parkValue('shoulder')},${parkValue('top')},p.y));
  float trees=smoothstep(${parkValue('front')},${parkValue('near')},d)*(1.-smoothstep(${parkValue('far')},${parkValue('back')},d));
  float east=smoothstep(${parkValue('left')},${parkValue('side')},p.x)*(1.-smoothstep(${parkValue('crown')},${parkValue('edge')},p.x));
  return leaves*trees*east;
}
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
