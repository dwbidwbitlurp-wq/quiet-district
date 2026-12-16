import {glaze,homeGlaze} from './chapel.js';
import {PUDDLES} from '../street/layout.js';
import {shadeAt} from './sun.js';
import {TILE} from './surface.js';
import {floorGain} from './floor.js';
import {illuminateAir} from './beams.js';
import {localAir,roomAt,smooth} from '../atmosphere/math.js';
import {canopyShelter,VAPOR_DISPLAY} from '../atmosphere/volume.js';
import {prepareSoftwareVolume,sampleSoftwareVolume} from '../atmosphere/softwareVolume.js';

const clamp=x=>x<0?0:x>1?1:x;
const pack=(r,g,b)=>0xff000000|((b<0?0:b>255?255:b)<<16)|((g<0?0:g>255?255:g)<<8)|(r<0?0:r>255?255:r);
const INVERSE_TAU=.159154943,INVERSE_PI=.318309886;
function skyAt(sky,x,y,z) {
  const u=(.5+Math.atan2(x,-z)*INVERSE_TAU)*sky.width;
  const v=(.5-Math.asin(y/Math.sqrt(x*x+y*y+z*z))*INVERSE_PI)*sky.height;
  // Bilinear equirectangular sampling smooths mountain ridges on zoom.
  const row=sky.width,mask=row-1,col=u|0,line=Math.min(sky.height-1,v|0);
  const x0=col&mask,x1=(col+1)&mask,y0=row*line;
  const y1=line===sky.height-1?y0:y0+row;
  const px=sky.pixels,a=px[y0+x0],b=px[y0+x1],c=px[y1+x0],d=px[y1+x1];
  const dx=u-col,dy=v-line,aa=(1-dx)*(1-dy),bb=dx*(1-dy),cc=(1-dx)*dy,dd=dx*dy;
  return pack((a&255)*aa+(b&255)*bb+(c&255)*cc+(d&255)*dd,
    ((a>>>8)&255)*aa+((b>>>8)&255)*bb+((c>>>8)&255)*cc+((d>>>8)&255)*dd,
    ((a>>>16)&255)*aa+((b>>>16)&255)*bb+((c>>>16)&255)*cc+((d>>>16)&255)*dd);
}
const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
// Five independent waves per visible water pixel. One small periodic table
// keeps their phase stable over a long walk while avoiding five transcendentals.
const waves=new Float32Array(8192),phaseScale=waves.length/(2*Math.PI);
for(let i=0;i<waves.length;i++)waves[i]=Math.sin(i/phaseScale);
const sin=v=>waves[Math.floor(v*phaseScale+.5)&8191];
const cos=v=>waves[Math.floor(v*phaseScale+2048.5)&8191];
const decode=new Float32Array(256);
for(let i=0;i<256;i++)decode[i]=i<11?i/3294.6:((i/255+.055)/1.055)**2.4;
function repeat(map,x,z) {
  return map.data[(Math.floor(z*map.h)&map.hm)*map.w+(Math.floor(x*map.w)&map.wm)];
}
// Compute the moving annuli once per frame. An inactive pool never
// evaluates per-pixel roots, and a dry pixel never enters this branch.
function rippleField(mat,t,x,z) {
  const links=mat?.ripples;
  if(!links?.length||!(t>0))return null;
  const field=mat.ringField??={data:new Float64Array(35),slopes:new Float32Array(5120),length:0,left:0,right:0,top:0,bottom:0};
  const data=field.data;
  field.left=field.top=Infinity;field.right=field.bottom=-Infinity;
  let k=0;
  for(const wave of links){
    const age=t-wave.z;
    if(!(wave.w>0&&age>0&&age<1.68))continue;
    const dx=wave.x-x,dz=wave.y-z;
    if(dx*dx+dz*dz>625)continue;
    const radius=.76*age,width=.157+.032*age;
    const inner=Math.max(0,radius-width),outer=radius+width;
    field.left=Math.min(field.left,wave.x-outer);field.right=Math.max(field.right,wave.x+outer);
    field.top=Math.min(field.top,wave.y-outer);field.bottom=Math.max(field.bottom,wave.y+outer);
    data[k]=wave.x;data[k+1]=wave.y;data[k+2]=Math.max(.000003,inner*inner);data[k+3]=outer*outer;
    const offset=(k/7)*1024,step=(data[k+3]-data[k+2])/1024;
    data[k+4]=1/step;data[k+5]=offset;
    const gain=wave.w*ease(age/.068)*(1-ease((age-.27)/1.41));
    const stretch=1/(width-.026);
    for(let i=0;i<1024;i++){
      const d=Math.sqrt(data[k+2]+(i+.5)*step),crest=d-radius;
      field.slopes[offset+i]=gain*(1-ease((Math.abs(crest)-.026)*stretch))*cos(56*crest)/d;
    }
    k+=7;
    if(k===data.length)break;
  }
  field.length=k;
  return k?field:null;
}
const encode=new Float32Array(4097);
for(let i=0;i<encode.length;i++){
  const v=i/4096;
  encode[i]=255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055);
}
function shimmer(c,gain) {
  const energy=decode[c>255?255:c<0?0:c|0]+gain;
  return encode[energy>=1?4096:energy<.002?8:Math.round(energy*4096)];
}
/**
 * The reflection probes are local panoramas: each puddle sees its own
 * buildings, cars, etc. Bank coverage modulates the reflected colour over
 * chipped asphalt or soil, rather than fading to a solid dark outline.
 */
