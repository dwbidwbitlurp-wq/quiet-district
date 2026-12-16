import {PI,TAU,rng,tint,lerpColor} from './forge.js';
import {wetAt} from './terrain.js';

/* Small clusters where material actually accumulated: the collision point,
 * the hopper, the kerb, and the base of the foundry wall. No walk blockers
 * or free-floating decals. Keep the centre of the trail legible. */
const rust=0x5c4c36,dark=0x2d332f,concrete=0xac9f87;
const ground=(b,x,z)=>Math.max(.009,b.ctx.groundHeight?.(x,z)??0);
function gravel(b,r,x,z,count,spread,tone=concrete){
  for(let i=0;i<count;i++){
    const a=TAU*r(),rad=spread*r()**.59,X=x+Math.sin(a)*rad,Z=z+Math.cos(a)*rad;
    if(wetAt(X,Z,.026))continue;
    const y=ground(b,X,Z)+r(.001,.008),size=r(.026,.077);
    const p0=[X-size*.67,y,Z+size*.22],p1=[X+size*.48,y,Z+size*.54],
      p2=[X+size*.36,y,Z-size*.54],p3=[X-size*.22,y,Z-size*.74],
      top=[X+r(-.1,.24)*size,y+size*r(.33,.56),Z+r(-.24,.15)*size];
    const points=[p0,p1,p2,p3];
    for(let n=0;n<4;n++)b.face('flat',tint(tone,r(.63,.98)),[points[n],points[(n+1)%4],top]);
  }
}
function drain(b,x,z,a){
  if(wetAt(x,z,.146))return;
  b.at(x,ground(b,x,z),z,a,()=>{
    // Blackened inlet behind the cast iron; the bars are the raised surface
    // and share the same curb-grade base, not an opaque checker texture.
    b.floor('flat',0x1e241d,0,.008,0,.524,.338);
    for(const s of [-1,1]){
      b.box('metal',0x545544,0,.022,s*.16,.54,.028,.034,31);
      b.box('metal',0x4e4e41,s*.247,.021,0,.036,.027,.342,31);
      for(const q of [-1,1])b.floor('flat',0x87836c,s*.207,.038,q*.16,.023,.019);
    }
    for(let j=0;j<7;j++){
      const p=(j-3)*.061;
      b.beam('metal',tint(dark,.88+.045*j),[p-.042,.031,-.148],[p+.043,.026,.148],.021,.020,false);
    }
    b.floor('flat',0x575a47,0,.031,0,.494,.019);
  });
}
function shard(b,r,x,z,a,long=false){
  if(wetAt(x,z,.077))return;
  b.at(x,ground(b,x,z)+.024,z,a,()=>{
    const w=long?.359:.126,d=long?.053:.074;
    const p=[[-w,.021,-d*.20],[-w*.36,.003,-d*.71],[w*.73,.027,-d*.67],[w,.055,-d*.12],
      [w*.64,.034,d*.26],[-w*.81,.017,d*.66]];
    const mid=[w*.153,long?.061:.043,-d*.049];
    for(let k=0;k<p.length;k++){
      const u=p[k],v=p[(k+1)%p.length];
      b.face('metal',k<2?0x727461:tint(dark,r(.89,1.30)),[mid,v,u]);
      b.face('flat',tint(rust,r(.62,.85)),[u,v,[v[0],-.011,v[2]],[u[0],-.011,u[2]]]);
    }
    if(long){
      b.beam('flat',0x4d5148,[-.264,.031,-.018],[.043,.061,-.013],.027,.023,false);
      b.face('flat',0x838071,[[.096,.062,-.017],[.199,.055,-.014],[.174,.054,.005],[.095,.062,.007]]);
    }
  });
}
function paper(b,x,z,a,width,depth,fold=.036){
  if(wetAt(x,z,.045))return;
  b.at(x,ground(b,x,z)+.016,z,a,()=>{
    const w=width*.5,d=depth*.5;
    const p=[[-w,.006,d*.964],[w*.892,fold,d],[w,.011,-d*.336],[w*.883,.006,-d],
      [-w*.472,.013,-d*.903],[-w*.986,.002,-d*.63]];
    const hub=[-w*.04,.005,0];
    for(let i=0;i<p.length;i++){
      const tone=lerpColor(0x9b9478,0xc0b599,(i*7%5)*.216);
      b.face('flat',tone,[hub,p[i],p[(i+1)%p.length]]);
    }
    // Blue water-blurred printing follows each fold without using a
    // generated screenshot or a new resident atlas.
    b.floor('flat',0x6d786c,-w*.106,.013,-d*.501,w*1.14,d*.142);
    for(let j=0;j<3;j++)b.floor('flat',0x8c8770,-w*.159,.013,-d*.253+j*d*.161,w*(1.09-.13*j),d*.024);
  });
}
function brick(b,r,x,z,a){
  if(wetAt(x,z,.077))return;
  b.at(x,ground(b,x,z)+.011,z,a,()=>{
    const p=[[-.120,.045,.026],[-.086,.081,.057],[.098,.091,.047],
      [.103,.057,.003],[.066,.068,-.052],[-.096,.058,-.053]];
    const mid=[-.017,.083,.01];
    for(let i=0;i<p.length;i++){
      const u=p[i],v=p[(i+1)%p.length];
      b.face('flat',tint(0x9b785e,r(.84,1.15)),[mid,u,v]);
      b.face('flat',tint(0x75614e,r(.73,1.02)),[v,u,[u[0],-.019,u[2]],[v[0],-.019,v[2]]]);
    }
    b.face('flat',0xb3a187,[[.067,.080,.027],[.089,.092,.03],[.058,.09,.04],[.018,.088,.035]]);
  });
}
export function streetClutter(b){
  const r=rng(20657);
  drain(b,5.527,25.637,.015);
  drain(b,-5.375,16.37,-.07);
  drain(b,5.151,-2.163,PI*.49);
  shard(b,r,.93,14.207,.428,true);
  shard(b,r,.576,14.567,-1.333);
  shard(b,r,1.267,14.724,1.829);
  gravel(b,r,.65,14.096,12,.49,0x737668);
  paper(b,2.994,24.652,.553,.267,.241,.043);
  paper(b,4.137,24.088,-.714,.235,.173,.020);
  gravel(b,r,3.892,24.144,12,.52,0xa99c80);
  for(const [x,z,a] of [[-15.741,-8.189,.393],[-15.46,-8.602,-.78],[-15.207,-9.097,1.35],[-13.85,-14.45,.44]]){
    brick(b,r,x,z,a);
    gravel(b,r,x+.04,z-.025,5,.294,0x94836e);
  }
}
