/*
 * A shaft is an elongated volume in the room. In its own elliptical metric
 * the ray integral is decomposed into a Gaussian lateral falloff and a cheap
 * finite-interval response. Integrating only up to the nearest visible
 * surface keeps the beam behind the fan and in front of the window.
 */
import {PARLOR_AIR} from '../inside/scattering.js';
const fade=new Float32Array(512);
for(let i=0;i<fade.length;i++)fade[i]=Math.exp(-i/80);
function shaft(source,end,width,gain,breadth=.75){
  const x=end[0]-source[0],y=end[1]-source[1],z=end[2]-source[2];
  const length=Math.hypot(x,y,z),k=1/length;
  return {x:source[0]+x*.44,y:source[1]+y*.44,z:source[2]+z*.44,
    u:x*k,v:y*k,w:z*k,width,gain,adjust:width/(length*breadth)-1};
}
function haze([x,y,z],[dx,dy,dz],span,width,gain){
  const inv=1/Math.sqrt(dx*dx+dy*dy+dz*dz);
  return {x,y,z,u:dx*inv,v:dy*inv,w:dz*inv,width,gain,adjust:width/span-1,haze:true};
}
const chapelShafts=[
  haze([25.784,3.876,-8.843],[.878,.469,.358],6.851,2.14,164),
  haze([24.547,6.383,-11.2],[.906,.412,-.234],7.21,2.66,22),
  haze([16.71,2.374,-14.102],[.627,.478,-.66],8.314,1.284,23),
  haze([22.116,1.917,-10.813],[.836,.354,.266],6.941,2.917,36),
  shaft([29.43,5.82,-7.55],[21.66,.25,-5.2],1.22,33),
  shaft([29.43,5.12,-7.96],[21.66,.10,-5.9],.38,29),
  shaft([29.43,4.64,-7.34],[22.08,.16,-5.52],.19,16),
  shaft([29.41,8.25,-12.1],[20.9,3.54,-10.60],2.20,12),
  shaft([17.63,5.5,-19.58],[11.3,.14,-15.27],1.14,22),
  shaft([21.92,2.52,-19.54],[17.71,.14,-15.76],1.35,76)
];
const parlorShafts=[
  ...PARLOR_AIR.map(p=>({...haze(p.from,p.axis,p.span,p.radius,p.energy*635),cool:!p.filtered,atrium:p.atrium})),
  {...shaft([-12.834,3.987,-29.014],[-15.277,.177,-24.937],.82,34),cool:true},
  {...shaft([-12.464,3.976,-28.821],[-11.852,.188,-26.842],.67,41),cool:true},
  {...shaft([-13.645,3.814,-28.977],[-9.351,.227,-25.804],.39,34),cool:true},
  {...shaft([-13.32,3.43,-29.11],[-8.75,.34,-25.57],.31,24),cool:true},
  {...shaft([-13.785,3.994,-28.928],[-8.349,.832,-25.804],.69,49),cool:true},
  {...shaft([-13.611,3.832,-28.873],[-8.222,.548,-25.64],.236,32),cool:true},
  {...shaft([-10.041,2.67,-29.118],[-7.86,.206,-26.67],.465,21),cool:false}
];
const clip=x=>x< -1?-1:x>1?1:x;
export function illuminateAir(f,chapel,glow,cols,rows,amount,coolGlow=null) {
  const {depth,inv,width,height,fx,fy,hw,hh}=f;
  const eyeX=inv[12],eyeY=inv[13],eyeZ=inv[14];
  // From behind the collapsed slab the eye is level with the sunlit
  // dust. As the viewer reaches the breach, keep the panes readable.
  const behind=Math.max(0,Math.min(1,(-eyeX-13.33)/2.75));
  const across=behind*behind*(3-2*behind);
  for(const a of chapel?chapelShafts:parlorShafts) {
    const {x,y,z,u,v,w,width:r,gain,adjust:k}=a;
    const target=a.cool&&coolGlow?coolGlow:glow;
    const originX=eyeX-x,originY=eyeY-y,originZ=eyeZ-z;
    const off=k*(originX*u+originY*v+originZ*w);
    const ox=originX+off*u,oy=originY+off*v,oz=originZ+off*w;
    const inverseRadius=1/r,scale=80*inverseRadius*inverseRadius;
    const origin2=ox*ox+oy*oy+oz*oz;
    const intensity=gain*amount*.5;
    for(let j=0,b=0;j<rows;j++,b+=cols) {
      const row=Math.min(height-1,j*8+4),py=(hh-row-.5)/fy;
      const X=inv[4]*py-inv[8],Y=inv[5]*py-inv[9],Z=inv[6]*py-inv[10];
      for(let i=0;i<cols;i++){
        const col=Math.min(width-1,i*8+4),px=(col+.5-hw)/fx;
        const rx=X+inv[0]*px,ry=Y+inv[1]*px,rz=Z+inv[2]*px;
        const delta=k*(rx*u+ry*v+rz*w);
        const dx=rx+delta*u,dy=ry+delta*v,dz=rz+delta*w;
        const l2=dx*dx+dy*dy+dz*dz;
        const dot=-(ox*dx+oy*dy+oz*dz);
        const nearest=dot/l2;
        const error=(origin2-dot*nearest)*scale;
        if(error>=511)continue;
        const invZ=depth[row*width+col],reach=invZ?1/invZ:230;
        const outside=nearest<0?nearest:nearest>reach?nearest-reach:0;
        const finite=error+outside*outside*l2*scale;
        if(finite>=511)continue;
        const rate=Math.sqrt(l2)*inverseRadius;
        const visibility=clip(nearest*rate)+clip((reach-nearest)*rate);
        if(visibility<=0)continue;
        let ambient=intensity*visibility*fade[Math.max(0,finite|0)];
        if(chapel){
          const cone=(.932*rx+.220*ry+.289*rz)/Math.sqrt(rx*rx+ry*ry+rz*rz);
          const fwd=Math.min(1,Math.max(0,(cone+.21)/.90));
          ambient*=.146+.854*fwd*fwd*(3-2*fwd);
        }else{
          const y=eyeY+ry*reach,h=Math.min(1,Math.max(0,(y-.15)/2.02));
          ambient*=.29+.71*h*h*(3-2*h);
          const cone=(.889*rx+.201*ry-.409*rz)/Math.sqrt(rx*rx+ry*ry+rz*rz);
          const fwd=Math.min(1,Math.max(0,(cone-.801)/.178));
          const facing=fwd*fwd*(3-2*fwd);
          ambient*=a.atrium?.56+.43*(1-across):a.haze?
            .375+(.206+.65*across)*facing:.35+(.64+1.93*across)*facing;
        }
        target[b+i]+=ambient;
      }
    }
  }
}

