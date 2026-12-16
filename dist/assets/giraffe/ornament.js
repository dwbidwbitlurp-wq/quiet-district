/*
 * Small sculpted features of the meadow visitor. The dense skin is baked
 * separately. These details use low-cost vertex colour and ordinary indexed
 * triangles so the same animal can move in the software renderer.
 */
const TAU=Math.PI*2;
const {sin,cos,sqrt,abs,pow}=Math;
const mix=(a,b,t)=>a+(b-a)*t;
const sat=x=>Math.max(0,Math.min(1,x));

function generator(seed) {
  return () => {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

class Sculpture {
  constructor(T) {
    this.T=T; this.p=[]; this.rgb=[]; this.f=[]; this.color=new T.Color();
  }
  vertex(x,y,z,rgb,value=1) {
    const k=this.p.length/3, c=this.color.setHex(rgb);
    this.p.push(x,y,z);
    this.rgb.push(c.r*value,c.g*value,c.b*value);
    return k;
  }
  triangle(i,j,k,reverse=false) {
    if (reverse) this.f.push(i,k,j);
    else this.f.push(i,j,k);
  }
  join(a,b,reverse=false,wrap=true) {
    for(let i=0;i<(wrap?a.length:a.length-1);i++){
      const j=(i+1)%a.length;
      this.triangle(a[i],b[i],b[j],reverse);
      this.triangle(a[i],b[j],a[j],reverse);
    }
  }
  mesh(parent,name,opts={}) {
    const T=this.T, geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(this.p,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3));
    geo.setIndex(this.f);
    geo.computeVertexNormals();
    const settings={vertexColors:true,side:T.DoubleSide};
    const material=opts.material??(opts.unlit?new T.MeshBasicMaterial({...settings,toneMapped:false})
      :new T.MeshStandardMaterial({...settings,roughness:opts.roughness??.86,metalness:0}));
    const mesh=new T.Mesh(geo,material);
    mesh.castShadow=opts.cast!==false;
    mesh.receiveShadow=!opts.unlit;
    mesh.name=name; parent.add(mesh);
    return mesh;
  }
}

// The paired claws are a little wider than the fetlock and flat on the soil.
export const HOOF_CENTERS=[[-.854,.228],[-.565,-.228],[.992,.229],[.72,-.229]];
export function hooves(T,root,lite) {
  const shape=new Sculpture(T), parts=lite?6:11;
  for(const [x,z] of HOOF_CENTERS)for(const half of [-1,1]) {
    let last=null;
    const rings=[
      [.003,-.032,.121,.043,.047,0x2d2521],
      [.036,-.035,.119,.046,.048,0x43332a],
      [.102,-.007,.095,.044,.042,0x615044],
      [.143,.012,.084,.039,.037,0x715946],
      [.165,.029,.057,.024,.024,0x453123]];
    for (const [y,cx,rx,rz,oz,col] of rings) {
      const row=[];
      for(let j=0;j<parts;j++) {
        const a=TAU*j/parts, toe=.16*sat(-cos(a));
        const zz=oz+rz*sin(a);
        row.push(shape.vertex(x+cx+rx*cos(a),y,z+half*(zz+toe*.02),col,.91+.09*cos(j*87.27)));
      }
      if(last) shape.join(last,row,half<0);
      else {
        const c=shape.vertex(x+cx,y,z+half*oz,0x211810);
        for(let j=0;j<parts;j++)shape.triangle(c,row[j],row[(j+1)%parts],half<0);
      }
      last=row;
    }
  }
  return shape.mesh(root,'Раздвоенные копыта');
}

const CREST=[
  [-.066,2.724],[-.142,2.77],[-.193,2.8],[-.241,2.83],[-.31,2.87],[-.362,2.9],
  [-.429,2.92],[-.497,2.98],[-.565,3.05],[-.641,3.15],[-.731,3.3],
  [-.78,3.4],[-.821,3.5],[-.885,3.7],[-.945,3.9],[-.999,4.1],[-1.05,4.3],
  [-1.086,4.40],[-1.11,4.50],[-1.134,4.55],[-1.18,4.584]
];
export function mane(T,root,lite) {
  const shape=new Sculpture(T), rng=generator(75098);
  const cumulative=[0];
  for(let i=1;i<CREST.length;i++)cumulative.push(cumulative[i-1]+Math.hypot(
    CREST[i][0]-CREST[i-1][0],CREST[i][1]-CREST[i-1][1]));
  const steps=lite?35:100;
  let previous=null,k=1;
  for(let i=0;i<=steps;i++){
    const u=i/steps, d=u*cumulative.at(-1);
    while(k<CREST.length-1&&cumulative[k]<d)k++;
    const a=CREST[k-1],b=CREST[k],h=(d-cumulative[k-1])/(cumulative[k]-cumulative[k-1]);
    const x=mix(a[0],b[0],h),y=mix(a[1],b[1],h);
    const length=Math.hypot(b[1]-a[1],b[0]-a[0]);
    const nx=(b[1]-a[1])/length, ny=(a[0]-b[0])/length;
    const scale=.12+.88*sat(u*7)*sat((1-u)*7);
    const height=scale*(.065+.012*sin(14*u)+.022*rng());
    const row=[];
    for(const [r,w,col] of [[-.029,-.021,0x4c281b],[.002,-.029,0x301b14],[height*.93,-.011,0x502e20],
                            [height,.003,0x6a4328],[height*.88,.013,0x472719],[.002,.03,0x341e14],[-.029,.023,0x5c3420]]){
      const offset=ny*.28*Math.max(0,r);
      row.push(shape.vertex(x+nx*r+offset,y+ny*r-nx*.28*Math.max(0,r),w*scale,col,.78+rng()*.46));
    }
    if(previous)shape.join(previous,row,false,false);
    previous=row;
    // The broken edge of the mane reads against the mist even when backlit.
    for(let j=0;j<(lite?1:6);j++){
      const s=j%2?1:-1;
      const start=(.009+rng()*.023)*scale,end=height+(.002+rng()*.026)*scale;
      const z=scale*(.011+rng()*.011)*s, lean=(.012+rng()*.027)*scale;
      const l=shape.vertex(x+nx*start-ny*.008,y+ny*start+nx*.008,z,0x2e1b14);
      const r=shape.vertex(x+nx*start+ny*.008,y+ny*start-nx*.008,z,0x462619);
      const tip=shape.vertex(x+nx*end+ny*lean,y+ny*end-nx*lean,z*.6,0x734726,.5+rng()*.65);
      shape.triangle(l,r,tip,s<0);
    }
  }
  return shape.mesh(root,'Грива');
}

export function tail(T,root,lite) {
  const shape=new Sculpture(T), rng=generator(96431), parts=lite?6:10;
  let previous=null;
  for(const [drop,x,r,col] of [
    [0,0,.033,0x72422a],[.077,.072,.036,0xe1b671],[.17,.116,.032,0x986039],
    [.3,.147,.027,0xad6a34],[.425,.156,.025,0xe9c68a],[.55,.168,.023,0xcd8c4d],
    [.71,.184,.023,0x61371d],[.79,.188,.035,0x41291f],[.865,.188,.05,0x2d1f17],
    [1.01,.176,.039,0x312118],[1.13,.14,.016,0x35231b],[1.17,.135,.002,0x43281c]
  ]){
    const row=[];
    for(let j=0;j<parts;j++){
      const a=j*TAU/parts;
      row.push(shape.vertex(x+cos(a)*r,-drop,sin(a)*r,col,.76+.45*rng()));
    }
    if(previous)shape.join(previous,row,true);
    previous=row;
  }
  for(let j=0;j<(lite?12:64);j++) {
    const a=rng()*TAU,r=.038+rng()*.021,dx=r*cos(a),dz=r*sin(a);
    const rootY=-.805-rng()*.075, end=-1.047-rng()*.197;
    const l=shape.vertex(.182+dx-.012,rootY,dz-.004,0x37241a);
    const r0=shape.vertex(.182+dx+.012,rootY,dz+.004,0x241811);
    const tip=shape.vertex(.136+dx*.61,end,dz*.65,0x583524,.43+.62*rng());
    shape.triangle(l,r0,tip);
  }
  const mesh=shape.mesh(root,'Хвост');
  mesh.position.set(1.007,2.347,0);
  const p=mesh.geometry.attributes.position,rest=p.array.slice();
  p.setUsage(T.DynamicDrawUsage);
  mesh.geometry.boundingSphere=new T.Sphere(new T.Vector3(.13,-.57,0),1.2);
  return (t,shift=0)=>{
    const f=t*1.12, gesture=Math.pow(.5+.5*cos(.75*t+.45),7);
    mesh.position.z=shift;
    mesh.rotation.x=.114*sin(f-.8)+.39*gesture*sin(4.5*t-.7);
    mesh.rotation.z=.03+.053*sin(f*.93-.8)+.19*gesture;
    for(let i=0;i<rest.length;i+=3) {
      const v=-rest[i+1],influence=v*v;
      p.array[i]=rest[i]+influence*(.038*sin(f-1.6*v)+gesture*.095*cos(5.1*t-3*v));
      p.array[i+2]=rest[i+2]+influence*(.052*sin(f-1.9*v)+gesture*.14*sin(4.5*t-3.1*v));
    }
    p.needsUpdate=true;
  };
}

function earMaterial(T,ctx) {
  const mat=new T.MeshStandardMaterial({roughness:.96,vertexColors:true,side:T.DoubleSide});
  mat.name='Meadow / velvet';
  if(ctx&&T.TextureLoader&&typeof document!=='undefined'){
    const loader=new T.TextureLoader(ctx.loading);
    const map=loader.load(new URL('./velvet.webp',import.meta.url).href,()=>{
      mat.map=map;mat.vertexColors=false;mat.needsUpdate=true;
      ctx.invalidate?.();
    });
    map.name='Шерсть / складка';map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=Math.min(2,ctx.renderer?.capabilities?.getMaxAnisotropy?.()||1);
  }
  return mat;
}

function ear(T,skull,s,lite,material) {
  const shape=new Sculpture(T),rng=generator(s>0?842:192);
  const rings=lite?8:19,parts=lite?8:20,uv=[];
  const bell=(a,r)=>Math.exp(-((a/r)**2));
  function blend(c,d,t) {
    t=sat(t);
    const channel=i=>Math.round(mix((c>>i)&255,(d>>i)&255,t));
    return (channel(16)<<16)|(channel(8)<<8)|channel(0);
  }
  // An asymmetric rolled rim with a hollow inner fold. The open face points
  // forwards. The pale rim becomes thinner towards the rounded, russet tip.
  function point(u,v,front) {
    const w=pow(Math.max(.0005,sin(Math.PI*u)),.55);
    const h=.053*w*(.78+.49*u);
    const depth=1-v*v, fold=bell(v-.59+.14*sin(3.2*u),.22);
    const lip=bell(abs(v)-.85,.13)*w;
    const x=.119*u+.051*u*u+.035*w*depth-.007*lip-.005*fold*w
      -front*(.001+.014*w+.003*w*depth);
    const y=.126*u+.021*sin(5.1*u)+h*(v+.07*v*v)+.002*lip;
    const z=s*(.25*u-.023*w*v-.017*w*depth-.003*fold*w);
    return [x,y,z];
  }
  function tint(u,v,front) {
    const w=pow(Math.max(0,sin(u*Math.PI)),.54);
    const edge=w*Math.sqrt(Math.max(0,1-v*v));
    const band=.067*sin(24*u+4*v+s)+.038*sin(46*u-3*v);
    const ridge=bell(v-.58+.17*sin(3.2*u),.21);
    const lining=bell(abs(v)-.68+band,.23);
    const shadow=bell(v-.12*sin(2.5*u),.45)*bell(u-.26,.51);
    const root=blend(0x794635,0xbe8965,sat(u*1.12-.025));
    let inside=blend(root,0x714031,shadow*.74);
    inside=blend(inside,0xf6d8ad,.93*lining+.20*ridge);
    let coat=blend(0x975e36,0xe3b377,.56+.42*sin(u*3.3)+band);
    coat=blend(coat,0x96603b,.75*bell(u-.56,.162)*bell(v+.16,.44));
    const rim=blend(0x5d3525,0xa4673f,.33+.38*w+.15*v+band);
    const transition=sat((edge-.037)/.34);
    const tip=sat((u-.838)*6.174);
    let col=blend(rim,front?inside:coat,transition);
    return blend(col,0x603824,.88*tip);
  }
  let prev=null;
  for(let i=0;i<=rings;i++){
    const u=.5-.5*cos(Math.PI*i/rings);
    const row=[];
    for(let j=0;j<=parts;j++){
      const a=TAU*(j/parts-.5),v=sin(a),f=cos(a);
      const [x,y,z]=point(u,v,f);
      const col=tint(u,v,f>0);
      row.push(shape.vertex(x,y,z,col,.86+.18*rng()+.07*sin(8*u-1.6*v)));
      uv.push(u,j/parts);
    }
    if(prev)shape.join(prev,row,s<0,false);
    prev=row;
  }
  const mesh=shape.mesh(skull,'Ухо',{material});
  const geo=mesh.geometry,normal=geo.attributes.normal.array;
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  for(let i=0;i<=rings;i++){
    const a=3*i*(parts+1),b=a+parts*3;
    for(let j=0;j<3;j++)normal[a+j]=normal[b+j]=.5*(normal[a+j]+normal[b+j]);
  }
  geo.normalizeNormals();
  mesh.position.set(.03,.094,.102*s);
  return (t,attention,settle,listen,rest)=>{
    const phase=t*.84+s*1.25, flick=pow(.5+.5*cos(1.13*t+s*1.77),21)*(1-.73*rest);
    const forward=listen*(s>0?1:.61);
    mesh.rotation.y=s*(.091*sin(phase)+.17*attention+.34*flick*sin(9*t+s)-.134*forward);
    mesh.rotation.x=s*(.055*sin(phase-.5)+.095*settle+.32*flick-.087*forward+.123*rest);
    mesh.rotation.z=.034*sin(phase+.6)-.055*attention+.063*forward;
  };
}

function eye(T,skull,s,lite) {
  const lens=new Sculpture(T),lids=new Sculpture(T),gloss=new Sculpture(T);
  const pivot=new T.Group();
  pivot.position.set(-.128,.065,s*.1486);
  pivot.rotation.y=-s*.399;
  pivot.name='Глаз';skull.add(pivot);
  // A convex tear film, dark limbus, radially varied amber iris and a
  // horizontal pupil. The eye is partially buried in its orbital opening.
  const sides=lite?12:44;
  const depth=(x,y)=>.0259-.0144*(x/.047)**2-.0107*(y/.031)**2-x*.155;
  let previous=null;
  for(const [rx,ry,col] of [
    [.0001,.0001,0x11100f],[.017,.0088,0x100f10],[.024,.0122,0x1d1614],
    [.027,.0146,0x925232],[.032,.0188,0xb88052],[.037,.0234,0x83532d],
    [.042,.027,0x362017],[.049,.032,0x261a14]]){
    const row=[];
    for(let j=0;j<sides;j++){
      const a=TAU*j/sides;
      // Slight asymmetry in the amber fibres where they meet the pupil.
      const fibre=ry>.012&&ry<.021?.969+.053*sin(5*a+.71*s)+.034*cos(16*a+37*ry):1;
      const x=rx*cos(a)*fibre,y=ry*sin(a)*fibre-x*.059;
      // More light reaches the lower iris. Dark, irregular radial streaks
      // retain the impression of depth even on the fallback rasterizer.
      const streak=.918+.212*cos(j*2.35+53*ry)+.176*sin(j*4.18+.28*s-31*ry);
      const value=streak*(.99-.47*sin(a)-.13*abs(cos(a)));
      // Recess the limbus beyond the almond opening. Otherwise the curved
      // cornea can poke through a partially shut lid and flash in close-ups.
      const ax=x/.0428;
      const ay=(y+.059*x)/((sin(a)>0?.0269:.0219)*(1-.18*sat(abs(ax))));
      const edge=sat((ax*ax+ay*ay-.89)/.44);
      const bevel=edge*edge*(3-2*edge)*(lite?.009:.0077);
      row.push(lens.vertex(x,y,(depth(x,y)-bevel)*s,col,value));
    }
    if(previous)lens.join(previous,row,s<0);
    previous=row;
  }
  const eyeball=lens.mesh(pivot,'Радужка',{roughness:.29,cast:false});
  eyeball.receiveShadow=false;

  // The top lid sweeps farther than the lower one. Both lids actually travel
  // over the convex lens during a blink, carrying their lashes with them.
  const motions=[];
  function tissue(x,y,shut,z,track,col,strength=1) {
    const k=lids.vertex(x,y,z*s,col,strength);
    const dy=shut-y;
    motions.push(k*3,dy,-s*.0107*track*dy*(shut+y)/(.031*.031),s*.0107*track*(dy/.031)**2);
    return k;
  }
  const rng=generator(s>0?721:818);
  const count=lite?7:22;
  for(const sign of [1,-1]){
    let last=null;
    const upper=sign>0;
    const rings=[
      [.0428, .0269,.0219,.0015,1.00,0x201612],
      [.0454, .0294,.0248,.0021, .86,upper?0x362017:0x43281c],
      [.0485, .0352,.0316,upper?.0017:-.0006,.54,upper?0x735142:0x563320],
      [.0530, .0408,.0370,upper?-.0002:-.0052,.19,upper?0x966d50:0x704428],
      [.0600, .0510,.0470,-.015, .00,upper?0xa27d56:0x8c6441]
    ];
    for(let j=0;j<=count;j++) {
      const row=[],a=j*Math.PI/count,c=cos(a),arc=sin(a)*(1-.18*abs(c));
      for(let k=0;k<rings.length;k++){
        if(lite&&k===3)continue;
        const [rx,up,lo,dz,w,col]=rings[k];
        // The angular iris opening blends into a round, recessed lower socket.
        const rounding=k<2?arc:sin(a)*(1-.18*c*c);
        const x=rx*c, y=(upper?up:-lo)*rounding-.059*x;
        const shut=mix(y,-.008*arc-.059*x,w);
        const t=k>2?(k===3?.48:.93):0;
        const z=mix(depth(x,y)+dz,.004-.27*x+dz,t);
        row.push(tissue(x,y,shut,z,1-t,col,.86+.23*rng()+.095*sin(11*j+s)+.038*sin(4*j+k)));
      }
      if(last)lids.join(last,row,s*sign>0,false);
      last=row;
      if(j===0||j===count||(!upper&&(lite||j%2)))continue;
      const x=.0432*c,y=(upper?.028:-.023)*arc-.059*x;
      const shut=-.008*arc-.059*x;
      const z=depth(x,y)+.002;
      const len=(upper?.010:.0028)+arc*(upper?.011:.0035)*rng();
      const sway=sign*(.003+.009*rng()),lift=sway-.009;
      const strands=lite?1:upper?2:1;
      for(let m=0;m<strands;m++){
        const dx=m*.0025;
        const l=tissue(x-.00132+dx,y,shut,z,1,0x302119);
        const r=tissue(x+.00156+dx,y,shut,z+.0011,1,0x36241b);
        const tx=x+dx+.11*x+.003*rng(),tz=z+len*(1-.18*m);
        const tip=tissue(tx,y+sway,shut+lift,tz,.69,0x593820);
        if(upper&&!lite) {
          const mx=.5*(x+dx+tx),my=y+.30*sway,mz=z+.58*(tz-z);
          const ml=tissue(mx-.0008,my,shut+.30*lift,mz,.86,0x39251a);
          const mr=tissue(mx+.0008,my,shut+.30*lift,mz,.86,0x342016);
          lids.triangle(l,r,mr,s<0);lids.triangle(l,mr,ml,s<0);lids.triangle(ml,mr,tip,s<0);
        } else lids.triangle(l,r,tip,s<0);
      }
    }
  }
  const fringe=lids.mesh(pivot,'Подвижные веки и ресницы',{cast:false});
  const p=fringe.geometry.attributes.position,rest=p.array.slice();
  p.setUsage(T.DynamicDrawUsage);
  function glimmer(x,y,w,h,top,side) {
    const z=depth(x,y)+.00145;
    const center=gloss.vertex(x,y,z*s,top),edge=[];
    const n=lite?8:16;
    for(let i=0;i<n;i++){
      const a=TAU*i/n,ex=x+w*cos(a),ey=y+h*(sin(a)+.24*cos(a)+.16*sin(4*a+s));
      edge.push(gloss.vertex(ex,ey,(depth(ex,ey)+.0011)*s,side));
    }
    for(let i=0;i<n;i++)gloss.triangle(center,edge[i],edge[(i+1)%n],s<0);
  }
  // A cool curved reflection above the horizon, not a luminous pupil.
  // Keep the arc under the upper lid so it disappears during a blink.
  let line=null;
  const pieces=lite?6:14;
  for(let i=0;i<=pieces;i++) {
    const u=i/pieces,x=-.031+.054*u;
    const crest=.0038+.0069*sin(u*Math.PI)-.095*x+.00039*sin(6.7*u+s);
    const width=.00022+.0034*sin(u*Math.PI);
    const row=[];
    const gap=.91+.24*sin(4*Math.PI*u+s)+.12*sin(12.1*u-s);
    for(const [dy,col] of [[-1,0x13181b],[0,0x455158],[1,0x282f32]]) {
      const y=crest+dy*width;
      row.push(gloss.vertex(x,y,(depth(x,y)+.0008)*s,col,gap));
    }
    if(line)gloss.join(line,row,s<0,false);
    line=row;
  }
  glimmer(-.0126,.0105,.0063,.0021,0xe9efed,0x46525b);
  if(!lite)glimmer(.004,.0125,.0021,.0011,0xe6d6ad,0x52575a);
  const glint=gloss.mesh(pivot,'Отблеск',{unlit:true,cast:false});

  // Slide colour over the curved film instead of moving a flat disc in
  // front of the lids. Fade to a fixed rim so the socket stays watertight.
  function slide(mesh,lit){
    const {position:p,normal:n}=mesh.geometry.attributes;
    const rest=p.array.slice(),normal=lit?n.array.slice():null;
    const ax=.0144/(.047*.047),ay=.0107/(.031*.031);
    const weight=new Float32Array(p.count);
    for(let i=0;i<p.count;i++){
      const x=rest[i*3],y=rest[i*3+1];
      const u=sat((.96-Math.hypot(x/.039,(y+.059*x)/.0235))/.55);
      weight[i]=u*u*(3-2*u);
    }
    p.setUsage(T.DynamicDrawUsage);
    if(lit)n.setUsage(T.DynamicDrawUsage);
    let lastX=0,lastY=0;
    return (xOffset,yOffset)=>{
      // Five micrometres is well below a pixel even in a close photograph.
      // Reuse the current buffers instead of uploading sub-pixel drift.
      const dx=Math.round(xOffset*2e5)/2e5,dy=Math.round(yOffset*2e5)/2e5;
      if(dx===lastX&&dy===lastY)return;
      lastX=dx;lastY=dy;
      if(!dx&&!dy){
        p.array.set(rest);if(lit)n.array.set(normal);
      }else for(let j=0;j<p.count;j++){
        const w=weight[j];if(!w)continue;
        const i=j*3,x=rest[i],y=rest[i+1],a=dx*w,b=dy*w;
        p.array[i]=x+a;p.array[i+1]=y+b;
        p.array[i+2]=rest[i+2]-s*(a*(ax*(2*x+a)+.155)+ay*b*(2*y+b));
        if(!lit)continue;
        // The cornea is quadratic: the normal's slopes vary linearly.
        const nz=normal[i+2],nx=normal[i]+s*nz*2*a*ax;
        const ny=normal[i+1]+s*nz*2*b*ay;
        const inv=1/sqrt(nx*nx+ny*ny+nz*nz);
        n.array[i]=nx*inv;n.array[i+1]=ny*inv;n.array[i+2]=nz*inv;
      }
      p.needsUpdate=true;
      if(lit)n.needsUpdate=true;
    };
  }
  const look=slide(eyeball,true),shine=slide(glint,false);
  const view=new T.Vector3(),sky=new T.Vector3();
  let previousBlink=0;
  return (blink,attention,palm,observer)=>{
    if(observer?.isVector3&&attention>.001){
      pivot.worldToLocal(view.copy(observer)).normalize();
      const m=pivot.matrixWorld.elements;
      // The glance dips to the palm. The reflected sky follows only the
      // view / world-up bisector, never the iris or the camera's zoom.
      look(attention*(.0028*view.x-.00065*palm),attention*(.002*view.y-.002*palm));
      sky.set(m[1],m[5],m[9]).normalize().add(view);
      sky.multiplyScalar(1/Math.max(.75,sky.length()));
      shine(attention*.0068*sky.x,attention*.0031*(sky.y-.69));
    }else{
      look(0,0);shine(0,0);
    }
    if(Math.abs(blink-previousBlink)>.0001) {
      previousBlink=blink;
      for(let k=0;k<motions.length;k+=4) {
        const i=motions[k];
        p.array[i+1]=rest[i+1]+motions[k+1]*blink;
        p.array[i+2]=rest[i+2]+(motions[k+2]+motions[k+3]*(1-blink))*blink;
      }
      p.needsUpdate=true;
      fringe.geometry.computeVertexNormals();
    }
    // Both layers retreat together so a glint cannot pierce the moving
    // lid, even where the compact mesh spans a wider arc.
    eyeball.position.z=-s*.0065*blink;
    glint.position.z=eyeball.position.z;
    // Let the shadow of the upper lid cover the reflection before culling.
    const cover=sat((blink-.11)/.29);
    glint.material.color.setScalar(1-.988*cover*cover*(3-2*cover));
    eyeball.visible=blink<.97;
    glint.visible=blink<.40;
  };
}

// Sparse muzzle follicles. Coordinates in millimetres are set just below
// the upper lip; these points stay on the skull when the lower jaw chews.
const FOLLICLES=[
  [-517,-166,99],[-529,-164,101],[-542,-163,100],[-557,-162,94],[-568,-161,90],[-581,-161,84],
  [-512,-174,92],[-524,-173,95],[-538,-174,93],[-551,-172,90],[-562,-174,85],[-576,-171,84],
  [-522,-181,88],[-537,-181,88],[-548,-182,83],[-561,-179,81],[-573,-180,78]
];
function faceFur(T,skull,lite) {
  const shape=new Sculpture(T),rng=generator(8979);
  for(const s of [-1,1]){
    for(let j=0;j<(lite?11:66);j++){
      const a=TAU*(j*.61803399+.043*rng()),r=sqrt(rng());
      const dx=cos(a)*r,dz=sin(a)*r;
      const x=-.011+.026*dx,z=s*(.102+.025*dz);
      const width=lite?.013:.006,across=TAU*rng();
      const p=cos(across)*width,q=sin(across)*width;
      const rise=.412-.013*r*r+.008*rng();
      const A=shape.vertex(x-p,.367,z-q,0x362319);
      const B=shape.vertex(x+p,.367,z+q,0x472d21);
      const endX=x+.003+.010*rng()+.003*dx;
      const endZ=z+s*(.004+.005*dz+.003*rng());
      const tip=shape.vertex(endX,rise,endZ,0x4d3023,.72+rng()*.52);
      if(lite)shape.triangle(A,B,tip,s<0);
      else {
        const mx=.56*x+.44*endX,mz=.56*z+.44*endZ;
        const C=shape.vertex(mx-p*.56,.395-.007*r*r,mz-q*.56,0x402619);
        const D=shape.vertex(mx+p*.56,.395-.007*r*r,mz+q*.56,0x4c3021);
        shape.triangle(A,B,D);shape.triangle(A,D,C);shape.triangle(C,D,tip);
      }
    }
    if(!lite)for(const [fx,fy,fz] of FOLLICLES){
      const x=(fx+rng()-.5)*.001,y=(fy+rng()-.5)*.001,z=fz*s*.001;
      const dx=.011+.012*rng(),dy=.005+.009*rng(),dz=.017+.014*rng();
      const a=shape.vertex(x-.00040,y,z,0x533625);
      const b=shape.vertex(x+.00039,y+.00062,z,0x724b38);
      const c=shape.vertex(x-.37*dx+.00028,y-.24*dy+.0003,z+s*dz*.53,0x906e51);
      const d=shape.vertex(x-.37*dx-.00028,y-.24*dy,z+s*dz*.53,0x836044);
      const tip=shape.vertex(x-dx,y-dy,z+s*dz,0xae9174);
      shape.triangle(a,b,c);shape.triangle(a,c,d);shape.triangle(d,c,tip);
    }
  }
  for(let i=0;i<(lite?12:60);i++) {
    const x=-.11+rng()*.168,z=(rng()-.5)*.078,h=.006+rng()*.014;
    const crest=.195-.016*((x+.035)/.081)**2;
    const a=shape.vertex(x-.007,.146,z,0x502e20);
    const b=shape.vertex(x+.008,.146,z+.006,0x814c32);
    const c=shape.vertex(x+.019,crest+h,z+.002,0x72482c);
    shape.triangle(a,b,c,i%2);
  }
  shape.mesh(skull,'Кисточки на рожках',{cast:false});
}

export function buildFace(T,skull,lite,ctx) {
  const velvet=earMaterial(T,ctx);
  const ears=[ear(T,skull,1,lite,velvet),ear(T,skull,-1,lite,velvet)];
  const eyes=[eye(T,skull,1,lite),eye(T,skull,-1,lite)];
  faceFur(T,skull,lite);
  return (t,attention,settle,listen=0,rest=0,slowBlink=0)=>{
    const a=(t+.71*sin(t*.54))%10.1;
    let blink=Math.max(0,1-abs(a-2.53)/.144,1-abs(a-8.28)/.123);
    blink=blink*blink*(3-2*blink);
    // Let the lids linger at the offered hand instead of firing a second
    // independent idle blink immediately before or after a slow one.
    blink=Math.max(blink*(1-rest),slowBlink);
    for(const ear of ears)ear(t,attention,settle,listen,rest);
    const observer=ctx?.settings?.motion===false?null:ctx?.camera?.position;
    const palm=settle*(.68*listen+.68*rest);
    for(const eye of eyes)eye(blink,attention,palm,observer);
  };
}

