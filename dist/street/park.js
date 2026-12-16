/*
 * The jetty is part of the walkable surface. The irregular ring around the
 * pond is ankle- to shin-deep; scanning the same boundary as the water mesh
 * keeps the deeper-water exclusion from cutting off any of the paths.
 */
import {PI,TAU,rng,mix,tint,tile,smooth} from './forge.js';
import {pondPoint,pondRatio} from './terrain.js';
import {footbridge} from './footbridge.js';
const pier={x:-14.08,z:-45.44,w:2.08,d:3.13,h:.188};

function ridge(b){
  // A low grassy terrace outside the accessible garden rail. Keep the centre
  // level: it is the distant animal path seen beyond the water at the end.
  const xs=[-15.06,-13.34,0,1.668],zs=[-69.988,-71.38,-73.43,-74.938];
  const ys=[-.004,.67,.67,-.004];
  const p=(i,j)=>[xs[i],Math.min(ys[i],ys[j]),zs[j]];
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)
    b.face('soil',[0xb2ba83,0xc0c290,0xd1d2a4,0xb6b87f],[p(i,j),p(i+1,j),p(i+1,j+1),p(i,j+1)]);
  b.grass(-6.64,.574,-71.269,12.676,.279,.218,.44);
  b.grass(-6.76,.655,-73.384,13.116,.239,.39,.721);
  b.grass(-13.38,.579,-72.372,.396,2.139,.417,1.028);
  b.grass(.08,.572,-72.307,.46,2.019,.389,.874);
  const base=b.ctx.groundHeight;
  b.ctx.groundHeight=(x,z)=>{
    if(z>zs[0]||z<zs[3]||x<xs[0]||x>xs[3])return base(x,z);
    return .67*Math.min(1,(x-xs[0])/(xs[1]-xs[0]),(xs[3]-x)/(xs[3]-xs[2]),
      (zs[0]-z)/(zs[0]-zs[1]),(z-zs[3])/(zs[2]-zs[3]));
  };
}

