// Fixed-seed layout: changing a setting must not move any tree or obstacle.
export const clamp = (x, a=0, b=1) => Math.min(b, Math.max(a, x));
export const mix = (a,b,t) => a+(b-a)*t;
export const TAU = Math.PI*2;
// Terrain strip is indexed by azimuth and sine of the elevation angle.
export const RIDGE_ARC=1.27, RIDGE_TOP=.725;
// Includes the width of a neighbouring clump: flower heads and swaying
// blades must stay below a crouched visitor's eyes in the clearing.
export const byAnimal=(x,z)=>x>2.1&&x<10.9&&z> -50.1&&z< -42.1;
export function smooth(a, b, x) {
  const t = clamp((x-a)/(b-a));
  return t*t*(3-2*t);
}
export function random(seed=0xd1500) {
  return () => {
    seed = (seed + 0x6d2b79f5)|0;
    let t = Math.imul(seed ^ (seed>>>15), seed|1);
    t ^= t + Math.imul(t ^ (t>>>7), t|61);
    return ((t ^ (t>>>14))>>>0) / 4294967296;
  };
}
export function hash(x,z,s=17) {
  let n = Math.imul(x,0x68e31da4)^Math.imul(z,0xb5297a4d)^s;
  n = Math.imul(n^(n>>>16),0x7feb352d);
  n = Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
export function field(x,z,s=17) {
  const ix=Math.floor(x), iz=Math.floor(z);
  const a=smooth(0,1,x-ix), b=smooth(0,1,z-iz);
  return mix(mix(hash(ix,iz,s),hash(ix+1,iz,s),a),
    mix(hash(ix,iz+1,s),hash(ix+1,iz+1,s),a),b);
}
export function roomAt(x,z,a,b,c,d,fade=1.6){
  return smooth(0,fade,Math.min(x-a, b-x, z-c, d-z));
}
export function localAir(x,z) {
  const chapel = roomAt(x,z,6,30,-20,-4,2.1);
  const hall = roomAt(x,z,-19,-4,-33,-19,1.8);
  const grove = roomAt(x,z,-3,14,-53,-31,5.5);
  const park = smooth(18,34,-z)*(1-hall);
  const alley = roomAt(x,z,-16,-10,-19,-4,1.25);
  const street = smooth(-2,11,z)*(1-smooth(8,16,Math.abs(x)));
  const clearing = smooth(-30,-36,z)*smooth(-46,-39,z)
    *(1-smooth(3.2,8.5,Math.abs(x-4)));
  return {chapel, hall, grove, park, alley, street, clearing};
}
