/*
 * Abandoned vehicles, modelled from dimensions rather than prefab meshes.
 * Profiles are lofted in longitudinal slices. The wheel arches are real
 * openings; sheet folds, thin glass, door gaps and tyre wells survive at eye level.
 */
import {CAR_PLOTS} from './layout.js';
import {installVehicleMaterials} from './vehicle-finish.js';
import {PI,TAU,rng,tint,clamp,smooth,mix,lerpColor,tile,uvRect} from './forge.js';
const rubber=0x252928,under=0x1e2221,seam=0x342f24,oldTin=0x8b8779;
const lut={
  sedan:{roof:1.425,waist:.878,arch:.354,axle:.306,rf:.135,rb:-.206,glassF:.277,glassB:-.351,roofW:.792},
  wagon:{roof:1.574,waist:.902,arch:.368,axle:.307,rf:.146,rb:-.410,glassF:.274,glassB:-.451,roofW:.84},
  jeep: {roof:1.850,waist:1.026,arch:.414,axle:.302,rf:.139,rb:-.423,glassF:.227,glassB:-.461,roofW:.902},
  van:  {roof:2.440,waist:1.086,arch:.402,axle:.320,rf:.260,rb:-.455,glassF:.395,glassB:-.476,roofW:.899}
};
const turn=(p,s)=>s===1?p:[...p].reverse();
const uvWindow=uvRect(.008,.002,.992,.998);
function inset(p,a,b,off,axis,side){
  // Bilinear rather than axis-aligned shrinking: glass, trim and paint must
  // stay parallel even where the car's windscreen is strongly raked.
  const [A,B,C,D]=p,U=axis===2?a:b,V=axis===2?b:a;
  const along=(x,y)=>A.map((v,i)=>mix(mix(v,B[i],x),mix(D[i],C[i],x),y)+(i===axis?off*side:0));
  const x=(1-U)*.5,y=(1-V)*.5;
  return [along(x,y),along(1-x,y),along(1-x,1-y),along(x,1-y)];
}
function skin(b,m,c,p,s,uv=null,shade=1) {
  b.face(m,c,turn(p,s),uv&&turn(uv,s),shade);
}
function frame(b,material,color,outer,inner,s,shade=1){
  for(let i=0;i<4;i++){
    const next=(i+1)%4;
    skin(b,material,color,[outer[i],outer[next],inner[next],inner[i]],s,null,shade);
  }
}
const onQuad=(q,u,v)=>q[0].map((p,i)=>mix(mix(p,q[1][i],u),mix(q[3][i],q[2][i],u),v));
function glass(b,c,p,s,axis,{crack=false,shield=false,permit=false,broken=false,seal=false}={}){
  const position=(t,w,d)=>inset(p,t,w,d,axis,s);
  const orient=uv=>axis===2?uv:[uv[0],uv[3],uv[2],uv[1]];
  const panel=position(.960,.923,.007);
  const bow=axis===2&&shield?.023:0;
  const point=(q,u,v)=>{
    const p=onQuad(q,u,v);
    p[axis]+=s*bow*Math.pow(Math.sin(PI*u)*Math.sin(PI*v),.67);
    return p;
  };
  const glazed=(material,color,q,texture,grime=false)=>{
    const n=bow?6:1;
    // The integer UV offset selects the existing silver pane only; repeat
    // wrap and LOD derivatives still sample the original shared glass map.
    const layout=orient(texture),uv=grime?layout.map(([u,v])=>[u+2,v]):layout;
    for(let i=0;i<n;i++){
      const a=i/n,d=(i+1)/n,params=[[a,0],[d,0],[d,.5],[d,1],[a,1],[a,.5]];
      if(!bow){skin(b,material,color,q,s,uv);break;}
      // Bend the pane in both directions. Split around the crown so all
      // shared edges have the exact same 3D positions and printed UVs.
      for(const row of [[0,1,2,5],[5,2,3,4]]){
        const map=row.map(k=>params[k]);
        // The CPU path keeps a faint lower-edge stain in the same smooth
        // tessellation. No revised rasterizer or extra texture allocation.
        const pigment=grime&&b.ctx.software?map.map(([u,v])=>{
          if(v>.01)return color;
          const bank=.13+.067*Math.sin(u*19+.7)+.094*Math.abs(2*u-1);
          return lerpColor(color,0x927c5d,bank);
        }):color;
        skin(b,material,pigment,map.map(([u,v])=>point(q,u,v)),s,map.map(([u,v])=>
          uv[0].map((x,i)=>mix(mix(x,uv[1][i],u),mix(uv[3][i],uv[2][i],u),v))));
      }
    }
  };
  frame(b,'flat',under,p,panel,s);
  // Thin outward panes remain separately faceted in the windscreen. On the
  // hit van an irregular opening really exposes the cabin behind the shards.
  b.cast(false,()=>{
    if(!broken){
      glazed('windscreen',c,panel,uvWindow,seal);
    }else{
      const rim=[[0,0],[.28,0],[.66,0],[1,0],[1,.27],[1,.70],[1,1],
        [.70,1],[.33,1],[0,1],[0,.66],[0,.30]];
      const r=rng(shield?14843:34194);
      const hole=rim.map(([u,v],i)=>{
        const f=r(.48,.84)+(i%3===0?.077:0);
        return [mix(.49,u,f),mix(.53,v,f)];
      });
      const at=uv=>point(panel,...uv);
      const uv=([u,v])=>axis===2?[u,v]:[v,u];
      for(let i=0;i<rim.length;i++){
        const j=(i+1)%rim.length;
        const corners=[rim[i],rim[j],hole[j],hole[i]];
        skin(b,'windscreen',c,corners.map(at),s,corners.map(uv));
        const n=[...hole[i]],v=[...hole[j]];
        n[0]=mix(n[0],rim[i][0],.017);n[1]=mix(n[1],rim[i][1],.017);
        v[0]=mix(v[0],rim[j][0],.021);v[1]=mix(v[1],rim[j][1],.021);
        const lip=[n,v,hole[j],hole[i]].map(at);
        for(const p of lip)p[axis]+=.0016*s;
        skin(b,'flat',i%3===1?0x637b77:0x91a7a0,lip,s);
      }
    }
  });
  if(crack&&!broken)glazed('marks',shield?0xc1c5be:0xa7ab98,position(.921,.878,.013),tile(shield?3:4));
  if(shield){
    const row=position(.927,.885,.018);
    const at=(u,v)=>point(row,u,v);
    for(const n of [.066,.516]){
      b.beam('flat',under,at(n,.022),at(n+.165,.173),.014,.009);
      b.beam('flat',0x373a35,at(n+.012,.092),at(n+.334,.24),.017,.011);
    }
    if(permit)b.face('plate',0xa3aa8d,[at(.828,.192),at(.922,.192),at(.922,.276),at(.828,.276)],tile(13));
  }
}
function wheel(b,radius,van,detail,missing=false,spare=false,alloy=false) {
  // Cross section from the inside shoulder to the raised outer sidewall.
  // The unobservable inner cap is left to the existing dark wheel well.
  const n=spare?24:detail?20:12,h=van?.161:.135;
  const bands=[
    [-h,.886,0x1d201d],[-h*.615,1,0x2d302f],
    [h*.507,1,0x282b29],[h*.856,.944,0x343632],[h,.796,0x262925],
    [h*.995,.614,0x333733],[h*1.019,.586,0x908a7c],[h*.802,.523,0x504a3d]
  ];
  const at=(theta,r,z)=>[Math.cos(theta)*r*radius,Math.sin(theta)*r*radius,z];
  let last;
  for(let k=0;k<bands.length;k++){
    const [z,r,c]=bands[k];
    const ring=Array.from({length:n},(_,i)=>at(TAU*i/n,r,z));
    if(last)for(let i=0;i<n;i++){
      const j=(i+1)%n;
      const points=[last[i],last[j],ring[j],ring[i]];
      if(k===2&&(detail||spare))b.face('tread',0xe8dfce,points,uvRect(i/n*4,0,(i+1)/n*4,1));
      else if(detail&&k>=3&&k<=5){
        const uv=points.map(([x,y])=>[.5+.486*x/radius,.5+.486*y/radius]);
        b.face('sidewall',0xf3f2e7,points,uv);
      }else b.face(k>=6?'metal':'flat',c,points);
    }
    last=ring;
  }
  if(!detail){
    b.face('metal',missing?0x695144:0x9b947f,last);
    b.tube('metal',missing?0x654332:0x918c7e,[0,0,h*.806],[0,0,h*1.077],radius*.207,radius*.14,7,true);
    return;
  }
  // Recessed brake drum and one-piece stamped/alloy spokes. A side-on shot
  // no longer sees a dark decal on a flat disc instead of an aperture.
  const depth=h*.61,back=last.map(([x,y])=>[x,y,depth]);
  b.face('metal',alloy?0x564f42:0x454239,back);
  const spokes=alloy?5:8;
  const metal=alloy?0xaaab9d:0x837968;
  for(let k=0;k<spokes;k++){
    const a=TAU*(k+.19)/spokes,width=alloy?.202:.173;
    const A=at(a-width*.8,.227,h*.932),B=at(a-width,.533,h*.84);
    const C=at(a+width,.533,h*.84),D=at(a+width*.8,.227,h*.932);
    const mid=at(a,.362,h*.963),back=q=>[q[0],q[1],depth];
    b.face('metal',tint(metal,.99),[A,B,mid]);
    b.face('metal',tint(metal,1.14),[B,C,mid]);
    b.face('metal',tint(metal,1.06),[C,D,mid]);
    b.face('metal',tint(metal,.94),[D,A,mid]);
    b.face('metal',tint(metal,.69),[A,back(A),back(B),B]);
    b.face('metal',tint(metal,.48),[C,back(C),back(D),D]);
  }
  b.tube('metal',tint(metal,1.142),[0,0,depth],[0,0,h*1.014],radius*.265,radius*.229,10,true);
  for(let i=0;i<5;i++){
    const [x,y]=at(i*TAU/5,.157,0);
    b.tube('metal',0x635b4b,[x,y,h*1.016],[x,y,h*1.101],.0125,.011,4,true);
  }
  if(spare)for(let k=0;k<16;k++){
    const a=TAU*(k+.5)/16;
    b.at(Math.cos(a)*radius*.988,Math.sin(a)*radius*.988,0,0,()=>{
      b.box('flat',k%3?0x272b27:0x3e3e32,0,0,0,.022,.051,h*1.36,31);
    },k%2?.103:-.103,a);
  }
}
function wheelset(b,car,profile,r,detail){
  const {w,d,type,id}=car,H=profile.arch;
  for(const s of [-1,1])for(const end of [-1,1]){
    const a=profile.axle*d*end;
    const flat=(id==='silver'&&end===1&&s===-1)||(id==='burn'&&end<0);
    const rotation=s*PI*.5+(end>0?r(-.082,.071):0);
    const yy=H*(flat?.834:.95);
    // Hide the opposite kerb through the gap above an under-inflated tyre.
    b.at(s*(w*.5-.249),0,a,s*PI*.5,()=>{
      const rr=H+.056;
      const points=[[-rr,.205,0],[rr,.205,0]];
      for(let i=0;i<=10;i++)points.push([rr*Math.cos(i*PI*.1),H*.95+rr*Math.sin(i*PI*.1),0]);
      b.face('flat',0x171b18,points);
    });
    b.at(s*(w*.5-.093),yy,a,rotation,()=>{
      wheel(b,H,type==='van'||type==='jeep',detail,id==='burn',false,id==='silver'||id==='white');
    },0,flat?-.032:0,1,flat?.876:1,1);
    b.at(s*(w*.5-.19),.046,a,0,()=>b.decal(0,0,0,0,.93,1.10));
  }
}
function vehicleProfile(car,profile){
  const {w,d,type,id}=car,H=profile.arch,R=w*.5,axle=profile.axle*d;
  const angular=type==='jeep'||type==='van';
  const crash=id==='parcel'||id==='white';
  const upper=z=>{
    const u=Math.abs(z)/(d*.5);
    // A longer, rolled hood radius on cars, but a short rolled edge on the
    // old box-front commercial van and the square utility four-wheel drive.
    return profile.waist-.041*smooth(.67,.95,u)-(angular?.039:.094)*smooth(.841,1,u)-
      (crash&&z>0?.067:0)*smooth(.84,1,u);
  };
  const width=z=>{
    const u=Math.abs(z)/(d*.5);
    const arch=Math.exp(-(((Math.abs(z)-axle)/(.41+H))**2));
    return R-(angular?.137:.164)*smooth(.765,1,u)-(angular?.014:.031)*smooth(.05,.46,u)+
      .022*arch-(angular?.016:.024)*(1-arch)*smooth(.93,.57,u);
  };
  const wrap=(z,x)=>{
    const u=Math.abs(z)/d;
    const turn=(angular?.055:.136)*smooth(.394,.50,u)*Math.pow(clamp(Math.abs(x)/width(z)),1.78);
    return z-Math.sign(z)*turn;
  };
  const top=(z,s)=>{
    const t=z/(d*.5),x=s*(width(z)-.128);
    const buckle=crash?(.071+.061*s)*smooth(.79,1,t)-.062*Math.sin((t-.711)*PI*6)*smooth(.69,.90,t):0;
    return [x,upper(z)+.049-buckle,wrap(z,x)];
  };
  const base=angular?.289:.237;
  const lower=z=>{
    const q=(Math.abs(z)-axle)/(H+.061),f=Math.abs(q);
    // At the last arch station the rolled lip relaxes back into the rocker;
    // continuous shoulders avoid the old near-vertical jump at this join.
    const high=H*.95+(H+.049)*Math.sqrt(Math.max(0,1-q*q));
    return mix(high,base,smooth(.925,1.025,f));
  };
  return {upper,width,top,lower,wrap,base,angular,crash};
}
function shell(b,car,profile,r,detail) {
  const {w,d,type,paint,id}=car;
  const H=profile.arch,axle=profile.axle*d,R=w*.5,Y=profile.waist;
  const boxy=type==='jeep'||type==='van';
  const {base,lower,upper,width,top,wrap,crash}=vehicleProfile(car,profile);
  const stations=[-.5,-.49,-.477,-.42,-.34,-.16,-.024,.15,.37,.421,.449,.467,.482,.491,.50].map(t=>t*d);
  for(const s of [-1,1]){
    const center=s*axle;
    const n=detail?10:7;
    for(let i=0;i<=n;i++){
      const t=PI*.57*(2*i/n-1);
      stations.push(center+(H+.056)*Math.sin(t));
    }
  }
  stations.push(profile.glassB*d,profile.glassF*d);
  const ends=Array.from(new Set(stations)).sort((a,b)=>a-b);
  const round=!boxy&&detail;
  const coords=(z,s)=>{
    const y0=lower(z),y1=Math.max(upper(z),y0+.032),x=width(z);
    const edge=[[x-.051,y0],[x-.011,mix(y0,y1,.257)],[x+.009,mix(y0,y1,.76)],[x-.044,y1]];
    if(round)edge.splice(3,0,[x-.008,mix(y0,y1,.91)]);
    return edge.map(([x,y])=>[x*s,y,wrap(z,x)]);
  };
  const colors=round?[.635,.894,1.031,1.076]:[.622,.926,1.052];
  const crown=z=>{
    const l=top(z,-1),h=top(z,1);
    const dy=(boxy?.023:.068)*(z<0?.705:1);
    const tweak=crash?smooth(.61,.86,z/(d*.5))*smooth(1,.86,z/(d*.5))*.061:0;
    return u=>{
      const x=mix(l[0],h[0],u),f=1-(2*u-1)**2;
      return [x,mix(l[1],h[1],u)+dy*f-tweak*smooth(.61,.94,u),wrap(z,x)];
    };
  };
  const deckPatches=z=>{
    const point=crown(z),xs=detail?[0,.028,.034,.236,.50,.764,.966,.972,1]:[0,.033,.039,.50,.961,.967,1];
    return xs.map(point);
  };
  for(let i=1;i<ends.length;i++){
    const a=ends[i-1],f=ends[i];
    if(f-a<.00001)continue;
    const middle=a>=profile.glassB*d-.0001&&f<=profile.glassF*d+.0001;
    for(const s of [-1,1]){
      const A=coords(a,s),F=coords(f,s);
      for(let j=0;j<A.length-1;j++){
        const shade=colors[j];
        const dark=car.wear*(j===0?.12:.025);
        skin(b,'auto',paint,[A[j],A[j+1],F[j+1],F[j]],s,null,[shade-dark,shade,shade,shade-dark]);
      }
      if(middle){
        // Wet window channel under the rubber seal, with a folded return
        // that meets the upper skin without a gap over the wheelhouse.
        const sill=z=>[(R-.046)*s,profile.waist+.023,z];
        skin(b,'auto',tint(paint,.871),[A.at(-1),sill(a),sill(f),F.at(-1)],s);
      }else{
        skin(b,'auto',tint(paint,1.045),[A.at(-1),top(a,s),top(f,s),F.at(-1)],s);
      }
      if(lower((a+f)*.5)>base+.01 || Math.max(lower(a),lower(f))>base+.01){
        const p=A[0],q=F[0],inside=(R-.238)*s;
        skin(b,'flat',0x1e201d,[p,[inside,p[1]-.02,a],[inside,q[1]-.02,f],q],s);
        const archPoint=(u,k)=>{
          const x=(width(u)+(boxy?.026:.012))*s;
          return [x,lower(u)+k,wrap(u,x)];
        };
        skin(b,'metal',boxy?0x45473c:tint(paint,.797),
          [archPoint(a,0),archPoint(a,boxy?.066:.044),archPoint(f,boxy?.066:.044),archPoint(f,0)],s);
      }
    }
    if(middle)continue;
    const F=deckPatches(f),A=deckPatches(a);
    for(let j=0;j<F.length-1;j++){
      const seam=j===1||j===F.length-3;
      const c=seam?tint(paint,.378):tint(paint,(j===0||j===F.length-2)?.967:1.04);
      b.face(seam?'flat':'auto',c,[F[j],F[j+1],A[j+1],A[j]]);
    }
  }
  b.box('flat',under,0,base-.024,0,w-.43,.176,d*.92,47);
  for(const s of [-1,1]){
    const q=d*.5*s;
    const z=d*(s===1?profile.glassF:profile.glassB),lineY=profile.waist+.023;
    skin(b,'auto',tint(paint,.73),[coords(z,-1).at(-1),coords(z,1).at(-1),
      [R-.045,lineY,z],[-R+.045,lineY,z]],s);
    const l=coords(q,-1),r=coords(q,1),row=deckPatches(q);
    const contour=l.slice(-2).concat(row,r.slice(-2).reverse());
    // The full height of each end cap follows the same rounded corners as
    // its hood and wheel shoulders. The radiator, lights and rubber strips
    // then sit against the skin; none have to hang in front of a flat box.
    for(let j=1;j<contour.length;j++){
      const a=contour[j-1],f=contour[j];
      if(Math.abs(a[0]-f[0])<.00001)continue;
      const to=(p)=>[p[0]*.936,base,wrap(q,p[0]*.936)];
      skin(b,'auto',paint,[to(a),to(f),f,a],s);
    }
  }
  // Trim follows the same cross section as the pressed skin. Flat boxes
  // suspended at the car's maximum width float over its curved door skins.
  const h=base+.145;
  for(const s of [-1,1]){
    const skinPoint=(z,y,off=.006)=>{
      const p=coords(z,s);
      let i=1;
      while(i<p.length-1&&p[i][1]<y)i++;
      const [a,c]=[p[i-1],p[i]];
      const t=clamp((y-a[1])/(c[1]-a[1]||1));
      const x=mix(a[0],c[0],t)+off*s;
      return [x,y,wrap(z,x)];
    };
    function strip(material,color,z0,z1,lo,hi,off,n=1){
      let a=z0;
      for(let j=1;j<=n;j++){
        const f=mix(z0,z1,j/n);
        skin(b,material,color,[skinPoint(a,lo,off),skinPoint(a,hi,off),skinPoint(f,hi,off),skinPoint(f,lo,off)],s);
        a=f;
      }
    }
    const a=axle-H-.035;
    strip('auto',tint(paint,.62),-a,a,h-.092,h-.014,.019,3);
    strip('flat',0x353832,-.372*d,.369*d,Y-.144,Y-.116,.021,7);
    strip('metal',boxy?0x535147:tint(oldTin,.85),-.371*d,.369*d,Y-.117,Y-.104,.018,7);
    const doors=type==='van'?[.256,.012,-.328]:[-.233,-.016,.226];
    for(const k of doors){
      const z=k*d,lo=Math.min(lower(z)+.055,Y-.183),hi=Y-.016;
      for(let i=0;i<3;i++)strip('flat',seam,z-.0047,z+.0047,mix(lo,hi,i/3),mix(lo,hi,(i+1)/3),.0072);
    }
    const handles=type==='van'?[.045,-.044]:[-.176,.031];
    for(const k of handles){
      b.at(...skinPoint(k*d,Y-.075,.021),s*PI*.5,()=>{
        b.box('flat',under,0,0,-.013,.177,.045,.028,31);
        b.box('metal',0x9a9587,0,.005,.008,.127,.019,.017,31);
        if(detail)b.tube('flat',0x3f3c32,[.051*s,-.002,.013],[.051*s,-.002,.018],.006,.006,5,true);
      });
    }
    const paintMark=(m,color,z,y,w,h,uv,offset=.025)=>skin(b,m,color,
      [skinPoint(z-w*.5,y-h*.5,offset),skinPoint(z-w*.5,y+h*.5,offset),
        skinPoint(z+w*.5,y+h*.5,offset),skinPoint(z+w*.5,y-h*.5,offset)],s,
      s===1?[uv[1],uv[2],uv[3],uv[0]]:[uv[0],uv[3],uv[2],uv[1]]);
    const chip=r(-.53,.39);
    paintMark('ribbon',0xcfa780,-s*chip,h+.178,.451,.216,tile(5));
    paintMark('stain',0x867355,.03*s,h+.098,1.58,.214,tile(6).reverse(),.013);
    if(id==='taxi')paintMark('plate',0xccc6a9,.497,Y-.315,.688,.247,tile(11));
    if(type==='jeep')b.at(...skinPoint(0,base-.019,.059),s*PI*.5,()=>{
      b.box('metal',0x66614d,0,0,0,1.86,.074,.193);
      for(let j=0;j<7;j++)b.box('flat',0x3d4139,(j-3)*.249,.042,.006,.173,.013,.141,16);
    });
  }
}
// A continuous pressed-metal front, rolled around both corners. The thin
// rubber rubbing strip is a separate band of the same sweep.
function bumper(b,w,metal,heavy,detail) {
  const edge=[[-.484,-.273],[-.482,-.126],[-.472,-.052],
    [-.449,.027],[-.419,.071],[-.378,.093],[0,.105]];
  const form=detail?edge:edge.filter((_,i)=>i!==2&&i!==5);
  const plan=form.concat(form.slice(0,-1).reverse().map(([x,z])=>[-x,z]));
  const rim=[
    [-.104,.979,-.032,metal],[-.081,1,-.002,tint(metal,.89)],
    [-.047,1,.002,metal],[-.039,1.005,.009,0x353934],
    [.014,1.006,.011,0x343632],[.029,1,.002,0x45473c],
    [.076,.998,-.009,tint(metal,1.116)],[.101,.982,-.034,tint(metal,.862)]
  ];
  let prev;
  for(let k=0;k<rim.length;k++){
    if(!detail&&(k===2||k===5))continue;
    const [y,scale,dz,c]=rim[k];
    const row=plan.map(([x,z])=>[w*x*scale,y*(heavy?1.085:.948),z+dz]);
    if(prev){
      for(let j=0;j<row.length-1;j++){
        b.face(k===4?'flat':'metal',c,[prev[j],prev[j+1],row[j+1],row[j]]);
      }
    }else b.face('flat',0x2d302a,[...row].reverse());
    prev=row;
  }
  b.face('metal',metal,prev);
}
function lensPanel(b,index,side,x,y,w,h,detail=true,vertical=false,wrap=()=>0) {
  const ring=detail?[[-.437,-.5],[.406,-.5],[.474,-.441],[.5,-.285],[.5,.299],
    [.475,.418],[.396,.5],[-.408,.5],[-.489,.425],[-.5,-.359]]:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
  const bevel=detail?[[1.143,1.255,.002,0x2d302b],[1.126,1.211,.047,0x373a35],
    [1.035,1.071,.058,0x878677],[1,1,.062,0x3e4037]]:
    [[1.117,1.179,.012,0x353731],[1,1,.057,0x646454]];
  let edge;
  for(const [a,d,z,c] of bevel){
    const row=ring.map(([u,v])=>{const q=x+u*w*a;return [q,y+v*h*d,z+wrap(q)-.014*Math.max(0,side*u)];});
    if(edge)for(let k=0;k<row.length;k++){
      const n=(k+1)%row.length;
      b.face('metal',c,[edge[k],edge[n],row[n],row[k]]);
    }
    edge=row;
  }
  const [a,,c]=tile(index,2,2,.011);
  const uv=ring.map(([u,v])=>[mix(a[0],c[0],.5+(vertical?v:side*u)),mix(a[1],c[1],.5+(vertical?-u:v))]);
  const cover=index===0?0xc1bba4:index===1?0xb18971:0xa8aa9a;
  b.face('optic',cover,edge,uv);
}
function roundLamp(b,x,y) {
  b.tube('metal',0x3b3d32,[x,y,.013],[x,y,.056],.149,.141,16);
  b.tube('metal',0x8c8974,[x,y,.056],[x,y,.073],.14,.122,16);
  const ring=[],uv=[];
  for(let k=0;k<16;k++){
    const c=Math.cos(k*TAU/16),s=Math.sin(k*TAU/16);
    ring.push([x+c*.12,y+s*.12,.074]);
    uv.push([.25+c*.242,.25+s*.242]);
  }
  b.face('optic',0xccc6a9,ring,uv);
}
function grille(b,w,high,by,jeep,detail){
  const upper=jeep?.321:.194;
  b.box('flat',under,0,high+.022,.013,w*.463,upper+.042,.048,31);
  const n=jeep?9:5;
  for(let i=0;i<n;i++){
    const q=(i+.5-n*.5)/n;
    if(jeep)b.box('metal',0x898265,q*w*.449,high+.022,.047,.029,.319,.035,31);
    else b.box('metal',0x817d6e,0,high+.023+q*upper,.042,w*.454,.012,.018,49);
  }
  const trim=detail?0x9d9581:0x736f5e;
  for(const dir of [-1,1]){
    b.box('metal',trim,0,high+.022+dir*(upper*.5+.011),.043,w*.464,.02,.031,61);
  }
  if(detail){
    b.box('metal',0x736b55,0,high+.044,.063,.078,.073,.028);
    b.pane('flat',0x434639,0,high+.042,.079,.062,.047);
    b.at(0,high+.042,.081,0,()=>b.pane('flat',0xbbad82,0,0,0,.026,.026),0,PI*.25);
  }
  b.pane('flat',under,0,by+.148,.029,w*.427,.062);
  for(const a of [-1,0,1])b.pane('metal',0x88816e,a*.19,by+.148,.036,.012,.061);
}
function lights(b,car,p,detail) {
  const {id,d,w,type,paint}=car;
  const van=type==='van',jeep=type==='jeep',crash=id==='parcel'||id==='white';
  const shape=vehicleProfile(car,p);
  for(const end of [-1,1]){
    const front=end===1;
    b.at(0,0,d*.5*end,front?0:PI,()=>{
      const nose=d*.5*end;
      const wrap=x=>end*(shape.wrap(nose,x)-nose);
      const high=p.waist-(jeep?.220:van?.235:.265)-(front&&crash?.072:0);
      const by=(jeep||van)?.404:.315;
      const dark=jeep?0x4c4940:tint(paint,.64);
      b.at(0,by,0,0,()=>bumper(b,w,dark,van||jeep,detail),0,front&&crash?-.056:0);
      if(front)grille(b,w,high,by,jeep,detail);
      for(const s of [-1,1]){
        const broken=(front&&(id==='parcel'||id==='burn')&&s===1);
        const vertical=van&&!front;
        const x=s*w*(front&&jeep?.333:vertical?.379:.322),y=high+.017;
        if(front&&jeep)b.at(0,0,wrap(x),0,()=>roundLamp(b,x,y));
        else lensPanel(b,broken?3:front?0:1,s,x,y,vertical?.174:w*.171,vertical?.345:front&&!van?.135:.151,detail,vertical,wrap);
      }
      if(!front&&!jeep){
        b.box('flat',0x4d483b,0,high+.028,.025,.539,.189,.044);
        b.box('metal',0x827a62,0,high+.162,.041,.687,.032,.039);
      }
      const px=jeep&&!front?-.39:0,py=front||jeep?by+.074:high+.017;
      const pz=front||jeep?.147:.091;
      b.box('metal',0x625e51,px,py,pz-.024,.427,.183,.043,31);
      b.pane('plate',0xe8dfcb,px,py,pz,.402,.157,tile(CAR_PLOTS.indexOf(car)));
    });
  }
}
function mirrorHousing(b,paint,van,hero){
  const w=van?.184:.222,h=van?.296:.115;
  if(!hero) {
    b.box('auto',tint(paint,.68),0,0,0,w,h,.097);
    b.box('glass',0x91a1a1,0,0,-.052,w-.026,h-.023,.019,2);
    return;
  }
  const shape=[[-.347,-.5],[.394,-.453],[.5,-.211],[.471,.294],[.311,.5],[-.377,.467],[-.497,.198],[-.495,-.294]];
  const ring=(scale,z)=>shape.map(([x,y])=>[x*w*scale,y*h*scale,z]);
  const glass=ring(.836,-.055);
  b.face('glass',0xb4bdaf,[...glass].reverse(),shape.map(([x,y])=>[x+.5,y+.5]).reverse());
  let edge=ring(.91,-.053);
  b.face('flat',0x212a25,[...edge].reverse());
  for(const [scale,z,col] of [[1,-.027,0x353934],[.952,.023,tint(paint,.671)],[.686,.056,tint(paint,.777)]]){
    const row=ring(scale,z);
    for(let i=0;i<row.length;i++){
      const n=(i+1)%row.length;
      b.face('auto',col,[edge[i],edge[n],row[n],row[i]]);
    }
    edge=row;
  }
  b.face('auto',tint(paint,.81),edge);
}
// Two inset rings form a soft bevel (seats/cushions) instead of the flat
// printed interior that the old opaque windscreen stood in for.
function cushion(b,c,x,y,z,w,h,d,bevel=.035){
  const a=w*.5,h2=h*.5;
  const corner=[[-a+bevel,-h2],[a-bevel,-h2],[a,-h2+bevel],[a,h2-bevel],
    [a-bevel,h2],[-a+bevel,h2],[-a,h2-bevel],[-a,-h2+bevel]];
  const ring=(dz,k)=>corner.map(([q,r])=>[x+q*k,y+r*k,z+dz]);
  const A=ring(-d*.5,.92),B=ring(d*.5-Math.min(.037,d*.26),1),C=ring(d*.5,.92);
  b.face('flat',tint(c,.73),[...A].reverse());
  b.face('flat',tint(c,.99),C);
  for(let i=0;i<8;i++){
    const n=(i+1)%8;
    const light=i<3?.76:i<=5?1.07:.88;
    b.face('flat',tint(c,light),[A[i],A[n],B[n],B[i]]);
    b.face('flat',tint(c,light*1.04),[B[i],B[n],C[n],C[i]]);
  }
}
function cabinInterior(b,car,p,detail){
  const {w,d,type,id}=car;
  const Y=p.waist+.023,van=type==='van',jeep=type==='jeep';
  const gray=id==='silver'?0x655d58:id==='moss'?0x676044:id==='parcel'?0x6b6660:0x555753;
  const dash=0x343936,seats=type==='van'?.597:.465;
  const deck=y=>Y+y;
  const front=p.glassF*d,rear=p.glassB*d;
  b.box('flat',0x2d302b,0,Y-.407,(front+rear)*.5,w*.81,.095,front-rear+.04,47);
  b.box('flat',0x393834,0,Y+.008,front-.168,w*.85,.155,.418,31);
  const sy=deck(van?-.005:-.171),sz=front-d*(van?.234:.246);
  for(const s of [-1,1]){
    const x=s*w*.234;
    if(detail)b.at(x,sy,sz,0,()=>{
      cushion(b,tint(gray,.92),0,-.045,.077,seats,.147,.49);
      b.at(0,.222,-.166,0,()=>cushion(b,gray,0,0,0,seats*.961,.488,.128,.071),-.14);
      for(const hanger of [-1,1])b.tube('flat',0x736c60,[hanger*.07,.447,-.19],[hanger*.07,.534,-.19],.008,.008,5,false);
      cushion(b,tint(gray,1.16),0,.543,-.204,seats*.489,.152,.108,.028);
      b.pane('flat',0x847460,0,.261,-.103,seats*.63,.022);
    });else{
      b.box('flat',gray,x,sy-.018,sz+.029,seats,.152,.49,47);
      b.at(x,sy+.234,sz-.171,0,()=>b.box('flat',tint(gray,1.04),0,0,0,seats,.491,.109),-.14);
      b.box('flat',tint(gray,1.07),x,sy+.507,sz-.208,seats*.445,.142,.103,31);
    }
  }
  if(!van){
    const z=rear+d*.176;
    b.box('flat',tint(gray,.74),0,sy-.012,z,w*.761,.126,.41,31);
    b.at(0,sy+.152,z-.202,0,()=>b.box('flat',tint(gray,.92),0,0,0,w*.755,.329,.092,31),-.21);
    if(jeep||type==='wagon')b.box('flat',0x473f32,0,deck(-.016),rear+.33,w*.775,.053,.574,31);
  }else{
    // Bulkhead behind the two front seats. The parcel van's loading bay
    // is separated from its driving cab rather than a view through to town.
    const top=p.roof-.091,bottom=Y-.34;
    b.box('flat',0x514f47,0,(top+bottom)*.5,front-1.812,w*.832,top-bottom,.053,31);
    b.box('flat',0x3c3933,-.294,deck(.439),front-1.776,.322,.283,.032,31);
  }
  if(!detail)return;
  const radius=van?.191:.161,x=-w*.235,z=front-.391;
  b.at(x,Y+(van?.176:.117),z,0,()=>{
    const ring=(rr,i)=>[Math.cos(i*TAU/12)*rr,Math.sin(i*TAU/12)*rr,0];
    for(let i=0;i<12;i++){
      const a=ring(radius,i),q=ring(radius,i+1);
      b.face('flat',0x4c4941,[a,q,ring(radius-.028,i+1),ring(radius-.028,i)]);
      // Outer rubber thickness creates a silhouette through both side and
      // front windows. Reuse a single four-sided rim rather than many tubes.
      b.face('flat',0x272a26,[[a[0],a[1],-.026],[q[0],q[1],-.026],q,a]);
    }
    b.box('flat',0x313530,0,-.013,-.009,.095,.073,.042,31);
    for(const s of [-1,1])b.beam('flat',0x393c36,[0,-.035,-.005],[s*radius*.878,.009,0],.022,.026,false);
    b.tube('flat',under,[0,-.025,-.012],[0,-.054,.151],.028,.024,6,false);
  },.36);
  b.box('flat',dash,x,deck(.077),front-.226,.396,.114,.174,31);
  b.box('flat',0x454239,0,deck(.004),front-.411,.237,.141,.32,31);
  if(id==='parcel'){
    // Folded delivery docket and clipboard on the passenger dash, visible
    // through the damaged windscreen. All set inside the original shell.
    b.at(w*.235,deck(.089),front-.132,.21,()=>{
      b.box('flat',0x625f4e,0,0,0,.254,.014,.235,31);
      b.floor('flat',0xc5bba0,-.018,.008,-.009,.194,.199);
      for(let j=0;j<5;j++)b.floor('flat',0x827c6b,-.018,.0085,-.075+j*.024,.147-.009*j,.0026);
    });
  }
}
function cabin(b,car,p,r,detail) {
  const {id,w,d,paint,type}=car;
  const isVan=type==='van',jeep=type==='jeep';
  const Y=p.waist+.023,top=p.roof-.066,roofHalf=w*p.roofW*.5,base=w*.5-.045;
  const color=id==='burn'?0x39403c:r.pick([0x6b797c,0x626e74,0x627478,0x556266,0x596262]);
  const roofPaint=jeep?0x786f50:paint;
  cabinInterior(b,car,p,detail);
  for(const s of [-1,1]){
    // Pillars and infill panels share exactly the glass' sloped plane.
    const corners=(a0,b0,a1,b1,y0=Y,y1=top)=>{
      const xp=y=>mix(base,roofHalf,(y-Y)/(top-Y))*s;
      return [[xp(y0),y0,a0*d],[xp(y1),y1,a1*d],[xp(y1),y1,b1*d],[xp(y0),y0,b0*d]];
    };
    const pillar=(a0,b0,a1,b1,c=paint)=>skin(b,'auto',c,corners(a0,b0,a1,b1),s);
    const pane=(a0,b0,a1,b1,crack=false,broken=false)=>glass(b,color,corners(a0,b0,a1,b1),s,0,{crack,broken});
    if(isVan){
      pillar(p.glassB,.002,p.rb,.006);
      pillar(.002,.038,.006,.040);
      const door=corners(.038,.378,.040,.248);
      const p0=corners(.056,.352,.057,.257,Y+.036,top-.244);
      frame(b,'auto',tint(paint,.88),door,p0,s);
      glass(b,color,p0,s,0,{crack:id==='parcel'&&s===1});
      pillar(.378,p.glassF,.248,p.rf);
      const cargo=corners(-.398,-.028,-.391,-.031,Y+.088,top-.158).map(v=>[v[0]+s*.012,v[1],v[2]]);
      skin(b,'auto',tint(paint,.94),cargo,s);
      for(let i=0;i<4;i++)b.beam('metal',tint(paint,.74),cargo[i],cargo[(i+1)%4],.036,.022);
      if(id==='parcel'||id==='cargo'){
        const ad=corners(-.34,-.091,-.333,-.094,Y+.22,top-.33).map(v=>[v[0]+s*.024,v[1],v[2]]);
        const uv=id==='parcel'?tile(15):tile(12);
        skin(b,id==='parcel'?'sign':'plate',0xe2ddd1,ad,s,s===1?[uv[1],uv[2],uv[3],uv[0]]:[uv[0],uv[3],uv[2],uv[1]]);
      }
    }else{
      const k0=type==='sedan'?-.262:-.365;
      const k1=type==='sedan'?-.176:-.336;
      pillar(p.glassB,k0,p.rb,k1);
      if(type==='wagon'||jeep){
        pane(k0,-.205,k1,-.203);
        pillar(-.205,-.181,-.203,-.179);
        pane(-.181,-.016,-.179,-.013,jeep||id==='red');
      }else pane(k0,-.016,k1,-.013,id==='silver'&&s<0);
      pillar(-.016,.009,-.013,.014,jeep?0x534c3e:paint);
      pane(.009,p.glassF-.022,.014,p.rf-.013,(id==='white'||id==='burn')&&s===1,id==='white'&&s===1);
      pillar(p.glassF-.022,p.glassF,p.rf-.013,p.rf);
      const atWindow=[s*(base+.007),Y+.022,.022];
      b.beam('metal',tint(oldTin,.75),[atWindow[0],atWindow[1],d*k0],[atWindow[0],atWindow[1],d*(p.glassF-.02)],.018,.021);
    }
    if(!((id==='white'&&s<0)||(id==='parcel'&&s>0)||(id==='burn'))){
      const zz=(p.glassF-(isVan?.085:.061))*d;
      b.beam('flat',rubber,[s*(base-.012),Y+.053,zz],[s*(base+.143),Y+.124,zz-.025],.051,.045);
      b.at(s*(base+.15),Y+.153,zz-.024,-.36*s,()=>{
        const [mx,,mz]=b.point(0,0,0);
        b.area(mx,mz,.091,.092,{source:'mirror',sight:false});
        mirrorHousing(b,paint,isVan,detail);
      });
    }
  }
  // Windscreen and tailgate, with windscreen wipers.
  for(const s of [-1,1]){
    const z0=(s===1?p.glassF:p.glassB)*d,z1=(s===1?p.rf:p.rb)*d;
    const edge=[[-base,Y,z0],[base,Y,z0],[roofHalf,top,z1],[-roofHalf,top,z1]];
    const window=inset(edge,.935,.90,.003,2,s);
    if(isVan&&s===-1){
      skin(b,'auto',paint,edge,s);
      for(const a of [-1,1]){
        b.at(a*w*.218,1.71,z0+.026,PI,()=>{
          b.box('flat',0x393e3d,0,0,0,w*.35,.72,.072);
          b.pane('glass',0x4f5653,0,0,.047,w*.327,.653,uvWindow);
        });
      }
      b.beam('flat',0x494237,[0,.36,z0-.048],[0,top,z1-.048],.027,.023);
    }else{
      frame(b,'auto',paint,edge,window,s);
      glass(b,tint(color,1.09),window,s,2,{
        crack:(s===1&&['white','silver','burn'].includes(id))||(s===-1&&jeep),
        shield:s===1&&detail,permit:s===1&&(id==='silver'||id==='moss'),
        broken:s===1&&id==='parcel',seal:s===1&&id==='silver'
      });
    }
  }
  const rear=p.rb*d,front=p.rf*d;
  const roofZ=(rear+front)*.5;
  const roofLength=front-rear;
  const max=roofHalf+.032;
  const list=jeep||isVan?
    [[-max,top],[-max+.056,p.roof+.006],[0,p.roof+.039],[max-.056,p.roof+.006],[max,top]]:
    [[-max,top],[-max+.034,top+.037],[-max+.111,p.roof+.012],
      [-max*.48,p.roof+.039],[0,p.roof+.048],[max*.48,p.roof+.039],
      [max-.111,p.roof+.012],[max-.034,top+.037],[max,top]];
  const row=([z,k,taper])=>list.map(([x,y])=>[x*taper,top+(y-top)*k,z]);
  const roof=detail?[[front+.012,.853,.991],[front-.083,1,1.008],
    [roofZ,1.045,1],[rear+.087,.969,1.005],[rear-.025,.808,.991]]:
    [[front+.012,.877,.992],[roofZ,1.008,1],[rear-.025,.862,.992]];
  let edge=row(roof[0]);
  for(let j=1;j<roof.length;j++){
    const next=row(roof[j]);
    for(let i=1;i<list.length;i++)b.face('auto',tint(roofPaint,.995),[edge[i-1],edge[i],next[i],next[i-1]]);
    edge=next;
  }
  for(const s of [-1,1]){
    b.box('metal',tint(roofPaint,.76),s*(max-.012),top-.004,roofZ,.041,.039,roofLength+.074);
    const end=s===1?roof[0]:roof.at(-1),corners=row(end);
    skin(b,'auto',roofPaint,[...corners].reverse(),s);
    b.box('auto',roofPaint,0,top-.007,end[0],2*max,.033,.027);
  }
  if(detail){
    const x=roofHalf*.969,y=top-.008;
    b.face('flat',isVan?0x4a4b41:0x4c4941,[[-x,y,rear],[x,y,rear],[x,y,front],[-x,y,front]],undefined,.8);
  }
  if(isVan||jeep||type==='wagon'){
    for(const s of [-1,1]){
      const x=s*roofHalf*.767;
      b.box('metal',jeep?0x494635:0x747471,x,p.roof+.092,roofZ,.044,.052,roofLength*.912);
      for(const z of [-1,1])b.box('flat',0x343734,x,p.roof+.05,roofZ+z*roofLength*.384,.063,.089,.148);
    }
    const n=jeep?4:2;
    for(let j=0;j<n;j++)
      b.box('metal',0x635b49,0,p.roof+.135,roofZ+((j+.5)/n-.5)*roofLength*.92,roofHalf*1.63,.036,.051);
  }
  if(jeep){
    b.at(.021,.997,-d*.5-.092,PI,()=>{
      b.box('metal',0x444032,0,0,-.044,.43,.48,.15);
      wheel(b,.409,false,true,false,true);
    });
    for(const s of [-1,1])for(const y of [.937,1.346]){
      const z=y<Y?-.5*d:d*mix(p.glassB,p.rb,(y-Y)/(top-Y));
      b.at(s*.782,y,z,PI,()=>{
        b.box('metal',0x594f3c,0,0,.022,.128,.071,.036);
        b.tube('metal',0x5c5547,[s*.049,-.044,.048],[s*.049,.043,.048],.018,.018,6);
      });
    }
  }
}
function details(b,car,p,r) {
  const {id,w,d,paint}=car;

  if(id==='taxi'){
    b.box('flat',0x3e382a,0,p.roof+.063,-.015,.781,.069,.271);
    b.box('metal',0xbaa660,0,p.roof+.159,-.015,.726,.162,.227);
    for(const a of [0,PI])b.at(0,p.roof+.162,-.015,a,()=>b.pane('plate',0xdbd1b3,0,0,.117,.514,.139,tile(11)));
  }
  if(id==='cargo'){
    for(const s of [-1,1])b.box('metal',0x98958b,s*.31,p.roof+.197,-.52,.083,.086,3.319);
    for(let j=0;j<10;j++)b.box('metal',0x858375,0,p.roof+.199,-1.92+.323*j,.591,.05,.059);
    for(const zz of [-1.828,.486])b.box('flat',0x77653f,0,p.roof+.253,zz,.774,.025,.065);
  }
  if(id==='burn'){
    for(const s of [-1,1]){
      b.at(s*.064,0,d*.5+.086,s*.033,()=>{
        b.box('metal',0x453526,s*.554,.57,.007,.356,.161,.021);
        b.box('flat',0x20201f,s*.554,.57,.028,.31,.142,.014);
      },s*.03,s*.06);
    }
  }
  if(id==='moss'||id==='silver') {
    const sx=id==='moss'?.876:-.817;
    b.tube('metal',0x6d6c5a,[sx,p.waist+.035,p.glassF*d],[sx-.04,p.roof+.286,p.glassF*d-.127],.012,.006,5);
  }
}
export function vehicles(b) {
  const r=rng(73126);
  installVehicleMaterials(b);
  for(const [i,car] of CAR_PLOTS.entries()){
    const {x,z,yaw,w,d,id}=car;
    const p=lut[car.type];
    const detail=['silver','moss','white','parcel'].includes(id);
    const area=detail?'pileup':z<0?'crossroad':'cars';
    b.section(area,()=>{
      b.at(x,.031,z,yaw,()=>{
        b.decal(1,0,.018,0,w*1.54,d*1.257);
        b.decal(1,0,.015,0,w*1.18,d*1.052);
        const surfaces={
          auto:[car.wear<.68?'enamel':'auto',.137+i*.343,.318+i*.447],
          metal:['metal',i*.617,.832+i*.217]
        };
        b.finishAs(surfaces,()=>b.at(0,0,0,0,()=>{
          wheelset(b,car,p,r,detail);shell(b,car,p,r,detail);
          lights(b,car,p,detail);
          cabin(b,car,p,r,detail);details(b,car,p,r);
        },id==='parcel'?.017:id==='moss'?-.012:id==='silver'?.016:r(-.009,.008),id==='silver'?.024:r(-.011,.010)));
        for(const s of [-1,1]){
          b.grass(s*w*.503,-.027,r(-.21,.17)*d,.63,1.12,r(.25,.62),.97);
          if(car.wear>.82&&s>0)b.ivy(s*w*.483,p.roof*.72,-d*.13,.72,p.waist*.92,s,0,.56);
        }
      });
    },true);
  }
}