const angles=new Float32Array(16385);
for(let i=0;i<=16384;i++)angles[i]=Math.atan(i/16384)*INVERSE_TAU;
// Premultiplied response is unnecessary for opaque RGB probes. The
// coefficients sum to 256, so red and blue cannot overflow their lanes.
function blendPair(a,b,t){
  const u=256-t;
  const rb=(a&0xff00ff)*u+(b&0xff00ff)*t+0x800080;
  const g=(a&0x00ff00)*u+(b&0x00ff00)*t+0x8000;
  return (rb>>>8&0xff00ff)|(g>>>8&0x00ff00);
}
// Wrap only around the azimuth. Each cross-street reflection has its
// own row, so a filter tap at its lower edge must not reach another sky.
function filterProbe(map,u,row,probe){
  const first=probe?(probe-1)*(map.h>>3):0;
  const last=probe?first+Math.max(0,(map.h>>3)-1):map.hm;
  const s=u-.5,t=Math.max(first,Math.min(last,row-.5));
  const x=Math.floor(s),y=t|0,v=((t-y)*256+.5)|0,h=((s-x)*256+.5)|0;
  const x0=x&map.wm,x1=(x+1)&map.wm,y0=y*map.w,y1=Math.min(last,y+1)*map.w;
  const data=map.data;
  return blendPair(blendPair(data[x0+y0],data[x1+y0],h),
    blendPair(data[x0+y1],data[x1+y1],h),v);
}
function reflectWater(mat,sky,rx,ry,rz,x,z,deep,probe,coverage,t,field,pixel,still) {
  const wave=deep?.0059:.00155;
  let nx=wave*(sin(x*6.17+z*12.1+t*.73)+sin(x*18.2+z*3.5+t*1.04)+sin(z*52.7+t*.39));
  let nz=wave*(cos(z*18.9-x*17.3+t*.87)+sin(x*9.39+z*12.3-t*1.04));
  let glint=0;
  if(field&&x>=field.left&&x<=field.right&&z>=field.top&&z<=field.bottom){
    const data=field.data;
    let u=0,v=0;
    for(let i=0;i<field.length;i+=7){
      const dx=x-data[i],dz=z-data[i+1],d2=dx*dx+dz*dz;
      if(d2<data[i+2]||d2>=data[i+3])continue;
      const slope=field.slopes[(data[i+5]+(d2-data[i+2])*data[i+4])|0];
      u+=dx*slope;v+=dz*slope;
    }
    if(u||v){
      const aa=1-ease((pixel*(1+1/Math.max(.01,Math.abs(ry)))-.043)/.063);
      nx+=u*.036*aa;nz+=v*.036*aa;
      glint=(.79*u-.61*v)*.037*aa;
    }
  }
  const inv=1/Math.sqrt(rx*rx+ry*ry+rz*rz);
  const dot=(rx*nx+ry+rz*nz)*inv;
  const lift=-2*dot/(1+nx*nx+nz*nz);
  rx=rx*inv+nx*lift;ry=ry*inv+lift;rz=rz*inv+nz*lift;
  const src=PUDDLES[probe];
  if(src){
    const travel=deep?19+18*ease((ry-.06)/.26):5.5+17.5*ease((ry-.083)/.227);
    rx+=(x-src.x)/travel;ry-=.063/travel;rz+=(z-src.z)/travel;
  }
  const block=!deep&&probe>0&&mat?.reflectionBlocks;
  const map=block||mat?.reflection;
  let env;
  if(map){
    const X=Math.abs(rx),Z=Math.abs(rz);
    const unit=X>Z?.25-angles[(16384*Z/X+.5)|0]:angles[(16384*X/Z+.5)|0];
    const az=rz>0?.5-unit:unit;
    const u=(rx<0?.5-az:.5+az)*map.w;
    const xz=Math.sqrt(rx*rx+rz*rz);
    const v=ry<=0?1:ry>xz?4*angles[(16384*xz/ry+.5)|0]:1-4*angles[(16384*ry/xz+.5)|0];
    const row=(block?(probe-1+Math.max(.019,Math.min(.981,v)))*.125:v)*map.h;
    env=still||map.w<=256?filterProbe(map,u,row,block?probe:0):
      map.data[Math.min(map.hm,row|0)*map.w+((u|0)&map.wm)];
  }else env=skyAt(sky,rx,ry,rz);
  const bank=mat?.bank,repeatSize=deep?5.7:6.25;
  const bed=bank?repeat(bank,x/repeatSize,z/repeatSize):0x817d76;
  const sediment=bank?repeat(bank,x*.51+.19,z*.47-.62):bed;
  const grain=decode[bed&255]*.24+decode[(bed>>>8)&255]*.62+decode[(bed>>>16)&255]*.14;
  const fleck=decode[sediment&255]*.31+decode[(sediment>>>8)&255]*.53+decode[(sediment>>>16)&255]*.16;
  const edge=ease((coverage+(.85-coverage*.74)*((grain-.214)*2.36+(fleck-.208)*2.14)-.058)/.942);
  const fresnel=clamp(1+dot);
  const dust=deep?1:Math.max(.63,Math.min(1,.839+.68*(grain-.213)+.36*(fleck-.223)));
  // A near-vertical look reveals the road under a thin film of water.
  // Looking down the street still favours the reflected façades.
  const shallow=deep?0:1-ease((fresnel-.008)/.516);
  const f0=deep?.28:.34-.203*shallow;
  const reflect=dust*(f0+(.8-f0)*fresnel*fresnel)*edge;
  const bedLight=(edge-reflect)*.71*shallow;
  const silt=edge-reflect-bedLight;
  const w=(deep?.65:.71)*(1-edge+1.16*bedLight);
  const skyLight=deep?reflect:reflect*1.17;
  const red=(bed&255)*w+silt*((deep?45:68)+(sediment&255)*.14)+(env&255)*skyLight*.98;
  const green=((bed>>>8)&255)*w*(deep?1.06:.96)+silt*((deep?56:65)+((sediment>>>8)&255)*.14)+((env>>>8)&255)*skyLight;
  const blue=((bed>>>16)&255)*w*(deep?.81:.91)+silt*((deep?33:61)+((sediment>>>16)&255)*.14)+((env>>>16)&255)*skyLight*1.03;
  if(glint&&edge>0){
    glint*=edge;
    return pack(shimmer(red,.89*glint),shimmer(green,.979*glint),shimmer(blue,1.03*glint));
  }
  return pack(red,green,blue);
}
function lightLut(density){
  const values=new Float32Array(2048);
  for(let i=0;i<values.length;i++) {
    const d=i*density*.125;
    values[i]=.984*(1-Math.exp(-d*d));
  }
  return values;
}

