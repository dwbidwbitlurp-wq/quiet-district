/*
 * Backup only for a failed or timed-out image, before the software renderer
 * freezes a material. Reproject a small 3D pattern onto the original, unposed
 * surface. This keeps the neck markings continuous while the animal moves.
 * No generated image, extra request or buffer allocation on a normal load.
 */
const {max,min,sin,cos,abs,sqrt,floor,imul}=Math;
const sat=x=>max(0,min(1,x));
const ease=(a,b,x)=>(x=sat((x-a)/(b-a)),x*x*(3-2*x));
const sq=x=>x*x;
function hash(x){
  x=imul(x^(x>>>16),0x7feb352d);
  x=imul(x^(x>>>15),0x846ca68b);
  return x^(x>>>16);
}

// A compact jittered Voronoi field in object space. Its cell boundaries
// cannot wander in screen space, even with the reduced topology.
function paint(bytes,i,x,y,z,head){
  const scale=head?15.6:3.64;
  let u=x*scale,v=y*(.92*scale),w=z*scale;
  u+=.043*sin(6.6*v+2*w)+.015*sin(27*v+11*w);
  w+=.036*cos(7*u+v)+.013*sin(23*v+16*u);
  v+=.039*cos(6*w+u)+.011*cos(24*u+13*w);
  const a=floor(u),b=floor(v),c=floor(w);
  let nearest=16,other=16,tint=0;
  for(let l=c-1;l<=c+1;l++)for(let k=b-1;k<=b+1;k++)for(let j=a-1;j<=a+1;j++){
    const seed=hash(imul(j,0x738a44c7)+imul(k,0x1af38629)+imul(l,0xc751d85d));
    const dx=u-j-.17-.0026*(seed&255);
    const dy=v-k-.17-.0026*((seed>>>8)&255);
    const dz=w-l-.17-.0026*((seed>>>16)&255);
    const d=dx*dx+dy*dy+dz*dz;
    if(d<nearest){other=nearest;nearest=d;tint=(seed>>24)/128;}
    else if(d<other)other=d;
  }
  const ridge=sqrt(other)-sqrt(nearest);
  let mix=ease(head?.153:.057,head?.242:.141,ridge);
  const side=abs(z);
  if(!head)mix*=.30+.70*ease(.24,1.35,y);
  let r=237+mix*(-91+tint*25),g=210+mix*(-133+tint*20),b0=167+mix*(-130+tint*12);
  function wash(rr,gg,bb,t){r+=(rr-r)*t;g+=(gg-g)*t;b0+=(bb-b0)*t;}
  if(head){
    const cheek=ease(-.39,-.235,x)*ease(.204,.143,y)*ease(-.19,-.11,y);
    wash(216,178,132,1-.64*cheek);
    wash(243,221,189,.74*ease(-.064,-.18,y));
    const eye=sq((x+.127)/.065)+sq((y-.066)/.045)+sq((side-.16)/.07);
    wash(242,224,190,.84*ease(3.57,1.64,eye));
    wash(64,39,26,.94*ease(1.70,.52,eye));
    wash(142,117,95,.96*ease(-.397,-.576,x-abs(y+.14)*.15));
    const nose=sq((x+.551)/.044)+sq((y+.136+.33*(x+.551))/.018)+sq((side-.101)/.032);
    wash(40,24,17,ease(1.72,.38,nose));
    const gap=abs(y+.198-sq(x+.56)-.035*(x+.56)+.003*cos(side*31));
    wash(43,27,19,ease(.016,.004,gap)*ease(-.404,-.44,x));
    wash(168,111,66,ease(.16,.27,y));
    wash(67,41,26,ease(.28,.366,y));
  }else{
    wash(218,194,163,ease(1.91,1.66,y)*ease(.22,.045,side));
    wash(117,86,61,.64*ease(.40,.07,y));
    wash(207,160,103,ease(4.2,4.52,y));
  }
  const grain=1+.054*hash(i)/2147483648;
  bytes[i]=r*grain;bytes[i+1]=g*grain;bytes[i+2]=b0*grain;bytes[i+3]=255;
}

