import {random, clamp, TAU, mix} from './math.js';

// All plant silhouettes live in a single alpha-tested atlas. They are drawn
// from stems and leaves so the edges survive close inspection and look soft
// in the distance without sorting hundreds of transparent cards.
export const SPRITE = Object.freeze({
  meadow:0, tassel:1, sedge:2, daisies:3,
  lime:4, oak:5, bramble:6, fringe:7,
  ivyLeaf:8, ivyMat:9, vine:10, fern:11,
  moss:12, nettles:13, reeds:14, twig:15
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
    const t=x+lean;
    const c=x+lean*.24,cy=y-h*.64-curved;
    g.beginPath();g.moveTo(x-w*.5,y);
    g.quadraticCurveTo(c-w*.6,cy,t,y-h);
    g.quadraticCurveTo(c+w*.6,cy+1.6,x+w*.5,y);
    g.fillStyle=col;g.fill();
    if(w>2.65){
      stroke(x,y,t-lean*.071,y-h*.96,.56,'rgba(212,224,132,.36)',c,cy);
    }
  }
  function grass(n,variation) {
    const broad=variation===2;
    for(let i=0;i<n;i++){
      const side=a(-1,1), x=128+side*(broad?69:108);
      const h=a(broad?45:33,broad?169:199)*(1-.29*side*side);
      const w=a(broad?4.7:1.55,broad?11.8:4.7);
      const lean=side*a(22,57)+a(-48,43)+9;
      const y=a(253,259);
      const v=a(.62,1.12);
      const grad=g.createLinearGradient(x,y,x+lean,y-h);
      grad.addColorStop(0,rgb(48,64,26,v));
      grad.addColorStop(.28,rgb(98,118,53,v));
      grad.addColorStop(.75,rgb(160,177,71,v));
      grad.addColorStop(1,rgb(195,202,105,v));
      blade(x,y,h,lean,w,grad,broad?a(1,54):a(0,18));
    }
    if(variation===1||variation===3){
      const flowers=variation===3;
      for(let i=0;i<(flowers?7:13);i++){
        const sx=a(29,220), sy=256, ex=clamp(sx+a(-54,56),17,236);
        const ey=a(16,123), bent=(sx+ex)/2+a(-10,10);
        stroke(sx,sy,ex,ey,a(1,2.1),rgb(141,154,73,a(.69,1.18)),bent,137);
        for(let l=0;l<4;l++){
          const t=a(.22,.74);
          const s=l%2?-1:1;
          const bx=mix(mix(sx,bent,t),mix(bent,ex,t),t);
          const by=mix(mix(sy,137,t),mix(137,ey,t),t);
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
          for(let l=0;l<15;l++){
            const dx=(l%2?1:-1)*a(.2,4.2),dy=l*1.6;
            disk(ex+dx,ey+dy,a(.89,1.84),rgb(212,201,153,a(.73,1.13)),2.43,dx*.14);
            stroke(ex+dx,ey+dy,ex+dx*1.51,ey+dy-ink()*6,.47,'rgba(232,221,174,.87)');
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
    for(let i=0;i<8;i++){
      const x=a(29,226);
      tendril(x,1,a(85,231),a(1.99,2.8),Math.floor(a(10,18)));
    }
    for(let i=0;i<112;i++){
      const x=a(23,232), y=a(6,215);
      if(Math.abs(x-128)<109-(y*.19)){
        ivyLeaf(x,y,a(17,34),Math.PI+a(-1.28,1.27),dark(a(.64,1.34)));
      }
    }
  }
  function fern(){
    const col=(s)=>rgb(102,146,69,s);
    for(let i=0;i<9;i++){
      const rot=(i-4)*.295+a(-.208,.208);
      const len=a(124,205)*(1-.27*Math.abs(rot));
      const ex=128+Math.sin(rot)*len*.87, ey=245-Math.cos(rot)*len;
      const cx=128+Math.sin(rot)*len*.49,cy=245-len*.85;
      stroke(128,245,ex,ey,2.2,col(.8),cx,cy);
      const v=a(.65,1.4);
      for(let j=1;j<14;j++){
        const t=j/14;
        const x=mix(mix(128,cx,t),mix(cx,ex,t),t);
        const y=mix(mix(245,cy,t),mix(cy,ey,t),t);
        const dir=Math.atan2(mix(cx-128,ex-cx,t),mix(245-cy,cy-ey,t));
        const h=(1-t*.86)*a(19,41);
        for(const side of [-1,1])leaf(x,y,h,dir+side*a(.92,1.41),col(v*a(.89,1.14)),a(.19,.36));
      }
      leaf(ex,ey,len*.071,rot,col(1.02),.3);
    }
  }
  function moss(){
    // Break the contact silhouette of a clump; no rectangular texture edge.
    for(let i=0;i<830;i++){
      const t=rand()*TAU,r=Math.sqrt(rand())*(104+10*Math.sin(t*7)+4*Math.cos(t*11));
      const x=128+Math.cos(t)*r, y=128+Math.sin(t)*r*.92;
      const c=rgb(88,103,48,a(.53,1.29));
      disk(x,y,a(3.25,14.3),c,a(.44,1.01),rand()*6.28);
    }
    for(let i=0;i<1360;i++){
      const t=rand()*TAU,r=Math.sqrt(rand())*117;
      const x=128+Math.cos(t)*r,y=128+Math.sin(t)*r;
      disk(x,y,a(.72,2.55),rgb(129,137,68,a(.66,1.28)),.53,t);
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
    for(let i=0;i<9;i++){
      const x=a(41,210), ex=x+a(-36,51),ey=a(11,99);
      stroke(x,247,ex,ey,a(1.1,2.1),green(.74),x,a(77,172));
      stroke(ex,ey,ex+(x-ex)*.17,ey+a(21,45),a(4.5,7.2),rgb(101,68,34,a(.72,1.12)));
    }
  }
  function twig(){
    for(let i=0;i<11;i++){
      const dir=-1.24+2.48*i/10;
      const x=128,y=246,ex=x+Math.sin(dir)*a(84,122),ey=y-Math.cos(dir)*a(178,224);
      const cx=mix(x,ex,a(.2,.82)),cy=mix(y,ey,.53);
      stroke(x,y,ex,ey,a(1,4.3),stem(a(.43,.87)),cx,cy);
      for(let j=0;j<7;j++){
        const t=j/7;
        const xx=mix(mix(x,cx,t),mix(cx,ex,t),t);
        const yy=mix(mix(y,cy,t),mix(cy,ey,t),t);
        const len=a(11,54), theta=dir+(j%2?1:-1)*a(.28,1.16);
        const tx=xx+Math.sin(theta)*len,ty=yy-Math.cos(theta)*len;
        stroke(xx,yy,tx,ty,1.2,stem(.54));
        if(rand()<.43)leaf(tx,ty,a(9,18),theta,stem(a(.67,1.24)),.42);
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
    fern,moss,nettles,reeds,twig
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
      if(grass||tile===11||tile===13||tile===15){
        const count=grass?42:tile===15?6:14;
        for(let k=0;k<count;k++){
          const side=r()*2-1, h=Math.floor((27+35*r())*(1-.45*side*side));
          const a=32+side*(grass?19:7), b=(grass?11:21)*side+13*r()-6, tone=.69+.52*r();
          let x=a;
          for(let j=1;j<=h;j++){
            x=a+b*(j/h)**1.39;
            dot(x,j,tone*(.55+.45*j/h),j<h*.45&&tile!==15?1:0);
            if(!grass&&tile!==15&&j%4===0)dot(x+(j%8?2:-2),j,tone,2);
          }
          if(tile===3&&k%3===0)dot(x,h,1,1,[238,221,158]);
        }
      }else if(tile===7||tile===10){
        for(let k=0;k<(tile===7?8:2);k++){
          const x=tile===7?5+7*k:21+19*k, len=32+29*r();
          for(let j=1;j<len;j++){
            const mid=x+Math.sin(k+j*.22)*2;
            dot(mid,63-j,.73);
            if(j%4===2)dot(mid+(j%8===2?2:-2),63-j,.7+.45*r(),2);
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
