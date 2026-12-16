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

export function paintMeadow(ctx,leaves,blades,shadeAt=()=>0){
  const card=leaves.card;
  // Keep the stage seeds independent. A change to a waterside path must
  // not relocate a flower by the starting puddle or at the animal crossing.
  let rand=random(0xd0cef00d);
  const bridgeDeck=(x,z)=>Math.abs(x+26.388)<1.9&&Math.abs(z+49.66)<4.56;
  const a=(x,y)=>x+(y-x)*rand();
  const path=pathsAt(ctx.parkPaths||[],ctx.parks?.paths||[]);
  const car=footprints(ctx.cars||ctx.parks?.cars||[]);
  const stats={clumps:0,flowers:0,reeds:0};
  const fresh=[.86,1.02,.91],calm=[.93,.98,.85],pale=[1.09,1,.80];
  const shadeTint=[.76,.94,.99],cool=[.80,.98,1.10];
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
    const shade=shadeAt(x,z);
    const soil=options.soil??field(x*.33,z*.43,2181);
    // New shoots under a tree are cooler and stand among occasional ferns,
    // where organic matter collected. Meadow grasses grow in soft drifts.
    // Avoid another uniformly tall layer above the opening to the animal.
    const root=.64-.21*lawn, bottom=.48+.37*lawn+.11*moist;
    const h=Math.min(height*a(.76,1.19)*(1+.105*lawn)*(1-.24*shade),byAnimal(x,z)?.738:Infinity);
    const w=Math.min(clamp(h*a(1.34,2.01)*(1+.13*lawn),.185,1.24+.07*lawn),options.potSpan??Infinity);
    x=pierEdge(x,z,w);
    light*=1+.105*lawn-.28*shade;
    if(road&&z>20.3&&y<.13)light*=streetLight(x,z);
    const yaw=rand()*Math.PI;
    const wind=clamp(.17+h*.43,.08,.61);
    const hue=rand(),tint=moist?cool:shade>.47?shadeTint:soil>.58?fresh:hue<.28?pale:calm;
    const reedBed=field(x*1.07,z*.88,2741);
    const mayReed=moist&&rand()<.12+.48*smooth(.28,.65,reedBed);
    const rareFlower=!mayReed&&rand()<flowers*(1-.79*shade)*(.73+.52*soil);
    const extraLeaf=rand()<weed*(1+1.84*shade);
    const sprite=mayReed?P.reeds:rareFlower?P.daisies:
      extraLeaf?(rand()<.31+.49*shade?P.fern:P.nettles):
      rand()<(.16+.13*soil)*(1-.78*shade)?P.tassel:rand()<.32?P.sedge:P.meadow;
    const size=mayReed?1.32:rareFlower?1.19:extraLeaf?1.14:1;
    const lod=options.level??(rand()>.43?0:rand()<.68?1:2);
    stats.clumps++;
    if(!moist&&!extraLeaf)blades?.plant(x,y,z,h,light,(.42+.20*lawn)*(1-.32*shade));
    if(rareFlower){stats.flowers++;blades?.blossom(x,y,z,h*1.17,light);}
    if(mayReed)stats.reeds++;
    if(rand()<moss){
      card(P.moss,x,y+a(.005,.011),z,w*1.65,w*1.09,yaw,light*a(.58,.87),{
        flat:true,tint,level:road?0:lod,bottom:1,top:1,wind:0,flip:rand()<.5});
    }
    const bladeLight=light*a(.89,1.16);
    const blade={
      tint:rareFlower?null:tint,wind,nx:a(-.25,.25),ny:1,nz:a(-.25,.25),
      root,bottom:road?.41:bottom,level:lod,flip:rand()<.5,
      leanX:h*(a(-.12,.12)+.095*(soil-.5)),
      leanZ:h*(a(-.12,.12)-.065*(soil-.5))};
    if(options.lip){
      // Lower the old loose seed heads into the split plank's wet soil.
      // The room keeps its open stripe of floor and the same plant budget.
      const [id,sx,sy,sz,width,height,heading,tipX,tipZ]=options.lip;
      card(id,sx,sy-.009,sz,width,height,heading,bladeLight*.91,{
        ...blade,wind:.18,tint:shadeTint,bottom:.44,top:1.04,root:.53,
        leanX:tipX,leanZ:tipZ,warp:.043,wrap:.41});
    }else card(sprite,x,y-.007,z,w*size,h*size,yaw,bladeLight,blade);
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
          const paving=field(x*.39+19,z*.73,6147);
          const seam=1-smooth(.045,.24,Math.abs((z-2.8*x+.53*Math.sin(z*.79))%2.1-.96));
          const band=Math.abs(x-.84*Math.sin(z*.43)-.51*Math.sin(z*.17));
          let amount=street?
            (.24+.48*smooth(1.5,4.52,band))
              +.31*(1-smooth(.12,.95,Math.abs(curb)))
              -.29*(1-smooth(.93,1.68,band)):
            (alley?.55:.33)+.48*(1-smooth(.5,1.85,edge));
          amount+=(waves-.53)*.94+(scatter-.5)*.49+carEdge*.49;
          // Cracks and wet objects catch sediment. A diagonal, interrupted
          // fringe between worn patches is less regular than square islands.
          amount+=.34*(paving-.54)+seam*.23*smooth(.31,.62,waves);
          if(street && z>30 && Math.abs(x)<2)amount*=.33;
          if(alley && Math.abs(x+13)<.78)amount*=.41;
          if(alley && Math.abs(x+15.35)<.54 && Math.abs(z+12.5)<.97)amount*=.30;
          if(!street && !alley && z< -6 && Math.abs(x)<1.9)amount*=.35;
          if(rand()>clamp(amount,.013,.97))continue;
          const h=clamp(.085+waves*.19+scatter*.069+carEdge*.156+
            .12*(1-smooth(.2,.82,Math.abs(curb)))+
            .093*(1-smooth(.1,2.1,edge)),.094,.62);
          const light=clamp(.71+.54*field(.51*x,.45*z,97)+a(-.15,.22),.53,1.45);
          const y=curb>0?.07:0;
          tuft(x,y,z,h,light,{
            weed:clamp(.054+carEdge*.14+.18*(1-smooth(.04,.65,edge))),
            flowers:street?.041:.022,extra:.68,moss:street?.51:.44,road:true,soil:paving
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
        const biogeography=field(x*.18+11,z*.14,1541);
        const stand=smooth(.23,.75,biogeography);
        const clump=clamp(.47+.27*w+.23*stand+.33*(v-.5)+.27*(scatter-.45));
        const trail=smooth(-.42,.09,pathEdge);
        if(rand()>trail*(marsh?.98:nearArch?.99:clump))continue;
        let h=(.132+.243*w+.164*v+.082*stand)*(.60+.40*trail);
        if(nearGiraffe)h*=1.24;
        if(nearArch)h*=1.17;
        if(marsh)h+=.199;
        if(x> -17&&x< -9&&z> -37&&z< -33)h*=.76;
        if(z< -58 || Math.abs(x)>23)h*=1.21;
        if(nearGiraffe&&x>3.1&&x<6&&z> -47.8)h*=.64;
        const light=clamp(.88+.43*v+.28*(w-.51)+a(-.07,.10),.65,1.48);
        const preserve=(x>-.92&&x<11.52&&z> -52)||marsh;
        const lawn=preserve?0:trail*smooth(-31.93,-37.72,z)*smooth(-76,-69,z);
        tuft(x,0,z,h,light,{
          lawn,soil:biogeography,
          moist:marsh,weed:nearGiraffe?.026:.072,
          flowers:nearArch?.123:.038,moss:.12,extra:nearArch?.64:.43
        });
      }
    }
    // Colonies occupy separate bends of the inlet. Leave bare silty
    // shore between them rather than an unbroken uniform wall of reeds.
    for(const [center,arc,count] of [[-1.96,.29,19],[-1.28,.26,16],[-.62,.21,14],
      [-.11,.22,14],[.88,.21,15],[1.51,.25,17],[2.12,.23,13]]){
      for(let i=0;i<count;i++){
        const d=a(-1,1),theta=center+d*arc;
        const [x,z]=pondPoint(theta,a(1.005,1.065));
        if(bridgeDeck(x,z)||path(x,z)<.10||wetAt(x,z,.022))continue;
        tuft(x,0,z,a(.40,.79)*(1-.29*d*d),a(.73,1.29),
          {moist:true,weed:.21,extra:.58,moss:.51,soil:.64});
      }
    }
  }
  // The left wetAtrium lip in interiors.js already exposes earth through
  // the snapped boarding. Re-use six nearby cards there; the tallest
  // plants, moss layer, seeds and all other house plantings stay put.
  const wetLip=new Map([
    [1,[P.fern,-14.154,.147,-30.531,.58,.34,1.04,.097,.06]],
    [3,[P.nettles,-14.103,.146,-30.408,.52,.33,-.74,.083,-.03]],
    [6,[P.sedge,-14.054,.144,-30.307,.46,.25,.58,.091,.028]],
    [7,[P.fern,-14.163,.146,-30.294,.57,.34,-.81,.12,.02]],
    [9,[P.ivyMat,-14.233,.146,-30.245,.49,.25,1.34,.073,.064]],
    [10,[P.fern,-14.310,.145,-30.221,.44,.24,-.56,.087,.054]]
  ]);
  function patch({x,y,z,width=1,depth=1,height=.29,density=1,light=1,flowers=.08}){
    if(!Number.isFinite(x+z+width+depth)||width<=0||depth<=0)return;
    const count=clamp(Math.round(width*depth*8.75*density),1,600);
    const pot=y>.15&&width<.48&&depth<.48;
    const spread=pot?.32:1;
    const splitFloor=x===-14.601&&z===-30.149;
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
        lip:splitFloor?wetLip.get(i):null,
        potSpan:pot?Math.min(width,depth)*1.62:undefined
      });
    }
  }
  // Soft-edged drifts of flowering grasses. A dense layer of ordinary
  // blades supports the sparser, taller heads, especially against the light.
  function drift(x,z,rx,rz,height,light,flowers,wallFoot=null) {
    const n=Math.max(16,Math.ceil(Math.PI*rx*rz*10.6));
    for(let i=0;i<n;i++){
      const t=rand()*TAU,r=Math.sqrt(rand());
      let px=x+Math.sin(t)*rx*r;
      const pz=z+Math.cos(t)*rz*r;
      if(wetAt(px,pz,.04)||car(px,pz)<-.13)continue;
      const detail=field(px*2.7,pz*2.2,721);
      const edge=1-smooth(.53,1.08,r);
      const h=Math.min(height*(.45+.40*edge+.41*detail),byAnimal(px,pz)?.86:Infinity);
      const shade=shadeAt(px,pz);
      const v=light*a(.84,1.14)*(.82+.21*edge)*(1-.24*shade)*(z>20.3?streetLight(px,pz):1);
      const lod=i%4<2?0:i%4===2?1:2;
      const yaw=a(-1.27,1.35);
      const w=clamp(h*a(1.05,1.54),.24,1.32);
      px=pierEdge(px,pz,w);
      const bend=h*a(.08,.20);
      const wind=clamp(.19+h*.46,.18,.73);
      const tint=shade>.47?shadeTint:i%6===0?[1.08,1.04,.85]:i%3===0?fresh:calm;
      const rise=h*.115*Math.sin(t*7.7);
      if(i%4===0 && h>.32){
        card(P.moss,px,.009,pz,w*1.28,w*.78,yaw,light*.82,{
          flat:true,wind:0,level:0,tint,bottom:1,top:1});
      }
      const joint=wallFoot?.[i];
      if(joint){
        // The lowest ivy runners feed broad leaves in the wet plinth
        // joint; thinner grass takes over where the exposed slab dries.
        // Re-home this drift card without disturbing the grass seed stream.
        const [id,sx,sz,sw,sh,heading]=joint;
        const y=ctx.groundHeight?.(sx,sz)??(sx> -15.78?.087:0);
        card(id,sx,y-.012,sz,sw,sh,heading,v*1.14,{
          wind:.21,tint:id===P.fern?shadeTint:calm,level:lod,flip:i%2===0,
          nx:.39,ny:.91,nz:-.18,bottom:.52,top:1.21,pitch:.23,roll:.13*Math.sin(i*2.39),
          warp:.042,wrap:.41});
      }else card(i%8===1?P.sedge:P.meadow,px,-.008-Math.abs(rise)*.5,pz,w,h,yaw,v,{
        wind,tint,level:lod,flip:i%2===0,nx:.12,ny:1,nz:-.18,
        bottom:.43,top:1.24,rise,leanX:bend,leanZ:-bend*.37});
      blades?.plant(px,0,pz,h,v,.78);
      stats.clumps++;
      if(rand()<.4){
        const flower=rand()<flowers*(1-.82*shade);
        if(flower)stats.flowers++;
        const tall=Math.min(h*a(1.12,1.39),byAnimal(px,pz)?.955:Infinity);
        if(flower)blades?.blossom(px,0,pz,tall,v);
        card(flower?P.daisies:P.tassel,px+a(-.08,.08),-.008,pz+a(-.09,.09),
          w*a(.79,1.12),tall,yaw+a(.7,1.52),v,{
            wind,level:lod,nx:.06,ny:1,nz:-.08,top:1.24,bottom:.59,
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
      const edge=1-smooth(.76,1.08,d);
      const flower=i%17===2,rim=!flower&&i%4===2;
      // Light reaches a narrow strip on the left of the old trail. Move
      // some of the original sun patch here, rather than adding a layer.
      const x=rim?6.01+Math.cos(t)*d*.25:7.34+Math.cos(t)*d*1.02;
      const z=rim?-39.73+Math.sin(t)*d*.38:-40.14+Math.sin(t)*d*.54;
      // A low mound under the broken branch, rather than a wall of
      // identical spikes. The left tips still catch the late light.
      const canopyHeight=(rim?1.12+.80*edge:.65+.78*edge)*a(.88,1.08)*(flower?.73:1);
      const h=rim?Math.min(x>6.18?1.68:1.88,canopyHeight):canopyHeight;
      const spread=a(.65,1.09)*(flower?.47:rim?1.12:1),yaw=a(-1.05,1.09);
      const w=rim&&x>6.13?Math.min(spread,.82):spread;
      const light=rim?a(1.34,1.68)*(.81+.17*edge):
        a(.49,.77)*(1-.66*smooth(7.01,7.78,x))*(.25+1.21*smooth(-39.81,-40.41,z));
      card(flower?P.daisies:rim&&i%3===0?P.fern:P.meadow,x,-.01,z,w,h,yaw,light,{
        wind:.54,flip:rand()<.5,nx:.12,ny:1,nz:-.18,level:i%4<2?0:i%4===2?1:2,
        top:rim?1.12:1.04,bottom:.15,
        leanX:h*(rim?-.087+.083*Math.sin(i*2.39):.075+.186*Math.sin(i*2.39)),
        leanZ:h*a(-.13,.07),tint:flower?null:rim?[.97,1.04,.83]:[.88,.98,.79]});
      if(i%2===0)blades?.plant(x,0,z,Math.min(1.08,h*.80),light,.69);
      stats.clumps++;
      if(flower)stats.flowers++;
    }
    for(let i=0;i<16;i++){
      const left=i<8;
      const x=(left?6.31:7.84)+a(-.24,.24),z=-40.71+a(-.22,.19);
      const h=a(1.03,1.48);
      card(i%3===0?P.nettles:P.fern,x,-.028,z,a(.86,1.22),h,a(-1.3,1.12),a(.46,.79),{
        wind:.29,level:i%3===0?1:0,nx:.14,ny:1,nz:-.15,wrap:.5,
        top:1.06,bottom:.38,leanX:a(-.19,.18),leanZ:a(-.19,.09),flip:i%2===0,
        tint:[.91,1,.87]});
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
      const u=(i+pool())/22,left=1-smooth(.13,.60,u);
      const x=6.14+.79*u-.117*left,z=-39.99+.19*(pool()-.5);
      const flower=i===7;
      const turf=flower?P.daisies:i%6===0?P.nettles:i%4===0?P.fern:i%7===0?P.sedge:P.meadow;
      const base=flower?1.33:turf===P.nettles?1.20:turf===P.fern?1.34:turf===P.sedge?1.25:1.60;
      const h=base+.134*(pool()-.2)+.133*left-.34*(u-.39)**2;
      const lum=(1.15+.36*pool()+.19*left)*(1.-.74*smooth(.45,1,u));
      card(turf,x,-.021,z,.85+pool()*.53+.20*left,h,.11+pool()*1.08,lum,{
        wind:.29,level:i%7===1?1:0,nx:.36,ny:1,nz:-.44,top:.82+.085*left,bottom:.16,rise:(i%4-1.5)*.103,
        root:.71,leanX:.60*pool()-.35,leanZ:.32*pool()-.11,flip:i%2===0,
        tint:flower?null:[.89,1,.83]});
      if(i%2===0)blades?.plant(x,0,z,Math.min(h*.69,1.08),lum*.81,.82);
      stats.clumps++;
      if(flower)stats.flowers++;
    }
    const r=random(0xd5216a19);
    for(let i=0;i<24;i++){
      const side=r()*2-1;
      const x=6.9+side*.49,z=-40.33+(r()-.5)*.54;
      const turf=i%9===0?P.daisies:i%5<=1?P.fern:P.meadow;
      if(turf===P.daisies)stats.flowers++;
      const height=(turf===P.meadow?1.49:turf===P.daisies?1.24:1.26)*(1-side*side*.108)*(.89+.19*r());
      const left=1-smooth(-.61,.12,side);
      const light=(.99+.38*r()+.16*left)*(1.-.68*smooth(-.23,.7,side))*(.24+1.18*smooth(-40.04,-40.38,z));
      const yaw=(r()-.5)*2.02;
      card(turf,x,-.021,z,.32+.33*r(),height,yaw,light,{
        wind:.30,level:i%4<2?0:i%4===2?1:2,flip:r()<.5,
        nx:.14,ny:1,nz:-.18,top:1.08,bottom:.19,
        leanX:(r()-.5)*.42,leanZ:(r()-.5)*.31,tint:[.95,1,.81]});
      stats.clumps++;
    }
    for(let i=0;i<15;i++){
      const u=i/14,x=6.46+u*.88,z=-40.26+(r()-.5)*.38;
      const h=.49+.29*r(),w=.58+.33*r();
      const y=1.40-.12*u+.077*r();
      const light=(.98+.27*r())*(1.-.79*smooth(.04,.77,u))*(.23+1.16*smooth(-40.11,-40.42,z));
      card(i%3===0?P.oak:P.lime,x,y-h,z,w,h,(r()-.5)*1.73,light,{
        wind:.29,level:i%4<2?0:i%4===2?1:2,flip:r()<.5,
        nx:.13,ny:1,nz:-.24,top:1.08,bottom:.18,
        leanX:(r()-.5)*.27,leanZ:(r()-.5)*.25,tint:[1.05,1.12,.84]});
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
  // Two runners already rise out of the brick foot at z=-10.17 and -8.23.
  // Borrow twelve cards from the nearby drift, in two interrupted fans.
  const alleyFoot=[
    [P.ivyMat,-15.805,-10.19,.43,.45,1.40], [P.nettles,-15.68,-10.09,.41,.38,1.04],
    [P.fern,-15.56,-9.97,.37,.31,.67], [P.fern,-15.47,-9.83,.31,.24,-.78],
    [P.ivyMat,-15.72,-9.76,.32,.35,1.15], [P.nettles,-15.56,-9.60,.29,.26,1.06],
    [P.sedge,-15.39,-9.43,.22,.17,-.21], [P.ivyMat,-15.80,-8.26,.39,.39,1.51],
    [P.nettles,-15.67,-8.13,.34,.31,.88], [P.fern,-15.54,-8.01,.32,.23,-.57],
    [P.meadow,-15.44,-7.89,.23,.17,.51], [P.sedge,-15.36,-7.71,.19,.13,.72]
  ];
  rand=random(0xd52153f5);
  for(const entry of [
    [2.26,29.06,1.12,1.31,.51,1.56,.54],
    [2.97,27.23,1.44,1.49,.44,1.51,.19],
    [-3.23,27.98,1.36,.63,.42,1.31,.52],
    [-2.97,24.51,1.43,1.32,.56,1.32,.27],
    [-5.13,20.36,1.63,.88,.46,1.38,.29],
    [1.86,17.04,1.46,1.21,.43,1.37,.19],
    [-15.24,-8.32,.68,2.5,.32,.72,.10,alleyFoot],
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
  // Three gaps in the shore reeds show a lower succession of bent sedges
  // on the mud and finer shoots on the slightly drier bank. Their axes
  // follow the actual, irregular water line, not the underlying ellipse.
  const floodFans=[];
  for(const [centre,span] of [[.444,.071],[.637,.068],[.892,.055]])for(let i=0;i<6;i++){
    const t=(i+.5)/6,angle=centre+span*(2*t-1+.12*Math.sin(i*2.39));
    const [x,z]=pondPoint(angle),[ax,az]=pondPoint(angle-.008),[bx,bz]=pondPoint(angle+.008);
    const length=Math.hypot(bx-ax,bz-az),nx=(bz-az)/length,nz=(ax-bx)/length;
    const yaw=Math.atan2(nz,nx)+Math.PI*.5+.25*Math.sin(i*1.72);
    const w=.53-.184*t,h=.134+.154*t+.024*Math.sin(i*1.78)**2;
    let d=.169+.402*t+.039*Math.sin(i*2.34),px=x+nx*d,pz=z+nz*d;
    // Both lowest corners should sit in the bank. Advancing by a few
    // centimetres avoids small coves the tangent alone cannot predict.
    const u=Math.cos(yaw)*w*.215,v=Math.sin(yaw)*w*.215;
    const inWater=()=>wetAt(px,pz,.026)||wetAt(px-u,pz-v,.025)||wetAt(px+u,pz+v,.025);
    for(let n=0;n<3&&inWater();n++){
      d+=.052;px=x+nx*d;pz=z+nz*d;
    }
    if(path(px,pz)<.12||inWater())continue;
    floodFans.push({x:px,z:pz,w,h,yaw,t,nx,nz});
  }
  let rehomed=0;
  rand=random(0xd5216a63);
  for(const [x,z,rx,rz,h,n,feedsFans] of [
    [-3.02,-47.18,1.56,2.52,.24,85,true],[-1.95,-51.35,1.19,3.83,.24,78],
    [-2.93,-59.78,1.32,2.91,.31,59],[-9.48,-60.85,4.52,1.67,.28,75],
    [-19.57,-59.27,3.52,1.58,.26,64],[-6.57,-42.33,1.93,2.13,.27,61]
  ])for(let i=0;i<n;i++){
    const angle=rand()*TAU,r=Math.sqrt(rand());
    const px=x+Math.sin(angle)*r*rx,pz=z+Math.cos(angle)*r*rz;
    if(path(px,pz)<-.13||wetAt(px,pz,.042))continue;
    const w=field(px*1.05,pz*.91,42);
    const height=h*(1.12-.49*r+.44*w);
    const shade=i%6===0?[1.07,1.01,.92]:[.86,1,.76];
    const width=height*a(1.7,2.31),heading=a(-1.45,1.49),light=a(1.29,1.68);
    const fan=feedsFans?floodFans[rehomed++]:null;
    const level=i%4===0?2:i%3===0?1:0;
    if(fan){
      const {x,z,w,h,yaw,t,nx,nz}=fan;
      const bow=.194-.087*t;
      card(t>.72?P.meadow:P.sedge,x,-.014,z,w,h,yaw,light*(.74+.12*t),{
        wind:.17,level,nx:nx*.19,ny:1,nz:nz*.19,tint:t>.66?calm:cool,
        bottom:.58,root:.43,top:1.04,leanX:-nx*bow,leanZ:-nz*bow,flip:i%2===0});
    }else card(i%11===0?P.tassel:i%5===0?P.sedge:P.meadow,px,-.014,pz,width,height,heading,light,{
        wind:.29,level,nx:.12,ny:1,nz:-.18,
        tint:shade,bottom:.77,root:.43,top:1.13,leanX:.057,leanZ:-.015,flip:i%2===0});
    stats.clumps++;
  }
  // Overlapping grass islands catch sight from the park's low shore.
  // Their sheltered centres have broader leaf blades and more moss;
  // dry patch edges are finer and leave the winding trails distinct.
  rand=random(0xd5216a67);
  for(const [x,z,rx,rz,height,n] of [
    [-2.64,-47.27,1.17,2.1,.37,61],[-.63,-51.84,1.31,2.05,.34,57],
    [1.32,-54.78,1.02,1.64,.32,49],[1.97,-59.61,1.80,1.93,.36,58],
    [-7.81,-61.61,2.17,1.26,.34,58],[-4.59,-60.94,1.19,1.03,.30,36],
    [-18.65,-58.56,1.61,.91,.35,45],[-20.42,-56.55,1.16,1.63,.32,41]
  ]){
    for(let i=0;i<n;i++){
      const theta=rand()*TAU,d=Math.sqrt(rand());
      const px=x+Math.sin(theta)*d*rx,pz=z+Math.cos(theta)*d*rz;
      if(bridgeDeck(px,pz)||path(px,pz)<.21||wetAt(px,pz,.106))continue;
      const soil=field(px*.66,pz*.54,296);
      const h=height*(1.21-.48*d+.31*soil);
      tuft(px,0,pz,h,a(.88,1.15),{soil,lawn:.64,weed:.068,flowers:.011,
        extra:.31,moss:.25+.26*(1-d),level:i%7?1:0});
    }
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
