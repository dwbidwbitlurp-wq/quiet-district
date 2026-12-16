import {random, clamp, TAU, smooth, field, byAnimal} from './math.js';
import {SPRITE as P} from './atlas.js';
import {wetAt, pondPoint} from '../street/terrain.js';

export function pathsAt(paths,rectangles) {
  // Subdivide paths into a coarse grid once. The spacing of an unrelated
  // road outside a cell cannot change which stems lie on a particular verge.
  const bins=new Map(),cell=5;
  const key=(x,z)=>Math.floor(x/cell)*8192+Math.floor(z/cell);
  function put(a,b,c,d,shape){
    for(let i=Math.floor(a/cell);i<=Math.floor(b/cell);i++){
      for(let j=Math.floor(c/cell);j<=Math.floor(d/cell);j++){
        const k=i*8192+j;
        if(!bins.has(k))bins.set(k,[]);
        bins.get(k).push(shape);
      }
    }
  }
  for(const path of paths){
    const r=path.width*.5;
    for(let i=1;i<path.points.length;i++){
      const [x,z]=path.points[i-1],[x1,z1]=path.points[i];
      const u=x1-x,v=z1-z, k=1/(u*u+v*v || 1);
      put(Math.min(x,x1)-r-1.6,Math.max(x,x1)+r+1.6,
        Math.min(z,z1)-r-1.6,Math.max(z,z1)+r+1.6,{x,z,u,v,k,r});
    }
  }
  if(!paths.length)for(const {x,z,width,depth} of rectangles){
    put(x-width*.5-1.6,x+width*.5+1.6,z-depth*.5-1.6,z+depth*.5+1.6,
      {x,z,rx:width*.5,rz:depth*.5});
  }
  return (x,z)=>{
    const nearby=bins.get(key(x,z));
    let best=3;
    if(nearby)for(const q of nearby){
      const dx=x-q.x,dz=z-q.z;
      if(q.k){
        const t=clamp((dx*q.u+dz*q.v)*q.k);
        best=Math.min(best,Math.sqrt((dx-t*q.u)**2+(dz-t*q.v)**2)-q.r);
      }else best=Math.min(best,Math.max(Math.abs(dx)-q.rx,Math.abs(dz)-q.rz));
    }
    return best;
  };
}
function footprints(shapes){
  const boxes=shapes.map(({x,z,w,d,width,depth,yaw=0,pond=false})=>{
    const a=(w??width)*.5,b=(d??depth)*.5;
    return {x,z,a,b,cs:Math.cos(yaw),sn:Math.sin(yaw),r:Math.max(a,b)*1.5+2,pond};
  }).filter(b=>b.a>0&&b.b>0);
  return (x,z)=>{
    let best=6;
    for(const p of boxes){
      const dx=x-p.x,dz=z-p.z;
      if(Math.abs(dx)>p.r||Math.abs(dz)>p.r)continue;
      const u=dx*p.cs-dz*p.sn,v=dz*p.cs+dx*p.sn;
      const d=Math.max(Math.abs(u)-p.a,Math.abs(v)-p.b);
      if(d<best)best=d;
    }
    return best;
  };
}

