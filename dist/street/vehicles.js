/*
 * Abandoned vehicles, modelled from dimensions rather than prefab meshes.
 * Profiles are lofted in longitudinal slices. The wheel arches are real
 * openings; sheet folds, thin glass, door gaps and tyre wells survive at eye level.
 */
import {CAR_PLOTS} from './layout.js';
import {PI,TAU,rng,tint,lerpColor,clamp,smooth,mix,tile,uvRect} from './forge.js';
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
function installGlazing(b){
  const mat=b.material('windscreen');
  // Keep the basic glass fallback and its CPU scene classifier intact.
  mat.name='District / glass';
  const sky={value:b.texture('street-reflection')};
  mat.customProgramCacheKey=()=> 'district-auto-glass-v3';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.streetGlassSky=sky;
    shader.vertexShader='varying vec3 glassWorld, glassNormal; varying vec2 glassUv;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nglassWorld=(modelMatrix*vec4(position,1.)).xyz; glassNormal=normalize(mat3(modelMatrix)*normal); glassUv=uv;'
    );
    shader.fragmentShader='varying vec3 glassWorld, glassNormal; varying vec2 glassUv; uniform sampler2D streetGlassSky;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        vec3 eye=normalize(glassWorld-cameraPosition);
        vec3 n=normalize(glassNormal);
        vec3 mirror=reflect(eye,n);
        float u=.5+atan(mirror.x,-mirror.z)*.15915494;
        float v=clamp(asin(clamp(mirror.y,0.,1.))*.63661977,.018,.96);
        vec2 gx=dFdx(vec2(u,v)),gy=dFdy(vec2(u,v));
        gx.x-=floor(gx.x+.5);gy.x-=floor(gy.x+.5);
        vec3 env=textureGrad(streetGlassSky,vec2(u,v),gx*2.888,gy*2.888).rgb;
        float facing=abs(dot(eye,n));
        float f0=.047+.164*pow(1.-min(facing,1.),2.);
        float flake=smoothstep(.082,.412,texture2D(map,glassUv).g);
        float dusty=mix(.62,1.,flake)*mix(.49,1.,smoothstep(-.072,.09,mirror.y));
        // A faint moving interior silhouette is visible through the grime.
        vec3 across=normalize(vec3(n.z,0.,-n.x));
        vec2 shift=glassUv+vec2(dot(eye,across)*.126,eye.y*.16);
        float seats=1.-smoothstep(.085,.124,length(vec2(abs(shift.x-.5)-.255,(shift.y-.463)*.67)));
        float lower=1.-smoothstep(.19,.331,shift.y);
        outgoingLight=mix(outgoingLight*(.717-.271*max(seats,lower)),env*vec3(.81,.928,1.046),f0*dusty);
      }
      #include <opaque_fragment>`
    );
  };
}
function skin(b,m,c,p,s,uv=null,shade=1) {
  b.face(m,c,turn(p,s),uv&&turn(uv,s),shade);
}
function glass(b,c,p,s,axis,crack=false,shield=false,permit=false){
  const position=(t,w,d)=>inset(p,t,w,d,axis,s);
  const orient=uv=>axis===2?uv:[uv[0],uv[3],uv[2],uv[1]];
  skin(b,'flat',under,p,s);
  skin(b,'windscreen',c,position(.957,.914,.006),s,orient(uvWindow));
  if(crack)skin(b,'marks',shield?0xc1c5be:0xa7ab98,position(.922,.885,.009),s,orient(tile(shield?3:4)));
  if(shield){
    const row=position(.927,.885,.012);
    const [a,e,f,k]=row;
    const at=(u,v)=>a.map((q,i)=>mix(mix(q,e[i],u),mix(k[i],f[i],u),v));
    for(const n of [.066,.516]){
      b.beam('flat',under,at(n,.022),at(n+.165,.173),.014,.009);
      b.beam('flat',0x373a35,at(n+.012,.092),at(n+.334,.24),.017,.011);
    }
    const quad=(x,y,w,h)=>[at(x,y),at(x+w,y),at(x+w,y+h),at(x,y+h)];
    b.face('flat',0x2d3536,quad(.438,.777,.124,.088));
    b.face('flat',0x313a39,quad(.493,.861,.014,.134));
    if(permit)b.face('plate',0xa3aa8d,quad(.828,.192,.094,.084),tile(13));
  }
}
function wheel(b,radius,van,detail,missing=false,spare=false) {
  // Local axis +Z. Concentric radial bands avoid flat cartoon cylinders.
  const n=spare?28:detail?20:12,h=van?.161:.135;
  const bands=[
    [-h,.69,0x151815],[-h*.86,.946,0x232524],[-h*.62,1,0x2d302f],
    [h*.53,1,0x282b29],[h*.875,.94,0x343632],[h,.79,0x262925],
    [h,.615,0x333733],[h*1.04,.584,0x908a7c],[h*.82,.51,0x504a3d]
  ];
  let last;
  for(let k=0;k<bands.length;k++){
    const [z,r,c]=bands[k];
    const ring=Array.from({length:n},(_,i)=>{
      const t=TAU*i/n;
      return [Math.cos(t)*r*radius,Math.sin(t)*r*radius,z];
    });
    if(last)for(let i=0;i<n;i++){
      const j=(i+1)%n;
      const points=[last[i],last[j],ring[j],ring[i]];
      if(detail&&k===3)b.face('tread',0xe8dfce,points,uvRect(i/n*4,0,(i+1)/n*4,1));
      else if(detail&&k>=4&&k<=6){
        const uv=points.map(([x,y])=>[.5+.486*x/radius,.5+.486*y/radius]);
        b.face('sidewall',0xf3f2e7,points,uv);
      }else b.face(k>6?'metal':'flat',c,points);
    }else b.face('flat',0x1e2221,[...ring].reverse());
    last=ring;
  }
  b.face('metal',missing?0x5d4838:0xb1a995,last);
  const hz=h*.86;
  if(detail){
    for(let i=0;i<8;i++){
      const t=(i+.28)*TAU/8;
      const dot=(angle,rad)=>[Math.cos(angle)*rad*radius,Math.sin(angle)*rad*radius,hz];
      const hole=[dot(t-.14,.30),dot(t-.21,.47),dot(t+.21,.47),dot(t+.14,.30)];
      b.face('flat',0x211e19,hole);
      if(spare){
        const edge=[dot(t-.157,.277),dot(t-.224,.485),dot(t+.224,.485),dot(t+.157,.277)];
        for(let j=0;j<4;j++){
          const q=(j+1)%4;
          edge[j][2]=h*.907;edge[q][2]=h*.907;
          b.face('metal',j===3?0xc2b494:0x756650,[edge[j],edge[q],hole[q],hole[j]]);
        }
      }
    }
    for(let k=0;k<5;k++){
      const a=k*TAU/5,x=Math.cos(a)*radius*.214,y=Math.sin(a)*radius*.214;
      b.tube('metal',0x514b3d,[x,y,h*.842],[x,y,h*.993],.016,.013,5,true);
    }
    if(spare){
      for(let j=0;j<28;j++){
        const theta=TAU*(j+.5)/28;
        b.at(Math.cos(theta)*radius*.992,Math.sin(theta)*radius*.992,0,0,()=>{
          b.box('flat',0x272b27,0,0,0,.026,.057,h*1.41);
        },j%2?.103:-.103,theta);
      }
    }
  }
  b.tube('metal',missing?0x593a29:0x9c9887,[0,0,h*.82],[0,0,h*1.08],radius*.175,radius*.123,8,true);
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
      wheel(b,H,type==='van'||type==='jeep',detail,id==='burn');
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
    return profile.waist-.052*smooth(.70,1,u)-(angular?0:.052)*smooth(.837,1,u)-
      (crash&&z>0?.063:0)*smooth(.84,1,u);
  };
  const width=z=>R-.102*smooth(.787,1,Math.abs(z)/(d*.5))-(angular?0:.03)*smooth(.2,1,Math.abs(z)/(d*.5));
  const top=(z,s)=>{
    const t=z/(d*.5);
    const buckle=crash?(.071+.061*s)*smooth(.79,1,t)-.062*Math.sin((t-.711)*PI*6)*smooth(.69,.90,t):0;
    return [s*(width(z)-.132),upper(z)+.046-buckle,z];
  };
  const base=angular?.289:.237;
  const lower=z=>{
    const f=Math.abs(Math.abs(z)-axle)/(H+.061);
    return f>=1?base:Math.max(base,H*.95+(H+.046)*Math.sqrt(1-f*f));
  };
  return {upper,width,top,lower,base};
}
function shell(b,car,profile,r) {
  const {w,d,type,paint,id}=car;
  const H=profile.arch,axle=profile.axle*d,R=w*.5,Y=profile.waist;
  const boxy=type==='jeep'||type==='van';
  const {base,lower,upper,width,top}=vehicleProfile(car,profile);
  const stations=[-.5,-.49,-.477,-.42,-.34,-.16,-.024,.15,.37,.421,.449,.467,.482,.491,.50].map(t=>t*d);
  for(const s of [-1,1]){
    const center=s*axle;
    for(let i=0;i<=10;i++){
      const t=-PI*.57+i*PI*.114;
      stations.push(center+(H+.056)*Math.sin(t));
    }
  }
  stations.push(profile.glassB*d,profile.glassF*d);
  const ends=Array.from(new Set(stations)).sort((a,b)=>a-b);
  const coords=(z,s)=>{
    const y0=lower(z),y1=Math.max(upper(z),y0+.032),x=width(z);
    return [[(x-.058)*s,y0,z],[(x+.001)*s,mix(y0,y1,.34),z],[(x+.01)*s,mix(y0,y1,.81),z],[(x-.042)*s,y1,z]];
  };
  const stripes=[.62,.92,1.036];
  for(let i=1;i<ends.length;i++){
    const a=ends[i-1],f=ends[i];
    if(f-a<.00001)continue;
    for(const s of [-1,1]){
      const A=coords(a,s),F=coords(f,s);
      for(let j=0;j<A.length-1;j++){
        skin(b,'auto',paint,[A[j],A[j+1],F[j+1],F[j]],s,null,stripes[j]);
      }
      if(a>=profile.glassB*d-.0001&&f<=profile.glassF*d+.0001){
        // A folded rain sill closes the seam below the raked cabin. It
        // widens at the rear where the side panels turn in towards the boot.
        const sill=z=>[(R-.045)*s,profile.waist+.023,z];
        skin(b,'auto',tint(paint,.812),[A[3],sill(a),sill(f),F[3]],s);
      }
      if(lower((a+f)*.5)>base+.01 || Math.max(lower(a),lower(f))>base+.01){
        const p=A[0],q=F[0];
        const inside=(R-.238)*s;
        skin(b,'flat',0x1e201d,[p,[inside,p[1]-.02,a],[inside,q[1]-.02,f],q],s);
        const archPoint=(u,k)=>[(width(u)+.035)*s,lower(u)+k,u];
        skin(b,'metal',boxy?0x45473c:tint(paint,.76),
          [archPoint(a,0),archPoint(a,.055),archPoint(f,.055),archPoint(f,0)],s);
      }
    }
    const p0=coords(a,-1)[3],p1=coords(a,1)[3],q0=coords(f,-1)[3],q1=coords(f,1)[3];
    b.face('auto',tint(paint,1.035),[q0,top(f,-1),top(a,-1),p0]);
    // The seams are cut into the folded metal itself. Using the same
    // stations keeps them solid on the buckled bonnet at grazing angles.
    if(a>=profile.glassF*d-1e-5 || (type==='sedan'&&f<=profile.glassB*d+1e-5)){
      const trim=z=>{
        const l=top(z,-1),h=top(z,1);
        const point=(u,off)=>[mix(l[0],h[0],u),mix(l[1],h[1],u)+off,z];
        const taper=smooth(0,.084,Math.abs(z)-(z>=0?profile.glassF:-profile.glassB)*d)*
          smooth(.5,.464,Math.abs(z)/d);
        const dy=(boxy?.004:.011)*taper;
        return [l,point(.027,dy),point(.035,dy*.73),point(.965,dy*.73),point(.973,dy),h];
      };
      const F=trim(f),A=trim(a);
      for(let j=0;j<5;j++){
        const c=j%2?tint(paint,.399):tint(paint,j===2?1.047:.953);
        b.face(j%2?'flat':'auto',c,[F[j],F[j+1],A[j+1],A[j]]);
      }
    }else b.face('auto',tint(paint,1.04),[top(f,-1),top(f,1),top(a,1),top(a,-1)]);
    b.face('auto',tint(paint,1.03),[top(f,1),q1,p1,top(a,1)]);
  }
  b.box('flat',under,0,base-.024,0,w-.43,.176,d*.92,47);
  for(const s of [-1,1]){
    const q=d*.5*s;
    const z=d*(s===1?profile.glassF:profile.glassB),lineY=profile.waist+.023;
    skin(b,'auto',tint(paint,.73),[coords(z,-1)[3],coords(z,1)[3],
      [R-.045,lineY,z],[-R+.045,lineY,z]],s);
    const e=width(q);
    const y=upper(q);
    const side=e-.042;
    const contour=[[-e-.01,y-.072,q],[-side,y,q],top(q,-1),top(q,1),[side,y,q],[e+.01,y-.072,q]];
    for(let j=1;j<contour.length;j++){
      const a=contour[j-1],f=contour[j];
      skin(b,'auto',paint,[[a[0]*.936,base,q],[f[0]*.936,base,q],f,a],s);
    }
  }
  // Body ridge, inset sill, seams, keyholes and exterior door handles.
  const h=base+.145;
  for(const s of [-1,1]){
    const a=axle-H-.035;
    b.at(s*(R+.006),0,0,s*PI*.5,()=>{
      b.box('auto',tint(paint,.55),0,h-.049,0,a*2,.083,.061);
      b.box('metal',boxy?0x43433b:tint(oldTin,.85),0,Y-.13,.014,d*.76,.039,.037);
      const doors=type==='van'?[.256,.012,-.328]:[-.233,-.016,.226];
      for(const k of doors){
        let e=k*d;
        let y0=lower(e)+.064;
        if(y0>Y-.118)y0=Y-.194;
        b.box('flat',seam,-s*e,(y0+Y)*.5,.015,.013,Y-y0,.017,1);
      }
      const handles=type==='van'?[.045,-.044]:[-.176,.031];
      for(const k of handles){
        b.box('flat',under,-s*k*d,Y-.076,.019,.185,.054,.032,31);
        b.box('metal',0x9a9587,-s*k*d,Y-.067,.039,.141,.027,.014,31);
      }
      const p=r(-.53,.39);
      b.pane('ribbon',0xcfa780,p,h+.178,.021,.59,.264,tile(5));
      b.pane('stain',0x867355,-.03,h+.099,.021,1.58,.29,tile(6).reverse());
      if(id==='taxi')b.pane('plate',0xccc6a9,-s*.497,Y-.315,.028,.688,.247,tile(11));
      if(type==='jeep')b.box('metal',0x66614d,0,base-.019,.078,1.86,.074,.193);
    });
  }
}
// A continuous pressed-metal front, rolled around both corners. The thin
// rubber rubbing strip is a separate band of the same sweep.
function bumper(b,w,metal,heavy) {
  const edge=[[-.484,-.273],[-.482,-.126],[-.472,-.052],
    [-.449,.027],[-.419,.071],[-.378,.093],[0,.105]];
  const plan=edge.concat(edge.slice(0,-1).reverse().map(([x,z])=>[-x,z]));
  const rim=[
    [-.104,.979,-.032,metal],[-.081,1,-.002,tint(metal,.89)],
    [-.047,1,.002,metal],[-.039,1.005,.009,0x353934],
    [.014,1.006,.011,0x343632],[.029,1,.002,0x45473c],
    [.076,.998,-.009,tint(metal,1.116)],[.101,.982,-.034,tint(metal,.862)]
  ];
  let prev;
  for(let k=0;k<rim.length;k++){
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
function lensPanel(b,index,side,x,y,w,h,detail=true,vertical=false) {
  const ring=detail?[[-.437,-.5],[.406,-.5],[.474,-.441],[.5,-.285],[.5,.299],
    [.475,.418],[.396,.5],[-.408,.5],[-.489,.425],[-.5,-.359]]:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
  const bevel=detail?[[1.143,1.255,.002,0x2d302b],[1.126,1.211,.047,0x373a35],
    [1.035,1.071,.058,0x878677],[1,1,.062,0x3e4037]]:
    [[1.117,1.179,.012,0x353731],[1,1,.057,0x646454]];
  let edge;
  for(const [a,d,z,c] of bevel){
    const row=ring.map(([u,v])=>[x+u*w*a,y+v*h*d,z-.023*Math.max(0,side*u)]);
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
  for(const end of [-1,1]){
    const front=end===1;
    b.at(0,0,d*.5*end,front?0:PI,()=>{
      const high=p.waist-.239-(front&&crash?.075:0);
      const by=(jeep||van)?.404:.315;
      const dark=jeep?0x4c4940:tint(paint,.64);
      b.at(0,by,0,0,()=>bumper(b,w,dark,van||jeep),0,front&&crash?-.056:0);
      if(front)grille(b,w,high,by,jeep,detail);
      for(const s of [-1,1]){
        const broken=(front&&(id==='parcel'||id==='burn')&&s===1);
        const vertical=van&&!front;
        const x=s*w*(front&&jeep?.333:vertical?.379:.322),y=high+.017;
        if(front&&jeep)roundLamp(b,x,y);
        else lensPanel(b,broken?3:front?0:1,s,x,y,vertical?.174:w*.171,vertical?.345:.151,detail,vertical);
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
function cabin(b,car,p,r,detail) {
  const {id,w,d,paint,type}=car;
  const isVan=type==='van',jeep=type==='jeep';
  const Y=p.waist+.023,top=p.roof-.066,roofHalf=w*p.roofW*.5,base=w*.5-.045;
  const color=id==='burn'?0x39403c:r.pick([0x6b797c,0x626e74,0x627478,0x556266,0x596262]);
  const roofPaint=jeep?0x786f50:paint;
  for(const s of [-1,1]){
    // Pillars and infill panels share exactly the glass' sloped plane.
    const corners=(a0,b0,a1,b1,y0=Y,y1=top)=>{
      const xp=y=>mix(base,roofHalf,(y-Y)/(top-Y))*s;
      return [[xp(y0),y0,a0*d],[xp(y1),y1,a1*d],[xp(y1),y1,b1*d],[xp(y0),y0,b0*d]];
    };
    const pillar=(a0,b0,a1,b1,c=paint)=>skin(b,'auto',c,corners(a0,b0,a1,b1),s);
    const pane=(a0,b0,a1,b1,cracked=false,yy=top)=>glass(b,color,corners(a0,b0,a1,b1,Y,yy),s,0,cracked);
    if(isVan){
      pillar(p.glassB,.002,p.rb,.006);
      pillar(.002,.038,.006,.040);
      pillar(.038,.378,.040,.248,tint(paint,.81));
      const xx=.036;
      // The van side is mostly sheet metal with a small inset service window.
      const p0=corners(.048,.368,.05,.255,Y+.031,top-.24).map(v=>[v[0]+s*xx,v[1],v[2]]);
      glass(b,color,p0,s,0,id==='parcel'&&s===1);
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
      pane(.009,p.glassF-.022,.014,p.rf-.013,(id==='white'||id==='burn')&&s===1);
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
    skin(b,'auto',paint,edge,s);
    const window=inset(edge,.935,.90,.009,2,s);
    if(isVan&&s===-1){
      for(const a of [-1,1]){
        b.at(a*w*.218,1.71,z0+.026,PI,()=>{
          b.box('flat',0x393e3d,0,0,0,w*.35,.72,.072);
          b.pane('glass',0x4f5653,0,0,.047,w*.327,.653,uvWindow);
        });
      }
      b.beam('flat',0x494237,[0,.36,z0-.048],[0,top,z1-.048],.027,.023);
    }else glass(b,tint(color,1.09),window,s,2,
      (s===1&&['parcel','white','silver','burn'].includes(id))||(s===-1&&jeep),s===1&&detail,id==='silver'||id==='moss');
  }
  const rear=p.rb*d,front=p.rf*d;
  const roofZ=(rear+front)*.5;
  const roofLength=front-rear;
  const max=roofHalf+.032;
  const list=[
    [-max,top],[-max+.087,p.roof+.014],[0,p.roof+.045],[max-.087,p.roof+.014],[max,top]
  ];
  for(let i=1;i<list.length;i++){
    const [a,h0]=list[i-1],[k,h1]=list[i];
    b.face('auto',tint(roofPaint,.986),[[a,h0,front+.011],[k,h1,front+.011],[k,h1,rear-.025],[a,h0,rear-.025]]);
  }
  for(const s of [-1,1]){
    b.box('metal',tint(roofPaint,.76),s*(max-.012),top-.004,roofZ,.046,.062,roofLength+.082);
    const z=s===1?front+.011:rear-.025;
    skin(b,'auto',roofPaint,[...list].reverse().map(([x,y])=>[x,y,z]),s);
    b.box('auto',roofPaint,0,top-.007,z,2*max,.039,.037);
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
  installGlazing(b);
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
          wheelset(b,car,p,r,detail);shell(b,car,p,r);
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
