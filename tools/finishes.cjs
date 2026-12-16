/**
 * Deterministic field-painted surfaces for Quiet District. No photo samples.
 * To re-bake: node tools/finishes.cjs [asphalt brick ...]
 * Requires Node and sharp. Outputs are distributed with the static game.
 */
'use strict';
const fs = require('node:fs');
const sharp = require('sharp');
const dir = process.env.QD_PRINT_OUT || require('node:path').resolve(__dirname, '../dist/street/surfaces');
fs.mkdirSync(dir,{recursive:true});
const sat = x => Math.max(0, Math.min(1, x));
const byte = f => Math.min(255, Math.max(0, Math.round(f)));
const frac = x => x-Math.floor(x);
const mod = (x,k) => (x%k+k)%k;
const blend = (a,b,f) => a+(b-a)*f;
const smooth = (a,b,t) => {const x=sat((t-a)/(b-a));return x*x*(3-2*x)};
const add = ([r,g,b],v) => [r+v,g+v,b+v];
const grad = ([r,g,b],c,f) => [blend(r,c[0],f),blend(g,c[1],f),blend(b,c[2],f)];
function rand(i,j,k=0) {
  let h=(Math.imul(i,338504367)^Math.imul(j,1031996637)^Math.imul(k,2654435761));
  h=Math.imul(h^(h>>>16),0x7feb352d);
  h=Math.imul(h^(h>>>15),0x846ca68b);
  return ((h^(h>>>16))>>>0)*2.3283064365386963e-10;
}
const tables = new Map();
function noise(u,v,n,m=n,seed=5) {
  const x = u*n, y = v*m, i=Math.floor(x),j=Math.floor(y);
  let a = x-i,b=y-j; a=a*a*(3-2*a);b=b*b*(3-2*b);
  const x0=mod(i,n),y0=mod(j,m),x1=(x0+1)%n,y1=(y0+1)%m;
  return blend(blend(rand(x0,y0,seed),rand(x1,y0,seed),a),blend(rand(x0,y1,seed),rand(x1,y1,seed),a),b);
}
function fbm(u,v,n,m=n,oct=6,seed=39,p=.55) {
  let f=0,s=0,w=1;
  for(let i=0;i<oct;i++){ f+=noise(u,v,n,m,seed+i*3)*w;s+=w;n*=2;m*=2;w*=p; }
  return f/s;
}
// A warped cellular field. The metric is distance to the nearest plate edge,
// rather than just distance to the nearest cell; clean cracks survive mipping.
function cells(u,v,n,m=n,seed=9) {
  let x=u*n,y=v*m,i=Math.floor(x),j=Math.floor(y);
  let d1=10,d2=10,c=0,id=0;
  for(let b=j-1;b<=j+1;b++)for(let a=i-1;a<=i+1;a++){
    let I=mod(a,n),J=mod(b,m);
    const dx=x-(a+.09+.82*rand(I,J,seed)),dy=y-(b+.09+.82*rand(I,J,seed+7));
    const d=dx*dx+dy*dy;
    if(d<d1){d2=d1;d1=d;c=rand(I,J,seed+25);id=I+J*n;}
    else if(d<d2)d2=d;
  }
  return {r:Math.sqrt(d1),edge:Math.sqrt(d2)-Math.sqrt(d1),c,id};
}
const fields={};
fields.asphalt = {
  w:1152,h:1152,bump:2.9,quality:90,
  sample(u,v,x,y) {
    const broad=fbm(u,v,3,3,6,36),detail=fbm(u,v,44,44,4,36);
    const grit=rand(x,y,28),dust=rand(x,y,17),wear=fbm(u,v,11,11,5,16);
    const wx=u+.047*(fbm(u,v,7,9,6,53,.59)-.5)+.0032*(grit-.5);
    const wy=v+.046*(fbm(u,v,7,8,6,42,.61)-.5)+.0031*(dust-.5);
    const slabs=cells(wx,wy,5,6),chips=cells(wx,wy,15,16,16);
    const splits=smooth(.3,.72,fbm(u,v,4,4,4,22))*smooth(.027,.002,chips.edge);
    const fissure=(.007+.041*smooth(.28,.65,wear))*(.45+.84*detail);
    const breaks=Math.max(smooth(fissure*1.9, fissure*.3, slabs.edge)*(.32+.68*smooth(.27,.53,broad)),splits);
    const rim=smooth(.02,.001,Math.abs(slabs.edge-2.0*fissure))*(1-breaks)*smooth(.33,.66,wear);
    const stones=rand(x>>1,y>>1,41)*.53+grit*.47;
    const wet=smooth(.42,.7,1-broad+detail*.32-.16+grit*.09-.045);
    const speck=(smooth(.75,.95,stones)-smooth(.23,.05,stones))*32;
    const gravel=fbm(u,v,121,121,3,54);
    const tone=146+(broad-.5)*68+(detail-.5)*63+(gravel-.5)*53+(wear-.5)*30+(slabs.c-.5)*10+(grit-.5)*32+speck+13*rim-83*breaks;
    const dry=[tone+7,tone+3,tone-4], mud=[tone*.65+12,tone*.62+12,tone*.53+12];
    const c=grad(dry,mud,wet*.81);
    const moss=smooth(.58,.78,fbm(u,v,5,5,6,117)+grit*.085+breaks*.082);
    const rgb=grad(c,[92,92,55],moss);
    const h=.29*wear+.28*detail+.18*gravel+.028*slabs.c-.39*breaks+.050*rim+.038*(grit-.5);
    return [...rgb,h];
  }
};
fields.brick = {
  w:1024,h:768,bump:3.3,quality:90,
  sample(u,v,x,y) {
    const fine=rand(x,y), mid=fbm(u,v,41,26,4,73), low=fbm(u,v,5,5,6);
    const ox=.004*(fbm(u,v,14,9,6,82,.61)-.5)+.00085*(fine-.5);
    const oy=.005*(fbm(u,v,4,13,6,11,.48)-.5)+.0011*(fine-.5)+.0014*(mid-.5);
    const sy=(v+oy)*24, row=mod(Math.floor(sy),24), ix=(u+ox)*10+(row%2)*.5+(rand(row,4,20)-.5)*.117;
    const col=mod(Math.floor(ix),10),a=frac(ix), b=frac(sy);
    const mortar=Math.min(Math.min(a,1-a)*3.25,Math.min(b,1-b));
    const flaw=fbm(u,v,88,62,3,16),chip= .035*smooth(.55,.74,flaw)+.025*smooth(.6,.81,mid);
    const edge=smooth(.060+chip,.017,mortar);
    const bevel=smooth(.115+chip,.045,mortar);
    const hue=rand(col,row,9),s=rand(col,row,77),split=rand(col,row,91);
    const stains=fbm(u,v,23,3,4,19,.63),stripe=fbm(u,v,130,9,3,24,.6);
    const damp=.65*smooth(.45,.69,stains+stripe*.085-.04+.32*(low-.5))+.28*smooth(.57,.74,mid);
    const chalk=smooth(.48,.71,fbm(u,v,6,5,5,96)+.32*(flaw-.5)+.08*(fine-.5));
    const irr=(fine-.5)*32+(flaw-.5)*42+(mid-.5)*78+(low-.5)*39;
    const base=grad([153,91,54],[210,160,103],hue);
    let rgb=add(base,(s-.5)*41+irr);
    // Lime bloom, disintegrated edges and dark bedding seams
    rgb=grad(rgb,add([205,187,154],irr),chalk*.4);
    rgb=grad(rgb,add([143,125,101],irr),bevel*.42);
    rgb=grad(rgb,add([172,159,131],irr),edge*.89);
    const bottom=smooth(.88,.947,b)*(1-edge);
    const top=smooth(.13,.04,b)*(1-edge);
    const mark=(a*.76 + .13+.17*(split-.5) +.27*(mid-.5));
    const fiss=split>.78 ? smooth(.029,.008,Math.abs(b-mark))*smooth(.19,.04,Math.abs(a-.47))*smooth(.42,.6,flaw):0;
    rgb=add(rgb,9*top-37*bottom-23*bevel-34*damp-49*fiss);
    const h=.5+.17*(mid-.5)+.205*(flaw-.5)+.09*(s-.5)-.27*edge-.11*bevel-.17*fiss+.03*fine;
    return [...rgb,h];
  }
};
// A pale clay variant for the old silk works in the side passage.
fields.lime = {
  w:1024,h:768,bump:0,quality:88,
  sample(u,v,x,y) {
    const [r,g,b]=fields.brick.sample(u,v,x,y);
    const grain=rand(x,y,551)-.5;
    const white=fbm(u,v,6,5,6,329)+.16*grain;
    const wash=smooth(.15,.83,white)*.44;
    const luma=r*.36+g*.51+b*.13;
    const base=add([r*.64+luma*.36+37,g*.6+luma*.4+31,b*.67+luma*.33+21],grain*8);
    return [...grad(base,add([219,194,163],(luma-132)*.72),wash),0];
  }
};
fields.render = {
  w:768,h:768,bump:1.75,quality:88,
  sample(u,v,x,y) {
    const gritty=rand(x,y,12),mid=fbm(u,v,19,19,6,17),wash=fbm(u,v,7,7,5,32),micro=fbm(u,v,103,103,3,22);
    const water=fbm(u,v,31,3,6,74),drip=fbm(u,v,100,6,3,26);
    const strain=smooth(.52,.72,water+.33*(drip-.5)+.35*(wash-.5));
    const spots=smooth(.55,.75,fbm(u,v,9,11,6,59)+.12*(gritty-.5)+.32*(mid-.5));
    const pit=smooth(.68,.74,micro+(gritty-.5)*.16);
    const rot=smooth(.61,.72,wash+(gritty-.5)*.12+(mid-.5)*.67+(micro-.5)*.15);
    const chips=cells(u+.021*mid,v-.017*mid,6,6,64);
    const crack=smooth(.031,.01,chips.edge)*smooth(.42,.64,water);
    const tone=231+(gritty-.5)*29+(wash-.5)*38+(mid-.5)*47+(micro-.5)*39-24*spots-43*strain-34*pit-65*rot-59*crack;
    const rgb=[tone,tone-4-3*rot,tone-10-10*spots];
    return [...rgb,.12*wash+.20*mid+.18*micro+.064*gritty-.21*pit-.32*rot-.18*crack];
  }
};
fields.metal = {
  w:768,h:768,bump:0,quality:88,
  sample(u,v,x,y){
    const base=fbm(u,v,6,6,6,99,.63),streak=fbm(u,v,74,6,4,51),grain=rand(x,y,73);
    const flake=fbm(u,v,41,41,5,31,.65),wear=fbm(u,v,12,12,5,90,.63);
    const crust=base+.34*(streak-.5)+.33*(flake-.5)+.13*(grain-.5)+.52*(wear-.5);
    const oxide=smooth(.606,.655,crust);
    const lip=smooth(.028,.003,Math.abs(crust-.609));
    const light=225-43*smooth(.52,.73,streak)+(grain-.5)*28+(flake-.5)*50+(base-.5)*32+(wear-.5)*30;
    const hot=grad([87,51,31],[201,126,60],sat((flake-.21)*1.69+(grain-.5)*.26));
    const paint=grad([light,light-.5,light-3],hot,oxide);
    return [...add(paint,-28*lip-33*smooth(.65,.85,crust)),0];
  }
};
fields.auto = {
  w:768,h:512,bump:0,quality:88,
  sample(u,v,x,y) {
    const s=fbm(u,v,82,5,5),h=fbm(u,v,5,3,6,93,.7),b=fbm(u,v,25,22,4,17,.57),g=rand(x,y,48);
    const gloss=smooth(.5,.71,s+.44*(h-.5));
    const silt=smooth(.52,.75,h+(b-.5)*.37);
    const c=239+(s-.5)*31+(g-.5)*35+(h-.5)*72+(b-.5)*53-23*gloss-51*silt;
    const corrosion=smooth(.63,.677,fbm(u,v,16,11,6,67,.63)+(h-.5)*.35+(b-.5)*.37+(g-.5)*.11);
    const base=grad([c,c-7*silt,c-11*silt],[151+65*(b-.5),88+38*(g-.5),51+23*(g-.5)],corrosion);
    return [...base,0];
  }
};
fields.enamel = {
  w:768,h:512,bump:1.04,quality:88,
  sample(u,v,x,y) {
    const grime=fbm(u,v,31,9,6,761), flow=fbm(u,v,170,7,5,990);
    const wash=fbm(u,v,4,4,6,283),fleck=rand(x,y,31),dirt=rand(x,y,55);
    const haze=smooth(.398,.716,wash+(grime-.5)*.49+(flow-.5)*.29);
    const powder=fbm(u,v,113,59,3,548),oxide=fbm(u,v,13,9,6,69,.673);
    const chip=oxide+(grime-.5)*.214+(wash-.5)*.293+(fleck-.5)*.079+(powder-.5)*.137;
    const cut=smooth(.665,.698,chip);
    const rim=smooth(.029,.002,Math.abs(chip-.662));
    const light=238-37*haze-19*rim+(grime-.5)*49+(flow-.5)*38+(dirt-.5)*25+(powder-.5)*32;
    let c=grad([light-1,light,light+3],[light,light-6,light-12],haze);
    c=grad(c,add([142,93,61],(oxide-.65)*91+(powder-.5)*72),cut);
    return [...c,.14*powder+.053*flow+.05*dirt-.251*cut-.093*rim];
  }
};
fields.tread = {
  w:384,h:192,bump:1.79,quality:86,
  sample(u,v,x,y) {
    const grain=rand(x,y,71)-.5,silt=fbm(u,v,11,6,5,601)-.5;
    const t=Math.abs(v-.5),f=(u+.078*t)*9;
    const row=(t<.12?0:t<.306?.37:.03);
    const track=smooth(.019,.01,Math.min(Math.abs(t-.106),Math.abs(t-.305)));
    const cross=smooth(.103,.061,Math.abs(frac(f+row)-.5));
    const notch=smooth(.027,.016,Math.abs(frac(f+row+.31+.045*Math.sin(v*Math.PI*52))-.5));
    const groove=Math.max(track,cross,notch*.53);
    const light=57-31*groove+23*silt+17*grain;
    return [light+2,light+2,light,.68-.283*groove+.077*grain+.16*silt];
  }
};
fields.soil = {
  w:768,h:768,bump:0,quality:87,
  sample(u,v,x,y) {
    const a=fbm(u,v,5,5,7,19,.58),b=fbm(u,v,14,14,6,61,.64),c=fbm(u,v,55,55,4,5),g=rand(x,y,3);
    const stones=cells(u+.00213*(c-.5),v+.00173*(b-.5),97,87,9);
    const pebbles=smooth(.19,.09,stones.r)*smooth(.32,.54,stones.c);
    const light=(a-.5)*54+(b-.5)*71+(c-.5)*68+(g-.5)*39+18*pebbles;
    const rgb=add(grad([121,112,84],[85,89,51],smooth(.32,.65,b)),light);
    return [...rgb,0];
  }
};
fields.timber = {
  w:768,h:384,bump:0,quality:86,
  sample(u,v,x,y) {
    let a=fbm(u,v,5,5,5),g=rand(x,y,12);
    const y2=v+.046*(a-.5)+.013*(noise(u,v,12,18)-.5);
    const streak=fbm(u,y2,4,91,4,17),grain=fbm(u,y2,20,147,3,93);
    const cut=smooth(.65,.76,grain+streak*.24-.11);
    const dark=smooth(.5,.75,fbm(u,y2,5,32,5,54)+(a-.5)*.4);
    const shade=(g-.5)*27+(a-.5)*46+(grain-.5)*79+(streak-.5)*106-47*cut-36*dark;
    return [...add([203,179,148],shade),0];
  }
};
fields.canvas = {
  w:384,h:384,bump:1.027,quality:87,
  sample(u,v,x,y) {
    // Uneven warp, dart folds and darker watermarks where cotton gathered.
    const warp=fbm(u,v,8,7,4,481,.57)-.5;
    const thread=rand(x,y,234)-.5;
    const band=(u+.021*warp+.008*(noise(u,v,19,24,7)-.5))*96;
    const weft=(v+.019*warp+.004*(noise(u,v,14,39,55)-.5))*96;
    const fibre=.49*Math.sin(band*2*Math.PI)+.41*Math.cos(weft*2*Math.PI);
    const wash=fbm(u,v,5,4,5,131,.59);
    const grain=fbm(u,v,91,36,3,121);
    const dirt=smooth(.52,.769,wash+warp*.18+.081*thread);
    const crease=fbm(u,v,9,21,4,534,.45);
    const fold=smooth(.117,.006,Math.abs(crease-.52))*smooth(.32,.68,wash);
    const value=237-22*fold+18*fibre+24*thread+41*(grain-.5)+39*warp-56*dirt;
    return [value,value-13*dirt,value-17*dirt, .061*fibre+.04*thread+.07*grain-.069*fold+.1*warp];
  }
};
fields.glass = {
  w:512,h:512,bump:0,quality:89,
  sample(u,v,x,y) {
    const streak=fbm(u,v,114,4,3,48),broad=fbm(u,v,12,7,4,59),grain=rand(x,y,2);
    const dirt=smooth(.55,.67,fbm(u,v,4,4,5,37)+(broad-.5)*.7+(grain-.5)*.09);
    const y0=.38+Math.sin(6*Math.PI*u)*.035+Math.cos(14*Math.PI*u)*.049+(broad-.5)*.28;
    const clear=smooth(y0+.18,y0-.15,v);
    const refl=smooth(.24,.04,Math.abs(frac(u+v*.39)-.43));
    const tone=139+47*clear+26*refl+38*(streak-.5)+64*(broad-.5)+16*(grain-.5)+19*dirt;
    return [tone-8,tone+2,tone+10,0];
  }
};
async function paint(name,field) {
  const {w,h,sample,bump,quality}=field;
  const pix=Buffer.alloc(w*h*3),norm=Buffer.alloc(w*h*3),height=new Float32Array(w*h);
  const t=Date.now();
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let [r,g,b,z]=sample((x+.5)/w,(y+.5)/h,x,y);
    const i=y*w+x;
    pix[i*3]=byte(r);pix[i*3+1]=byte(g);pix[i*3+2]=byte(b);height[i]=z;
  }
  const output=(pixels,id,q)=>sharp(pixels,{raw:{width:w,height:h,channels:3}})
    .webp({quality:q,effort:5,smartSubsample:true}).toFile(dir+'/'+id+'.webp');
  let done=await output(pix,name,quality);
  if (bump) {
    for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
      const o=(y*w+x)*3;
      const dx=(height[y*w+mod(x-1,w)]-height[y*w+mod(x+1,w)])*bump;
      // Image rows point down, tangent-space V points up.
      const dy=(height[mod(y+1,h)*w+x]-height[mod(y-1,h)*w+x])*bump;
      const r=127.5/Math.hypot(dx,dy,1);
      norm[o]=byte(127.5+dx*r);norm[o+1]=byte(127.5+dy*r);norm[o+2]=byte(127.5+r);
    }
    await output(norm,name+'-n',84);
  }
  console.info(name,done.width+'×'+done.height,Math.round(done.size/1024)+'KB',Date.now()-t+'ms');
}
(async()=>{
  const keys=process.argv.slice(2);
  for (const [k,v] of Object.entries(fields)) if(!keys.length||keys.includes(k))await paint(k,v);
})().catch(err=>{console.error(err);process.exit(1);});