function shore(b){
  const contour=Array.from({length:196},(_,i)=>pondPoint(TAU*i/196,.737,false));
  const zs=contour.map(p=>p[1]),min=Math.min(...zs),max=Math.max(...zs);
  const n=Math.ceil((max-min)/.398),step=(max-min)/n;
  for(let i=0;i<n;i++){
    const z=min+(i+.5)*step, xs=[];
    for(let k=0;k<contour.length;k++){
      const [x0,z0]=contour[k], [x1,z1]=contour[(k+1)%contour.length];
      if((z0>z)!==(z1>z))xs.push(mix(x0,x1,(z-z0)/(z1-z0)));
    }
    xs.sort((a,c)=>a-c);
    for(let k=0;k+1<xs.length;k+=2){
      b.bound(xs[k],xs[k+1],z-step*.501,z+step*.501,{sight:false,source:'pond'});
    }
  }
  const prior=b.ctx.groundHeight;
  b.ctx.groundHeight=(x,z)=>{
    if(x< -25.5||x>-.5||z< -60.8||z> -43.2)return prior(x,z);
    const water=-.317*smooth(1.01,.793,pondRatio(x,z,false));
    const board=smooth(.12,-.11,Math.max(Math.abs(x-pier.x)-pier.w*.5,Math.abs(z-pier.z)-pier.d*.5));
    return mix(water,pier.h,board);
  };
}
function mooring(b,postY){
  // A slack length left on the planks. Build one continuous skin through
  // the coil, the free end and the two turns around the wood, so a close
  // photograph cannot look into the joints between little cylinders.
  const path=[];
  for(let i=0;i<=53;i++){
    const u=i/53,t=TAU*(1-u)*2.693+.361;
    const d=.086+u*.121+.004*Math.cos(t*3.1);
    path.push([-.714+d*Math.cos(t)+.008*Math.sin(2*t),.203+.003*Math.cos(2*t),-1.071+d*.852*Math.sin(t)]);
  }
  path.push([-.429,.206,-1.113],[-.391,.211,-1.224],[-.456,.215,-1.326],[-.642,.223,-1.386],
    [-.789,.258,-1.404],[-.886,postY-.275,-1.396]);
  for(let i=0;i<=36;i++){
    const a=TAU*2.166*i/36,d=.104+.002*Math.cos(2*a);
    path.push([-1.023+d*Math.cos(a),postY-.215+.071*i/36,-1.376+d*Math.sin(a)]);
  }
  path.push([-.989,postY-.139,-1.273],[-1.041,postY-.171,-1.243],[-1.089,postY-.241,-1.26]);
  const curve=new b.T.CatmullRomCurve3(path.map(q=>new b.T.Vector3(...q)),false,'centripetal');
  const n=104,sides=5,frames=curve.computeFrenetFrames(n,false);
  let prev;
  for(let j=0;j<=n;j++){
    const p=curve.getPointAt(j/n),ring=[];
    for(let i=0;i<sides;i++){
      const angle=TAU*i/sides+.021*j;
      const d=.0133+.00056*Math.cos(j*.824);
      ring.push(p.clone().addScaledVector(frames.normals[j],d*Math.cos(angle))
        .addScaledVector(frames.binormals[j],d*Math.sin(angle)).toArray());
    }
    if(prev)for(let i=0;i<sides;i++){
      const k=(i+1)%sides;
      const strand=(q,v)=>tint(0xb6a17d,.919+.147*Math.cos(q*TAU*2/sides+v*1.516));
      b.face('flat',[strand(i,j-1),strand(k,j-1),strand(k,j),strand(i,j)],[prev[i],prev[k],ring[k],ring[i]]);
    }
    if(!j)b.face('flat',0x756951,ring.slice().reverse());
    if(j===n)b.face('flat',0x897456,ring);
    prev=ring;
  }
  b.decal(3,-.716,.19,-1.069,.627,.541);
}
function oldPost(b,x,z,h,color){
  const count=11;
  for(let i=0;i<count;i++){
    const theta=i*TAU/count,next=(i+1)*TAU/count;
    const p=(a,r,y)=>[x+r*Math.cos(a),y,z-r*Math.sin(a)];
    const tex=(s,y)=>[y*.937+z,s*.058+x];
    const a=p(theta,.105,-.099),d=p(next,.105,-.099);
    const c=p(theta,.089,h),f=p(next,.089,h);
    const wash=a=>p(a,.101,.084+.014*Math.sin(a*2.0+z));
    const u=wash(theta),v=wash(next);
    const lower=0x34362b,tideline=tint(color,.654);
    b.face('timber',[lower,lower,tideline,tideline],[a,d,v,u],
      [tex(i,0),tex(i+1,0),tex(i+1,v[1]),tex(i,u[1])]);
    b.face('timber',[tideline,tideline,color,color],[u,v,f,c],
      [tex(i,u[1]),tex(i+1,v[1]),tex(i+1,h),tex(i,h)]);
    const e=p(theta,.079,h+.006),g=p(next,.079,h+.006);
    b.face('timber',0xb7aa8a,[c,f,g,e]);
    const heart=a=>p(a,.047+.006*Math.sin(a*3+z),h+.0062);
    const l=heart(theta),n=heart(next);
    b.face('timber',[0xd3c099,0xcfba93,0x927c5d,0x957f5f],[e,g,n,l]);
    b.face('timber',[0xd6c193,0x907658,0x957f5d],[[x,h+.006,z],l,n]);
    if(i===2||i===6||i===9){
      const o=p(theta,.017+.009*Math.sin(i),h+.0071);
      const n=p(theta,.079,h+.0071),k=p(theta+.098,.079,h+.0071);
      b.face('flat',0x3e382e,[o,n,k]);
    }
  }
}
function brokenPlank(b,colour,outline){
  b.face('timber',colour,outline);
  for(let i=0;i<outline.length;i++){
    const a=outline[i],e=outline[(i+1)%outline.length];
    b.face('timber',tint(colour,.61),[[a[0],a[1]-.061,a[2]],[e[0],e[1]-.061,e[2]],e,a]);
  }
}
function board(b,colour,h,width,depth,serial){
  const x=width*.5,z=depth*.5;
  b.box('timber',tint(colour,.817),0,h-.031,0,width,.061,depth,15);
  // Splash-darkened ends and a silvery strip worn along the walking line.
  const ends=[-x,-x*(.58+.122*Math.sin(serial)),x*(.63+.118*Math.cos(serial*.86)),x];
  const pigments=[tint(colour,.652),tint(colour,1.031),colour,tint(colour,.739)];
  for(let i=0;i<3;i++){
    const l=ends[i],r=ends[i+1],a=pigments[i],d=pigments[i+1];
    b.face('timber',[a,d,d,a],[[l,h,z],[r,h,z],[r,h,-z],[l,h,-z]]);
  }
}
function jetty(b,r){
  const {x,z,w,d,h}=pier;
  const plank=0xb6b8b2,wet=0x645b48;
  let postY=.713;
  b.at(x,0,z,0,()=>{
    for(const side of [-1,1]){
      b.box('timber',wet,side*.73,.064,0,.148,.154,d-.084,31);
      for(const end of [-1,1]){
        const px=side*1.023,pz=end*1.376;
        const y=end<0?r(.57,.81):r(.338,.495);
        const damaged=side>0&&end>0;
        oldPost(b,px,pz,y,tint(0xa09983,r(.87,1.34)));
        const tied=side<0&&end<0;
        if(tied)postY=y;
        if(!tied)b.tube('metal',0x594a35,[px,y-.134,pz],[px,y-.079,pz],.096,.096,9,false);
        if(!damaged){
          const wind=end<0?4:2;
          for(let k=0;k<wind;k++) {
            const yr=y-(tied?.137:.199)+k*.015;
            const color=tint(tied?0x68604d:0x9d8b63,r(.82,1.22));
            b.tube(tied?'metal':'flat',color,[px,yr,pz],[px,yr+.016,pz],tied?.0965:.104,tied?.097:.103,11,false);
          }
        }
        b.area(x+px,z+pz,.147,.147,{sight:false,source:'bollard'});
      }
    }
    const count=15,sz=d/count;
    for(let i=0;i<count;i++){
      const p=sz*(i+.5)-d*.5, edge=r(-.016,.031);
      const c=tint(plank,r(.71,1.2)*(i<4?.887:1));
      if(i===2){
        // A diagonal break exposes the joist instead of an unnaturally even slot.
        brokenPlank(b,c,[[-1,h,p+.094],[.162,h,p+.094],[.475,h,p-.092],[-1,h,p-.092]]);
        brokenPlank(b,tint(c,.818),[[.327,h,p+.091],[1,h,p+.09],[1,h,p-.09],[.561,h,p-.09]]);
      }else{
        b.finishAs({timber:['timber',i*.617,i*.317]},()=>{
          b.at(edge,0,p,r(-.006,.006),()=>board(b,c,h,w+r(-.06,.042),sz-r(.008,.025),i));
        });
      }
      if(i%2===0)for(const side of [-1,1]){
        const nx=side*.719;
        b.tube('metal',0x504736,[nx,h-.002,p],[nx,h+.002,p],.0096,.0095,6);
      }
    }
    for(const j of [1,5,11,13]){
      b.floor('stain',0xe8edbd,r(-.61,.62),h+.004,-d*.5+(j+.53)*sz,r(.46,1.07),r(.24,.53),tile(r.pick([7,11,15])));
    }
    mooring(b,postY);
    for(const [x,z,sz,yaw] of [[-.152,.916,.12,.713],[.728,.338,.098,-1.093],[-.681,.402,.134,-.283]]){
      b.at(x,h+.002,z,yaw,()=>b.floor('marks',0xd8b988,0,0,0,sz,sz,tile(1)));
    }
    b.decal(1,0,.019,.013,w*1.45,d*1.25);
  });
}
// A fallen gardener's marker, off the old jetty trail. Time has left just
// enough of its enamel and leaf stamp to reward looking down on the way by.
// This little shore dressing belongs to the existing jetty batches; it is
// deliberately not a fourth clue, a barrier, or a new walking surface.
function gardenerMarker(b){
  const x=-17.45,z=-41.37;
  b.at(x,b.ctx.groundHeight(x,z),z,.233,()=>{
    const p=(u,v,o=0)=>[u,.028+.053*u-.074*v+o,v];
    const board=[[-.293,.084],[-.215,.145],[.239,.133],[.303,.079],
      [.261,-.117],[-.218,-.122],[-.283,-.072]];
    const coat=[[-.225,.074],[-.179,.111],[.197,.102],[.238,.066],
      [.202,-.081],[-.18,-.087],[-.223,-.053]];
    const patch=(m,c,points,o)=>{
      const area=points.reduce((sum,[u,v],k)=>{
        const [h,j]=points[(k+1)%points.length];return sum+u*j-v*h;
      },0);
      b.face(m,c,(area>0?points.slice().reverse():points).map(a=>p(...a,o)));
    };
    b.finishAs({timber:['timber',.454,.766]},()=>{
      b.face('timber',[0x776a51,0x897456,0x927c5b,0x7e6a51,0x635844,0x594a39,0x756348],board.map(a=>p(...a)));
      for(let i=0;i<board.length;i++){
        const a=board[i],d=board[(i+1)%board.length];
        b.face('timber',[0x433f31,0x454133,i===2?0x6a6048:0x61553c,0x66573f],
          [[a[0],-.02,a[1]],[d[0],-.02,d[1]],p(...d),p(...a)]);
      }
    });
    patch('metal',0x584d43,coat,.0039);
    const enamel=coat.map(([u,v])=>p(.936*u+.002,.873*v,.005));
    b.face('flat',[0x54757a,0x4a6661,0x456367,0x476367,0x425957,0x53817e,0x527471],enamel);
    patch('flat',0x646e5e,[[-.156,.069],[-.12,.049],[-.05,.052],[-.039,.074],[-.084,.082]],.0054);
    patch('flat',0x566965,[[.068,-.052],[.116,-.053],[.13,-.032],[.161,-.047],[.152,-.063]],.0054);
    patch('flat',0x718078,[[-.191,.08],[.164,.087],[.206,.059],[.159,.075]],.0057);
    patch('flat',0x958477,[[-.206,-.039],[-.185,-.065],[-.115,-.069],[-.164,-.055]],.0057);
    patch('flat',0x6a6454,[[.13,-.062],[.194,-.06],[.199,-.035],[.182,-.049]],.0057);
    // Hand-painted sprig: one stem and three leaves. The matte hand mark
    // is still readable at standing height, not a bright pickup outline.
    patch('flat',0xa8b69e,[[-.037,.066],[-.039,.044],[-.011,-.065],[.001,-.059],[-.021,.056]],.0058);
    for(const points of [
      [[-.029,.022],[-.074,-.005],[-.087,-.037],[-.044,-.029],[-.023,-.01]],
      [[-.019,.034],[.018,.006],[.058,-.003],[.043,.036],[.006,.052]],
      [[-.014,-.008],[-.002,-.053],[.035,-.069],[.026,-.036],[.005,-.014]]
    ])patch('flat',0xb6c1a8,points,.0059);
    for(const [u,v] of [[-.153,.022],[.145,.017]]){
      patch('flat',0x484b44,[[u-.013,v],[u,v-.011],[u+.013,v],[u,v+.011]],.006);
      patch('metal',0x909188,[[u-.006,v],[u,v-.005],[u+.005,v],[u,v+.004]],.0065);
    }
    for(const [u,v,a,d] of [[.244,.098,.275,.073],[-.257,.064,-.238,.015],[.213,-.102,.261,-.094]]){
      patch('flat',0x56493a,[[u,v],[a,d],[a-.006,d+.004]],.0008);
    }
  });
}
function waterFlower(b,x,y,z,yaw,r){
  const scale=r(.746,1.123),lift=r(.94,1.384),rose=r()<.372;
  b.at(x,y,z,yaw,()=>{
    const cream=rose?0xf9dfd4:0xfff1de,inner=rose?0xe7a6a4:0xe9c593;
    const at=(a,d,h,side=0)=>[d*Math.cos(a)-side*Math.sin(a),h,d*Math.sin(a)+side*Math.cos(a)];
    for(const layer of [0,1]){
      const n=layer?6:9;
      for(let j=0;j<n;j++){
        const a=(j+.37*layer)*TAU/n+r(-.06,.06);
        const width=r(.0197,.0255)*(layer?.749:1);
        const h=r(.034,.051)+layer*.018,d=r(.058,.074)-layer*.031;
        const tip=at(a+.037,d,h),vein=at(a,d*.526,.005+h*.256);
        const left=at(a,d*.526,.006+h*.347,width),right=at(a,d*.526,.006+h*.347,-width);
        const lobe=side=>at(a+.018,d*.819,.002+h*.756,width*side*.672);
        const base=at(a,.002,.006+layer*.004);
        const edge=tint(cream,r(.92,1.101));
        // A cupped petal curls either side of the central fold. The basal
        // lobes overlap under the golden ring of stamens.
        b.face('soot',[inner,edge,inner],[base,left,vein]);
        b.face('soot',[inner,inner,edge],[base,vein,right]);
        b.face('soot',[edge,cream,0xfffaeb,inner],[left,lobe(1),tip,vein]);
        b.face('soot',[inner,0xfffaeb,cream,edge],[vein,tip,lobe(-1),right]);
      }
    }
    for(let i=0;i<10;i++){
      const t=TAU*i/10,f=t+TAU/10,y=.052+.004*Math.sin(5.36*i);
      b.face('soot',[0xffca53,0xe89a14,0xefaf29],[[0,.047,0],at(f,.017,.041),at(t,.017,.041)]);
      b.face('soot',[0xb66b2b,0xe49912,0xffdc5c,0xffda73],
        [at(t,.016,.024,.004),at(t,.016,.024,-.004),at(t,.018,y,-.002),at(t,.018,y,.002)]);
      b.face('soot',[0xf2bc35,0xf2c22c,0xffda45],
        [at(t,.011,.036,.003),at(t,.011,.036,-.003),at(t,.012,y+.004)]);
    }
  },0,0,scale,scale*lift,scale);
}
function pad(b,plant,serial,r){
  const {x,z,rad,yaw,bloom,tone}=plant;
  const y=.018+serial*.00137;
  const image=r()<.5?0:1,shade=serial%3===0?0xf3efd3:0xebf8e4;
  const colour=tint(shade,tone);
  // A soft contact band sits just under the leaf, not on its upper face.
  b.decal(0,x-.019,.0137,z+.013,rad*2.83,rad*2.681);
  b.at(x,y,z,yaw,()=>{
    const edge=[],uv=[],n=10,cx=.5625+image*.125;
    const rx=rad*1.16,rz=rad*r(.943,1.114);
    for(let j=0;j<n;j++){
      const a=-j*TAU/n,c=Math.cos(a),s=Math.sin(a);
      edge.push([rx*c,.003+.0038*Math.cos(a*2.1)+r(-.002,.002),rz*s]);
      uv.push([cx+.0608*c,.125-.1216*s]);
    }
    for(let j=0;j<n;j++){
      const k=(j+1)%n;
      b.face('sign',[tint(colour,bloom?.68:.967),colour,colour],
        [[0,0,0],edge[j],edge[k]],[[cx,.125],uv[j],uv[k]]);
    }
  });
  if(bloom)waterFlower(b,x,y,z,yaw,r);
}
function lilies(b,r) {
  const local=rng(754884);
  for(const [a,spread] of [[.11,.034],[.756,.066],[1.079,.041],[1.994,.055],[2.671,.041],[3.56,.056],[4.92,.05],[5.65,.038]]){
    const row=[];
    for(let k=0;k<9;k++){
      const [x,z]=pondPoint(a+r(-spread,spread),r(.764,.955));
      const rad=r(.071,.164),yaw=r(0,TAU);
      const tone=r.pick([.864,.981,1.047,.927])*r(.918,1.087);
      row.push({x,z,rad,yaw,tone,bloom:k===3||k===7});
    }
    // A seed may land on top of a neighbour in an inlet. Slide later
    // pads outwards a little, retaining the uneven shoreline groupings.
    row.sort((a,b)=>Number(b.bloom)-Number(a.bloom));
    for(let i=0;i<row.length;i++){
      const p=row[i],x=p.x,z=p.z;
      let best=-1;
      for(let j=0;j<20;j++){
        const d=.079*Math.sqrt(j),u=j*2.39996323+p.yaw;
        const px=x+d*Math.cos(u),pz=z+d*Math.sin(u);
        let separation=1;
        if(pondRatio(px,pz)>.969)continue;
        for(let k=0;k<i;k++){
          const q=row[k];
          separation=Math.min(separation,Math.hypot(q.x-px,q.z-pz)/(q.rad+p.rad));
        }
        if(separation>best){
          best=separation;
          p.x=px;p.z=pz;
          if(best>.914)break;
        }
      }
      pad(b,p,i,local);
    }
  }
}
// A broken, tilted crown and a darker waterline read as an irregular
// shoreline stone. The foot of each is below the unbroken earth plane;
// spend those unseen bottom faces on more sides for the exposed rock.
function beachStone(b,seed,c,x,y,z,rx,ry,rz,sides){
  const r=rng(seed),phase=r(0,TAU),tilt=r(0,TAU);
  const foot=[],rim=[],dye=[];
  const crown=[x+rx*r(-.25,.25),y+ry*r(.88,1.08),z+rz*r(-.21,.26)];
  const bottom=tint(c,.57);
  for(let i=0;i<sides;i++){
    const a=phase+TAU*(i+r(-.111,.111))/sides;
    const dx=Math.cos(a)*rx,dz=-Math.sin(a)*rz,w=r(.842,1.12);
    const lift=.56+.156*Math.sin(a+tilt)+r(-.077,.091);
    const k=w*r(.682,.906);
    foot.push([x+dx*w,-.037,z+dz*w]);
    rim.push([x+dx*k,y+lift*ry,z+dz*k]);
    dye.push(tint(c,r(.946,1.119)*(.76+.24*smooth(.018,.064,y+lift*ry))));
  }
  b.finishAs({stone:['stone',r(.05,.95),r(.05,.95)]},()=>{
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides;
      b.face('stone',[bottom,bottom,dye[j],dye[i]],[foot[i],foot[j],rim[j],rim[i]]);
      b.face('stone',[dye[i],dye[j],tint(c,1.27)],[rim[i],rim[j],crown]);
    }
  });
}
function bank(b,r){
  for(let i=0;i<38;i++){
    const angle=r(0,TAU);
    if(Math.sin(angle)>.94&&Math.abs(Math.cos(angle))<.188)continue;
    const [x,z]=pondPoint(angle,r(.986,1.044));
    const w=r(.11,.38);
    b.at(x,0,z,angle+r(-.41,.4),()=>{
      const stone=tint(r.pick([0x8c8167,0x706954,0x6a6859,0x615e55]),r(.72,1.23));
      beachStone(b,4521+i,stone,0,-.013,0,w*.51,w*.42,w,8);
      beachStone(b,9831+i,tint(stone,1.18),w*.543,-.021,w*.49,w*.36,w*.26,w*.51,5);
      if(i%3===0)b.floor('marks',0x9a934c,w*.11,.03,0,w*1.7,w*2.15,tile(11));
    });
  }
}
export function park(b){
  const r=rng(639204);
  shore(b);
  b.section('horizon',()=>ridge(b));
  b.section('jetty',()=>{jetty(b,r);footbridge(b);gardenerMarker(b)},true);
  b.section('waterlilies',()=>{lilies(b,r);bank(b,r)},false,41);
}
