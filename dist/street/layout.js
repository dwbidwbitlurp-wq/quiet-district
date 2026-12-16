/*
 * All distances are in metres.  Local front is +Z (heading π faces the park).
 * These are also the source of the occupancy data shared with vegetation/QA.
 */
export const CAR_PLOTS = [
  // id, type, centre x/z, yaw, overall width & length, paint, wear
  ['silver', 'sedan', -4.52, 26.81, 1.52, 1.89, 4.65, 0x929fa9, .54],
  ['moss',   'jeep',  -3.67, 22.7, -2.08, 1.98, 4.55, 0x91825b, .97],
  ['white',  'sedan', -1.78, 13.42, 1.77, 1.86, 4.68, 0xc8c7bf, .64],
  ['parcel', 'van',    3.36, 12.35,-1.23, 2.12, 5.34, 0xa2b4a9, .88],
  ['taxi',   'sedan', -5.21,  7.30,-2.70, 1.87, 4.53, 0x8e8162, .93],
  ['blue',   'wagon',  4.65,  3.82,  .14, 1.93, 4.94, 0x58686a, .80],
  ['cargo',  'van',   15.75, -1.47,-1.43, 2.1,  5.45, 0xc7c1ad, .88],
  ['burn',   'sedan', -4.70,-10.65, 2.91, 1.94, 4.74, 0x454947, .98],
  ['parked', 'wagon', -4.49, 35.30, 2.89, 1.98, 4.70, 0x706052, .96],
  ['red',    'wagon',  4.99, 34.44,  .08, 1.97, 4.70, 0x763e36, .86],
  ['buried', 'sedan',-23.80, -1.53, 1.12, 1.93, 4.77, 0x9ca5a3, .92]
].map(([id,type,x,z,yaw,w,d,paint,wear])=>({id,type,x,z,yaw,w,d,paint,wear}));

export const PUDDLES = [
  [-.565,28.072,3.167,2.518,.055],
  [ 1.08,19.84,2.16,4.35,-.18],
  [-3.68,16.26,1.15,1.55, .22],
  [-.43, 5.51,2.46,2.84,-.23],
  [ 2.48,-1.73,1.38,1.90, .87],
  [ .46,-14.39,2.20,3.10, .02],
  [-12.2,-6.55,1.50,1.23,-.52],
  [-13,-52,19.75,12.41,.03]
].map(([x,z,w,d,yaw],i,a)=>({x,z,w,d,yaw,pond:i===a.length-1,seed:27+i*13}));

export const PATHS = [
  [2.78,[[0,-18],[.45,-21],[-.64,-23.48],[-2.06,-26.4],[-1.88,-29.68],[-.72,-32.1],[1.9,-34.9],[3.85,-38.1],[4.13,-42.85]]],
  [2.27,[[22,-20],[21.5,-23],[20.6,-26],[17.7,-28.6],[15.72,-31.0],[15.53,-35.05],[14.12,-38.28],[11.03,-40.64],[8.95,-43.1]]],
  [2.04,[[-13,-32.72],[-12.6,-35.48],[-10.3,-37.4],[-6.57,-38.22],[-2.14,-38.71],[.75,-40.39],[2.12,-43.7]]],
  [1.71,[[-11.3,-36.95],[-15,-37.49],[-21.08,-38.72],[-24.69,-41.24],[-26.675,-45.38],[-26.1,-53.94],[-25.04,-56.20],[-21.69,-59.61],[-16.1,-62.25],[-8.75,-63.46],[-1.18,-62.64],[3.8,-59.05],[5.3,-53.53]]],
  [1.85,[[10.13,-52.25],[14.65,-55.2],[17.93,-59.65],[18.85,-64.4],[20.81,-69.15]]],
  [1.42,[[11.55,-46.05],[16.18,-45.66],[20.55,-43.51],[23.43,-39.62],[23.12,-34.69],[21.84,-30.45],[18.5,-28]]],
  [1.32,[[-15,-37.49],[-14.99,-39.2],[-14.58,-41.7],[-14.08,-44.12],[-14.08,-46.31]]],
  [1.98,Array.from({length:31},(_,i)=>{let a=i/30*2*Math.PI;return [6+Math.cos(a)*(5.82+.31*Math.cos(a*3)), -48+Math.sin(a)*(5.65+.32*Math.sin(a*2))]})],
].map(([width,points])=>({width,points}));

