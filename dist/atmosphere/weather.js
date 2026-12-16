import {clamp, mix, random, smooth} from './math.js';

// Keep the baked CPU dome and the live shader in one colour space, with the
// same noise seed and sun axis. Three decodes the day colours before lighting.
export const SUN_VECTOR = Object.freeze([34,31,-24]);
const length=Math.hypot(...SUN_VECTOR);
export const SUN_UNIT=Object.freeze(SUN_VECTOR.map(v=>v/length));
export const SKY_NOISE_SIZE = 128;
export const SKY_HORIZON = 0xe0e2e6;

const decode = v => v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const color = hex => [16,8,0].map(shift=>decode(((hex>>shift)&255)/255));
// Cool rain-filled clouds viewed through a pale, nearly neutral horizon.
// A slightly warm forward-scatter lobe ties the cloud break to direct light.
const low=color(SKY_HORIZON), under=color(0xb7c0bf), veil=color(0xc5cbd4);
const canopy=color(0xdce1e5), silver=color(0xeaeae8);
const halo=[.077,.065,.044], sun=[.14,.11,.07];
const GLSLcolor=a=>'vec3('+a.map(v=>v.toFixed(7)).join(',')+')';

export function makeSkyNoise() {
  const values=new Uint8Array(SKY_NOISE_SIZE*SKY_NOISE_SIZE),rng=random(0xdacada);
  for(let i=0;i<values.length;i++)values[i]=Math.floor(rng()*256);
  return values;
}

export function makeCloudSampler(values=makeSkyNoise()) {
  const mask=SKY_NOISE_SIZE-1;
  return (x,z)=>{
    const a=Math.floor(x),b=Math.floor(z),u=x-a,v=z-b;
    const i=a&mask,j=(a+1)&mask,l=(b&mask)*SKY_NOISE_SIZE,r=((b+1)&mask)*SKY_NOISE_SIZE;
    return mix(mix(values[l+i],values[l+j],u),mix(values[r+i],values[r+j],u),v)/255;
  };
}

export function cloudFractal(noise,x,z) {
  return .54*noise(x,z)+.26*noise(2.07*x+3.46,2.07*z+3.46)
    +.14*noise(4.21*x+17.9,4.21*z+17.9)+.06*noise(8.43*x,8.43*z);
}

/**
 * Display-linear weather dome, incl. cloud shape for the range's soft mask.
 * d is a unit view ray. Write into a provided vec3 while baking the CPU sky.
 */
export function sampleOvercast(x,y,z,noise,out,t=0) {
  const e=Math.max(0,y),d=1/(e+.215);
  const a=(x*.91+z*.415)*d,b=(z*.91-x*.415)*d;
  // Broad sheared sheets overlap smaller broken clouds. Use different wind
  // vectors so the near rain skirt can separate from the high stratus.
  const n=cloudFractal(noise,a*2.15+57.4+t*.005,b*4.05+22.87+t*.0015);
  const v=cloudFractal(noise,a*4.65+19.2+t*.0085,b*7.75+91.03-t*.001);
  const bands=smooth(.19,.81,n*.73+v*.27);
  const scatter=smooth(.37,.73,n*.41+v*.59);
  const altitude=smooth(.014,.83,e);
  const near=smooth(.016,.16,e);
  const slip=.15+.85*near;
  const direct=Math.max(0,x*SUN_UNIT[0]+y*SUN_UNIT[1]+z*SUN_UNIT[2]);
  const lobe=direct**5*(.44+.56*bands),shine=direct**34*scatter;
  const floor=smooth(.033,.46,-y);
  const high=.22+.68*bands;
  const lit=.085*scatter*smooth(.045,.65,e);
  for(let c=0;c<3;c++){
    const layer=mix(veil[c],canopy[c],high)+(silver[c]-canopy[c])*lit;
    let light=mix(low[c]+(canopy[c]-low[c])*(bands-.5)*slip*.40,layer,altitude);
    light+=lobe*halo[c]+shine*sun[c];
    out[c]=mix(light,under[c],floor);
  }
  return bands;
}

export const SKY_WEATHER_GLSL = `
float noiseAt(vec2 uv) { return texture2D(seedMap,(uv+.5)*(1.0/128.0)).r; }
float clouds(vec2 at) {
  return noiseAt(at)*.54 + noiseAt(2.07*at+3.46)*.26
       + noiseAt(4.21*at+17.9)*.14 + noiseAt(8.43*at)*.06;
}
vec3 skyWeather(vec3 d,float e,out float bands){
  vec2 dome=vec2(d.x*.91+d.z*.415,d.z*.91-d.x*.415)/(e+.215);
  float n=clouds(dome*vec2(2.15,4.05)+vec2(57.4,22.87)+time*vec2(.005,.0015));
  float v=clouds(dome*vec2(4.65,7.75)+vec2(19.2,91.03)+time*vec2(.0085,-.001));
  bands=smoothstep(.19,.81,n*.73+v*.27);
  float scatter=smoothstep(.37,.73,n*.41+v*.59);
  float slip=.15+.85*smoothstep(.016,.16,e);
  float direct=max(0.,dot(d,sunDirection));
  float lobe=pow(direct,5.)*(.44+.56*bands),shine=pow(direct,34.)*scatter;
  vec3 horizon=${GLSLcolor(low)};
  vec3 cloud=${GLSLcolor(canopy)};
  float lit=.085*scatter*smoothstep(.045,.65,e);
  vec3 layer=mix(${GLSLcolor(veil)},cloud,.22+.68*bands)+(${GLSLcolor(silver)}-cloud)*lit;
  vec3 light=mix(horizon+(cloud-horizon)*(bands-.5)*slip*.40,layer,smoothstep(.014,.83,e));
  light+=lobe*${GLSLcolor(halo)}+shine*${GLSLcolor(sun)};
  return mix(light,${GLSLcolor(under)},smoothstep(.033,.46,-d.y));
}
`;

// A byte lookup keeps a sky bake's sRGB conversion off the big-loop expando.
const CURVE_SIZE=4096,encoded=new Uint8Array(CURVE_SIZE+1);
for(let i=0;i<encoded.length;i++){
  const v=i/CURVE_SIZE;
  encoded[i]=Math.round(255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055));
}
export function linearByte(v){return encoded[(clamp(v)*CURVE_SIZE+.5)|0];}
const decoded=new Float32Array(256);
for(let i=0;i<decoded.length;i++)decoded[i]=decode(i/255);
export const byteLinear=v=>decoded[v];

export const SNOW_ROCK=Object.freeze(color(0xa6b2c2));
export const SNOW_BRIM=Object.freeze(color(0xc6cdd6));
export const SNOW_TOP=Object.freeze(color(0xdedee3));
