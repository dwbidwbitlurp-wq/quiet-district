import {random, clamp, TAU, mix} from './math.js';

// All plant silhouettes live in a single alpha-tested atlas. They are drawn
// from stems and leaves so the edges survive close inspection and look soft
// in the distance without sorting hundreds of transparent cards.
export const SPRITE = Object.freeze({
  meadow:0, tassel:1, sedge:2, daisies:3,
  lime:4, oak:5, bramble:6, fringe:7,
  ivyLeaf:8, ivyMat:9, vine:10, fern:11,
  moss:12, nettles:13, reeds:14, willow:15
});
export const GUTTER = .011;
const rgb=(r,g,b,v=1)=>'rgb('+Math.round(clamp(r*v,0,255))+','+Math.round(clamp(g*v,0,255))+','+Math.round(clamp(b*v,0,255))+')';

function drawAtlas(g,size){
  const rand=random(0xd0ee57);
  const ink=random(0xc1894e6);
  const a=(lo,hi)=>lo+(hi-lo)*rand();
  const pick=list=>list[Math.floor(rand()*list.length)];
  const green=(v=1)=>rgb(158,174,86,v);
  const dark=(v=1)=>rgb(88,119,63,v);
  const stem=(v=1)=>rgb(113,108,66,v);
  const sky=(v=1)=>rgb(189,199,127,v);
  function stroke(x0,y0,x1,y1,w,col,bx=(x0+x1)*.5,by=(y0+y1)*.5){
    g.beginPath(); g.moveTo(x0,y0); g.quadraticCurveTo(bx,by,x1,y1);
    g.strokeStyle=col; g.lineWidth=w; g.stroke();
  }
  function disk(x,y,r,col,wy=1,angle=0) {
    g.beginPath(); g.ellipse(x,y,r,r*wy,angle,0,TAU); g.fillStyle=col; g.fill();
  }
  // Pointed leaves with a folded midrib. Rotation 0 grows upward.
  function leaf(x,y,h,angle,col,w=.43,detail=false){
    g.save();g.translate(x,y);g.rotate(angle);g.scale(h*w,h);
    g.beginPath();g.moveTo(0,0);
    g.bezierCurveTo(-.62,-.13,-.65,-.48,.006,-1);
    g.bezierCurveTo(.47,-.76,.70,-.16,0,0);
    g.fillStyle=col;g.fill();
    if(detail||h>15){
      g.beginPath();g.moveTo(0,0);g.bezierCurveTo(-.62,-.13,-.65,-.48,.006,-1);
      g.quadraticCurveTo(.086,-.27,0,0);
      g.fillStyle='rgba(17,35,16,.22)';g.fill();
      g.beginPath();g.moveTo(.01,0);g.quadraticCurveTo(.089,-.35,0,-.89);
      g.strokeStyle='rgba(226,233,172,.36)';g.lineWidth=.024;g.stroke();
      if(h>19){
        const n=h>27?4:3;
        for(let i=1;i<=n;i++){
          const v=i/(n+1)*.81;
          const w=.41-.18*v;
          for(const s of [-1,1]){
            stroke(.026,-v,w*s,-v-.124,.011,'rgba(215,228,167,.23)',s*w*.61,-v-.043);
          }
        }
        if(ink()<.18)disk(.11,-.68,.041,'rgba(167,114,45,.45)',1.57,ink());
      }
    }
    g.restore();
  }
  function ivyLeaf(x,y,h,angle,col){
    g.save();g.translate(x,y);g.rotate(angle);g.scale(h,h);
    g.beginPath();g.moveTo(0,0);
    g.bezierCurveTo(-.115,.093,-.206,.026,-.386,.105);
    g.quadraticCurveTo(-.405,-.016,-.368,-.076);
    g.quadraticCurveTo(-.341,-.097,-.31,-.128);
    g.bezierCurveTo(-.478,-.14,-.477,-.296,-.597,-.411);
    g.bezierCurveTo(-.486,-.394,-.342,-.474,-.245,-.506);
    g.bezierCurveTo(-.213,-.713,-.064,-.744,.022,-.969);
    g.bezierCurveTo(.089,-.794,.208,-.75,.257,-.532);
    g.bezierCurveTo(.376,-.482,.487,-.395,.602,-.423);
    g.bezierCurveTo(.539,-.294,.491,-.152,.326,-.138);
    g.quadraticCurveTo(.436,-.038,.428,.079);
    g.bezierCurveTo(.301,.036,.113,.09,0,0);
    g.fillStyle=col;g.fill();
    g.clip();
    if(h>15){
      const grad=g.createLinearGradient(-.43,-.11,.42,-.63);
      grad.addColorStop(0,'rgba(12,22,10,.26)');
      grad.addColorStop(.58,'rgba(109,135,72,.032)');
      grad.addColorStop(1,'rgba(204,214,129,.19)');
      g.fillStyle=grad;g.fillRect(-.67,-1,1.34,1.2);
    }
    g.beginPath();g.moveTo(0,0);
    g.bezierCurveTo(-.20,.04,-.31,-.009,-.38,.093);
    g.quadraticCurveTo(-.38,-.045,-.31,-.128);
    g.quadraticCurveTo(-.48,-.16,-.58,-.40);
    g.quadraticCurveTo(-.34,-.39,-.245,-.53);
    g.quadraticCurveTo(-.11,-.92,.025,-.951);
    g.quadraticCurveTo(-.056,-.467,0,0);
    g.fillStyle='rgba(19,35,13,.21)';g.fill();
    const veinWidth=h>40?.007:.014;
    for(const [vx,vy] of [[.021,-.86],[-.47,-.363],[.512,-.37],[-.344,.029],[.384,.031]]){
      stroke(0,-.022,vx,vy,veinWidth,'rgba(199,219,157,.56)',vx*.51,vy*.62);
      if(h>18){
        const n=h>40?6:3;
        for(let j=1;j<=n;j++){
          const t=j/(n+1),x=t*vx,y=t*vy;
          for(const s of [-1,1]){
            const len=.21*(1-.5*t)*s;
            stroke(x,y,x+vx*.171+vy*len,y+vy*.171-vx*len,veinWidth*.51,
              'rgba(204,221,157,.34)',x+vx*.13+vy*len*.57,y+vy*.13-vx*len*.57);
          }
        }
      }
    }
    if(h>40){
      for(let j=0;j<510;j++) disk(ink()-.5,-ink()*.81,.001+ink()*.006,
        ink()<.59?'rgba(232,239,180,.23)':'rgba(18,36,16,.18)',1.4,ink()*3.14);
    }
    if(ink()<.17){
      const q=ink()<.5?1:-1;
      disk(q*.29,-.21,.029,'rgba(123,76,23,.54)',1.48,q*.7);
      disk(q*.29,-.21,.018,'rgba(66,51,26,.67)',1.5,q*.7);
    }
    g.restore();
  }
  function blade(x,y,h,lean,w,col,curved=0){
    // A ribbon broadens just above the sheath, then folds away from the
    // midrib toward its tip. Vary the point of bend so the fringe isn't a
    // row of straight splinters issuing from a common baseline.
    const tip=x+lean,c=x+lean*.16,cy=y-h*.56-curved;
    const knee=x+lean*.57,ky=y-h*.79-curved*.44;
    g.beginPath();g.moveTo(x-w*.37,y);
    g.bezierCurveTo(c-w*.69,cy,knee-w*.29,ky,tip,y-h);
    g.bezierCurveTo(knee+w*.39,ky+1.5,c+w*.52,cy+2.7,x+w*.42,y);
    g.fillStyle=col;g.fill();
    if(w>2.42){
      g.beginPath();g.moveTo(x-w*.16,y);
      g.bezierCurveTo(c-w*.35,cy,knee-w*.16,ky,tip,y-h);
      g.bezierCurveTo(knee-w*.29,ky,c-w*.69,cy,x-w*.37,y);
      g.fillStyle='rgba(20,37,11,.17)';g.fill();
      stroke(x-.11,y-1,tip-lean*.034,y-h*.96,.44,'rgba(215,228,167,.24)',c,cy);
    }
  }
  function grass(n,variation) {
    const broad=variation===2;
    const blades=[];
    for(let i=0;i<n;i++){
      const side=a(-1,1);
      const x=128+side*(broad?68:104);
      const f=a(0,1);
      let h=a(broad?45:28,broad?154:197)*(1-.24*side*side);
      if(f<.25)h*=.66;
      const w=a(broad?3.5:1.04,broad?9.94:3.98);
      const lean=side*a(19,52)+a(-54,46)+8;
      const y=a(249,260);
      const value=a(.61,1.10), tint=ink();
      blades.push([x,y,h,w,lean,a(0,broad?53:29),value,tint]);
    }
    // Back lit culms now rise out of a dark layer of long folded leaves.
    // Fine faded seed leaves add desaturated straw rather than flat yellow.
    blades.sort((a,b)=>a[1]-b[1]);
    for(const [x,y,h,w,lean,curve,v,tone] of blades){
      const dry=tone<.11,fresh=tone>.69;
      const grad=g.createLinearGradient(x,y,x+lean,y-h);
      grad.addColorStop(0,dry?rgb(61,62,38,v):rgb(40,56,28,v));
      grad.addColorStop(.31,dry?rgb(107,107,61,v):rgb(79,106,52,v));
      grad.addColorStop(.76,dry?rgb(153,144,82,v):fresh?rgb(130,159,68,v):rgb(142,158,73,v));
      grad.addColorStop(1,dry?rgb(182,170,102,v):fresh?rgb(158,183,94,v):rgb(177,190,103,v));
      blade(x,y,h,lean,w,grad,curve);
    }
    if(variation===1||variation===3){
      const flowers=variation===3;
      for(let i=0;i<(flowers?7:13);i++){
        const sx=a(29,220), sy=a(246,260), ex=clamp(sx+a(-57,58),17,236);
        const ey=a(12,134), bent=(sx+ex)/2+a(-15,15);
        stroke(sx,sy,ex,ey,a(.9,1.93),rgb(126,148,72,a(.68,1.12)),bent,139);
        for(let l=0;l<4;l++){
          const t=a(.22,.74);
          const s=l%2?-1:1;
          const bx=mix(mix(sx,bent,t),mix(bent,ex,t),t);
          const by=mix(mix(sy,139,t),mix(139,ey,t),t);
          leaf(bx,by,a(15,35),s*a(.66,1.12),green(a(.57,.98)),a(.13,.25));
        }
        if(flowers){
          const n=Math.floor(a(4,8));
          for(let l=0;l<n;l++){
            const angle=TAU*l/n;
            disk(ex+Math.cos(angle)*4.1,ey+Math.sin(angle)*3.2,
              a(3.2,5.1),rgb(247,243,216,a(.84,1.12)),.48,angle);
          }
          disk(ex,ey,2.66,rgb(212,159,57));
          disk(ex-.62,ey-.43,1.43,rgb(235,202,79));
        }else{
          // Panicle mouths branch in small irregularly spaced groups.
          // Their fine awns don't add a second, painted halo to the seed.
          const wisps=a(9,18);
          for(let l=0;l<wisps;l++){
            const f=l/wisps,s=l%2?1:-1;
            const dx=s*a(.55,5.6)*Math.sin(.36+f*2.52),dy=l*a(1.34,1.72);
            const grain=rgb(204,188,128,a(.68,1.09));
            stroke(ex,ey+dy+1.6,ex+dx,ey+dy-3,.51,grain);
            disk(ex+dx,ey+dy-2.5,a(.78,1.43),grain,a(1.61,2.38),-.21*dx);
            stroke(ex+dx,ey+dy-2,ex+dx*1.53,ey+dy-ink()*5-3,.37,'rgba(232,221,174,.69)');
          }
        }
      }
    }
  }
  function canopy(kind){
    const bush=kind===6;
    const broad=kind===5;
    const count=bush?15:19;
    const base=pick([dark,(v)=>rgb(106,126,69,v),(v)=>rgb(79,106,58,v)]);
    const branchColor=(v)=>rgb(80,77,51,v);
    for(let i=0;i<count;i++){
      const f=(i+.45)/count;
      const phi=f*TAU;
      const r=a(.62,1);
      const ex=128+Math.cos(phi)*100*r,ey=126+Math.sin(phi)*87*r;
      const sx=128+Math.cos(phi)*a(0,51),sy=bush?a(205,257):a(105,165);
      if(bush)stroke(128+(ink()-.5)*47,258,sx,sy,1.73,branchColor(.67));
      const cx=(sx+ex)*.5+a(-13,13),cy=(sy+ey)*.5+a(-11,11);
      stroke(sx,sy,ex,ey,a(1.4,2.2),branchColor(a(.63,1.05)),cx,cy);
      const n=bush?12:broad?15:20;
      for(let k=0;k<n;k++){
        const t=k/n;
        const x=mix(mix(sx,cx,t),mix(cx,ex,t),t);
        const y=mix(mix(sy,cy,t),mix(cy,ey,t),t);
        const sign=k%2?-1:1;
        const direction=Math.atan2(ex-sx,sy-ey)+sign*a(.21,1.33);
        const sz=a(bush?14:8,bush?36:(broad?32:22));
        const v=a(.51,1.12)*(.81+.29*t);
        leaf(x,y,sz,direction,base(v),a(.35,.76));
        if(t>.42&&rand()<.72)leaf(x,y,a(10,26),direction+sign*a(.15,.55),base(a(.91,1.34)),a(.22,.61));
      }
    }
    for(let j=0;j<(bush?51:130);j++){
      const theta=rand()*TAU,r=Math.sqrt(rand())*(bush?99:85);
      const x=128+Math.cos(theta)*r,y=126+Math.sin(theta)*r*.9;
      leaf(x,y,a(9,24),a(-2.8,2.8),base(a(.68,1.42)),a(.39,.73));
    }
  }
  function tendril(sx,sy,len,width,count,paintIvy=true){
    const a0=a(0,TAU), bow=a(-18,18);
    const xy=t=>[sx+Math.sin(7*t+a0)*width*1.5+bow*t,sy+t*len];
    let last=xy(0);
    for(let k=1;k<=count;k++){
      const t=k/count, axis=xy(t);
      const [x,y]=axis;
      stroke(...last,x,y,width*(1.15-t*.6),stem(.64+t*.26));
      const size=width*a(5,11)*(1.12-t*.43)*(k===count?.84:1);
      const side=k%2===0?1:-1;
      const angle=Math.PI+side*(k===count?a(.09,.47):a(.51,1.72));
      const tone=a(.69,1.24);
      const leafX=x+Math.sin(angle)*size*.36;
      const leafY=y-Math.cos(angle)*size*.36;
      // Young shoots leave the main vine in an arc. Turn the last petiole
      // down into its leaf, rather than ending the strand in a right angle.
      stroke(x,y,leafX,leafY,width*.41,stem(.82),mix(x,leafX,.68),y+size*(k===count?.15:-.13));
      if(paintIvy)ivyLeaf(leafX,leafY,size,angle,dark(tone));
      else leaf(leafX,leafY,size*1.52,angle,dark(tone),.5);
      last=axis;
    }
  }
  function ivyMat(){
    // One dense whorl and several reaching tips grow from a short twig.
    // The asymmetric footprint leaves masonry visible through the gaps.
    const stems=[[119,3,111,2.35],[133,13,170,2.0],[159,30,198,2.35],
      [89,25,156,2.64],[65,31,112,1.72],[195,80,141,1.71]];
    for(const [x,y,h,w] of stems)
      tendril(x+a(-9,9),y+a(-8,12),h,w,Math.floor(a(8,15)));
    for(let i=0;i<57;i++){
      const t=rand()*TAU,r=Math.sqrt(rand());
      const x=127+Math.cos(t)*r*(93+16*Math.sin(3*t));
      const y=114+Math.sin(t)*r*92;
      const leafSize=a(14,32)*(1-.22*r);
      if(x>23&&x<236&&y>5&&y<226){
        const shade=a(.63,1.35);
        const tint=ink()<.19?rgb(113,131,61,shade):dark(shade);
        ivyLeaf(x,y,leafSize,Math.PI+a(-1.36,1.36),tint);
      }
    }
  }
  function fern(){
    const col=(s,h=0)=>rgb(81+29*h,129+13*h,64+4*h,s);
    for(let i=0;i<9;i++){
      const rot=(i-4)*.317+a(-.214,.196);
      const len=a(124,205)*(1-.24*Math.abs(rot)),side=Math.sin(rot);
      const ex=128+side*len*.87, ey=245-Math.cos(rot)*len+a(-5,17);
      const cx=128+side*len*.28,cy=245-len*.85;
      stroke(128,248,ex,ey,a(1.3,2.3),col(.75,.35),cx,cy);
      const v=a(.64,1.37), pigment=ink();
      for(let j=1;j<16;j++){
        const t=j/16;
        const x=mix(mix(128,cx,t),mix(cx,ex,t),t);
        const y=mix(mix(248,cy,t),mix(cy,ey,t),t);
        const dir=Math.atan2(mix(cx-128,ex-cx,t),mix(248-cy,cy-ey,t));
        const h=(.46+.76*Math.sin(t*Math.PI))*(1-t*.76)*a(16,39);
        for(const s of [-1,1]){
          const leafAngle=dir+s*a(.7,1.47);
          leaf(x,y,h*a(.81,1.19),leafAngle,col(v*a(.80,1.17),pigment),a(.19,.34),h>16);
        }
      }
      leaf(ex,ey,len*.079,rot,col(1.02,pigment),.26,true);
    }
  }
  function moss(){
    // Break the contact silhouette of a clump; no rectangular texture edge.
    for(let i=0;i<830;i++){
      const t=rand()*TAU,r=Math.sqrt(rand())*(104+10*Math.sin(t*7)+4*Math.cos(t*11));
      const x=128+Math.cos(t)*r, y=128+Math.sin(t)*r*.92;
      const c=rgb(73,98,51,a(.49,1.28));
      disk(x,y,a(2.6,11.8),c,a(.44,1.01),rand()*6.28);
    }
    for(let i=0;i<1360;i++){
      const t=rand()*TAU,r=Math.sqrt(rand())*117;
      const x=128+Math.cos(t)*r,y=128+Math.sin(t)*r;
      disk(x,y,a(.64,2.43),rgb(106,129,72,a(.58,1.28)),.57,t);
    }
  }
  function nettles(){
    for(let i=0;i<14;i++){
      const x0=a(74,180),y0=a(237,256),x1=a(29,229),y1=a(22,167);
      stroke(x0,y0,x1,y1,a(1.25,3),dark(.86));
      for(let j=0;j<8;j++){
        const t=j/8, x=mix(x0,x1,t),y=mix(y0,y1,t);
        for(const sign of [-1,1])leaf(x,y,a(18,42)*(1.26-.6*t),sign*a(.46,1.59),dark(a(.72,1.51)),a(.43,.64));
      }
      leaf(x1,y1,a(13,25),a(-.33,.33),green(a(.65,1.02)),.46);
    }
  }
  function reeds(){
    grass(52,0);
    for(let i=0;i<7;i++){
      const x=a(43,211),ex=x+a(-39,51),ey=a(12,103),h=a(20,38),w=a(4.1,6.6);
      const lean=(x-ex)*.14;
      stroke(x,249,ex,ey,a(1.09,2.04),green(.71),x,a(77,172));
      stroke(ex,ey+2,ex-lean*.35,ey-8,a(.68,1.04),stem(.79));
      const shade=a(.68,1.14);
      stroke(ex+lean*.13,ey+3,ex+lean,ey+h,w,rgb(89,61,37,shade));
      for(let j=0;j<68;j++){
        const t=ink(),dx=(ink()-.56)*w*.73;
        const light=shade*(.8+.31*ink())*(1.-dx/w*.37);
        disk(ex+lean*t+dx,ey+2+h*t,a(.28,1.03),rgb(124,94,58,light),a(.62,1.4),ink()*TAU);
      }
    }
  }
  function willow(){
    const branchPaint=(v)=>rgb(106,102,71,v);
    // Silver underside on slender leaves; long wisps taper independently.
    const arms=[
      [94,4,226,-20,1.95],[132,9,184,-9,2.09],[151,16,226,28,2.41],
      [194,18,162,20,1.61],[46,17,172,-12,1.4],[107,45,144,-43,1.72]
    ];
    for(const [x0,y0,len,curve,width] of arms){
      let x=x0,y=y0;
      const phase=a(0,TAU),lum=a(.66,1.13),count=Math.round(a(15,26));
      const {PI}=Math;
      for(let j=1;j<=count;j++){
        const s=j/count;
        const xx=x0+curve*s**1.49+(3.8+1.6*s)*Math.sin(phase+s*6.4);
        const yy=y0+len*s;
        stroke(x,y,xx,yy,width*(1-.79*s),branchPaint(lum*(.73+.24*s)));
        const side=j%2===0?1:-1;
        const dir=PI+side*a(.28,1.38)+curve*.007;
        const leafSize=a(12,40)*(1-.66*s);
        const tipX=xx+Math.sin(dir)*leafSize*.28,tipY=yy-Math.cos(dir)*leafSize*.28;
        stroke(xx,yy,tipX,tipY,a(.37,.72),branchPaint(lum));
        const silk=ink()<.22;
        const value=lum*a(.76,1.23)*(1+.11*s);
        leaf(tipX,tipY,leafSize,dir,silk?rgb(146,164,119,value):rgb(95,133,67,value),a(.18,.32),j%3===0);
        x=xx;y=yy;
      }
    }
  }
  const tiles=[
    ()=>grass(158,0),()=>grass(70,1),()=>grass(63,2),()=>grass(36,3),
    ()=>canopy(4),()=>canopy(5),()=>canopy(6),
    ()=>{for(let i=0;i<12;i++)tendril(a(20,235),-2,a(81,226),a(1.61,2.52),Math.floor(a(8,21)),false);},
    ()=>ivyLeaf(128,216,190,-.019,dark(1.12)),
    ivyMat,
    ()=>{tendril(119,-9,224,3.8,16);tendril(141,-7,173,2.4,13);},
    fern,moss,nettles,reeds,willow
  ];
  const span=size*.25;
  tiles.forEach((draw,i)=>{
    g.save(); g.translate((i%4)*span,Math.floor(i/4)*span);
    g.scale(span/256,span/256);
    g.beginPath();g.rect(1.5,1.5,253,253);g.clip();
    g.lineCap='round';g.lineJoin='round';
    draw();
    g.restore();
  });
}