// Worn hide with a sewn palm reinforcement and a narrow buckled cuff.
function leather(bytes,i,x,y,z) {
  const pulse=1+.09*sin(63*x+11*z)*cos(92*y)+.115*hash(i)/2147483648;
  const thumb=ease(.03,.055,x)*ease(.086,.048,y);
  const px=(x+.0125-.19*(y-.046)+.0016*cos(130*y))/.0219,py=(y-.0444+.16*x)/.032;
  const oval=sqrt(sqrt(sq(px*px)+sq(py*py)));
  const patch=ease(.001,.017,z)*ease(1.05,.94,oval);
  const stitch=ease(.079,.012,abs(oval-.886))*ease(.15,.80,sin(33*Math.atan2(py,px)));
  const wrist=ease(.003,-.003,y),band=ease(.007,.005,abs(y+.023));
  const stud=ease(.0018,.0004,abs(sqrt(sq(x-.015)+sq(y+.023))-.004))*ease(0,.01,z);
  const grip=ease(.09,.113,y)*ease(.036,.026,x);
  const crease=ease(.36,.15,abs(sin(y*115+11*x)));
  const value=(138-26*thumb+patch*(-18-49*ease(.76,1,oval)+93*stitch)
    -grip*(39*crease+33*ease(.137,.155,y))-64*wrist+34*band+88*stud)*pulse;
  bytes[i]=value;bytes[i+1]=value*.71;bytes[i+2]=value*.46;bytes[i+3]=255;
}

export function paintCoat(T,geometry,part){
  const herd=part==='herd',head=part==='head';
  const sample=part==='glove'?leather:paint;
  const h=part==='body'?512:256,w=herd?384:h;
  const bytes=new Uint8ClampedArray(w*h*4);
  const uv=geometry.attributes.uv.array,p=geometry.attributes.position.array,id=geometry.index.array;
  for(let l=0;l<id.length;l+=3){
    const a=id[l],b=id[l+1],c=id[l+2];
    const x0=uv[2*a]*w,y0=uv[2*a+1]*h;
    const x1=uv[2*b]*w,y1=uv[2*b+1]*h;
    const x2=uv[2*c]*w,y2=uv[2*c+1]*h;
    const ax=x0-x2,ay=y0-y2,bx=x1-x2,by=y1-y2,det=ax*by-bx*ay;
    if(abs(det)<1e-8)continue;
    const loX=floor(min(x0,x1,x2)),hiX=min(w-1,max(x0,x1,x2));
    const loY=floor(min(y0,y1,y2)),hiY=min(h-1,max(y0,y1,y2));
    for(let y=loY;y<=hiY;y++)for(let x=loX;x<=hiX;x++){
      const u=x+.5-x2,v=y+.5-y2;
      const A=(u*by-v*bx)/det,B=(v*ax-u*ay)/det,C=1-A-B;
      if(min(A,B,C)<-1e-5)continue;
      sample(bytes,4*(x+y*w),p[3*a]*A+p[3*b]*B+p[3*c]*C,
        p[3*a+1]*A+p[3*b+1]*B+p[3*c+1]*C,p[3*a+2]*A+p[3*b+2]*B+p[3*c+2]*C,
        head||herd&&x>=h);
    }
  }
  // The crossing's tiny eyes, mane, hooves and ears share an unused corner.
  if(herd){
    const swatches=[[39,25,20,76,50,28],[113,61,32,112,112,72],[45,27,17,83,48,30],[17,11,8,65,41,28]];
    for(let y=0;y<128;y++)for(let x=256;x<384;x++){
      const i=4*(x+y*w),s=swatches[(x-256)>>5];
      for(let k=0;k<3;k++)bytes[i+k]=s[k]+s[k+3]*y/127;
      bytes[i+3]=255;
    }
  }
  // Pull the closest texels into a two-pixel gutter. Mid-mips never reveal
  // black creases along the seams between independent UV islands.
  const row=w*4;
  for(let pass=0;pass<2;pass++){
    const source=bytes.slice();
    for(let i=0;i<bytes.length;i+=4){
      if(source[i+3])continue;
      const j=source[i-row+3]?i-row:source[i+row+3]?i+row:
        i%row&&source[i-1]?i-4:(i+4)%row&&source[i+7]?i+4:-1;
      if(j<0)continue;
      for(let k=0;k<4;k++)bytes[i+k]=source[j+k];
    }
  }
  for(let i=0;i<bytes.length;i+=4){
    if(bytes[i+3])continue;
    bytes[i]=177;bytes[i+1]=122;bytes[i+2]=73;bytes[i+3]=255;
  }
  const map=new T.DataTexture(new Uint8Array(bytes.buffer),w,h);
  map.name='Шерсть / резерв '+part;
  map.colorSpace=T.SRGBColorSpace;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