// Render the same seeded dust particles as the main renderer. The camera
// projects the position before the small bilinear footprint is distributed;
// a mote behind a shelf or the ceiling fan cannot shine through it.
export function sunMotes(f,sets) {
  if(!sets?.length||f.quality===0)return;
  const {matrix:m,width,height,depth,pixels}=f;
  for(const cloud of sets){
    const material=cloud.material;
    if(!material.visible)continue;
    let shown=true;
    for(let node=cloud;node;node=node.parent)if(!node.visible){shown=false;break;}
    if(!shown)continue;
    const {position:p,phase:s}=cloud.geometry.attributes;
    const {start,count}=cloud.geometry.drawRange,limit=Math.min(p.count,start+count);
    const age=material.uniforms.age.value*.357;
    const tint=material.uniforms.tint.value,a=cloud.matrixWorld.elements;
    for(let k=start;k<limit;k++){
      const phase=age+s.getX(k),j=s.getY(k),v=s.getZ(k);
      const u=p.getX(k)+.118*Math.sin(phase);
      const h=p.getY(k)+.096*Math.cos(phase*.87+v*7);
      const w=p.getZ(k)+.061*Math.sin(phase*.63+j*8);
      const x=a[0]*u+a[4]*h+a[8]*w+a[12];
      const y=a[1]*u+a[5]*h+a[9]*w+a[13];
      const z=a[2]*u+a[6]*h+a[10]*w+a[14];
      const d=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
      if(d<.35||d>=21)continue;
      const q=1/d;
      const sx=f.hw+f.fx*(m[0]*x+m[4]*y+m[8]*z+m[12])*q-.5;
      const sy=f.hh-f.fy*(m[1]*x+m[5]*y+m[9]*z+m[13])*q-.5;
      if(sx<0||sy<0||sx>=width-1||sy>=height-1)continue;
      const ix=sx|0,iy=sy|0;
      const fade=Math.min(1,(d-.35)/1.31,(21-d)/13);
      const pulse=.716+.284*Math.sin(phase*2.7+j*4);
      const size=Math.max(.87,Math.min(2.77,(.36+j)*6.5*q));
      const power=fade*(.078+.158*v)*pulse*size*1.41;
      for(let row=0;row<2;row++)for(let col=0;col<2;col++){
        const i=(iy+row)*width+ix+col;
        if(depth[i]>=q)continue;
        const amount=power*(col?sx-ix:1-sx+ix)*(row?sy-iy:1-sy+iy);
        const c=pixels[i],r=c&255,g=c>>>8&255,b=c>>>16&255;
        const red=r+(255-r)*amount*tint.x,green=g+(255-g)*amount*tint.y,blue=b+(255-b)*amount*tint.z;
        pixels[i]=0xff000000|(blue<<16)|(green<<8)|(red|0);
      }
    }
  }
}
