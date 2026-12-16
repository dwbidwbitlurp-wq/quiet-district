import {random,TAU} from './math.js';

// A close-up wildflower for the high detail setting. The crest, bent stem
// and offset leaves are real geometry seen from the side or from below.
// One model shares the same light, breeze, pressure and fade as the grass.
export function daisyGeometry(T){
  const xyz=[],normal=[],rgb=[],indices=[];
  const colour=new T.Color(),rng=random(0xd52153);
  const point=(x,y,z,nx,ny,nz,hex)=>{
    const index=xyz.length/3;
    xyz.push(x,y,z);normal.push(nx,ny,nz);
    colour.setHex(hex);rgb.push(colour.r,colour.g,colour.b);return index;
  };
  const stem=[[0,0,0,.0055,0x48532b],[.007,.39,-.012,.0045,0x647434],
    [.065,.72,-.012,.004,0x81913d],[.087,.995,.034,.003,0x86994b]];
  for(let k=0;k<stem.length;k++){
    const [x,y,z,r,hex]=stem[k];
    for(let i=0;i<3;i++){
      const th=TAU*i/3+.26*k,dx=Math.sin(th),dz=Math.cos(th);
      point(x+r*dx,y,z+r*dz,.7*dx,.71,.7*dz,hex);
      if(k){
        const j=(k-1)*3+i,next=(k-1)*3+(i+1)%3;
        indices.push(j,next,j+3,j+3,next,next+3);
      }
    }
  }
  for(const s of [-1,1]){
    const [x,y,z]=s<0?stem[1]:stem[2];
    const leaf=(reach,lift,edge,hex)=>point(x+s*reach,y+lift,z+edge,.31*s,.85,.39,hex);
    const a=leaf(0,0,0,0x525d34),b=leaf(.047,.031,-.018,0x738642);
    const c=leaf(.059,.034,.013,0x94a056),d=leaf(.084,.096,-.019,0x9ca463);
    indices.push(a,b,c,b,c,d);
  }
  const up=new T.Vector3(.26,.84,-.43).normalize();
  const left=new T.Vector3(up.y,-up.x,0).normalize();
  const forward=new T.Vector3().crossVectors(up,left);
  function ring(a,r,h,colour){
    const u=Math.cos(a)*r,v=Math.sin(a)*r;
    return point(.087+u*left.x+v*forward.x+h*up.x,
      .997+u*left.y+v*forward.y+h*up.y,
      .034+u*left.z+v*forward.z+h*up.z,
      up.x,up.y,up.z,colour);
  }
  const center=ring(0,0,.011,0xffcb45);
  const petals=12;
  for(let j=0;j<petals;j++){
    const a=TAU*j/petals,delta=TAU/petals;
    const rim=ring(a,.015,.001,0xb46e22);
    const rim2=ring(a+delta,.015,.001,j%2?0xd79321:0xe4a632);
    indices.push(center,rim,rim2);
    const r=.043+.014*rng(),dip=.015*rng()-.011;
    const x=ring(a,.009,-.001,0xe2d393);
    const y=ring(a-.245,r*.64,.003,0xe0e1c4);
    const z=ring(a+.253,r*.63,.002,0xecf1e4);
    const p=ring(a-.137,r,dip,0xf6f7e5);
    const q=ring(a+.132,r*1.01,dip+.001,0xfcfced);
    indices.push(x,y,z,y,p,z,z,p,q);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.setIndex(indices);g.setDrawRange(0,indices.length);g.computeBoundingSphere();
  return g;
}