// Four coefficients per luminance step. Exposure follows the camera, not
// the current composition: no pulsing as a dark prop crosses the viewport.
function exposureCurve(f,area,x,z,scale){
  if(f.tone&&f.toneX===x&&f.toneZ===z&&f.toneScale===scale&&f.toneChapel===area.chapel)return f.tone;
  f.toneX=x;f.toneZ=z;f.toneScale=scale;f.toneChapel=area.chapel;
  const tone=f.tone??=new Float32Array(1024);
  const street=Math.max(area.street*.96,area.alley*.68,
    roomAt(x,z,-23,-7,-20.4,-1.7,4.2)*.67,
    roomAt(x,z,-9,10,-12,14,7)*.53);
  const grove=Math.max(area.grove,area.clearing),park=area.park*(1-grove);
  const inner=Math.max(area.hall,area.chapel);
  f.day=street;
  for(let i=0;i<256;i++){
    const y=i/255;
    const bell=4*y*(1-y);
    const mid=bell*smooth(.068,.4,y)*(1-smooth(.56,.94,y));
    const delta=y-(.259-.011*area.alley);
    const rise=1.018*street*y*Math.max(0,1-y/.938)*delta/Math.sqrt(delta*delta+.0079);
    const base=rise>0?rise*.85:0;
    const sun=base+park*.072*mid+grove*.025*mid;
    const shade=(rise-base)/Math.max(.001,y)
      -.46*park*(1-smooth(.201,.416,y))
      -.909*grove*(1-smooth(.158,.550,y))
      -inner*((.52+.22*area.chapel)*(1-smooth(.10,.39,y))+.044);
    const gray=.055*street+.054*park+.028*inner+.018*grove;
    const lift=sun+gray*y-bell*.022*area.alley;
    const k=i*4;
    // The north light bounces off the floorboards and plaster.
    const timber=area.hall*y*(1-smooth(.55,.92,y));
    const copper=area.chapel*bell*(1-.96*y);
    // Keep the display-referred highlight roll-off of luminous panes
    // and sky even on the 8-bit path. Exposure stays live on dark detail.
    const knee=Math.min(1,1.22*y);
    const response=scale<1
      ? .978*smooth(.43-.18*inner,.867,y)-(.41+.17*inner)*(1-smooth(.073,.439,y))
      : .864*knee*knee*(3-2*knee);
    const gain=1/(1+(scale-1)*response);
    tone[k]=Math.max(.05,1+shade-gray-.085*area.hall*(1-smooth(.08,.38,y)))*gain;
    tone[k+1]=255*gain*(lift+bell*(.019*area.alley-.009*park)+.044*timber+.074*copper);
    tone[k+2]=255*gain*(lift+bell*.006*area.alley-.025*timber-.009*copper);
    tone[k+3]=255*gain*(lift+bell*(.011*street-.003*area.alley+.023*park-.015*grove)-.056*timber-.049*copper);
  }
  return tone;
}

