/*
 * Quiet District · interiors
 * Individually composed chancel and abandoned apartment. 1u = 1m. No external models.
 * One scalar atlas, indexed static batches, aperture-matched projected sunlight.
 * City space is also the texture/lighting space, so the shell, reveal and rubble
 * meet without moving decals or per-object light sources.
 */

import {bakeRoomShadows,roomShadeGLSL} from './inside/shadow.js';
import {BREACH_LINTEL,SASH_CENTRES,SASH_WIDTH,SASH_HEIGHT,SASH_SILL,missingPane,parlorObserverGLSL,roomAperturesGLSL} from './inside/apertures.js';
import {parlorAirGLSL} from './inside/scattering.js';

const TIMBER=0, LIME=1, BRICK=2, PLANKS=3, SMEAR=4, METAL=5, FABRIC=6, GRIT=7,
      DAMP=8, MASON=9, LEAD=10, MOSS=11, PAPER=12, STONE=13, TILE=14, PLAIN=15,
      LANCET=16, ROSE=17, HAZE=18, DUSK=19, CLUE=20, BRASS=21;
const PI=Math.PI, TAU=2*PI;
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const len=a=>Math.hypot(...a);
const unit=a=>mul(a,1/(len(a)||1));
const half=(a,b)=>mul(add(a,b),.5);
const UP=[0,1,0];
const TRIM=0x5c3923, WALNUT=0x59351f, CARVED=0x754a2e, WARM=0xc6a06b;
const METAL_DARK=0x443832, BRONZE=0x9d713b, ROCK=0xa38c71;
const common=`
  varying vec2 chapelUv;
  varying vec3 chapelPos;
  varying vec3 chapelNorm;
  varying float chapelMat;
  varying vec4 trimSpace;
`;
const functions=`
  uniform sampler2D chapelAtlas;
  uniform float roomLamp;
  uniform vec3 roomAxis;
  uniform float roomFine;
  ${roomShadeGLSL}
  // 4x4 atlas with 8-pixel periodic padding, landscape mapping + mips.
  float ct(float tile, vec2 st) {
    vec2 a=vec2(mod(tile,4.),floor(tile*.25));
    vec2 tc = (a + fract(st)*.95833333 + .02083333)*.25;
    vec2 dx=dFdx(st)*.23958333,dy=dFdy(st)*.23958333;
    // Some mobile and software drivers still estimate anisotropy from the
    // folded coordinate. A derivative quad across the wrap must never see
    // the neighbouring material in the smallest mip levels.
    vec2 jump=max(abs(dFdx(tc)),abs(dFdy(tc)));
    if(max(jump.x,jump.y)>.128){
      float slope=max(dot(dx,dx),dot(dy,dy));
      return textureLod(chapelAtlas,tc,clamp(.5*log2(max(1.e-10,slope))+10.5,0.,4.)).r;
    }
    return textureGrad(chapelAtlas,tc,dx,dy).r;
  }
  // Perturb the geometric normal by the world-space derivative of the
  // surface relief. Clamping the slope protects silhouettes and distant mips.
  vec3 reliefNormal(vec3 p,vec3 n,float height){
    vec3 dx=dFdx(p),dy=dFdy(p);
    vec3 tx=cross(dy,n),ty=cross(n,dx);
    float det=dot(dx,tx),area=max(1e-10,abs(det));
    vec3 slope=sign(det)*(dFdx(height)*tx+dFdy(height)*ty);
    slope*=min(1.,.51*area/max(length(slope),1e-10));
    return normalize(n-slope/area);
  }
  // Integrated extinction in a finite shaft of air. The nearest point on the
  // camera-to-surface segment bounds each beam, including when walking through it.
  float air(vec3 p,vec3 centre,vec3 axis,float span,float r) {
    vec3 o=cameraPosition-centre,d=p-cameraPosition;
    vec3 v=normalize(axis);
    o+=v*(dot(v,o)*(r/span-1.));
    d+=v*(dot(v,d)*(r/span-1.));
    float l=max(.00001,dot(d,d));
    float t=-dot(o,d)/l;
    float inv=sqrt(l)/r;
    float range=.5*(clamp(t*inv,-1.,1.)+clamp((1.-t)*inv,-1.,1.));
    vec3 q=o+d*clamp(t,0.,1.);
    return exp2(-1.48*dot(q,q)/(r*r))*max(.0,range);
  }
  float pane(float u,float y,float a,float sill,float shoulder,float tip) {
    float w = abs(u);
    float h = tip-shoulder, k = (h*h-a*a)/max(.001,2.0*a);
    float yard = (a+k)-length(vec2(w+k,max(y-shoulder,0.)));
    float open = smoothstep(-.037,.057,min(y-sill,yard));
    float bars = smoothstep(.042,.095,min(w,abs(y-mix(sill,shoulder,.56))));
    return open*(.09+.91*bars);
  }
  float sideLight(vec2 p) {
    float x=p.x, y=p.y;
    if(x>20.&&x<24.) return 1.-smoothstep(3.4,4.7,y);
    float c=x<10.65?8.35:x<15.32?13.:x<20.?17.68:27.;
    return pane(x-c,y,1.135,1.9,6.42,8.48);
  }
  float eastLight(vec2 p) {
    float z=abs(p.x+12.), y=p.y;
    float w = pane(z-4.45,y,1.185,1.37,5.48,7.88);
    vec2 d=vec2(z,y-8.28);
    float a=length(d);
    float r=1.-smoothstep(1.775,1.845,a);
    r*=.13+.87*smoothstep(.103,.163,min(z,abs(d.y)));
    r*=.37+.63*smoothstep(.018,.056,min(abs(a-1.19),abs(a-1.48)));
    return max(w,r);
  }
  // Irradiance and reflection see the same irregular opening. The first
  // component transmits daylight, the second is filtered by old glass.
  ${roomAperturesGLSL}
  vec2 roomLight(vec3 p) {
    float n=(p.z+29.19)/24.;
    float east=(-4.22-p.x)/34.;
    if(east<n && east>=0.) {
      vec2 d=vec2(p.z-24.*east+24.,p.y+31.*east);
      return vec2(houseDoor(d),0.);
    }
    if(n>=0.)return houseOpening(p.xy+vec2(34.,31.)*n);
    return vec2(1.,0.);
  }
`;
const surface=`
  {
    vec3 p=chapelPos;
    vec3 n=normalize(chapelNorm)*(gl_FrontFacing?1.:-1.);
    vec3 an=abs(n);
    vec3 V=normalize(cameraPosition-p);
    float m=floor(chapelMat+.5);
    bool chapel=p.x>0.;
    vec2 st=chapelUv;
    vec2 wp=an.y>.67?p.xz:(an.x>an.z?p.zy:p.xy);
    if(m==4.){
      // A single oblique projection keeps the glaze continuous across
      // rounded vessels instead of restarting the grain on every facet.
      wp=p.xy+vec2(-.43,.347)*p.z; st=wp*.97;
    }
    if(m==6.)wp=chapelUv*1.3;
    float tile=m;
    if(m==1.||m==8.||m==13.) st=wp/3.48;
    if(m==2.) st=wp/vec2(2.30,1.94);
    if(m==3.) st=wp/vec2(3.6,2.46);
    if(m==9.) st=wp/vec2(2.68,2.53);
    if(m==14.) st=wp/vec2(3.6,3.6);
    if(m==16.||m==17.) {tile=10.; st=wp/vec2(1.33,1.69);}
    if(m==18.||m==19.) {tile=4.; st=wp/1.82;}
    if(m==20.) {tile=12.;}
    if(m==21.) {tile=5.;}
    float detail=ct(tile,st);
    if(m==6.&&trimSpace.z>.5&&roomFine>.0){
      // A soft weave wraps over the top, edge piping and vertical skirt.
      vec3 blend=pow(an,vec3(3.));
      blend/=max(.001,dot(blend,vec3(1.)));
      detail=dot(blend,vec3(ct(6.,p.zy*.92),ct(6.,p.xz*.92),ct(6.,p.xy*.92)));
    }
    float broad=ct(11.,wp*.165+vec2(.38,.13));
    float streak=ct(8.,wp/vec2(3.07,5.4));
    float grain=detail*detail*1.88;
    float rough=mix(.47,1.23,broad)*mix(.49,1.16,streak);
    vec3 c=diffuseColor.rgb;
    if(m==1. || m==2. || m==9.) rough=mix(.965,rough,.67);
    vec3 albedo=c*grain*(m==20.?1.0:rough);
    if(m==6.&&trimSpace.y>.5){
      vec2 thread=vec2(st.x+st.y,st.x-st.y)*11.48;
      vec2 seam=abs(fract(thread+.5)-.5);
      float stitch=(1.-smoothstep(.017,.079,min(seam.x,seam.y)));
      albedo=mix(albedo,albedo*vec3(1.13,1.34,1.46)+vec3(.036,.024,.009),stitch*.69);
    }
    if(m==0.||m==5.||m==21.) {
      vec2 edge=min(trimSpace.xy,trimSpace.zw-trimSpace.xy);
      float rim=1.-smoothstep(.0,.012+max(.0,detail-.65)*.022,min(edge.x,edge.y));
      float exposed=rim*(.39+.61*smoothstep(.35,.8,streak));
      albedo=mix(albedo,albedo*1.35+vec3(.047,.031,.011),exposed*.58);
    }
    float relief=detail*(m==0.?.0048:m==3.?.012:m==2.?.019:.008);
    if(roomFine>.0&&(m==1.||m==8.)&&an.y<.845){
      // Fractured lime and plaster expose an older course of brick. The pale
      // edge sits above the substrate rather than printing an opaque stain.
      float damp=1.-smoothstep(.17,2.1,p.y);
      float pore=.50*broad+.36*streak+.14*detail;
      float limit=(m==8.?.545:.531)+.061*damp;
      float lost=1.-smoothstep(limit-.012,limit+.007,pore);
      float chipped=1.-smoothstep(.0,.017,abs(pore-limit-.011));
      float brick=ct(2.,wp/vec2(2.30,1.94));
      vec3 underneath=vec3(.317,.162,.083)*brick*brick*(.64+.52*broad);
      albedo=mix(albedo,underneath,lost*roomFine);
      albedo+=vec3(.086,.054,.029)*chipped*roomFine;
      albedo*=mix(vec3(1.),vec3(.7,.74,.51),damp*(1.-smoothstep(.41,.72,broad)));
      relief+=roomFine*(chipped*.0029-lost*.011);
    }
    // Resolve the fine sand in mortar and the shorter grain at arm's
    // length. Sample a second physical scale from the scalar atlas rather
    // than sharpening the image. Let its own derivatives select the mip.
    if(roomFine>.0&&(m==0.||m==1.||m==2.||m==3.||m==5.||m==7.||m==8.||m==9.||m==13.)){
      float nearField=(1.-smoothstep(.59,3.8,distance(cameraPosition,p)))*roomFine;
      bool plank=m==0.||m==3.;
      vec2 fineUv=plank?st*vec2(4.173,3.07):wp*vec2(2.17,2.095);
      float micro=ct(plank?0.:7.,fineUv+vec2(.174,.713))-(plank?.72:.69);
      albedo*=1.+micro*nearField*(plank?.51:.796);
      relief+=micro*nearField*(plank?.00081:.00097);
    }
    vec3 N=roomFine>.0&&m<16.?reliefNormal(p,n,relief*roomFine):n;
    vec3 lc=normalize(vec3(34.,31.,-24.));
    float lambert=max(0.,dot(N,lc));
    float yn=n.y*.5+.5;
    bool shell=chapel?
       (p.x<6.12||p.x>29.9||p.z< -19.90||p.z> -4.10||p.y>14.1-.55*abs(p.z+12.)):
       (p.x< -18.9||p.x> -4.1||p.z> -19.10||p.z< -32.9||p.y>4.78);
    vec3 col=vec3(0.);
    if(m>=16. && m<=19.) {
      float attenuation = max(.01,grain)*rough;
      float pass=1.;
      if(m==16.) {
        pass=p.x>29.2?(p.z> -12.?4.97:.691):.289;
        // Transmission through old rolled panes. Broad clarity belongs
        // to the pane itself, not the bloom function or camera exposure.
        float clarity=smoothstep(.367,.711,ct(4.,wp/vec2(2.44,2.77))+.17*(streak-.7));
        pass*=mix(.729,1.19,clarity);
        // Outward faces read as darker street reflections, not lit display boards.
        if((p.x>29.2 && n.x>.3)||(p.z< -19. && n.z<-.3)||(p.z> -5. && n.z>.3)) pass=.27;
      } else if(m==17.) {
        pass=n.x>.3?.36:1.239;
      } else if(m==18.) {
        // Dirt settles against the rebates of the old three-by-four sashes.
        vec2 cell=fract(vec2((p.x+(p.x< -7.86?10.55:7.3))*1.3043478,(p.y-1.02)*1.33333));
        cell=min(cell,1.-cell);
        float rail=min(cell.x,cell.y);
        float grime=mix(.541,1.,smoothstep(.0,.159,rail+(streak-.7)*.18));
        pass=(n.z<-.4?.329:.978)*grime;
      } else pass=.31+.23*pow(1.-abs(dot(n,V)),3.);
      col=c*attenuation*pass;
    } else if(m==20.) {
      col=c*(.96+grain*.36)+vec3(.11,.068,.011);
    } else if(shell) {
      vec3 ambient=mix(vec3(.32,.259,.188),vec3(.56,.64,.65),yn);
      col=albedo*(ambient+vec3(.93,.78,.57)*lambert);
      float dampZone=1.-smoothstep(.12,1.63+(broad-.66)*1.4,p.y);
      col*=mix(vec3(1.),vec3(.48,.535,.39),dampZone);
      if(!chapel&&p.z> -19.12&&n.z>.45){
        float bay=abs(fract((p.x+19.)/3.)-.5)*3.;
        float sill=(1.-smoothstep(.959,1.289,bay))*smoothstep(4.932,5.47,p.y)*step(p.y,5.475);
        float belt=smoothstep(4.18,4.731,p.y)*step(p.y,4.734);
        float overhang=smoothstep(8.189,9.038,p.y)*step(p.y,9.1);
        col*=1.-.492*max(sill,max(belt,overhang));
        col*=1.-.259*(1.-smoothstep(-17.7,-14.5,p.x));
      }
      if(m==1.||m==2.||m==9.){
        float drips=1.-smoothstep(.36,.72,streak+broad*.2);
        col*=mix(vec3(1.),vec3(.417,.445,.311),drips);
        if(!chapel&&m==2.&&((p.x< -18.971&&n.x<-.8)||(p.z< -32.971&&n.z<-.8))){
          bool west=p.x< -18.971&&n.x<-.8;
          float vent=west?min(abs(p.z+22.67),abs(p.z+30.572)):abs(p.x+6.113);
          float runoff=1.-smoothstep(.0,.44,abs(vent-(west?.354:.582)));
          runoff*=1.-smoothstep(.89,1.281,p.y);
          if(west)runoff=max(runoff,1.-smoothstep(.029,.428,abs(p.z+28.119)));
          float stain=clamp(1.34-broad+(.67-streak)*.86,0.,1.);
          col*=mix(vec3(1.),vec3(.261,.341,.226),runoff*stain);
        }
      }
    } else if(chapel) {
      vec3 visibility=roomVisibility(p,true);
      float nl=max(0.,(p.z+19.69)/24.);
      float el=max(0.,(29.64-p.x)/34.);
      float sun=nl<el?sideLight(vec2(p.x+34.*nl,p.y+31.*nl)):
                        eastLight(vec2(p.z-24.*el,p.y+31.*el));
      float floorShade=.52+.48*smoothstep(.05,.94,p.y);
      float apse=smoothstep(12.,29.9,p.x);
      float outer=smoothstep(3.,7.5,abs(p.z+12.));
      float overhead=1.-.566*smoothstep(6.6,11.4,p.y);
      float west=1.-smoothstep(.0,4.9,distance(p.xz,vec2(6.29,-12.)));
      float north=1.-smoothstep(.0,4.6,distance(p.xz,vec2(22.,-19.56)));
      float v=.052+.123*apse+.029*outer+.175*west+.182*north;
      float cornice=min(1.,.51+smoothstep(.0,2.1,p.y));
      float rib=min(min(abs(p.x-10.65),abs(p.x-15.32)),min(abs(p.x-19.74),abs(p.x-24.22)));
      float recess=mix(1.,.56+.44*smoothstep(0.,1.21,rib),outer);
      v*=mix(1.,cornice*recess,an.z);
      vec3 indirect=vec3(1.,.663,.38)*v*(.44+yn*.70)*overhead;
      indirect+=vec3(.027,.026,.023);
      // The bright pier beside the hymn cupboard sends a narrow return
      // along the woodwork, grazing the lettering on the books.
      vec2 pier=(p.xy-vec2(10.084,1.368))/vec2(1.42,1.06);
      float library=exp2(-1.27*dot(pier,pier))*(1.-smoothstep(-18.026,-16.468,p.z));
      indirect+=vec3(.313,.216,.13)*library*(.41+.59*max(.0,dot(N,vec3(-.669,.212,.713))));
      float glass=ct(10.,vec2(p.x*.408,p.z*.465));
      float spill=visibility.x*sun*(.04+lambert)*(.37+glass*glass*1.05)*2.65;
      float t0=max(.0,29.52-p.x);
      float reflection=eastLight(vec2(p.z+.392*t0,p.y+.449*t0));
      // West-facing shafts bounce off the broken pews and damp sanctuary
      // boards. The grazing return reaches the floor, not the high ceiling.
      float warm=1.61+3.681*(1.-smoothstep(.36,2.32,p.y));
      spill+=visibility.y*reflection*(.17+.77*max(.0,dot(n,vec3(.86,.43,.27))))*
             (.39+detail*.69)*smoothstep(14.,21.,p.x)*smoothstep(-16.2,-13.7,p.z)*warm;
      col=albedo*(visibility.z*indirect*mix(floorShade,1.,yn*yn)+vec3(1.,.654,.304)*spill);
      if(m==3.&&n.y>.8) {
        vec3 ray=reflect(-V,vec3(0.,1.,0.));
        ray.xz+=(vec2(streak,detail)-vec2(.72))*.063;
        vec2 hit=p.zy+ray.zy*min(80.,(29.63-p.x)/max(.021,ray.x));
        float e=eastLight(hit)*smoothstep(.04,.24,ray.x);
        // The wet boards reflect both sharp muntins and a broader patch
        // of amber air in front of the reredos. Anchor both to the same ray.
        vec2 diffuseHit=(hit-vec2(-11.48,4.364))/vec2(2.392,2.77);
        float diffuseReflection=exp2(-1.879*dot(diffuseHit,diffuseHit))*smoothstep(.14,.55,ray.x);
        hit=p.xy+ray.xy*min(80.,(19.63+p.z)/max(.021,-ray.z));
        float s=sideLight(hit)*smoothstep(.04,.24,-ray.z)*step(6.,hit.x)*step(hit.x,29.9);
        float grainFlood=smoothstep(.50,.83,detail+streak*.162);
        float pooling=smoothstep(.28,.83,broad+.168*(detail-.65))*mix(.69,1.,grainFlood);
        float sharp=(e*.412+s*.234)*pooling*max(.01,broad-.214);
        float mist=diffuseReflection*(.056+.204*pooling);
        float glint=visibility.z*(sharp+mist)*pow(1.-max(V.y,.0),2.);
        col+=vec3(1.,.615,.252)*glint*clamp((detail-.418)*2.35,.0,1.);
      }
    } else {
      vec3 visibility=roomVisibility(p,false);
      vec2 lux=roomLight(p)*visibility.x;
      float opening=1.-smoothstep(.35,4.9,length(p.xz-vec2(-13.1,-29.3)));
      float side=1.-smoothstep(.35,5.,length(p.xz-vec2(-4.3,-24.)));
      float atrium=smoothstep(28.8,31.7,-p.z);
      float port=1.-smoothstep(.0,3.6,distance(p.xz,vec2(-13.,-19.33)));
      vec3 ambient=vec3(.039,.039,.037)*(.45+.76*yn)
                  +vec3(.044,.052,.050)*opening+vec3(.043,.046,.032)*(side+port)
                  +vec3(.249,.306,.242)*atrium;
      // Diffuse return from the open wall onto the tableware, and from
      // the east doorway onto the old sofa. These pools stay anchored to
      // the receiving walls; the window jambs and ceiling are not lifted.
      vec2 dresser=(p.xy-vec2(-7.31,1.622))/vec2(2.34,1.21);
      vec2 seat=(p.zy-vec2(-23.795,1.511))/vec2(2.733,1.42);
      float tea=exp2(-1.68*dot(dresser,dresser))*smoothstep(-22.45,-20.603,p.z);
      float lounge=exp2(-1.71*dot(seat,seat))*(1.-smoothstep(-17.23,-15.10,p.x));
      ambient+=vec3(.19,.178,.133)*tea*(.231+.769*max(0.,dot(N,vec3(-.351,.481,-.806))));
      ambient+=vec3(.174,.166,.142)*lounge*(.14+.86*max(0.,dot(N,vec3(.855,.496,-.151))));
      vec3 direct=(vec3(.886,.930,.824)*lux.x+vec3(1.26,.893,.482)*lux.y)*(.03+lambert)*1.55;
      // A slumped ivy mat shades the inner jamb below the broken lintel.
      // Keep direct sunlight on the exposed splinters and glass.
      if(m==8.&&n.z>.75&&p.z< -28.842&&p.z> -29.03){
        float creeper=(1.-smoothstep(.0,.872,abs(p.x+11.284)))*smoothstep(.21,1.57,p.y);
        ambient*=1.-.714*creeper;
      }
      col=albedo*(ambient*visibility.z+direct);
      if(m==3.&&n.y>.9&&p.z< -27.82){
        float age=smoothstep(.03,1.,(-p.z-28.28)*.47-.724+streak);
        float edge=smoothstep(.73,1.837,abs(p.x+13.14));
        float wet=smoothstep(.36,.736,1.-broad+.227*streak);
        col*=mix(vec3(1.),vec3(.382,.515,.317),age*(.34+.637*max(edge,wet)));
        col+=vec3(.034,.041,.019)*age*wet*pow(1.-clamp(V.y,.0,1.),2.);
      }
      if(m==3.&&n.y>.8&&p.z> -29.18&&p.z< -21.2&&roomFine>.0){
        // Floorboards near the missing roof still carry a thin film of
        // water. Reflect the actual window grids and the two open doors.
        vec3 ray=reflect(-V,vec3(0.,1.,0.));
        ray.xz+=(vec2(streak,detail)-vec2(.72))*.116;
        float east=max(0.,-4.4-p.x)/max(.01,ray.x);
        float north=(29.18+p.z)/max(.01,-ray.z);
        vec2 atE=p.zy+vec2(24.,0.)+ray.zy*min(80.,east);
        float e=houseDoor(atE);
        vec2 atN=p.xy+ray.xy*min(80.,north);
        vec2 gate=houseOpening(atN);
        float wet=smoothstep(.39,.788,broad+.37*(streak-.673));
        wet*=smoothstep(-29.18,-28.76,p.z)*(1.-smoothstep(-24.13,-21.2,p.z));
        float spark=.54*e*smoothstep(.06,.27,ray.x)
                    +dot(gate,vec2(.427,.216))*smoothstep(.06,.29,-ray.z);
        float reflection=visibility.z*wet*pow(1.-clamp(V.y,.0,1.),3.)*spark;
        col+=vec3(.907,.796,.558)*reflection*clamp((detail-.39)*2.1,0.,1.)*roomFine;
      }
      if((m==2.||m==7.||m==8.)&&p.x> -12.21&&p.x< -11.54&&p.z> -29.49&&p.z< -28.81){
        float bounce=max(.0,-n.x)*(.278+.849*detail+.459*streak);
        col+=vec3(.118,.115,.091)*bounce*(.49+.51*smoothstep(.15,2.,p.y))*mix(.89,grain,.76);
      }
      if(m==11.&&p.x> -10.87&&p.x< -9.19&&p.z< -28.673&&p.y>.8){
        // Semi-translucent at the perimeter, nearly black against the panes.
        col+=c*vec3(.136,.194,.071)*(.26+detail);
      }
      if(p.y>4.31&&p.z< -22.1&&n.y<-.31&&(m==1.||m==7.)){
        // Pale light reflected from the missing wall picks out the damp
        // ceiling behind the five blades. The fan itself remains in shadow.
        vec2 spillUv=(p.xz-vec2(-10.82,-27.00))/vec2(3.69,1.98);
        float spot=exp2(-2.01*dot(spillUv,spillUv));
        float oldPlaster=.259+.874*smoothstep(.457,.816,.54*detail+.24*streak+.22*broad);
        col+=vec3(.119,.112,.084)*spot*oldPlaster;
      }
    }
    if(m==0.&&roomFine>.0&&!shell&&p.y<2.8){
      // Soft window streaks on polished walnut, interrupted by rough grain.
      vec3 aperture=chapel?vec3(29.39,4.117,-7.55):vec3(-12.95,2.868,-29.12);
      vec3 l=normalize(aperture-p);
      vec3 r=reflect(-V,normalize(mix(n,N,.183)));
      float coat=smoothstep(.502,.836,.43*streak+.57*detail);
      float wax=pow(max(0.,dot(r,l)),34.)*.172+.021*pow(max(0.,dot(r,l)),5.);
      float grazing=pow(1.-clamp(dot(n,V),0.,1.),4.)*.041;
      float shine=(.74*wax+grazing*max(.0,dot(n,l)))*(.23+.77*coat);
      shine*=1.-smoothstep(2.06,2.798,p.y);
      col+=(chapel?vec3(1.,.581,.239):vec3(.85,.879,.724))*shine*roomFine;
    }
    if(m==4.&&roomFine>.0){
      vec3 r=reflect(-V,normalize(mix(n,N,.106)));
      float gleam=pow(max(0.,dot(r,normalize(vec3(-.23,.52,-1.)))),15.);
      float rim=pow(1.-clamp(dot(n,V),0.,1.),4.);
      col+=vec3(.82,.89,.73)*(.078*gleam+.046*rim)*roomFine;
      if(!chapel&&p.z> -21.){
        // Reflections of the two openings follow the glaze on the kettle.
        vec2 north=p.xy+r.xy*min(28.,(29.18+p.z)/max(.01,-r.z));
        vec2 east=p.zy+vec2(24.,0.)+r.zy*min(28.,(-4.4-p.x)/max(.01,r.x));
        vec2 q=(north-vec2(-13.163,2.241))/vec2(1.933,2.522);
        vec2 t=(east-vec2(.0,1.976))/vec2(2.34,2.396);
        float a=exp2(-2.218*dot(q,q))*smoothstep(.0,.65,-r.z);
        a+=.76*exp2(-1.937*dot(t,t))*smoothstep(.0,.65,r.x);
        col+=vec3(.142,.147,.122)*a*(.53+.47*detail);
      }
    }
    if(!shell && m!=20.) {
      if(chapel) {
        float glow = .361*air(p,vec3(25.784,3.876,-8.843),vec3(.878,.469,.358),6.851,2.14);
        glow+=.029*air(p,vec3(24.547,6.383,-11.2),vec3(.906,.412,-.234),7.21,2.66);
        glow+=.021*air(p,vec3(16.71,2.374,-14.102),vec3(.627,.478,-.66),8.314,1.284);
        glow+=.041*air(p,vec3(22.116,1.917,-10.813),vec3(.836,.354,.266),6.941,2.917);
        // Forward scattering is brightest when looking into the rose and
        // clear eastern lancet. Facing the west door reveals the pew grain.
        float forward=smoothstep(-.21,.69,dot(-V,vec3(.932,.22,.289)));
        col+=vec3(1.,.521,.163)*glow*(.146+.854*forward);
      } else {
        ${parlorAirGLSL}
        float head=smoothstep(.30,2.46,p.y);
        float angle=smoothstep(.79,.979,dot(-V,vec3(.889,.201,-.409)));
        float falloff=(.22+.78*head)*(.229+.771*angle);
        // Keep the chipped sill and wet leaves silhouetted before a shaft
        // ever hits the lens. Glass diffusion is amber, sky through the
        // broken masonry stays neutral with a faint green bounce.
        if(m==8.&&p.z< -28.68&&p.z> -29.42)falloff*=.194;
        if(m==11.)falloff*=.46;
        vec3 scatter=vec3(.911,.947,.865)*airFromWall+vec3(1.,.716,.421)*airFromGlass;
        col+=scatter*falloff*mix(.19,1.,smoothstep(-34.,-29.,cameraPosition.z));
      }
    }
    if(roomLamp>.001 && (m<16.||m==21.)){
      vec3 look=mat3(viewMatrix)*V;
      float radius=length(cameraPosition-p);
      float aperture=smoothstep(.868,.988,dot(look,roomAxis))*(1.-smoothstep(11.4,16.9,radius));
      float flood=((1.-smoothstep(.0,3.8,radius))*.034);
      float lamp=roomLamp*(5.1*aperture+.09)/(1.+radius*radius*.225)+flood;
      float facing=max(0.,dot(N,V));
      col+=vec3(1.,.869,.624)*albedo*lamp*(.22+.78*facing);
      if(m==4.)col+=vec3(.155,.132,.096)*lamp*pow(facing,37.)*roomFine;
    }
    if(m==21.) col+=vec3(.68,.35,.1)*pow(max(0.,dot(reflect(-lc,N),V)),19.);
    diffuseColor.rgb=max(vec3(.00015,.00010,.00009),col);
  }
`;