function configure(texture,T,renderer) {
  texture.name='Атлас растительности';
  texture.colorSpace=T.SRGBColorSpace;
  texture.minFilter=T.LinearMipMapLinearFilter;
  texture.magFilter=T.LinearFilter;
  texture.generateMipmaps=true;
  texture.anisotropy=Math.min(4,renderer?.capabilities?.getMaxAnisotropy?.()||1);
  return texture;
}

// If the browser also refuses to allocate a 2D context, an opaque pixel
// would close off the park with green rectangles. Rasterize small masks
// directly into RGBA memory. No extra download, no intermediate canvas.
let emergency;
function backupAtlas(T){
  const n=256;
  if(!emergency){
    const rgba=new Uint8Array(4*n*n), r=random(0xd035);
    for(let tile=0;tile<16;tile++){
      const left=(tile&3)*64,bottom=(3-(tile>>2))*64;
      const grass=tile<4||tile===14;
      const ink=grass?[161,178,89]:tile===5||tile===9?[85,111,59]:[111,139,62];
      function dot(x,y,value=1,radius=0,color=ink){
        const u=Math.round(x),v=Math.round(y);
        for(let j=v-radius;j<=v+radius;j++)for(let i=u-radius;i<=u+radius;i++){
          if(i<1||i>62||j<1||j>62||(u-i)**2+(v-j)**2>radius*radius)continue;
          const p=((bottom+j)*n+left+i)*4;
          rgba[p]=color[0]*value;rgba[p+1]=color[1]*value;rgba[p+2]=color[2]*value;rgba[p+3]=255;
        }
      }
      if(grass||tile===11||tile===13){
        const count=grass?42:14;
        for(let k=0;k<count;k++){
          const side=r()*2-1, h=Math.floor((27+35*r())*(1-.45*side*side));
          const a=32+side*(grass?19:7), b=(grass?11:21)*side+13*r()-6, tone=.69+.52*r();
          let x=a;
          for(let j=1;j<=h;j++){
            x=a+b*(j/h)**1.39;
            dot(x,j,tone*(.55+.45*j/h),j<h*.45?1:0);
            if(!grass&&j%4===0)dot(x+(j%8?2:-2),j,tone,2);
          }
          if(tile===3&&k%3===0)dot(x,h,1,1,[238,221,158]);
        }
      }else if(tile===7||tile===10||tile===15){
        for(let k=0;k<(tile===7?8:tile===15?5:2);k++){
          const x=tile===7?5+7*k:tile===15?8+11*k:21+19*k, len=32+29*r();
          for(let j=1;j<len;j++){
            const mid=x+Math.sin(k+j*.22)*2;
            dot(mid,63-j,.73);
            if(j%4===2){
              const side=j%8===2?1:-1,tone=.7+.45*r();
              dot(mid+2*side,63-j,tone,tile===15?1:2);
              if(tile===15){dot(mid+3*side,62-j,tone);dot(mid+4*side,60-j,tone);}
            }
          }
        }
      }else if(tile===8){
        for(let j=7;j<58;j++){
          const span=28*(1-(j/58)**1.32)*(.88+.21*Math.cos(j*.22));
          for(let i=32-span;i<32+span;i++)dot(i,j,i<32?.72:1);
        }
      }else{
        for(let k=0;k<470;k++){
          const angle=r()*TAU,radius=29*Math.sqrt(r());
          const x=32+radius*Math.cos(angle),y=32+radius*Math.sin(angle);
          dot(x,y,.49+.62*r()+.23*y/64,r()<.52?1:2);
        }
      }
    }
    emergency=rgba;
  }
  const tex=new T.DataTexture(emergency,n,n,T.RGBAFormat);
  tex.needsUpdate=true;
  return tex;
}