/** Grade in display space, retain hard depth at the edge of water and windows. */
export function finishLight(f,ctx,exposure) {
  const {pixels,depth,role,width:w,height:h,sky,shadows,water,pond,inv,quality}=f;
  const x0=inv[12],y0=inv[13],z0=inv[14];
  const ax=inv[0]/f.fx,ay=inv[1]/f.fx,az=inv[2]/f.fx;
  const startX=ax*(.5-f.hw)-inv[8],startY=ay*(.5-f.hw)-inv[9],startZ=az*(.5-f.hw)-inv[10];
  const lampon=!!ctx.flashlight?.visible,elapsed=ctx.settings?.motion===false?0:(ctx.elapsed||0);
  const drops=rippleField(water,elapsed,x0,z0);
  const wakes=water?.ripples===pond?.ripples?drops:rippleField(pond,elapsed,x0,z0);
  const fog=ctx.scene.fog;
  const regions=localAir(x0,z0);
  // Start adapting as the player looks through the open west portal.
  // Looking back toward the street still favours the exterior exposure.
  const inChapel=regions.chapel;
  if(ctx.settings?.lens)regions.chapel=Math.max(inChapel,
    roomAt(x0,z0,5.25,9.3,-15.4,-8.6,1.84)*smooth(.26,.88,-inv[8]));
  const scale=Math.max(.5,Math.min(1.7,(exposure/1.15)**.86));
  const tone=ctx.settings?.lens?exposureCurve(f,regions,x0,z0,scale):null;
  const density=(fog?.density||.016)*(1.062+regions.grove*(tone?.31:.12)+regions.hall*.64+(tone?f.day*.241:0));
  const denseOutside=regions.hall*.47;
  const optical=fog?prepareSoftwareVolume(f):null;
  const [vR,vG,vB]=VAPOR_DISPLAY;
  if(!f.fogLut||Math.abs(f.fogDensity-density)>.00013) {
    f.fogDensity=density;f.fogLut=lightLut(density);
  }
  const fogLut=f.fogLut;
  const mist=ctx.air?.mist||0;
  const fogR=fog?Math.sqrt(fog.color.r)*221+24+mist*5.1:221;
  const fogG=fog?Math.sqrt(fog.color.g)*221+24+mist*5.3:221;
  const fogB=fog?Math.sqrt(fog.color.b)*221+25+mist*3.4:224;
  // The clearing fills with a bank of pale air. Fold the low sky into
  // the same exposed, colour-graded mist as the most distant rooftops;
  // otherwise the boundary survives as a flat rectangle behind the leaves.
  let mR=fogR,mG=fogG,mB=fogB;
  if(mist&&tone){
    const i=Math.min(255,Math.max(0,(fogR*54+fogG*183+fogB*19+128)>>8))<<2;
    mR=mR*tone[i]+tone[i+1];mG=mG*tone[i]+tone[i+2];mB=mB*tone[i]+tone[i+3];
  }
  // The sky already has its display white point, like the depth-1
  // background in the HDR lens. Changing aperture should not turn it gray.
  const skyScale=tone?1:scale;
  const paneGain=1.09-.13*regions.hall-(tone?.139*regions.chapel:0);
  const shine=quality>0&&shadows, lampStrength=lampon?1:0;
  const room=x0>5.8&&x0<30.2&&z0>-20.2&&z0<-3.8?2:
    x0>-19.2&&x0<-3.8&&z0>-33.2&&z0<-18.8?1:0;
  // Reuse a lit pixel only when both the fixed colour and depth won.
  // Never retain water, moving geometry, sky, bloom, dust or a torch from
  // an earlier frame. A new light, grade or fog invalidates every sample.
  const plate=f.plate?.current?f.plate:null;
  if(plate){
    if(plate.lightDirty||plate.tone!==tone||plate.fogLut!==fogLut||plate.lampon!==lampon||
       plate.fogR!==fogR||plate.fogG!==fogG||plate.fogB!==fogB||plate.mist!==mist||plate.scale!==scale){
      Object.assign(plate,{tone,fogLut,lampon,fogR,fogG,fogB,mist,scale});
      plate.colors.fill(0);plate.lightDirty=false;
    }
  }
  let k=0;
  for(let y=0;y<h;y++) {
    const off=(f.hh-y-.5)/f.fy;
    let rx=startX+inv[4]*off,ry=startY+inv[5]*off,rz=startZ+inv[6]*off;
    const vaporRow=optical?.indexesY[y],vaporWeight=optical?.ratiosY[y];
    for(let x=0;x<w;x++,k++,rx+=ax,ry+=ay,rz+=az) {
      const q=depth[k];
      if(q===0) {
        const col=skyAt(sky,rx,ry,rz);
        if(mist){
          const height=ry/Math.sqrt(rx*rx+ry*ry+rz*rz);
          const haze=mist*.58*(1-ease((height-.22)/.61));
          const gain=(1-haze)*skyScale,light=haze*scale;
          pixels[k]=pack((col&255)*gain+mR*light,(col>>>8&255)*gain+mG*light,(col>>>16&255)*gain+mB*light);
        }else if(skyScale===1)pixels[k]=col;
        else pixels[k]=pack((col&255)*skyScale,((col>>>8)&255)*skyScale,((col>>>16)&255)*skyScale);
        continue;
      }
      const col=pixels[k],kind=role[k]&15,d=1/q;
      const fixed=plate && kind!==TILE.water && kind!==TILE.pond &&
        plate.depth[k]===q && plate.pixels[k]===col && plate.role[k]===role[k];
      if(fixed&&plate.colors[k]){pixels[k]=plate.colors[k];continue;}
      let r=col&255,g=(col>>>8)&255,b=(col>>>16)&255;
      const X=x0+rx*d,Y=y0+ry*d,Z=z0+rz*d;
      const radial=rx*rx+ry*ry+rz*rz;
      if(kind===TILE.water||kind===TILE.pond){
        const deep=kind===TILE.pond;
        const reflection=reflectWater(deep?pond:water,sky,rx,ry,rz,X,Z,deep,role[k]>>4,r/255,elapsed,deep?wakes:drops,d/f.fx,f.still);
        r=reflection&255;g=(reflection>>>8)&255;b=(reflection>>>16)&255;
      } else if(kind===TILE.floor) {
        const gain=floorGain(f.floors,X,Z);
        r*=(gain&255)/128;g*=((gain>>>8)&255)/128;b*=(gain>>>16)/128;
      } else if(shine&&kind!==TILE.room&&kind!==TILE.window&&kind!==TILE.noShade&&d<68) {
        const amount=shadeAt(shadows,X,Y,Z);
        const shade=amount*(kind===TILE.foliage?.39:.43);
        r*=1-shade;g*=1-shade*.94;b*=1-shade*.78;
      }
      if(kind===TILE.shore||kind===TILE.slick){
        // The narrow join between liquid and ground slopes 3 mm toward
        // the dry side. At the high edge use the same unlit bed as the
        // water to avoid an angular outline in shadow and at close range.
        const deep=kind===TILE.shore,bank=(deep?pond:water)?.bank;
        const f=ease((Y-(deep?.00912:.01512))/.00279);
        if(bank&&f>0){
          const size=deep?5.7:6.25,bed=repeat(bank,X/size,Z/size);
          const light=deep?.65:.71;
          r+=((bed&255)*light-r)*f;
          g+=((bed>>>8&255)*light*(deep?1.06:.96)-g)*f;
          b+=((bed>>>16&255)*light*(deep?.81:.91)-b)*f;
        }
      }
      if(kind===TILE.glass) {
        const rim=.16+Math.min(.18,Math.max(0,ry)*.44);
        r+=rim*82;g+=rim*105;b+=rim*120;
      }
      if(lampon&&d<18){
        const edge=clamp(1-(radial-1)*3.58);
        const strength=lampStrength*edge*edge*(3-2*edge)/(1+d*d*.057);
        r+=strength*(38+r*.70);g+=strength*(35+g*.67);b+=strength*(29+b*.60);
      }
      if(kind===TILE.floor&&room===2&&Y<.25&&Y>.1&&quality>0&&(rx>.03||rz<-.03)){
        const gain=glaze(f.floors.chapel,X,Y,Z,rx,ry,rz,radial,col&255);
        if(gain>0){
          r=shimmer(r,gain);g=shimmer(g,gain*.615);b=shimmer(b,gain*.252);
        }
      }
      if(kind===TILE.floor&&room===1&&quality>0&&(rx>.03||rz<-.03)){
        const gain=homeGlaze(f.floors.home,X,Y,Z,rx,ry,rz,radial,col&255)*(quality===1?.67:1);
        if(gain>0){
          r=shimmer(r,gain*.907);g=shimmer(g,gain*.796);b=shimmer(b,gain*.558);
        }
      }
      const shelter=(Z<-34&&Z> -43.9&&(kind===TILE.foliage||kind===TILE.solid))?canopyShelter(X,Y,Z):0;
      if(shelter){r*=1-.433*shelter;g*=1-.386*shelter;b*=1-.328*shelter;}
      const distance=d*Math.sqrt(radial);
      let air=fogLut[Math.min(2047,(distance*8)|0)];
      if(denseOutside>0&&Z>=-29.5&&(kind===TILE.room||kind===TILE.floor||kind===TILE.foliage)){
        air*=1-1.27*denseOutside;
        g*=1-.082*denseOutside;b*=1-.124*denseOutside;
      }
      if(denseOutside>0&&Z< -29.3&&kind!==TILE.room&&kind!==TILE.window&&kind!==TILE.floor){
        air+=denseOutside*clamp((-29.3-Z)*.25)*(1-air);
      }
      if(inChapel>0&&Z< -20.1&&kind!==TILE.room&&kind!==TILE.window&&kind!==TILE.floor){
        air+=.632*inChapel*clamp((-20.1-Z)*.35)*(1-air);
      }
      if(mist&&air>.8)air+=mist*.006*ease((air-.8)/.184);
      r+=(fogR-r)*air;g+=(fogG-g)*air;b+=(fogB-b)*air;
      // The moist layer is in world space, just as in the HDR lens. Air
      // already nearly opaque does not need another per-pixel integration.
      if(optical&&d>3&&air<.982&&kind!==TILE.room&&kind!==TILE.window&&kind!==TILE.floor){
        const vapor=sampleSoftwareVolume(optical,x,y,d,vaporRow,vaporWeight)*(1-ease((air-.891)/.091));
        if(vapor>0){r+=(vR-r)*vapor;g+=(vG-g)*vapor;b+=(vB-b)*vapor;}
      }
      if(mist&&d<3.8&&kind===TILE.foliage){
        const low=1-.302*mist*(1-ease((d-1.04)/2.76));
        r*=low;g*=low;b*=low;
      }
      const lift=kind===TILE.window?paneGain:1;
      if(!tone){
        pixels[k]=pack(r*scale*lift,g*scale*lift,b*scale*lift);
        if(fixed)plate.colors[k]=pixels[k];
        continue;
      }
      const index=Math.min(255,Math.max(0,(r*54+g*183+b*19+128)>>8))<<2;
      const gain=tone[index],factor=scale*lift;
      pixels[k]=pack((r*gain+tone[index+1])*factor,(g*gain+tone[index+2])*factor,(b*gain+tone[index+3])*factor);
      if(fixed)plate.colors[k]=pixels[k];
    }
  }
  if(quality>0&&room)bloom(f,room===2,Math.max(regions.hall*(.19+.81*ease((z0+34)*.2)),Math.min(1,inChapel*3.1))*scale);
}

