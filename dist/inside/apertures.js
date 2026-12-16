/*
 * Parlor openings in world metres. The lintel profile is also used to build
 * the broken wall. A shaft cannot paint the missing upper half of a pane
 * onto the floor, or pass through an intact board in the right-hand sash.
 */
export const BREACH_LINTEL=Object.freeze([
  [-14.72,2.947],[-14.56,3.124],[-14.5,3.511],[-14.294,3.438],[-14.16,3.767],
  [-13.909,3.917],[-13.721,3.84],[-13.528,4.061],[-13.189,4.217],[-12.851,4.164],
  [-12.433,4.316],[-12.21,4.125],[-12.014,4.094],[-11.804,3.896],[-11.62,3.863]
].map(Object.freeze));

export const SASH_CENTRES=Object.freeze([-9.4,-6.15]);
export const SASH_WIDTH=2.3, SASH_SILL=1.02, SASH_HEIGHT=3;
const SHARDS=Object.freeze([{window:0,row:0,col:0},{window:1,row:2,col:0},{window:1,row:3,col:0}]);
export function missingPane(window,row,col) {
  return SHARDS.some(p=>p.window===window&&p.row===row&&p.col===col);
}
const smooth=(a,b,x)=>{
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
};
const fract=x=>x-Math.floor(x);

// The same parlor dust is seen at very different distances. A view
// down the whole alley should not accumulate an interior-strength
// sheet in front of the distant park. Keep the inside profile intact.
const PARLOR_VIEW=Object.freeze({park:-33.9,opening:-28.87,approach:-18.4,street:-10.7,suppression:.84});
export function parlorObserverGain(z) {
  const v=PARLOR_VIEW;
  return (.1+.9*smooth(v.park,v.opening,z))*(1-v.suppression*smooth(v.approach,v.street,z));
}
const planar=1.15;
const first=BREACH_LINTEL[0],last=BREACH_LINTEL.at(-1);
export function breachTransmission(x,y,soft=.087) {
  const edge=Math.max(first[0]-x,x-last[0]);
  if(edge>soft||y<-.15||y>4.5)return 0;
  let ceiling=last[1];
  for(let i=1;i<BREACH_LINTEL.length;i++){
    const [x0,h0]=BREACH_LINTEL[i-1],[x1,h1]=BREACH_LINTEL[i];
    if(x<x1){
      ceiling=h0+(h1-h0)*Math.max(0,(x-x0)/(x1-x0));
      break;
    }
  }
  return (1-smooth(-soft,soft,Math.max(edge,y-ceiling)))*smooth(-.06,.08,y);
}

// Shade bands below use broader edges than the holes in the mesh, mimicking
// diffuse sky rather than rendering hard projected cuts everywhere indoors.
export function sashFlux(x,y) {
  const win=x< -7.86?0:1,u=x-SASH_CENTRES[win];
  const rim=(1-smooth(1.08,1.18,Math.abs(u)))*(1-smooth(1.43,1.55,Math.abs(y-2.52)));
  if(!rim)return 0;
  const gx=(u+planar)*3/SASH_WIDTH,gy=(y-SASH_SILL)*4/SASH_HEIGHT;
  const edge=Math.min(Math.abs(fract(gx+.5)-.5),Math.abs(fract(gy+.5)-.5));
  const opening=.11+.68*smooth(.015,.095,edge);
  const a=fract(gx),b=fract(gy);
  // Only the empty centre of a broken pane passes full-strength outside
  // light. Wedged slivers remain captive in the top and bottom stops.
  const exposed=missingPane(win,Math.floor(gy),Math.floor(gx))?
    smooth(.20,.34,a)*(1-smooth(.79,.96,a))*smooth(.24,.38,b)*(1-smooth(.69,.85,b)):0;
  return rim*opening*(.64+.36*exposed);
}
export function sideDoorFlux(u,y) {
  return 1-smooth(-.08,.1,Math.max(Math.abs(u)-1.96,y-3.52,-y-.09));
}
export function northReflectedFlux(x,y) {
  return .427*breachTransmission(x,y)+.216*sashFlux(x,y);
}

const gl=n=>Number.isInteger(n)?n+'.0':String(n);
export const parlorObserverGLSL=`
  float parlorObserverGain(float z){
    float park=smoothstep(${gl(PARLOR_VIEW.park)},${gl(PARLOR_VIEW.opening)},z);
    float fromStreet=smoothstep(${gl(PARLOR_VIEW.approach)},${gl(PARLOR_VIEW.street)},z);
    return mix(.1,1.,park)*(1.-${gl(PARLOR_VIEW.suppression)}*fromStreet);
  }
`;
const lintel=BREACH_LINTEL.slice(1).map(([x,y],i)=>{
  const [a,b]=BREACH_LINTEL[i];
  return `if(x<${gl(x)})return mix(${gl(b)},${gl(y)},clamp((x-${gl(a)})/${gl(x-a)},0.,1.));`.replaceAll('x--','x+');
}).join('\n    ');
const breaks=SHARDS.map(p=>`(window==${p.window}.&&row==${p.row}.&&col==${p.col}.)`).join('||');
export const roomAperturesGLSL=`
  float breachHeight(float x) {
    ${lintel}
    return ${gl(last[1])};
  }
  float breachTransmission(vec2 p) {
    float edge=max(${gl(first[0])}-p.x,p.x+${gl(-last[0])});
    if(edge>.087||p.y<-.15||p.y>4.5)return 0.;
    return (1.-smoothstep(-.087,.087,max(edge,p.y-breachHeight(p.x))))*smoothstep(-.06,.08,p.y);
  }
  float sashFlux(vec2 p) {
    float window=p.x< -7.86?0.:1.;
    float u=p.x+(window==0.?9.4:6.15);
    float rim=(1.-smoothstep(1.08,1.18,abs(u)))*(1.-smoothstep(1.43,1.55,abs(p.y-2.52)));
    if(rim<=0.)return 0.;
    vec2 grid=vec2(u+1.15,p.y-1.02)*vec2(1.304347826,1.333333333);
    vec2 edge=abs(fract(grid+.5)-.5),f=fract(grid);
    float row=floor(grid.y),col=floor(grid.x);
    float broken=(${breaks})?
      smoothstep(.20,.34,f.x)*(1.-smoothstep(.79,.96,f.x))*smoothstep(.24,.38,f.y)*(1.-smoothstep(.69,.85,f.y)):0.;
    return rim*(.11+.68*smoothstep(.015,.095,min(edge.x,edge.y)))*(.64+.36*broken);
  }
  float houseDoor(vec2 p) {
    return 1.-smoothstep(-.08,.1,max(max(abs(p.x)-1.96,p.y-3.52),-p.y-.09));
  }
  vec2 houseOpening(vec2 p) {
    return vec2(breachTransmission(p),sashFlux(p));
  }
`;