export function paintFoliage(T, renderer, q) {
  // 384 pixels per card on desktop. 256 for constrained mobile contexts.
  const limit=renderer?.capabilities?.maxTextureSize || 2048;
  const size=Math.min(limit,q==='low'?1024:1536);
  try{
    const canvas=typeof document!=='undefined'?document.createElement('canvas'):null;
    if(canvas)canvas.width=canvas.height=size;
    const g=canvas?.getContext('2d',{alpha:true});
    if(g&&typeof g.bezierCurveTo==='function'){
      drawAtlas(g,size);
      return configure(new T.CanvasTexture(canvas),T,renderer);
    }
  }catch{/* Low-memory mobile tabs may decline the backing store. */}
  return configure(backupAtlas(T),T,renderer);
}

// Begin the local texture request with the sky, in parallel with the world.
// The same original painting can be recreated on a canvas if the image is
// unavailable or the device cannot decode WebP.
export function loadFoliage(ctx){
  const {THREE:T,renderer,loading,quality}=ctx;
  const limit=renderer?.capabilities?.maxTextureSize||2048;
  const small=quality==='low'||(ctx.mobile&&quality!=='high')||limit<1536;
  const recreate=()=>paintFoliage(T,renderer,small?'low':'high');
  if(!loading||limit<1024||typeof document==='undefined'||!T.TextureLoader)return recreate();
  const url=small?new URL('./canopy-compact.webp',import.meta.url):new URL('./canopy.webp',import.meta.url);
  return configure(requestPaint(ctx,url,recreate),T,renderer);
}

