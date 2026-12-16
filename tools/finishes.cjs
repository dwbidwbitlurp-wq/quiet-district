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
// Convex, chipped clasts. The nearest point alone is not enough: a fine
// grain can sit beside a much larger stone. Measure the signed edge of each
// candidate in a warped cell, then keep the one with the highest relief.
// Periodic IDs preserve both slope and colour where a repeat crosses a crack.
function aggregate(u,v,n,m,seed){
  const tx=u*n,ty=v*m,x=Math.floor(tx),y=Math.floor(ty);
  let edge=1,lift=0,hue=.5;
  for(let j=y-1;j<=y+1;j++)for(let i=x-1;i<=x+1;i++){
    const I=mod(i,n),J=mod(j,m);
    const dx=tx-(i+.1+.8*rand(I,J,seed));
    const dy=ty-(j+.1+.8*rand(I,J,seed+1));
    if(Math.abs(dx)>.58||Math.abs(dy)>.58)continue;
    const size=rand(I,J,seed+2);
    const a=dx+dy*(rand(I,J,seed+3)-.5);
    const b=dy*(.91+.49*rand(I,J,seed+4))-.14*dx;
    const radius=.064+.309*size*size;
    const distance=Math.max(Math.abs(a),Math.abs(b),Math.abs(a+b)*.65,Math.abs(a-b)*.783);
    const value=distance-radius;
    if(value>=edge)continue;
    edge=value;
    lift=sat(.64-.25*(a+b)/radius+.35*size);
    hue=rand(I,J,seed+5);
  }
  return {edge,lift,hue};
}

