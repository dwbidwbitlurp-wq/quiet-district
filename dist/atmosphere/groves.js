import {random, clamp, TAU, mix, hash, smooth} from './math.js';
import {SPRITE as P} from './atlas.js';
import {growIvy} from './climbers.js';
import {makeUnderstory} from './understory.js';
import {isFree, PLAYER_RADIUS} from '../engine/physics.js';

// Trunks follow the old street's pavement and the surviving edges of the park.
// A gap over the path at (4,-39) frames the clearing when approached from town.
const trees = [
  // X, Z, height, crown radius, optional lean toward opening, Y
  [6.68,24.3,4.76,1.94,-.13,.07],[-6.75,18.42,6.83,2.74,.56,.07,'shaded'],
  [6.65,7.5,5.75,2.26,-.53,.07],[-6.82,3.8,5.54,2.35,.47,.07],
  // The fenced yard is deliberately marked as one big obstacle. Grow
  // a sapling inside it, its crown just visible above the service gate.
  [-17.44,-12.88,5.29,1.96,1.05,0,'forced'],[-10.8,-7.2,3.8,1.3,-.25],
  [4.42,-16.9,5.34,2.27,-.30],[26.63,-1.45,5.52,2.26,-.25],
  [-24.9,-34.2,6.5,2.86],[-18.7,-36.3,7.39,3.14],
  [-5.59,-36.14,6.14,2.65],[-.96,-37.49,8.35,3.86,1.38],
  [8.44,-38.7,8.66,4.27,-1.32],[12.6,-34.7,6.77,2.93],
  [18.4,-23.3,5.76,2.27],[18.8,-33.5,5.03,2.06], [27.4,-27.35,7.1,3.86],
  [-20.95,-42.47,6.28,2.96],[-8.26,-42.78,4.05,1.89],
  [-3.24,-58.63,6.12,1.82,.18,0,'willow'],[-1.53,-55.82,3.65,1.08,.16,0,'pale'],
  [14.76,-49.74,7.31,3.49],[21.4,-47.98,5.97,2.65],[25.6,-53.3,8.21,4.2],
  [10.26,-59.35,5.19,2.2],[15.2,-64.35,4.51,2.13],
  [2.4,-66.8,6.3,2.74],[-15.46,-67.12,4.83,2.33,-.44],
  [-22.84,-65.71,5.09,2.37,.31,0,'pale'],
  [-25.37,-63.32,8.79,4.36,-.28],[-30.19,-53.7,8.25,4.32],
  [-30,-43.1,7.6,3.63],[30.8,-42.5,8.2,3.83],
  [30.74,-59.13,7.75,3.62],
];