// Keep a single texture handle in scene materials, even across a loading
// deadline. Both the foliage and the bark use this recovery path.
export function requestPaint(ctx,url,recreate){
  let texture,failed=false,released=false,repainted=false;
  function release(){
    released=true;
    delete texture.userData.softwareFallback;
  }
  function recover(){
    if(released||repainted)return;
    if(!texture){failed=true;return;}
    if(texture.image?.width&&texture.image?.height)return;
    const rebuilt=recreate();
    texture.image=rebuilt.image;
    if(rebuilt.isDataTexture){texture.isDataTexture=true;texture.flipY=false;}
    texture.needsUpdate=true;
    repainted=true;
    rebuilt.dispose();
    ctx.invalidate?.();
  }
  function ready(loaded){
    if(released)return;
    loaded.removeEventListener('dispose',release);
    delete loaded.userData.softwareFallback;
    if(repainted){
      // A late response can differ in size from the generated placeholder.
      // Release immutable GL texture storage before re-uploading to the
      // same THREE.Texture, or texSubImage2D can exceed its old bounds.
      loaded.dispose();
      if(loaded.isDataTexture){delete loaded.isDataTexture;loaded.flipY=true;}
      loaded.needsUpdate=true;
      ctx.air?.refreshShadows?.();
    }
    ctx.invalidate?.();
  }
  try{
    texture=new ctx.THREE.TextureLoader(ctx.loading).load(url.href,ready,undefined,recover);
    if(!texture.image?.width||!texture.image?.height){
      texture.userData.softwareFallback=recover;
      texture.addEventListener('dispose',release);
      if(failed)recover();
    }
    return texture;
  }catch{return recreate();}
}