export const COLLISION_BUILDINGS = [
  [-32,-8,1,39], // West street
  [8,32,1,39], // East street
  [-32,-16,-10.58,-4], // Alley tannery
  [-32,-21.04,-19,-10.58], // Ivy yard backing
  [-10,-6.49,-19,-4], // East service annex
  [-32,-21.99,-32.09,-19], // Back of apartments
  [-32,-28.7,-4,1], // Landing
  [29.99,32,-4,1] // Turnaround
];

// Conservative opaque volumes, in metres [west, east, north, south, roof].
// The street camera and vegetation cull against the same inset walls.
// Doorways, glazed rooms, fences and ruin fragments are deliberately absent.
export const SOLID_BLOCKS = [
  [-31.9,-8.13,1.14,17.41,5.31], [-31.9,-8.13,17.62,38.93,3.54],
  [8.14,31.89,1.13,14.73,4.17], [8.16,31.89,14.99,38.95,2.85],
  [-9.88,-6.61,-18.89,-4.13,7.99],[-31.88,-21.17,-18.89,-10.71,13.21],
  [-31.84,-22.14,-31.92,-19.11,20.43],[-31.84,-16.16,-10.42,-4.16,5.72]
];

export const ROT = p => [Math.cos(p),Math.sin(p)];
export function localToWorld(x,z,originX,originZ,yaw) {
  const [cos,sin]=ROT(yaw);
  return [originX + x*cos + z*sin,originZ + z*cos - x*sin];
}
export function aabb(x,z,w,d,yaw=0) {
  const a=Math.abs(Math.cos(yaw)),b=Math.abs(Math.sin(yaw));
  return {x,z,width:a*w+b*d,depth:b*w+a*d};
}
export function registerLayout(ctx) {
  const bound=(x0,x1,z0,z1)=>ctx.colliders.push({minX:x0,maxX:x1,minZ:z0,maxZ:z1,enabled:true});
  for (const extent of COLLISION_BUILDINGS) bound(...extent);
  for (const {x,z,w,d,yaw} of CAR_PLOTS) {
    // Layer short axis-aligned slices to keep diagonal car noses walkable.
    const n=Math.max(2,Math.ceil(d/0.61));
    for (let k=0;k<n;k++){
      const [cx,cz]=localToWorld(0, ((k+.5)/n-.5)*(d-.12),x,z,yaw);
      const {width,depth}=aabb(cx,cz,w*.88,(d-.15)/n,yaw);
      bound(cx-width*.5,cx+width*.5,cz-depth*.5,cz+depth*.5);
    }
  }
  ctx.vegetation??=[];
  ctx.parkPaths=PATHS;
  ctx.cars=CAR_PLOTS;
  ctx.puddles=PUDDLES;
  ctx.parks={
    cars:CAR_PLOTS.map(p=>aabb(p.x,p.z,p.w,p.d,p.yaw)),
    puddles:PUDDLES.map(p=>aabb(p.x,p.z,p.w,p.d,p.yaw)),
    paths:PATHS.flatMap(({width,points})=>points.flatMap(([x,z],i)=>{
      if(!i) return [];
      let [ax,az]=points[i-1];
      const n=Math.ceil(Math.hypot(ax-x,az-z)/1.4);
      return Array.from({length:n},(_,k)=>({
        x:ax+(x-ax)*(k+.5)/n,z:az+(z-az)*(k+.5)/n,
        width:Math.abs(ax-x)/n+width*.76,depth:Math.abs(az-z)/n+width*.76
      }));
    }))
  };
  return bound;
}