fields.asphalt = {
  w:1152,h:1152,bump:2.73,quality:90,
  sample(u,v,x,y) {
    // At 6.25 m a texel spans 5.4 mm. Keep binder, flint inclusions,
    // loose gravel and the broken edges of larger repairs at distinct scales.
    const broad=fbm(u,v,4,5,6,36),wear=fbm(u,v,8,7,5,16);
    const binder=fbm(u,v,44,48,4,93,.59),sand=fbm(u,v,122,127,3,39,.63);
    const fine=rand(x,y,28),dust=rand(x,y,17);
    const wx=u+.055*(fbm(u,v,6,9,6,53,.59)-.5)+.0041*(binder-.5)+.0017*(fine-.5);
    const wy=v+.052*(fbm(u,v,7,8,6,42,.61)-.5)+.0043*(sand-.5)+.0015*(dust-.5);
    const plates=cells(wx,wy,5,7,37),chips=cells(wx,wy,17,15,12);
    const weather=smooth(.29,.64,wear+.46*(binder-.5)+.29*(sand-.5));
    const width=.0024+.019*weather*(.58+.91*binder);
    const crack=smooth(width*1.72,width*.26,plates.edge)*smooth(.224,.512,broad+.31*(wear-.5));
    const spall=smooth(width*4.8+.006,width*.88,plates.edge)*weather;
    const pulse=fbm(u,v,4,6,5,178)+.27*(binder-.5);
    const links=smooth(.499,.747,pulse+spall*.316)*smooth(.033,.004, chips.edge);
    const cut=Math.max(crack,links*.89);
    const rim=smooth(.017,.002,Math.abs(plates.edge-2.41*width))*(1-crack)*weather;
    const chip=aggregate(u+.0013*(binder-.5),v+.0017*(sand-.5),172,165,207);
    const core=smooth(.085,-.046,chip.edge),lip=smooth(.147,.011,chip.edge)-core;
    const stone=core*(.41+.81*weather);
    const freckles=smooth(.78,.97,fine*.56+rand(x>>1,y>>1,41)*.44);
    const pock=smooth(.19,.035,dust*.67+fine*.33)*(.4+.8*weather);
    const damp=smooth(.41,.69,1-broad+.24*(binder-.5)+.17*spall);
    const grit=45*(binder-.5)+56*(sand-.5)+25*(fine-.5)+18*(dust-.5);
    const gravel=stone*((chip.hue-.42)*67+chip.lift*26)-lip*12;
    const tone=124+(broad-.5)*53+(wear-.5)*26+(plates.c-.5)*7.4+
      grit+gravel+freckles*35-pock*36+14*rim-12*spall-65*cut;
    const iron=fbm(u,v,6,9,5,97);
    // Warm weathered shoulders and a cooler, washed charcoal binder. Keep
    // green growth local to moist joints, not a green cast across the road.
    const warm=smooth(.36,.66,iron+.44*(wear-.5));
    let rgb=grad([tone-.8,tone+1,tone+1.6],[tone+11,tone+4,tone-5],warm);
    rgb=grad(rgb,[tone*.73+4,tone*.767+5,tone*.76+6],damp*.68);
    const moss=smooth(.589,.792,fbm(u,v,12,11,6,117)+fine*.079+spall*.159);
    rgb=grad(rgb,[tone*.64+13,tone*.68+12,tone*.43+11],moss);
    const h=.271*wear+.188*binder+.139*sand+.016*plates.c+.076*stone*chip.lift
      -.014*lip+.049*rim-.061*spall-.228*cut-.049*pock+.051*(fine-.5);
    return [...rgb,h];
  }
};
fields.brick = {
  w:1024,h:768,bump:3.3,quality:90,
  sample(u,v,x,y) {
    const fine=rand(x,y), mid=fbm(u,v,41,26,4,73), low=fbm(u,v,5,5,6);
    const ox=.0040*(fbm(u,v,14,9,6,82,.61)-.5)+.00071*(fine-.5);
    const oy=.0051*(fbm(u,v,4,13,6,11,.48)-.5)+.00091*(fine-.5)+.0014*(mid-.5);
    const sy=(v+oy)*24, row=mod(Math.floor(sy),24), ix=(u+ox)*10+(row%2)*.5+(rand(row,4,20)-.5)*.117;
    const col=mod(Math.floor(ix),10),a=frac(ix), b=frac(sy);
    const mortar=Math.min(Math.min(a,1-a)*3.25,Math.min(b,1-b));
    const flaw=fbm(u,v,88,62,3,16),chip= .035*smooth(.55,.74,flaw)+.025*smooth(.6,.81,mid);
    const edge=smooth(.064+chip,.026,mortar);
    const bevel=smooth(.128+chip,.050,mortar);
    const hue=rand(col,row,9),s=rand(col,row,77),split=rand(col,row,91);
    const stains=fbm(u,v,23,3,4,19,.63),stripe=fbm(u,v,130,9,3,24,.6);
    const damp=.63*smooth(.45,.69,stains+stripe*.085-.04+.32*(low-.5))+.28*smooth(.57,.74,mid);
    const salts=fbm(u,v,6,5,5,96)+.32*(flaw-.5)+.08*(fine-.5);
    const chalk=smooth(.465,.725,salts);
    const pore=smooth(.74,.867,flaw+.093*(fine-.5));
    const kiln=smooth(.03,.87,hue);
    const irr=(fine-.5)*17+(flaw-.5)*32+(mid-.5)*52+(low-.5)*24;
    let rgb=add(grad([142,84,59],[207,150,108],kiln),(s-.5)*33+irr);
    // Lime bloom sits on the face, fresh bedding is granular and the
    // old bevel retains the kiln-fired edge. Each remains legible at mips.
    rgb=grad(rgb,add([197,178,142],irr),chalk*.42);
    rgb=grad(rgb,add([162,133,109],irr),bevel*.44);
    const jointTone=grad([126,119,102],[187,177,153],smooth(.23,.72,stains+low*.07));
    rgb=grad(rgb,add(jointTone,irr*.84),edge*.98);
    const undercut=smooth(.894,.978,b)*(1-edge);
    const catchLight=smooth(.103,.035,b)*(1-edge);
    const mark=(a*.76 + .13+.17*(split-.5) +.27*(mid-.5));
    const fiss=split>.78 ? smooth(.031,.008,Math.abs(b-mark))*smooth(.231,.05,Math.abs(a-.47))*smooth(.42,.60,flaw):0;
    rgb=add(rgb,13*catchLight-33*undercut-19*bevel-36*damp-44*fiss-24*pore*(1-edge));
    const h=.55+.125*(mid-.5)+.147*(flaw-.5)+.047*(s-.5)-.31*edge-.10*bevel-.17*fiss-.053*pore+.018*fine;
    return [...rgb,h];
  }
};
// A pale clay variant for the old silk works in the side passage.
fields.lime = {
  w:1024,h:768,bump:0,quality:88,
  sample(u,v,x,y) {
    const [r,g,b]=fields.brick.sample(u,v,x,y);
    const dust=rand(x,y,551)-.5;
    const stone=fbm(u,v,5,5,6,329,.61),mottle=fbm(u,v,32,28,5,719,.55);
    const wash=fbm(u,v,8,5,5,331)+.36*(mottle-.5)+.04*dust+.27*(stone-.5);
    const lost=smooth(.38,.57,wash);
    const loose=smooth(.046,.011,Math.abs(wash-.433));
    const seep=smooth(.50,.73,fbm(u,v,41,6,4,403)+.44*(stone-.5)+.31*(mottle-.5));
    const luma=r*.36+g*.51+b*.13;
    const clay=add([r*.76+luma*.24+24,g*.73+luma*.27+20,b*.77+luma*.23+14],dust*7);
    const pale=add([202,188,166],(luma-137)*.58+18*(stone-.5)+16*(mottle-.5));
    // The thin lime coat is mostly absorbed in the porous facing. Keep
    // opening edges visible without turning the wall into bright camouflage.
    let rgb=grad(pale,clay,.19+lost*.54);
    rgb=grad(rgb,add([171,157,127],(luma-134)*.42),seep*.26);
    rgb=add(rgb,loose*6-seep*(6+9*lost));
    return [...rgb,0];
  }
};
fields.render = {
  w:768,h:768,bump:1.75,quality:88,
  sample(u,v,x,y) {
    const fine=rand(x,y,12),mid=fbm(u,v,19,19,6,17),wash=fbm(u,v,7,7,5,32),micro=fbm(u,v,103,103,3,22);
    const water=fbm(u,v,31,3,6,74),drip=fbm(u,v,100,6,3,26);
    const strain=smooth(.50,.75,water+.38*(drip-.5)+.35*(wash-.5));
    const runoff=smooth(.61,.71,fbm(u,v,65,4,4,921)+.49*(water-.5)+.34*(mid-.5));
    const rot=smooth(.61,.72,wash+(fine-.5)*.09+(mid-.5)*.67+(micro-.5)*.15);
    const pit=smooth(.67,.81,micro+(fine-.5)*.19);
    const plate=cells(u+.022*(mid-.5),v-.024*(mid-.5),6,6,64);
    const substrate=fbm(u,v,8,8,6,331,.61)+.41*(mid-.5)+.14*(micro-.5)+.03*(fine-.5);
    const loss=smooth(.608,.641,substrate);
    const lip=smooth(.018,.006,Math.abs(substrate-.602))*(1-loss);
    const crack=smooth(.021,.006,plate.edge)*smooth(.49,.70,water+.34*(wash-.5));
    const deposits=smooth(.46,.725,micro*.28+wash*.52+mid*.2)*(.25+.75*rot);
    const tone=223+(fine-.5)*13+(wash-.5)*35+(mid-.5)*34+(micro-.5)*25-27*strain-37*runoff-29*pit-30*rot-47*crack+12*lip;
    let rgb=grad([tone+4,tone+1,tone-4],[tone*.80,tone*.785,tone*.731],loss*.87);
    rgb=grad(rgb,[207,207,189],deposits*.42);
    return [...rgb,.12*wash+.20*mid+.129*micro+.031*fine-.14*pit-.16*rot-.19*crack-.20*loss+.040*lip];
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
// Paint in strata rather than mixing a single brown paint with a grey one.
// A rain-worn fleck can pass through chalked clearcoat, primer and dark
// undercut metal before it reaches the granular earth-coloured oxide.
function carPaint(u,v,x,y,age) {
  const chalk=fbm(u,v,5,4,6,283,.61),spotted=fbm(u,v,19,21,5,17,.59);
  const sway=.0023*Math.sin(v*Math.PI*10+u*Math.PI*14);
  const rivulet=fbm(u+sway,v,108,7,4,990,.58),drain=fbm(u+sway,v,57,5,5,761,.67);
  const grit=rand(x,y,48)-.5,pore=fbm(u,v,123,82,3,548,.55)-.5;
  const dry=smooth(.392,.716,chalk+.24*(spotted-.5)+.28*(rivulet-.5));
  const wet=smooth(.508,.784,drain+.33*(chalk-.5)+.25*(rivulet-.5));
  const shifts=fbm(u+.111*age,v+.233*age,18,14,5,67,.64);
  const threshold=blend(.729,.611,age);
  const crust=shifts+.278*(spotted-.5)+.229*(chalk-.5)+.17*(drain-.5)+.094*pore+.069*grit;
  const peeled=smooth(threshold,threshold+.036,crust);
  const primer=smooth(threshold-.035,threshold+.004,crust)*(1-peeled);
  const rim=smooth(.025,.003,Math.abs(crust-threshold-.021))*(1-.88*smooth(.76,1,peeled));
  const trace=smooth(.019,.006,Math.abs(frac((u+v*.061)*159)-.5))*
    smooth(.57,.74,fbm(u,v,35,13,4,329,.62))*(.43+.57*dry);
  const pit=smooth(.097,.205,pore+grit*.18)*(.19+.81*peeled);
  const surface=245-25*dry-40*wet-11*age+27*(spotted-.5)+14*(rivulet-.5)+17*grit+13*pore;
  const nickel=add([168,160,139],(rivulet-.5)*43+grit*31);
  const oxide=grad(add([91,53,35],32*pore),add([175,109,66],grit*30),
    smooth(.348,.66,spotted-.51*pore+grit*.22));
  let rgb=[surface,surface-3.5*wet+1.5,surface-9*wet+3.1*dry];
  rgb=grad(rgb,nickel,primer*.74);
  rgb=grad(rgb,oxide,peeled);
  rgb=add(rgb,21*trace-19*rim-21*pit);
  const height=.14*pore+.036*grit+.035*(rivulet-.5)-.196*peeled-.072*rim-.11*pit-.021*trace;
  return [...rgb,height];
}
fields.auto = {w:768,h:512,bump:0,quality:88,sample:(u,v,x,y)=>carPaint(u,v,x,y,.91)};
fields.enamel = {w:768,h:512,bump:1.28,quality:89,sample:(u,v,x,y)=>carPaint(u,v,x,y,.21)};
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
  w:768,h:768,bump:0,quality:89,
  sample(u,v,x,y) {
    const broad=fbm(u,v,4,6,7,19,.58),clods=fbm(u,v,15,14,6,61,.64);
    const grain=fbm(u,v,56,57,4,5),sand=rand(x,y,3),dust=rand(x,y,26);
    const wx=u+.024*(clods-.5)+.005*(grain-.5),wy=v+.018*(broad-.5)+.008*(clods-.5);
    const stones=aggregate(wx,wy,77,64,126);
    const rock=smooth(.08,-.034,stones.edge)*smooth(.32,.61,broad+.33*(clods-.5));
    const contact=smooth(.139,.021,stones.edge)*(1-rock);
    const crust=cells(wx,wy,25,24,17);
    const joint=smooth(.071,.011,crust.edge)*smooth(.46,.693,clods-.172*(broad-.5));
    const damp=smooth(.31,.659,1-broad+.27*(grain-.5)+.071*joint);
    const tuft=fbm(wx,wy,9,12,6,88)+.25*(grain-.5)+.11*(sand-.5);
    const moss=smooth(.28,.65,tuft-.126*(clods-.5));
    const light=(broad-.5)*41+(clods-.5)*54+(grain-.5)*67+(sand-.5)*32+(dust-.5)*16;
    const clay=[122,102,79],green=[91,104,57];
    let rgb=add(grad(clay,green,moss),light-21*damp-17*joint-16*contact);
    const ochre=fbm(wx,wy,131,31,3,99,.48);
    const straw=smooth(.756,.879,ochre+.143*(dust-.5))*smooth(.32,.648,broad);
    rgb=grad(rgb,add([166,144,89],light*.7),straw*.76);
    const colour=grad([87,78,67],[172,163,148],stones.hue);
    rgb=grad(rgb,add(colour,(stones.lift-.64)*44+light*.37-15*damp),rock);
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