const veil=new Float32Array(769);
for(let i=0;i<veil.length;i++)veil[i]=1-Math.exp(-i*.00264);
// Work at 1/8 resolution. A spill around real lit apertures, rather than a
// screen-fixed glow, follows camera pitch and vanishes when a wall blocks it.
function bloom(f,chapel,sun) {
  const {width:w,height:h,pixels,role,depth}=f;
  const cols=Math.ceil(w/8),rows=Math.ceil(h/8),size=cols*rows;
  if(!f.glow || f.glow.length!==size) {
    f.glow=new Float32Array(size);f.blur=new Float32Array(size);
  }
  if(!chapel&&f.coolGlow?.length!==size)f.coolGlow=new Float32Array(size);
  const glow=f.glow,blur=f.blur,cool=chapel?null:f.coolGlow;
  glow.fill(0);
  cool?.fill(0);
  for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2) {
    const i=y*w+x,p=pixels[i],brightness=(((p&255)+((p>>>8)&255))*.5-151);
    if(brightness<=0)continue;
    const power=(role[i]===TILE.window?1:depth[i]<.075?.42:.18)*(chapel?1:.64);
    glow[(y>>3)*cols+(x>>3)]+=brightness*power/16;
  }
  for(let k=0;k<3;k++){
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      const i=y*cols+x;
      blur[i]=(glow[i]+glow[y*cols+Math.max(0,x-1)]+glow[y*cols+Math.min(cols-1,x+1)]+
        glow[y*cols+Math.max(0,x-3)]+glow[y*cols+Math.min(cols-1,x+3)])*.2;
    }
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      const i=y*cols+x;
      glow[i]=(blur[i]+blur[Math.max(0,y-1)*cols+x]+blur[Math.min(rows-1,y+1)*cols+x]+
        blur[Math.max(0,y-3)*cols+x]+blur[Math.min(rows-1,y+3)*cols+x])*.2;
    }
  }
  if(sun>0)illuminateAir(f,chapel,glow,cols,rows,sun,cool);
  for(let y=0;y<h;y++) {
    const ry=Math.max(0,(y-3.5)*.125),iy=ry|0,ty=ry-iy,dy=Math.min(rows-1,iy+1)*cols;
    for(let x=0;x<w;x++){
      const rx=Math.max(0,(x-3.5)*.125),ix=rx|0,tx=rx-ix,dx=Math.min(cols-1,ix+1);
      const a=iy*cols,i=y*w+x,p=pixels[i];
      const wx=1-tx,wy=1-ty;
      const warm=(glow[a+ix]*wx+glow[a+dx]*tx)*wy+(glow[dy+ix]*wx+glow[dy+dx]*tx)*ty;
      const cold=cool?((cool[a+ix]*wx+cool[a+dx]*tx)*wy+(cool[dy+ix]*wx+cool[dy+dx]*tx)*ty):0;
      const b=warm+cold;
      if(b>.5){
        const air=veil[Math.min(768,Math.round((chapel?2.36:role[i]===TILE.foliage?.72:1.45)*b))];
        const r=p&255,g=p>>>8&255,blue=p>>>16&255;
        const tint=chapel?0:cold/b;
        pixels[i]=pack(r+(255-r)*air*(chapel?.99:.959-.054*tint),
          g+(255-g)*air*(chapel?.64:.826+.139*tint),
          blue+(255-blue)*air*(chapel?.333:.671+.226*tint));
      }
    }
  }
}