export function makeGroves(ctx,paint,wood) {
  const count={trees:0,bushes:0,ivy:0,branches:0};
  const colliders=[];
  const understory=makeUnderstory();
  const obstacles=ctx.colliders??=[];
  const card=paint.card;
  function branch(...args){count.branches++;wood.branch(...args);}
  // Branches that render as solid tubes must lie in an existing collision
  // volume at player height. Low flexible shoots and leaf clusters remain
  // soft foliage; no new hull can close a doorway or rearrange the route.
  const collisionCtx={bounds:ctx.bounds,colliders:obstacles};
  function supportedBranch(path,...args){
    let run=[];
    const submit=()=>{
      if(run.length>1)branch(run,...args);
      run=[];
    };
    for(let i=1;i<path.length;i++){
      const p=path[i-1],q=path[i];
      const count=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1],q[2]-p[2])/.13);
      let safe=true;
      for(let j=0;j<=count;j++) {
        const f=j/Math.max(1,count),x=mix(p[0],q[0],f),z=mix(p[2],q[2],f);
        const y=mix(p[1],q[1],f)-(ctx.groundHeight?.(x,z)||0);
        const r=.03+Math.max(p[3],q[3]);
        if(y<.75-r||y>1.82+r)continue;
        if(isFree(x,z,collisionCtx,PLAYER_RADIUS-r)){safe=false;break;}
      }
      if(!safe){submit();continue;}
      if(!run.length)run.push(p);
      run.push(q);
    }
    submit();
  }
  const blocked=(x,z,r)=>obstacles.some(w=>
    w.enabled!==false && w.minX<=x+r&&w.maxX>=x-r&&w.minZ<=z+r&&w.maxZ>=z-r);
  function tree(x,z,h,r,lean=0,y=0,mode='hero') {
    const far=mode==='far',forced=mode==='forced',willow=mode==='willow',pale=mode==='pale';
    const rand=random((hash(Math.round(x*100),Math.round(z*100))*0x7fffffff)|0);
    const a=(lo,hi)=>lo+(hi-lo)*rand();
    const rad=h*a(.024,.037);
    if(!far && !forced && blocked(x,z,rad+.27))return;
    if(!far){
      const size=rad*1.07;
      const shape={minX:x-size,maxX:x+size,minZ:z-size,maxZ:z+size,source:'tree'};
      obstacles.push(shape);colliders.push(shape);
    }
    count.trees++;
    const twistX=lean ||a(-.092,.092)*h, twistZ=a(-.075,.075)*h;
    if(!far)understory.add(x+.55*twistX,z+.68*twistZ,r,willow?.65:.92);
    const trunk=[
      [x,y-.054,z,rad*1.52],
      [x+rad*.09,y+.40,z+rad*.11,rad*1.05],
      [x+twistX*.11,y+h*.245,z+twistZ*.15,rad*.88],
      [x+twistX*.29+a(-.098,.098),y+h*.405,z+twistZ*.35,rad*.78],
      [x+twistX*.69,y+h*.615,z+twistZ*.88,rad*.51],
      [x+twistX*.84,y+h*.76,z+twistZ*.91,rad*.29],
      [x+twistX,y+h*.91,z+twistZ,rad*.072]
    ];
    function collar(height){
      for(let j=1;j<trunk.length;j++)if(trunk[j][1]>=height){
        const from=trunk[j-1],to=trunk[j];
        const t=clamp((height-from[1])/(to[1]-from[1]||1));
        return from.map((v,k)=>mix(v,to[k],t));
      }
      return trunk[trunk.length-1];
    }
    const tint=willow?[.97,1.08,1.12]:pale?[1.05,1.18,1.12]:
      rand()<.48?[1,1,.86]:[1.15,1.06,.87];
    const bright=pale?1.39:willow?1.43:a(.83,1.39)*(mode==='shaded'?.32:1);
    const type=rand()<.5?P.lime:P.oak;
    branch(trunk,far?5:14,pale?1.57:a(.74,1.17),.117);
    if(!far)for(let i=0;i<5;i++){
      const angle=i*TAU/5+a(-.23,.23),dx=Math.cos(angle)*rad,dz=Math.sin(angle)*rad;
      const len=a(2.27,4.79);
      branch([
        [x+dx*.42,y+rad*1.49,z+dz*.42,rad*.64],
        [x+dx*1.30,y+rad*.23,z+dz*1.30,rad*.50],
        [x+dx*len*.62,y+.031,z+dz*len*.62,rad*.24],
        [x+dx*len,y-.044,z+dz*len,rad*.063]
      ],6,.77,.13,2);
    }
    // The trees along the exposed margins have grown into a cross
    // wind. Keep the established trunk and its clearance at walking height.
    const windswept=z< -33 && (x< -17 || x>16);
    const heading=hash(Math.round(x*53),Math.round(z*37),362)*TAU;
    const wind=windswept ? .38 : 0;
    const pushX=wind*Math.cos(heading),pushZ=wind*Math.sin(heading);
    const spread=wind*(.5-hash(Math.round(x*111),Math.round(z*37),124));

    // Pivot each spray around its centre, keeping both axes perpendicular.
    // Independent shears here can make a crown look like a set of spikes.
    const spray=(sprite,px,py,pz,w,h,yaw,pitch,nx,ny,nz,lum,level)=>{
      // The fine leaflets of the baked silhouettes reach further towards
      // the edges than the compact clumps in the fallback drawing.
      // Narrow sprays let light through the hanging willow fronds.
      w*=willow?.67:.925;
      h*=willow?.76:.962;
      if(pitch>.82)pitch*=.78;
      const sine=Math.sin(pitch)*h, xlean=-Math.sin(yaw)*sine;
      const zlean=Math.cos(yaw)*sine, vertical=Math.cos(pitch)*h;
      card(sprite,px-xlean*.5,py-vertical*.5,pz-zlean*.5,w,vertical,yaw,lum,{
        tall:true,wind:a(.28,.65),level,
        rise:w*a(-.13,.13),leanX:xlean,leanZ:zlean,
        nx,ny,nz,tint,bottom:.69,wrap:.67,flip:rand()<.5
      });
    };
    // Vary the height of every branch collar instead of starting six
    // branches at one point. Smaller side shoots support each leaf cluster.
    const nBranches=far?4:8;
    for(let i=0;i<nBranches;i++){
      const index=i%3+3, slide=a(.02,.42);
      const start=mix(trunk[index][1],trunk[index+1][1],slide);
      // Even low saplings leave the player's eye and crouch paths clear.
      const origin=collar(Math.max(y+1.99+rad*.37,start));
      const angle=i*2.39+a(-.29,.29);
      const dx=Math.cos(angle),dz=Math.sin(angle);
      const sway=pushX*dx+pushZ*dz;
      const length=r*a(.55,.88)*(index===5?.74:1)*(1+sway+spread);
      const tipY=origin[1]+h*(a(.123,.207)-.18*sway-.17*spread);
      const tipX=origin[0]+dx*length,tipZ=origin[2]+dz*length;
      const middle=[mix(origin[0],tipX,.51)+a(-.14,.14),mix(origin[1],tipY,.32),
        mix(origin[2],tipZ,.51)+a(-.14,.14),rad*.29];
      branch([[origin[0],origin[1],origin[2],rad*.43],middle,[tipX,tipY,tipZ,rad*.073]],far?4:5,.81);
      if(!far){
        const bx=middle[0]+Math.cos(angle-.96)*length*.43;
        const bz=middle[2]+Math.sin(angle-.96)*length*.43;
        const by=middle[1]+a(.11,.18)*h;
        branch([[middle[0],middle[1],middle[2],rad*.24],
          [mix(middle[0],bx,.59),mix(middle[1],by,.44),mix(middle[2],bz,.59),rad*.15],
          [bx,by,bz,rad*.037]],5,.79,.087,1);
        // Keep the main branch path and framing unchanged; place fine
        // tertiary shoots from the crown collar out toward the leaf chips.
        if(h>4.5&&i%2===0&&!willow){
          const fork=angle+(.58+(i%3)*.2);
          const sx=tipX+Math.cos(fork)*length*.41,sz=tipZ+Math.sin(fork)*length*.41;
          branch([[tipX,tipY,tipZ,rad*.085],
            [mix(tipX,sx,.68),tipY+h*.083,mix(tipZ,sz,.68),rad*.046],
            [sx,tipY+h*.11,sz,rad*.016]],4,.73,.081,2);
        }
      }
      const n=far?3:6;
      for(let j=0;j<n;j++){
        const w=r*a(.75,1.05)*(j<3?1:.73), hh=w*a(.66,.93);
        const px=tipX+r*a(-.165,.165), pz=tipZ+r*a(-.165,.165);
        const py=tipY+hh*a(-.15,.135);
        const pitch=j===2?a(.94,1.31):a(-.74,.66);
        spray(type,px,py,pz,w,hh,angle+j*1.233,pitch,dx*.54,a(.46,.93),dz*.54,
          bright*a(.73,1.13),j<2?0:j<4?1:2);
      }
      if(willow){
        for(let j=0;j<7;j++){
          const d=a(-.84,.84),lx=tipX+dx*.44-dz*d,lz=tipZ+dz*.44+dx*d;
          const len=clamp(a(1.47,3.46),1.25,tipY-.67);
          card(P.willow,lx,tipY-len+.18,lz,a(.68,1.6),len,angle+Math.PI*.5+a(-.61,.62),
            bright*a(.72,1.17),{tall:true,tint,bottom:1.10,level:j<4?0:1,wind:.64,hanging:true,
              pitch:.16*Math.sin(i*1.52+j*.76),roll:.19*Math.cos(j*2.39+i),
              nx:dx*.53,ny:.72,nz:dz*.53,flip:j%2===0});
        }
      }
    }
    const crown=far?9:25;
    for(let i=0;i<crown;i++){
      const angle=a(0,TAU),dist=Math.sqrt(rand())*r*.71;
      const vx=Math.cos(angle),vz=Math.sin(angle);
      const push=r*.56;
      const px=x+twistX*.9+vx*dist+pushX*push,pz=z+twistZ*.9+vz*dist+pushZ*push;
      const w=r*a(.84,1.34)*(1+spread), hh=w*a(.73,.97)*(1-.87*spread);
      const py=y+h*(a(.642,.916)-.26*spread)+.08*(r-dist);
      const pitch=i%3===0?a(.83,1.42):a(-.71,.59);
      spray(i%3===0?P.oak:P.lime,px,py,pz,w,hh,angle+a(-.74,.81),pitch,
        vx*.48,a(.59,1.11),vz*.48,bright*a(.79,1.12),i<8?0:i<18?1:2);
    }
    if(!far) {
      if(h>4.5&&rand()<.55){
        const angle=a(0,TAU),dx=Math.cos(angle),dz=Math.sin(angle);
        const [bx,by,bz]=collar(Math.max(y+1.99+rad*.37,trunk[2][1]));
        branch([[bx,by,bz,rad*.39],[bx+dx*.33,by+.23,bz+dz*.33,rad*.25],
          [bx+dx*.55,by+.41,bz+dz*.55,rad*.095]],5,.73,.052,1);
      }
      card(P.moss,x,y+.012,z,rad*8.15,rad*8.9,rand()*TAU,.66,{flat:true,bottom:.88,wind:0});
      bush(x+.22,y,z+.13,rad*3.35,rad*2.08,.75);
    }
  }

  function bush(x,y,z,r,h,density=1,verge=null) {
    count.bushes++;
    const rand=random((hash(Math.round(x*160),Math.round(z*160),39)*0x7fffffff)|0);
    const a=(lo,hi)=>lo+(hi-lo)*rand();
    if(x+r*1.65>.85&&x-r*1.65<10.15&&z+r*1.72> -51&&z-r*1.72< -34){
      // These brambles form the calibrated sight corridor for the standing
      // and crouching encounter. Keep geometry and heights here identical.
      const n=clamp(Math.round((6+8*r)*density),5,27);
      const baseLight=a(.75,1.2);
      for(let i=0;i<n;i++) {
        const t=(i+rand())/n*TAU,d=r*Math.sqrt(rand())*.72;
        let w=r*a(.82,1.46),height=h*a(.68,1.19)*(1-.32*d/r);
        const dx=Math.cos(t),dz=Math.sin(t),cx=x+d*dx,cz=z+d*dz;
        if(verge){
          const worn=1-smooth(.39,1.03,Math.hypot(cx-verge[0],cz-verge[1]));
          height=mix(height,Math.min(height,.88),worn);
          w*=1-.19*worn;
        }
        card(i%4?P.bramble:P.nettles,cx,y-.016,cz,w,height,t+a(-.84,.85),baseLight*a(.75,1.4),{
          rise:h*a(-.14,.14),leanX:dx*r*.17,leanZ:dz*r*.17,wind:a(.18,.46),
          nx:dx*.43,nz:dz*.43,ny:1,bottom:.47,wrap:.51,flip:rand()<.5,
          tall:h>.81,level:i<5?0:i%3===0?2:1
        });
      }
      return;
    }
    const bias=hash(Math.round(x*21),Math.round(z*21),537);
    const n=clamp(Math.round((6+8*r)*density),5,27);
    const baseLight=a(.73,1.14);
    for(let i=0;i<n;i++) {
      const t=(i+rand())/n*TAU;
      const d=r*Math.sqrt(rand())*.72;
      let w=r*a(.75,1.36),height=h*a(.61,1.17)*(1-.29*d/r);
      const dx=Math.cos(t),dz=Math.sin(t),cx=x+d*dx,cz=z+d*dz;
      const outer=d>.50*r;
      const fern=outer&&i%5===3&&bias>.24;
      const pitch=fern?a(.48,.72):outer?a(.09,.43):a(-.23,.26);
      const roll=a(-.35,.35)+dx*.18;
      if(verge){
        // A trampled pocket on the side of a tall bush keeps a nearby
        // leaf from filling the lens of a crouched visitor.
        const worn=1-smooth(.39,1.03,Math.hypot(cx-verge[0],cz-verge[1]));
        height=mix(height,Math.min(height,.87),worn);
        w*=1-.24*worn;
      }
      card(fern?P.fern:outer||i%4?P.bramble:P.nettles,cx,y-.018,cz,w,height,t+a(-.84,.85),
        baseLight*a(.75,1.34)*(outer?1.08:.87),{
          pitch,roll,wind:fern?.26:a(.16,.42),nx:dx*.43,nz:dz*.43,ny:1,bottom:.44,
          tint:fern?[.88,.97,1.0]:outer?[1.02,1.06,.92]:[.86,.97,1.02],
          minY:y-.062,wrap:.55,flip:rand()<.5,tall:h>.81,level:i<5?0:i%3===0?2:1
        });
    }
    // Woody, forked base visible under mature brambles around the gate
    // and between path verges. It is not a collider or a solid barrier.
    if(h>1.08&&r>.83)for(let i=0;i<3;i++){
      const theta=TAU*(i/3+bias)+a(-.55,.55);
      const dx=Math.cos(theta)*r,dz=Math.sin(theta)*r;
      const f=a(.21,.39),g=a(.37,.63),reach=Math.min(.62,h*a(.57,.84));
      supportedBranch([
        [x+dx*.13,y-.03,z+dz*.13,.027],
        [x+dx*f,y+reach*.46,z+dz*f,.013],
        [x+dx*g,y+reach,z+dz*g,.004]
      ],4,baseLight*.68,.10,2);
    }
  }
  function ivy(anchor,seed=12){
    count.ivy++;
    growIvy(anchor,seed,card,supportedBranch);
  }
  // Ivy has found the cracked mortar at the alley corner.
  // Clinging shoots run along the courses, then curl over the projecting
  // coping. Keep the centre of the old painted inscription free of leaves.
  function wallRunners(){
    const rng=random(0xd5218872),a=(l,h)=>l+(h-l)*rng();
    function runner(points,size,age){
      const path=points.map(([z,y],i)=>{
        const f=i/(points.length-1);
        const x=-15.86+.145*smooth(4.6,5.73,y)+a(-.018,.032);
        return [x,y,z,age*(1.-.81*f)];
      });
      branch(path,4,.86,.036,age>.012?0:1);
      for(let j=1;j<path.length;j++){
        const [x0,y0,z0]=path[j-1],[x1,y1,z1]=path[j];
        const n=Math.ceil(Math.hypot(y1-y0,z1-z0)/.074);
        for(let i=0;i<n;i++){
          const side=i%2===0?1:-1,t=(i+a(.05,.83))/n;
          const h=size*a(.74,1.33)*(1.-.28*j/path.length);
          const x=mix(x0,x1,t)+a(.022,.056);
          const y=mix(y0,y1,t)+a(-.023,.027);
          const z=mix(z0,z1,t)+side*a(.012,.07);
          const r=a(.34,1.47),c=Math.cos(r),s=Math.sin(r)*side;
          const light=a(.9,1.56)*(1.+.13*Math.sin(y*3.94+z));
          const tint=rng()<.13?[1.59,1.15,.59]:[1.16,1.04,.89];
          card(P.ivyLeaf,x,y,z,h*c,h*c,-Math.PI*.5+a(-.39,.33),light,{
            tall:true,wind:.12,level:i%4===0?2:i%3===0?1:0,nx:.86,ny:a(.26,.81),nz:-s*.38,
            leanX:a(-.03,.095),leanZ:s*h,rise:h*s,tint,flip:i%2===0});
        }
      }
    }
    const vine=[
      [-10.17,.08],[-10.21,.56],[-10.02,1.06],[-10.09,1.37],
      [-9.88,1.76],[-9.94,2.1],[-9.79,2.55],[-9.86,2.92],
      [-9.73,3.37],[-9.83,3.81],[-9.74,4.48],[-9.57,5.19],
      [-9.47,5.46],[-9.16,5.7],[-8.75,5.86],[-8.32,5.81]
    ];
    runner(vine,.194,.019);
    runner([vine[2],[-9.72,.87],[-9.48,.93],[-9.21,.81],[-8.89,.83],[-8.71,.56]],.13,.011);
    runner([[-8.23,.04],[-8.16,.22],[-8.24,.39],[-8.19,.67],[-8.24,.89]],.126,.013);
    runner([[-8.19,.67],[-8.09,.49],[-7.87,.41],[-7.62,.45],[-7.47,.31]],.093,.008);
    runner([vine[5],[-9.77,2.24],[-9.62,2.61],[-9.56,2.92],[-9.44,3.27]],.136,.012);
    runner([vine[8],[-9.54,3.71],[-9.41,4.01],[-9.48,4.32],[-9.21,4.63]],.16,.009);
    runner([vine[10],[-9.32,4.72],[-9.19,5.14],[-9.03,5.27],[-8.76,5.47],[-8.16,5.52],[-7.87,5.31]],.16,.013);
    for(const [z,y,w,h] of [
      [-9.02,5.31,.84,.68],[-9.34,4.74,.56,.81],[-8.48,5.51,.59,.56],
      [-9.89,3.74,.82,1.66],[-10.13,2.11,.57,1.54]
    ])card(P.fringe,-15.736,y,z,w,h,-1.34,.83,{
      tall:true,level:0,ny:.31,nx:1,wind:.18,hanging:true,leanX:.06,leanZ:-.16});
  }

  function arch(){
    // Two limbs meet over the approach. This isn't a barrier: keep the
    // giraffe's head and the player's eye-line through the centre unobstructed.
    branch([[-.31,4.29,-37.4,.154],[.78,4.58,-37.8,.126],[2.12,4.98,-38.2,.087],
      [3.32,5.29,-38.5,.037],[4.57,5.74,-38.8,.016]],7,.77);
    branch([[7.98,4.09,-38.4,.18],[6.68,4.52,-38.48,.142],[5.41,4.98,-38.71,.09],
      [4.64,5.11,-38.6,.063],[3.57,5.32,-38.7,.026]],7,.76);
    // Forks on the park side give the clearing some depth: the near fringe
    // sweeps overhead as the player walks, revealing the second, lower bough.
    branch([[7.98,4.09,-38.4,.15],[7.54,4.22,-39.62,.13],[6.79,4.02,-40.68,.105],
      [5.41,4.36,-41.36,.066],[4.84,4.54,-41.3,.048],[4.41,4.49,-41.33,.038],
      [4.13,4.65,-41.46,.029],[3.94,4.76,-41.61,.019],[3.57,4.64,-41.7,.008]],7,.72);
    branch([[-.31,4.29,-37.4,.115],[.19,4.04,-38.78,.089],[.67,3.8,-39.68,.071],
      [1.73,4.06,-40.41,.054],[2.12,4.13,-40.46,.042],[2.29,4.32,-40.57,.037],
      [2.67,4.34,-40.81,.026],[3.08,4.52,-41.03,.012]],6,.71);
    branch([[2.12,4.13,-40.46,.037],[2.21,4.04,-40.21,.029],
      [2.49,4.01,-40.15,.016],[2.63,4.09,-40.04,.006]],5,.69);
    card(P.fringe,2.18,3.39,-40.24,1.14,.91,.26,.61,{
      tall:true,wind:.29,level:0,ny:.29,nz:1,hanging:true,flip:true});
    branch([[6.79,4.02,-40.68,.082],[6.31,3.66,-41.19,.049],
      [5.6,3.33,-41.82,.029],[5.29,3.52,-42.14,.008]],5,.73);
    const rand=random(914),a=(l,h)=>l+rand()*(h-l);
    // Narrow second opening over the eastern edge of the crossing.
    // It keeps the animal's face in view when the player stands up.
    const lift=x=>1.03*Math.exp(-((x-6.23)**2)*2.65);
    for(let row=0;row<2;row++){
      const gapX=row?3.79:2.68;
      const n=row?24:26;
      for(let i=0;i<n;i++){
        const x=-.46+i*.361;
        const z=(row?-41.33:-38.45)+a(-.29,.43)+Math.sin(i*.68)*.22;
        const gap=(row?1.95:1.55)*Math.exp(-((x-gapX)**2)*(row?.34:.43));
        const y=(row?2.16+lift(x):2.59)+gap+Math.sin(i*1.63)*.21+a(-.17,.23);
        const opening=row?1-smooth(.62,1.75,Math.abs(x-gapX)):0;
        const rise=(row?1:1.35)+a(.53,1.07);
        const tone=a(.37,.76);
        card(i%3?P.oak:P.lime,x,y+.29,z,a(1.37,2.18),rise,a(-1.3,1.3),tone,{
          tall:true,wind:.37,leanX:rand()-.5,leanZ:rand()-.5,level:0,ny:.23,nx:.1,nz:1});
        if(row && i%2===0){
          card(P.lime,x,3.64+opening*.67,z-.29,2.38,2.44,i*1.89,tone*.84,{
            tall:true,wind:.35,leanX:.19,leanZ:-.48,level:0,ny:.31,nx:.1,nz:1});
        }
        card(P.fringe,x,y-.12,z+.063,a(1.23,1.67),a(1.1,1.71),a(-.32,.32),tone*1.27,{
          tall:true,wind:.33,level:i%3===1?1:0,ny:.19,nz:1,hanging:true,flip:rand()<.5});
        if(i%2===0||Math.abs(x-gapX)<1.76){
          const strand=a(1.25,1.93);
          const drag=Math.abs(x-gapX)<.56?.12:a(.27,.58);
          card(P.vine,x+a(-.08,.14),Math.max(2.07+1.79*opening,y-drag),z+.18,
            a(.53,.82),strand,a(-.25,.25),tone*1.24,{
              tall:true,wind:.45,level:i%3===0?1:0,ny:.28,nz:1,hanging:true,flip:rand()<.5});
        }
      }
    }
    // At the eastern root a broken fork shelters a second, smaller window
    // through the trees. Shorter and thinner leaves grow at the hanging tips.
    branch([[7.54,4.22,-39.62,.079],[7.82,3.98,-40.38,.061],
      [7.89,3.61,-41.24,.047],[8.02,3.37,-41.84,.034],
      [8.36,3.44,-42.21,.021],[8.52,3.27,-42.53,.009]],6,.71);
    branch([[8.02,3.37,-41.84,.028],[7.68,3.16,-42.08,.018],
      [7.36,2.95,-42.22,.012],[7.23,2.93,-42.43,.006]],4,.72);
    card(P.oak,7.86,2.14,-42.18,1.33,1.45,.38,.42,{
      tall:true,wind:.32,level:0,ny:.31,nz:1,leanX:-.23,leanZ:.19});
    card(P.fringe,7.57,2.05,-42.27,1.23,1.05,-.13,.53,{
      tall:true,wind:.37,level:0,ny:.21,nz:1,hanging:true,flip:true});
    card(P.vine,7.38,1.91,-42.44,.45,1.21,.24,.71,{
      tall:true,wind:.32,level:0,ny:.31,nz:1,hanging:true,leanX:.19});
    // Fine leaves shade the inner side of the fork, high enough to leave the
    // opening intact for both standing and crouched visitors.
    card(P.fringe,5.11,3.09,-42.04,.56,.78,.13,.61,{
      tall:true,wind:.27,level:0,ny:.31,nz:1,hanging:true,leanX:.14});
    card(P.fringe,5.42,2.73,-40.95,.91,1.62,-.09,.49,{
      tall:true,wind:.26,level:0,ny:.31,nz:1,hanging:true,leanX:.05});
    card(P.fringe,5.46,3.09,-42.07,.62,.75,-.24,.52,{
      tall:true,wind:.32,level:0,ny:.31,nz:1,hanging:true,leanX:.04});
    card(P.fringe,5.66,3.23,-42.04,.55,.72,.24,.63,{
      tall:true,wind:.37,level:0,ny:.32,nz:1,hanging:true,leanX:-.07,flip:true});
    card(P.vine,5.92,3.35,-42.10,.29,.71,.12,.58,{
      tall:true,wind:.34,level:0,ny:.31,nz:1,hanging:true,leanX:.055,flip:true});
    card(P.fringe,6.20,1.79,-38.81,.59,1.74,-.08,.38,{
      tall:true,wind:.25,level:0,ny:.31,nz:1,hanging:true,leanX:.064});
    card(P.vine,6.35,1.63,-38.71,.34,1.89,.34,.47,{
      tall:true,wind:.22,level:0,ny:.31,nz:1,hanging:true,leanX:-.2});
    card(P.vine,5.65,1.89,-41.20,.26,1.58,-.14,.47,{
      tall:true,wind:.23,level:0,ny:.31,nz:1,hanging:true,leanX:.09,leanZ:.04});
    card(P.fringe,5.58,2.38,-41.32,.37,1.06,.17,.46,{
      tall:true,wind:.32,level:1,ny:.23,nz:1,hanging:true,flip:true});
    card(P.oak,7.35,2.22,-41.62,1.18,1.34,.21,.39,{
      tall:true,wind:.27,level:0,ny:.29,nz:1,leanX:-.12,leanZ:.15});
    card(P.fringe,7.31,2.11,-41.59,.98,1.17,-.16,.47,{
      tall:true,wind:.34,level:0,ny:.31,nz:1,hanging:true,leanX:-.09});
    for(let i=0;i<15;i++){
      const left=i<4;
      const x=left?5.77+i*.17:7.54+(i-4)*.117;
      const z=left?-41.48+a(-.22,.13):-41.53+(7.9-x)*.74+a(-.24,.28);
      const y=left?2.36+(x-5.77)*.51:2.08+(1-smooth(7.53,7.99,x))*.65;
      const bottom=y+a(-.11,.12)+lift(x),tone=a(.52,.98);
      const yaw=a(-.79,.65);
      card(P.fringe,x,bottom,z,a(.51,.91),a(.83,1.33),yaw,tone,{
        tall:true,wind:.32,level:i%3===0?1:0,ny:.31,nz:1,
        hanging:true,flip:i%2===1,leanX:a(-.12,.13),leanZ:a(-.14,.11)});
      if(!left && i%2===0)card(P.oak,x+.14,bottom+.28,z-.14,a(1,1.47),
        a(1.11,1.7),yaw+.56,tone*.72,{tall:true,wind:.31,level:0,
          ny:.18,nx:.14,nz:1,leanX:-.24,leanZ:.15});
      if(i%3!==0)card(P.vine,x+.016,bottom-.047,z-.12,a(.31,.56),
        a(.92,1.42),yaw-.51,tone*1.35,{tall:true,wind:.45,level:i%2,
          ny:.45,nz:1,hanging:true,flip:i%2===0,leanX:a(-.14,.11),leanZ:.14});
    }
  }
  function undergrowth(){
    // The woodland is recovering in several generations. Low vegetation
    // breaks up the bases of distant buildings; it never blocks a trail.
    const rand=random(4518),a=(l,h)=>l+(h-l)*rand();
    function copse(x,z,r,h,heading){
      const shade=a(.69,1.09);
      // The old retaining bank carries the distant wildlife after the
      // encounter. Keep heads and legs readable from the jetty and balcony.
      if(x+1.79*r>-11.9&&x-1.79*r< -1.6&&z< -64&&z> -76.7)h=Math.min(h,.91);
      count.bushes++;
      for(let j=0;j<7;j++){
        const side=a(-.76,.76)*r,depth=a(-.48,.48)*r;
        const px=x+Math.cos(heading)*side-Math.sin(heading)*depth;
        const pz=z+Math.sin(heading)*side+Math.cos(heading)*depth;
        const top=h*a(.81,1.31)*(1-.24*Math.abs(side)/r);
        const yaw=heading+a(-.66,.66);
        card(j%4?P.bramble:P.oak,px,-.12,pz,r*a(.88,1.68),top,yaw,shade*a(.83,1.19),{
          tall:true,level:j<4?0:1,wind:.22,nx:a(-.37,.37),ny:.75,nz:.52,
          bottom:.38,flip:rand()<.5,rise:a(-.11,.11)*h,leanX:a(-.25,.25),leanZ:a(-.21,.21)});
      }
    }
    for(let i=0;i<32;i++){
      const x=-37+2.42*i+a(-.67,.67);
      const h=2.47+.96*Math.sin(x*.29)+a(.03,1.88);
      copse(x,-71.8-a(0,2.26),a(1.35,2.51),h,0);
    }
    for(const side of [-1,1])for(let i=0;i<17;i++){
      copse(side*a(33.18,34.81),-29-i*2.7+a(-.58,.58),a(1.33,2.49),a(1.7,4.1),Math.PI*.5);
    }
    for(const [x,z,r,h] of [
      [-26.5,-62.12,1.67,1.64],[-23.56,-63.72,1.8,2.51],[-20.86,-65.36,2.27,3.02],
      [-17.2,-67.12,2.57,2.19],[-14.28,-67.3,2.15,3.37],[-11.46,-67.78,1.46,2.12],
      [-4.47,-67.04,1.88,2.29],[-1.85,-68.75,2.26,1.81],[3.51,-66.95,2.75,2.45],
      [7.54,-64.7,1.98,1.76],[9.45,-61.01,2.09,2.81],[11.74,-60.26,1.98,1.79],
      [9.18,-55.72,1.08,1.63],[7.42,-56.51,.92,1.18],[-3.14,-55.26,1.39,1.36],
      [14.08,-50.04,1.69,1.99],[20.41,-48.9,1.57,2.38],[23.36,-48.33,1.94,1.57],
      [27.98,-35.17,1.64,1.83],[26.73,-34.24,2.14,2.68]
    ])copse(x,z,r,h,a(-.79,.79));
  }
  function place(){
    for(const entry of trees)tree(...entry);
    const rand=random(8156);
    // Woodland fringe behind the facade line instead of a hard edge.
    for(let i=0;i<17;i++){
      const x=-38+i*4.85+rand()*1.75;
      const z=x> -16&&x<2? -79.8-rand()*2.5:-72-rand()*6;
      tree(x,z,4.6+rand()*6.65,2.8+rand()*2.9,0,0,'far');
    }
    for(const side of [-1,1])for(let i=0;i<9;i++){
      tree(side*(34+rand()*4),-30-i*4.8,5.2+rand()*5.1,3.02+rand()*1.69,0,0,'far');
    }
    const bushes=[
      [4.55,0,24.2,.89,.82],[5.49,.07,21.64,1.15,1.25],[6.47,.07,18.92,1.15,.88],
      [-5.23,0,20.28,.97,.56],[-7.03,.07,27.88,.84,.74],
      [4.54,0,7.28,1.04,.94],[-6.87,.07,8.25,.78,.85],
      [-15.64,.073,-10.31,.53,1.32],[-15.72,.071,-10.96,.58,.87],
      [-18.91,0,-11.44,1.45,1.09],
      [-17.2,0,-17.84,.76,.96],[-10.7,0,-17.12,.81,.74],
      [5.1,0,-6.8,.68,.94],[-6.53,0,-17.81,.78,.72],
      [-2.7,0,-35.92,1.27,1.28],[.36,0,-37.1,1.25,1.34],
      [7.64,0,-37.74,1.88,1.78,1,[7.12,-38.45]],[10.23,0,-37.85,1.26,1.07],
      [-2.43,0,-41.83,1.71,1.42],[1.14,0,-41.97,.83,.95],
      // The visitor bows to a hand from either trail. Leave even a
      // crouching player a clear line to its muzzle across these brambles.
      [6.44,0,-45.5,1.15,.84],[7.82,0,-45.72,1.64,.775],
      [8.88,0,-46.61,1.47,.81],[2.39,0,-47.36,.97,.75],
      [-15.83,0,-35.74,1.12,.65],[-8.22,0,-35.74,1.52,.84]
    ];
    for(const entry of bushes)bush(...entry);
    ivy({x:-15.79,y:5.91,z:-9.71,width:.83,height:1.26,dx:1,dz:0,light:.82},6019);
    // Outside the retaining bank: frame, but never block, the distant trail.
    tree(-16.98,-75.5,8.63,4.26,.15,0,'far');
    tree(-11.68,-80.33,10.76,4.01,-.25,0,'far');
    wallRunners();
    undergrowth();
    bush(6.11,0,-39.42,.65,1.37,1.18);
    arch();
    let id=98;
    for(const p of ctx.vegetation||[]){
      id++;
      if(!Number.isFinite(p.x+p.z))continue;
      if(p.type==='ivy')ivy({...p,y:p.y??3},Number.isFinite(p.seed)?p.seed:id);
      if(p.type==='tree')tree(p.x,p.z,p.height||5,p.radius||1.7,p.lean||0,p.y||0,'forced');
      if(p.type==='bush')bush(p.x,p.y||0,p.z,p.radius||.65,p.height||.76,p.density||1);
    }
  }
  function dispose() {
    for(const obj of colliders){
      const n=obstacles.indexOf(obj);if(n>=0)obstacles.splice(n,1);
    }
  }
  return {place,tree,bush,ivy,count,dispose,shadeAt:understory.at};
}
