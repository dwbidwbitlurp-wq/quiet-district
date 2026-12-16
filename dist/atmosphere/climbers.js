import {random, clamp, mix, smooth, TAU} from './math.js';
import {SPRITE as P} from './atlas.js';

const palette=[
  [.81,.96,1.08], [.92,1.03,.96], [1.01,1.05,.86],
  [1.13,1.07,.81], [.87,1.04,1.03], [1.31,1.11,.69]
];

// Establish a skeletal vine against the masonry and grow in small,
// overlapping shoots from it. Leave negative space between stems. Large
// stretched mats turn into conspicuous strips from the corner of the eye;
// use two scales of short spray, and reserve individual leaves for nearby LODs.
export function growIvy(anchor, seed, card, branch) {
  const {x,y,z}=anchor, w=anchor.width??1, h=anchor.height??1;
  if(!Number.isFinite(x+y+z+w+h)||w<=0||h<=0)return;
  const dx=anchor.dx??0,dz=anchor.dz??(dx?0:1);
  const length=Math.hypot(dx,dz)||1;
  const nx=dx/length,nz=dz/length;
  const tx=nz,tz=-nx,dir=Math.atan2(tz,tx);
  const density=clamp(anchor.density??1,.12,3);
  const rng=random(seed*1763+7653),a=(lo,hi)=>lo+(hi-lo)*rng();
  const light=anchor.light??a(.83,1.15);
  const n=clamp(Math.round(w*density*1.07),1,17);
  const lane=w/n;
  const wall=(u,v,d)=>[x+tx*u+nx*d,v,z+tz*u+nz*d];
  const shade=(height,s)=>light*(.72+.35*s)*(.88+.12*smooth(.031,1.7,height));

  // Rotate each waxy leaf about the foot of its petiole. Roll fans out the
  // silhouette; pitch and the shallow fold separate it from the flat brick.
  function leaf(px,py,pz,size,roll,drop,gain,tint,level){
    const yaw=dir+a(-.39,.39);
    const pitch=a(-.35,.61);
    const height=size*a(.84,1.16);
    card(P.ivyLeaf,px,py,pz,size,height,yaw,gain,{
      roll:drop?(roll<0?-2.82:2.82)+roll*.46:roll,
      pitch,warp:a(-.15,.22)*size,
      tall:true,wind:a(.031,.076),level,nx,ny:a(.37,.84),nz,
      wrap:.3,bottom:.76,top:1.04,tint,flip:rng()<.5
    });
  }

  for(let i=0;i<n;i++){
    const middle=((i+a(.29,.72))/n-.5)*w;
    const phase=a(0,TAU),bend=a(-.42,.51)*Math.min(.94,lane);
    const wave=a(.19,.62)*Math.min(.91,lane);
    const span=h*a(.61,1.04);
    const top=y+a(-.12,.06)*Math.min(h,1.7);
    // Retaining banks can sit slightly below mapped sea level. Preserve
    // such sprigs rather than lifting roots into the spectator's view.
    const bottom=Math.max(Math.min(.024,top-span*.3),top-span);
    const run=top-bottom;
    if(run<=.015)continue;
    const tCount=clamp(Math.ceil(run/.58),2,16);
    const radius=clamp(lane*.010+run*.0014,.004,.021);
    const uAt=(t)=>middle+bend*(t-.15)+wave*(.68*Math.sin(phase+t*7.9)+.32*Math.sin(phase*1.71+t*17.6));
    const dAt=(t)=>.027+.038*Math.sin(phase+2.7*t)**2;
    const skeleton=[];
    for(let j=0;j<=tCount;j++){
      const t=j/tCount;
      skeleton.push([...wall(uAt(t),mix(bottom,top,t),dAt(t)), radius*(1-.82*t)]);
    }
    branch(skeleton,4,light*.66,.14,n>4||y>6?1:0);

    const shoots=clamp(Math.round(run*a(1.7,2.52))+1,2,18);
    for(let j=0;j<shoots;j++){
      const t=(j+a(.18,.79))/shoots;
      if(rng()<.115&&j!==shoots-1)continue;
      const side=(i+j)%2?1:-1;
      const u=uAt(t), v=mix(bottom,top,t);
      const age=rng();
      const broad=Math.min(1.43,lane*a(.53,1.10)+.14);
      const height=Math.min(run*.82,a(.49,.94)*(.89+broad*.29));
      const reach=a(.27,.58)*broad;
      const tone=shade(v,age);
      const stain=palette[Math.floor(rng()*palette.length)];
      const spread=u+reach*side*.48;
      const [px,py,pz]=wall(spread,v-height*a(.37,.69),dAt(t)+a(.04,.093));
      card(j%4===0?P.vine:P.ivyMat,px,py,pz,broad,height,dir+a(-.23,.23),tone,{
        tall:true,hanging:true,level:0,wind:a(.1,.2),roll:a(-.25,.25),
        pitch:a(-.17,.23),nx,ny:.57,nz,wrap:.39,bottom:.74,
        tint:stain,flip:rng()<.5
      });

      // The short support junction remains visible in exposed stretches.
      // Keep leaf and stem together in depth so neither floats off the wall.
      const offset=a(.075,.20)*Math.min(1.28,lane+.33);
      const rise=a(-.27,.13)*height;
      const node=wall(u+side*reach,v+rise,dAt(t)+offset);
      if(j%3===0&&run>.64&&y<6.4){
        branch([
          [...wall(u,v,dAt(t)),radius*.52],
          [...wall(u+side*reach*.52,v+rise*.43,dAt(t)+offset*.68),radius*.33],
          [...node,radius*.14]
        ],3,tone*.83,.066,2);
      }
      const big=a(.135,.261)*(1+.23*age);
      leaf(...node,big,side*a(.54,1.29),j%3===0,tone*a(.81,1.24),stain,1+j%2);
      const leaves=age>(y>6.4?.73:.45)?2:1;
      for(let k=1;k<leaves;k++){
        const d=(k+1)/(leaves+1),s=k%2?-1:1;
        const q=wall(u+reach*d*side,v+rise*d+s*a(.035,.112),dAt(t)+offset*d);
        leaf(...q,big*a(.58,.82),(s*side)*a(.41,1.56),j%4===0,tone*a(.69,1.23),
          k===1?stain:palette[0],k===1&&j%3===0?1:2);
      }
    }

    // Some shoots have found a sill or cornice and now hang free in a
    // light curtain, darker at the root and warm green at the growing tip.
    if(run>.4&&i%3!==1){
      const t=a(.68,.94),strand=Math.min(run*.78,a(.34,1.56));
      const d=dAt(t)+a(.095,.186),[px,py,pz]=wall(uAt(t),mix(bottom,top,t)-strand,d);
      card(i%4===0?P.fringe:P.vine,px,py,pz,Math.min(.82,lane*a(.46,.93)+.18),strand,
        dir+a(-.33,.33),light*a(.65,.94),{
          tall:true,hanging:true,level:i%2,wind:a(.16,.33),nx,ny:.37,nz,
          pitch:a(-.38,.26),roll:a(-.16,.16),wrap:.24,bottom:1.0,
          tint:palette[i%5],flip:rng()<.5
        });
    }
  }
}