// The generated atlas contains scalar fields only. Decode in short strips
// to avoid a second full-size RGBA bitmap, then upload one channel per texel.
// A 1152 px phone atlas retains exactly six guard pixels per tile edge.
function scalarAtlas(T,image,mobile){
  if(image?.width!==1536||image.height!==1536)return null;
  let scratch;
  try {
    const n=mobile?1152:1536,rows=96;
    scratch=document.createElement('canvas');
    scratch.width=n;scratch.height=rows;
    const c=scratch.getContext('2d',{alpha:false,willReadFrequently:true});
    if(!c)return null;
    const data=new Uint8Array(n*n);
    for(let y=0;y<n;y+=rows){
      c.drawImage(image,0,-y,n,n);
      const rgba=c.getImageData(0,0,n,rows).data;
      for(let i=0,k=y*n;i<rgba.length;i+=4)data[k++]=rgba[i];
    }
    const tex=new T.DataTexture(data,n,n,T.RedFormat,T.UnsignedByteType);
    tex.generateMipmaps=true;
    tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
    return tex;
  }catch{
    // A browser disallowing readback can use the original decoded image.
    return null;
  }finally{
    if(scratch){scratch.width=1;scratch.height=1;}
  }
}
function surfaceMaterial(T,ctx){
  const fallback = new T.DataTexture(new Uint8Array([185,185,185,255]),1,1);
  fallback.needsUpdate=true;
  const atlas={value:fallback};
  const m=new T.MeshBasicMaterial({side:T.DoubleSide, vertexColors:true});
  m.userData.roomLamp={value:0};
  m.userData.roomAxis={value:ctx.flashlight?.axis||new T.Vector3(0,0,1)};
  m.userData.roomFine={value:1};
  m.userData.roomWind={value:new T.Vector2()};
  m.userData.roomShadow={value:null};
  if(typeof document!=='undefined' && document.createElementNS) {
    const loader=new T.TextureLoader(ctx.loading);
    const software=!!(ctx.software||ctx.renderer?.software);
    const original=loader.load(new URL('./inside/wear.webp',import.meta.url).href, source=>{
      const tex=software?source:scalarAtlas(T,source.image,ctx.mobile)||source;
      tex.name='Weathering · plaster, glass, timber and slate';
      tex.flipY=false;
      tex.anisotropy=Math.min(4,ctx.renderer?.capabilities?.getMaxAnisotropy?.()||2);
      tex.needsUpdate=true;
      m.userData.softwareRoomAtlas=atlas.value=tex;
      if(tex!==source)source.dispose();
      fallback.dispose();
    },undefined,()=>{ /* A flat-grain fallback remains playable offline. */ });
    if(software)m.userData.softwareRoomAtlas=original;
  }
  m.name='Historic rooms · projected window light';
  m.customProgramCacheKey=()=> 'quiet-rooms-v12';
  m.onBeforeCompile=shader=>{
    shader.uniforms.chapelAtlas=atlas;
    shader.uniforms.roomLamp=m.userData.roomLamp;
    shader.uniforms.roomAxis=m.userData.roomAxis;
    shader.uniforms.roomFine=m.userData.roomFine;
    shader.uniforms.roomWind=m.userData.roomWind;
    shader.uniforms.roomShadow=m.userData.roomShadow;
    shader.vertexShader=common+'attribute float roomTile; attribute vec2 roomTrim; uniform vec2 roomWind;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        // The clipped curtain hems share their breeze with the outdoor
        // leaves and the CPU renderer. Hooks and sewn top edges stay fixed.
        // Signed extents: the sign of each dimension selects this corner.
        vec2 ticks=abs(roomTrim);
        vec2 size=(ticks+3.*max(ticks-16384.,0.))*(1./2048.);
        vec4 trim=roomTrim.x==0.?vec4(1.,1.,2.,2.):vec4(size*step(.5,roomTrim),size);
        if(roomTile==6.)trim=vec4(roomTrim.x*(1./2048.),mod(roomTrim.y,2.),floor(roomTrim.y*.5),0.);
        if(roomTile==6.&&trim.x>0.){
          float phase=dot(position,vec3(.57,.11,.74)),t=roomWind.x;
          float d=((sin(phase+t*.93)+.36*sin(phase*2.1+t*2.38))*.084+.023)*trim.x*roomWind.y;
          transformed.xz+=vec2(d,-.37*d);
        }
        chapelUv=uv;
        chapelPos=transformed;
        chapelNorm=normal;
        chapelMat=roomTile;
        trimSpace=trim;
      `).replace('#include <fog_vertex>',`
        #include <fog_vertex>
        #ifdef USE_FOG
          vFogDepth*=mix(.48,1.,smoothstep(15.,54.,distance(position,cameraPosition)));
        #endif
      `);
    shader.fragmentShader=common+functions+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\n'+surface);
  };
  return m;
}

// The geometry writer stores whole structures in indexed batches.  The longest
// axis of each wooden component determines its grain (even on inclined rafters).
function geometryKit(T,group,material,software){
  const colors=new Map(), bags=new Map();
  let active;
  // Closed boxes and pipes need only their near faces in the scanline renderer.
  // Panels and folded paper are deliberately two-sided. Neither branch needs
  // duplicate vertices for the rear surface of glass or loose fabric.
  const closedMaterial=software?new T.MeshBasicMaterial({side:T.FrontSide,vertexColors:true}):material;
  if(software){
    closedMaterial.userData=material.userData;
    closedMaterial.name=material.name+' · solid';
  }
  function layer(name,detail=0,closed=false) {
    active=bags.get(name);
    if(!active) bags.set(name,active={name,detail,closed,p:[],n:[],c:[],uv:[],m:[],trim:[],i:[]});
  }
  function useClosed(){
    const prev=active;
    if(software)layer(prev.name+' · solid',prev.detail,true);
    return prev;
  }
  // Quantize only the physical width of a worn edge. The first 8 m
  // retain 1/2048 m precision; longer beams use 1/512 m beyond that point.
  const extent=d=>Math.max(1,Math.round(d<=8?d*2048:16384+(d-8)*512));
  function face(a,b,c,d,hex,m=TIMBER,tone=1){
    const u=sub(b,a),v=sub(d||c,a);
    const nr=cross(u,v), nl=len(nr);
    if(nl<1e-8) return;
    const n=mul(nr,1/nl);
    if(software&&n[1]<-.99999&&a[1]<=.15)return;
    const primary=len(u)>len(v)?unit(u):unit(v);
    const secondary=cross(n,primary);
    const i=active.p.length/3;
    const vertices=d?[a,b,c,d]:[a,b,c];
    if(!software){
      if(d&&!a.normal&&(m===TIMBER||m===METAL||m===BRASS)){
        const w=extent(len(u)),h=extent(len(v));
        active.trim.push(-w,-h,w,-h,w,h,-w,h);
      }else if(m===FABRIC){
        for(const p of vertices)active.trim.push(Math.round((p.flex||0)*2048),(p.stitch||0)+2*(p.wrapped||0));
      }else for(const p of vertices)active.trim.push(0,0);
    }
    let color=colors.get(hex);
    if(!color){color=new T.Color(hex); colors.set(hex,color);}
    const su=m===TIMBER?1/2.1:1/1.3, sv=m===TIMBER?1/.75:1/1.3;
    if(software && d && active.closed){
      // A shared-vertex grid is needed only on surfaces spanning a significant
      // light gradient. The underside of the sanctuary is never rasterised.
      const floor=(m===PLANKS||m===TILE)&&n[1]>.999&&a[1]>.11&&a[1]<.29;
      const ceiling=m===LIME&&a[0]<0&&a[1]>4.4&&a[1]<4.7&&n[1]<-.999;
      const plaster=m===LIME&&a[0]<0&&(
        (n[0]>.999&&Math.abs(a[0]+18.544)<.01)||
        (n[0]<-.999&&Math.abs(a[0]+4.456)<.01)||
        (n[2]<-.999&&Math.abs(a[2]+19.456)<.01));
      // A dedicated software irradiance field now resolves the muntins and
      // chair legs per pixel. Retain a smaller patch size at the tiled entry
      // to avoid texture minification along its steep viewing angle.
      const step=floor?(m===TILE?.94:1.8):ceiling?1.38:plaster?1.07:0;
      if(step&&len(u)>1.9&&len(v)>1.9){
        const cut=floor&&a[0]>5.9&&a[0]<6.1&&v[0]>23;
        const distance=cut?23.54-a[0]:len(v);
        const nu=Math.ceil(len(u)/step),nv=Math.ceil(distance/step)+(cut?1:0);
        for(let row=0;row<=nv;row++){
          const sy=cut&&row<nv?(distance/v[0])*row/(nv-1):row/nv;
          for(let col=0;col<=nu;col++){
            const p=add(add(a,mul(u,col/nu)),mul(v,sy));
            active.p.push(...p);active.n.push(...n);active.m.push(m);
            active.c.push(color.r*tone,color.g*tone,color.b*tone);
            active.uv.push(dot(p,primary)*su,dot(p,secondary)*sv);
            if(row>0&&col>0){
              const j=i+row*(nu+1)+col,k=j-nu-2;
              active.i.push(k,k+1,j,j,j-1,k);
            }
          }
        }
        return;
      }
    }
    for(const p of vertices){
      active.p.push(...p);
      active.n.push(...(p.normal||n));
      active.c.push(color.r*tone,color.g*tone,color.b*tone);
      if(p.fabricUv)active.uv.push(...p.fabricUv);
      else active.uv.push(dot(p,primary)*su,dot(p,secondary)*sv);
      if(software&&p.flex)(active.bends??=[]).push(active.m.length,p.flex);
      active.m.push(m);
    }
    active.i.push(i,i+1,i+2);
    if(d) active.i.push(i+2,i+3,i);
  }
  function prism(o,r,u,f,col,m,tone=1){
    const prev=useClosed();
    const a=add(o,r),b=sub(o,r);
    const p0=sub(sub(b,u),f),p1=sub(sub(a,u),f),p2=sub(add(a,u),f),p3=sub(add(b,u),f),
          p4=add(sub(b,u),f),p5=add(sub(a,u),f),p6=add(add(a,u),f),p7=add(add(b,u),f);
    face(p0,p3,p2,p1,col,m,tone);face(p4,p5,p6,p7,col,m,tone);
    face(p3,p7,p6,p2,col,m,tone);face(p0,p1,p5,p4,col,m,tone);
    face(p0,p4,p7,p3,col,m,tone);face(p1,p2,p6,p5,col,m,tone);
    active=prev;
  }
  function box(x,y,z,w,h,d,col,m=TIMBER,yaw=0,pitch=0,roll=0,tone=1){
    if(w<.0001||h<.0001||d<.0001)return;
    let u=[w*.5,0,0],v=[0,h*.5,0],f=[0,0,d*.5];
    if(yaw||pitch||roll){
      const E=new T.Euler(pitch,yaw,roll,'YXZ');
      const rotate=a=>new T.Vector3(...a).applyEuler(E).toArray();
      u=rotate(u);v=rotate(v);f=rotate(f);
    }
    prism([x,y,z],u,v,f,col,m,tone);
  }
  function beam(a,b,w,h,col,m=TIMBER,tone=1){
    const u=unit(sub(b,a)), v=unit(cross(Math.abs(u[1])>.98?[0,0,1]:UP,u));
    prism(half(a,b),mul(sub(b,a),.5),mul(v,w*.5),mul(cross(u,v),h*.5),col,m,tone);
  }
  function rod(a,b,base,tip,col,m=METAL,segments=8,capped=true){
    const prev=useClosed();
    if(software){
      segments=Math.max(4,Math.round(segments*.68));
      if(base<.022&&tip<.022)capped=false;
    }
    const u=unit(sub(b,a)),v=unit(cross(Math.abs(u[1])>.98?[0,0,1]:UP,u)),w=cross(u,v);
    function edge(i){const angle=TAU*i/segments;return add(mul(v,Math.cos(angle)),mul(w,Math.sin(angle)));}
    for(let i=0;i<segments;i++){
      const e=edge(i),f=edge(i+1);
      const p=add(a,mul(e,base)),q=add(a,mul(f,base)),r=add(b,mul(f,tip)),s=add(b,mul(e,tip));
      face(p,q,r,s,col,m);
      if(capped&&i>0&&i<segments-1){
        face(add(a,mul(v,base)),q,p,null,col,m);
        face(add(b,mul(v,tip)),s,r,null,col,m);
      }
    }
    active=prev;
  }
  // Keep the vertex budget small without compromising the dark walnut
  // gradients. Normalized ushort retains even a nearly black linear colour.
  // Positions and repeating UVs stay full precision on both renderers.
  function packed(values,dim,Type,scale,normalized=true){
    const data=new Type(values.length);
    for(let i=0;i<values.length;i++)data[i]=Math.round(values[i]*scale);
    return new T.BufferAttribute(data,dim,normalized);
  }
  function finish(){
    let count=0;
    for(const b of bags.values()){
      if(!b.i.length) continue;
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(b.p,3));
      geo.setAttribute('normal',packed(b.n,3,Int8Array,127));
      geo.setAttribute('color',packed(b.c,3,Uint16Array,65535));
      geo.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));
      geo.setAttribute('roomTile',new T.Uint8BufferAttribute(b.m,1));
      if(b.trim.length)geo.setAttribute('roomTrim',new T.Int16BufferAttribute(b.trim,2));
      if(b.bends){
        const flex=new Uint8Array(b.m.length);
        for(let i=0;i<b.bends.length;i+=2)flex[b.bends[i]]=Math.round(255*b.bends[i+1]);
        geo.setAttribute('flex',new T.BufferAttribute(flex,1,true));
      }
      geo.setIndex(b.i);
      geo.computeBoundingBox();geo.computeBoundingSphere();
      const mesh=new T.Mesh(geo,b.closed?closedMaterial:material);
      mesh.name=b.name;
      mesh.matrixAutoUpdate=false;
      mesh.userData.detail=b.detail;
      mesh.castShadow=b.detail===0;
      mesh.receiveShadow=false;
      group.add(mesh);
      count+=b.i.length/3;
    }
    bags.clear(); colors.clear(); active=null;
    return count;
  }
  return {face,prism,box,beam,rod,layer,finish};
}

// Soft contact patches and local volumetric accents use one draw per blend mode.
function accents(T,group){
  const buckets=[0,1].map(()=>({p:[],uv:[],meta:[],idx:[],planes:[],cross:[]}));
  function panel(mode,a,b,c,d,opacity,hue=0){
    const g=buckets[mode===0?0:1],i=g.p.length/3;
    const center=half(a,b),axis=sub(half(c,d),center);
    const normal=unit(cross(axis,sub(b,a))),across=unit(cross(normal,axis));
    for(const p of [a,b,c,d]){
      g.p.push(...p);g.meta.push(mode,opacity,hue);
      g.planes.push(...normal,-dot(normal,center));
      g.cross.push(...across,-dot(across,center));
    }
    g.idx.push(i,i+1,i+2,i,i+2,i+3);g.uv.push(-1,0,1,0,1,1,-1,1);
  }
  function shadow(x,y,z,rx,rz,a=.6,yaw=0) {
    const p=(u,v)=>[x+Math.cos(yaw)*rx*u+Math.sin(yaw)*rz*v,y,z+Math.cos(yaw)*rz*v-Math.sin(yaw)*rx*u];
    panel(0,p(-1,-1),p(1,-1),p(1,1),p(-1,1),a);
  }
  function halo(o,axis,w,h,intensity,hue=0) {
    const p=(u,v)=>add(add(o,mul(axis,u*w)),[0,h*v,0]);
    panel(1,p(-1,-1),p(1,-1),p(1,1),p(-1,1),intensity,hue);
  }
  function shaft(o,end,side,a,b,intensity,hue=0) {
    // Crossed sections with view-dependent weights: a single sheet viewed
    // edge-on looks like a bright wire across the opening rather than mist.
    const alt=mul(cross(unit(sub(end,o)),side),.754);
    for(const dir of [side,alt]){
      panel(2,sub(o,mul(dir,a)),add(o,mul(dir,a)),add(end,mul(dir,b)),sub(end,mul(dir,b)),intensity,hue);
    }
  }
  function finish(){
    for(let i=0;i<2;i++){
      const b=buckets[i];
      if(!b.idx.length)continue;
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));
      g.setAttribute('accent',new T.Float32BufferAttribute(b.meta,3));
      g.setAttribute('beamPlane',new T.Float32BufferAttribute(b.planes,4));
      g.setAttribute('beamCross',new T.Float32BufferAttribute(b.cross,4));
      g.setIndex(b.idx);
      const mat=new T.ShaderMaterial({
        transparent:true,depthWrite:false,side:T.DoubleSide,
        blending:i===0?T.NormalBlending:T.AdditiveBlending,
        vertexShader:`
          attribute vec3 accent;
          attribute vec4 beamPlane,beamCross;
          varying vec2 screenUv;
          varying vec3 data;
          varying vec3 wpos;
          void main(){
            screenUv=uv;
            data=accent;
            if(accent.x>1.5){
              vec4 eye=vec4(cameraPosition,1.);
              vec2 d=vec2(dot(eye,beamPlane),dot(eye,beamCross));
              data.y*=d.x*d.x/max(.039,dot(d,d));
            }
            wpos=position;
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          }`,
        fragmentShader:`
          varying vec2 screenUv;
          varying vec3 data;
          varying vec3 wpos;
          ${parlorObserverGLSL}
          void main(){
            vec2 p=vec2(screenUv.x,screenUv.y*2.-1.);
            float a=data.y;
            vec3 c=vec3(.006,.004,.002);
            if(data.x<.5) {
              a*=1.-smoothstep(.19,1.,pow(abs(p.x),3.)+pow(abs(p.y),3.));
            } else {
              c=mix(vec3(1.,.666,.269),vec3(.999,.958,.804),data.z);
              // The far exterior view keeps the actual exit legible.
              // Near and interior views retain their authored shafts.
              if(wpos.x<0.)a*=parlorObserverGain(cameraPosition.z);
              // Suspended moisture scatters a little extra light when
              // sighting along the shaft, but not when looking from outdoors.
              if(wpos.x< -6.31&&data.z>.82){
                vec3 ray=normalize(wpos-cameraPosition);
                c=mix(c,vec3(.887,.949,.901),smoothstep(.85,1.,data.z));
                float forward=smoothstep(.851,.978,dot(ray,vec3(.889,.201,-.409)));
                // Frontal views retain the dark reveal. Looking across it
                // towards the light picks up dense, forward-scattered dust.
                a*=data.x>1.5?.283+1.655*forward:1.602+.27*forward;
              }
              float cameraD=length(cameraPosition-wpos);
              a*=smoothstep(.45,1.8,cameraD)*(1.-smoothstep(27.,48.,cameraD));
              if(data.x<1.5) {
                a*=pow(max(0.,1.-dot(p,p)),2.8);
              } else {
                float v=screenUv.y;
                float d=abs(p.x);
                float sh=sin(21.*p.x-.17*v)*sin(27.*p.x-.11*v);
                a*=(1.-smoothstep(.04,1.,d))*(1.-smoothstep(.04,1.,v));
                a*=smoothstep(0.,.11,v)*(.86+.14*sh);
              }
            }
            gl_FragColor=vec4(c,a);
          }`
      });
      mat.forceSinglePass=true;
      const mesh=new T.Mesh(g,mat);
      mesh.name=i?'Light through broken panes':'Contact occlusion';
      mesh.renderOrder=i?3:1;
      mesh.matrixAutoUpdate=false;
      group.add(mesh);
    }
    buckets.length=0;
  }
  return {shadow,shaft,halo,finish};
}

function decoration(ctx,T,group,material,seed){
  const software=!!(ctx.software||ctx.renderer?.software);
  const core=geometryKit(T,group,material,software);
  // The software path integrates its own low-resolution depth-aware air.
  const dust=software?{shadow(){},shaft(){},halo(){}}:accents(T,group);
  const {face,box,beam,rod}=core;
  function rand(a=0,b=1){
    seed|=0;seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return a+(b-a)*(((t^t>>>14)>>>0)/4294967296);
  }
  function pick(list){return list[Math.floor(rand()*list.length)];}
  function block(x1,x2,z1,z2,sight=true){
    ctx.colliders.push({minX:Math.min(x1,x2),maxX:Math.max(x1,x2),minZ:Math.min(z1,z2),maxZ:Math.max(z1,z2),enabled:true,sight});
  }
  // Preserve the silhouette around apertures when street foliage is changed.
  let ivySeed=seed===339612?270:283;
  function ivy(x,y,z,dx,dz,width,height,density=1,light){
    ctx.vegetation.push({type:'ivy',x,y,z,dx,dz,width,height,density,light,seed:ivySeed++});
  }
  function bush(x,z,radius,height,density=1){
    ctx.vegetation.push({type:'bush',x,y:.143,z,radius,height,density});
  }
  function grass(x,z,width,depth,height,density=1,y=.143){
    ctx.vegetation.push({type:'grass',x,y,z,width,depth,height,density});
  }
  function fragments(x,y,z,rx,rz,n,size=1,style='plaster'){
    if(software)n*=.29;
    const palette=style==='brick'?[0x90614b,0x694736,0x715849,0x654130,0xae8160]:
      style==='leaf'?[0x504327,0x68612b,0x867234,0x624820,0x5c6930]:
      [0x946749,0x92755b,0xc0ad8e,0x635042,0x9b8168,0x675947];
    for(let i=0;i<n;i++){
      const radius=Math.sqrt(rand());
      const angle=rand(0,TAU);
      const a=x+Math.sin(angle)*rx*radius,b=z+Math.cos(angle)*rz*radius;
      let w=rand(.036,.235)*size,d=w*rand(.25,1.16),h=w*rand(.13,.5);
      const yaw=rand(0,TAU);
      const pts=[];
      if(style==='leaf'){
        const f=[Math.sin(yaw)*w*.5,0,Math.cos(yaw)*w*.5],u=[-Math.cos(yaw)*w*.22,0,Math.sin(yaw)*w*.22];
        const o=[a,y+rand(.004,.012),b];
        const m=add(o,[0,w*.112,0]);
        face(sub(o,f),add(o,u),add(o,f),m,pick(palette),MOSS);
        face(sub(o,f),sub(o,u),add(o,f),m,pick(palette),MOSS);
        continue;
      }
      const col=pick(palette);
      for(let j=0;j<5;j++){
        const turn=yaw+TAU*(j+rand(-.16,.16))/5;
        pts.push([a+w*rand(.32,.68)*Math.cos(turn),y,b+d*rand(.35,.68)*Math.sin(turn)]);
      }
      // Two displaced high points, not a row of identical little cones.
      // Keep five sides for chipped brick, with the lighter face uppermost.
      const k=style==='brick'?.89:.66;
      const raised=(p,t)=>[a+(p[0]-a)*t,y+h*k*(t+.21),b+(p[2]-b)*t];
      const [p,q,r,s,t]=pts,up=raised(p,.769),uq=raised(q,.58+.224*Math.cos(yaw));
      face(p,up,uq,q,col,GRIT,.766);
      face(q,uq,r,null,col,GRIT,.839);
      face(t,up,p,null,col,GRIT,.715);
      face(up,t,s,null,col,GRIT,1.08);
      face(up,s,r,uq,col,GRIT);
      if(w>.15)dust.shadow(a,y+.002,b,w*.91,d*.95,.46);
    }
  }
  function print(name,file,points,uv,tint=0xffffff){
    // Leave the dimensional paper models in place if textures are unavailable.
    if(typeof document==='undefined'||!document.createElementNS)return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    const index=[];
    if(points.length===3)index.push(0,1,2);
    else for(let j=0;j<points.length;j+=4)index.push(j,j+1,j+2,j+2,j+3,j);
    g.setIndex(index);
    g.computeVertexNormals();
    const m=new T.MeshBasicMaterial({side:T.DoubleSide,alphaTest:.16,fog:true,color:tint});
    m.name=name;
    m.userData.roomPrint=true;
    m.visible=false;
    if(tint!==0xffffff&&!software){
      m.customProgramCacheKey=()=> 'quiet-archive-v2';
      m.onBeforeCompile=shader=>{
        shader.uniforms.roomLamp=material.userData.roomLamp;
        shader.uniforms.roomAxis=material.userData.roomAxis;
        shader.vertexShader='varying vec3 archiveView;\n'+shader.vertexShader
          .replace('#include <project_vertex>','#include <project_vertex>\n archiveView=mvPosition.xyz;');
        shader.fragmentShader='varying vec3 archiveView; uniform float roomLamp; uniform vec3 roomAxis;\n'+shader.fragmentShader
          .replace('#include <map_fragment>',`
            #include <map_fragment>
            float cone=smoothstep(.868,.988,dot(normalize(-archiveView),roomAxis));
            diffuseColor.rgb*=1.+roomLamp*8.*cone/(1.+dot(archiveView,archiveView)*.19);
          `);
      };
    }
    const mesh=new T.Mesh(g,m);
    mesh.name=name;mesh.userData.detail=2;mesh.matrixAutoUpdate=false;
    const tex=new T.TextureLoader(ctx.loading).load(new URL('./inside/'+file,import.meta.url).href,t=>{
      if(!printReady(t))return;
      // Software packets cache image pixels at prepare() time. A late
      // image may be restored in WebGL only; never show an untextured quad.
      m.visible=!(software&&m.userData.expired);
      if(m.visible&&m.userData.expired)ctx.invalidate?.();
      t.colorSpace=T.SRGBColorSpace;
      t.anisotropy=Math.min(4,ctx.renderer?.capabilities?.getMaxAnisotropy?.()||2);
      t.needsUpdate=true;
    },undefined,()=>{m.visible=false;});
    tex.name=name;
    m.map=tex;
    group.add(mesh);
  }
  function book(x,y,z,yaw,w=.2,s=.25,h=.041,cover=0x653d28){
    if(software){
      box(x,y+h*.5,z,w*.985,h*.76,s*.985,0xceb68b,PAPER,yaw);
      box(x,y+h*.9,z,w,h*.2,s,cover,FABRIC,yaw);
      return;
    }
    box(x,y+h*.5,z,w*.94,h*.76,s*.94,0xceb68b,PAPER,yaw);
    for(const k of [.06,.94])box(x,y+h*k,z,w,h*.12,s,cover,FABRIC,yaw);
    box(x-Math.cos(yaw)*w*.47,y+h*.5,z+Math.sin(yaw)*w*.47,w*.07,h*.99,s,cover,FABRIC,yaw);
    if(w<.187||w>.307)return;
    const A=Math.cos(yaw),B=Math.sin(yaw);
    const P=(u,v,t=.0011)=>[x+A*w*u+B*s*v,y+h+t,z-B*w*u+A*s*v];
    const gilt=x>0?0x8e6039:0x946b37;
    const rule=(a,b,c,d,col=gilt)=>face(P(a,b),P(a,d),P(c,d),P(c,b),col,PAPER);
    // Faded stamp on a clothbound cover. Two slightly broken gold rules and
    // an impression of a sprig; the fabric shows through the relief.
    for(const k of [-1,1]){
      rule(-.361,k*.416-.011,.416,k*.416+.011);
      rule(k*.385+.011,-.405,k*.385+.036,.405);
      rule(-.174,k*.258-.008,.224,k*.258+.008);
    }
    const p=(u,v)=>P(.025+u,v);
    face(p(-.01,.167),p(.003,.166),p(.019,-.153),p(.008,-.15),gilt,PAPER);
    for(let i=0;i<5;i++){
      const t=.129-.054*i,k=i%2?-1:1;
      face(p(.019,t),p(k*.088,t-.042),p(k*.123,t-.127),p(k*.044,t-.094),gilt,PAPER,.757);
    }
    // A silk page marker bends under its own weight at the fore edge.
    const tip=(a,b,t)=>P(.217+a,b,t*h);
    face(tip(0,.468,-.36),tip(.074,.468,-.36),tip(.074,.542,-.414),tip(0,.542,-.414),0x973b28,FABRIC);
    face(tip(0,.542,-.414),tip(.074,.542,-.414),tip(.082,.579,-.879),tip(.01,.596,-.933),0x894327,FABRIC);
    for(let j=1;j<=3;j++){
      const u=-.394,v=.47,t=-h*(j*.167+.16);
      face(P(u,v+.002,t),P(.413,v+.002,t),P(.412,v+.002,t+.001),P(u,v+.002,t+.001),0x996c49,PAPER);
    }
  }
  function candle(x,y,z,h=.21){
    // Each cold votive has its own melted lip and a shallow, dark pool
    // around the wick. The wax remains attached to the shaft, not the tray.
    const n=software?6:12,phase=x*13.4-z*7.7;
    const at=(a,r,t)=>[x+Math.cos(a)*r,y+t,z+Math.sin(a)*r];
    const lip=a=>h+.006*Math.sin(a*3+phase)+.005*Math.sin(a*2-phase)
          -.017*Math.pow(Math.max(0,Math.cos(a-phase)),6);
    const behind=0xad9165,wax=0xcab181;
    const shade=Math.sin(phase*3.1)>.05?0xc7ae82:0xbba179;
    rod([x,y,z],[x,y+.016,z],.081,.067,BRONZE,BRASS,8);
    for(let i=0;i<n;i++){
      const a=i*TAU/n,b=(i+1)*TAU/n,ha=lip(a),hb=lip(b);
      const pa=at(a,.041,ha),pb=at(b,.041,hb);
      if(!software){
        // A turned brass wax catcher with a slightly flared rim.
        const m=at(a,.085,.033),l=at(b,.085,.033);
        face(at(a,.059,.009),m,l,at(b,.059,.009),0x987040,BRASS);
        face(m,at(a,.076,.034),at(b,.076,.034),l,0xd4a15b,BRASS);
        face(at(a,.076,.034),at(a,.043,.016),at(b,.043,.016),at(b,.076,.034),0x74512a,BRASS);
      }
      face(at(a,.045,.016),pa,pb,at(b,.045,.016),shade,PAPER);
      if(software){
        face(pa,[x,y+h-.024,z],pb,null,behind,PAPER);
      }else{
        const ia=at(a,.032,ha-.003),ib=at(b,.032,hb-.003);
        const la=at(a,.022,h-.026),lb=at(b,.022,h-.026);
        face(pa,ia,ib,pb,0xe2c893,PAPER);
        face(ia,la,lb,ib,behind,PAPER);
        face(la,[x,y+h-.026,z],lb,null,0x80613d,PAPER);
      }
    }
    const root=[x,y+h-.025,z],tip=at(phase,.009,h+.013);
    if(software)beam(root,tip,.008,.008,0x261d1b);
    else{
      const knot=at(phase-.76,.003,h+.002);
      rod(root,knot,.004,.003,0x261d1b,TIMBER,4,false);
      rod(knot,tip,.0037,.0025,0x32281f,TIMBER,4,false);
      for(let j=0;j<4;j++){
        const a=phase+j*1.63,h0=lip(a)-.003,end=h0*(.39+.32*(.5+.5*Math.cos(a*4.77)));
        const high=at(a,.046,h0-.005),low=at(a,.049,end+.006);
        const toe=at(a,.043,end-.004);
        for(const sign of [-1,1]){
          const q=at(a+sign*.17,.041,h0-.006),r=at(a+sign*.107,.042,end+.008);
          face(q,high,low,r,wax,PAPER);
          face(r,low,toe,null,0xbda270,PAPER);
        }
      }
      dust.shadow(x,y+.002,z,.104,.101,.71);
    }
  }
  function strand(a,b,count,slack,r,col=METAL_DARK){
    if(software)count=Math.max(3,Math.floor(count*.61));
    const at=t=>add(add(mul(a,1-t),mul(b,t)),[0,-slack*(1-(t*2-1)**2),0]);
    let prev=a;
    for(let j=1;j<=count;j++){
      const p=at(j/count);
      rod(prev,p,r,r,col,METAL,5,false);prev=p;
    }
    return x=>at((x-a[0])/(b[0]-a[0]));
  }
  function cloth(o,span,drop,amplitude,phase,colour,tear=.25,tether=null) {
    const count=Math.ceil(len(span)*(software?7:15));
    const depth=unit(cross(UP,span));
    let last;
    for(let j=0;j<=count;j++){
      const t=j/count;
      const foot=drop*(1-Math.pow(rand(),3)*tear);
      const cur=[];
      const p=add(o,mul(span,t));
      if(tether){
        const hook=tether(p[0]);
        const clipped=(j%2===0||j===count);
        p[1]=hook[1]-(clipped?.072:.093);
        p[2]=hook[2];
        if(clipped){
          if(software)beam(hook,add(p,[0,-.021,0]),.015,.014,0x775331,BRASS);
          else{
            const ring=a=>add(hook,[0,-.032+.072*Math.cos(a),.035*Math.sin(a)]);
            for(let s=0;s<8;s++)rod(ring(s*TAU/8),ring((s+1)*TAU/8),.005,.005,0x86653d,BRASS,4,false);
          }
        }
      }
      for(let v=0;v<=5;v++){
        const k=v/5;
        const bend=tether?.101+.899*Math.sqrt(k):.55+.45*k;
        const wave=amplitude*bend*(Math.sin(t*27+phase+k*.78)+Math.cos(t*18+phase-.6*k)*.4);
        const end=(v===5?foot:(1-tear*.98)*drop)*k;
        const vtx=add(add(p,[.045*k,-end,0]),mul(depth,wave));
        vtx.flex=k*k*Math.min(.647,drop*.316);
        vtx.fabricUv=[len(span)*t/.97,end/.84];
        cur.push(vtx);
        if(j>0&&v>0)face(last[v-1],cur[v-1],cur[v],last[v],colour,FABRIC);
      }
      last=cur;
    }
  }
  // The cushions use soft, square-section rings with a compressed centre,
  // pulled seam and individual edge wrinkles, rather than upholstered cubes.
  function cushion(x,y,z,w,h,d,col,yaw=0,pitch=0,roll=0){
    const count=software?8:20;
    const pose=new T.Euler(pitch,yaw,roll,'YXZ');
    const origin=new T.Vector3(x,y,z);
    const phase=x*3.1+z*.44;
    function P(t,r,v){
      const curve=a=>Math.sign(a)*Math.pow(Math.abs(a),.38);
      const fold=r*r*.035*(Math.sin(t*7.+phase)+.47*Math.cos(t*13.+phase*.61));
      const local=new T.Vector3(curve(Math.cos(t))*w*.5*(r+fold),
        (v+fold*1.6)*h*.5,curve(Math.sin(t))*d*.5*(r+fold));
      const uv=[local.x*.91+x*.061+v*.025,local.z*.86+z*.073+v*.017];
      const out=local.applyEuler(pose).add(origin).toArray();
      out.fabricUv=uv;out.wrapped=1;
      if(col===0xaa7941)out.stitch=1;
      return out;
    }
    const rings=software?
      [[.767,.931],[1,.44],[1,-.42],[.79,-.903]]:
      [[.165,.86],[.56,1.052],[.831,.96],[.965,.74],[1,.436],
       [1.01,.108],[1.028,.051],[1.019,-.018],[.995,-.28],[.937,-.749],[.677,-.954]];
    const top=P(0,0,.686),bottom=P(0,0,-.967);
    const grid=rings.map(([r,v])=>Array.from({length:count},(_,j)=>P(j*TAU/count,r,v)));
    top.normal=unit(sub(top,bottom));bottom.normal=mul(top.normal,-1);
    for(let i=0;i<grid.length;i++)for(let j=0;j<count;j++){
      const tangent=sub(grid[i][(j+1)%count],grid[i][(j+count-1)%count]);
      const along=sub(grid[i+1]?.[j]||bottom,grid[i-1]?.[j]||top);
      grid[i][j].normal=unit(cross(tangent,along));
    }
    for(let i=0;i<grid.length;i++)for(let j=0;j<count;j++){
      const next=(j+1)%count,row=grid[i],last=grid[i-1];
      if(!last)face(top,row[next],row[j],null,col,FABRIC,.9);
      else face(last[j],last[next],row[next],row[j],col,FABRIC,rings[i][1]===-.018?.56:1);
      if(i===grid.length-1)face(row[j],row[next],bottom,null,col,FABRIC,.79);
    }
  }
  return {...core,...dust,software,rand,pick,block,ivy,grass,bush,fragments,print,book,candle,strand,cloth,cushion,
    complete(){if(!software)dust.finish();return core.finish();}};
}

// Adapt the same precise radial masonry profiles to all four elevations.
function wallKit(api,end,depth) {
  const {box,beam,face,rand,halo}=api;
  const P=(u,y,v=0)=>end?[depth+v,y,u]:[u,y,depth+v];
  function rect(start,stop,low,high,t,c,m,off=0) {
    if(stop-start<.0001||high-low<.0001)return;
    const a=P((start+stop)*.5,(low+high)*.5,off);
    box(...a,end?t:stop-start,high-low,end?stop-start:t,c,m);
  }
  function sheet(a,b,c,d,col,mat,offset=0){
    const point=p=>P(p[0],p[1],offset);
    face(point(a),point(b),point(c),d?point(d):null,col,mat);
  }
  function infill(a,b,c,d,col,mat,lo=-.21,hi=.21){
    // Full masonry faces. When a fitted jamb already closes the thickness,
    // a second surface inside it would cause z-fighting on narrow sightlines.
    sheet(a,b,c,d,col,mat,lo);sheet(a,b,c,d,col,mat,hi);
  }
  function wedge(a,b,c,d,col,mat,lo=-.21,hi=.21,trim=false){
    infill(a,b,c,d,col,mat,lo,hi);
    const points=[a,b,c];if(d)points.push(d);
    const last=trim?points.length:1;
    for(let j=0;j<last;j++){
      if(trim&&d&&(j===1||j===3))continue; // adjoining voussoirs
      const u=points[j],v=points[(j+1)%points.length];
      face(P(...u,lo),P(...v,lo),P(...v,hi),P(...u,hi),col,mat);
    }
  }
  // Returns the complete two-centre pointed profile including feet and apex.
  function gothic(center,halfWidth,spring,apex,n=10){
    if(api.software)n=Math.max(4,Math.floor(n*.42));
    const rise=apex-spring;
    const offset=(rise*rise-halfWidth*halfWidth)/(2*halfWidth);
    const r=halfWidth+offset;
    const angle=Math.atan2(rise,offset);
    const points=[];
    for(const sign of [-1,1])for(let i=0;i<=n;i++){
      if(sign===1&&i===0)continue;
      const theta=angle*(sign===1?1-i/n:i/n);
      points.push([center+sign*(r*Math.cos(theta)-offset),spring+r*Math.sin(theta)]);
    }
    return points;
  }
  function lancet(x0,x1,top,u,hw,sill,spring,apex,col,open=false){
    const left=u-hw,right=u+hw,trimcol=0x8e765a;
    const p=gothic(u,hw,spring,apex);
    const rim=gothic(u,hw+.205,spring,apex+.27);
    const inner=gothic(u,hw-.065,spring,apex-.089);
    rect(x0,left,0,top,.42,col,LIME);
    rect(right,x1,0,top,.42,col,LIME);
    if(!open)rect(left,right,0,sill,.42,col,LIME);
    const glass=[0xd4ad75,0xd1ad7f,0xc6a374,0xd6ac75,0xc9ae85,0xc9a678,0xd9b47f];
    for(let i=1;i<p.length;i++){
      const a=p[i-1],b=p[i];
      infill(a,b,[b[0],top],[a[0],top],col,LIME);
      const lo=rim[i-1],hi=rim[i];
      wedge(a,b,hi,lo,i%2?0xa78a67:trimcol,STONE,-.267,.267,true);
      if(!open){
        const i0=Math.floor(i*3/p.length);
        const glaze=glass[(Math.floor(u+3*depth)+i0+140)%glass.length];
        sheet([a[0],spring-.025],[b[0],spring-.025],b,a,glaze,LANCET);
      }
      // Two continuous rails meet at the apex. A mitred strip avoids
      // hundreds of hidden end caps and gaps between the old segment boxes.
      wedge(inner[i-1],inner[i],b,a,TRIM,TIMBER,-.095,.095);
    }
    for(const side of [-1,1]){
      const x=u+side*hw;
      rect(x-.065,x+.065,sill,spring+.046,.19,TRIM,TIMBER);
      // Each reveal overlaps the raw edge of the opening by 12 mm. A flush
      // return would flicker against the cut end of the plaster on approach.
      rect(x+(side>0?-.012:-.205),x+(side>0?.205:.012),sill,spring,.536,trimcol,STONE);
      for(const y of [sill+.042,spring]){
        rect(x-.203,x+.203,y-.077,y+.084,.637,0x99805e,STONE);
      }
    }
    if(open)return;
    const transom=sill+(spring-sill)*.56;
    for(const [j,l,r] of [[0,left,u],[1,u,right]])for(const [row,low,high] of [[0,sill,transom],[1,transom,spring-.025]]){
      const offset=(Math.floor(u*.73+depth*1.5)+j*2+row+73)%glass.length;
      sheet([l,low],[r,low],[r,high],[l,high],glass[offset],LANCET);
    }
    rect(left-.303,right+.303,sill-.153,sill+.062,.84,0x9b8261,STONE);
    rect(left-.18,right+.18,sill-.38,sill-.14,.586,0x776044,STONE);
    rect(u-.059,u+.059,sill,apex,.174,TRIM,TIMBER);
    for(const [j,y] of [sill+.18,sill+(spring-sill)*.56,spring-.056].entries()){
      const w=j===1?.051:.029;
      rect(left,right,y-w,y+w,.116,0x482d1d,TIMBER);
    }
    for(const side of [-1,1]){
      const f=side*hw*.5+u;
      beam(P(f,spring-.046,-.016),P(u,apex-.068,-.016),.046,.042,0x664630);
    }
    const show=end?-1:depth< -12?1:-1;
    halo(P(u,(apex+sill)*.5,show*.3),end?[0,0,1]:[1,0,0],
         hw*2.88,(apex-sill)*.96,end?.232:.097);
  }
  function rose(z,y,r){
    const count=api.software?32:64,pt=(a,s)=>[z+Math.cos(a)*s,y+Math.sin(a)*s];
    const tints=[0xe9bb73,0xebca8d,0xf0cd91,0xdfb87d,0xecbd78,0xd5ab71,0xe8c384,0xe2ba77];
    for(let j=0;j<count;j++){
      const a=TAU*j/count,b=TAU*(j+1)/count;
      const rad=a=>2/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)));
      const v=pt(a,r),w=pt(b,r);
      infill(v,w,pt(b,rad(b)),pt(a,rad(a)),0xb59772,LIME);
      sheet([z,y],v,w,null,tints[Math.floor(j*16/count)%8],ROSE);
      if(j%4===0)beam(P(...pt(a,r*.642)),P(...pt(a,r-.072)),.039,.044,TRIM);
    }
    // More segments on the outer stone lip than on the brass centre. Each
    // freestanding hoop now has a closed outer wall when viewed obliquely.
    for(const [radius,thick,c,span,steps] of [
      [r+.12,.165,0x8b6a48,.30,64],[r-.025,.064,0x4e301d,.093,48],
      [r*.806,.029,TRIM,.071,48],[r*.64,.034,TRIM,.08,40],
      [r*.119,.035,BRONZE,.078,24]
    ]){
      const n=api.software?steps/2:steps;
      for(let j=0;j<n;j++){
        const a=TAU*j/n,b=TAU*(j+1)/n;
        const A=pt(a,radius-thick),B=pt(b,radius-thick),C=pt(b,radius+thick),D=pt(a,radius+thick);
        wedge(A,B,C,D,c,span>.2?STONE:TIMBER,-span,span,true);
      }
    }
    rect(z-.132,z+.132,y-r,y+r,.268,TRIM,TIMBER);
    rect(z-r,z+r,y-.138,y+.138,.284,TRIM,TIMBER);
    api.rod(P(z,y,-.177),P(z,y,.177),.199,.199,0x6a462c,TIMBER,12);
    api.rod(P(z,y,-.198),P(z,y,-.175),.063,.089,BRONZE,BRASS,8);
    halo(P(z,y,-.33),[0,0,1],4.6,4.6,.245);
  }
  return {P,rect,sheet,wedge,gothic,lancet,rose};
}


// The western portal is the view into the nave from the street. Its four
// stone shafts and both open leaves hug the existing masonry colliders.
function chapelPortal(api,west){
  const {box,rod,beam,face,block,rand,software}=api;
  api.layer('Chapel · western portal');
  const iron=0x5d503e,oldGold=0xa7783c;
  // A low-relief shape on the YZ plane. The rear face touches its support.
  function relief(x,back,points,c,m){
    const p=points.map(([z,y])=>[x,y,z]);
    face(p[0],p[1],p[2],p[3],c,m);
    if(software&&Math.abs(x-back)<.029)return;
    for(let i=0;i<p.length;i++){
      const a=p[i],b=p[(i+1)%p.length];
      face(a,b,[back,b[1],b[2]],[back,a[1],a[2]],c,m);
    }
  }
  const shaft=software?[
    [.616,1.21],[.719,1.21],[.837,.901],[3.031,.843],[3.243,1.238],[3.281,1.238],[3.317,.49]
  ]:[
    [.616,1.21],[.702,1.21],[.771,.946],[.806,1.034],
    [.861,.901],[3.031,.843],[3.077,1.007],[3.13,.934],
    [3.243,1.238],[3.281,1.238],[3.317,.49]
  ];
  for(const sign of [-1,1]){
    const edge=-12+2*sign,along=u=>edge+u*sign;
    for(const [u,w,r] of [[.375,.396,.161],[.77,.253,.118]]){
      const z=along(u),x=5.644;
      box(5.88,1.856,z,.53,3.712,w,0x907455,STONE);
      box(5.856,3.416,z,.62,.284,w+.046,0xa48a6f,STONE);
      for(let j=1;j<shaft.length;j++){
        const [y0,r0]=shaft[j-1],[y1,r1]=shaft[j];
        rod([x,y0,z],[x,y1,z],r*r0,r*r1,y1===3.031?0xaa906c:j%2?0x9c7951:0xb89c75,
            STONE,10,false);
      }
    }
    box(5.847,.318,along(.537),.69,.634,.909,0x75614a,MASON);
    for(let i=0;i<8;i++){
      box(6.52,1.724,along(.185+i*.226),.139,3.276,.216,0x5d351e,TIMBER,0,0,0,rand(.77,1.25));
    }
    for(const h of [.48,1.61,3.07]){
      box(6.616,h,along(1.01),.089,.147,1.835,0x795439,TIMBER);
      rod([6.618,h-.137,along(.09)],[6.618,h+.137,along(.09)],.051,.051,iron,METAL,8);
      const strap=(u,dy)=>[along(u),h+dy];
      relief(6.698,6.641,[strap(.068,-.057),strap(1.165,-.026),strap(1.165,.026),strap(.068,.057)],iron,METAL);
      relief(6.702,6.646,[strap(1.131,0),strap(1.203,-.072),strap(1.355,0),strap(1.203,.072)],0x75614b,METAL);
      for(const u of (software?[.18,1.211]:[.185,.553,.93,1.211])){
        rod([6.691,h,along(u)],[6.713,h,along(u)],.026,.018,oldGold,BRASS,6);
      }
    }
    // A forged drop handle, leaning a little away from the backplate.
    const z=along(1.636),y=1.332;
    relief(6.621,6.576,[[z-.077,y-.17],[z+.077,y-.17],[z+.095,y+.102],[z-.095,y+.102]],iron,METAL);
    relief(6.618,6.579,[[z-.092,y+.102],[z-.047,y+.154],[z+.047,y+.154],[z+.092,y+.102]],0x94704d,BRASS);
    relief(6.618,6.579,[[z-.077,y-.17],[z-.031,y-.211],[z+.031,y-.211],[z+.077,y-.17]],0x694d32,METAL);
    rod([6.611,y,z],[6.74,y,z],.05,.034,0x987040,BRASS);
    rod([6.743,y-.043,z],[6.743,y+.042,z],.032,.032,oldGold,BRASS);
    rod([6.621,y-.093,z],[6.627,y-.093,z],.018,.018,0x151515,METAL,8);
    relief(6.629,6.613,[[z-.008,y-.094],[z+.008,y-.094],[z+.014,y-.149],[z-.014,y-.149]],0x191716,METAL);
    const n=software?11:20,sectors=software?4:7;
    const ring=(i,j)=>{
      const a=i*TAU/n,b=j*TAU/sectors;
      const radial=[.211*Math.cos(a),.9775*Math.cos(a),Math.sin(a)];
      const normal=add(mul([.9775,-.211,0],Math.cos(b)),mul(radial,Math.sin(b)));
      const p=add([6.72,y-.105,z],add(mul(radial,.103),mul(normal,.014)));
      p.normal=normal;
      return p;
    };
    const net=Array.from({length:n},(_,i)=>Array.from({length:sectors},(_,j)=>ring(i,j)));
    for(let i=0;i<n;i++)for(let j=0;j<sectors;j++){
      const left=net[i],right=net[(i+1)%n],next=(j+1)%sectors;
      face(left[j],left[next],right[next],right[j],oldGold,BRASS);
    }
    block(6.406,6.694,along(.081),along(1.947));
    block(5.52,6,along(.096),along(.97));
    // The shallow blind lancets flanking the entry are boarded from outside.
    const hatch=-12+sign*5.26;
    box(5.971,4.182,hatch,.089,4.244,2.035,0x584b3e,MASON);
    for(const t of [-1,1]){
      box(5.899,4.195,hatch+t*1.08,.199,4.227,.167,0x968366,STONE);
      box(5.861,6.278,hatch+t*1.08,.283,.143,.304,0xaa906c,STONE);
    }
    box(5.88,2.062,hatch,.28,.211,2.57,0xa79277,STONE);
    const inner=west.gothic(hatch,1.009,6.288,7.731,8);
    const outer=west.gothic(hatch,1.174,6.288,7.926,8);
    for(let j=1;j<inner.length;j++){
      west.wedge(inner[j-1],inner[j],outer[j],outer[j-1],j%4?0x947855:0xa7906d,STONE,-.405,-.18,true);
      west.sheet([hatch,6.255],inner[j-1],inner[j],null,0x473e33,DUSK,-.298);
    }
    for(const t of [-1,1])beam([5.873,6.258,hatch+t*.693],[5.873+t*.009,7.687,hatch],.056,.059,0x685336);
    for(let j=-2;j<=2;j++){
      const z=hatch+j*.387,h=3.724+.029*(j%3);
      if(sign===1&&j===1){
        box(5.886,5.32,z,.069,1.81,.359,0x564738,TIMBER,0,.033);
        box(5.864,3.201,z-.056,.079,1.58,.366,0x625343,TIMBER,.058,-.134);
      }else box(5.892,4.314,z,.075,h,.36,j%2?0x594a3c:0x4c4234,TIMBER,0,.002*j);
    }
    for(const h of [2.474,4.559,6.206])box(5.839,h,hatch,.136,.112,2.094,TRIM);
    if(sign===1)beam([5.763,2.454,hatch-.775],[5.771,4.627,hatch+.763],.093,.184,0x6f5842);
  }
  for(let i=0;i<2;i++){
    const r=2.58+.21*i,t=6.68+.262*i;
    const inner=west.gothic(-12,r-.098,3.45,t-.119,13);
    const outer=west.gothic(-12,r+.098,3.45,t+.119,13);
    for(let j=1;j<inner.length;j++)
      west.wedge(inner[j-1],inner[j],outer[j],outer[j-1],j%4===i?0x9c8260:0xaf9270,
                 STONE,-.589-.061*i,-.268,true);
  }
  relief(5.427,6.033,[[-12.172,6.343],[-11.828,6.343],[-11.692,7.163],[-12.308,7.163]],0xb39c77,STONE);
  const petal=(angle,forward,side,x)=>[x,6.813+forward*Math.cos(angle)-side*Math.sin(angle),-12+forward*Math.sin(angle)+side*Math.cos(angle)];
  for(let j=0;j<4;j++){
    const P=(f,s,x)=>petal(j*PI*.5,f,s,x);
    const tip=P(.212,0,5.426),stem=P(.018,0,5.427),ridge=P(.102,0,5.333);
    for(const s of [-1,1]){
      const wing=P(.119,s*.071,5.418);
      face(tip,wing,ridge,null,0xc0a575,STONE);
      face(stem,wing,ridge,null,0x856444,STONE);
    }
  }
  // Bevelled annular stonework covers the cut ends of the coping.
  const R=(a,r,x)=>[x,8.937+r*Math.sin(a),-12+r*Math.cos(a)];
  const count=software?20:36;
  const profile=[[6.011,1.385],[5.819,1.383],[5.764,1.304],[5.762,1.213],[5.848,1.159],[5.989,1.139]];
  for(let j=0;j<count;j++){
    const a=TAU*j/count,b=TAU*(j+1)/count;
    for(let k=1;k<profile.length;k++){
      const [x0,r0]=profile[k-1],[x1,r1]=profile[k];
      const tone=k===2?.872:k===5?.669:1;
      face(R(a,r0,x0),R(b,r0,x0),R(b,r1,x1),R(a,r1,x1),j%4?0x927859:0xb69b77,STONE,tone);
    }
    face([5.955,8.937,-12],R(a,1.155,5.955),R(b,1.155,5.955),null,0x343429,DUSK);
  }
  for(let i=-6;i<=6;i++){
    const v=i*.16,w=Math.sqrt(1.183**2-v*v);
    if(i===-2){
      box(5.866,8.937+v,-12-w*.58,.141,.073,w*.901,0x624633,TIMBER,0,.032,-.22);
      box(5.867,8.894+v,-12+w*.722,.144,.078,w*.622,0x816349,TIMBER,0,-.093,-.206);
    }else box(5.872,8.937+v,-12,.14,.08,w*2.025,0x77593d,TIMBER,0,.005*Math.sin(i),-.216);
  }
  for(const y of [9.36,9.58]){
    const cut=Math.sqrt(1.314**2-(y-8.937)**2);
    for(const sign of [-1,1]){
      box(5.979,y,-12+sign*(8.09+cut)*.5,.293,.156,8.09-cut,0x8c785f,MASON);
    }
  }
  for(const z of [-17.12,-6.88])box(5.97,.48,z,.286,.232,5.66,0x8e795f,MASON);
}

// Chamfered, hewn truss stock. The end lands inside its supported
// member, so only the faces that can catch the amber light are built.
// Slightly different arrises reveal the joinery at a grazing angle.
function hewnBeam({face,beam,software},a,b,w,h,hex,phase=0) {
  if(software&&Math.min(w,h)<.29){beam(a,b,w,h,hex);return;}
  const t=unit(sub(b,a)),u=unit(cross(Math.abs(t[1])>.98?[0,0,1]:UP,t)),v=cross(t,u);
  const x=w*.5,y=h*.5,c=Math.min(w,h)*.081;
  const section=[
    [x,y-c],[x-c,y],[-x+c,y],[-x,y-c],[-x,-y+c],[-x+c,-y],[x-c,-y],[x,-y+c]
  ];
  const ring=(p,k)=>section.map(([x,y],j)=>{
    const irregular=.0052*Math.sin(phase*1.917+2.517*j+k*3.761);
    return add(p,add(mul(u,x+k*irregular),mul(v,y-irregular)));
  });
  const a0=ring(a,-1),b0=ring(b,1);
  for(let i=0;i<8;i++){
    const j=(i+1)%8;
    const worn=i%2===0;
    face(a0[i],a0[j],b0[j],b0[i],hex,TIMBER,worn?.96+.08*Math.sin(phase+i):1.);
  }
}
function chapelShell(api){
  const {layer,box,rod,beam,face,block,shadow,halo,shaft,rand,ivy,grass,prism}=api;
  layer('Chapel · nave, attic and cut stone portals');
  // The collision solids are exactly the wall segments, not the footprint.
  block(6,6.45,-20,-14);block(6,6.45,-10,-4);
  // An extra palm at the sills keeps the near plane out of their stone caps.
  block(6,30,-4.51,-3.91);block(29.47,30.11,-20,-4);
  block(6,20,-20.09,-19.49);block(24,30,-20.09,-19.49);
  // Recess the cut board ends behind the masonry, with an independent stone
  // tread where the floor meets the outside paving.
  box(18,.057,-12,23.952,.166,15.954,0x684a35,PLANKS);
  box(6.018,.046,-12,.168,.132,3.988,0x847055,STONE);
  box(22,.049,-19.981,3.94,.127,.148,0x877960,GRIT);
  // A low sanctuary dais and its shallow brass-edged riser.
  box(26.56,.166,-12,6.04,.052,14.95,0x846448,PLANKS);
  box(23.55,.173,-12,.056,.055,14.974,0x795133,BRASS);
  for(const z of [-18.84,-17.25,-13.21,-10.79,-6.75,-5.16]){
    box(14.98,.144,z,16.98,.008,.036,0x463023);
  }
  for(const d of [-1,1]){
    const z=-12+7.79*d,side=wallKit(api,false,z);
    const plaster=0xb7946e;
    const bays=[
      [6.42,10.65,8.35],[10.65,15.32,13],[15.32,20,17.68],[20,24,22],[24,29.58,27]
    ];
    for(const [a,b,x] of bays){
      if(d<0&&x===22){
        let last=[20,2.95];
        for(let i=1;i<=16;i++){
          const u=20+i/4,ym=3+Math.sin(PI*i/16)*1.95+rand(-.28,.28);
          const p=[u,ym];
          side.wedge(last,p,[u,9.72],[last[0],9.72],0x92755c,STONE,-.215,.215);
          if(i%3!==0){
            beam(side.P(...last,.13),side.P(...p,.13),.24+.014*(i%3),.15,0x725742,GRIT);
          }
          last=p;
        }
        // Exposed timbers and collapsed upper infill, kept above head height.
        beam([20,3.38,-19.52],[23.69,5.62,-19.54],.15,.202,TRIM);
        beam([21.24,5.22,-19.62],[23.99,3.34,-19.36],.15,.187,TRIM);
        halo([22,2.63,-19.37],[1,0,0],4.22,4.14,.235,.17);
        continue;
      }
      side.lancet(a,b,9.72,x,1.135,1.9,6.42,8.48,plaster);
      for(const [low,high,t,c] of [[.14,.89,.49,0x563925],[.19,.25,.58,TRIM],[.88,.96,.58,TRIM],[1.0,1.061,.52,0x89562e]]){
        const stop=d<0&&b===20?b+.012+t*.073:b;
        side.rect(a,stop,low,high,.156,c,TIMBER,-(t*.5-.061)*d);
      }
      // Interior wood panelling at human eye level.
      for(let j=0;j<7;j++){
        const s=a+(b-a)*j/7;
        side.rect(s,s+.043,.241,.88,.123,0x785333,TIMBER,-.2425*d);
      }
      // Exterior masonry, with the timber wainscot only on the nave side.
      const outerEnd=d<0&&b===20?b+.019:b;
      side.rect(a,outerEnd,.38,1.161,.188,0x746352,MASON,.184*d);
      for(const [lo,hi,th] of [[.0,.38,.53],[1.16,1.31,.53],[8.93,9.18,.54],[9.39,9.71,.76]]){
        side.rect(a,outerEnd,lo,hi,th,0x86725e,MASON,.101*d);
      }
      if(d<0)shaft([x,6.45,z+.3],[x-6.15,.183,z+5.73],[1,0,0],1.22,1.86,.049);
    }
    for(const x of [6.82,10.65,15.32,19.74,24.22,29.12]){
      box(x,4.6,z+.277*d,.68,9.2,.65,0x96806a,MASON);
      box(x,.782,z+.31*d,.863,1.56,.84,0x7d695b,MASON);
      box(x,1.56,z+.31*d,.935,.195,.918,0xad977f,STONE);
      box(x,8.94,z+.31*d,.913,.319,.86,0x817059,STONE);
      // The inner vertical and spring braces are visible down the aisle.
      box(x,5.09,z-.334*d,.273,8.33,.327,0x583722);
      box(x,.88,z-.355*d,.456,1.48,.501,0x573821);
      box(x,1.66,z-.355*d,.524,.179,.578,0x784c2d);
      box(x,7.26,z-.308*d,.52,.248,.588,0x805930);
      beam([x,5.99,z-.45*d],[x,9.17,z-3.05*d],.221,.31,TRIM);
      // A projecting cap sits a handspan inside the exterior post.
      // Cover its return as well, even in the widest photo framing.
      block(x-.448,x+.448,z+.767*d,z-.034*d);
      block(x-.222,x+.222,z-.585*d,z);
      shadow(x,.149,z-.334*d,.612,.588,.72);
    }
    for(const [y,x,z0] of [[8.9,7.5,z+.63*d],[9.65,27.7,z+.61*d]]){
      rod([x,.32,z0],[x,y,z0],.065,.075,0x615044,METAL,8);
      block(x-.096,x+.096,z0-.095,z0+.095);
      for(let i=1;i<5;i++)box(x,i*1.72,z0,.18,.057,.178,0x41362f,METAL);
    }
  }

  const end=wallKit(api,true,29.79);
  for(const [lo,hi,x] of [[-20,-14,-16.45],[-10,-4,-7.55]]){
    end.lancet(lo,hi,9.72,x,1.185,1.37,5.48,7.88,0xb79571);
    const edge=x< -12?-20:-4,inner=x< -12?-14:-10;
    end.wedge([edge,9.72],[inner,9.72],[inner,13.02],null,0xb79571,LIME);
  }
  end.rect(-14,-10,0,6.28,.42,0xb49673,LIME);
  end.rose(-12,8.28,1.81);
  end.rect(-14,-10,10.28,13.02,.42,0xb79571,LIME);
  end.wedge([-14,13.02],[-10,13.02],[-12,14.12],null,0xb79571,LIME);
  for(const [z,c] of [[-16.45,.06],[-7.55,.17]]){
    shaft([29.43,5.82,z],[21.66,.157,z+2.35],[0,0,1],1.1,2.2,c);
    shaft([29.31,6.14,z],[22.36,.146,z+1.28],[.38,0,1],.51,1.4,c*.74);
  }
  shaft([29.38,8.28,-12],[19.85,.21,-7.26],[0,0,1],1.78,2.46,.079);

  const west=wallKit(api,true,6.21);
  west.lancet(-20,-4,9.72,-12,2,0,3.37,5.72,0xaa8e71,true);
  west.wedge([-20,9.72],[-4,9.72],[-12,14.12],null,0xaa8e71,LIME);
  for(const sign of [-1,1])for(const x of [6.68,29.35]){
    const nx=x+sign*.007;
    beam([nx,9.27,-12+sign*7.64],[nx,13.66,-12],.454,.302,0x67412a);
  }
  chapelPortal(api,west);

  layer('Chapel · dark king-post roof trusses');
  for(const sign of [-1,1]){
    const p0=[18,9.495,-12+8.41*sign],p1=[18,14.156,-12],across=mul(sub(p1,p0),.5);
    const up=unit(cross([1,0,0],across));
    prism(half(p0,p1),[12.396+.012*sign,0,0],across,mul(up,.15),0x6d4d39,PLANKS);
    // Ridge plates and recessed roof purlins.
    for(let i=0;i<5;i++){
      const z=sign*(i*1.696+.688);
      box(18,13.81-Math.abs(z)*.554,-12+z,24.51,.191,.144,0x563422);
    }
    box(18,9.5,-12+8.373*sign,25.015,.297,.221,0x423325,TIMBER);
  }
  box(18,13.82,-12,24.7,.414,.344,0x54311a);
  box(18,14.219,-12,24.83,.168,.489,0x604735,METAL);
  for(const x of [6.82,10.65,15.32,19.74,24.22,29.12]){
    if(x===29.12){
      for(const s of [-1,1]){
        beam([x,9.015,-12+s*7.58],[x,11.498,-12+s*3.13],.319,.248,TRIM);
        box(x,9.055,-12+s*5.79,.335,.373,3.886,0x4e2f1e);
      }
      continue;
    }
    hewnBeam(api,[x,9.055,-19.793],[x,9.055,-4.207],.355,.39,0x4e2f1e,x);
    box(x,10.951,-12,.386,5.67,.422,0x4d2d17);
    // Flat hand-forged straps bridge the king-post scarf and sit proud of
    // the bevel. Leave the low masonry and the walking aisle untouched.
    for(const sign of [-1,1]){
      const near=x+.178*sign;
      box(near,9.33,-12,.023,.752,.391,0x584039,METAL);
      if(!api.software)for(const y of [9.106,9.334,9.603]){
        rod([near,y,-12.111],[near+sign*.026,y,-12.111],.019,.015,0x6a4e3b,METAL,5);
      }
    }
    box(x,8.292,-12,.484,.327,.542,0x6b4525);
    for(const sign of [-1,1]){
      hewnBeam(api,[x,9.336,-12+sign*7.82],[x,13.663,-12],.361,.411,0x56321b,x+sign*.932);
      hewnBeam(api,[x,9.123,-12+sign*.273],[x,11.307,-12+sign*4.137],.264,.28,0x522d18,x-sign*.213);
      beam([x,9.23,-12+sign*4.23],[x,11.172,-12+sign*4.23],.22,.282,0x442917);
      box(x,9.047,-12+sign*4.23,.423,.439,.163,0x453636,METAL);
      box(x,9.046,-12+sign*1.12,.415,.434,.167,0x493a36,METAL);
    }
  }
  for(const x of [7.6,9,11.93,13.72,16.75,18.352,21.773,22.968,25.713,27.477]){
    for(const s of [-1,1])beam([x,9.597,-12+s*7.31],[x,13.713,-12],.102,.182,0x68442d);
  }

  layer('Chapel · frayed greenery anchors',1);
  ivy(5.736,9.526,-18.119,-1,0,3.54,8.92,1.1);
  ivy(5.792,7.1,-7.17,-1,0,2.54,3.92,.94);
  ivy(6.357,9.212,-3.591,0,1,1.96,6.91,.96);
  ivy(19.43,6.333,-19.551,0,1,1.76,4.65,.8);
  ivy(24.196,7.763,-19.452,0,1,1.975,4.725,.77);
  ivy(28.578,9.277,-20.214,0,-1,2.762,6.27,1);
  grass(5.289,-7.435,.945,4.338,.718,.91,.04);
  grass(5.132,-17.336,1.142,3.656,.698,.99,.04);
  for(const x of [19.271,24.623]){
    grass(x,-19.226,1.493,1.366,.528,.83);
    grass(x,-20.493,1.671,1.118,.61,1,.049);
  }
  grass(27.29,-18.967,3.058,.926,.328,.68,.197);
}


// Walnut reredos with a smaller, two-centred panel beneath the round window.
// The lit altar remains a separate object so the player can walk behind it.
function sanctuary(api){
  const {box,rod,block,rand,software}=api;
  for(const s of [-1,1]){
    const z=-12+s*2.243;
    box(29.271,2.284,z,.391,4.199,.37,0x61442d);
    box(29.19,1.736,z,.573,3.101,.566,CARVED);
    box(29.175,.482,z,.686,.609,.706,TRIM);
    box(29.204,4.14,z,.651,.233,.593,0x864e32);
    block(28.847,29.609,z-.331,z+.331);
    for(const h of [1.341,2.558,3.172])box(29.188,h,z,.599,.078,.602,0x915c35);
    box(29.238,4.296,z,.539,.095,.493,0x693819);
    rod([29.226,4.31,z],[29.226,4.704,z],.204,.151,0x885230,TIMBER,8,false);
    rod([29.226,4.675,z],[29.226,4.77,z],.18,.17,0x926639,BRASS,8);
    rod([29.226,4.754,z],[29.226,s>0?5.253:4.942,z],.151,s>0?.019:.101,0x5c3422,TIMBER,8);
  }
  const crown=wallKit(api,true,29.17);
  const low=crown.gothic(-12,2.122,4.34,6.18,12),high=crown.gothic(-12,2.348,4.34,6.406,12);
  for(let i=1;i<low.length;i++){
    crown.wedge(low[i-1],low[i],high[i],high[i-1],0x76462d,TIMBER,-.1365,.1365,true);
    crown.sheet([-12,4.287],low[i-1],low[i],null,0x684128,TIMBER,.047);
  }
  block(28.853,29.609,-13.93,-10.07);
  box(29.148,2.867,-12,.251,4.59,3.794,0x6f462f);
  for(let i=0;i<19;i++){
    box(28.998,2.924,-13.781+.198*i,.073,4.344,.192,0x52321f,TIMBER,0,0,0,rand(.71,1.24));
  }
  box(29.142,.431,-12,.599,.497,3.882,0x5f3b26,TIMBER);
  box(29.096,.663,-12,.566,.091,3.934,0x965e3b,TIMBER);
  for(const h of [.781,1.522])box(28.935,h,-12,.18,.152,3.875,CARVED);
  // A darker recess and raised gilt fillet hold the cross above the boards.
  const inset=wallKit(api,true,28.882);
  box(28.917,2.994,-12,.166,2.946,2.036,0x503322,TIMBER);
  const inner=inset.gothic(-12,.996,4.45,5.723,12);
  const outer=inset.gothic(-12,1.141,4.45,5.905,12);
  for(let j=1;j<inner.length;j++){
    const a=inner[j-1],b=inner[j],c=outer[j],d=outer[j-1];
    inset.sheet([-12,4.397],a,b,null,0x4e2f1e,TIMBER,-.028);
    inset.wedge(a,b,c,d,0xa97545,TIMBER,-.087,.124,true);
    if(!software){
      const blend=(a,b,f)=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
      inset.sheet(blend(a,d,.22),blend(b,c,.22),blend(b,c,.43),blend(a,d,.43),0xd6ac60,BRASS,-.091);
    }
  }
  for(const s of [-1,1]){
    const z=-12+s*1.064;
    box(28.894,2.982,z,.194,2.972,.147,0x976440);
    box(28.792,2.988,z-.022*s,.032,2.966,.036,0xd7ae69,BRASS);
    for(const y of [1.603,4.412])box(28.883,y,z,.237,.136,.238,0xb68753,TIMBER);
    // Flat panel returns catch the last light through the side windows.
    const u=-12+s*1.521;
    box(28.961,3.28,u,.105,3.313,.613,0x68422b);
    for(const y of [1.747,3.759,4.884])box(28.90,y,u,.066,.094,.657,0x8c5a36);
    for(const side of [-1,1])box(28.906,3.312,u+side*.273,.066,3.185,.06,0x815130);
  }
  box(28.799,3.514,-12,.129,2.973,.141,0xf2c67b,BRASS);
  box(28.797,4.067,-12,.132,.179,1.622,0xefd18a,BRASS);
  rod([28.681,4.067,-12],[28.741,4.067,-12],.095,.136,0xb87a3d,BRASS,10);
  rod([28.665,4.067,-12],[28.684,4.067,-12],.047,.063,0xd7af71,BRASS,10);
  for(const s of [-1,1]){
    box(28.793,4.067,-12+s*.777,.148,.22,.078,0xc8924f,BRASS);
    box(28.793,3.514+s*1.443,-12,.145,.096,.191,0xcc9752,BRASS);
  }
}

// A hymn press with shallow catalogue drawers. Books rest on the shelves;
// only the loose final volume in each row leans against the right stile.
function hymnCupboard(api){
  const {box,rod,face,book,candle,rand,pick,shadow,block,software}=api;
  const shelf=i=>.2505+i*.421;
  const strip=(a,b,c,d,z,col,m=BRASS)=>
    face([a,b,z],[c,b,z],[c,d,z],[a,d,z],col,m);
  const x0=10.318;
  box(x0,1.228,-18.919,2.354,2.169,.145,0x44291d);
  box(x0,.169,-18.573,2.417,.073,.829,0x5f3d28);
  for(let i=0;i<6;i++)box(x0,shelf(i)-.0365,-18.581,2.366,.073,.779,0x70472c);
  for(const x of [9.178,10.608,11.46]){
    box(x,1.234,-18.542,.112,2.184,.743,0x69402c);
    box(x,1.238,-18.161,.052,2.174,.025,0x845431);
    if(!software){
      for(const y of [.249,2.269])box(x,y,-18.149,.123,.068,.046,0x54301d);
    }
  }
  box(x0,2.367,-18.562,2.456,.093,.891,0x603821);
  box(x0,2.426,-18.571,2.48,.038,.921,0x915c35);
  if(!software)for(const s of [-1,1]){
    // Recessed end panels between the stiles on the exposed side.
    const u=s>0?11.514:9.124;
    for(const z of [-18.239,-18.824])box(u,1.24,z,.038,2.182,.069,0x714327);
    for(const y of [.256,1.065,2.254])box(u,y,-18.531,.033,.061,.581,0x76452c);
  }

  const covers=[0x772d20,0x875630,0x623423,0x32433c,0x3b3330];
  for(let i=0;i<4;i++){
    const count=i===2?3:12;
    for(let j=0;j<count;j++){
      const h=rand(.196,.32),z=-18.288+rand(-.047,.062);
      const cover=pick(covers),w=rand(.054,.081);
      const angle=j===11?-.353:0,c=Math.cos(angle),s=Math.sin(angle);
      const x=j===11?10.552-w*c*.5+h*s:9.289+j*.093;
      const base=shelf(i)+Math.abs(s)*w*.5;
      const depth=.171+h*.245;
      const p=(u,v,t)=>[x+c*w*u*.5-s*h*v,base+s*w*u*.5+c*h*v,z-t*depth];
      const rule=(a,b,q,r,col)=>face(p(a,b,-.006),p(q,b,-.006),p(q,r,-.006),p(a,r,-.006),col,PAPER);
      const gold=(j+2*i)%3?0xb58748:0x9a6a34;
      if(software){
        box(...p(0,.5,.5),w,h,depth,cover,FABRIC,0,0,angle);
      }else{
        // Spine shoulders turn into the cover. The exposed head of the
        // text block is ochre, inset between the two cloth boards.
        for(const [a,b,q,r] of [[-.82,0,.82,0],[.82,0,1,.031],[1,.031,1,1],
                                  [1,1,-1,1],[-1,1,-1,.031],[-1,.031,-.82,0]]){
          face(p(a,0,b),p(q,0,r),p(q,1,r),p(a,1,b),cover,FABRIC);
        }
        face(p(-1,0,.031),p(-1,0,1),p(1,0,1),p(1,0,.031),cover,FABRIC);
        face(p(-.82,1,0),p(.82,1,0),p(1,1,.031),p(-1,1,.031),cover,FABRIC);
        for(const [u,v] of [[-1,-.82],[-.82,.82],[.82,1]]){
          face(p(u,1,.031),p(v,1,.031),p(v,1,1),p(u,1,1),
               v===.82?0xb2946d:cover,v===.82?PAPER:FABRIC);
        }
        if((2*i+j)%5!==0){
          rule(-.816,.836,.816,.845,gold);
          rule(-.714,.555,.714,.59,0x291e18);
          rule(-.55,.707,.55,.721,gold);
          rule(-.41,.664,.41,.677,gold);
          // Faded volume numbers, alternating with a small diamond stamp.
          const index=(i+j)%4;
          if(index){
            for(let k=0;k<index;k++){
              const u=(k-(index-1)*.5)*.24;
              rule(u-.047,.242,u+.047,.31,gold);
            }
          }else{
            face(p(0,.223,-.006),p(.303,.278,-.006),p(0,.325,-.006),p(-.286,.278,-.006),gold,PAPER);
          }
        }
      }
      if((j+2*i)%5!==0||!software){
        rule(-.82,.093,.82,.123,gold);
        rule(-.82,.878,.82,.899,gold);
      }
    }
  }

  // Two rolled scores lie beside clothbound ledgers on the mostly empty shelf.
  const y=shelf(2);
  for(const [x,v,z,turn,w,d,h,col] of [
    [9.863,y,-18.403,1.62,.26,.339,.059,0x784132],
    [9.842,y+.059,-18.407,1.49,.222,.353,.054,0x30443a],
    [9.811,y+.113,-18.387,1.737,.21,.331,.031,0x6d3624]
  ]){
    book(x,v,z,turn,w,d,h,col);
    if(software)continue;
    const c=Math.cos(turn),s=Math.sin(turn),u=-w*.5065;
    const p=(a,b)=>[x+c*u+s*d*a,v+b*h,z-s*u+c*d*a];
    for(const k of [-.424,-.389,.389,.424]){
      face(p(k,.061),p(k+.015,.061),p(k+.015,.939),p(k,.939),0xb28949,PAPER);
    }
    const a=0x9b6b3b;
    face(p(-.153,.647),p(.143,.647),p(.143,.747),p(-.153,.747),a,PAPER);
    face(p(-.103,.361),p(.111,.361),p(.111,.475),p(-.103,.475),a,PAPER);
  }
  for(const [x,r,z] of [[10.299,.036,-18.229],[10.412,.048,-18.269]]){
    const p=(t,a,b)=>[x+Math.cos(a)*b,y+r+Math.sin(a)*b,z+t];
    const n=software?6:12,facets=software?9:n;
    rod(p(-.433,0,0),p(-.004,0,0),r,r,0xad875f,PAPER,facets,false);
    rod(p(-.169,0,0),p(-.138,0,0),r+.002,r+.002,0x772a21,FABRIC,facets,false);
    for(let k=0;k<n;k++){
      const a=k*TAU/n,b=(k+1)*TAU/n;
      face(p(-.004,a,r),p(-.004,b,r),p(-.006,b,r*.361),p(-.006,a,r*.361),0x967144,PAPER);
      face(p(-.006,a,r*.361),p(-.006,b,r*.361),p(-.04,0,0),null,0x463222,PAPER);
      if(!software){
        const edge=(t,q)=>p(-.003,t,r*(q+.193*t/TAU));
        face(edge(a,.514),edge(b,.514),edge(b,.587),edge(a,.587),0x543a21,PAPER);
      }
    }
  }
  // A loose page is caught under a ledger and drapes over the edge.
  const page=(u,v,z)=>[9.983+u-.107*v,y-v,z];
  const band=(v,z,t,d)=>face(page(0,v,z),page(0,t,d),page(.221,t,d),page(.221,v,z),0xbca276,PAPER);
  band(-.001,-18.419,-.001,-18.21);
  band(-.001,-18.21,.008,-18.183);
  band(.008,-18.183,.025,-18.171);
  band(.025,-18.171,.194,-18.171);
  band(.194,-18.171,.215,-18.16);
  band(.215,-18.16,.228,-18.166);
  const mark=(a,b,c,d,ink=0x5d462e)=>{
    const p=(u,v)=>page(u,v,ink===0x362517?-18.1686:-18.169);
    face(p(a,b),p(a,d),p(c,d),p(c,b),ink,PAPER);
  };
  for(const [v,notes] of [[.058,[3,2,4,0,-1,3,1]],[.142,[2,4,3,6,3,1,-1]]]){
    for(let i=0;i<5;i++)mark(.019,v+i*.008,.2,v+i*.008+.0014);
    for(let j=0;j<notes.length;j++){
      const u=.042+.023*j,fy=v+.008+notes[j]*.004;
      mark(u,fy,u+.01,fy+.006,0x362517);
      mark(u+.008,fy-.021,u+.01,fy,0x362517);
    }
    if(!software)for(const u of [.019,.119,.198])mark(u,v,u+.0018,v+.032);
  }
  candle(10.785,shelf(3),-18.351,.18);
  candle(11.087,shelf(3),-18.454,.109);
  // A pair of shallow catalogue drawers and sliding brass label holders.
  for(const k of [0,1]){
    const x=11.031,y=shelf(2)+.087+k*.165,z=k?-18.152:-18.085;
    box(x,y,z-.236,.697,.145,.457,0x482818);
    box(x,y,z,.721,.153,.046,0x76472d);
    strip(x-.105,y-.055,x+.105,y+.044,z+.025,0x9e733a);
    strip(x-.077,y-.011,x+.077,y+.032,z+.027,0xc0a37a,PAPER);
    box(x,y-.035,z+.039,.183,.017,.041,BRONZE,BRASS);
    if(!software){
      strip(x-.053,y+.012,x+.041,y+.016,z+.028,0x543321,PAPER);
      strip(x-.047,y+.002,x+.027,y+.006,z+.028,0x523626,PAPER);
      for(const s of [-1,1])rod([x+s*.093,y+.017,z+.025],[x+s*.093,y+.017,z+.03],.006,.004,0x543820,METAL,5);
    }
  }

  // Door pivots at the left jamb; all hardware follows the hinge.
  const angle=-.138,c=Math.cos(angle),s=Math.sin(angle);
  const front=(u,v,d)=>[10.674+c*u+s*d,v,-18.143-s*u+c*d];
  const slab=(u,v,d,w,h,b,col)=>box(...front(u,v,d),w,h,b,col,TIMBER,angle);
  slab(.359,.64,-.016,.711,.803,.052,0x5b361f);
  for(const u of [.047,.671])slab(u,.642,.012,.087,.804,.046,0x70432a);
  for(const v of [.289,.989])slab(.358,v,.011,.554,.084,.043,0x784b2d);
  for(const v of [.349,.93]){
    const p=front(.004,v,.018);
    rod(add(p,[0,-.055,0]),add(p,[0,.055,0]),.014,.014,BRONZE,BRASS,8);
  }
  rod(front(.644,.807,.029),front(.644,.807,.066),.024,.016,BRONZE,BRASS,8);
  rod(front(.644,.807,.064),front(.644,.807,.078),.031,.024,0xb38a50,BRASS,9);
  block(9.115,11.655,-19.167,-17.976);
  shadow(10.423,.151,-18.578,1.872,1.082,.77);
}

// One continuous piece of linen. The warp, faded borders and rim light
// follow the same fold from the altar top to the frayed edge.
function altarRunner({face,rand,software}){
  const n=software?10:21;
  const drop=Array.from({length:n+1},()=>.436*(1-.27*Math.pow(rand(),3)));
  const cuts=software?[0,.037,.058,.222,.327,.5,.677,.778,.942,.963,1]
    :[0,.021,.027,.039,.058,...Array.from({length:18},(_,j)=>(j+2)/21),.942,.961,.973,.979,1];
  // Bound selvedges close the thickness above the table on all three
  // exposed sides. The front is joined directly to the hanging fold.
  for(const z of [-12.839,-11.465]){
    face([24.373,.9745,z],[25.592,.9745,z],[25.592,.961,z],[24.373,.961,z],0xae9065,FABRIC);
  }
  face([25.592,.9745,-12.839],[25.592,.9745,-11.465],[25.592,.961,-11.465],[25.592,.961,-12.839],0xae9065,FABRIC);
  let prev;
  for(let i=0;i<cuts.length;i++){
    const t=cuts[i],z=-12.839+t*1.374;
    const r=t*n,lo=Math.min(n-1,Math.floor(r));
    const fall=drop[lo]+(drop[lo+1]-drop[lo])*(r-lo);
    const point=(x,y,k=0)=>{
      const p=[x,y,z+.016*k*k*Math.sin(16*t+.71*k)];
      p.fabricUv=[(z+12.839)*.771,(25.592-x+.9745-y)*.77];
      p.flex=.077*k*k;
      return p;
    };
    const edge=k=>{
      const w=.026*Math.sin(27*t+1.41+k*.78)+.012*Math.cos(18*t+.81-k*.43);
      return point(24.356+.027*k+(.16+.84*k)*w,.9745-fall*k,k);
    };
    const row=[point(25.592,.9745),point(24.373,.9745)];
    if(!software)row.push(point(24.362,.97),edge(.044),edge(.263));
    row.push(edge(.572),edge(.823),edge(.853),edge(1));
    if(i){
      const offset=Math.min(t,1-cuts[i-1]);
      for(let j=1;j<row.length;j++){
        const side=offset>.0371&&offset<.059;
        const cord=offset>.0211&&offset<.029;
        const hem=j===row.length-2;
        const tone=side||hem?0x966345:cord?0x966f40:0xc2aa82;
        face(prev[j-1],prev[j],row[j],row[j-1],tone,FABRIC);
      }
      if(!software&&i%3!==0){
        const along=u=>add(mul(prev.at(-1),1-u),mul(row.at(-1),u));
        for(const a of [.13,.442,.734]){
          const p=along(a),q=along(a+.066);
          const f=add(p,[.002*Math.sin(i),-.015-.009*Math.cos(i*23.27+a),.006]);
          p.flex=q.flex=f.flex=.077;
          face(p,f,q,null,0xae9065,FABRIC);
        }
      }
    }
    prev=row;
  }
}

function chapelContents(api){
  const {layer,box,rod,beam,face,block,shadow,halo,shaft,rand,pick,book,candle,fragments,cloth,strand}=api;
  layer('Chapel · walnut pews and rood screen',1);
  function pew(x,z,width,yaw,split=false){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const p=(u,y,v)=>[x+u*c+v*s,y,z+v*c-u*s];
    const part=(u,y,v,w,h,d,col,r=0,m=TIMBER)=>box(...p(u,y,v),w,h,d,col,m,yaw,0,r);
    const old=split?width*.72:width;
    const frame=pick([0x70412a,0x603824,0x693822,0x634028]);
    const front=pick([0x896043,0x805034,0x825636]);
    // Rails are milled continuously along the grain. A shared UV basis on
    // both cheeks keeps all cuts through a curved section on the same board.
    function mill(v,d,profile,colour){
      const P=(j,top,k,cheek=false)=>{
        const u=profile[j][0],y=profile[j][top],q=p(u,y,v+k*d*.5);
        if(cheek){
          q.normal=[s*k,0,c*k];
          q.fabricUv=[x*.134+u/1.76,y/.784];
        }else{
          const a=profile[Math.max(0,j-1)],b=profile[Math.min(profile.length-1,j+1)];
          const h=b[top]-a[top],w=b[0]-a[0];
          q.normal=mul(unit([-c*h,w,s*h]),top===2?1:-1);
          q.fabricUv=d>.5?[(z+v+k*d*.5)/2.1,u/.75]:[(x+u)/1.77,(z+v+k*d*.5)/.746];
        }
        return q;
      };
      for(let j=1;j<profile.length;j++){
        const a=j-1;
        face(P(a,2,-1),P(a,2,1),P(j,2,1),P(j,2,-1),colour,TIMBER,1.06);
        face(P(a,1,-1),P(j,1,-1),P(j,1,1),P(a,1,1),colour,TIMBER,.641);
        for(const k of [-1,1]){
          const A=k>0?a:j,B=k>0?j:a;
          face(P(A,1,k,true),P(B,1,k,true),P(B,2,k,true),P(A,2,k,true),colour,TIMBER,.859);
        }
      }
      const j=profile.length-1;
      const end=(i,t,k)=>p(profile[i][0],profile[i][t],v+k*d*.5);
      face(end(0,1,-1),end(0,1,1),end(0,2,1),end(0,2,-1),colour);
      face(end(j,1,-1),end(j,2,-1),end(j,2,1),end(j,1,1),colour);
    }
    const seat=api.software?[[-.162,.476,.594],[.241,.476,.594],[.287,.506,.568]]:
      [[-.162,.469,.595],[.212,.469,.595],[.258,.485,.592],[.283,.509,.58],[.291,.524,.558]];
    mill(0,width-.055,seat,front);
    part(-.194,.758,(old-width)*.5,.075,.627,old,frame,.126);
    if(api.software)part(-.234,1.083,(old-width)*.5,.119,.099,old+.023,front,.126);
    else mill((old-width)*.5,old+.023,[[-.309,1.055,1.097],[-.291,1.039,1.121],
      [-.256,1.026,1.14],[-.195,1.043,1.137],[-.162,1.061,1.115],[-.155,1.078,1.105]],front);
    part(-.248,.842,(old-width)*.5,.036,.035,old+.01,0x986039,.126);
    // Ends have a tapered rail, broad stepped foot and a small recessed panel.
    for(const k of [-1,1]){
      const v=k*(width*.5-.057);
      part(-.003,.379,v,.337,.409,.105,frame);
      part(.012,.205,v,.576,.116,.147,frame);
      part(-.166,.661,v,.19,.834,.11,frame,.119);
      const cheek=api.software?[[-.12,.565,.821],[.213,.653,.894]]:
        [[-.123,.55,.813],[.094,.568,.847],[.125,.699,.851],[.153,.745,.868],
         [.222,.781,.878],[.255,.82,.872]];
      const palm=api.software?[[-.18,.759,.845],[.222,.856,.963],[.306,.89,.939]]:
        [[-.182,.758,.838],[-.131,.767,.852],[.116,.818,.938],[.202,.849,.958],
         [.254,.859,.954],[.294,.871,.941],[.311,.895,.918]];
      mill(v,.114,cheek,frame);
      mill(v,.157,palm,front);
      part(-.217,1.087,v,.175,.094,.145,front);
      // The recessed plaque and pegs sit on the overhanging end, not the
      // aisle. Worn copper is intentionally dull in the shadow of the rail.
      const inlay=(u,y,r=.0543)=>p(u,y,v+k*r);
      const inset=(u,b,w,h,r,fill)=>face(inlay(u-w,b,r),inlay(u+w,b,r),
                                          inlay(u+w,b+h,r),inlay(u-w,b+h,r),fill);
      if(api.software){
        inset(.017,.285,.128,.267,.0537,0x442718);
        inset(.017,.302,.109,.154,.0565,0x70412a);
        face(inlay(-.092,.455,.0566),inlay(.126,.455,.0566),inlay(.017,.539,.0566),null,0x70412a);
      }else{
        part(.017,.4185,v+k*.0551,.256,.267,.008,0x442718);
        const arch=[[-.108,.301],[.108,.301],[.108,.412],[.088,.458],[.048,.503],
                    [0,.535],[-.048,.503],[-.088,.458],[-.108,.412]];
        const cut=([u,y],edge=1)=>{
          const a=.017+u*edge,b=.406+(y-.406)*edge;
          const q=inlay(a,b,.0596+.035*(1-edge));
          q.normal=[s*k,0,c*k];q.fabricUv=[(a+x)*.54,b/.674];return q;
        };
        for(let i=0;i<arch.length;i++){
          const a=arch[i],b=arch[(i+1)%arch.length];
          face(cut(a),cut(b),cut(b,.884),cut(a,.884),i<4?0x865230:0x75462a);
          face(cut(a,.884),cut(b,.884),cut([0,.406],.884),null,0x60381f);
        }
        for(const [u,y,r] of [[-.19,.719,.0575],[.101,.708,.0596]]){
          const pt=(a,d)=>inlay(u+.014*Math.cos(a),y+.014*Math.sin(a),d);
          for(let m=0;m<8;m++){
            face(pt(m*TAU/8,r),pt((m+1)*TAU/8,r),inlay(u,y,r+.005),null,
                 m<4?0x8b6343:0x5c4331,METAL);
          }
        }
      }
    }
    if(width>3.64)part(.031,.337,0,.385,.392,.117,frame);
    if(!split&&rand()<.43){
      part(-.333,.703,0,.19,.046,width*.726,TRIM);
      part(-.41,.773,0,.037,.157,width*.726,TRIM);
      for(let index=0;index<4;index++){
        const a=p(-.348,.822,-.97+index*.211);
        box(...a,.064,.187,.178,pick([0x503329,0x48382a,0x56352a,0x453533]),FABRIC,yaw,.053,.092);
      }
    }
    block(x-.393-Math.abs(s)*width*.5,x+.345+Math.abs(s)*width*.5,z-width*.5-.014,z+width*.5+.014,false);
    shadow(x,.152,z,.862,width*.67,.62,yaw);
    shadow(x-.297,.152,z+.287,.746,width*.627,.421,yaw);
  }
  for(const k of [-1,1]){
    for(let i=0;i<8;i++){
      if(k<0 && (i===1 || i===6))continue;
      if(k>0 && (i===0 || i===4))continue;
      const x=8.56+i*1.728+rand(-.061,.061);
      const w=rand(4.127,4.56);
      const z=-12+k*(1.384+w*.5+rand(0,.29));
      pew(x,z,w,i===4?.109:rand(-.026,.026),k<0&&i===5||k>0&&i===3);
    }
  }
  // A snapped kneeler has toppled into the bay where one pew is missing.
  // Leave the central aisle, both exits and both sides of the bay walkable.
  const leg=[18.852,.323,-14.873],heel=[18.468,.235,-13.989];
  beam(leg,heel,.183,.192,0x7a5135);
  beam([18.458,.194,-14.083],[18.502,.777,-14.069],.124,.137,0x674229);
  beam([18.285,.773,-14.155],[18.73,.756,-13.984],.108,.099,0x966136);
  beam([18.823,.313,-14.851],[19.027,.585,-15.253],.198,.161,0x705038);
  beam([18.732,.511,-15.131],[19.189,.604,-15.279],.149,.074,0x80563c);
  face([18.715,.476,-15.023],[18.875,.439,-15.071],[18.985,.417,-15.839],null,0xab8256,TIMBER);
  box(18.69,.251,-14.452,.331,.164,1.127,0x6c3823,FABRIC,-.399,.121);
  block(18.239,19.239,-15.346,-13.903,false);
  shadow(18.729,.147,-14.636,.664,1.303,.81,-.405);
  // A fallen hymnal rests below it. Raised paper strips catch the window.
  book(18.518,.146,-13.562,-.54,.195,.271,.039,0x612b1c);
  for(const [a,b,c,h] of [[18.14,-13.734,.17,.158],[18.212,-13.439,-.31,.173],[18.697,-13.252,.564,.156]]){
    const p=(u,v,r)=>[a+Math.cos(c)*u+Math.sin(c)*v,r,b-Math.sin(c)*u+Math.cos(c)*v];
    const line=(u,v)=>p(u,v,h+.007+.006*v/.232+.004*u/.168);
    face(p(-.084,-.116,h),p(-.084,.116,h+.006),p(.084,.116,h+.01),p(.084,-.116,h+.004),0xc9ae7b,PAPER);
    for(let j=0;j<4;j++)beam(line(-.053,j*.022-.071),line(j===3?.021:.052,j*.022-.071),.003,.002,0x675744,PAPER);
    shadow(a,.148,b,.134,.167,.518,c);
  }
  // An upended bench and the broken end of another follow the sunlit break.
  box(17.968,.496,-5.192,.617,.131,1.389,0x76462c,TIMBER,.439,.329,.186);
  box(17.544,.487,-5.022,.117,.729,1.482,0x69402c,TIMBER,.449,.355,.27);
  beam([17.357,.285,-4.862],[17.774,.953,-5.187],.111,.131,0x785238);
  block(16.979,18.547,-5.865,-4.659,false);
  shadow(17.803,.149,-5.247,1.346,1.074,.44);
  sanctuary(api);
  layer('Chapel · altar, candles and book',1);
  // Worn altar with a frayed linen runner.
  box(25,.869,-12,1.166,.186,3.138,0x83573a);
  box(25,.702,-12,1.015,.204,2.976,TRIM);
  box(25,.506,-12,.266,.573,2.552,0x593625);
  box(25,.258,-12,.971,.133,3.013,TRIM);
  for(const d of [-1,1])for(const x of [24.609,25.391]){
    const z=-12+d*1.268;
    rod([x,.287,z],[x,.752,z],.12,.121,0x6c4528,TIMBER,8);
    for(const y of [.346,.673])rod([x,y-.053,z],[x,y+.051,z],.159,.145,0xa37e4b,BRASS,8);
  }
  shadow(25,.198,-12,1.074,2.373,.756);
  block(24.408,25.592,-13.581,-10.419,false);
  altarRunner(api);
  for(const s of [-1,1]){
    candle(25.039,.962,-12+s*1.184,rand(.173,.337));
    candle(25.226,.962,-12+s*1.32,rand(.126,.261));
    candle(24.896,.962,-12+s*1.348,rand(.178,.306));
  }
  book(24.888,.966,-11.119,.574,.217,.289,.065,0x3e2e21);
  // One sheet: a shallow inverse fold rests on the runner. The standing
  // player sees the handwriting, while a crouched view reveals two tucked
  // layers inside the neck. These angles echo the journal's ink silhouette.
  layer('Paper crane · shrine',1);
  const a=[24.902,1.012,-12.174],b=[24.918,.982,-11.854],
        c=[25.081,1.015,-12.138],d=[25.106,.989,-11.877],
        r=[25.012,1.193,-12.028],keel=[25.006,.976,-12.008],
        tipA=[24.803,1.548,-11.834],tipB=[25.389,1.318,-12.095];
  const fold=(p,q,t,col)=>face(p,q,t,null,col,CLUE);
  const inkNormal=mul(unit(cross(sub(b,a),sub(tipA,a))),.0017);
  api.print('A message folded into the wing','ink.webp',[a,b,tipA].map(p=>add(p,inkNormal)),[0,0,1,0,.5,1]);
  fold(a,b,keel,0x98521d);fold(c,d,keel,0xad6b26);
  fold(a,c,keel,0xb36a24);fold(b,d,keel,0xd18c2d);
  fold(a,r,tipA,0xc3781c);fold(b,r,tipA,0xf7ba47);fold(a,b,tipA,0xd49228);
  fold(c,r,tipB,0xe29b26);fold(d,r,tipB,0xffdb79);fold(c,d,tipB,0xbb7126);
  // Bent neck, narrow underside pleat and a downturned diamond bill.
  const neck=[24.981,1.433,-12.313],nape=[25.024,1.406,-12.297],
        chin=[24.958,1.349,-12.274],base=[24.965,1.124,-12.148],
        beak=[24.964,1.335,-12.461],bill=[25.003,1.384,-12.353];
  fold(a,chin,base,0xecac2f);fold(base,chin,neck,0xd57919);
  fold(base,neck,r,0xfac25c);fold(r,nape,neck,0x976025);
  fold(c,nape,r,0xe0a12a);fold(a,c,chin,0xbb741c);fold(c,chin,nape,0xf2bc5c);
  fold(neck,chin,beak,0xe6a43b);fold(neck,bill,beak,0xfed575);
  fold(bill,nape,chin,0xab6720);fold(chin,bill,beak,0xc07726);
  // A fan of paper behind the wing. Folded edges are visible even when
  // the camera is facing away from the luminous east lancets.
  const tail=[25.094,1.354,-11.542],crease=[25.011,1.118,-11.78];
  fold(b,r,crease,0xc5781c);fold(b,crease,tail,0xa96121);
  fold(r,crease,tail,0xf7be4c);fold(d,r,tail,0xe7a72b);fold(d,b,tail,0xd48223);
  const line=(p,q,dir,w,col,off=.0007)=>{
    const start=add(p,mul(inkNormal,off/.0017));
    fold(start,add(q,mul(inkNormal,off/.0017)),add(start,mul(unit(dir),w)),col);
  };
  line(a,tipA,sub(b,a),.0064,0xffd77e);
  line(b,tipA,sub(a,b),.0043,0xa15a20);
  line(a,b,sub(tipA,a),.009,0xc97f2e);
  halo([24.938,1.114,-12],[0,0,1],.727,.619,.113);
  shadow(25,.978,-12,.225,.301,.453);
  shadow(25,.979,-12,.109,.183,.677);

  layer('Chapel · hymn cupboard, ironwork and votives',2);
  hymnCupboard(api);
  // Lanterns still hang from the beams, with the electrical feed broken.
  for(const x of [10.65,19.74,24.22]){
    const y=x===19.74?5.131:6.095;
    const z=x===10.65?-12:x===19.74?-16.286:-7.812;
    rod([x,y+.277,z],[x,x===10.65?8.46:9.11,z],.019,.019,METAL_DARK,METAL,5);
    rod([x,y-.293,z],[x,y+.249,z],.174,.135,0x9b8052,DUSK,8);
    rod([x,y+.213,z],[x,y+.415,z],.259,.086,METAL_DARK,METAL,8);
    rod([x,y-.362,z],[x,y-.224,z],.121,.236,METAL_DARK,METAL,8);
    for(let k=0;k<6;k++){
      const a=TAU*k/6;
      beam([x+.196*Math.sin(a),y-.291,z+.196*Math.cos(a)],[x+.168*Math.sin(a),y+.291,z+.168*Math.cos(a)],.034,.024,METAL_DARK,METAL);
    }
  }
  strand([10.65,8.447,-12],[15.32,9.047,-12],16,1.046,.012);
  strand([15.32,9.047,-12],[19.74,9.03,-16.286],16,.538,.012);
  // A toppled hymn stand beneath a torn textile.
  beam([15.32,7.004,-4.555],[15.32,7.004,-4.893],.057,.069,0x5d452f,BRASS);
  const hanger=strand([14.933,7.004,-4.893],[15.77,7.004,-4.893],2,0,.027,BRONZE);
  cloth([14.992,6.95,-4.893],[.685,0,0],3.723,.063,1.627,0x6c3022,.265,hanger);
  box(21.058,.351,-6.27,1.13,.14,.903,0x7e5634,TIMBER,.431,.28,.112);
  beam([20.699,.25,-6.466],[22.273,.245,-6.858],.139,.121,TRIM);
  block(20.331,21.796,-6.917,-5.587,false);
  for(let i=0;i<18;i++){
    let x=rand(7.05,22.731),z=pick([-12+rand(1.02,6.238),-12-rand(.97,6.136)]);
    book(x,.15,z,rand(0,TAU),rand(.124,.184),rand(.152,.283),rand(.019,.063),pick([0x533721,0x614033,0x4e3124,0x453a27]));
  }
  for(const region of [[22.186,-18.812,2.57,1.48,81,1.48],[12.041,-11.411,2.366,.678,45,.652],[10.939,-17.518,2.351,1.866,39,.964],[20.266,-8.417,2.7,2.16,38,1.28],[7.632,-13.29,1.238,1.448,22,.864],[17.514,-12.556,1.794,1.534,35,.63]]){
    const [x,z,r,d,n,h]=region;fragments(x,.151,z,r,d,n,h);
  }
  for(let i=0;i<23;i++){
    const x=rand(6.883,23.1),z=rand(-19.082,-4.823);
    box(x,.168,z,rand(.24,1.448),rand(.024,.068),rand(.032,.174),pick([0x765030,0x523221,0x68472a]),TIMBER,rand(0,TAU),rand(-.068,.062),rand(-.068,.062));
  }
  fragments(21.922,.153,-18.795,2.621,1.819,72,.72,'leaf');
  fragments(7.551,.153,-12.163,1.792,1.397,63,.731,'leaf');
  for(let i=0;i<19;i++){
    const x=rand(8.63,22.67),z=rand(-13.784,-10.373);
    box(x,.157,z,rand(.109,.251),.003,rand(.144,.302),pick([0xad976e,0x847055,0x867056]),PAPER,rand(0,TAU),rand(-.046,.049),rand(-.057,.05));
  }
}

// Water standing under the open roof has lifted the end planks. The
// dark, serrated earth edge is lower than a shoe; the exit keeps its width.
function wetAtrium(api){
  const {face,beam,shadow,software}=api;
  for(const s of [-1,1]){
    const x=-13.114+s*2.319, z=-31.245;
    const rx=s>0?1.641:1.482, rz=1.782;
    const boundary=(a,k)=>{
      const r=1+.094*Math.sin(a*7+s)+.078*Math.sin(a*13+.438);
      return [x+rx*r*k*Math.cos(a),.143+(1-k)*.039,Math.max(-32.882,z+rz*r*k*Math.sin(a))];
    };
    const middle=boundary(0,0),n=software?19:37;
    const palette=[0x3e4521,0x444128,0x674e2d,0x414921,0x49442b];
    for(let i=0;i<n;i++){
      const a=TAU*i/n,b=TAU*(i+1)/n;
      const p=boundary(a,1),q=boundary(b,1),u=boundary(a,.716),v=boundary(b,.716);
      face(v,u,middle,null,0x38341d,GRIT);
      face(p,u,v,q,palette[i%5],MOSS);
      if(!software&&i%3){
        const off=k=>add(p,[.037*Math.sin(k*4.),.023+.019*k,.034*Math.cos(k*1.3)]);
        face(p,off(1),off(2),null,0x77832e,MOSS);
        face(p,off(2),off(3),null,0x5d622d,MOSS);
      }
    }
    shadow(x,.189,z,rx*.97,rz*1.09,.711);
    // Skewed edges and a snapped tongue at the seam.
    for(let j=0;j<4;j++){
      const u=-13.079+s*(1.281+.19*Math.cos(j*2.131+s)),v=-32.758+j*.848;
      const finish=[u+s*.301,.208+.019*Math.cos(j),v+.707];
      beam([u,.132,v],finish,.111,.044,j===2?0x775930:0x544327);
      const short=add(finish,[-.115*s,.008,-.207]);
      beam(short,add(finish,[.147*s,.047,.046]),.038,.029,0x825c37);
    }
  }
}

// Service passage, away from the principal alley. Sloping louvers sit in
// bevelled steel surrounds; the old downpipe returns to the masonry base.
function serviceCourt(api,W,N){
  const {face,box,rod,beam,software}=api;
  for(const [w,u,y,width] of [[W,-22.67,1.076,.838],[W,-30.572,1.196,.966],[N,-6.113,1.112,1.253]]){
    const P=(x,h,d)=>w.P(u+x,y+h,-.21-d);
    const half=width*.5,ht=.236;
    // Keep an apparent depth behind the slats, even on the compact renderer.
    const quad=(a,b,c,d,tint,m=METAL)=>{
      if(w===W)face(a,b,c,d,tint,m);else face(d,c,b,a,tint,m);
    };
    const rim=[[-half,-ht],[half,-ht],[half,ht],[-half,ht]];
    quad(...rim.map(([x,h])=>P(x,h,.007)),0x211c18);
    for(let i=0;i<4;i++){
      const a=rim[i],b=rim[(i+1)%4];
      const edge=([x,h],inset,depth)=>P(x-Math.sign(x)*inset,h-Math.sign(h)*inset,depth);
      quad(edge(a,0,.002),edge(b,0,.002),edge(b,.028,.052),edge(a,.028,.052),0x6a4833);
      quad(edge(a,.028,.052),edge(b,.028,.052),edge(b,.063,.052),edge(a,.063,.052),0x80654c);
      if(!software){
        quad(edge(a,.063,.052),edge(b,.063,.052),edge(b,.063,.008),edge(a,.063,.008),0x433226);
        rod(edge(a,.049,.049),edge(a,.049,.06),.011,.009,0x48392c,METAL,6);
      }
    }
    const l=.058-half,r=-l;
    for(let j=0;j<6;j++){
      const v=-.138+j*.056;
      const bent=(u===-22.67&&j===3)||(u===-6.113&&j===1);
      const h=bent?.016:.033;
      quad(P(l,v-h,.055),P(r,v-.032,.05),P(r,v+.026,.016),P(l,v+.026,.02),j===1?0x49392e:0x5d5547);
      if(!software)quad(P(l,v-h-.007,.053),P(r,v-.039,.049),P(r,v-.032,.05),P(l,v-h,.055),0x805337);
    }
    w.rect(u-half-.076,u+half+.076,y+.23,y+.326,.151,0x847361,STONE,-.244);
    if(!software)w.rect(u-half-.094,u+half+.094,y+.322,y+.357,.201,0xa08c71,STONE,-.236);
  }
  for(const [a,b] of [[-18.581,-16.611],[-8.191,-4.417]]){
    N.rect(a,b,.099,.411,.19,0x776b56,MASON,-.214);
    N.rect(a-.017,b+.017,4.594,4.799,.177,0x948266,STONE,-.196);
    if(!software){
      N.rect(a-.016,b+.016,.401,.497,.236,0x81735d,STONE,-.205);
      N.rect(a-.047,b+.047,4.752,4.848,.209,0x615548,METAL,-.212);
    }
  }
  const gutter=(y,r=.076)=>[-19-r,y,-28.119];
  rod(gutter(.622),gutter(4.761),.054,.058,0x5b4739,METAL,9,false);
  for(const y of [.757,2.104,3.876]){
    rod(gutter(y-.037),gutter(y+.037),.067,.064,0x675a49,METAL,8,false);
    if(!software)box(-19.032,y,-28.119,.067,.094,.218,0x5b4b42,METAL);
  }
  rod(gutter(.721),gutter(.538,.112),.058,.061,0x4c4237,METAL,8,false);
  if(!software){
    rod(gutter(.538,.112),gutter(.544,.112),.057,.059,0x1e1b19,PLAIN,9);
    for(const z of [-28.462,-27.764]){
      box(-19.022,.543,z,.121,.055,.483,0x948262,STONE);
    }
  }

  // A dented service cabinet with a bent conduit, tucked against the wall.
  box(-19.048,1.63,-25.155,.117,.591,.438,0x57524a,METAL);
  box(-19.104,1.622,-25.155,.026,.55,.402,0x59645b,METAL);
  box(-19.1285,1.602,-25.003,.042,.093,.028,0x3f3932,METAL);
  const a=[-19.062,1.91,-25.173],b=[-19.062,3.445,-25.173],c=[-19.062,3.713,-25.476],d=[-19.062,3.713,-28.122];
  for(const [p,q] of [[a,b],[b,c],[c,d]])rod(p,q,.021,.021,0x5a4735,METAL,7,false);
  if(!software){
    for(const y of [2.242,3.221])box(-19.046,y,-25.173,.093,.049,.129,0x5a4438,METAL);
    for(const z of [-25.685,-27.372])box(-19.047,3.713,z,.094,.112,.049,0x574439,METAL);
    box(-19.062,1.929,-25.155,.164,.029,.497,0x645346,METAL);
    for(const y of [1.451,1.78])rod([-19.113,y-.052,-25.352],[-19.113,y+.052,-25.352],.015,.016,0x4d3827,METAL,7);
    for(let i=0;i<4;i++){
      const y=1.392+i*.027;
      beam([-19.12,y,-25.304],[-19.12,y,-25.031],.009,.013,0x322c25,METAL);
    }
    for(const y of [1.374,1.86])for(const z of [-25.327,-24.981]){
      rod([-19.113,y,z],[-19.123,y,z],.007,.009,0x67452b,METAL,6);
    }
  }
}

function abandonedShell(api){
  const {layer,box,rod,beam,face,block,shadow,halo,shaft,rand,ivy,grass,prism,cloth,strand,pick}=api;
  layer('House · collapsed ground floor');
  // South entrance from the alley, east entrance from the crossing, a two-stage
  // northern breach into the park. The exposed atrium has no opaque back wall.
  // Allow for the thin frame, the switch box on the other side of the
  // wall, and the corner of the near plane at a 104 degree photo FOV.
  block(-19.032,-18.497,-33,-19);
  block(-19,-14.8,-19.42,-19);
  block(-11.2,-4,-19.42,-19);
  block(-4.42,-3.93,-22,-19);block(-4.42,-3.93,-33,-26);
  block(-19,-16.6,-33,-32.58);block(-8.2,-4,-33,-32.58);
  block(-18.65,-14.61,-29.4,-28.97);
  block(-11.62,-4.38,-29.52,-28.844);
  box(-11.5,.057,-26.003,14.956,.166,13.954,0x554634,PLANKS);
  box(-4.063,.052,-24,.197,.143,3.996,0x736350,STONE);
  box(-13,.05,-19.047,3.57,.14,.208,0x726651,GRIT);
  wetAtrium(api);
  // A short tiled vestibule has lost its last three tiles.
  box(-13.04,.146,-20.47,3.546,.012,2.911,0x806854,TILE);
  box(-11.5,.046,-32.981,14.9,.096,.214,0x554d42,GRIT);
  const old=0x9c8972,brick=0xa98b6f,cream=0xbaac94;
  const wall=(end,depth)=>wallKit(api,end,depth);
  const W=wall(true,-18.79),E=wall(true,-4.21),N=wall(false,-32.79),S=wall(false,-19.21);
  const A=wall(false,-29.19);
  W.rect(-33,-19,0,4.76,.42,brick,BRICK);
  S.rect(-18.58,-14.8,0,4.76,.42,brick,BRICK);
  S.rect(-11.2,-4.42,0,4.76,.42,brick,BRICK);
  S.rect(-14.8,-11.2,3.82,4.76,.42,brick,BRICK);
  E.rect(-33,-26,0,4.76,.42,brick,BRICK);
  E.rect(-22,-19,0,4.76,.42,brick,BRICK);
  E.rect(-26,-22,3.52,4.76,.42,brick,BRICK);
  N.rect(-18.58,-16.6,0,4.76,.42,0x877661,BRICK);
  N.rect(-8.2,-4.42,0,4.76,.42,0x83745a,BRICK);
  serviceCourt(api,W,N);
  // Deep, plaster-lined returns. The split between masonry and wallpaper is
  // modeled as a thin inner skin so the street facade reads as damp brick.
  for(const [w,side,lo,hi] of [[W,1,-32.55,-19.43],[E,-1,-32.55,-26],[E,-1,-22,-19.43],[S,-1,-18.58,-14.8],[S,-1,-11.2,-4.42]]){
    w.rect(lo+.013,hi-.013,.135,4.699,.062,old,LIME,.215*side);
    const lap=w===S?.012:0;
    w.rect(lo,hi,.156-lap,.318+lap,.156,TRIM,TIMBER,.239*side);
    w.rect(lo,hi,4.114-lap,4.224+lap,.12,0x695541,TIMBER,.249*side);
    w.rect(lo,hi,4.482-lap,4.789+lap,.219,0x635043,TIMBER,.252*side);
    w.rect(lo,hi,.126,.532,.524,0x8c7c6a,MASON,-.085*side);
  }
  S.rect(-14.976,-11.056,3.69,3.917,.725,0x6c573e,TIMBER);
  E.rect(-26.201,-21.789,3.43,3.684,.783,0x736047,TIMBER);
  for(const x of [-14.905,-11.095]){
    box(x,1.958,-19.197,.186,3.736,.553,0x68513b);
    box(x,.49,-19.197,.329,.722,.731,0x867966,STONE);
  }
  for(const z of [-26.1,-21.9]){
    box(-4.193,1.819,z,.514,3.597,.186,0x665238);
    box(-4.1,.5,z,.621,.768,.359,0x897563,STONE);
  }
  for(let i=0;i<8;i++){
    box(-15.053-i*.181,1.756,-19.602,.171,3.16,.116,0x564633,TIMBER,0,0,rand(-.004,.003));
  }
  for(const h of [.462,1.6,3.047])box(-15.702,h,-19.691,1.44,.162,.065,0x614d39);
  block(-16.52,-14.863,-19.772,-19.426);
  // Source-facing sightline: actual missing plaster, an irregular overhead lip,
  // then two differently damaged three-by-four wood sash frames to its right.
  A.rect(-18.58,-14.72,0,4.74,.424,old,DAMP);
  A.rect(-11.62,-10.55,0,4.74,.424,old,DAMP);
  A.rect(-8.25,-7.3,0,4.74,.424,old,DAMP);
  A.rect(-5,-4.42,0,4.74,.424,old,DAMP);
  // The missing roof exposes the brick backing of the inner partition.
  const exposed=(a,b,h,H)=>A.sheet([a,h],[a,H],[b,H],[b,h],0x91755a,BRICK,-.225);
  for(const [a,b] of [[-18.58,-14.72],[-11.62,-10.55],[-8.25,-7.3],[-5,-4.42]])exposed(a,b,.14,4.73);
  for(const [which,u] of SASH_CENTRES.entries()){
    const a=u-SASH_WIDTH*.5,b=u+SASH_WIDTH*.5,low=SASH_SILL,high=low+SASH_HEIGHT;
    exposed(a,b,.14,low); exposed(a,b,high,4.74);
    A.rect(a,b,0,low,.424,old,DAMP);
    A.rect(a,b,high,4.74,.424,old,DAMP);
    A.rect(a-.17,b+.17,low-.126,low+.031,.834,0x7d613d,TIMBER);
    A.rect(a-.077,b+.077,high-.044,high+.11,.561,0x71583c,TIMBER);
    for(let i=0;i<=3;i++){
      const x=a+i*SASH_WIDTH/3,border=i===0||i===3;
      A.rect(x-(border?.059:.021),x+(border?.059:.021),low,high,border?.272:.136,0x5d4935,TIMBER);
    }
    for(let i=0;i<=4;i++){
      const h=low+i*SASH_HEIGHT/4;
      const weight=i===2?.049:.027;
      A.rect(a,b,h-weight,h+weight,i===2?.221:.137,0x5d4935,TIMBER);
    }
    for(let col=0;col<3;col++)for(let row=0;row<4;row++){
      const w=SASH_WIDTH/3,x=a+col*w,h=low+row*SASH_HEIGHT/4;
      const tint=pick([0xddbc83,0xd4b177,0xe5c68f,0xe7cfa3,0xe6ca96]);
      if(missingPane(which,row,col)){
        A.sheet([x,h],[x+w,h],[x+w-.21,h+.29],[x+.247,h+.179],tint,HAZE);
        A.sheet([x+w,h+.75],[x+w-.41,h+.75],[x+w,h+.337],null,tint,HAZE);
      }else A.sheet([x,h],[x+w,h],[x+w,h+.75],[x,h+.75],tint,HAZE);
    }
    halo([u,2.377,-28.908],[1,0,0],2.358,2.972,.063,.49);
    shaft([u,3.524,-28.967],[u-3.061,.177,-26.092],[1,0,0],1.143,1.706,.038,.49);
  }
  // Irregular plaster spall on the exposed return, the side the light
  // catches when looking across the room from behind the fallen wall.
  const spall=[[-11.657,.14],[-11.664,.559],[-11.717,.703],[-11.672,.936],
    [-11.741,1.035],[-11.668,1.241],[-11.661,1.699],[-11.732,1.805],
    [-11.714,2.021],[-11.778,2.097],[-11.741,2.314],[-11.871,2.597],
    [-11.781,2.611],[-11.743,2.91],[-11.767,3.126],[-11.879,3.318],
    [-11.773,3.432],[-12.047,3.873],[-12.208,4.142]];
  for(let i=1;i<spall.length;i++){
    const p=spall[i-1],q=spall[i];
    const end=(a,off)=>A.P(a[0],a[1],off);
    const depth=j=>.268+.071*Math.sin(j*2.731);
    const back=(a,j)=>A.P(a[0]+.03+.048*Math.cos(j*2.1),a[1],-.223);
    const inner=a=>A.P(-11.51,a[1],.197);
    face(end(p,depth(i-1)),end(q,depth(i)),inner(q),inner(p),0xb39873,DAMP);
    // Keep the outside edges and full thickness of the break. Most of the
    // exposed return is coursed brick, not a solid block of gray plaster.
    // The thin lime skin pulls back unevenly where individual courses failed.
    const middle=(a,j)=>{
      const skin=end(a,depth(j));
      const ripple=A.P(a[0]+.012+.043*Math.sin(j*3.121),a[1],.067*Math.cos(j*2.7));
      const peel=sub(ripple,skin);
      const leftBehind=j===3||j===11?.079:j===4||j===12?.033:0;
      const width=.047+.024*Math.cos(j*2.39)+.015*Math.sin(j*1.193)+leftBehind;
      return add(skin,mul(peel,Math.min(.6,width/len(peel))));
    };
    const p0=middle(p,i-1),q0=middle(q,i);
    face(back(p,i-1),back(q,i),q0,p0,0xb49274,BRICK);
    face(p0,q0,end(q,depth(i)),end(p,depth(i-1)),i%3?0xafa08b:0x998776,GRIT);
    face(back(p,i-1),back(q,i),A.P(-11.51,q[1],-.213),A.P(-11.51,p[1],-.213),0x926247,BRICK);
  }
  const lip=BREACH_LINTEL;
  for(let i=1;i<lip.length;i++){
    const a=lip[i-1],b=lip[i];
    A.wedge(a,b,[b[0],4.74],[a[0],4.74],0x8f806b,DAMP,-.247,.27);
    if(i%3!==0){
      const p=A.P(...a,.181),q=A.P(...b,.192);
      beam(p,q,rand(.238,.337),rand(.124,.278),pick([0x775c44,0x746044,0x8c7b65]),GRIT);
    }
  }
  for(const [v,h] of [[-14.63,2.226],[-14.569,2.751],[-14.38,3.262],[-14.267,3.561],[-11.625,3.542]]){
    box(v,h,-29.15,rand(.115,.313),rand(.231,.52),.481,0x81694e,GRIT,rand(-.099,.117),0,rand(-.26,.239));
  }
  beam([-14.718,3.207,-28.882],[-14.326,3.87,-28.787],.083,.081,0x815e44);
  beam([-14.428,3.779,-28.652],[-13.979,4.284,-28.936],.063,.057,0x8c6e4a);
  halo([-13.24,2.78,-29.59],[1,0,0],2.401,2.885,.403,.98);
  halo([-13.02,2.488,-32.87],[1,0,0],3.38,2.514,.335,.98);
  shaft([-12.834,3.987,-29.014],[-15.277,.177,-24.937],[1,0,0],1.23,2.064,.122,.94);
  shaft([-12.464,3.976,-28.821],[-11.852,.188,-26.842],[1,0,0],1.118,2.736,.155,.91);
  shaft([-13.645,3.814,-28.977],[-9.351,.227,-25.804],[.727,0,-.685],.739,1.823,.192,.86);
  shaft([-12.943,3.985,-28.885],[-10.982,.143,-26.223],[0,0,1],.881,1.982,.108,.96);
  halo([-4.48,2.873,-24.68],[0,0,1],3.856,3.133,.096,.87);

  // The fifth wall is a layered shell; the collapsed atrium remains open to the sky.
  box(-11.5,4.753,-24.156,14.94,.322,10.188,0x8f7455,LIME);
  box(-17.9595,4.733,-31.106,2.004,.298,3.744,0x85694d,LIME);
  box(-5.9325,4.732,-31.09,3.785,.331,3.762,0x85694d,LIME);
  // A broad unbroken patch of plaster behind the fan keeps the silhouette
  // legible both from the broken slab and from beside the sofa.
  for(const x of [-18.11,-15.215,-13.316,-6.782,-4.778])box(x,4.48,-24.284,.214,.276,10.07,0x5e4936);
  box(-11.488,4.467,-22.778,14.291,.264,.217,0x634936);
  box(-11.488,4.521,-28.874,14.291,.147,.162,0x624a37);
  for(let i=0;i<18;i++){
    const x=-16.034+i*.427,span=rand(.337,1.907);
    if(i>4&&i<11&&i%3===0)continue;
    box(x,4.635,-29.171-span*.5,.135,.179,span,0x6d503a,TIMBER,0,rand(-.107,.11),0);
    if(i%4===0)beam([x+.065,4.568,-29.586],[x+.432,3.971,-30.372],.065,.043,0x694e37);
  }
  for(const [x,z,r] of [[-15.317,-23.825,1.27],[-6.961,-24.831,.916],[-12.073,-21.935,.573]]){
    const n=14;
    const ring=[];
    for(let i=0;i<n;i++){
      const a=i*TAU/n,w=r*rand(.731,1.131);
      ring.push([x+Math.cos(a)*w,4.552+rand(-.014,.017),z+Math.sin(a)*w*.67]);
    }
    for(let i=0;i<n;i++){
      face([x,4.53,z],ring[i],ring[(i+1)%n],null,0x37291b,GRIT);
      if(i%3===0)beam(ring[i],[ring[i][0]+rand(-.056,.087),4.336,ring[i][2]+.115],.038,.052,0x795b43);
    }
    for(let i=-3;i<=3;i++)box(x+i*r*.202,4.496,z,.077,.034,r*(1.042-Math.abs(i)*.08),0x6d5034,TIMBER,rand(-.051,.051));
  }

  layer('House · abandoned brick upper storey');
  // Window pockets are shallow recesses in the inaccessible storey, not portals.
  function elevation(w,start,end,sign,num,bottom=4.867,top=9.16){
    w.rect(start,end,bottom,top,.407,brick,BRICK);
    for(const [h,t,d,m,c] of [[bottom,.27,.603,STONE,0xa18b69],[bottom+.174,.103,.656,STONE,0xb19d7f],[top-.393,.132,.512,STONE,0x8f7a62],[top-.05,.295,.683,STONE,0x79624b],[top+.109,.099,.746,METAL,0x6d665d]]){
      const cap=d*.118, rise=w===S||w===A?.012:0;
      w.rect(start-cap,end+cap,h-t*.5+rise,h+t*.5+rise,d,c,m,.032*sign);
    }
    const span=(end-start)/num;
    for(let j=0;j<num;j++){
      const x=start+(j+.5)*span,wide=Math.min(.94,.322*span);
      const a=x-wide,b=x+wide,y=bottom+.795,H=y+2.344;
      w.rect(a-.105,b+.105,y-.052,H+.104,.112,0x493e32,TIMBER,.22*sign);
      w.rect(a-.207,b+.207,y-.199,y+.027,.42,0x9f907c,STONE,.249*sign);
      w.rect(a-.177,b+.177,H+.032,H+.23,.282,0xa9977b,STONE,.228*sign);
      w.rect(x-.098,x+.098,H+.016,H+.302,.291,0xc0ad8e,STONE,.251*sign);
      for(const k of [-1,1]){
        const mid=x+k*wide*.5;
        const tint=pick([0x505751,0x736c5c,0x596165,0x4e524b,0x333632]);
        const lo=mid-wide*.444,hi=mid+wide*.444;
        // The frame hides all but the outward face of the upper glass.
        if(api.software)w.sheet([lo,y+.082],[hi,y+.082],[hi,H-.064],[lo,H-.064],tint,DUSK,.304*sign);
        else w.rect(lo,hi,y+.082,H-.064,.026,tint,DUSK,.291*sign);
      }
      for(const t of [a,x,b])w.rect(t-.046,t+.046,y,H,.119,0x70634f,TIMBER,.279*sign);
      w.rect(a,b,y+1.12,y+1.244,.094,0x786952,TIMBER,.296*sign);
      if(rand()<.32){
        const edgeA=w.P(a,y+.219,.363*sign), edgeB=w.P(b,H-.392,.364*sign);
        beam(edgeA,edgeB,.06,.142,0x66513b);
        beam(w.P(a,y+.573,.433*sign),w.P(b,y+.309,.42*sign),.09,.155,0x856648);
      }
    }
  }
  elevation(S,-19,-4,1,5);
  elevation(E,-29.401,-19.42,1,3);
  elevation(W,-29.415,-19.42,-1,3);
  elevation(A,-18.58,-4.42,-1,5);
  box(-11.5,9.087,-24.27,14.889,.149,10.282,0x51483a,GRIT);
  for(let i=0;i<3;i++){
    box(-17.78+i*.817,9.548,-24.714,.721,.925,.779,0x75604e,BRICK);
    box(-17.78+i*.817,10.077,-24.714,.857,.159,.84,0x66564a,STONE);
  }
  for(let i=0;i<3;i++){
    const z=-30.216+i*.854;
    box(-4.2-i*.023,5.251-i*.204,z,.395,1.375-i*.337,.916,0x887057,BRICK);
  }
  for(const [x,z] of [[-18.2,-18.858],[-5.159,-18.809],[-3.847,-27.918]]){
    rod([x,.196,z],[x,8.885,z],.081,.083,0x584639,METAL,8);
    block(x-.102,x+.102,z-.102,z+.102);
    for(let i=0;i<5;i++)box(x,1.49+i*1.633,z,.2,.052,.203,0x574b3e,METAL);
  }
  // Bent rain hood with exposed braces above the alley.
  for(const x of [-14.934,-11.067]){
    beam([x,3.892,-18.89],[x,3.47,-17.869],.094,.088,METAL_DARK,METAL);
    beam([x,2.929,-18.933],[x,3.494,-17.941],.062,.062,METAL_DARK,METAL);
  }
  for(let i=0;i<21;i++){
    if(i===5||i===6||i===18)continue;
    const x=-15.084+i*.207;
    const l=rand(.923,1.202);
    box(x,3.722,-18.94+l*.462,.211,.045,l,0x695847,METAL,rand(-.023,.024),.337+rand(-.05,.05));
  }
  strand([-17.176,8.81,-18.758],[-11.691,5.356,-18.748],14,.951,.015);
  strand([-11.691,5.356,-18.748],[-5.144,8.473,-18.711],14,1.112,.014);

  ivy(-18.018,8.762,-18.869,0,1,1.462,7.991,.829,.773);
  ivy(-7.297,8.662,-18.844,0,1,3.46,4.553,.87);
  ivy(-3.817,8.333,-27.452,1,0,2.655,7.838,1.04);
  ivy(-3.743,6.11,-20.605,1,0,2.378,5.789,1);
  ivy(-15.357,8.959,-29.544,0,-1,3.942,5.32,1);
  ivy(-8.26,8.877,-29.557,0,-1,4.922,4.72,.87);
  ivy(-14.927,4.486,-28.835,0,1,1.355,3.766,.97);
  ivy(-13.46,4.479,-28.849,0,1,2.761,.971,.94);
  ivy(-11.397,4.532,-28.825,0,1,.985,3.356,1.38);
  ivy(-10.767,4.156,-28.754,0,1,.636,2.694,.85);
  ivy(-8.092,4.509,-28.864,0,1,.776,1.421,.75);
  ivy(-18.477,4.593,-31.825,1,0,2.665,4.472,1);
  ivy(-15.842,8.636,-18.873,0,1,1.249,4.678,.816,.894);
  ivy(-16.556,8.987,-18.714,0,1,.721,5.408,.973,.711);
  ivy(-17.007,5.047,-18.67,0,1,.623,3.482,1.033,.842);
  ivy(-4.509,4.64,-26.733,-1,0,1.47,3.96,.993,.585);
  ivy(-4.478,4.688,-24.452,-1,0,3.45,1.687,.951,.648);
  ivy(-4.531,4.556,-21.746,-1,0,.692,2.246,1,.567);
  grass(-15.724,-28.538,2.727,1.477,.641,.9);
  grass(-11.282,-28.418,1.319,1.266,.493,.79);
  grass(-14.601,-30.149,1.321,1.183,.519,.93);
  grass(-8.193,-31.267,3.689,2.266,.833,1.24);
  grass(-16.515,-31.893,3.274,2.013,.762,1.2);
  grass(-12.046,-32.483,6.599,1.115,.342,.68);
  grass(-5.251,-26.709,1.564,1.917,.497,.83);
  grass(-5.811,-19.848,1.354,.711,.382,.754);
  grass(-17.449,-18.447,2.329,.915,.569,.941,.033);
  // Taller green shoulders behind the aperture: a clear gap between them
  // leads to the park. The old vine has rooted in the edge of the parlour.
  api.bush(-11.619,-31.509,.966,1.403,1.04);
  api.bush(-11.286,-32.065,.884,1.971,.951);
  api.bush(-11.667,-30.446,.697,.854,1.12);
  api.bush(-14.681,-31.305,.965,1.51,.97);
  api.bush(-15.409,-30.029,.997,1.623,.96);
  api.bush(-11.213,-28.511,.413,.665,1.07);
  api.bush(-4.986,-26.886,.437,.75,.91);
  grass(-11.297,-31.367,1.826,2.658,.476,.811);
  grass(-14.703,-30.784,1.803,3.396,.289,.717);
}


// An enamel bowl set into four pieces of stone. The basin is genuinely
// recessed: its rim, drain, stains and rear tap can all be seen from above.
function kitchenette(api){
  const {software,box,rod,beam,face,block,shadow}=api;
  const x=-8.267,z=-20.115;
  box(-7.693,.533,-20.063,4.096,.755,.802,0x63533f);
  for(const zc of [-20.429,-19.715])box(-7.693,.965,zc,4.063,.116,.067,0x53432f);
  for(const xc of [-9.708,-5.684])box(xc,.965,-20.063,.075,.117,.764,0x54412b);
  const slab=(a,b,c,d)=>box((a+b)*.5,1.088,(c+d)*.5,b-a,.14,d-c,0x988b6e,STONE);
  const front=-20.5055,back=-19.6425;
  slab(-9.7775,x-.49,front,back);slab(x+.49,-5.6165,front,back);
  slab(x-.49,x+.49,front,z-.274);slab(x-.49,x+.49,z+.274,back);
  for(let i=0;i<5;i++){
    const u=-9.282+i*.797;
    box(u,.624,-20.503,.733,.806,.079,0x736047);
    box(u,.584,-20.548,.53,.626,.027,0x64503c);
    box(u,.939,-20.58,.207,.04,.031,0x9f8052,BRASS);
    if(!software){
      for(const sign of [-1,1]){
        box(u+sign*.083,.939,-20.554,.027,.039,.037,0x806747,BRASS);
        box(u+sign*.268,.584,-20.558,.032,.635,.019,0x83684b);
      }
    }
  }
  block(-9.803,-5.603,-20.598,-19.456,false);
  shadow(-7.736,.149,-20.128,2.783,1.187,.92);
  for(const h of [1.737,2.291,2.874])box(-7.628,h,-19.781,3.733,.076,.476,0x715235);
  for(const u of [-9.461,-8.179,-6.997,-5.77])box(u,2.272,-19.686,.086,1.513,.358,TRIM);
  const steps=software?1:3;
  function ring(u,v,r,y){
    const points=[];
    for(let i=0;i<4;i++)for(let j=0;j<=steps;j++){
      const a=(i+j/steps)*PI*.5;
      points.push([x+(i===0||i===3?u-r:r-u)+Math.cos(a)*r,y,z+(i<2?v-r:r-v)+Math.sin(a)*r]);
    }
    return points;
  }
  function strip(outer,inner,c,m=SMEAR){
    for(let i=0;i<outer.length;i++){
      const j=(i+1)%outer.length;
      face(outer[i],inner[i],inner[j],outer[j],c,m);
    }
    return inner;
  }
  const porcelain=0xb3b4a1;
  let p=ring(.537,.314,.043,1.158);
  p=strip(p,ring(.533,.312,.046,1.174),0x6a6951,METAL);
  p=strip(p,ring(.475,.261,.063,1.176),0xc0c1a8);
  p=strip(p,ring(.461,.248,.075,1.159),porcelain);
  if(!software)p=strip(p,ring(.456,.242,.077,1.143),0x888d7e);
  p=strip(p,ring(.415,.195,.093,.979),0x989d8e);
  if(!software)p=strip(p,ring(.397,.177,.104,.958),0x736345);
  p=strip(p,ring(.376,.157,.109,.951),0x7d826e);
  for(let i=0;i<p.length;i++)face(p[i],p[(i+1)%p.length],[x,.941,z],null,0x787462,SMEAR);
  rod([x,.94,z],[x,.946,z],.057,.05,0x463c2b,METAL,10);
  rod([x,.946,z],[x,.95,z],.042,.039,0x7e7460,BRASS,8);
  if(!software){
    for(let i=0;i<5;i++){
      const angle=i*TAU/5,dx=.022*Math.sin(angle),dz=.022*Math.cos(angle);
      rod([x+dx,.949,z+dz],[x+dx,.951,z+dz],.007,.007,0x28251c,METAL,5);
    }
    for(const [u,w,k] of [[-.19,.011,.64],[-.173,.006,.93],[-.036,.022,.78],[.226,.009,.38]]){
      const q=(v,t)=>[x+v,1.143-.164*t,z+.241-.047*t];
      face(q(u-w,0),q(u+w,0),q(u+w*.16,k),q(u-w*.27,k),0x855536,SMEAR);
    }
    for(let i=0;i<7;i++){
      const u=x-.21+.045*Math.sin(i*1.36),v=z+.042*Math.cos(i*2.35);
      face([u-.032,.951,v-.008],[u,.964,v-.016],[u+.04,.956,v+.013],[u,.954,v+.009],
           i%2?0x624125:0x5c5629,MOSS);
    }
  }
  // Bent gooseneck. There is a little daylight between the spout and
  // the enamel, even at the shallow angle of the seated camera.
  const base=-19.732;
  const stem=(a,b,r=.024,c=0x8c7c5c)=>rod(a,b,r,r,c,BRASS,7,false);
  rod([x,1.158,base],[x,1.205,base],.064,.043,0x795b39,BRASS,9);
  stem([x,1.199,base],[x,1.364,base],.028);
  let prev=[x,1.364,base];
  for(let i=1,n=software?4:9;i<=n;i++){
    const a=PI*i/n,next=[x,1.364+Math.sin(a)*.156,base+(Math.cos(a)-1)*.172];
    stem(prev,next);prev=next;
  }
  rod(add(prev,[0,-.045,0]),prev,.032,.028,0x706041,BRASS,8);
  for(const sign of [-1,1]){
    const u=x+sign*.201;
    rod([u,1.158,base],[u,1.19,base],.054,.031,0x84714a,BRASS,7);
    stem([u,1.19,base],[u,1.244,base],.018);
    const color=sign===1?0x936a45:0x757464;
    beam([u-.059,1.251,base],[u+.059,1.251,base],.024,.027,color,BRASS);
    if(!software){
      beam([u,1.251,base-.052],[u,1.251,base+.052],.024,.025,color,BRASS);
      rod([u,1.249,base],[u,1.267,base],.018,.018,porcelain,SMEAR,8);
    }
  }
}

// An unfinished tea setting. The lids, milk-blue enamel and dark inner rim
// read as separate materials, even without the optional atmosphere pass.
function teaThings(api){
  const {software,face,rod,box,beam,shadow,rand,pick}=api;
  // Spin a profile; the colour and material describe the band ending at
  // each point. A zero radius closes only the visible side of the vessel.
  function turned(x,y,z,profile,n=software?6:9,smooth=0){
    // Interpolate the profile normals over the enamelled portion only.
    // The seams at the lid, handle and rolled metal rim remain crisp.
    const slope=[];
    for(let j=0;j<=smooth;j++){
      const a=profile[Math.max(0,j-1)],b=profile[Math.min(smooth||1,j+1)];
      slope.push(unit([b[1]-a[1],a[0]-b[0],0]));
    }
    const at=(angle,j)=>{
      const [r,h]=profile[j],c=Math.cos(angle),s=Math.sin(angle);
      const p=[x+c*r,y+h,z+s*r];
      if(j<=smooth&&smooth){
        const [u,v]=slope[j];
        p.normal=[u*c,v,u*s];
      }
      return p;
    };
    for(let i=0;i<n;i++){
      const a=i*TAU/n,b=(i+1)*TAU/n;
      let p=at(a,0),q=at(b,0);
      for(let j=1;j<profile.length;j++){
        const next=profile[j],l=at(a,j),r=at(b,j);
        if(next[0])face(p,l,r,q,next[2],next[3]??SMEAR);
        else face(p,l,q,null,next[2],next[3]??SMEAR);
        p=l;q=r;
      }
    }
  }
  // Twenty-one fixed slots keep the tins out of the uprights and one
  // another. Gaps leave a few bleached silhouettes on the old wood.
  const positions=[
    -9.263,-9.084,-8.906,-8.653,-8.463,-7.943,-7.763,-7.576,-7.362,-6.406,-6.197,-6.013,
    -9.271,-9.083,-8.906,-7.987,-7.802,-7.598,-6.238,-9.502,-9.284
  ];
  for(let i=0;i<positions.length;i++){
    const x=positions[i]+rand(-.009,.009),y=i<12?2.329:i<19?1.775:1.158;
    const angle=rand(-.52,.62),z=rand(-19.9,-19.784)+(i>=19?-.235:0);
    const r=rand(.05,.074),h=rand(.112,.215);
    const color=pick([0x79502c,0x516047,0x767657,0x8d6850,0x4e6766]);
    const glass=i===3||i===4||i===7||i===11||i===15;
    if(glass){
      turned(x,y,z,[[r,.001],[r,.186,color],[r*.452,.238,color],
        [r*.43,.317,0x475442],[r*.492,.339,0x765d38,TIMBER],[0,.339,0x6a5132,TIMBER]]);
    }else if(software){
      turned(x,y,z,[[r,.001],[r,h,color],[r,h+.019,0x73684e,METAL],[0,h+.019,0x615841,METAL]]);
    }else{
      turned(x,y,z,[[r*.931,.001],[r,.022,0x6e5f49,METAL],[r,h-.01,color],
        [r*1.033,h+.004,0x8d7a55,METAL],[r,h+.021,0x5c533d,METAL],[0,h+.021,0x75654e,METAL]]);
    }
    if(!software){
      shadow(x,y+.002,z,r*1.44,r*1.425,.62);
      if(i%3!==1){
        // A torn fragment of a paper label on the sun-facing side.
        const panel=(u,v,w=1.018)=>[x+Math.sin(angle+u)*r*w,y+v*(glass?.2:h),z-Math.cos(angle+u)*r*w];
        for(let j=0;j<3;j++){
          const a=j*.45-.675,b=a+.45;
          face(panel(a,.224),panel(a,.706-.036*a),panel(b,.706-.036*b),panel(b,.224),
               i%4?0xb09662:0x8e653d,PAPER);
          const ink=(v,d)=>face(panel(a,v,1.052),panel(a,v+d,1.052),panel(b,v+d,1.052),
                               panel(b,v,1.052),0x6a4830,PAPER);
          ink(.553,.028);
          if(j===1)ink(.337,.071);
        }
      }
    }
  }
  const sea=0x5b7976,trim=0x334c4a,cream=0xddd0a3;
  const x=-7.193,y=1.179,z=-20.183;
  box(x,1.168,z,.444,.021,.401,0x684930,TIMBER,.116);
  turned(x,y,z,[
    [.101,0],[.14,.026,0x383731,METAL],[.159,.066,trim],
    [.155,.154,sea],[.126,.196,sea],[.086,.222,sea],
    [.093,.229,trim,METAL],[.075,.242,0x7d8f81],[.036,.253,sea],
    [.021,.261,trim,METAL],[.03,.281,0x422a1b,TIMBER],[0,.282,0x4d3023,TIMBER]
  ],software?7:18,5);
  let prev=[x+.138,y+.164,z];
  const steps=software?5:12;
  for(let i=1;i<=steps;i++){
    const t=i/steps,a=t*PI;
    const next=[x+.138*Math.cos(a),y+.164+.26*Math.sin(a),z+.033*Math.sin(a)];
    const grip=(i-.5)/steps>.33&&(i-.5)/steps<.67;
    const w=grip?.019:.008;
    rod(prev,next,w,w,grip?0x463123:0x836142,grip?TIMBER:BRASS,6,false);
    prev=next;
  }
  const spot=[x+.257,y+.217,z-.036];
  rod([x+.112,y+.087,z],add(spot,[-.021,-.078,0]),.054,.031,sea,SMEAR,8,false);
  rod(add(spot,[-.023,-.082,0]),spot,.031,.027,sea,SMEAR,8,false);
  rod(spot,add(spot,[.002,.009,0]),.031,.029,trim,METAL,8);
  rod(add(spot,[.002,.009,0]),add(spot,[.002,.01,0]),.023,.022,0x241d19,PLAIN,8);
  function cup(u,v,w,tint){
    const c=1.158;
    turned(u,c,v,[
      [.049,.002],[.078,.047,tint],[.081,.136,tint],
      [.083,.143,trim],[.071,.143,cream],[.067,.042,0x8c7856],
      [0,.038,0x3e2d21]
    ],software?6:13,2);
    const arc=a=>[u+w*(.069+.059*Math.sin(a)),c+.082+.047*Math.cos(a),v];
    let last=arc(0);
    for(let j=1,n=software?3:6;j<=n;j++){
      const p=arc(j*PI/n);
      rod(last,p,.011,.011,tint,SMEAR,5,false);last=p;
    }
    if(!software)shadow(u,c+.002,v,.107,.099,.688);
  }
  cup(-6.679,-20.218,1,0xaca582);cup(-6.234,-19.963,-1,0x617675);
  if(!software){
    shadow(x,1.16,z,.326,.298,.49);
    shadow(x,y+.001,z,.178,.169,.84);
    // A teaspoon is still lying between the two cups.
    rod([-6.52,1.166,-20.31],[-6.306,1.167,-20.19],.008,.01,0xa7834f,BRASS,6);
    rod([-6.31,1.161,-20.19],[-6.292,1.171,-20.183],.021,.031,0x8a744d,BRASS,8);
  }
  // Torn towel draped over the drawer pull, with set-in woven stripes.
  const end=(t,v)=>{
    const a=TAU*(t*2.7+.05*v);
    const p=[-6.089+(t-.5)*(.18+.093*v),.96-v*(.422+.033*Math.sin(t*7.1)),
      -20.608-.021*Math.sin(a)-.009*Math.sin(a*2.02)];
    p.fabricUv=[t*.5,v];
    return p;
  };
  const n=software?8:16;
  for(let i=0;i<n;i++){
    const a=i/n,b=(i+1)/n;
    for(const [u,v,c] of [[0,.82,0xaaa18a],[.82,.886,0x524336],[.886,1,0x938569]]){
      face(end(a,u),end(a,v),end(b,v),end(b,u),c,FABRIC);
    }
  }
}

// A tendril has passed through the broken lower pane and branched across the
// sash. These small, creased leaves stay readable edge-on, unlike billboards.
function sashVine(api){
  const {face,software}=api;
  const green=[0x566827,0x82913d,0x69762f,0x6d7f44,0x4b622e,0x887b34];
  const stem=[[-10.617,.964],[-10.421,1.208],[-10.443,1.375],[-10.255,1.569],
    [-10.411,1.812],[-10.438,2.038],[-10.312,2.194],[-10.296,2.379],
    [-10.101,2.502],[-10.042,2.726],[-9.827,2.941],[-9.752,3.075]];
  let count=0;
  const roots=new Map();
  function branch(points,phase){
    let last;
    for(let i=0;i<points.length;i++){
      const n=count++, wobble=Math.sin(n*2.328), turn=Math.cos(n*4.302);
      const [x,y]=points[i],p=roots.get(points[i])||[x,y,-28.919+phase+.034*wobble];
      if(!phase)roots.set(points[i],p);
      if(i){
        const off=mul(unit([p[1]-last[1],last[0]-p[0],.014]),.007);
        face(sub(last,off),add(last,off),add(p,off),sub(p,off),0x644d24,MOSS);
      }
      last=p;
      if(!i)continue;
      for(const s of [-1,1]){
        if(software&&s===1&&i%2===0)continue;
        if(s<0&&i%4===0)continue;
        const tip=i===points.length-1, r=(tip?.139:.174)+wobble*.057;
        const u=[s*r*(.85+.149*turn),r*(tip?.65:.92*turn-.18),.026*s];
        const v=mul(unit([-u[1],u[0],r*wobble]),r*.31);
        const t=add(p,u),m=add(p,mul(u,.448)),c=green[(n+(s<0?2:0))%green.length];
        const h=add(m,[0,.004,.029]);
        for(const side of [-1,1]){
          const shoulder=add(m,mul(v,side));
          if(software)face(p,shoulder,t,null,c,MOSS,side>0?1.13:.79);
          else{
            const heel=add(add(p,mul(u,.122)),mul(v,side*.777));
            face(p,heel,shoulder,h,c,MOSS,side>0?1.12:.758);
            face(h,shoulder,t,null,c,MOSS,side>0?.896:1.04);
          }
        }
      }
    }
  }
  branch(stem,0);
  branch([stem[3],[-10.136,1.534],[-9.982,1.626],[-9.847,1.854]],.021);
  branch([stem[6],[-10.111,2.179],[-9.988,2.267],[-9.791,2.259],[-9.688,2.403]],-.03);
  branch([stem[1],[-10.211,1.254],[-10.041,1.353],[-9.942,1.286]],-.013);
}

// A section of the ceiling has landed over a low masonry pier. Use one
// sloping coordinate frame for the supporting laths, cracked skin and wire:
// small fragments still touch the surface when viewed side-on or crouching.
function fallenCeiling(api){
  const {beam,box,face,rod,rand,pick,software}=api;
  const P=(u,v,h=0)=>[-16.887+u+.0365*v,.197+.1565*v+.012*u+h,-23.583-v];
  // Rubble and two thick cross-members keep the raised end off the floor.
  const brace=(a,b,v,t,w,d)=>beam(P(a,v,t),P(b,v,t),w,d,0x51402c);
  brace(.02,1.985,2.529,-.127,.151,.126);
  brace(.093,1.94,3.739,-.153,.219,.183);
  for(const [u,v,w,d,h,yaw,col,bottom=.136] of [
    [.484,3.514,.79,.825,.258,-.067,0x65533d],[1.271,3.572,.714,.911,.258,.066,0x655641],
    [.551,3.735,.723,.412,.17,.13,0x725336,.392],[1.31,3.778,.774,.443,.17,-.014,0x856548,.386],
    [1.681,3.279,.494,.567,.189,-.163,0x745741],[1.41,2.619,.697,.589,.197,.224,0x654a39],
    [.616,2.473,.568,.446,.14,-.132,0x75452d],[.782,2.752,.33,.741,.131,.255,0x7d6042],
    [.952,1.762,.839,.438,.104,-.185,0x774e34],[1.361,1.811,.573,.437,.131,.541,0x656546]
  ]){
    const p=P(u,v);
    box(p[0],bottom+h*.5,p[2],w,h,d,col,h>.25?BRICK:GRIT,yaw);
  }
  for(const [u,v,w,top] of [[.327,2.52,.244,.269],[.753,2.49,.427,.275],[1.358,2.534,.511,.338]]){
    const p=P(u,v),h=p[1]-.181-top;
    box(p[0],top+h*.5,p[2],w,h,.29,0x705038,GRIT,.097);
  }
  for(let i=0;i<6;i++){
    const u=.167+i*.334,drift=rand(-.012,.011);
    const start=rand(-.043,.104),end=rand(3.88,4.293);
    const timber=pick([0x4c3522,0x503822,0x604028,0x603c23]);
    beam(P(u,start,drift),P(u,end,drift),.329,.133,timber);
    // Two splintered tongues of wood remain at the upper break.
    if(!software||i%2===0){
      const a=P(u-.116,end-.066,.053),b=P(u-.139,end+.081,.092);
      const c=P(u+.023,end-.108,.064),t=P(u-.08,end-.014,.089);
      face(a,b,t,null,0x946435,TIMBER);face(t,b,c,null,0x78552f,TIMBER);
    }
  }

  // Distinct flaking pieces of plaster. Each strip has a continuous top
  // and a rough, fractured vertical edge. Keep an irregular dark seam.
  const widths=[.052,.137,.375,.511,.741,.818,.912,1.218,1.373,1.442,1.621,1.867,1.957];
  const starts=[.813,.686,.631,.394,.464,.281,.238,.309,.467,.653,.573,.466,.329];
  const crack=[2.459,2.396,2.632,2.488,2.517,2.624,2.595,2.849,2.812,2.863,2.931,3.19,3.241];
  const gaps=[.217,.161,.053,.077,.064,.03,.046,.026,.186,.137,.084,.093,.132];
  const ends=[3.873,3.91,3.732,3.79,3.824,3.794,3.943,3.962,3.628,3.884,3.875,3.937,3.768];
  function sheet(a,b,h,col){
    const at=(i,t,k)=>P(widths[i],t[i],k);
    const edge=(i,j,s,t)=>face(at(i,s,.049),at(j,t,.049),at(j,t,h),at(i,s,h),0x897456,GRIT);
    for(let i=1;i<widths.length;i++){
      face(at(i-1,a,h),at(i,a,h),at(i,b,h),at(i-1,b,h),col,STONE);
      edge(i-1,i,a,a);edge(i,i-1,b,b);
    }
    const last=widths.length-1;
    edge(0,0,b,a);edge(last,last,a,b);
  }
  sheet(starts,crack,.127,0x594d3b);
  sheet(crack.map((v,i)=>v+gaps[i]),ends,.136,0x3b3e31);
  // A small exposed loop of old conduit bends out from under the plaster.
  const wire=[[1.769,3.085,.102],[1.587,3.123,.163],[1.317,3.246,.189],[1.127,3.233,.15],
    [.851,3.058,.15],[.701,2.718,.122],[.783,2.57,.087]];
  for(let i=1;i<wire.length;i++)rod(P(...wire[i-1]),P(...wire[i]),.012,.012,0x473b2b,METAL,5,false);

  // Cracks branch out from the two dry edges of the break.
  const fissure=(poly,h)=>{
    for(let i=1;i<poly.length;i++){
      const [u,v]=poly[i-1],[a,b]=poly[i];
      face(P(u,v,h),P(u+.013,v-.007,h),P(a+.008,b-.004,h),P(a,b,h),0x241d19,GRIT);
    }
  };
  if(!software){
    fissure([[.363,2.608],[.444,2.216],[.587,2.027],[.596,1.839],[.717,1.68],[.639,1.374]],.13);
    fissure([[.445,2.213],[.293,2.045],[.317,1.842]],.13);
    fissure([[.126,3.019],[.412,3.174],[.493,3.172],[.746,2.981],[.919,3.034],[1.019,2.882]],.139);
  }
  for(let i=0;i<26;i++){
    if(software&&i%3)continue;
    const u=.157+1.654*(.5+.5*Math.sin(74.09*i+1.07));
    const v=i%3?.983+1.132*(.5+.5*Math.cos(i*4.771)) : 3.432+.102*Math.cos(i);
    const w=.026+.084*(.5+.5*Math.sin(i*17.82)),t=i*.988+.39,r=v>3?.137:.128;
    const off=(a,b,h=0)=>P(u+w*(a*Math.cos(t)+b*Math.sin(t)),v+w*(b*Math.cos(t)-a*Math.sin(t)),r+h);
    const a=off(.823,.041),b=off(.22,.422),c=off(-.785,.25),d=off(-.34,-.325),cap=off(.147,.011,.26*w);
    const tint=[0xa78754,0x877144,0x584632,0x605b39,0x52432d][i%5];
    face(a,b,cap,null,tint,GRIT);
    face(b,c,d,cap,tint,GRIT,.823);
    face(d,a,cap,null,tint,GRIT,.681);
  }
}

// Six oak drawer fronts on a plinth. Only the two displaced drawers need
// real cheeks and a floor; the other four close flush against the carcass.
function sideboard(api,sx,sz){
  const {box,face,rod,shadow,block,software}=api;
  box(sx,.586,sz,3.094,.702,.861,0x603e24);
  box(sx,.193,sz,3.051,.108,.781,0x3e291b);
  box(sx,.241,sz,3.205,.108,.911,0x4d3021);
  box(sx,.281,sz,3.243,.039,.938,0x63442c);
  box(sx,.926,sz,3.283,.101,.953,0x93603d);
  box(sx,.974,sz,3.363,.062,.987,0x6c4a2d);
  for(const k of [-1,1]){
    box(sx+k*1.553,.588,sz,.037,.452,.634,0x63412d);
    box(sx+k*1.503,.591,sz+.459,.066,.57,.082,0x66442b);
    if(!software){
      for(const j of [-1,1]){
        box(sx+k*1.565,.591,sz+j*.325,.037,.486,.032,0x865c38);
        box(sx+k*1.566,.59+j*.235,sz,.039,.043,.66,0x805227);
      }
    }
  }
  for(let i=0;i<3;i++)for(let j=0;j<2;j++){
    const x=sx+(i-1)*1.006, h=.434+j*.321;
    const out=i===1&&j===0?.241:i===0&&j===1?.051:0;
    if(out){
      const z=sz+.431+out*.5;
      box(x,h-.087,z,.889,.038,out+.042,0x573724);
      for(const k of [-1,1])box(x+k*.444,h-.008,z,.029,.204,out+.043,0x624129);
      box(x,h+.007,sz+.434,.877,.231,.011,0x2d1f15);
    }
    const front=sz+out;
    box(x,h,front+.48,.957,.265,.075,0x795133);
    box(x,h,front+.531,.789,.173,.035,0x604027);
    // A cast bail hangs from two studs. The slightly brighter central
    // portion is where it has been polished by a succession of hands.
    const z=front+.548;
    const d=h+.026;
    const handle=software?
      [[-.083,0,.001],[-.077,-.047,.042],[.077,-.047,.042],[.083,0,.001]]:
      [[-.089,0,.016],[-.087,-.032,.04],[-.073,-.044,.049],[0,-.045,.05],
       [.073,-.044,.049],[.087,-.032,.04],[.089,0,.016]];
    const point=([a,b,c])=>[x+a,d+b,z+c];
    for(let n=1;n<handle.length;n++){
      const centre=Math.abs(n-handle.length*.5)<1;
      rod(point(handle[n-1]),point(handle[n]),centre?.011:.0087,centre?.011:.0087,
        centre?0x9a7849:0x7d5a35,BRASS,5,false);
    }
    for(const k of [-1,1]){
      if(software)continue;
      rod([x+k*.089,d,z-.003],[x+k*.089,d,z+.021],.024,.016,0x84633f,BRASS,8);
      const u=x+k*.407;
      // Shellac has worn away beside the raised lip.
      face([u,h-.088,front+.519],[u+.008*k,h-.086,front+.519],[u+.006*k,h+.039,front+.519],
           [u-.002*k,h+.081,front+.519],0x997149,TIMBER);
    }
    if(i===1&&j===1){
      rod([x,d+.025,z],[x,d+.025,z+.007],.021,.018,0x86613f,BRASS,9);
      rod([x,d+.03,z+.007],[x,d+.03,z+.009],.006,.006,0x352a20,METAL,7);
      face([x,d+.03,z+.009],[x+.006,d+.012,z+.009],[x-.006,d+.012,z+.009],null,0x302319,METAL);
    }
  }
  // Old envelopes bound with a dull red tape, tucked back into the open drawer.
  const y=.3657;
  box(sx-.186,y+.055,sz+.562,.349,.112,.183,0xac9976,PAPER);
  box(sx-.176,y+.124,sz+.563,.331,.029,.179,0xc0ad89,PAPER,-.04);
  box(sx-.211,y+.075,sz+.562,.028,.143,.199,0x864432,FABRIC);
  if(!software){
    face([sx-.345,.506,sz+.487],[sx-.155,.507,sz+.614],[sx-.014,.506,sz+.49],null,0xd3c09d,PAPER);
    for(const h of [.393,.431,.466])face([sx-.343,h,sz+.655],[sx-.232,h,sz+.655],
      [sx-.232,h+.003,sz+.655],[sx-.343,h+.003,sz+.655],0x775134,PAPER);
  }
  // A corner of the folded linen has caught on the drawer lip.
  box(sx+.242,.426,sz+.557,.313,.123,.193,0x6a6b55,FABRIC);
  const drop=[[.488,.583],[.582,.645],[.581,.721],[.577,.789],[.563,.813],
    [.528,.824],[.41,.831],[.391,.831],[.375,.829],[.347,.826]];
  let last;
  const n=software?5:12;
  for(let i=0;i<=n;i++){
    const t=i/n,s=Math.sin(11.9*t)+.29*Math.sin(27.3*t-.55);
    const row=drop.map(([h,z],j)=>{
      const q=j/(drop.length-1);
      const p=[sx+.139+t*(.214+.049*q)-.05*q,h-.046*t*Math.max(0,j-4)/5+.004*s,
        sz+z+(j>2?.008*Math.cos(21.3*t)+.013*s:.006*s)];
      p.fabricUv=[.324*t,q*.489];
      return p;
    });
    if(last)for(let j=1;j<drop.length;j++){
      face(last[j-1],last[j],row[j],row[j-1],j===8?0x3d4d40:0x857f65,FABRIC,.92+.09*s);
    }
    last=row;
  }
  block(-10.112,-6.762,-28.922,-27.567,false);
  shadow(sx,.155,sz+.09,2.162,.963,.797);
}

function parlorSofa(api){
  const {face,box,block,shadow,cushion,rand,software}=api;
  const between=(a,b,t)=>add(a,mul(sub(b,a),t));
  // Soft upholstery is lofted in the same parlor batch as the frame. The
  // coarser Canvas profiles preserve the silhouette and actual missing cloth.
  function skin(rows,col,patch){
    const n=rows[0].length,last=rows.length-1;
    for(let i=0;i<=last;i++){
      const row=rows[i];
      for(let j=0;j<n;j++){
        const p=row[j],tangent=sub(row[(j+1)%n],row[(j+n-1)%n]);
        const along=sub(rows[Math.min(i+1,last)][j],rows[Math.max(i-1,0)][j]);
        const normal=unit(cross(tangent,along));
        p.normal=i===0||i===last?unit(add(normal,mul(unit(along),i===0?-.64:.64))):normal;
        p.wrapped=1;
      }
    }
    for(let i=0;i<last;i++)for(let j=0;j<n;j++){
      const k=(j+1)%n,[a,b,c,d]=[rows[i][j],rows[i][k],rows[i+1][k],rows[i+1][j]];
      if(!patch?.(i,j,a,b,c,d))face(a,b,c,d,col,FABRIC,1);
    }
    for(let j=1;j<n-1;j++){
      face(rows[0][0],rows[0][j+1],rows[0][j],null,col,FABRIC,.87);
      face(rows[last][0],rows[last][j],rows[last][j+1],null,col,FABRIC,.92);
    }
  }
  const center=-23.654,skirt=0x6f5842;
  const frame=[[.506,-.087],[.52,.083],[.419,.166],[-.373,.167],
               [-.471,.106],[-.476,-.077],[-.347,-.169],[.374,-.174]];
  const stations=software?[[-1.668,.91,.022],[.16,1,-.027],[.86,1,-.009],[1.665,.916,.018]]:
    [[-1.668,.91,.022],[-1.291,1,.005],[-.624,1,-.018],[.16,1,-.027],
     [.86,1,-.009],[1.319,1,.007],[1.665,.916,.018]];
  skin(stations.map(([z,s,sag])=>frame.map(([x,y])=>[-17.901+x*s,.473+y+sag,center+z])),skirt,
    (i,j,a,b,c,d)=>{
      if(j===6)return true; // bottom edge never faces a playable camera
      if(stations[i][0]!==.16||j!==0)return false;
      // The hole is cut into the cloth itself. Recessed canvas backing and
      // three tiny loose fibres are depth-tested, not drawn as a brown decal.
      const on=(u,v)=>between(between(a,d,u),between(b,c,u),v);
      const ends=software?[a,b,c,d]:[a,b,on(.5,1),c,d,on(.5,0)];
      const shape=software?[[.215,.32],[.349,.79],[.801,.61],[.626,.20]]:
        [[.215,.32],[.349,.79],[.528,.645],[.801,.71],[.759,.305],[.626,.20]];
      const cut=shape.map(p=>on(...p));
      const backing=cut.map(p=>add(p,[-.052,0,0]));
      for(let n=0;n<cut.length;n++){
        const k=(n+1)%cut.length;
        face(ends[n],ends[k],cut[k],cut[n],skirt,FABRIC,.94);
        face(cut[n],cut[k],backing[k],backing[n],0x72583b,FABRIC,.75);
        if(n>0&&n<cut.length-1)face(backing[0],backing[n],backing[k],null,0x443626,FABRIC,.92);
      }
      if(!software)for(const [n,h] of [[0,.013],[3,.01],[5,.011]]){
        const p=cut[n],q=between(p,cut[(n+1)%cut.length],.035);
        face(p,q,add(between(p,q,.5),[.007,-h,.013]),null,0x9b8060,FABRIC,.78);
      }
      return true;
    });
  const spine=[[.139,.622],[.162,.893],[.099,1.271],[-.014,1.369],
               [-.136,1.349],[-.208,1.270],[-.202,.852],[-.152,.627]];
  const contour=software?spine.filter((_,i)=>i!==1&&i!==6):spine;
  const back=software?[[-1.668,-.096],[.08,.025],[1.655,-.073]]:
    [[-1.668,-.096],[-1.462,-.039],[-.709,.006],[.08,.025],[.903,-.021],[1.502,-.029],[1.655,-.073]];
  skin(back.map(([z,sag])=>contour.map(([x,y])=>[-18.24+x+.033*(z/1.668)**2,y+sag*(y-.618)/.751,center+z])),0x66553e);

  for(let i=0;i<3;i++){
    const v=-24.721+i*1.08;
    cushion(-17.806,[.784,.755,.777][i],v,.833,.288,1.071,0x897358,0,rand(-.064,.06),rand(-.105,.016));
    cushion(-18.057,[1.102,1.076,1.115][i],v,.641,.323,1.059,0x726449,rand(-.033,.036),rand(-.047,.031),-1.397);
  }
  cushion(-17.656,1.052,-23.897,.485,.317,.581,0xaa7941,.62,.264,.296);
  for(const s of [-1,1]){
    const sections=software?[[-18.385,.766,.302,.141],[-17.907,.789,.372,.184],[-17.308,.731,.281,.125]]:
      [[-18.385,.766,.302,.141],[-18.268,.816,.341,.174],[-17.972,.806,.366,.184],
       [-17.721,.784,.365,.182],[-17.465,.759,.336,.177],[-17.341,.738,.315,.151],[-17.308,.731,.281,.125]];
    const sides=software?6:14;
    skin(sections.map(([x,y,h,w])=>Array.from({length:sides},(_,j)=>{
      const a=TAU*(j+.5)/sides,c=Math.cos(a),r=Math.sin(a);
      const z=center+s*(1.532+.028*(x+18.4));
      return [x,y+c*h+.026*s*(x+17.9),z+r*w*(.83+.17*Math.max(c,0))];
    })),s===1?0x78614a:0x735c44);
    for(const a of [-18.229,-17.461])box(a,.264,-23.657+s*1.571,.135,.232,.134,TRIM);
  }
  // Keep the original contact and collision envelope at the adjoining aisle.
  block(-18.55,-17.196,-25.424,-21.863,false);
  shadow(-17.866,.148,-23.691,1.114,2.351,.763);
}

function abandonedContents(api){
  const {layer,box,rod,beam,face,block,shadow,halo,shaft,rand,pick,book,candle,fragments,cloth,strand,prism}=api;
  layer('House · parlor furniture and fan',1);
  sashVine(api);
  // A stopped five-blade fan. Keep the arms out of the hanging bell shades'
  // silhouette from the two main approaches; no camera-facing substitutes.
  const [x,y,z]=[-11.497,3.717,-26.032];
  const turn=(a,b,r,s,c,m=METAL,capped=false)=>rod([x,y+a,z],[x,y+b,z],r,s,c,m,12,capped);
  turn(.749,.867,.058,.151,0x51402c);
  turn(.843,.898,.137,.158,0x806344,BRASS);
  turn(.154,.771,.023,.029,0x503822,METAL,true);
  turn(-.111,.139,.208,.184,0x4c3a2a,METAL,true);
  turn(.137,.183,.194,.099,0x70543a);
  turn(.093,.116,.193,.198,0x93724b,BRASS);
  turn(-.09,-.061,.219,.218,0x8b6842,BRASS);
  turn(-.162,-.111,.132,.209,0x634931,METAL,true);
  if(!api.software){
    // Worn cast motor with narrow vent ports between the brass bands.
    for(let j=0;j<20;j++){
      const t=TAU*(j+.414)/20,c=Math.cos(t),s=Math.sin(t);
      const n=[c,0,s],k=[s,0,-c];
      const P=(u,v,r)=>add([x,y+v,z],add(mul(n,r),mul(k,u)));
      face(P(-.008,-.041,.209),P(.008,-.041,.209),P(.008,.015,.201),P(-.008,.015,.201),
        0x29251d,METAL,.77);
    }
  }
  const local=theta=>(u,v,w=0)=>[x+Math.cos(theta)*u+Math.sin(theta)*w,y+v,z-Math.sin(theta)*u+Math.cos(theta)*w];
  for(let i=0;i<5;i++){
    const P=local(i*TAU/5+.895);
    beam(P(.125,0),P(.513,.013,.03),.078,.047,0x684d34,METAL);
    const twist=(r,s)=>s*(.169-.043*r)+r*.024+.012*(r-.76)**2;
    const upper=(r,s)=>P(r,.015+twist(r,s),s),under=(r,s)=>P(r,-.020+twist(r,s),s);
    const contour=[[.347,-.048],[.502,-.093],[1.339,-.146],[1.477,-.091],
      ...(i===1?[[1.484,-.024],[1.461,-.01]]:[]),[1.497,.069],[1.382,.148],[.422,.089]];
    for(let j=0;j<contour.length;j++){
      const a=contour[j],b=contour[(j+1)%contour.length];
      face(upper(...a),upper(...b),under(...b),under(...a),j%3===0?0x564028:0x493522,TIMBER);
      face(upper(.826,0),upper(...b),upper(...a),null,0x4e3627,TIMBER);
      face(under(.826,0),under(...a),under(...b),null,j%4?0x3c2a1e:0x433322,TIMBER);
    }
    if(!api.software){
      rod(P(.4,-.024),P(.4,-.007),.021,.027,0x95744b,BRASS,6);
      rod(P(.493,-.017),P(.493,-.005),.015,.022,0x8d653e,BRASS,6);
    }
  }
  for(let i=0;i<3;i++){
    const P=local(-.252+i*TAU/3);
    rod(P(.107,-.111),P(.17,-.164),.038,.052,0x8c7049,BRASS,8,false);
    rod(P(.163,-.154),P(.259,-.288),.052,.101,0x80552f,METAL,9,false);
    rod(P(.249,-.273),P(.264,-.295),.106,.102,0x957143,BRASS,9,false);
    rod(P(.258,-.286),P(.282,-.318),.091,.066,0x70624a,SMEAR,9);
  }
  strand([x-.094,y-.137,z+.087],[x-.091,y-.595,z+.091],4,.017,.007);
  rod([x-.091,y-.626,z+.091],[x-.091,y-.582,z+.091],.016,.01,0x90744c,BRASS,6);
  fallenCeiling(api);
  // Keep the 0.99 m gap at the rear wall: the dark corner behind the sofa
  // is a real recess, not an inaccessible island that can trap a restored save.
  block(-16.94,-14.692,-27.984,-23.49,false);
  shadow(-15.81,.15,-25.819,1.532,2.964,.94);
  parlorSofa(api);
  const sx=-8.427,sz=-28.375;
  sideboard(api,sx,sz);
  for(const k of [-1,1]){
    const x=sx+k*1.114;
    book(x,1.005,sz+.014,rand(-.236,.226),.316,.381,.054,0x58402f);
    book(x+.042,1.059,sz+.031,rand(-.434,.32),.198,.287,.041,0x683e29);
  }
  candle(-9.048,1.005,-28.686,.144);
  // Park postcard: faded gilded border, a stamped sun and layered trees.
  layer('Postcard · overgrown park',1);
  const ax=-8.4,ay=1.092,az=-28.3;
  // Sub-millimetre separation for the layered artwork in the no-texture fallback.
  const frame=(u,v,o=0)=>[ax+u,ay+v*.49+o*.236,az-v*.87+o*.133];
  const art=(u,v,w,h,o,c)=>face(frame(u,v,o),frame(u+w,v,o),frame(u+w,v+h,o),frame(u,v+h,o),c,CLUE);
  api.print('A park before the rain','park.webp',[
    frame(-.229,-.17,.017),frame(.229,-.17,.017),frame(.229,.17,.017),frame(-.229,.17,.017)
  ],[0,0,1,0,1,1,0,1]);
  art(-.236,-.177,.472,.354,0,0xedbf60);
  art(-.2,-.141,.4,.282,.002,0xb7b799);
  art(-.2,-.141,.4,.133,.003,0x748855);
  for(let i=0;i<12;i++){
    const u=rand(-.182,.175),v=rand(-.059,.063);
    const w=rand(.008,.025),h=rand(.04,.087);
    const o=.004+i*.00031;
    face(frame(u-w,v-h*.61,o),frame(u+w,v-h*.61,o),frame(u,v+h*.72,o),null,0x4e6234,CLUE);
  }
  for(let i=0;i<12;i++){
    const a=TAU*i/12,b=a+TAU/12;
    face(frame(.093,.069,.014),frame(.093+Math.cos(a)*.024,.069+Math.sin(a)*.024,.014),
      frame(.093+Math.cos(b)*.024,.069+Math.sin(b)*.024,.014),null,0xf6d99b,CLUE);
  }
  // The card is tent-folded rather than suspended above the counter.
  const a=frame(-.236,.177),b=frame(.236,.177);
  const c=[b[0],1.006,-28.76],d=[a[0],1.006,-28.76];
  face(a,b,c,d,0xceb987,PAPER);
  face(add(a,[0,.0007,.001]),add(b,[0,.0007,.001]),add(b,[0,-.002,-.006]),
       add(a,[0,-.002,-.006]),0x80663d,PAPER);
  halo([ax,ay+.021,az+.038],[1,0,0],.655,.51,.122,.35);
  shadow(ax,1.009,az,.416,.326,.687);

  layer('House · cupboard and abandoned tea setting',2);
  kitchenette(api);
  teaThings(api);
  layer('House · shelves, loose wires and frames',2);
  // Broken drapery loops above the warm side light.
  const left=[-10.682,4.134,-28.474],right=[-4.604,4.109,-28.427];
  for(const p of [left,right])beam(add(p,[0,0,-.53]),p,.046,.054,0x614f37,BRASS);
  const cable=strand(left,right,18,.498,.021);
  cloth([-7.91,3.694,-28.48],[.916,0,.028],1.287,.118,4.154,0x8b7b68,.594,cable);
  cloth([-5.448,3.912,-28.43],[.38,0,0],1.785,.082,3.624,0x594434,.234,cable);
  strand([-6.682,4.359,-22.762],[-4.67,3.373,-21.909],11,1.793,.018);
  strand([-15.181,4.468,-22.769],[-17.879,3.23,-21.086],11,.316,.012);
  // The three faded photographs on the west wall form a single draw.
  const plates=[],printUv=[];
  for(const [z,y,w,h,t] of [[-21.978,2.303,.93,.724,-.094],[-23.571,2.581,1.158,.862,.031],[-25.46,2.14,.62,.781,.253]]){
    box(-18.463,y,z,.086,h,w,0x5c3c29,TIMBER,0,t);
    box(-18.41,y,z,.034,h*.845,w*.873,0xbb9e77,PAPER,0,t);
    box(-18.384,y,z,.011,h*.597,w*.672,0x594e3c,SMEAR,0,t);
    const local=(u,v,x=-18.375)=>[x,y+v*Math.cos(t)+u*Math.sin(t),z+v*Math.sin(t)-u*Math.cos(t)];
    const j=plates.length/4;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      plates.push(local((u-.5)*w*.67,(v-.5)*h*.596));
      printUv.push((j+.018+u*.964)/3,1.-(.982-v*.964)*512/624);
    }
    if(j===2){
      // A pencilled caption on the mount is legible from the gap behind
      // the fallen boards. It is not a HUD element or a required discovery.
      for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
        plates.push(local((u-.5)*w*.627,((v-.5)*.091-.351)*h,-18.385));
        printUv.push((j+.018+u*.964)/3,.007+v*.16);
      }
    }
    const hook=local(0,h*.677,-18.478);
    for(const sign of [-1,1]){
      beam(hook,local(sign*w*.314,.492*h,-18.463),.008,.009,0x594931,METAL);
      beam(local(-w*.433,h*.42*sign,-18.402),local(w*.433,h*.42*sign,-18.402),.026,.028,0x99703e,BRASS);
    }
    box(...hook,.049,.043,.037,0x705238,BRASS);
  }
  api.print('Faded album · greenhouse, chapel, bridge','archive.webp',plates,printUv,0x746654);
  // A floor lamp in the corner.
  const lamp=[-17.307,.147,-21.284],head=[-17.391,1.872,-21.359];
  rod(lamp,add(lamp,[0,.087,0]),.286,.206,0x5c422c,BRASS,10);
  rod(lamp,head,.026,.027,0x8d734d,BRASS,8);
  rod(add(head,[0,-.243,0]),add(head,[0,.199,0]),.347,.191,0xb39d71,FABRIC,12,false);
  block(-17.619,-17.06,-21.611,-21.034,false);
  shadow(-17.302,.152,-21.282,.47,.517,.781);
  for(const [x,z,r,d,n,h] of [[-13.715,-28.182,1.374,1.021,57,.95],[-6.019,-27.741,1.348,1.106,48,1.05],[-8.018,-24.284,2.682,1.721,46,.809],[-16.29,-22.256,1.269,1.867,30,.94],[-6.856,-22.161,1.558,1.408,33,.79],[-13.482,-30.574,2.145,1.566,47,1.149]]){
    fragments(x,.153,z,r,d,n,h);
    fragments(x,.157,z,r,d,n*.64,h*.711,'leaf');
  }
  for(let i=0;i<22;i++){
    const x=rand(-15.337,-5.736),z=rand(-25.991,-21.343);
    if(i%3===0)book(x,.157,z,rand(0,TAU),.18,.261,.033,0x64523f);
    else box(x,.157+rand(0,.026),z,rand(.182,.74),.03,rand(.05,.13),0x6e5138,TIMBER,rand(0,TAU),rand(-.089,.091),rand(-.096,.102));
  }
}


// Local suspended specks are drawn only within the sun volumes. Their motion
// is bounded in world space so the camera never drags a screen overlay along.
function sunDust(T,group,id){
  const chapel=id==='chapel';
  let seed=chapel?7337:18902;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const xyz=[],phase=[];
  function cloud(start,end,width,count){
    const from=sub(end,start),axis=unit(from),across=unit(cross(axis,UP)),up=cross(across,axis);
    for(let i=0;i<count;i++){
      const u=.07+.85*rand(),theta=rand()*TAU,r=Math.sqrt(rand())*width*(.54+.53*u);
      const point=add(add(start,mul(from,u)),add(mul(across,r*Math.cos(theta)),mul(up,r*Math.sin(theta))));
      if(point[1]<.29)continue;
      xyz.push(...point);phase.push(TAU*rand(),rand(),rand());
    }
  }
  if(chapel){
    cloud([29.24,5.62,-7.49],[21.391,.205,-9.877],1.554,172);
    cloud([29.22,8.371,-12],[17.182,.458,-13.534],1.632,119);
    cloud([21.942,4.27,-19.245],[16.65,.24,-15.103],1.474,62);
    cloud([29.02,6.17,-7.41],[13.31,.558,-15.915],1.328,117);
  }else{
    cloud([-13.61,3.71,-28.725],[-9.53,.37,-25.83],.91,119);
    cloud([-13.289,3.51,-28.691],[-15.72,.47,-25.147],.894,44);
    cloud([-9.276,3.768,-28.777],[-12.683,.367,-25.89],.93,41);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('phase',new T.Float32BufferAttribute(phase,3));
  const mat=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:true,toneMapped:false,
    uniforms:{age:{value:0},tint:{value:chapel?new T.Vector3(1,.696,.336):new T.Vector3(1,.899,.719)}},
    vertexShader:`
      attribute vec3 phase;
      uniform float age;
      varying float glint;
      void main(){
        float a=age*.357+phase.x;
        vec3 p=position+vec3(.118*sin(a),.096*cos(a*.87+phase.z*7.),.061*sin(a*.63+phase.y*8.));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        float d=max(.15,-mv.z);
        gl_PointSize=clamp((.36+phase.y)*6.5/d,.87,2.77);
        float envelope=smoothstep(.35,1.66,d)*(1.-smoothstep(8.,21.,d));
        glint=envelope*(.078+.158*phase.z)*(.716+.284*sin(a*2.7+phase.y*4.));
      }
    `,
    fragmentShader:`
      uniform vec3 tint;
      varying float glint;
      void main(){
        gl_FragColor=vec4(tint,glint*(1.-smoothstep(.06,.501,length(gl_PointCoord-.5))));
      }
    `
  });
  const points=new T.Points(geo,mat);
  points.name='Dust in the apertures';
  points.userData.detail=2;
  points.userData.softwareMotes=id;
  points.raycast=()=>{};
  points.renderOrder=4;
  points.matrixAutoUpdate=false;
  group.add(points);
  return function(dt,q,motion){
    if(motion&&Number.isFinite(dt))mat.uniforms.age.value+=Math.min(.1,Math.max(0,dt));
    geo.setDrawRange(0,q==='low'?0:q==='medium'?Math.floor(phase.length/5):phase.length/3);
  };
}


function printReady(texture){
  const image=texture?.image;
  return image?.width>0&&image?.height>0;
}

export function buildInteriors(ctx) {
  const T=ctx.THREE;
  const software=!!(ctx.software||ctx.renderer?.software);
  const surface=surfaceMaterial(T,ctx);
  const rooms=[],dust=[];
  ctx.vegetation??=[];
  ctx.colliders??=[];
  ctx.interactables??=[];
  ctx.updates??=[];
  const oldHeight=ctx.groundHeight;
  ctx.groundHeight=(x,z)=>{
    if(x>=6 && x<=30 && z>=-20 && z<=-4) return x>23.54?.192:.14;
    if(x>=-19 && x<=-4 && z>=-33 && z<=-19) return .14;
    return oldHeight?oldHeight(x,z):0;
  };
  // A convex envelope with opaque panes can show its interior only through
  // a doorway facing the viewer. Test generous boxes around the actual holes;
  // never remove the shell, exterior contacts or any collision information.
  const clip=new T.Matrix4(),frustum=new T.Frustum();
  function opening(x,z,nx,nz,rise,span){
    const w=nx?.783:span*.5+.52,d=nz?.783:span*.5+.52;
    const box=new T.Box3(new T.Vector3(x-w,-.45,z-d),new T.Vector3(x+w,rise+.64,z+d));
    return {box,x,z,nx,nz};
  }
  const openings={
    chapel:[opening(6.21,-12,-1,0,5.72,4),opening(22,-19.79,0,-1,5.31,4)],
    home:[opening(-13,-19.21,0,1,3.82,3.6),opening(-4.21,-24,1,0,3.52,4),
          opening(-12.4,-32.79,0,-1,4.76,8.4)]
  };
  function room(id,seed,shell,props,x1,x2,z1,z2){
    const group=new T.Group();
    group.name=id==='chapel'?'Старая часовня':'Пустой дом';
    const api=decoration(ctx,T,group,surface,seed);
    shell(api);
    props(api);
    group.userData.triangles=api.complete();
    dust.push(sunDust(T,group,id));
    group.userData.area=id;
    group.matrixAutoUpdate=false;
    group.userData.roomsPortalCull=true;
    for(const node of group.children){
      node.userData.area=id;
      if(node.userData.detail>0)node.userData.roomsPortalCull=true;
    }
    ctx.scene.add(group);
    rooms.push({group,x1,x2,z1,z2,portals:openings[id]});
  }
  room('chapel',339612,chapelShell,chapelContents,6,30,-20,-4);
  room('home',910128,abandonedShell,abandonedContents,-19,-4,-33,-19);
  if(!software){
    // A user can change quality in the pause menu without restarting.
    // Replace the texture, not the uniform: both rooms already share it.
    const {roomShadow,roomFine}=surface.userData;
    function setQuality(q){
      roomFine.value=q==='low'?0:q==='medium'?.67:1;
      const span=q==='low'?256:ctx.mobile?384:512;
      const old=roomShadow.value;
      if(old?.image.height===span)return;
      roomShadow.value=bakeRoomShadows(T,rooms,span,true);
      old?.dispose();
    }
    setQuality(ctx.quality);
    ctx.onQuality?.push(setQuality);
    surface.addEventListener('dispose',()=>{
      const index=ctx.onQuality?.indexOf(setQuality)??-1;
      if(index>=0)ctx.onQuality.splice(index,1);
      roomShadow.value?.dispose();
      roomShadow.value=null;
    });
  }
  for(const [id,x,y,z,label] of [['chapel',25,1.14,-12,'Рассмотреть журавлика'],['home',-8.4,1.07,-28.3,'Прочитать открытку']]) {
    ctx.interactables.push({id,x,y,z,label,radius:2.65,action:()=>ctx.collect?.(id)});
  }
  function update(dt=0,t=0) {
    const moving=ctx.settings?.motion!==false&&ctx.quality!=='low';
    surface.userData.roomWind.value.set(t,moving?1:0);
    for(const animate of dust)animate(dt,ctx.quality,moving);
    surface.userData.roomFine.value=ctx.quality==='low'?0:ctx.quality==='medium'?.67:1;
    visibility();
  }
  // Also called after the final camera pose, including in paused photo mode.
  // Never rely on matrixWorldInverse from the previous frame: turning at a
  // door must reveal a room in the very first frame through the opening.
  function visibility(){
    surface.userData.roomLamp.value=ctx.flashlight?.visible?1:0;
    const camera=ctx.camera,p=camera?.position;
    if(!p)return;
    const cull=camera.isPerspectiveCamera&&p.y<4.2&&(!camera.parent||camera.parent.isScene);
    if(cull){
      clip.compose(p,camera.quaternion,camera.scale).invert().premultiply(camera.projectionMatrix);
      frustum.setFromProjectionMatrix(clip);
    }
    for(const {group,x1,x2,z1,z2,portals} of rooms) {
      const d=Math.hypot(Math.max(0,x1-p.x,p.x-x2),Math.max(0,z1-p.z,p.z-z2));
      let through=!cull||d<1.26;
      if(!through&&d<32)for(const o of portals){
        if((p.x-o.x)*o.nx+(p.z-o.z)*o.nz>=-.78&&frustum.intersectsBox(o.box)){
          through=true;break;
        }
      }
      for(const node of group.children) {
        const n=node.userData.detail;
        if(n===0)continue;
        if(n===1||n===2)node.visible=through&&d<(n===1?32:ctx.quality==='low'?10:20);
        else node.visible=d<30;
      }
    }
  }
  ctx.updates.push(update);
  update();
  function repairAssets(){
    let skipped=0;
    for(const {group} of rooms)for(const obj of group.children){
      const m=obj.material;
      if(!m?.userData.roomPrint||printReady(m.map)||m.userData.expired)continue;
      m.visible=false;
      m.userData.expired=true;
      skipped++;
    }
    return skipped;
  }
  return {rooms:rooms.map(x=>x.group),update,visibility,repairAssets};
}

