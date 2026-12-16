/*
 * The little stone bridge from the photographs in the house. The footway
 * and its ground-height callback share one profile, including both landings.
 * Its narrow stream is part of the pond mesh, so ripples cross the mouth.
 */
import {PI,TAU,rng,tint,tile,smooth} from './forge.js';
import {localToWorld,aabb} from './layout.js';
import {pondRatio} from './terrain.js';

export const FOOTBRIDGE=Object.freeze({
  x:-26.388,z:-49.66,yaw:-.067,half:4.29,span:1.43,curb:1.157
});
const {x,z,yaw,half,span,curb}=FOOTBRIDGE;
const deck=q=>.031+.649*Math.cos(Math.min(1,Math.abs(q)/half)*PI*.5)**2;
const arch=q=>-.058+.528*Math.sqrt(Math.max(0,1-(q/span)**2));
const stone=[0x8e8a77,0xa59a7d,0xb9ae94,0xa29b87,0xada58e,0x8a8273];
const placed=(u,q)=>localToWorld(u,q,x,z,yaw);
const c=Math.cos(yaw),s=Math.sin(yaw);
function walkable(b){
  const prior=b.ctx.groundHeight;
  b.ctx.groundHeight=(px,pz)=>{
    if(px> -21.2||pz< -54.4||pz> -44.98)return prior(px,pz);
    const u=(px-x)*c-(pz-z)*s,q=(px-x)*s+(pz-z)*c;
    if(Math.abs(u)<1.279 && Math.abs(q)<half)return deck(q);
    // The shallow inlet can be crossed on foot beside the arched span.
    const edge=-.18*smooth(1.005,.809,pondRatio(px,pz));
    return Math.min(edge,prior(px,pz));
  };
  const n=9,w=7.806/n;
  for(const a of [-1,1])for(let i=0;i<n;i++){
    const [px,pz]=placed(a*curb,(i-(n-1)*.5)*w);
    const {width,depth}=aabb(px,pz,.227,w,yaw);
    b.area(px,pz,width,depth,{source:'stone-bridge',sight:false});
  }
}
function coping(b,c,w,d,top,bevel,height){
  const ring=(x,z,y)=>[[-x,y,z],[x,y,z],[x,y,-z],[-x,y,-z]];
  const foot=ring(w*.5,d*.5,top-height);
  const lip=ring(w*.5,d*.5,top-bevel),cap=ring(w*.5-bevel,d*.5-bevel,top);
  const dark=tint(c,.835),light=tint(c,1.078);
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    b.face('stone',[dark,dark,c,c],[foot[i],foot[j],lip[j],lip[i]]);
    b.face('stone',[c,c,light,light],[lip[i],lip[j],cap[j],cap[i]]);
  }
  b.face('stone',light,cap);
}
function causeway(b,r){
  const count=30;
  const rail=q=>deck(q)+.274+.159*smooth(half-.11,half-1.446,Math.abs(q));
  const stoneAt=()=>r.pick(stone);
  for(let i=0;i<count;i++){
    const a=half*(2*i/count-1),f=half*((i+1)*2/count-1);
    const ya=deck(a),yf=deck(f),ha=arch(a),hf=arch(f);
    const inner=a>=-span-.001&&f<=span+.001;
    b.face('stone',0x69604a,[[-1.238,yf,f],[1.238,yf,f],[1.238,ya,a],[-1.238,ya,a]]);
    const joint=(i%2?.33:-.254)+r(-.047,.048);
    for(const side of [-1,1]){
      const ua=side<0?-1.064:joint+.008,uf=side>0?1.064:joint-.008;
      const step=tint(stoneAt(),r(.939,1.083));
      const worn=tint(step,.832),chip=(i+side)%5===0?.045:.006;
      b.face('stone',[worn,step,step,worn,worn],[
        [ua+.008,yf+.006,f-.007],[uf-chip,yf+.006,f-.007],
        [uf,yf+.006+(ya-yf)*chip/(f-a),f-.007-chip],
        [uf,ya+.006,a+.007],[ua,ya+.006,a+.007]]);
      const flank=(pts)=>side>0?pts:pts.reverse();
      const p=1.233*side;
      b.face('stone',stoneAt(),flank([[p,hf,f],[p,ha,a],[p,ya,a],[p,yf,f]]));
      // The walls stay dark where the inlet wets them; the high curve has
      // dried unevenly. Keep this on the cut stone, not the walking surface.
      if(!inner && Math.min(ya,yf)>.022){
        const wet=p+side*.006,topA=Math.min(ya-.008,.075+.036*Math.sin(i*1.98+side));
        const topF=Math.min(yf-.008,.075+.036*Math.sin((i+1)*1.98+side));
        b.face('stone',[0x515543,0x4f5241,0x737061,0x796f5c],
          flank([[wet,hf+.004,f],[wet,ha+.004,a],[wet,topA,a],[wet,topF,f]]));
      }
      if(inner){
        // Wedge-shaped voussoirs follow the arched underside, interrupted by
        // a single pale keystone rather than a straight decorative stripe.
        const y0=Math.min(ha+.161,ya),y1=Math.min(hf+.161,yf),u=p+.031*side;
        b.face('stone',tint(stoneAt(),i===15?1.154:.915),flank([
          [u,hf,f-.009],[u,ha,a+.009],[u,y0,a+.009],[u,y1,f-.009]]));
        b.face('stone',0x9c937b,flank([[p,hf,f],[p,ha,a],[u,ha,a],[u,hf,f]]));
      }
      const dx=side*curb;
      let y0=rail(a),y1=rail(f);
      if(side<0 && (i===6||i===7)){y0-=.195;y1-=.168;}
      const mid=(a+f)*.5,high=(y0+y1)*.5,depth=f-a;
      const dip=Math.atan((yf-ya)/depth),len=Math.hypot(depth,yf-ya);
      b.finishAs({stone:['stone',i*.187+side*.524,i*.294]},()=>{
        b.at(dx,.5*(high+(ya+yf)*.5),mid,0,()=>{
          b.box('stone',tint(stoneAt(),r(.824,1.091)),0,-.029,0,.203,high-(ya+yf)*.5+.051,len+.002,31);
        },-dip);
      b.at(dx,high,mid,0,()=>{
          coping(b,tint(stoneAt(),r(.93,1.152)),.276,len-.009,.0515,.013,.091);
          if(i%5===1)b.floor('stain',0xc8ce9a,0,.057,0,.241,.287,tile(11));
        },-Math.atan((y1-y0)/depth));
      });
    }
    if(inner)b.face('stone',0x5b584a,[[-1.261,ha,a],[1.261,ha,a],[1.261,hf,f],[-1.261,hf,f]]);
    if(i%3===0){
      b.at(r(-.642,.642),(ya+yf)*.5+.019,(a+f)*.5,0,()=>{
        b.floor('stain',0xd1d2b0,0,0,0,r(.29,.746),.289,tile(r.pick([7,11,15])));
      },-Math.atan((yf-ya)/(f-a)));
    }
  }
  for(const dir of [-1,1]){
    const q=dir*half;
    b.box('stone',0x88816a,0,-.01,q,2.45,.087,.053,31);
    for(const side of [-1,1]){
      const u=curb*side;
      for(const k of [1.435,3.718]){
        const v=dir*k,h=deck(v);
        b.box('stone',tint(stoneAt(),.918),u,h+.286,v,.282,.621,.28,31);
        b.box('stone',0x776b56,u,h+.543,v,.308,.038,.317,31);
        b.at(u,h,v,0,()=>{
          coping(b,tint(stoneAt(),1.134),.349,.346,.674,.022,.115);
          coping(b,0xb5a481,.232,.233,.716,.024,.051);
        });
      }
      b.grass(u,.008,dir*4.141,.674,1.22,.261,1.128);
      b.ivy(side*1.292,.827,dir*1.752,.824,.733,side,0,.757);
    }
  }
  for(const dir of [-1,1]){
    b.at(dir*1.268,.867,0,dir*PI*.5,()=>{
      b.tube('stone',0xb7aa86,[0,0,-.039],[0,0,.036],.172,.153,12);
      b.tube('metal',0x77705a,[0,0,.034],[0,0,.048],.122,.12,12);
      for(let j=0;j<6;j++){
        const point=(a,d)=>[Math.cos(a)*d,Math.sin(a)*d,.052],t=j*TAU/6;
        b.face('stone',0xc5ac71,[point(t,.011),point(t-.421,.062),point(t,.108),point(t+.421,.062)]);
      }
    });
  }
  // Shallow steps sink into the earth rather than ending on a ruler edge.
  const wear=rng(21973);
  for(const dir of [-1,1]){
    for(let i=0;i<5;i++){
      const u=(i-2)*.407,q=dir*half;
      const d=wear(.153,.328);
      b.at(u,.018,q+dir*(d*.5+.027),wear(-.024,.02),()=>{
        coping(b,wear.pick(stone),.395,d,wear(.001,.009),.009,.041);
        b.floor('stain',0xc7d79d,wear(-.063,.059),.011,.023,.278,d*.942,tile(11));
      });
    }
    for(let j=0;j<7;j++){
      const u=wear.sign()*wear(.411,.97),q=dir*wear(.316,4.087),radius=wear(.086,.181);
      const slope=Math.atan((deck(q+.049)-deck(q-.049))/.098);
      b.at(u,deck(q)+.014,q,0,()=>{
        b.at(0,0,0,wear(-PI,PI),()=>b.floor('marks',0xdabe8a,0,0,0,radius,radius,tile(wear.pick([1,2]))));
      },-slope);
    }
  }
  // Shallow humic patches collect at joints and in the broken curb's lee.
  // The actual bridge profile and its collision margins stay unchanged.
  const age=rng(214367);
  for(let i=0;i<20;i++){
    const q=age(-half+.23,half-.23),u=age.sign()*age(.71,1.014);
    const slope=Math.atan((deck(q+.049)-deck(q-.049))/.098);
    b.at(u,deck(q)+.012,q,0,()=>{
      const shade=age.pick([0xa3b177,0xb6b593,0x868e71]);
      b.at(0,0,0,age(-.37,.37),()=>b.floor('stain',shade,0,0,0,
        age(.13,.25),age(.11,.38),tile(age.pick([6,7,10,11,15]))));
    },-slope);
  }
  b.decal(1,0,.022,0,3.86,3.587);
  b.decal(2,0,.023,0,3.407,2.973);
}
export function footbridge(b){
  walkable(b);
  b.at(x,0,z,yaw,()=>causeway(b,rng(886315)));
}