export function paintMeadow(ctx,leaves,blades){
  const card=leaves.card;
  // Keep the stage seeds independent. A change to a waterside path must
  // not relocate a flower by the starting puddle or at the animal crossing.
  let rand=random(0xd0cef00d);
  const bridgeDeck=(x,z)=>Math.abs(x+26.388)<1.9&&Math.abs(z+49.66)<4.56;
  const a=(x,y)=>x+(y-x)*rand();
  const path=pathsAt(ctx.parkPaths||[],ctx.parks?.paths||[]);
  const car=footprints(ctx.cars||ctx.parks?.cars||[]);
  const stats={clumps:0,flowers:0,reeds:0};
  const green=[.89,1,.76],pale=[1.11,1.02,.92],cool=[.73,.95,1.05];
  // The footpath reaches the water under a wooden landing. Redirect
  // reeds to its sides after sampling, keeping every other tuft in place.
  function pierEdge(x,z,w){
    if(z< -47.18||z> -43.49||Math.abs(x+14.08)>2.1)return x;
    const side=x< -14.08?-1:1;
    return -14.08+side*Math.max(Math.abs(x+14.08),1.25+w*.54);
  }
  // Sunlight reaches this street from the park. The old west wall
  // protects part of the near verge; the facing weeds catch sky light.
  const streetLight=(x,z)=>1+smooth(20.3,25.9,z)*(
    -.58*smooth(-.42,-3.12,x)+.32*smooth(.65,1.59,x)*(1-smooth(26.4,28.5,z)));
  function tuft(x,y,z,height,light,options={}) {
    const {weed=0,flowers=.025,moist=false,extra=.54,moss=.24,road=false,lawn=0}=options;
    // Grasses on sunlit turf have a narrow crown at ground level. Their
    // leaf tips spread over adjoining plants; that removes the straight
    // dark footing of a grass card without a second layer over the meadow.
    const root=.61-.248*lawn, bottom=.56+.51*lawn;
    const h=Math.min(height*a(.76,1.21)*(1+.105*lawn),byAnimal(x,z)?.738:Infinity);
    const w=Math.min(clamp(h*a(1.34,2.14)*(1+.175*lawn),.21,1.19+.07*lawn),options.potSpan??Infinity);
    x=pierEdge(x,z,w);
    light*=1+.14*lawn;
    if(road&&z>20.3&&y<.13)light*=streetLight(x,z);
    const yaw=rand()*Math.PI;
    const wind=clamp(.17+h*.43,.08,.61);
    const tint=moist?cool:rand()<.25?pale:green;
    const mayReed=moist&&rand()<.34;
    const rareFlower=!mayReed&&rand()<flowers;
    const extraLeaf=rand()<weed;
    const sprite=mayReed?P.reeds:rareFlower?P.daisies:
      extraLeaf?(rand()<.38?P.fern:P.nettles):
      rand()<.19?P.tassel:rand()<.32?P.sedge:P.meadow;
    const size=mayReed?1.32:rareFlower?1.22:extraLeaf?1.23:1;
    const lod=options.level??(rand()>.43?0:rand()<.68?1:2);
    stats.clumps++;
    if(!moist&&!extraLeaf)blades?.plant(x,y,z,h,light,.42+.20*lawn);
    if(rareFlower){stats.flowers++;blades?.blossom(x,y,z,h*1.19,light);}
    if(mayReed)stats.reeds++;
    if(rand()<moss){
      card(P.moss,x,y+a(.005,.011),z,w*1.65,w*1.09,yaw,light*a(.58,.87),{
        flat:true,tint,level:road?0:lod,bottom:1,top:1,wind:0,flip:rand()<.5});
    }
    card(sprite,x,y-.007,z,w*size,h*size,yaw,light*a(.89,1.16),{
      tint:rareFlower?null:tint,wind,nx:a(-.25,.25),ny:1,nz:a(-.25,.25),
      root,bottom:road?.47:bottom,level:lod,flip:rand()<.5,
      leanX:h*a(-.14,.11),leanZ:h*a(-.12,.12)});
    if(rand()<extra){
      card(extraLeaf?P.sedge:P.meadow,x+a(-.029,.029),y-.009,z+a(-.034,.034),
        w*a(.8,1.12),h*a(.71,1.1),yaw+Math.PI*.5+a(-.35,.35),light*a(.78,1.08),{
          tint,wind,nx:a(-.26,.26),ny:1,nz:a(-.31,.31),root,bottom,
          level:rand()<.47?(lod===0?0:1):2,flip:rand()<.5});
    }
  }
  function roadTufts(){
    function region(left,right,north,south,spacing,zone){
      const street=zone==='street', alley=zone==='alley';
      for(let i=left+spacing*.45;i<right;i+=spacing){
        for(let j=north+spacing*.45;j<south;j+=spacing){
          const x=i+a(-.44,.44)*spacing,z=j+a(-.44,.44)*spacing;
          const curb=street?Math.abs(x)-5.4:-99;
          const auto=car(x,z);
          if(auto<-.24||wetAt(x,z,.078))continue;
          const carEdge=1-smooth(.03,.94,auto);
          const edge=Math.min(x-left,right-x,z-north,south-z);
          const waves=field(x*.67+2,z*.55+7,313);
          const scatter=field(x*1.77,z*1.5,50);
          const band=Math.abs(x-.84*Math.sin(z*.43)-.51*Math.sin(z*.17));
          let amount=street?
            (.24+.48*smooth(1.5,4.52,band))
              +.31*(1-smooth(.12,.95,Math.abs(curb)))
              -.29*(1-smooth(.93,1.68,band)):
            (alley?.55:.33)+.48*(1-smooth(.5,1.85,edge));
          amount+=(waves-.53)*.94+(scatter-.5)*.49+carEdge*.49;
          if(street && z>30 && Math.abs(x)<2)amount*=.33;
          if(alley && Math.abs(x+13)<.78)amount*=.41;
          if(alley && Math.abs(x+15.35)<.54 && Math.abs(z+12.5)<.97)amount*=.30;
          if(!street && !alley && z< -6 && Math.abs(x)<1.9)amount*=.35;
          if(rand()>clamp(amount,.013,.97))continue;
          const h=clamp(.085+waves*.19+scatter*.069+carEdge*.156+
            .12*(1-smooth(.2,.82,Math.abs(curb)))+
            .093*(1-smooth(.1,2.1,edge)),.094,.62);
          const light=clamp(.74+.63*field(.51*x,.45*z,97)+a(-.15,.22),.55,1.53);
          const y=curb>0?.07:0;
          tuft(x,y,z,h,light,{
            weed:clamp(.054+carEdge*.14+.18*(1-smooth(.04,.65,edge))),
            flowers:street?.059:.023,extra:.72,moss:street?.57:.48,road:true
          });
        }
      }
    }
    region(-7.93,7.93,1,38.2,.315,'street');
    region(-28.5,29.8,-3.99,.99,.38,'cross');
    region(-6.43,5.94,-19.95,-4,.37,'center');
    region(-15.93,-10.07,-18.95,-4,.306,'alley');
    region(-20.94,-16,-18.97,-10.65,.34,'alley');
  }
  function fieldTufts(){
    const step=.498;
    for(let i=-31.87;i<31.96;i+=step){
      if(i>=-23&&i-step< -23)rand=random(0x01b34b3d);
      for(let j=-69.97;j< -20.01;j+=step){
        const x=i+a(-.44,.44)*step,z=j+a(-.44,.44)*step;
        if((x< -3.9&&x> -19.1&&z> -33.08) || (x< -22.21&&z> -32.12))continue;
        if(x>4 && x<15 && z< -22 && z> -31)continue;
        if(x>6&&z> -20.22)continue;
        if(bridgeDeck(x,z))continue;
        const pathEdge=path(x,z);
        if(pathEdge<-.38||wetAt(x,z,.07))continue;
        const marsh=!!wetAt(x,z,.72);
        const nearArch=(x>-.5&&x<10&&z> -48.6&&z< -37.5);
        const nearGiraffe=(x>2&&x<10&&z> -50.2&&z< -44.26);
        const w=field(x*.26,z*.23,200),v=field(.77*x,.72*z,601);
        const scatter=field(x*1.9,z*2.7,66);
        const clump=clamp(.61+.29*w+.30*(v-.5)+.19*(scatter-.46));
        const trail=smooth(-.42,.09,pathEdge);
        if(rand()>trail*(marsh?.98:nearArch?.99:clump))continue;
        let h=(.16+.285*w+.142*v)*(.64+.36*trail);
        if(nearGiraffe)h*=1.24;
        if(nearArch)h*=1.17;
        if(marsh)h+=.199;
        if(x> -17&&x< -9&&z> -37&&z< -33)h*=.76;
        if(z< -58 || Math.abs(x)>23)h*=1.21;
        if(nearGiraffe&&x>3.1&&x<6&&z> -47.8)h*=.64;
        const light=clamp(.97+.47*v+.26*(w-.51)+a(-.07,.08),.69,1.59);
        const preserve=(x>-.92&&x<11.52&&z> -52)||marsh;
        const lawn=preserve?0:trail*smooth(-31.93,-37.72,z)*smooth(-76,-69,z);
        tuft(x,0,z,h,light,{
          lawn,
          moist:marsh,weed:nearGiraffe?.035:.074,
          flowers:nearArch?.148:.052,moss:.11,extra:nearArch?.76:.41
        });
      }
    }
    // A ribbon of reed beds follows the eastern inlet, not the open paths.
    for(let i=0;i<78;i++){
      const theta=a(-2.2,2.3);
      const [x,z]=pondPoint(theta,a(1.007,1.077));
      if(bridgeDeck(x,z)||path(x,z)<.06||wetAt(x,z,.018))continue;
      tuft(x,0,z,a(.39,.75),a(.79,1.33),{moist:true,weed:.2,extra:.68,moss:.45});
    }
  }
  function patch({x,y,z,width=1,depth=1,height=.29,density=1,light=1,flowers=.08}){
    if(!Number.isFinite(x+z+width+depth)||width<=0||depth<=0)return;
    const count=clamp(Math.round(width*depth*8.75*density),1,600);
    const pot=y>.15&&width<.48&&depth<.48;
    const spread=pot?.32:1;
    for(let i=0;i<count;i++){
      const u=a(-.49,.49),v=a(-.49,.49);
      const px=x+u*width*spread,pz=z+v*depth*spread;
      if(bridgeDeck(px,pz))continue;
      const py=y??(ctx.groundHeight?.(px,pz)||0);
      if(py<.14&&wetAt(px,pz,-.11))continue;
      const h=height*a(.8,1.25)*(1-clamp(Math.sqrt(u*u+v*v)-.29)*.57);
      if(h<=0)continue;
      tuft(px,py,pz,h,light*a(.78,1.21),{
        weed:.16,flowers,extra:.57,moss:pot?0:.33,road:true,level:i<3?0:i%3,
        potSpan:pot?Math.min(width,depth)*1.62:undefined
      });
    }
  }
  // Soft-edged drifts of flowering grasses. A dense layer of ordinary
  // blades supports the sparser, taller heads, especially against the light.
  function drift(x,z,rx,rz,height,light,flowers) {
    const n=Math.max(16,Math.ceil(Math.PI*rx*rz*10.6));
    for(let i=0;i<n;i++){
      const t=rand()*TAU,r=Math.sqrt(rand());
      let px=x+Math.sin(t)*rx*r;
      const pz=z+Math.cos(t)*rz*r;
      if(wetAt(px,pz,.04)||car(px,pz)<-.13)continue;
      const detail=field(px*2.7,pz*2.2,721);
      const edge=1-smooth(.53,1.08,r);
      const h=Math.min(height*(.45+.40*edge+.41*detail),byAnimal(px,pz)?.86:Infinity);
      const v=light*a(.87,1.19)*(.84+.23*edge)*(z>20.3?streetLight(px,pz):1);
      const lod=i%4<2?0:i%4===2?1:2;
      const yaw=a(-1.27,1.35);
      const w=clamp(h*a(1.05,1.54),.24,1.32);
      px=pierEdge(px,pz,w);
      const bend=h*a(.08,.20);
      const wind=clamp(.19+h*.46,.18,.73);
      const tint=i%5?[1.03,1,.86]:[1.16,1.08,.94];
      const rise=h*.115*Math.sin(t*7.7);
      if(i%4===0 && h>.32){
        card(P.moss,px,.009,pz,w*1.28,w*.78,yaw,light*.82,{
          flat:true,wind:0,level:0,tint,bottom:1,top:1});
      }
      card(i%8===1?P.sedge:P.meadow,px,-.008-Math.abs(rise)*.5,pz,w,h,yaw,v,{
        wind,tint,level:lod,flip:i%2===0,nx:.12,ny:1,nz:-.18,
        bottom:.43,top:1.29,rise,leanX:bend,leanZ:-bend*.37});
      blades?.plant(px,0,pz,h,v,.78);
      stats.clumps++;
      if(rand()<.4){
        const flower=rand()<flowers;
        if(flower)stats.flowers++;
        const tall=Math.min(h*a(1.12,1.39),byAnimal(px,pz)?.955:Infinity);
        if(flower)blades?.blossom(px,0,pz,tall,v);
        card(flower?P.daisies:P.tassel,px+a(-.08,.08),-.008,pz+a(-.09,.09),
          w*a(.79,1.12),tall,yaw+a(.7,1.52),v,{
            wind,level:lod,nx:.06,ny:1,nz:-.08,top:1.33,bottom:.59,
            leanX:bend*.61,leanZ:-bend*.43,flip:rand()<.5});
      }
    }
  }
  function wornMargins(){
    // The full-length grass gives way to short, trampled shoots at the
    // path edge. Keep these out of the pond and the well-worn trail centre.
    for(let i=0;i<1220;i++){
      const x=a(-2.2,9.3),z=a(-48.7,-33.5);
      const d=path(x,z);
      if(d<-.59||d>.27||wetAt(x,z,.1))continue;
      const light=a(.91,1.49);
      const h=(.087+.176*smooth(-.59,.18,d))*a(.76,1.21);
      const yaw=a(0,TAU);
      const level=i%4<2?0:i%4===2?1:2;
      const w=h*a(1.09,1.68);
      card(i%4===0?P.sedge:P.meadow,x,-.013,z,w,h,yaw,light,{
        wind:.14,level,bottom:.46,flip:i%2===0,leanX:h*.11,leanZ:-h*.09});
      if(i%3===0)card(P.moss,x,.011,z,w*1.59,w*1.13,yaw,light*.94,{
        flat:true,wind:0,level,bottom:1,top:1});
      stats.clumps++;
      blades?.plant(x,0,z,h,light);
    }
  }
  // Where the right-hand trunk broke the paving, a stand of tall grasses
  // catches the light. The short approach and the circular trail stay open.
  function sunPatch(){
    rand=random(0xd5216ef6);
    for(let i=0;i<54;i++){
      const t=rand()*TAU,d=Math.sqrt(rand());
      const x=7.34+Math.cos(t)*d*1.02,z=-40.14+Math.sin(t)*d*.54;
      const edge=1-smooth(.76,1.08,d);
      const flower=i%17===2;
      const h=(.74+1.01*edge)*a(.978,1.035)*(flower?.787:1);
      const w=a(.58,1.02)*(flower?.47:1),yaw=a(-.79,.94);
      const light=a(.48,.91)*(1-.81*smooth(7.12,7.79,x))*(.17+1.42*smooth(-39.79,-40.32,z));
      card(flower?P.daisies:P.meadow,x,-.01,z,w,h,yaw,light,{
        wind:.54,flip:rand()<.5,nx:.12,ny:1,nz:-.18,level:i%4<2?0:i%4===2?1:2,
        top:1.11,bottom:.16,leanX:h*(.041+.089*Math.sin(i*2.39)),
        leanZ:h*a(-.08,.04),tint:flower?null:[.76,1,.54]});
      stats.clumps++;
      if(flower)stats.flowers++;
    }
    for(let i=0;i<16;i++){
      const left=i<8;
      const x=(left?6.31:7.84)+a(-.24,.24),z=-40.71+a(-.22,.19);
      const h=a(1.33,1.77);
      card(i%3===0?P.nettles:P.fern,x,-.028,z,a(.77,1.17),h,a(-1.3,1.12),a(.51,.91),{
        wind:.31,level:i%3===0?1:0,nx:.14,ny:1,nz:-.15,wrap:.5,
        top:1.15,bottom:.41,leanX:a(-.08,.09),leanZ:a(-.1,.07),flip:i%2===0});
      stats.clumps++;
    }
  }
  // A low hedge, closely interlaced with flowering grasses, frames the
  // clearing for a crouching photographer without hiding the head from a
  // standing visitor. Its own seed leaves the surrounding meadow untouched.
  function gladeEdge(){
    // The light between the trunks catches the tips of long meadow grass.
    // The roots sit in the same shade as the low hedge behind them.
    // The stalks fan out, with shorter fern fronds and nettles between them.
    const pool=random(0xd5219b22);
    for(let i=0;i<22;i++){
      const u=(i+pool())/22;
      const x=6.14+.79*u,z=-39.99+.19*(pool()-.5);
      const flower=i===10||i===5;
      const turf=flower?P.daisies:i%5===0?P.nettles:i%4===0?P.fern:i%7===0?P.sedge:P.meadow;
      const base=flower?1.52:turf===P.nettles?1.48:turf===P.fern?1.68:1.955;
      const h=base+.082*pool()-.35*(u-.49)**2;
      const lum=(1.68+.54*pool())*(1.-.88*smooth(.65,1,u));
      card(turf,x,-.021,z,.79+pool()*.51,h,.22+pool()*.91,lum,{
        wind:.31,level:i%7===1?1:0,nx:.36,ny:1,nz:-.44,top:.75,bottom:.12,rise:(i%4-1.5)*.084,
        root:.63,leanX:.51*pool()-.32,leanZ:.28*pool()-.09,flip:i%2===0,
        tint:flower?null:[.74,.98,.84]});
      stats.clumps++;
      if(flower)stats.flowers++;
    }
    const r=random(0xd5216a19);
    for(let i=0;i<24;i++){
      const side=r()*2-1;
      const x=6.9+side*.49,z=-40.33+(r()-.5)*.54;
      const turf=i%4===0?P.daisies:i%3===0?P.fern:P.meadow;
      if(turf===P.daisies)stats.flowers++;
      const height=(turf===P.meadow?1.75:turf===P.daisies?1.56:1.47)*(1-side*side*.088)*(.965+.075*r());
      const light=(1.34+.42*r())*(1.-.78*smooth(-.23,.7,side))*(.17+1.42*smooth(-39.93,-40.3,z));
      const yaw=(r()-.5)*1.86;
      card(turf,x,-.021,z,.24+.26*r(),height,yaw,light,{
        wind:.31,level:i%4<2?0:i%4===2?1:2,flip:r()<.5,
        nx:.14,ny:1,nz:-.18,top:1.27,bottom:.16,
        leanX:(r()-.5)*.14,leanZ:(r()-.5)*.11,tint:[.91,1,.65]});
      stats.clumps++;
    }
    for(let i=0;i<15;i++){
      const u=i/14,x=6.46+u*.88,z=-40.26+(r()-.5)*.38;
      const h=.56+.21*r(),w=.53+.28*r();
      const y=1.42-.11*u+.05*r();
      const light=(1.21+.26*r())*(1.-.88*smooth(.04,.77,u))*(.17+1.55*smooth(-40.04,-40.36,z));
      card(i%3===0?P.oak:P.lime,x,y-h,z,w,h,(r()-.5)*1.73,light,{
        wind:.29,level:i%4<2?0:i%4===2?1:2,flip:r()<.5,
        nx:.13,ny:1,nz:-.24,top:1.35,bottom:.16,
        leanX:(r()-.5)*.16,leanZ:(r()-.5)*.19,tint:[1.14,1.27,.64]});
      stats.clumps++;
    }
  }
  roadTufts();
  rand=random(0x78d9272f);
  fieldTufts();
  rand=random(0x372bc6b5);
  for(const v of ctx.vegetation||[])if(v.type==='grass')patch(v);
  rand=random(0xbf596c90);
  for(const [x,z,w,d,h] of [
    [2.26,27.28,1.34,3.54,.35],[-2.84,25.39,1.04,1.67,.43],
    [-3.24,29.43,2.25,1.35,.26],[3.58,18.48,2.1,2.02,.31],
    [-15.23,-8.4,1.1,2.73,.258],[4.3,-17,2.13,3.71,.48],
    [-9.67,-34.96,2.21,1.73,.37],[.79,-42.33,1.71,2.13,.53],
    [5.91,-44.12,1.43,1.49,.53],[7.22,-44.47,1.7,2.1,.65]
  ])patch({x,y:0,z,width:w,depth:d,height:h,flowers:.154});
  rand=random(0xd52153f5);
  for(const entry of [
    [2.26,29.06,1.12,1.31,.51,1.56,.54],
    [2.97,27.23,1.44,1.49,.44,1.51,.19],
    [-3.23,27.98,1.36,.63,.42,1.31,.52],
    [-2.97,24.51,1.43,1.32,.56,1.32,.27],
    [-5.13,20.36,1.63,.88,.46,1.38,.29],
    [1.86,17.04,1.46,1.21,.43,1.37,.19],
    [-15.24,-8.32,.68,2.5,.32,.72,.10],
    [1.36,-39.96,1.82,1.13,.69,1.37,.26],
    [2.32,-41.24,1.22,1.49,.74,1.59,.48],
    [2.05,-44.71,1.69,1.58,.81,1.49,.42],
    [4.42,-45.42,1.48,1.08,.62,1.49,.32],
    [5.89,-43.53,1.22,1.39,.86,1.36,.27],
    [7.77,-44.48,1.83,1.33,.81,1.21,.41],
    [-16.41,-43.81,1.52,1.37,.62,1.29,.21],
    [-8.59,-43.83,1.72,1.54,.53,1.47,.34],
    [-6.17,-40.42,1.77,1.27,.48,1.41,.18],
    [-11.4,-35.89,1.44,.84,.54,1.38,.28],
    [1.32,29.52,.47,.89,.34,1.42,.39],
    [.92,29.39,.54,.43,.34,1.46,.44]
  ])drift(...entry);
  if(ctx.parkPaths?.length||ctx.parks?.paths?.length)wornMargins();
  sunPatch();
  gladeEdge();
  // Two worn strips grow in the shade of the alley, leaving the raised
  // walkway and the iron gate readable from the street.
  rand=random(0xe14c558d);
  for(const [x,z,width,depth,height,density,y] of [
    [-13.26,-8.92,.75,2.99,.269,1.55],
    [-12.935,-12.31,1.08,3.61,.269,1.24],
    [-14.02,-9.33,.58,1.28,.181,1.42,.071]
  ])patch({x,z,width,depth,height,density,y,flowers:.016});
  // Low grasses spring up on the soft mud between a clear path and the
  // open water. The shorter clumps show where floodwater flattened them.
  rand=random(0xd5216a63);
  for(const [x,z,rx,rz,h,n] of [
    [-3.02,-47.18,1.56,2.52,.24,85],[-1.95,-51.35,1.19,3.83,.24,78],
    [-2.93,-59.78,1.32,2.91,.31,59],[-9.48,-60.85,4.52,1.67,.28,75],
    [-19.57,-59.27,3.52,1.58,.26,64],[-6.57,-42.33,1.93,2.13,.27,61]
  ])for(let i=0;i<n;i++){
    const angle=rand()*TAU,r=Math.sqrt(rand());
    const px=x+Math.sin(angle)*r*rx,pz=z+Math.cos(angle)*r*rz;
    if(path(px,pz)<-.13||wetAt(px,pz,.042))continue;
    const w=field(px*1.05,pz*.91,42);
    const height=h*(1.12-.49*r+.44*w);
    const tint=i%6===0?[1.07,1.01,.92]:[.86,1,.76];
    card(i%11===0?P.tassel:i%5===0?P.sedge:P.meadow,px,-.014,pz,
      height*a(1.7,2.31),height,a(-1.45,1.49),a(1.29,1.68),{
        wind:.29,level:i%4===0?2:i%3===0?1:0,nx:.12,ny:1,nz:-.18,
        tint,bottom:.77,root:.43,top:1.13,leanX:.057,leanZ:-.015,flip:i%2===0});
    stats.clumps++;
  }
  // Summer seed heads rim the rain pool where earth catches in broken
  // asphalt. Leave the low middle of the road to the water and bare stone.
  rand=random(0xd5216a91);
  for(const entry of [
    [-2.49,28.24,.79,.69,.34,1.3,.52],
    [-1.76,26.67,.88,.57,.29,1.32,.52],
    [-1.56,24.49,.72,1.11,.33,1.23,.27],
    [-1.16,22.07,.72,1.11,.41,1.24,.16],
    [-1.57,19.71,1.06,2.1,.46,1.24,.24],
    [1.73,25.24,.8,1.68,.22,1.53,.39],
    [2.78,26.54,1.15,.85,.29,1.56,.41],
    [-2.26,28.98,.49,.79,.257,1.11,.39],
    [1.32,27.23,.54,.79,.31,1.36,.41]
  ])drift(...entry);
  return stats;
}
