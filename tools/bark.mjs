/**
 * Original tileable bark, synthesized entirely from periodic fields.
 * The relief, eroded latewood plates, knots and lichen are baked together
 * so a tree needs only one texture lookup in both renderers.
 */
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {random,hash,smooth,mix,clamp} from '../dist/atmosphere/math.js';
const {createCanvas,loadImage}=createRequire(import.meta.url)('@napi-rs/canvas');
const width=448,height=768,count=width*height;
const rng=random(0xd37048);
const canvas=createCanvas(width,height);
const ctx=canvas.getContext('2d',{alpha:false});
const img=ctx.createImageData(width,height);
const topography=new Float32Array(count);
const albedo=new Float32Array(count);
const moss=new Float32Array(count);
const lichen=new Float32Array(count);
const wrap=(a,n)=>((a%n)+n)%n;
function noise(u,v,nx,ny,seed=9617){
  const x=u*nx,y=v*ny,i=Math.floor(x),j=Math.floor(y);
  const a=wrap(i,nx),b=wrap(i+1,nx),c=wrap(j,ny),d=wrap(j+1,ny);
  const s=smooth(0,1,x-i),t=smooth(0,1,y-j);
  return mix(mix(hash(a,c,seed),hash(b,c,seed),s),mix(hash(a,d,seed),hash(b,d,seed),s),t)-.5;
}
function plates(u,v,nx,ny,seed){
  const x=u*nx,y=v*ny,l=Math.floor(x),h=Math.floor(y);
  let first=10,second=10,shade=0;
  for(let i=l-1;i<=l+1;i++)for(let j=h-1;j<=h+1;j++){
    const a=wrap(i,nx),b=wrap(j,ny);
    const dx=x-i-.13-.74*hash(a,b,seed),dy=y-j-.06-.88*hash(a,b,seed+7);
    const d=dx*dx+dy*dy;
    if(d<first){second=first;first=d;shade=hash(a,b,seed+34)-.5;}
    else if(d<second)second=d;
  }
  return [Math.sqrt(second)-Math.sqrt(first),shade];
}
const knots=[[.19,.25,.033,.026],[.72,.59,.041,.039],[.39,.87,.016,.018],
  [.58,.112,.018,.014],[.83,.863,.025,.02]];
for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const at=x+y*width,u=(x+.5)/width,v=(y+.5)/height;
  const waviness=noise(u,v,7,5)+noise(u,v,17,13,425)*.46+noise(u,v,56,39)*.17;
  const erode=noise(u,v,62,81,73)+noise(u,v,107,139)*.52+noise(u,v,184,212,566)*.3;
  let a=u+waviness*.057+noise(u,v,4,2,12)*.042+erode*.009;
  const b=v+noise(u,v,6,9,13)*.045+noise(u,v,32,28,21)*.019+erode*.011;
  let ring=0,scar=0;
  for(const [kx,ky,w,h] of knots){
    const dx=u-kx,dy=v-ky;
    if(Math.abs(dx)>w*3||Math.abs(dy)>h*3)continue;
    const d=Math.hypot(dx/w,dy/h)+waviness*.12+erode*.09;
    const guard=1-smooth(.2,2.7,d);
    a-=dx*guard;
    ring+=(Math.sin(d*17)+.45*Math.sin(d*29))*guard;
    scar+=1-smooth(.23,.94,d);
  }
  const [big,tone]=plates(a,b,19,6,2106);
  const [small,pigment]=plates(a+waviness*.011,b,41,12,10543);
  const gap=smooth(.008,.144,big);
  const splinter=smooth(.02,.19,small);
  const grain=noise(a,b,57,9)+noise(a,b,111,24,17)*.64+noise(a,b,196,54,46)*.39;
  const scratch=smooth(-.32,.11,grain+waviness*.45);
  const split=noise(a,b,38,19,369);
  const vein=noise(a,b,101,41,336);
  const lump=noise(a,b,17,9,280);
  const fiber=noise(a,b,265,90,84);
  const raised=.21*Math.sqrt(big)+.31*gap+.17*scratch+.23*splinter*(.6+.5*split);
  topography[at]=raised+.24*lump+.17*grain+.089*vein+.055*fiber+.054*erode+
    .044*ring-.27*scar+(.112*tone+.071*pigment)*gap;
  albedo[at]=.84+.37*(raised-.38)+.24*grain+.17*split+.13*vein+.16*erode+.22*tone*gap+
    .17*pigment*splinter+.22*fiber+.075*ring-.33*scar+.16*noise(u,v,5,8,42);
  const humid=noise(u,v,6,9,83)+.67*noise(u,v,18,24,409)+.42*noise(u,v,47,63,183)+
    erode*.43+noise(u,v,198,287,551)*.45;
  moss[at]=smooth(.34,.66,humid+.13*grain);
  const patch=noise(u,v,11,21,671)+.48*noise(u,v,27,42,103)+.39*noise(u,v,79,141,452)+
    .29*noise(u,v,176,183,304)+.29*erode;
  lichen[at]=smooth(.43,.58,patch)*(.74+.26*noise(u,v,269,437,456));
}
const get=(x,y)=>topography[wrap(y,height)*width+wrap(x,width)];
for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=x+y*width,px=i*4;
  const nx=get(x+1,y)-get(x-1,y)+.31*(get(x+3,y)-get(x-3,y));
  const ny=get(x,y+1)-get(x,y-1)+.26*(get(x,y+3)-get(x,y-3));
  const grain=(rng()-.5)*.24;
  const shade=clamp(1+.69*nx+.66*ny+grain,.47,1.66);
  const dark=clamp(albedo[i],.18,1.48);
  const flake=98+noise(x/width,y/height,59,109,739)*43;
  const sap=clamp(1+grain*1.5,.6,1.4);
  const dry=lichen[i],wet=moss[i]*.79;
  img.data[px]=shade*mix(mix(128*dark,flake*.78*sap,wet),171,dry);
  img.data[px+1]=shade*mix(mix(113*dark,flake*.97*sap,wet),173,dry);
  img.data[px+2]=shade*mix(mix(99*dark,flake*.51*sap,wet),140,dry);
  img.data[px+3]=255;
}
ctx.putImageData(img,0,0);
const out=canvas.toBuffer('image/webp',81);
const src=await loadImage(out);
if(src.width!==width||src.height!==height)throw Error('Incorrect WebP dimensions.');
await writeFile(new URL('../dist/atmosphere/bark.webp',import.meta.url),out);
console.log('bark.webp',width+'×'+height,out.length,'bytes');
