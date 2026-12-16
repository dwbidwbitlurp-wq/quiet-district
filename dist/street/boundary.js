/*
 * City limits are occupied space, not an abrupt end to the terrain. The
 * rusted utility gates sit on the solid callback volumes in layout.js; the
 * short garden parapet follows the controller extent itself. All wire, stone,
 * transoms and ivy are drawn from the same material pools as the street.
 */
import {PI,rng,tint,tile} from './forge.js';
import {sign} from './architecture.js';
const post=0x5c5849, iron=0x4c4a40, concrete=0xaba58e;

function anchor(b,r,x,h,s=.34) {
  const cap=0xbcb89d,shade=tint(concrete,r(.81,1.08));
  b.box('stone',shade,x,h*.49,-.103,s,h*1.024,s,31);
  b.box('stone',tint(shade,.779),x,.192,-.111,s+.06,.424,s+.099,29);
  b.box('stone',tint(shade,.74),x,h-.076,-.099,s+.058,.075,s+.041,29);
  b.box('stone',cap,x,h+.037,-.106,s+.106,.109,s+.099,31);
  b.pane('stain',0x8c885c,x,h*.71,s*.5-.098,s*.944,h*.542,tile(10));
}
function lock(b) {
  // A pair of matching latch ears and an arched, tarnished clasp.
  for(const s of [-1,1]){
    b.box('metal',iron,s*.088,1.074,.042,.183,.076,.029,61);
    b.box('metal',0x877254,s*.019,1.06,.08,.019,.082,.054,29);
  }
  b.box('metal',0xac8d52,.012,.984,.102,.107,.081,.043,63);
  b.box('flat',0x31271c,.011,.993,.125,.013,.024,.004,1);
  let p=null;
  for(let i=0;i<5;i++){
    const t=i*.25*PI,q=[.013+.033*Math.cos(t),1.019+.056*Math.sin(t),.101];
    if(p)b.tube('flat',0x767055,p,q,.008,.008,4,false);
    p=q;
  }
}
function leaf(b,r,side,span,height,braced=true) {
  const inner=side*.067,outer=side*(span-.115),cx=(inner+outer)*.5,w=span-.146;
  const h=height-.088;
  b.pane('mesh',tint(0xbab5a5,r(.85,1.11)),cx,(h+.116)*.5,-.014,w,h-.116);
  for(const x of [inner,outer])b.box('metal',iron,x,(h+.119)*.5,-.016,.071,h-.038,.072,29);
  for(const y of [.107,h])b.box('metal',post,cx,y,-.021,w,.064,.071,49);
  if(braced)b.beam('metal',tint(post,r(.87,1.2)),[outer,.11,-.063],[inner,h,-.062],.054,.043,false);
  for(const y of [.398,h-.28]){
    b.box('metal',0x705841,outer+side*.044,y,.01,.183,.102,.042,61);
    b.tube('metal',0x685d4b,[outer+.064*side,y-.071,.024],[outer+.064*side,y+.071,.024],.037,.037,5);
  }
}
function halfWall(b,r,x,w,h) {
  b.box('stone',tint(concrete,r(.73,.97)),x,h*.5-.021,-.131,w,h+.042,.313,31);
  b.box('stone',tint(0xb5ab94,r(.92,1.04)),x,h+.044,-.111,w+.052,.125,.349,29);
  for(let j=0;j<w/1.82;j++){
    const px=x-w*.5+r(.39,1.28)+j*1.62;
    b.pane('stain',0x837a4d,px,h*.694,.031,r(.346,.895),h*.635,tile(r.pick([6,10,13])));
  }
}
function sideGate(b,r,east) {
  const worldX=east?30.039:-28.738;
  b.at(worldX,0,-1.5,east?-PI*.5:PI*.5,()=>{
    b.floor('asphalt',0x877e6e,0,-.006,-2.7,5.19,7.23);
    for(const s of [-1,1]){
      anchor(b,r,s*2.347,east?2.395:2.182,.341);
      leaf(b,r,s,2.218,east?2.18:2.01);
    }
    lock(b);
    if(east) {
      // A low return ties the pedestrian gate to the long chapel alley wall.
      b.box('stone',0x938872,-2.532,.8,-1.223,.281,1.74,2.172,31);
      b.box('stone',0xb9ac91,-2.529,1.667,-1.239,.336,.097,2.208,31);
      b.pane('plate',0xe8daca,-.862,1.517,.067,.799,.343,tile(12));
      b.box('metal',iron,-.862,1.517,.037,.829,.379,.052,63);
    }else{
      b.at(.883,1.362,.072,0,()=>sign(b,10,0,0,0,.817,.513),0,-.047);
      b.box('metal',0x6f6958,0,2.319,-.216,5.14,.203,.49);
      b.box('metal',0x706048,0,2.273,-.796,5.062,.081,1.233);
    }
    // A flooded loading yard continues beyond the gates.
    b.box('brick',0x8c8473,east?.39:0,1.95,-5.01,12.58,4.264,1.762,31);
    b.box('stone',0xa09a83,0,4.069,-4.884,13.07,.162,1.79,31);
    for(const k of [-1,0,1]){
      b.pane('slum',0x99978c,k*2.15+.793,2.159,-4.112,1.674,1.877,tile(r.pick([7,10,11,15])));
      b.box('stone',concrete,k*2.15+.793,1.2,-4.06,1.781,.083,.177,61);
    }
    b.ivy(east?-1.971:2.004,2.324,.063,1.221,1.842,0,1,.896);
    b.ivy(.646,4.169,-3.996,2.995,3.535,0,1,.882);
    b.decal(1,0,.013,.016,5.37,.952);
    b.grass(0,.01,-.658,2.104,4.972,.456,.725);
    for(const s of [-1,1]) {
      const [x,y,z]=b.point(s*1.418,0,-1.669);
      b.veg({type:'bush',x,y,z,radius:r(.561,.968),height:r(1.032,2.213)});
    }
  });
}
function storehouse(b,r) {
  // South of the public street, transom sheds replace a bare horizon. The
  // tiled windows catch the sun at different angles, even behind the mesh.
  b.floor('asphalt',0xbab298,0,-.006,-5.14,16.161,10.813);
  b.floor('soil',0x838361,0,-.036,-9.27,43.214,16.851);
  for(const s of [-1,1]){
    b.box('brick',tint(0xbca998,s>0?.98:.788),s*11.947,3.334,-5.352,6.977,6.731,10.111,31);
    b.box('stone',concrete,s*11.948,6.716,-5.325,7.058,.221,10.409);
    for(let i=0;i<4;i++)b.at(s*8.435,0,-1.549-i*2.354,-s*PI*.5,()=>{
      b.pane('slum',0xb1b5b0,0,3.84,.041,1.69,2.618,tile(r.pick([7,10,11,13,15])));
      b.box('stone',concrete,0,2.431,.084,1.813,.161,.242);
    });
  }
  for(const s of [-1,0,1]){
    const x=s*7.592,h=s===0?6.093:s>0?7.331:5.892,offset=s===0?.524:s>0?0:1.881;
    b.at(x,0,-10.431+offset,0,()=>{
      b.box('brick',tint(0xc3b9a2,r(.784,.986)),0,h*.486,-1.974,7.629,h*1.029,3.948,31);
      b.box('stone',0x89816d,0,h-.193,.068,7.731,.184,.236,61);
      b.box('stone',concrete,0,h+.047,.024,7.767,.117,.314,61);
      b.box('metal',0x393e3b,0,1.753,.059,5.612,3.67,.147,29);
      for(let j=0;j<18;j++)b.pane('metal',tint(0x64695f,r(.8,1.17)),0,.212+j*.181,.144,5.398,.168);
      for(const q of [-1,1])b.box('stone',0xa9a08b,q*3.108,h*.5,.087,.518,h-.186,.316,29);
      for(let i=0;i<4;i++){
        b.pane('slum',0xb1b9b8,(i-1.5)*1.417,h-1.261,.047,1.355,1.343,tile(r.pick([2,4,10,12,15])));
      }
      if(!s){
        b.box('metal',0x938367,0,3.789,.433,6.064,.176,1.002);
        b.pane('plate',0xd3caac,0,3.434,.947,1.985,.624,tile(15));
        b.box('metal',iron,0,3.434,.872,2.014,.66,.118,63);
      }else{
        const shade=0x9e8e74;
        b.face('brick',shade,[[-3.76,h,0],[3.76,h,0],[0,h+1.452,0]]);
        for(const q of [-1,1]){
          b.at(q*1.901,h+.719,-2.063,0,()=>b.box('metal',0x544e42,0,0,0,4.25,.126,4.609),0,-q*.368);
        }
        b.ivy(s*1.597,h+.153,.261,2.481,3.878,0,1,.864);
      }
    });
  }
  for(const x of [-4.47,-2.26,.158,2.48,4.73]){
    b.floor('ribbon',0xbfbda2,x,.002,-6.979,.087,3.274,tile(8));
  }
  b.box('stone',0x62584b,3.99,7.162,-10.061,.709,3.989,.717,31);
  b.box('stone',0x857a66,4.021,9.151,-10.044,.819,.171,.884,31);
  b.ivy(-8.317,6.863,-2.324,2.981,4.672,1,0,.848);
}
function serviceGate(b,r) {
  b.at(0,0,38.047,PI,()=>{
    storehouse(b,r);
    for(const s of [-1,1]){
      const x=5.261*s;
      halfWall(b,r,x,5.47,.679);
      anchor(b,r,2.689*s,2.341,.408);
      anchor(b,r,7.761*s,2.202,.447);
      leaf(b,r,s,2.554,2.124);
      b.pane('mesh',0xc2b698,x,1.427,-.094,5.161,1.431);
      b.box('metal',post,x,2.098,-.098,5.271,.077,.081,49);
      b.box('metal',post,s*5.243,1.424,-.093,.078,1.348,.078,13);
      b.pane('stain',0xc1bba4,2.707*s,1.31,.109,.281,1.679,tile(s===1?10:6));
      b.ivy(6.281*s,2.172,-.024,2.514,1.986,0,1,.838);
      const [u,v,w]=b.point(s*4.757,0,-1.627);
      b.veg({type:'bush',x:u,y:v,z:w,height:r(1.728,2.256),radius:r(1.07,1.474)});
      b.grass(x,.018,-2.139,5.66,3.843,.543,.818);
    }
    lock(b);
    b.at(.892,1.383,.074,0,()=>sign(b,8,0,0,0,1.035,.578,0xd4cca6),0,-.073);
    b.at(-1.318,.741,.032,0,()=>{
      b.box('timber',0x9d8b63,0,0,0,2.414,.184,.076);
      for(const x of [-1.068,1.046]){
        b.box('metal',iron,x,.007,.043,.039,.209,.017,29);
        for(const y of [-.048,.051])b.pane('flat',0x9a967e,x,y,.054,.014,.014);
      }
    },0,.136);
    b.grass(-.851,.011,-.208,4.232,.914,.374,1.187);
    b.grass(.822,.007,-5.109,2.31,1.61,.426,.838);
    b.decal(1,0,.012,.164,16.339,1.224);
  });
}
function chapelWall(b,r) {
  b.at(32.089,0,-13.027,-PI*.5,()=>{
    const n=7,span=18.222/7;
    for(let i=0;i<n;i++){
      const x=(i-(n-1)*.5)*span,high=i===0?1.686:i===1?1.349:i>=5?1.191:1.528;
      b.box('lime',tint(0xcdc0a3,r(.77,.94)),x,high*.5-.02,-.054,span+.007,high+.044,.311,31);
      b.box('stone',tint(0xb8a887,r(.92,1.082)),x,high+.071,-.033,span-.018,.135,.381,29);
      if(i<6)anchor(b,r,x+span*.49,high+.264);
      b.pane('stain',0x9c7d50,x,high*.67,.112,span*.827,high*.686,tile(r.pick([10,6])));
      if(i===2||i===5)b.ivy(x,high+.161,.221,1.994,high*.934,0,1,.799);
    }
    b.grass(0,0,.281,.523,17.607,.252,.853);
    for(const a of [-7.4,-5.78,-2.05,.081,1.917,6.41]){
      const [x,y,z]=b.point(a,0,-1.618);
      b.veg({type:'bush',x,y,z,radius:r(.94,1.46),height:r(1.31,2.658)});
    }
  });
}
function gardenRail(b,r,len,low=false) {
  // A reveal kept below the far bank frames the walking family from the dock.
  const n=Math.ceil(len/2.63),stride=len/n,rail=low?.677:.971;
  let previous=null;
  for(let j=0;j<=n;j++){
    const x=j*stride-len*.5,top=rail+r(-.054,.026);
    const timber=low&&j%3===0;
    b.box(timber?'timber':'metal',timber?0x7d7459:iron,x,top*.509,-.031,.106,top*1.094,.109,29);
    b.box('metal',tint(post,r(.78,1.134)),x,top+.036,-.032,.137,.071,.139,31);
    if(previous){
      const fallen=r()<.117;
      const color=fallen?0x775b42:tint(iron,r(.84,1.175));
      const d=(previous[0]+x)*.5;
      const h=low?.086:.193;
      b.box('stone',tint(0x958970,r(.838,1.121)),d,h*.5-.014,-.056,stride-.009,h+.027,.302,29);
      const delta=fallen?r(.145,.318):.042;
      b.beam('metal',color,[previous[0],previous[1]-.043,-.004],[x,top-delta,-.004],.062,.054,false);
      if(!fallen&&(!low||j%3))b.beam('metal',tint(color,.89),
        [previous[0],previous[1]*.509,-.011],[x,top*.509,-.011],.043,.038,false);
      if(j%2===0)b.pane('stain',0x817545,d,h*.681,.113,stride*.739,h*.781,tile(10));
    }
    previous=[x,top];
  }
}
function parkGate(b,r) {
  b.at(20.934,0,-70.042,0,()=>{
    for(const s of [-1,1]){
      anchor(b,r,s*1.989,2.098,.431);
      leaf(b,r,s,1.84,1.723,false);
      for(let i=0;i<4;i++)b.box('metal',post,s*(.398+.346*i),.878,.012,.038,1.439,.042,13);
      b.ivy(s*1.952,2.214,.074,.797,1.315,0,1,.736);
    }
    lock(b);
    b.at(-.942,1.279,.091,0,()=>sign(b,12,0,0,0,1.139,.586,0xbfab78),0,.025);
    b.floor('soil',0xe7d2a4,0,-.001,-1.446,1.709,4.907);
    b.grass(0,0,-.841,3.73,1.296,.427,.684);
    b.decal(1,0,.013,.054,4.881,1.139);
  });
}
export function boundary(b) {
  const r=rng(307241);
  b.section('stores',()=>serviceGate(b,r),true);
  b.section('backyards',()=>{
    for(const side of [false,true])sideGate(b,r,side);
    chapelWall(b,r);
  },true);
  b.section('park-limit',()=>{
    b.at(-32.052,0,-51.045,PI*.5,()=>gardenRail(b,r,38.052));
    b.at(32.052,0,-46.047,-PI*.5,()=>gardenRail(b,r,48.153));
    for(const [x0,x1,low] of [[-32.05,-14.12,false],[-14.12,1.348,true],[1.348,18.958,false],[22.943,32.06,false]]){
      b.at((x0+x1)*.5,0,-70.032,0,()=>gardenRail(b,r,x1-x0,low));
    }
    parkGate(b,r);
  },true);
}
