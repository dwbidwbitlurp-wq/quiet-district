// CPU lighting counterpart of interiors.js. Inputs/outputs are scene-linear.
// No texture reads, dynamic lights, allocations, or work on the animation loop.
import {breachTransmission,sashFlux,sideDoorFlux} from './apertures.js';
const sat = x => Math.max(0, Math.min(1, x));
const smooth = (a,b,x) => {
  const t=sat((x-a)/(b-a));
  return t*t*(3-2*t);
};
const rand=(x,y)=>{const a=Math.sin(x*12.971+y*78.233)*43758.5453;return a-Math.floor(a);};
const pane=(u,y,a,sill,spring,apex)=>{
  const w=Math.abs(u), h=apex-spring, k=(h*h-a*a)/(2*a);
  const rad=a+k-Math.hypot(w+k,Math.max(0,y-spring));
  const mask=smooth(-.11,.16,Math.min(y-sill,rad));
  return mask*(.12+.88*smooth(.018,.138,Math.min(w,Math.abs(y-sill-(spring-sill)*.56))));
};
function chapelSun(x,y,z){
  const n=Math.max(0,(z+19.69)/24),e=Math.max(0,(29.64-x)/34);
  if(n<e){
    const u=x+34*n,v=y+31*n;
    if(u>20&&u<24)return 1-smooth(3.21,4.82,v);
    return pane(u-(u<10.65?8.35:u<15.32?13:u<20?17.68:27),v,1.135,1.9,6.42,8.48);
  }
  return eastGate(z-24*e,y+31*e);
}
function eastGate(z,v){
  const u=Math.abs(z+12),r=Math.hypot(u,v-8.28);
  const light=(1-smooth(1.69,1.91,r))*(.13+.87*smooth(.076,.185,Math.min(u,Math.abs(v-8.28))));
  return Math.max(pane(u-4.45,v,1.185,1.37,5.48,7.88),light);
}
function homeSun(x,y,z){
  const n=(z+29.19)/24,e=(-4.22-x)/34;
  if(e<n&&e>=0)return sideDoorFlux(z+24-24*e,y+31*e);
  if(n<0)return 1;
  const dx=x+34*n,dy=y+31*n;
  const open=breachTransmission(dx,dy);
  // Signed only as an internal packing convention: the negative return
  // denotes transmitted amber light when there is no direct sky path.
  return open>0?open:-sashFlux(dx,dy);
}
// Ambient occlusion on the lighting grid. This follows the actual irregular
// pew layout rather than applying a generic dark decal down the aisle.
function seatContact(x,z){
  const i=Math.round((x-8.56)/1.728);
  if(i<0||i>7||(z<-12?(i===1||i===6):(i===0||i===4)))return 1;
  const u=Math.abs(x-8.56-i*1.728+.103), v=Math.abs(Math.abs(z+12)-3.72);
  return 1-.72*(1-smooth(.154,.759,u))*(1-smooth(1.915,2.557,v));
}
// An optional high-density floor bake supplies visibility, not colour. Keep
// the old vertex-only path unchanged for renderers without a shadow field.
export function roomShade(tile,x,y,z,nx,ny,nz,r,g,b,out,floorLight=null){
  tile=Math.round(tile);
  const u=Math.abs(ny)>.66?x:Math.abs(nx)>.7?z:x;
  const v=Math.abs(ny)>.66?z:y;
  const field=(tile===3||tile===14)&&ny>.9&&y<.24?floorLight:null;
  const grit=field?.97:.81+.32*rand(u,v)+.055*Math.cos(v*3.1+u*5.7);
  const blend=.82+.135*Math.sin(u*2.7+y*1.8)*Math.cos(v*2)+.113*Math.sin(u*.87+v*.45);
  const mat=grit*blend*(field?.contact??1);
  const ceiling=x>0?(tile===3&&ny<-.45&&y>8.6):(tile===1&&ny<-.9&&y>4.45);
  const wall=!ceiling&&(x>0?
       (x<6.12||x>29.9||z< -19.90||z> -4.10||y>14.1-.55*Math.abs(z+12)):
       (x< -18.9||x> -4.1||z> -19.10||z< -32.9||y>4.78));
  const lam=Math.max(0,(34*nx+31*ny-24*nz)*.019274);
  const upper=ny*.5+.5;
  let R,G,B;
  if(tile>=16&&tile<=19){
    const flux=tile===16?(x>29.2?(z>-12?4.63:.878):.386):tile===17?1.674:tile===18?1.017:.33;
    R=r*flux*grit;G=g*flux*grit;B=b*flux*grit;
  } else if(tile===20) {
    R=r*1.2+.11;G=g*1.2+.06;B=b*1.2+.012;
  } else if(wall){
    const a=mat*(.61+.39*smooth(.0,1.5,y));
    R=r*a*(.32+.24*upper+.94*lam);
    G=g*a*(.26+.38*upper+.78*lam);
    B=b*a*(.19+.46*upper+.57*lam);
  } else if(x>0) {
    const glow=.086+.159*smooth(12,29.9,x)+.036*smooth(3,7.5,Math.abs(z+12))+
         .175*(1-smooth(0,4.9,Math.hypot(x-6.29,z+12)))+.2*(1-smooth(0,4.6,Math.hypot(x-22,z+19.56)));
    const ambient=glow*(.42+.75*upper)*(1-.58*smooth(6.6,11.4,y));
    const pier=z< -16.468?Math.pow(2,-1.27*(((x-10.084)/1.42)**2+((y-1.368)/1.06)**2))*
        (1-smooth(-18.026,-16.468,z))*(.41+.59*Math.max(0,-nx*.669+ny*.212+nz*.713)):0;
    const d=Math.max(0,29.52-x), floor=tile===3&&y<.22&&ny>.9;
    const warm=1.48+2.331*(1-smooth(.36,2.32,y));
    const indirect=warm*eastGate(z+.392*d,y+.449*d)*(.18+.82*Math.max(0,nx*.86+ny*.43+nz*.27))*
                   smooth(14,21,x)*smooth(-16.2,-13.7,z)*(field?.bounce??1);
    const direct=chapelSun(x,y,z)*(.045+lam)*2.34*(field?.direct??1)+indirect;
    const bench=floor?seatContact(x,z):1;
    const occlusion=floor?(field?.65+.35*bench:bench)*(1-.72*(1-smooth(.31,1,Math.abs(x-25)))*(1-smooth(1.01,2.02,Math.abs(z+12)))):1;
    const a=mat*occlusion;
    R=r*a*(ambient+.022+direct+.313*pier);
    G=g*a*(ambient*.655+.021+direct*.666+.216*pier);
    B=b*a*(ambient*.376+.019+direct*.315+.13*pier);
  } else {
    const door=1-smooth(.25,4.7,Math.hypot(x+13.1,z+29.3));
    const side=1-smooth(.24,4.98,Math.hypot(x+4.3,z+24));
    const rear=smooth(28.8,31.7,-z);
    const portico=1-smooth(0,3.56,Math.hypot(x+13,z+19.33));
    let ambient=(.052+.043*(door+side+portico)+.29*rear)*(.51+.79*upper)*(ceiling?.56:1);
    // The hanging ivy shades the plaster, not the broken outer edge.
    if(tile===8&&nz>.75&&z< -28.842&&z> -29.03){
      ambient*=1-.714*(1-smooth(0,.872,Math.abs(x+11.284)))*smooth(.21,1.57,y);
    }
    const key=ceiling?0:homeSun(x,y,z)*(.023+lam)*1.56*(field?.direct??1);
    const open=Math.max(0,key),filtered=Math.max(0,-key);
    R=r*mat*(ambient*.928+open*.886+filtered*1.26);
    G=g*mat*(ambient*.921+open*.93+filtered*.893);
    B=b*mat*(ambient*.747+open*.824+filtered*.482);
    // Local, direction-sensitive return from two differently oriented
    // openings. Keep the unlit central floor and window frames in silhouette.
    if(z> -22.45){
      const tea=Math.pow(2,-1.68*(((x+7.31)/2.34)**2+((y-1.622)/1.21)**2))*
          smooth(-22.45,-20.603,z)*(.231+.769*Math.max(0,-nx*.351+ny*.481-nz*.806))*mat;
      R+=r*.19*tea;G+=g*.178*tea;B+=b*.133*tea;
    }
    if(x< -15.10){
      const seat=Math.pow(2,-1.71*(((z+23.795)/2.733)**2+((y-1.511)/1.42)**2))*
          (1-smooth(-17.23,-15.10,x))*(.14+.86*Math.max(0,nx*.855+ny*.496-nz*.151))*mat;
      R+=r*.174*seat;G+=g*.166*seat;B+=b*.142*seat;
    }
    // Match the projected spill on the damp return and the warmer pool
    // above the fan. Evaluate once at load on the ceiling's sparse grid.
    if(ceiling&&z< -22.1){
      const hotspot=grit*Math.pow(2,-2.01*(((x+10.82)/3.69)**2+((z+27.)/1.98)**2));
      R+=.108*hotspot;G+=.103*hotspot;B+=.077*hotspot;
    }
    if((tile===2||tile===7||tile===8)&&x> -12.21&&x< -11.54&&z> -29.49&&z< -28.81){
      const edge=grit*Math.abs(nx)*(.56+.44*smooth(.15,2,y));
      R+=.113*edge;G+=.109*edge;B+=.083*edge;
    }
    if(tile===11&&x> -10.87&&x< -9.19&&z< -28.673&&y>.8){
      R+=r*.116;G+=g*.168;B+=b*.061;
    }
    if(tile===3&&ny>.9&&z< -27.82){
      const age=smooth(28.48,30.77,-z)*(.42+.555*smooth(.73,1.837,Math.abs(x+13.14)));
      R*=1-.596*age;G*=1-.459*age;B*=1-.634*age;
    }
  }
  out.r=Math.max(.00018,R);out.g=Math.max(.00014,G);out.b=Math.max(.0001,B);
  return out;
}
