import {PI,TAU,rng,tile,tint,mix,lerpColor,uvRect} from './forge.js';
import {sign} from './architecture.js';

const green=0x5d7567,trim=0x7d8b75,iron=0x434d45,bronze=0x76644b;
const terracotta=[0xb86a3e,0xb47c4c,0xa05f3e,0x91543b];
const x0=9.5,z0=-26.5,w=5.5,d=4.5,eave=2.699,ridge=4.843;
const lerp=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
function oldGlass(b,r,a,c,e,f,chance=.53){
  const k=r();
  if(k>chance+.18)return;
  const col=r.pick([0xbdcfc6,0xc0cbbb,0xaabeb9,0xc5cbbc]);
  if(k<chance*.57){
    // Grime and old putty at the lower rail, pale sky at the top. Vary
    // individual panes without changing the broken-pane distribution.
    b.face('relicGlass',[tint(col,.65),tint(col,.75),tint(col,1.1),col],
      [a,c,e,f],uvRect(.049,.016,.924,.974));
    if(r()<.18)b.face('ribbon',0x9ca395,[a,c,e,f],tile(3));
    return;
  }
  // Individually broken panes survive in the four corners, never a repeated decal.
  const A=lerp(a,f,r(.2,.8)),B=lerp(a,c,r(.09,.79)),C=lerp(e,c,r(.19,.56)),D=lerp(e,f,r(.21,.76));
  b.face('relicGlass',col,[a,B,A],[[0,0],[.45,0],[0,.45]]);
  if(k<chance+.09)b.face('relicGlass',col,[C,e,D],[[1,.64],[1,1],[.65,1]]);
  if(r()<.42)b.face('relicGlass',col,[B,c,lerp(c,e,.13)],[[.35,0],[1,0],[1,.13]]);
}
function stormWear(b){
  const age=rng(2455134);
  // Roof runoff formerly exited at these corners. The trough at the east
  // is broken; the other is still tied to the frame with two steel saddles.
  for(const s of [-1,1]){
    const x=s*(w-.038),z=d+.13;
    b.tube('metal',0x6a6855,[x,eave-.093,z],[x,eave-.26,z+.14],.058,.056,6);
    b.tube('metal',0x5d6457,[x,eave-.26,z+.14],[x,.79,z+.155],.056,.054,6,false);
    if(s<0){
      b.tube('metal',0x555d50,[x,.79,z+.155],[x,.247,z+.2],.054,.051,6,false);
      b.tube('metal',0x656857,[x,.247,z+.2],[x-.12,.157,z+.385],.052,.052,6,false);
    }
    for(const y of [.93,1.98])
      b.box('metal',0x6b6b5b,x,y,z+.142,.135,.038,.142,31);
    for(let i=0;i<4;i++){
      const u=x-age(.16,.42)*s;
      b.pane('stain',age.pick([0x626e53,0x737552,0x746e54]),u,age(.26,.39),d+.111,
        age(.13,.33),age(.28,.62),tile(age.pick([6,10,13])));
    }
  }
  // Foot traffic wiped the centre; water and crushed leaves collect along
  // the entrance edges and beside the raised beds, not as evenly spaced bands.
  for(const [x,z,cx,cz] of [[-.83,4.14,.42,.49],[.74,4.22,.42,.62],[-2.81,1.74,1.02,.37],[3.1,1.70,1.11,.40],[-2.52,-1.62,.75,.32]]){
    for(let i=0;i<5;i++){
      b.at(x+age(-cx,cx),.081,z+age(-cz,cz),age(-PI,PI),()=>{
        b.floor('stain',age.pick([0x8c9672,0xa3a181,0x72765d]),0,0,0,
          age(.21,.6),age(.14,.46),tile(age.pick([6,7,10,11,15])));
      });
    }
  }
}
function eastApron(b,soilAt){
  // The door bedding eroded into the garden. Only two fractured stone
  // toes survive under the old paving; packed earth carries the rest.
  const sections=[
    [-1.093,.138,.074,.044],[-.655,.194,.095,.052],
    [.064,.219,.113,.055],[.672,.182,.087,.051],[1.091,.119,.068,.045]
  ];
  function earth(p,dust){
    const x=x0+p[0],z=z0+p[2];
    const ground=soilAt?.(x,z)||{c:0xa7a484,shade:1};
    return {p,uv:[x/3.7,-z/3.7],c:lerpColor(ground.c,0xb4a282,dust),shade:ground.shade};
  }
  const profile=sections.map(([z,nose,knee,y])=>[
    earth([w-.035,y,z],.26),earth([w+knee,-.007,z],.076),earth([w+nose,-.016,z],0)
  ]);
  for(let i=1;i<profile.length;i++)for(let j=1;j<3;j++){
    const a=profile[i-1],d=profile[i],q=[a[j-1],d[j-1],d[j],a[j]];
    b.face('soil',q.map(v=>v.c),q.map(v=>v.p),q.map(v=>v.uv),q.map(v=>v.shade));
  }
  for(const [col,broken] of [
    [0x938872,[[-.044,.056,-.769],[-.035,.056,-.185],[.043,.040,-.227],[.132,.012,-.482]]],
    [0x8c816a,[[-.036,.055,.561],[-.042,.057,.978],[.067,.035,.941],[.119,.023,.752]]]
  ]){
    const p=broken.map(([x,y,z])=>[w+x,y,z]);
    b.face('stone',p.map((_,i)=>tint(col,[1.02,.98,.89,.73][i])),p);
    const a=p[2],d=p[3];
    b.face('stone',tint(col,.72),[d,a,[a[0],-.021,a[2]],[d[0],-.021,d[2]]]);
  }
}
function planter(b,r,x,z,width,depth,stone=false){
  const h=stone?.475:.38,base=stone?'brick':'timber',col=stone?0xc2b7a3:0x85694d;
  for(const s of [-1,1]){
    b.box(base,col,x,h*.5,z+s*depth*.5,width+.09,h,.108,31);
    b.box(base,col,x+s*width*.5,h*.5,z,.109,h,depth-.067,31);
    if(stone)b.box('stone',0xb7ae97,x,h,z+s*depth*.5,width+.178,.076,.137,31);
    else {
      for(const q of [-1,1])b.box('metal',iron,x+s*width*.5,h*.56,z+q*depth*.5,.144,h+.047,.133,31);
    }
  }
  b.floor('soil',0x8c704d,x,h-.049,z,width-.086,depth-.056);
  const [wx,,wz]=b.point(x,h,z);
  b.area(wx,wz,width+.082,depth+.059,{sight:false});
  b.veg({type:'grass',x:wx,y:h-.063,z:wz,width:width-.138,depth:depth-.09,height:r(.37,.79),density:1.55,flowers:.65});
  for(let k=0;k<4;k++){
    const xx=x+r(-width*.435,width*.435);
    b.box('timber',0xbaa677,xx,h+.105,z+.11,.017,.24,.025);
    b.box('timber',0xc3b591,xx,h+.239,z+.115,.111,.077,.015);
  }
  b.decal(1,x,.075,z,width+1.114,depth+.882);
}
function clayPot(b,r,x,y,z,size=1,flowers=false){
  const c=r.pick(terracotta),h=.341*size,u=.19*size;
  // Wheel-thrown clay: a foot, projecting shoulder, chipped lip, inside
  // wall and damp compost. Cap the base of suspended pots as well.
  const sides=14,dent=Math.abs(Math.round(x*37+z*13))%sides;
  const ring=(radius,level)=>Array.from({length:sides},(_,i)=>{
    const a=TAU*i/sides,w=u*radius*(1+.012*Math.sin(3*a+x));
    const chip=i===dent&&level>.94?.071:0;
    return [x+Math.cos(a)*w,y+h*(level-chip),z-Math.sin(a)*w];
  });
  const levels=[[.62,0],[.88,.742],[1.021,.76],[1.037,.951],[1.041,.992],[.906,1],[.872,.897]];
  const layers=levels.map(([width,v])=>ring(width,v));
  const bases=[1.11,.721,1.203,1.391,1.23,.814];
  for(let k=0;k<layers.length-1;k++){
    const a=layers[k],f=layers[k+1];
    const col=tint(c,bases[k]);
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides,d=k===0?.572:.861;
      const shade=q=>1+.034*Math.cos(q*2.76+x)-((q===dent&&k>=3)?.165:0);
      b.face('stone',col,[a[i],a[j],f[j],f[i]],null,[d*shade(i),d*shade(j),shade(j),shade(i)]);
    }
  }
  b.face('soil',0x886048,layers.at(-1));
  b.face('stone',tint(c,.73),layers[0].reverse());
  if(y<1.6)b.decal(0,x,y+.002,z,u*2.1,u*2.1);
  if(flowers){
    const [wx,wy,wz]=b.point(x,y+h*.89,z);
    b.veg({type:'grass',x:wx,y:wy,z:wz,width:u*1.433,depth:u*1.411,height:u*2.589,density:1.85,flowers:.81});
  }
}
function can(b){
  b.tube('metal',green,[0,.006,0],[0,.405,0],.193,.168,11,false);
  b.tube('metal',iron,[0,.002,0],[0,.031,0],.201,.199,11);
  b.tube('metal',trim,[0,.082,0],[0,.093,0],.193,.192,11,false);
  b.tube('metal',trim,[0,.352,0],[0,.363,0],.176,.176,11,false);
  const ring=(r,y)=>Array.from({length:11},(_,i)=>[r*Math.cos(TAU*i/11),y,-r*Math.sin(TAU*i/11)]);
  const outer=ring(.168,.405),rim=ring(.174,.42),inner=ring(.132,.423),water=ring(.139,.301);
  for(let i=0;i<11;i++){
    const j=(i+1)%11;
    b.face('metal',0x57695a,[outer[i],outer[j],rim[j],rim[i]]);
    b.face('metal',0x86907d,[rim[i],rim[j],inner[j],inner[i]]);
    b.face('metal',0x354637,[inner[i],inner[j],water[j],water[i]]);
  }
  b.face('flat',water.map((_,i)=>tint(0x466062,.608+.276*Math.cos(i*.62-.4))),water);
  b.face('flat',0x69817b,[[-.085,.302,.038],[-.046,.302,.062],[.04,.302,.084],[-.044,.302,.055]]);
  // The pierced brass rose is modelled on the plane normal to the spout.
  b.tube('metal',green,[.141,.186,0],[.547,.486,0],.063,.028,8);
  b.tube('metal',0xb0a47c,[.543,.48,0],[.609,.527,0],.041,.079,10);
  const spot=(u,v)=>[.611-.5801*u,.5284+.8145*u,v];
  for(const [n,r] of [[5,.024],[11,.052]])for(let k=0;k<n;k++){
    const a=TAU*(k+.33)/n,x=r*Math.cos(a),y=r*Math.sin(a);
    b.face('flat',0x332f25,[spot(x+.004,y),spot(x,y+.005),spot(x-.004,y),spot(x,y-.005)]);
  }
  let prev;
  for(let k=0;k<=8;k++){
    const a=PI*k/8,now=[.181*Math.cos(a),.378+.238*Math.sin(a),0];
    if(k)b.tube('metal',iron,prev,now,.018,.018,6,false);
    prev=now;
  }
  for(const s of [-1,1])b.box('metal',trim,.174*s,.38,0,.026,.067,.053);
  b.tube('metal',iron,[-.159,.338,0],[-.317,.406,0],.015,.015,5);
  b.tube('metal',iron,[-.317,.405,0],[-.351,.177,0],.015,.015,5);
  b.tube('metal',iron,[-.351,.178,0],[-.169,.151,0],.015,.015,5);
}
function envelopes(b){
  // Three slightly staggered packets. On the left one you see the
  // triangular paper fold, on the top one the gardener's green thumb mark.
  for(const [x,z,y,yaw,pitch,c,back] of [
    [-.116,.038,.919,-.362,0,0xd8bc8b,true],
    [.098,.013,.925,.218,-.024,0xf2dfa7,false],
    [.008,.091,.932,-.093,.072,0xeed6a4,false]
  ]){
    b.at(x,.9147,z,yaw,()=>b.decal(1,0,0,0,.247,.306));
    b.at(x,y,z,yaw,()=>{
      b.box('flat',c,0,0,0,.184,.009,.238);
      if(back){
        b.face('flat',0xa2835e,[[-.091,.005,-.111],[0,.005,-.012],[.091,.005,-.111]]);
        b.face('flat',0xe8c999,[[-.091,.006,-.119],[0,.006,-.029],[.091,.006,-.119]]);
        for(let i=0;i<4;i++)b.floor('flat',0x997552,-.019,.0055,.034+i*.016,.102-(i%3)*.008,.003);
      }else if(x>.08){
        // A shorter, older label on the packet underneath. The only fresh
        // thumbprint belongs to the packet the player is reading.
        const [p,,q]=tile(7);
        b.floor('sign',0xd6c692,0,.0055,-.025,.171,.16,uvRect(p[0],p[1]+.063,q[0],q[1]));
        b.floor('flat',0xba8650,0,.0055,.078,.164,.035);
        for(let i=0;i<5;i++)b.floor('flat',0x75613a,.003+i*.013,.006,.078,.004,.021);
      }else{
        b.floor('sign',0xfff8e9,0,.0055,0,.173,.213,tile(7));
        for(const s of [-1,1])b.floor('flat',0xa3805b,0,.0055,s*.111,.164,.0028);
      }
    },pitch);
  }
  // Hulls on the slats and the free end of the ball of twine. Keep these
  // very small details in the existing tabletop materials.
  for(const [x,z,a] of [[-.163,.226,.44],[-.182,.243,-.77],[-.125,.238,1.929],[.207,.182,2.1],[.227,.139,.366],[.254,.127,-.37],[.218,.151,1.044]]){
    b.at(x,.914,z,a,()=>{
      const end=[0,.001,.012],l=[-.004,.001,-.002],q=[0,.005,0],r=[.004,.001,-.002],tip=[0,.002,-.009];
      b.face('flat',0x3a2f21,[l,end,q]);b.face('flat',0x28251c,[q,end,r]);
      b.face('flat',0x514330,[l,q,tip]);b.face('flat',0x352d23,[q,r,tip]);
      b.face('flat',0xb7af8e,[[-.001,.005,-.002],[0,.002,.011],[.001,.005,-.002]]);
    });
  }
  const line=[[-.404,.959,-.132],[-.392,.919,-.118],[-.351,.917,-.078],[-.354,.917,-.016],[-.375,.917,.027],
    [-.413,.917,.043],[-.442,.917,.022],[-.439,.917,-.021],[-.413,.917,-.039],[-.371,.921,-.032],
    [-.33,.917,-.052],[-.315,.916,-.083],[-.325,.917,-.131]];
  for(let i=1;i<line.length;i++)b.beam('flat',0xb89868,line[i-1],line[i],.005,.004,false);
}
function seedTable(b,r) {
  b.at(2.8,0,-1.9,-.041,()=>{
    b.decal(0,0,.074,0,1.894,1.41);
    for(const i of [-1,1]){
      for(const j of [-1,1])b.box('timber',0x755b43,i*.49,.475,j*.251,.077,.826,.078);
      b.box('timber',0x92725a,0,.831,i*.265,1.061,.12,.038);
      b.box('timber',0x715741,i*.498,.341,0,.074,.073,.557);
    }
    b.box('timber',0x796044,0,.338,0,1.041,.055,.064);
    for(let i=0;i<5;i++){
      const c=r.pick([0x94735a,0xa58661,0xaf8f6c,0x8d7053]);
      b.box('timber',c,0,.888,(i-2)*.138,1.169,.051,.133);
      for(const s of [-1,1])b.box('flat',0x473d31,s*.501,.916,(i-2)*.138,.009,.006,.009,16);
    }
    // A heel of twine, a chipped pot and the gardener's seed envelopes.
    clayPot(b,r,.409,.914,-.154,.701,true);
    b.tube('timber',0xc9a975,[-.448,.914,-.171],[-.448,1.044,-.171],.063,.064,10);
    b.tube('flat',0x594632,[-.448,1.044,-.171],[-.448,1.048,-.171],.027,.026,10);
    for(let j=0;j<7;j++)b.tube('flat',0x927855,[-.448,.922+j*.017,-.171],[-.448,.928+j*.017,-.171],.066,.066,10,false);
    envelopes(b);
    // A handwritten wooden seed label.
    b.at(-.282,.923,.113,.52,()=>{
      b.box('timber',0xcab78b,0,0,0,.037,.008,.258);
      for(let j=0;j<4;j++)b.box('flat',0x615345,0,.005,-.059+j*.03,.027,.002,.006);
    });
  });
  b.area(12.3,-28.4,1.183,.711,{sight:false});
}
function shedWall(b,r,len,parts,halfDoor,normal,isEnd) {
  const max=len*.5;
  for(const s of [-1,1]) {
    const a=halfDoor,step=(max-halfDoor)/parts;
    b.box('brick',0xccc6a9,s*(max+halfDoor)*.5,.289,0,max-halfDoor,.59,.209,31);
    b.box('stone',0xa6a18b,s*(max+halfDoor)*.5,.607,0,max-halfDoor+.069,.098,.276);
    for(let j=0;j<=parts;j++) {
      const px=s*(a+j*step);
      b.box('metal',j?green:iron,px,1.493,0,j?.072:.131,2.426,.125);
      b.box('metal',trim,px,2.546,0,.102,.071,.151);
      if(j===parts)continue;
      const next=px+step*s,mid=(px+next)*.5;
      for(const y of [1.476,2.292]) b.box('metal',green,mid,y,.008,step,.041,.054);
      for(const [a0,b0] of [[.643,1.477],[1.477,2.29],[2.292,2.669]]) {
        const left=Math.min(px,next)+.026,right=Math.max(px,next)-.026;
        oldGlass(b,r,[left,a0,0],[right,a0,0],[right,b0,0],[left,b0,0],.47);
      }
    }
    if(!isEnd)b.ivy(s*(max-.37),2.741,.117,r(.773,1.971),r(1.11,2.581),0,1,r(.61,1.03));
    if(normal>0&&s===1)b.ivy(halfDoor+.468,2.694,.156,1.253,1.526,0,1,.843);
  }
  b.box('metal',iron,0,eave-.024,.01,len+.147,.123,.16);
  b.box('metal',trim,0,eave+.062,.01,len+.176,.051,.199);
  b.box('metal',green,0,2.289,.01,2*halfDoor,.091,.119);
  for(const s of [-1,1])b.beam('metal',green,[s*(halfDoor-.06),2.321,.034],[s*.724,2.655,.034],.061,.071);
  if(isEnd){
    b.box('metal',green,0,(eave+ridge)*.5,0,.09,ridge-eave,.102);
    for(const s of [-1,1]){
      let last=[0,ridge,0];
      for(let j=1;j<=4;j++){
        const x=s*max*j/4,y=mix(ridge,eave,j/4);
        const left=last,right=[x,y,0];
        if(j<4){
          b.box('metal',trim,x,(eave+y)*.5,0,.049,y-eave,.075);
          oldGlass(b,r,[left[0],eave,0],[x,eave,0],right,left,.36);
        }
        last=right;
      }
    }
  }
}
export function glasshouse(b,soilAt) {
  const T=b.T,r=rng(981172);
  const mat=new T.MeshStandardMaterial({map:b.texture('glass'),color:0xc5d6cd,side:T.DoubleSide,
    vertexColors:true,transparent:true,opacity:.46,roughness:.27,metalness:.07,depthWrite:false});
  mat.name='District / old glass';mat.forceSinglePass=true;
  b.mats.set('relicGlass',mat);
  b.section('wintergarden',()=>{
    b.at(x0,0,z0,0,()=>{
      // Floor gaps and trail dust deliberately break the grid underfoot.
      b.floor('soil',0xd8c19d,0,.047,0,w*2,d*2);
      for(let i=-5;i<=5;i++)for(let j=-4;j<=4;j++)if(Math.abs(i)<2||Math.abs(j)<2){
        if(r()<.11)continue;
        b.at(i,.055,j,r(-.037,.037),()=>{
          b.box('stone',r.pick([0xa19882,0x928971,0xa8a087,0x938776]),0,0,0,.943,.032,.941,31);
          if(r()<.31)b.floor('ribbon',0xbeb296,0,.019,0,.866,.82,tile(r.pick([7,11,15])));
        });
      }
      eastApron(b,soilAt);
      for(const s of [-1,1]) {
        b.at(0,0,s*d,s===1?0:PI,()=>shedWall(b,r,2*w,4,1.204,s,false));
        b.at(s*w,0,0,s*.5*PI,()=>shedWall(b,r,2*d,3,1.151,s,true));
      }
      for(let j=0;j<=8;j++){
        const x=mix(-w,w,j/8);
        for(const s of [-1,1]){
          const A=[x,ridge,0],E=[x,eave,s*d];
          b.beam('metal',green,A,E,.088,.126);
          b.beam('metal',trim,[x,eave-.317,s*d],[x,eave+.519,s*d*.69],.059,.053);
          if(j<8)for(let k=0;k<4;k++){
            const l=lerp(A,E,k/4),n=lerp(A,E,(k+1)/4);
            const c=[l[0]+w*.25,l[1],l[2]],f=[n[0]+w*.25,n[1],n[2]];
            oldGlass(b,r,l,c,f,n,.43);
          }
        }
        if(j%2===0)b.box('metal',iron,x,eave-.046,0,.098,.076,d*2);
      }
      for(let k=-4;k<=4;k++){
        const y=mix(ridge,eave,Math.abs(k/4));
        b.box('metal',k===0?iron:green,0,y+.031,k*d/4,w*2+.144,k===0?.146:.05,.071);
      }
      for(const s of [-1,1]){
        b.tube('metal',bronze,[-w-.091,eave-.062,s*(d+.131)],[w+.091,eave-.062,s*(d+.131)],.071,.071,7);
      }
      b.cast(false,()=>{
        for(let i=0;i<9;i++){
          const px=-w+.132+i*1.334;
          b.tube('metal',green,[px,ridge+.062,0],[px,ridge+.328,0],.064,.009,5,false);
        }
      });
      // Nursery, raised beds and a forgotten watering can.
      planter(b,r,-2.974,2.74,2.697,1.487,true);
      planter(b,r,3.126,2.746,2.671,1.665);
      planter(b,r,-3.106,-2.49,2.574,1.711);
      b.at(-1.239,.047,-1.732,.58,()=>can(b));
      clayPot(b,r,-1.68,.048,-2.366,.826,true);
      clayPot(b,r,-1.929,.048,-3.819,1.187,true);
      clayPot(b,r,4.41,.048,-3.841,1.616,true);
      for(let j=0;j<4;j++){
        const xx=r(-4.37,-2.013),zz=r(-3.942,-2.174),h=r(2.072,2.263);
        for(const s of [-1,1])b.tube('metal',0x665841,[xx+s*.18,h+.218,zz],[xx,3.425,zz*.872],.008,.008,5,false);
        clayPot(b,r,xx,h,zz,.82,true);
      }
      seedTable(b,r);
      // Hang below the gutter so the fair announcement can be read from
      // the narrow passage, even from a low or crouched eye position.
      b.at(-2.324,2.177,4.683,-.027,()=>{
        sign(b,9,0,0,0,1.581,.684,0xf6e8c1);
        for(const s of [-1,1]){
          b.tube('metal',bronze,[s*.622,.349,-.021],[s*.622,.464+s*.023,-.071],.013,.011,6);
          b.tube('metal',trim,[s*.622,.303,.008],[s*.622,.303,.022],.015,.013,6);
        }
      },.061,-.039);
      b.ivy(-4.118,4.087,1.523,2.383,3.646,0,1,.89);
      b.ivy(3.805,4.387,-.234,1.561,2.622,0,-1,.91);
      b.ivy(.691,3.921,-1.521,1.642,1.062,0,-1,.74);
      stormWear(b);
    });
  },true);
  for(const s of [-1,1]){
    for(const q of [-1,1]){
      b.area(x0+s*3.351,z0+q*d,4.392,.239);
      b.area(x0+q*w,z0+s*2.817,.231,3.421);
    }
  }
  const floor=b.ctx.groundHeight;
  b.ctx.groundHeight=(x,z)=>Math.abs(x-x0)<w&&Math.abs(z-z0)<d?.072:floor(x,z);
}
