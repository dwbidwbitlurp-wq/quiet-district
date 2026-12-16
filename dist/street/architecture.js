/*
 * The old commercial quarter. Facades are assembled in a local coordinate
 * system: the street is always +Z, the roof is +Y and X runs along the wall.
 */
import {PI,TAU,rng,clamp,tint,lerpColor,tile,uvRect} from './forge.js';
const bronze=0x5d5547,glass=0x969da0,voidColor=0x181d1e;
const cream=0xc6bda8,cement=0xb6b0a2,iron=0x50524a,umber=0x7d6953;
const stones=[0xc9c3b4,0xcac1ab,0xbfb4a1,0xccc6b8];
const brickTints=[0xcbb8a4,0xd4bbb0,0xddd2bb,0xcac2ab];
const soot=[0x655f53,0x4c4941,0x70685a];

export function sign(b,index,x,y,z,w,h,color=0xddd9c9,caseColor=0x373c35) {
  if(caseColor)b.box('metal',caseColor,x,y,z-.029,w+.074,h+.074,.076,63);
  b.pane('sign',color,x,y,z+.014,w,h,tile(index));
}
function drip(b,r,x,y,z,w,h,green=false){
  b.pane('stain',green?0xb7b393:0xbda891,x,y-h*.5,z,w,h,tile(green?10:r.pick([6,6,6,13])));
}
function downpipe(b,x,h,z=.181,dia=.054) {
  b.tube('metal',0x686251,[x,.42,z],[x,h,z],dia,dia,7,true);
  b.tube('metal',0x776a51,[x,.45,z],[x,.26,z+.16],dia,dia,7,true);
  b.tube('metal',0x5d5949,[x,h,z],[x,h+.07,z-.18],dia,dia*1.35,7,true);
  for(let i=.68;i<h-.6;i+=2.67){
    b.tube('metal',0x444037,[x,i,z],[x,i+.081,z],dia+.014,dia+.014,7);
    b.box('metal',0x463d30,x,i+.04,z*.5,.192,.053,z);
  }
}
function conduit(b,x0,x1,y,z=.147) {
  b.tube('metal',0x5e5b50,[x0,y,z],[x1,y-.038,z],.024,.019,6);
  for(let x=x0;x<x1;x+=1.2)b.box('metal',0x544d42,x,y-.02,z*.526,.072,.126,z+.04,31);
}
function ribbonCable(b,a,c,n,sag,rad=.012,col=0x323532) {
  let prev=a;
  for(let k=1;k<=n;k++){
    const u=k/n;
    const point=[a[0]+u*(c[0]-a[0]),a[1]+u*(c[1]-a[1])-Math.sin(PI*u)*sag,a[2]+u*(c[2]-a[2])];
    b.tube('flat',col,prev,point,rad,rad,5,false);prev=point;
  }
}
// A window well has a shell edge, four angled returns and an independently
// glazed rebate. In the cut hotel wings the pane really is behind the wall;
// elsewhere a shallow built-up casing gives old solid shells the same detail.
const opening=.061;
function windowReveal(b,x,y,z,w,h,recess,kind) {
  const edges=[[x-w*.5-opening,y-h*.5-opening],[x+w*.5+opening,y-h*.5-opening],
    [x+w*.5+opening,y+h*.5+opening],[x-w*.5-opening,y+h*.5+opening]];
  const inset=recess?.033:.013;
  const outer=recess?z-.015:z+.083;
  const inner=recess?z-recess:z+.005;
  const a=edges.map(([X,Y])=>[X,Y,outer]);
  const c=edges.map(([X,Y])=>[X+(x>X?inset:-inset),Y+(y>Y?inset:-inset),inner]);
  const stone=kind===2?0xa9a08c:0xbdb6a4;
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    b.face('stone',stone,[a[i],a[j],c[j],c[i]],null,
      i===0?[.98,.93,.52,.56]:i===2?[.48,.46,.32,.32]:[.76,.81,.40,.44]);
  }
  return inner;
}
// Profile facing the player, with a bright shoulder and a darker return
// toward the glass. Two quads replace a six-sided box where the rear and
// ends disappear into adjoining rails.
function sashBar(b,m,col,x,y,z,w,h,vertical=false) {
  const l=x-w*.5,r=x+w*.5,a=y-h*.5,c=y+h*.5;
  if(vertical) {
    b.face(m,col,[[l,a,z],[x,a,z+.024],[x,c,z+.024],[l,c,z]],null,1.10);
    b.face(m,col,[[x,a,z+.024],[r,a,z],[r,c,z],[x,c,z+.024]],null,.77);
  } else {
    b.face(m,col,[[l,a,z],[r,a,z],[r,y,z+.024],[l,y,z+.024]],null,.74);
    b.face(m,col,[[l,y,z+.024],[r,y,z+.024],[r,c,z],[l,c,z]],null,1.13);
  }
}
function windowGlass(b,r,x,y,z,w,h,index,broken,tintColor,depth) {
  const [ul,ur,,ut]=tile(index);
  const local=(u,v)=>[x+w*(u-.5),y+h*(v-.5),z];
  const uv=([u,v])=>[ul[0]+u*(ur[0]-ul[0]),ul[1]+v*(ut[1]-ul[1])];
  // Occluded room behind a break, not black paint on top of a pane.
  const col=tintColor;
  if(broken&&depth){
    const lower=r()<.64,lo=lower?0:.51,hi=lower?.51:1;
    const seam=lower?hi:lo;
    const intact=lower?[[0,hi],[1,hi],[1,1],[0,1]]:[[0,0],[1,0],[1,lo],[0,lo]];
    b.face('slum',col,intact.map(p=>local(...p)),intact.map(uv),
      lower?[.85,.94,1.25,1.17]:[.69,.75,.98,.90]);
    const q=.72-r(.0,.32),fracture=r(.13,.41),angle=lower?1:-1;
    const mirror=r()<.5,dist=hi-lo;
    // Leave genuine clearance between larger jagged pieces and the rubble
    // shadow behind. Scratch highlights are widest at the broken bottom.
    const frag=(p,boost)=>{
      if(mirror)p=p.map(([u,v])=>[1-u,v]);
      // The remaining shards must face outward even when mirrored or inverted.
      if(lower!==mirror)p=p.slice().reverse();
      b.face('slum',p.map((_,i)=>tint(col,i===2?1.14:.93)),p.map(q=>local(...q)),p.map(uv),boost);
    };
    frag([[0,seam],[q,seam],[.198,seam-angle*dist*fracture],[0,seam-angle*dist*.76]],.97);
    // Opposite shard at the far sill, with its own stained edge.
    frag([[1,seam-angle*dist],[.64,seam-angle*dist],[.89,seam-angle*dist*.615]],.78);
  }else{
    b.pane('slum',col,x,y,z,w,h,tile(index),[.78,.71,1.12,1.174]);
  }
}
function lostWindow(b,r,x,y,z,w,h,style=0,broken=false,recess=0) {
  const edge=r.pick([0x6f6552,0x83745d,0x6b655a,0x6c6661]);
  const frame=style===2?0x797264:style===1?0xaaa593:0x958975;
  const transom=style===2?.117:.094;
  const [wx,wy,wz]=b.point(x,y,z),local=rng((wx*74829^wy*96383^wz*126031)|0);
  let index=broken?r.pick([7,11,12,13,14,15]):r.pick([0,1,2,4,5,6,8,9,10]);
  const glassColor=tint(0xd0d2c8,r(.73,1.12));
  if(!recess)b.pane('flat',0x353732,x,y,z,w+.14,h+.14);
  const rebate=windowReveal(b,x,y,z,w,h,recess,style);
  const deepBreak=broken&&recess&&local()<.81;
  const paneColor=recess?tint(glassColor,local(.826,1.076)):glassColor;
  if(recess) {
    // The recess stays dark through glazing kisses and corners, instead of
    // opening an accidental light leak into the inaccessible bulk shell.
    b.pane('flat',0x222522,x,y,rebate-.006,w+.092,h+.092);
    if(!broken||deepBreak)index=3;
  }
  windowGlass(b,local,x,y,rebate+.014,w,h,index,broken,paneColor,deepBreak);
  // Worn stone sill with an outward pitch, chamfer, and darker drip edge.
  const l=x-w*.5-.141,R=x+w*.5+.145,Y=y-h*.5-.028;
  const pivot=local(-.009,.008),Z=z+.188;
  const sill=r.pick(stones);
  b.face('stone',sill,[[l,Y-.04,Z],[R,Y-.036,Z],[R,Y+.008,Z-.018],[l,Y+.01,Z-.018]],
    null,[.69,.73,.96,.93]);
  b.face('stone',sill,[[l,Y+.01,Z-.018],[R,Y+.008,Z-.018],[R,Y+.034,z-.028],[l,Y+.034+pivot,z-.028]],
    null,[1.09,1.12,.84,.83]);
  b.face('stone',sill,[[R,Y-.04,Z],[l,Y-.04,Z],[l,Y-.076,z],[R,Y-.076,z]],null,.53);
  b.face('stone',sill,[[l,Y-.076,z],[l,Y+.034+pivot,z-.028],[l,Y+.01,Z-.018],[l,Y-.04,Z]],null,.67);
  b.face('stone',sill,[[R,Y-.04,Z],[R,Y+.008,Z-.018],[R,Y+.034,z-.028],[R,Y-.076,z]],null,.81);
  if(style!==3) {
    b.box('stone',tint(frame,1.26),x,y+h*.5+.103,z+.071,w+.254,.153,.151,61);
    for(const s of [-1,1]) {
      const px=x+s*(w*.5+.084);
      b.box('stone',frame,px,y,z+.029,transom,h+.127,.106,13);
    }
  }
  if(style===2||recess) {
    const m=style===2?'metal':'timber',col=style===2?0x4c463a:0x645d4e;
    if(!deepBreak||local()<.64)sashBar(b,m,col,x+.009*local.sign(),y,rebate+.031,.044,h,true);
    sashBar(b,m,edge,x,y-.02,rebate+.031,w,.064);
  }
  if(broken&&r()<.32&&style!==3) {
    b.at(x,y+.13,z+.139,0,()=>{
      b.box('timber',0x83684f,0,0,0,w*1.17,.179,.062,61);
      for(const s of [-1,1])b.box('flat',0x443d32,s*w*.42,0,.037,.029,.028,.012,1);
    },0,r(-.37,.32));
  }
  if(r()<.48)drip(b,r,x+r(-.23,.25),y-h*.5-.04,z+.018,w*r(.39,1.27),r(.71,2.38),r()<.13);
}
function grill(b,x,y,z,w,h,ironColor=iron) {
  b.pane('flat',0x20211f,x,y,z,w+.045,h+.045);
  for(let k=0;k<8;k++) {
    const yy=y-h*.5+(k+.5)*h/8;
    b.box('metal',ironColor,x,yy,z+.022,w,h*.071,.058,17);
  }
  for(const s of [-1,1])b.box('metal',ironColor,x+s*w*.5,y,z+.018,.034,h+.034,.061,13);
}
function rollDoor(b,r,x,w,h,z=.046,detail=true,c=0x6c6d62) {
  b.pane('flat',0x21221e,x,h*.5,z,w+.071,h+.06);
  const stripes=detail?Math.ceil(h/.117):10;
  const sag=r(.051,.239);
  const sh=(h-sag)/stripes;
  for(let k=0;k<stripes;k++) {
    const shade=tint(c,r(.92,1.11));
    const y=sag+(k+.5)*sh;
    b.pane('metal',shade,x,y,z+.016,w,sh*.886);
    if(k%2===0&&detail)b.box('metal',tint(shade,.66),x,y-.041,z+.024,w,.021,.036,17);
  }
  for(const s of [-1,1]){
    b.box('metal',0x4c493f,x+s*(w*.5+.052),h*.5,z+.044,.127,h,.172,29);
  }
  b.box('metal',0x706958,x,h+.126,z+.086,w+.34,.256,.234,61);
  b.box('metal',0x363933,x,sag,z+.041,w,.088,.103,29);
  drip(b,r,x+w*.35,h-.01,z+.049,.71,h*r(.44,.94));
  if(detail){
    b.pane('marks',0xc7c3a9,x-w*.23,1.51,z+.043,.372,.433,tile(0));
    b.pane('ribbon',0xbcaa7b,x-.17,.362,z+.055,w*.53,.69,tile(5));
  }
}
function shop(b,r,x,w,h,index,door=false) {
  b.pane('flat',0x373a35,x,h*.5,.067,w,h);
  const n=door?2:Math.round(w/1.26);
  const edge=door?.095:.148;
  const d=(w-.14)/n;
  for(let j=0;j<n;j++){
    let xi=x-w*.5+.07+(j+.5)*d;
    const sy=door?.26:.66,top=h-.33;
    b.pane('slum',r.pick([0x889088,0xb6ad9a,0xc4c9bd]),xi,(sy+top)*.5,.075,d-.069,top-sy,tile(r.pick([7,10,11,12,13,14,15])));
    b.box('metal',0x6b6352,xi-d*.5,h*.5,.096,.082,h-.014,.153,13);
    b.box('metal',0x4e5148,xi,sy*.5,.116,d-.081,sy,.083,17);
    b.box('metal',0x706b59,xi,top+.138,.089,d-.075,.225,.112,49);
    if(door){
      b.box('metal',0x989786,xi+(j?-.352:.352),1.142,.214,.042,.381,.081);
    }else if(j===0){
      const angle=r(-.063,.122);
      if(index!==null)b.at(xi+.17,1.34,.126,0,()=>sign(b,index||9,0,0,0,.54,.67,0xbbb2a1,null),0,angle);
    }
  }
  b.box('stone',0x8c8672,x,h+.052,.123,w+.13,.167,.234,61);
  b.box('flat',0x352e27,x,.092,.057,w,.17,.113,17);
}
function ladder(b,x,low,high,depth=.194,w=.53) {
  for(const s of [-1,1])b.box('metal',0x544e42,x+s*w*.5,(low+high)*.5,depth,.041,high-low,.055,13);
  for(let y=low+.06;y<high-.06;y+=.32)b.box('metal',0x76644b,x,y,depth,w,.031,.045,49);
  for(let y=low+.19;y<high-.26;y+=1.94)
    for(const s of [-1,1])b.box('metal',0x4d483e,x+s*w*.5,y,depth*.5,.034,.054,depth,29);
}
function crown(b,w,h,depth=0){
  b.box('stone',0x827b6e,0,h-.32,depth+.079,w+.139,.081,.162,61);
  b.box('stone',0xbfb6a3,0,h-.177,depth+.107,w+.188,.162,.245,61);
  b.box('stone',0x716956,0,h-.045,depth+.144,w+.273,.106,.336,61);
  b.box('stone',0x9b9586,0,h+.155,depth+.044,w+.034,.324,.178,63);
  b.box('stone',0xc1bba8,0,h+.356,depth+.081,w+.193,.079,.32,63);
}
function ivyPrograms(b,r,span,h,z=.184,count=3){
  for(let j=0;j<count;j++){
    const x=r(-span*.46,span*.46),y=h-r(.09,h*.35),height=y*r(.38,1.0),w=r(.84,2.67);
    b.ivy(x,y,z,w,height,0,1,r(.77,1.26));
    drip(b,r,x,y,z*.4,w*.91,height*1.11,true);
  }
}
// Alternating header/stretcher blocks carry the chamfer around the
// corner. Retain the joint as a narrow recess instead of outlining stone
// with black paint. The rear sits inside the original building envelope.
function quoinStack(b,r,x,low,high,z,side=1,wide=.53) {
  const count=Math.floor((high-low)/.324),height=(high-low)/count;
  for(let i=0;i<count;i++){
    const end=i%2===0,span=wide*(end?1:.547)*r(.90,1.10);
    const y=low+(i+.5)*height;
    const c=r.pick([0xbdaf96,0xab9d86,0xc0b29d,0xcbbba1]);
    const d=end?.072:.061;
    b.box('stone',c,x+side*span*.48,y+r(-.008,.008),z+d*.242,span,height-.027,d,29);
  }
}
function wallAnchor(b,x,y,z,broken=false) {
  // A blacksmith's holdfast holds the end of the pipe or timber in place.
  // Outward depth remains inside the projecting lintel and its collision.
  const lay=0x594a40,outer=z+.04;
  b.box('metal',lay,x,y,z,.191,.116,.052,29);
  b.box('metal',0x88664f,x,y,outer,.092,.057,.091,13);
  for(const s of [-1,1]){
    if(broken&&s<0)continue;
    b.tube('metal',0x675749,[x+s*.070,y,outer-.023],[x+s*.075,y+.003,outer+.005],.017,.014,5,false);
  }
}
function facade(b,r,w,h,opts={}){
  const {start=3.48,rows=3,columns=4,base=0,style=0,broken=.31,ivy=2,graffiti=false,skin}=opts;
  const bay=w/columns,dy=(h-start-.38)/rows;
  const windowW=clamp(bay*.61,1.04,2.24),windowH=clamp(dy*.632,1.12,2.45);
  const stone=style===1?0xc1b9a9:style===2?0xada18d:0xa8a08c;
  // Irregular damp/shaded bands are in wall space and share one seamless
  // plaster texture across every aperture. No overlaid rectangles or shader
  // cost, and the same ageing reads through the software renderer.
  const field=(x,y)=> {
    const runoff=.5+.5*Math.sin(.63*x+.194*y+skin.seed)*Math.cos(.301*x-.27*y);
    const erosion=.44+.28*Math.sin(1.71*x-.147*y+skin.seed)+.22*Math.cos(.814*x+.71*y);
    const splash=Math.max(0,1-(y-skin.foot)/4.21);
    return .94+.18*runoff-.37*splash*(.4+erosion)-.11*erosion*(1-runoff);
  };
  const makeWall=(l,r,bottom,top)=>{
    if(!skin||top-bottom<.001||r-l<.001)return;
    const q=[[l,bottom],[r,bottom],[r,top],[l,top]];
    b.face(skin.material,skin.color,q.map(([x,y])=>[x,y,base]),null,q.map(([x,y])=>field(x,y)));
  };
  for(let i=0;i<rows;i++){
    const yy=start+i*dy,cy=yy+dy*.504;
    if(style===1||i%2===0){
      b.box('stone',stone,0,yy+.045,base+.058,w+.056,.148,.142,61);
      b.pane('flat',0x746e60,0,yy-.039,base+.018,w,.069);
    }
    const low=cy-windowH*.5-opening,high=cy+windowH*.5+opening;
    makeWall(-w*.5,w*.5,i===0?skin?.foot:yy,low);
    makeWall(-w*.5,w*.5,high,i===rows-1?skin?.cap:yy+dy);
    let at=-w*.5;
    for(let k=0;k<columns;k++){
      const xx=-w*.5+(k+.5)*bay;
      const left=xx-windowW*.5-opening,right=xx+windowW*.5+opening;
      if(r()<.084){
        // A later brick-up preserves the opening's original stone ledge.
        makeWall(at,right,low,high);
        b.pane('stone',tint(stone,.91),xx,cy-.003,base+.017,windowW,windowH);
        drip(b,r,xx,yy+dy*.74,base+.022,windowW*.41,windowH*.9);
      }else {
        makeWall(at,left,low,high);
        lostWindow(b,r,xx,cy,base+.015,windowW,windowH,style,r()<broken,skin?.depth);
      }
      at=right;
    }
    makeWall(at,w*.5,low,high);
  }
  if(style===1){
    for(let i=0;i<=columns;i++){
      const xx=-w*.5+i*bay;
      if(i%2!==0&&i!==columns)continue;
      b.box('stone',0xc9c1b0,xx,(h+start)*.5,base+.075,.259,h-start,.173,13);
      b.box('stone',0x9e9584,xx,start+.269,base+.101,.374,.39,.188,29);
    }
  }
  crown(b,w,h,base);
  if(ivy)ivyPrograms(b,r,w,h,base+.214,ivy);
  if(graffiti)sign(b,3,.6,start+1.12,.181,w*.68,1.75,0xc7b99e,null);
}
function waterTower(b,x,y,z,radius=1.13,h=2.83){
  b.at(x,y,z,.31,()=>{
    const post=1.62,k=radius*.64;
    for(const a of [-1,1])for(const s of [-1,1]){
      b.box('metal',0x463e33,s*k,post*.5,a*k,.102,post,.104);
      b.beam('metal',0x63533e,[s*k,.17,a*k],[-s*k,post-.17,a*k],.053,.054);
    }
    b.box('metal',0x534b3e,0,post,0,radius*2,.184,radius*2);
    b.tube('timber',0x867869,[0,post,0],[0,post+h,0],radius,radius,18);
    for(let i=0;i<5;i++){
      const yy=post+(i+.25)*h/4.5;
      b.tube('metal',0x443e36,[0,yy,0],[0,yy+.053,0],radius+.032,radius+.032,18,false);
    }
    b.tube('metal',0x57534a,[0,post+h,0],[0,post+h+.61,0],radius+.23,.07,18,true);
    ladder(b,0,-.08,post+h+.25,radius+.126,.486);
  });
}
function airHandler(b,r,x,y,z,w=2.6,d=1.8,h=1.14) {
  b.box('metal',0x817e70,x,y+h*.5,z,w,h,d,31);
  b.box('metal',0x655d4d,x,y+h+.044,z,w+.111,.11,d+.1);
  grill(b,x,y+h*.48,z+d*.5+.014,w*.81,h*.72,0x695f50);
  b.tube('metal',0x675f53,[x+w*.37,y+h,z],[x+w*.37,y+h+.36,z],.149,.139,8);
}
function fallenEnd(b,r,x,y,z,w,levels,dy){
  // Broken open floors at the corner: real deep cavities behind jagged slabs.
  b.at(x,y,z,0,()=>{
    b.box('stone',0x4b4a43,0,levels*dy*.5,-3.017,w+.12,levels*dy,.164);
    b.box('stone',0x5d5a50,w*.5,levels*dy*.5,-1.57,.14,levels*dy,3.181);
    for(let i=0;i<=levels;i++){
      const y=i*dy;
      const fragments=8;
      const line=[];
      for(let k=0;k<=fragments;k++){
        line.push([-w*.5+w*k/fragments,y+r(-.13,.027),r(-1.59,.05)]);
      }
      for(let k=0;k<fragments;k++){
        const a=line[k],c=line[k+1],f=[a[0],y,-3],g=[c[0],y,-3];
        let aa=[a[0],a[1]-.256,a[2]],dd=[c[0],c[1]-.256,c[2]];
        b.face('stone',0x8b8068,[a,c,g,f]);
        b.face('stone',0x46423a,[aa,[f[0],y-.256,-3],[g[0],y-.256,-3],dd]);
        b.face('stone',r.pick(stones),[aa,dd,c,a]);
        if(r()<.51&&i){
          const q=[a[0]+r(-.31,.29),y-r(.49,1.09),a[2]+r(.09,.44)];
          b.beam('metal',0x74503a,a,q,.036,.034,false);
        }
      }
      if(i<levels){
        const x1=-w*.42+r(-.07,.15);
        b.box('stone',0x817868,x1,y+dy*.5,-.88,.27,dy,.31);
        b.beam('metal',0x564f42,[-w*.38,y,-1.16],[w*.31,y+dy,-1.81],.108,.145);
        for(let k=0;k<4;k++){
          b.at(r(-w*.35,w*.35),y+.21,r(-2.51,-1.92),r(-.8,.8),()=>{
            b.box('stone',r.pick(soot),0,0,0,r(.48,1.54),r(.31,.59),r(.33,1.1));
          },r(-.34,.28),r(-.3,.24));
        }
      }
    }
    b.ivy(-w*.35,levels*dy+.142,-.31,w*.62,dy*1.18,0,1,1.21);
  });
}
function mainEast(b,r){
  // The serviced side of Willow House, a half-collapsed stone hotel above a
  // dark row of garages. The damaged corner is cut out of the mass entirely.
  b.box('render',0xbcb9ac,20,2.13,7.92,24,4.36,13.87,31);
  // Remove just the street-facing faces of the two solid masses. The new
  // cut shells retain the same exterior envelope, but windows have depth.
  b.box('render',0xe1dfd1,20.45,10.38,4.75,22.58,12.25,7.5,23);
  b.box('render',0xd6d5ca,14.53,10.435,9.957,10.744,12.36,2.929,22);
  b.box('render',0xb9ac98,28.37,7.28,10.69,6.51,6.24,4.38,31);
  const skin={material:'render',depth:.282,foot:4.249,cap:16.618,seed:3.331,color:0xdfdbcb};
  b.at(14.53,0,11.4215,0,()=>facade(b,r,10.744,16.56,
    {start:4.34,rows:4,columns:4,style:1,broken:.43,ivy:4,
      skin:{...skin,foot:4.251,cap:16.621,seed:6.155,color:0xd9d3c4}}));
  b.at(9.158,0,6.211,-PI*.5,()=>facade(b,r,10.422,16.58,
    {start:4.34,rows:4,columns:4,style:1,ivy:3,skin}));
  b.at(20.37,0,.984,PI,()=>{
    facade(b,r,22.48,16.51,{start:4.38,rows:4,columns:8,style:1,ivy:3});
    shop(b,r,-7.12,5.1,3.21,9);
    rollDoor(b,r,-.99,4.11,3.29,.061,false,0x665b4c);
    shop(b,r,3.25,2.41,3.16,8,true);
    grill(b,7.16,2.28,.071,3.52,.68);
    conduit(b,-9.6,8.98,3.76);
    downpipe(b,1.56,16.54);
  });
  fallenEnd(b,r,22.53,4.309,11.48,5.106,4,3.045);
  b.at(28.32,0,12.887,0,()=>facade(b,r,6.49,10.43,{start:4.38,rows:2,columns:3,style:0,ivy:2}));
  b.at(7.986,0,7.93,-PI*.5,()=>{
    // Shaded loading bays at eye level.
    rollDoor(b,r,-3.77,3.49,3.31,.039,true,0x636858);
    shop(b,r,.744,3.14,3.14,8,true);
    rollDoor(b,r,4.58,3.16,3.33,.047,true,0x716650);
    sign(b,2,.014,3.768,.108,3.987,.8,0xd5cfbc);
    b.box('stone',0x716858,0,.293,.074,13.86,.572,.113,13);
    for(const x of [-6.73,-1.68,2.57,6.55]){
      b.box('stone',0xc8beac,x,1.91,.039,.461,3.94,.217,29);
      b.box('stone',0x897f6f,x,.319,.071,.614,.64,.299,29);
    }
    b.box('stone',0x9d927d,0,4.19,.114,14.03,.236,.34);
    downpipe(b,-6.49,4.29);
    // Let the leaves hug the shutter; this narrow sidewalk is a through route.
    b.ivy(4.44,4.44,.097,3.234,4.31,0,1,1.15);
  });
  b.at(19.5,0,14.875,0,()=>{
    const h=4.277;
    for(let k=0;k<8;k++){
      const x=-10.15+k*2.83;
      if(k%3===0)grill(b,x,2.41,.03,1.82,1.19);
      else lostWindow(b,r,x,2.35,.032,1.65,2.01,3,true);
    }
    crown(b,22.88,h);
    ivyPrograms(b,r,22.41,h,.21,8);
  });
  // Exposed rooftop silhouettes: tank, conduits, gravel parapet and water stains.
  airHandler(b,r,11.72,16.61,4.97,3.13,2.46,1.19);
  airHandler(b,r,22.07,16.63,3.11,2.74,2.08,.97);
  b.box('render',0xbcb7a5,26.64,17.63,4.61,5.23,2.21,4.02);
  // Overgrown ivy-draped retaining wall in the near right corner.
  b.box('stone',0xa09880,20.05,1.46,27.04,24.079,3.04,24.33,31);
  b.at(7.985,0,27.05,-PI*.5,()=>{
    // Where capstones have spalled, let the old wall shed rain at the break
    // rather than adding an identical weathering stamp at every joint.
    const wear={
      1:[[-1.19,.32],[-.968,.57],[-.711,.06],[.278,.08],[.814,.21],[1.19,.36]],
      2:[[-1.19,.86],[-.865,.68],[-.491,.15],[.318,.05],[.912,.77],[1.19,.53]],
      4:[[-1.19,.12],[-.744,.04],[-.519,.55],[-.168,.42],[.561,.12],[1.19,.68]]
    };
    function wornCap(x,colour,outline){
      const stones=outline.map(([u,chip])=>{
        const v=x+u;
        return {
          foot:[v,2.871+.059*chip*chip,.268-.106*chip],edge:[v,3.047-.062*chip,.285-.025*chip],
          lip:[v,3.107-.093*chip,.216-.095*chip],
          back:[v,3.109-.021*Math.max(0,chip-.35),-.149],bed:[v,2.871,-.149],
          shade:tint(colour,.836-.116*chip),fracture:tint(colour,.931+.138*chip),
          top:tint(colour,1.018-.088*chip),underside:tint(colour,.66+.155*chip)
        };
      });
      for(let j=1;j<stones.length;j++){
        const a=stones[j-1],d=stones[j];
        b.face('stone',[a.shade,d.shade,d.fracture,a.fracture],[a.foot,d.foot,d.edge,a.edge]);
        b.face('stone',[a.fracture,d.fracture,d.top,a.top],[a.edge,d.edge,d.lip,a.lip]);
        b.face('stone',[a.top,d.top,colour,colour],[a.lip,d.lip,d.back,a.back]);
        b.face('stone',[a.shade,d.shade,d.underside,a.underside],[a.bed,d.bed,d.foot,a.foot]);
      }
      const a=stones[0],d=stones.at(-1),end=p=>[p.foot,p.edge,p.lip,p.back,p.bed];
      b.face('stone',tint(colour,.89),end(a));
      b.face('stone',tint(colour,.89),end(d).reverse());
      b.face('stone',tint(colour,.81),[d.bed,a.bed,a.back,d.back]);
    }
    function wornFace(x,colour,outline){
      // Same underlying slab and UV projection; the wet return starts under
      // the most recessed part of its cap and dissipates down the face.
      const notch=outline.reduce((a,d)=>a[1]>d[1]?a:d)[0];
      const left=Math.max(-1.06,Math.min(.62,notch-.29));
      const right=Math.max(left+.22,Math.min(1.09,notch+.28));
      const [dark,damp,salt,dry]=[.806,.864,.954,1.036].map(f=>tint(colour,f));
      const bay=[[-1.1785,2.386,salt,damp],[left,2.044,colour,dark],
        [right,2.277,dry,damp],[1.1785,2.401,colour,salt]];
      const row=bay.map(([u,breakY,body,cap])=>[[[x+u,.0605,.1145],colour],
        [[x+u,breakY,.1145],body],[[x+u,2.8995,.1145],cap]]);
      b.box('stone',colour,x,1.48,.036,2.357,2.839,.157,28);
      for(let j=1;j<row.length;j++)for(let m=1;m<3;m++){
        const q=[row[j-1][m-1],row[j][m-1],row[j][m],row[j-1][m]];
        b.face('stone',q.map(v=>v[1]),q.map(v=>v[0]));
      }
    }
    for(let k=0;k<10;k++){
      const x=(k-4.5)*2.429;
      const panel=tint(0xbaad96,r(.81,1.09)),profile=wear[k];
      if(k===2)wornFace(x,panel,profile);
      else b.box('stone',panel,x,1.48,.036,2.357,2.839,.157,29);
      b.box('stone',0x83775f,x-1.189,1.49,.082,.141,3.13,.221,29);
      const cap=tint(0xbdb7a5,r(.82,1.1));
      if(profile)wornCap(x,cap,profile);
      else b.box('stone',cap,x,2.99,.068,2.38,.238,.434);
      drip(b,r,x,2.9,.127,r(.91,2.16),r(.94,2.77),r()<.4);
      if(k!==2)b.ivy(x,3.19,.289,r(1.59,2.64),r(.79,3.1),0,1,r(.97,1.28));
    }
    sign(b,8,1.24,1.51,.157,.77,.57,0xa79d89,null);
  });
}
function hotelWing(b,r) {
  // The hotel's former arrivals hall projects over the pavement. Its open
  // ground floor frames the chapel, while the top floors step into the sky.
  const top=14.137,low=5.617,left=3.491,right=9.182;
  const width=right-left,x=(right+left)*.5;
  b.box('render',0xeee9da,x,(top+low)*.5,2.518,width,top-low,3.035);
  b.box('stone',0xb7b2a1,x,low-.088,2.514,width+.061,.281,3.18);
  b.at(5.16,0,4.043,0,()=>{
    b.pane('render',0xfff6df,0,(top+low)*.5,-.001,3.325,top-low,null,[1.071,1.006,1.34,1.45]);
    facade(b,r,3.325,top,{start:low,rows:3,columns:2,style:1,broken:.19,ivy:0});
    b.box('stone',0xcecab9,0,11.44,.076,3.355,.216,.193,61);
    b.pane('stain',0x867b66,-.417,10.766,.054,2.029,3.66,tile(6));
    b.ivy(-1.37,11.68,.169,.603,3.648,0,1,.629);
  });
  b.at(x,0,.987,PI,()=>{
    facade(b,r,width,top,{start:low,rows:3,columns:3,style:1,broken:.29,ivy:0});
    b.ivy(-2.082,top+.248,.274,2.233,4.96,0,1,.87);
  });
  b.at(left-.013,0,2.519,-PI*.5,()=>{
    facade(b,r,3.056,top,{start:low,rows:3,columns:1,style:1,broken:.22,ivy:0});
    b.box('stone',0xb0a38b,-1.47,9.823,.078,.164,8.739,.19,13);
  });
  // One three-storey bay has lost its front wall. Dark floor voids and a
  // twisted service stair preserve its silhouette even on a narrow phone.
  fallenEnd(b,r,8.002,low,7.067,2.466,3,(top-low)/3);
  b.box('stone',0xd7cfba,6.851,9.824,4.218,.241,8.426,.392,31);
  for(const z of [1.681,3.718]){
    const px=6.253;
    b.box('stone',0x918a79,px,.328,z,.588,.657,.57,31);
    b.box('stone',0xb6b29f,px,2.904,z,.394,4.721,.436,31);
    b.box('stone',0x706957,px,4.993,z,.522,.434,.552);
    b.box('metal',0x4f4d43,x,low-.356,z,width+.152,.355,.28);
    b.box('metal',0x7b705a,x,low-.535,z,width+.226,.066,.379);
    for(const dir of [-1,1]){
      b.beam('metal',0x665b43,[px,3.914,z],[px+dir*1.751,5.183,z],.157,.183);
    }
    b.area(px,z,.555,.558,{source:'colonnade'});
    b.decal(0,px,.086,z,1.161,1.11);
  }
  b.box('metal',0x817963,5.993,5.249,5.083,.174,.339,3.573);
  b.beam('metal',0x6a6048,[6.235,3.842,3.707],[5.997,5.218,6.122],.204,.172);
  waterTower(b,6.102,top+.027,2.556,.921,1.763);
  b.box('metal',0x817c6c,8.381,14.772,1.702,1.065,1.278,1.064,31);
  b.box('metal',0x645e52,8.381,15.453,1.702,1.168,.104,1.182);
  // A low abandoned lift station receives the opposite end of the skywalk.
  b.at(-8.98,5.42,5.589,0,()=>{
    b.box('stone',0x908574,0,.207,0,2.398,.591,3.658);
    b.box('brick',0x998e7c,0,1.483,0,2.271,2.273,3.375,31);
    b.box('stone',0x7c786e,0,2.684,0,2.612,.236,3.592);
    b.box('metal',0x545349,0,3.072,0,1.517,.56,1.591);
    lostWindow(b,r,0,1.528,1.699,1.296,.99,2,true);
    b.at(1.147,0,0,PI*.5,()=>{
      b.pane('flat',0x2d312d,0,1.439,.004,1.479,2.045);
      b.box('metal',0x5d5547,.679,1.439,.044,.126,2.109,.147);
      b.ivy(1.163,2.75,.163,1.08,1.567,0,1,.98);
    });
  });
}

// The fire escape on Willow House spans the recess above the garage.
// Keep the ironwork high: the broken last flight hangs free above the walk.
function landing(b,y,bent,r){
  const rail=0x5d4938,paint=0x5c655c;
  b.at(0,y,0,0,()=>{
    b.box('metal',paint,0,-.038,.591,2.978,.113,1.019);
    b.box('metal',0x38383a,0,-.106,1.128,3.051,.174,.118);
    b.box('metal',0x817767,0,-.013,1.153,3.072,.053,.128);
    for(const s of [-1,1]){
      const x=s*1.472;
      b.box('metal',paint,x,-.095,.568,.097,.169,1.168);
      b.beam('metal',0x544538,[x,-.968,.061],[x,-.153,1.044],.113,.113,false);
      b.beam('metal',rail,[x,-.017,.161],[x,.848,.161],.059,.063);
    }
    const here=t=>[-1.463+2.926*t,bent?-.292*t**3:0,1.127+(bent?.399*t*t:0)];
    let prev=null;
    for(let i=0;i<10;i++){
      const v=i/9,a=here(v);
      const c=[a[0],.861+a[1]+r(-.029,.017),a[2]];
      if(i!==7||!bent)b.beam('metal',i%3?paint:rail,[a[0],-.06,1.127],c,.041,.046,false);
      if(prev){
        if(!bent||i!==7)b.beam('metal',0x756a5a,prev,c,.064,.067,false);
        const mid=a=>[a[0],a[1]*.476,a[2]*.533+.527];
        b.beam('metal',0x524a42,mid(prev),mid(c),.033,.036,false);
      }
      if(i===0||i===9)b.beam('metal',0x635846,[a[0],.849,.158],c,.058,.068);
      prev=c;
    }
  });
}
function escapeStair(b){
  const r=rng(677128);
  b.at(9.124,0,9.403,-PI*.5,()=>{
    const low=7.265,step=2.961;
    landing(b,low,false,r);
    landing(b,low+step,true,r);
    for(const z of [.331,.963]){
      b.beam('metal',0x584b3e,[-1.132,low,z],[1.206,low+step,z],.085,.102);
      b.beam('metal',0x635448,[-1.127,low+.881,z],[1.216,low+step+.867,z],.046,.043,false);
    }
    for(let i=0;i<10;i++){
      const x=-1.108+i*.245,y=low+.153+i*.296;
      b.box('metal',i%3?0x675c49:0x544a41,x,y,.631,.264,.063,.713,61);
      if(i%3===0)b.box('metal',0x574e43,x,y+.394,.966,.047,.8,.046,15);
    }
    b.at(-1.061,low-.088,1.187,.101,()=>{
      for(const side of [-1,1])b.box('metal',0x584a39,.257*side,-.947,0,.056,1.938,.046);
      for(let j=0;j<6;j++)b.box('metal',0x7f725a,0,-.164-j*.307,0,.485,.041,.054,51);
    },-.361,.182);
    // One curtain has pulled through a broken sash. Its folded hem droops
    // over the parapet and exposes the faded reverse, never a flat label.
    const cloth=[];
    for(let j=0;j<9;j++){
      const x=-.433+j*.101,wave=Math.sin(2.537*j);
      const z=1.167+.061*wave;
      cloth.push([[x,10.417,.588],[x+.014,11.109,z],[x+.063,10.696,z+.085],
        [x+.173,10.051+r(-.231,.176),z+.138]]);
    }
    for(let j=1;j<cloth.length;j++)for(let k=0;k<3;k++){
      const a=cloth[j-1],d=cloth[j],q=[a[k],d[k],d[k+1],a[k+1]];
      const col=tint(j%3?0xb77759:0xbb9271,r(.831,1.057));
      b.face('canvas',col,q);
      b.face('canvas',tint(col,.843),q.slice().reverse());
    }
    for(const z of [.721,1.067]){
      b.beam('metal',0x5c4d42,[-1.092,12.837,z],[1.311,13.288,z],.083,.089);
      b.beam('metal',0x655b49,[1.311,13.288,.085],[1.311,13.288,z],.087,.093);
    }
    b.beam('metal',0x746150,[-1.114,12.834,1.067],[-1.247,11.923,.087],.067,.073);
    b.beam('metal',0x795b44,[1.211,13.293,1.061],[1.428,11.845,.087],.067,.073);
    ribbonCable(b,[-1.071,12.878,.85],[.941,13.214,1.067],7,.923,.023);
  });
  // Exposed services seen between the two wings. These stop well above the
  // roof of the pedestrian bridge and don't introduce a new route.
  ribbonCable(b,[5.933,14.386,4.162],[9.219,14.87,8.489],12,.969,.036,0x574e3d);
  ribbonCable(b,[6.346,14.356,4.088],[8.156,10.988,8.262],9,1.221,.023);
  b.beam('metal',0x544337,[7.04,11.619,5.48],[9.051,8.995,7.435],.089,.118);
  b.beam('metal',0x635443,[7.021,5.613,5.444],[8.317,8.46,7.528],.146,.121);
}
function gallery(b,r) {
  // A glazed upper concourse once linked the hotel desk to the station.
  // Its corner turns away from Hill St.; see the thin edge of the truss
  // through the gap between the collapsed pane and the damaged main wing.
  const A=[-1.446,-.746],B=[3.617,3.749],C=[8.341,3.749],D=[8.341,-2.889],E=[-1.446,-2.889];
  const base=6.294,top=11.781;
  const hull=[A,B,C,D,E],H=top-base;
  const ring=y=>hull.map(([x,z])=>[x,y,z]);
  const heights=[7.711,10.368];
  b.face('stone',0x776d5d,ring(base).reverse());
  b.face('stone',0xb7af97,ring(top));
  for(let n=0;n<hull.length;n++){
    const [xa,za]=hull[n],[xb,zb]=hull[(n+1)%hull.length];
    const w=Math.hypot(xb-xa,zb-za),theta=-Math.atan2(zb-za,xb-xa);
    const num=[4,0,2,6,1][n];
    b.at((xa+xb)/2,0,(za+zb)/2,theta,()=>{
      b.pane('render',n===0?0xfff9ea:0xd9d3be,0,(base+top)/2,0,w,H,null,
        n===0?[1.173,1.145,1.386,1.543]:1);
      b.box('stone',0xb8ac94,0,base+.029,.062,w+.021,.226,.137,49);
      b.box('stone',0xe8dec8,0,top-.091,.081,w+.089,.197,.173,49);
      b.box('metal',0x979487,0,top+.018,.057,w+.143,.076,.298);
      if(!num)return;
      b.box('stone',0xcfc2a8,0,8.916,.061,w+.053,.144,.139,61);
      for(let i=0;i<num;i++){
        const d=w/num,x=(i+.5-num*.5)*d;
        b.box('stone',tint(0xe0d5bd,r(.88,1.094)),x-d*.5+.068,9.034,.037,.131,H-.303,.159,13);
        for(let j=0;j<2;j++){
          const y=heights[j];
          lostWindow(b,r,x,y,.012,Math.min(1.052,d*.634),j?1.38:1.647,3,(i*2+n+j)%7===2);
        }
      }
      if(n===0){
        b.ivy(-w*.423,top+.041,.172,1.182,1.843,0,1,.659);
        b.pane('stain',0x8e855a,1.676,10.068,.011,1.943,3.272,tile(10));
      }else if(n===3){
        b.ivy(.766,top+.04,.188,2.184,2.905,0,1,.874);
        b.ivy(-4.595,8.934,.177,1.169,2.711,0,1,.79);
      }
    });
  }
  for(const [a,f] of [[A,B],[D,E],[E,A],[B,C],[C,D]]){
    for(const dy of [0,.342])b.beam('metal',0x5b594b,[a[0],base-dy,a[1]],[f[0],base-dy,f[1]],.184,.113);
  }
  for(let i=1;i<8;i++){
    const x=A[0]+1.194*i;
    const z=A[1]+(B[1]-A[1])*Math.min(1,(x-A[0])/(B[0]-A[0]));
    b.box('metal',0x6a6457,x,6.113,(z+D[1])*.5,.135,.406,z-D[1]);
  }
  // Braced uprights keep the two cross-street pavements unobstructed.
  const px=4.036,pz=-2.561;
  b.box('stone',0x88816b,px,.235,pz,.648,.484,.644,31);
  b.box('metal',0x615e52,px,3.181,pz,.323,5.576,.303,31);
  for(const s of [-1,1]){
    b.box('metal',0x5c584d,px,3.164,pz+s*.168,.441,5.525,.052,31);
    b.at(px,0,pz,s>0?0:PI,()=>{
      b.box('metal',0x71624b,0,.616,.196,.474,.261,.046,29);
      for(const q of [-1,1])for(const y of [.544,.689]){
        b.tube('metal',0x918365,[q*.151,y,.214],[q*.151,y,.244],.024,.019,6);
      }
      if(s>0)b.pane('plate',0xe8dbc4,0,1.386,.197,.352,.167,tile(15));
      else b.pane('marks',0xc2b59b,0,1.042,.199,.282,.364,tile(0));
    });
  }
  for(const z of [-2.841,-1.842]){
    b.box('metal',0x514b40,2.126,6.136,z,6.982,.283,.112);
    b.box('metal',0x77705e,2.129,5.976,z,7.004,.088,.241);
    for(let i=0;i<5;i++){
      const x=-1.203+i*1.491;
      b.box('metal',0x5e5945,x,6.128,z,.092,.357,.237);
    }
  }
  b.box('metal',0x71664d,px,5.867,pz,.664,.229,.668);
  b.box('metal',0x625f51,px,5.92,-.664,.349,.241,4.729);
  b.beam('metal',0x5c5142,[px,3.793,pz],[.233,5.973,-1.876],.262,.232);
  b.beam('metal',0x4d483e,[px,3.791,pz],[-.572,5.973,-2.841],.224,.232);
  b.beam('metal',0x5c5142,[px,3.742,pz],[6.316,5.926,1.823],.204,.226);
  b.area(px,pz,.641,.64,{source:'colonnade'});
  b.decal(0,px,.032,pz,1.656,1.527);
  b.grass(px,.021,pz,1.084,1.278,.311,.931);
}
// The printer's shutters are still locked. A striped blind has lost one
// end of its return spring; rain has drawn the last few pleats downward.
function bindery(b){
  const r=rng(76910),a=-2.719,w=4.625,n=14;
  const span=s=>{
    const lip=2.866-.257*s**3+.014*Math.sin(s*9.24);
    const reach=1.365-.213*s**5;
    return [a+w*s,lip,reach];
  };
  b.box('metal',0x635749,a+w*.5,3.376,.223,w+.124,.132,.197);
  for(const s of [.013,.57,.99]){
    const [x,y,z]=span(s);
    b.box('metal',0x776451,x,2.994,.193,.092,.331,.091);
    b.beam('metal',0x6a5a46,[x,2.964,.212],[x,y-.087,z-.038],.053,.052);
    b.beam('metal',0x604e40,[x,3.369,.221],[x,y-.088,z-.045],.047,.048);
  }
  let previous;
  for(let i=0;i<=n*2;i++){
    const s=i/(n*2),[x,y,z]=span(s),wave=i%2?.023:0;
    const loose=i>=20&&i<=23;
    const line=[
      [x,3.382,.285],
      [x,(y+3.285)*.5-wave,(z+.269)*.5],
      [x,y,z+.016],
      [x+.006,y-.091,z+.033+wave],
      [x+r(-.026,.007),y-(loose?r(.139,.36):.173+wave)+r(-.013,.018),z+.017+wave+r(-.012,.024)]
    ];
    if(previous){
      const col=tint(Math.floor((i-1)/2)%2?0x78918a:0xdfc693,r(.834,1.063));
      const q=previous[2],p=line[2];
      b.beam('metal',0x756047,[q[0],q[1]-.061,q[2]-.047],[p[0],p[1]-.061,p[2]-.047],.064,.049,false);
      for(let j=0;j<4;j++){
        if((i===21&&j>1)||(i===22&&j>2))continue;
        const path=[previous[j+1],line[j+1],line[j],previous[j]];
        const wear=j===3?.713:j===1?.919:.865;
        b.face('canvas',col,path,null,wear*1.12);
        b.face('canvas',col,path.slice().reverse(),null,wear);
      }
    }
    previous=line;
  }
  // Letterpress samples from the same workshop as the torn bills in the
  // side street. Different sizes and an empty bay keep the glazing visible.
  pastedBill(b,0,.389,1.491,.09,.539,.041);
  pastedBill(b,2,3.015,1.524,.093,.684,-.032);
  const x=-1.118;
  for(const s of [-1,1])b.beam('metal',0x877456,[x,1.994,.133],[x+s*.219,1.679,.133],.012,.009,false);
  b.box('metal',0x654b39,x,1.599,.125,.494,.226,.044);
  b.pane('plate',0xe8c99e,x,1.599,.151,.466,.197,tile(14));
}
function westAvenue(b,r){
  b.box('brick',0xafa38c,-20.01,2.708,9.25,24.025,5.51,16.51,31);
  b.box('render',0x8a8679,-23.9,6.36,8.57,16.21,3.31,15.09,31);
  b.at(-7.984,0,9.25,PI*.5,()=>{
    rollDoor(b,r,-5.24,4.33,3.65,.042,true,0x73705e);
    shop(b,r,-1.58,2.066,3.44,8,true);
    shop(b,r,2.35,5.53,3.51,null);
    bindery(b);
    rollDoor(b,r,6.69,2.12,3.55,.059,true,0x575d53);
    for(let i=0;i<7;i++)grill(b,-7.05+i*2.35,4.258,.032,1.76,.61,0x504e43);
    ladder(b,-3.156,.431,6.056,.232,.493);
    downpipe(b,5.41,5.36,.164,.064);
    b.box('stone',0xaf9e87,0,3.71,.067,16.511,.156,.223,61);
    b.box('stone',0xa89b80,0,5.21,.084,16.58,.236,.244,61);
    b.box('stone',0x908077,0,5.431,.057,16.569,.153,.333,61);
    b.ivy(-6.144,5.53,.237,3.83,5.09,0,1,1.24);
    b.ivy(4.61,5.36,.237,3.1,2.76,0,1,1.07);
    sign(b,15,2.25,4.326,.203,4.09,.883);
  });
  b.at(-20.02,0,.983,PI,()=>{
    rollDoor(b,r,-8.7,3.4,3.54,.063,false,0x6e6353);
    rollDoor(b,r,-4.07,3.6,3.6,.062,true,0x605e50);
    shop(b,r,.32,2.37,3.17,8,true);
    for(let i=0;i<3;i++)lostWindow(b,r,3.65+i*3,2.411,.038,1.82,1.94,3,true);
    sign(b,3,2.7,4.25,.134,6.41,1.371,0xbeaa91,null);
    conduit(b,-11.3,10.71,3.936,.199);
    downpipe(b,-6.38,5.48);
    crown(b,23.99,5.44);
    ivyPrograms(b,r,22.93,5.55,.186,6);
  });
  // A lower run of reddish masonry, shutters and fire doors, half lost in ivy.
  b.box('brick',0xb8a38b,-20.03,1.83,28.265,24.07,3.791,21.57,31);
  b.at(-7.975,0,28.28,PI*.5,()=>{
    for(let j=0;j<7;j++){
      const x=(j-3)*3;
      if(j===4||j===1)rollDoor(b,r,x,2.29,2.96,.041,true,0x665d4a);
      else lostWindow(b,r,x,2.06,.049,1.37,1.52,3,j!==3);
      if(j%2===0) {
        b.box('brick',r.pick(brickTints),x-1.46,1.92,.062,.36,3.94,.22,29);
        b.box('stone',0xa69884,x-1.46,3.891,.103,.461,.132,.332,63);
      }
    }
    b.box('stone',0x8a7f69,0,.27,.055,21.569,.52,.161,29);
    b.box('stone',0x82785d,0,3.53,.075,21.61,.143,.26,61);
    b.box('stone',0xaca78c,0,3.694,.077,21.627,.118,.374,61);
    downpipe(b,7.417,3.72,.167);
    ivyPrograms(b,r,21.48,3.74,.277,11);
  });
  for(const [x,z] of [[-18,3],[-12.6,13.3],[-23.34,11.91]])airHandler(b,r,x,x<-15.8?8.15:5.48,z);
}

// The bindery kept sample prints outside, the same ink as the greenhouse
// handbill. A few wet corners have lifted; most glue is still on the wall.
function pastedBill(b,index,x,y,z,width,angle,pull=.033){
  const uv=tile(index,2,2,.003),h=width*1.4;
  const u=[0,.29,.734,1],v=[0,.206,.643,1];
  b.at(x,y,z,0,()=>{
    b.pane('stain',0x957857,.009,-.038,-.003,width*1.136,h*1.123,tile(15));
    const grid=v.map(t=>u.map(s=>{
      const curling=(1-t)**4*(index===2?(1-s)**3:s**3);
      return {
        p:[width*(s-.5),h*(t-.5)+.004*curling,.002+pull*curling+.003*Math.sin(s*9.1+t*17.73)**2],
        uv:[uv[0][0]+s*(uv[1][0]-uv[0][0]),uv[0][1]+t*(uv[3][1]-uv[0][1])],
        c:tint(0xfff1de,.862+.173*t-.22*curling)
      };
    }));
    for(let i=0;i<3;i++)for(let j=0;j<3;j++){
      const q=[grid[i][j],grid[i][j+1],grid[i+1][j+1],grid[i+1][j]];
      b.face('bill',q.map(v=>v.c),q.map(v=>v.p),q.map(v=>v.uv),1.31);
    }
  },0,angle);
}
function serviceWing(b,r){
  // Exposed south, east and west faces of the wedge between street and alley.
  b.box('brick',0xc5ac91,-8.245,4.045,-11.506,3.504,8.204,14.982,31);
  b.at(-10.012,0,-11.503,-PI*.5,()=>{
    facade(b,r,14.99,8.13,{start:3.96,rows:1,columns:5,style:0,broken:.58,ivy:4});
    for(let j=0;j<4;j++) {
      let x=-5.66+j*3.818;
      if(j===1||j===3)rollDoor(b,r,x,2.67,3.359,.041,true,0x4b5553);
      else{
        lostWindow(b,r,x,2.1,.035,1.951,1.531,3,true);
        for(let k=-4;k<=4;k++)b.box('metal',0x473e34,x+k*.219,2.076,.163,.027,1.639,.035,13);
      }
    }
    downpipe(b,-.011,8.037,.19,.059);
    b.box('stone',0x7a7363,0,.263,.083,14.991,.501,.198,29);
    conduit(b,-7.16,6.96,3.83);
    b.ivy(5.96,5.34,.271,2.617,5.1,0,1,1.07);
  });
  b.at(-6.48,0,-11.514,PI*.5,()=>{
    facade(b,r,14.828,8.09,{start:3.47,rows:1,columns:5,style:2,broken:.34,ivy:3});
    for(let k=0;k<4;k++){
      const x=-5.48+k*3.62;
      if(k===1)shop(b,r,x,3.006,2.91,8,true);
      else if(k===3)rollDoor(b,r,x,2.86,3.07,.04,false);
      else lostWindow(b,r,x,1.98,.026,1.79,1.31,2,false);
    }
    downpipe(b,1.99,8.01);
    sign(b,4,-5.42,3.21,.169,2.07,.86,0xc7bd9a);
    b.ivy(6.441,7.41,.285,2.23,6.76,0,1,.97);
  });
  b.at(-8.246,0,-3.991,0,()=>{
    b.box('stone',0xcdbca4,0,.47,.088,3.56,.961,.184,29);
    sign(b,15,0,2.59,.078,2.651,1.02);
    pastedBill(b,2,-.789,1.501,-.018,.471,-.044);
    pastedBill(b,0,-.183,1.456,-.019,.574,.017,.041);
    pastedBill(b,1,.732,1.494,-.018,.527,-.029);
    lostWindow(b,r,0,5.91,.048,1.732,2.37,1,true);
    downpipe(b,-1.56,8.15);
    crown(b,3.49,8.101);
    b.ivy(-1.31,8.315,.264,1.342,4.25,0,1,1.1);
  });
}
function tannery(b,r){
  b.box('lime',0xfff9ef,-24,2.923,-7.29,16,5.93,6.58,27);
  // The alley side spent years in standing water. Subtle dark blooms climb
  // the limewash irregularly, under the faded hand-painted letters.
  const wash=rng(88114),n=11,course=[];
  for(let i=0;i<=n;i++){
    const z=-4-6.58*i/n;
    const damp=.578+wash(-.204,.194)+.069*Math.cos(i*1.954);
    // One broad, faint return from wet paving reaches the middle lime
    // courses. Keep the low capillary band rusty and mulchy, distinct
    // from the dappled cast shadows higher up.
    const wrap=y=>{
      const along=Math.exp(-((z+7.83)**2)/4.92);
      const above=clamp(1-Math.abs((y-2.44)/1.84)**1.541);
      return .965+above*(.069+.20*along);
    };
    course.push([[-.042,0x645343],[.144,0x917953],[damp,0xb6a78e],
      [damp+.324,0xd5cbbc],[1.274,0xe0d7ca],[1.76,0xe3dfd8],[2.329,0xe5e2e0],
      [2.77,0xe3e0de],[3.491,0xe0ddd3],[5.024,0xddd4ca],[5.888,0xbfb5a1]]
      .map(([y,c])=>[[-16,y,z],c,wrap(y)]));
  }
  for(let i=0;i<n;i++)for(let j=0;j<course[i].length-1;j++){
    const q=[course[i][j],course[i+1][j],course[i+1][j+1],course[i][j+1]];
    b.face('lime',q.map(p=>p[1]),q.map(p=>p[0]),null,q.map(p=>p[2]));
  }
  b.at(-15.985,0,-7.29,PI*.5,()=>{
    b.box('stone',0x8f7a5c,0,.059,.028,6.576,.145,.12,29);
    b.box('stone',0xb1a081,0,5.16,.038,6.593,.246,.186,61);
    b.box('stone',0x988768,0,5.412,.04,6.677,.125,.237,61);
    b.box('stone',0xccb894,0,5.796,.073,6.707,.239,.36,61);
    b.pane('ghost',0xf3f1ef,.636,1.927,.008,2.806,1.684,tile(0),1.55);
    b.pane('stain',0x918b73,-.235,.488,.003,5.519,.886,tile(6).reverse());
    b.pane('stain',0x81785b,1.803,.463,.004,.954,.826,tile(13).reverse());
    b.pane('stain',0x90885d,-.374,.353,.001,1.771,.657,tile(14));
    downpipe(b,-2.945,5.81,.163,.076);
    // The old pipe and plate shadows guide the eye down to the mildewed
    // plinth. The hand-painted words keep their clear central patch.
    wallAnchor(b,-2.942,.724,.129,true);
    wallAnchor(b,-2.940,3.349,.131);
    wallAnchor(b,-2.944,4.52,.128);
    drip(b,rng(671162),-2.899,5.16,.007,.589,4.928);
    drip(b,rng(619716),2.431,5.157,.009,.418,3.216,true);
    for(const [xx,width,h] of [[3.039,.693,5.115],[3.278,.526,3.623]]){
      b.ivy(xx,5.926,.178,width,h,0,1,.883);
      b.grass(xx,0,.401,.79,.816,.777,1.14);
    }
    b.ivy(-2.44,5.861,.189,2.26,1.583,0,1,1.07);
    b.ivy(2.545,5.818,.181,.513,1.762,0,1,.851);
    b.ivy(-2.75,2.275,.171,1.321,2.26,0,1,.91);
  });
  b.at(-24,0,-3.987,0,()=>{
    lostWindow(b,r,-5.163,2.525,.043,2.35,2.11,2,true);
    rollDoor(b,r,.084,4.196,3.473,.048,true,0x67644d);
    sign(b,3,.064,4.7,.068,6.057,1.482,0xe8d8ae,null);
    grill(b,5.11,2.191,.046,2.306,1.163);
    downpipe(b,7.367,5.919);
    crown(b,15.99,5.83);
    ivyPrograms(b,r,15.876,5.88,.217,4);
  });
  // Tapered warm brick tower, a source of reflected light at the end of the lane.
  b.box('brick',0xcebaa0,-26.531,6.677,-14.792,10.965,13.424,8.439,31);
  b.box('lime',0xf4debf,-26.968,10.296,-25.542,9.95,20.741,13.093,31);
  b.at(-21.028,0,-14.798,PI*.5,()=>{
    facade(b,r,8.191,13.37,{start:3.66,rows:3,columns:3,style:1,ivy:2,broken:.22});
    rollDoor(b,r,0,3.33,3.26,.051,false);
    // A diagonal crack and its tie-stones are visible above the service gate;
    // relief is only a finger deep, not loose geometry in the walkway.
    quoinStack(b,rng(601718),-4.080,3.49,13.04,.024,1,.436);
    for(const [x,y,bend] of [[-2.381,6.99,.23],[2.114,7.208,-.093],[-2.417,3.925,-.122]]){
      b.at(x,y,.10,0,()=>wallAnchor(b,0,0,0),0,bend);
    }
  });
  b.at(-21.979,0,-25.543,PI*.5,()=>{
    facade(b,r,12.99,20.614,{start:3.54,rows:5,columns:4,style:1,broken:.27,ivy:3});
    for(let k=0;k<4;k++)lostWindow(b,r,-4.83+3.216*k,2.11,.039,1.836,1.741,3,true);
    downpipe(b,2.98,20.68);
  });
  b.at(-26.958,0,-18.988,0,()=>{
    facade(b,r,9.825,20.65,{start:3.48,rows:5,columns:3,style:0,ivy:2});
  });
  b.at(-26.956,0,-32.104,PI,()=>{
    facade(b,r,9.921,20.653,{start:3.63,rows:5,columns:3,style:1,ivy:3});
    rollDoor(b,r,.013,4.069,3.264,.038,false);
  });
  airHandler(b,r,-25.68,20.72,-25.67,3.457,2.3,1.311);
  b.tube('metal',0x646159,[-24.5,20.789,-28],[-24.5,24.308,-28],.092,.059,7);
  for(let k=0;k<4;k++)b.box('metal',0x5d5548,-24.497,23.84-k*.27,-28,.96-k*.146,.029,.041,61);
}
function apartmentBay(b,r){
  // Chamfered corner high above the dark passage. The edge of the old
  // carriageway is bridged at the height of the existing house parapet.
  const y=9.102,h=10.364;
  const points=[[-22.016,-19.126],[-16.755,-19.126],[-15.719,-20.162],[-15.719,-24.161],[-22.016,-24.161]];
  const roof=points.map(([x,z])=>[x,y+h,z]);
  b.face('stone',0x777566,roof);
  b.face('stone',0x746e5a,points.map(([x,z])=>[x,y,z]).reverse());
  for(let i=0;i<points.length-1;i++){
    const [xa,za]=points[i], [xb,zb]=points[i+1];
    const w=Math.hypot(xb-xa,zb-za),yaw=Math.atan2(za-zb,xb-xa);
    b.at((xa+xb)*.5,y,(za+zb)*.5,yaw,()=>{
      const count=[3,1,2,3][i],dy=h/3,bay=w/count;
      b.pane('lime',0xf3ddc1,0,h*.5,0,w,h);
      b.box('stone',0x9e8770,0,.028,.034,w+.037,.299,.142);
      b.box('stone',0xcfbfa1,0,.19,.078,w+.123,.081,.271);
      for(let j=0;j<3;j++){
        const yy=dy*j;
        const layer=j===1?0xc1ac91:0xe3ceaf;
        b.box('stone',layer,0,yy+.716,.061,w+.091,.128,.145);
        b.box('stone',0xb69b77,0,yy+.588,.066,w+.061,.063,.151,61);
        for(let k=0;k<count;k++){
          const xx=-w*.5+(k+.5)*bay;
          lostWindow(b,r,xx,yy+1.822,.022,bay*.584,1.971,1,r()<.25);
          if(j===0&&i!==1)b.box('stone',0xf0dbb3,xx,yy+3.031,.076,bay*.805,.115,.249);
        }
      }
      if(i!==1){
        const edgeRng=rng(881319+i*18451);
        quoinStack(b,edgeRng,-w*.5+.009,.284,h-.225,.025,1,.435);
        if(i===2)quoinStack(b,edgeRng,w*.5-.015,.284,h-.225,.025,-1,.422);
      }else b.box('stone',0xe8cda4,-w*.5,h*.504,.019,.113,h*.979,.154,13);
      crown(b,w,h,.015);
      if(i===2)b.ivy(1.412,h+.337,.277,1.633,3.682,0,1,.86);
    });
  }
  for(const z of [-19.387,-21.617,-23.901]){
    b.box('metal',0x605849,-20.478,8.899,z,3.055,.49,.136);
    b.box('metal',0x7d7462,-20.478,8.612,z,3.06,.104,.29);
  }
  b.box('metal',0x665c4d,-19.942,19.716,-21.696,2.067,.686,1.806);
}

// The watchman's old shelter once served the tram stop. This clock is
// part of the static history of the street, not the live player's clock.
function stationDial(b,x,y,z,yaw,size=1){
  b.at(x,y,z,yaw,()=>{
    b.tube('metal',0x6a695d,[0,0,-.071],[0,0,.066],.34,.353,20,true,PI/20);
    b.tube('metal',0x958667,[0,0,.061],[0,0,.088],.357,.337,20,true,PI/20);
    b.pane('bill',0xceccba,0,0,.092,.68,.68,uvRect(372/640,229/896,588/640,445/896));
    b.pane('ribbon',0xaaa590,-.094,-.046,.094,.469,.487,tile(3));
  },0,0,size,size/1.125,size/1.054);
}
function ironYard(b,r){
  // Service rail and spearhead fence. The gap beside the bag remains reachable.
  b.at(-16.046,0,-14.791,PI*.5,()=>{
    const length=8.392;
    b.box('stone',0x82725b,0,.129,0,length,.295,.221,31);
    for(let k=0;k<=4;k++) {
      const x=length*(k/4-.5);
      b.box('metal',0x3e4039,x,1.208,0,.113,2.339,.111);
      b.box('metal',0x56574c,x,2.345,0,.157,.098,.161);
      b.tube('metal',0x47473e,[x,2.38,0],[x,2.58,0],.094,0,5,false);
    }
    for(let k=0;k<32;k++){
      const x=length*((k+.5)/32-.5),h=2.042+r(-.026,.108);
      b.box('metal',0x373833,x,1.156,0,.042,h-.189,.047);
      b.tube('metal',0x51483c,[x,h,.001],[x,h+.207,.038],.071,0,4,false,PI*.25);
    }
    for(const yy of [.394,1.727,2.009])b.box('metal',0x49453d,0,yy,.012,length,.061,.071);
    for(const xx of [-3.228,.134,3.227]){
      const k=xx<0?.544:1;
      b.ivy(xx,2.076,.067,r(.76,1.24)*k,r(.73,1.941)*k,0,1,.822);
    }
  });
  b.bound(-21.15,-15.976,-18.96,-10.59);
  b.at(-17.315,.022,-15.982,.057,()=>{
    // Same foundation and barred enclosure. A divided service door and
    // pressed canopy give the old booth a dark but readable silhouette
    // through the near fence instead of three identical blue boxes.
    b.box('metal',0x52636c,0,.552,0,1.968,1.107,1.97,31);
    b.box('flat',0x202724,0,1.665,0,1.864,1.231,1.869,31);
    for(let i=0;i<4;i++)b.at(0,0,0,PI*.5*i,()=>{
      if(i===1){
        b.pane('glass',0x6a7777,-.467,1.678,.952,.735,1.067,uvRect(.082,.104,.416,.949));
        b.pane('glass',0x56676d,.453,1.814,.954,.711,.742,uvRect(.48,.219,.883,.838));
      }else b.pane('glass',0x647477,0,1.657,.95,1.677,1.133,uvRect(.07,.1,.79,.94));
      for(const nx of [-.937,0,.937]){
        const middle=i===1&&nx===0;
        b.box('metal',middle?0x778484:0x5e6d70,nx,1.671,.944,middle?.107:.088,1.352,.087,middle?13:29);
      }
      b.box('metal',0x495657,0,1.037,.977,2.032,.087,.141,61);
    });
    const outline=[[-.893,-1],[.886,-1],[1,-.838],[1,.815],
      [.883,1],[-.889,1],[-1,.828],[-1,-.815]];
    const rim=(y,w,d,bow)=>outline.map(([x,z])=>[x*w,y-bow*(.48*z+.52*z*z),z*d]);
    const bottom=rim(2.2405,1.046,1.045,0);
    const lip=rim(2.394,1.198,1.1885,.022);
    const crown=rim(2.506,1.061,1.019,.011);
    b.face('metal',0x343b3c,bottom);
    b.face('metal',0x6d7575,[...crown].reverse());
    for(let i=0;i<outline.length;i++){
      const j=(i+1)%outline.length;
      b.face('metal',[0x3e474b,0x697b7d,0x5d686b,0x3e4749],[bottom[i],lip[i],lip[j],bottom[j]]);
      b.face('metal',[0x677577,0x748385,0x718082,0x637277],[lip[i],crown[i],crown[j],lip[j]]);
    }
    b.box('metal',0x756c5b,.784,2.592,.187,.149,.257,.173,21);
    stationDial(b,.784,2.866,.187,1.161,1.016);
    b.at(1.007,.592,.073,PI*.5,()=>{
      b.box('metal',0x7d8277,0,0,0,.927,.599,.046,31);
      b.pane('bill',0xe8eddb,0,0,.026,.851,.523,uvRect(326/640,7/896,634/640,217/896));
    });
    b.pane('bill',0xbdc1ad,.361,.584,.995,.459,.586,tile(1,2,2,.003));
    b.ivy(-.578,2.507,1.14,1.109,1.27,0,1,.68);
    b.ivy(.962,2.5,-.124,.82,1.97,1,0,.761);
  },0,0,1,1.125,1.054);
  for(let k=0;k<3;k++){
    const x=-20.349+k*.812,z=-12.358-r(.32,1.7);
    b.tube('metal',r.pick([0x6c6045,0x4c5c58,0x635546]),[x,.01,z],[x,.968,z],.304,.306,11,true);
    for(const y of [.191,.682,.943])b.tube('metal',0x423e31,[x,y,z],[x,y+.027,z],.321,.321,11,false);
  }
  for(const [x,z,h] of [[-18.166,-11.67,.67],[-19.45,-13.75,.91],[-20.87,-15.53,1.207],[-18.26,-18.49,.8]])
    b.veg({type:'bush',x,y:.008,z,radius:.73,height:h,density:1.04});
  b.grass(-15.815,.013,-11.358,.81,1.74,.646,1.22);
  b.grass(-15.725,.013,-14.628,.73,1.57,.577,1.1);
}
function signalBox(b){
  // Private lift control booth, protruding beyond the parapet. Its base
  // bears on the west wall; all bracing stays above pedestrian head height.
  const metal=0x5d5749, cap=0x766e5c, paint=0xa99e80;
  b.at(-6.172,5.854,5.515,0,()=>{
    b.box('metal',metal,-.181,.037,0,2.489,.158,2.665);
    b.box('metal',0x44463e,-.171,.151,0,2.264,.096,2.561);
    b.box('metal',paint,-.033,1.093,-.035,1.791,1.869,2.109,31);
    b.box('metal',metal,-.033,2.043,-.035,2.197,.176,2.483);
    b.box('metal',cap,-.033,2.155,-.035,2.154,.061,2.483);
    b.box('metal',0x4c4638,.338,2.339,-.176,.426,.417,.388,31);
    b.box('metal',0x827960,.338,2.551,-.176,.502,.065,.431);
    for(const s of [-1,1]){
      b.box('metal',0x565244,s*.791,.362,.945,.167,.43,.288,31);
      b.box('metal',0x62563f,s*.753,1.418,1.117,.089,1.023,.274,31);
      b.pane('slum',0xa2a89c,s*.353,1.361,1.037,.677,.93,tile(s>0?7:4));
      b.beam('metal',metal,[-1.972,-2.36,1.006*s],[.765,-.038,1.006*s],.184,.161);
      b.box('metal',metal,-.445,-.138,s,.259,.398,.137);
    }
    b.box('metal',0x807967,0,.853,1.067,1.782,.093,.239);
    b.pane('stain',0x917d4e,-.339,.548,1.035,.649,.713,tile(6));
    b.at(.881,0,0,PI*.5,()=>{
      b.pane('slum',0x9ea188,0,1.384,.016,1.531,.927,tile(12));
      b.box('metal',0x776b59,0,.879,.04,1.73,.093,.133);
    });
    // The failed rain gutter leans down from the booth to the rail.
    b.beam('metal',0x514b3f,[.945,1.974,1.201],[1.49,.829,1.466],.056,.065);
    ribbonCable(b,[-1.834,1.991,-.908],[-.275,2.173,-.954],5,.263,.015);
  });
}
function bridge(b,r) {
  // A disused steel walkway. The deck sags at the east anchor; a torn skirt,
  // exposed cross-bracing and a listing handrail break its silhouette.
  b.at(0,5.539,5.565,0,()=>{
    const len=16.09,w=2.821;
    for(let i=0;i<16;i++){
      const x=(i-7.5)*1.004,down=.14*Math.exp(-((x+.86)**2)/7.6);
      if(i!==10)b.box('stone',r.pick([0x817b69,0x8d8a78,0x6a6b60]),x,-down,0,.997,.223,w);
      else{
        b.box('stone',0x6c675b,x,-.18,.74,.975,.197,1.137);
        b.at(x,-.35,-.84,.216,()=>b.box('stone',0x736957,0,0,0,.823,.21,1.114),.341);
      }
      b.box('metal',0x5c5343,x,-.31-down,0,.132,.311,w+.098);
    }
    for(const s of [-1,1]){
      b.box('metal',0x595d51,0,-.346,s*w*.481,len,.413,.094);
      for(const yy of [-.568,-.112])b.box('metal',0x7b7460,0,yy,s*w*.48,len,.064,.276);
      for(let j=0;j<20;j++){
        const x=-len*.5+(j+.5)*len/20,dir=j&1?1:-1;
        b.beam('metal',0x76684e,[x-.397,-.32+dir*.196,s*1.421],[x+.397,-.32-dir*.196,s*1.421],.046,.044,false);
      }
      let prev=null;
      for(let i=0;i<=16;i++){
        const x=(i-8)*1.004,k=(i+1)*s;
        const bend=i===10&&s===1?.423:i===11&&s===1?.21:.041;
        const y=1.21-r(.012,.065)-bend*.75,z=w*.47*s;
        b.beam('metal',0x575b50,[x,.09,z],[x+bend*.55,y,z+bend*s],.044,.051);
        const point=[x+bend*.55,y,z+bend*s];
        if(prev&&!(s===1&&i===10)){
          b.beam('metal',0x767259,prev,point,.072,.081);
          b.beam('metal',0x5d584a,[prev[0],prev[1]-.465,prev[2]],[point[0],point[1]-.466,point[2]],.036,.049);
        }
        prev=point;
      }
    }
    for(const s of [-1,1]){
      b.beam('metal',0x645840,[s*7.948,-2.487,1.204],[s*5.427,-.512,1.204],.176,.224);
      if(s<0)b.beam('metal',0x645840,[s*7.948,-2.487,-1.204],[s*5.427,-.512,-1.204],.176,.224);
    }
    // The leg above the shutter tore away; the open steel section stops
    // clear of the door. Only the last few centimetres of the brace deform.
    const toe=[7.948,-2.487,-1.204],deck=[5.427,-.512,-1.204];
    const dx=deck[0]-toe[0],dy=deck[1]-toe[1],length=Math.hypot(dx,dy);
    const tx=dx/length,ty=dy/length;
    function corners(o,cut,scale=1){
      return [1,1,-1,-1].map((s,i)=>[
        o[0]+tx*cut[i]+ty*s*.112*scale,
        o[1]+ty*cut[i]-tx*s*.112*scale,
        o[2]+(i===0||i===3?.088:-.088)*scale
      ]);
    }
    const end=corners(toe,[.013,.126,.091,.143]);
    const back=corners(deck,[0,0,0,0]);
    const bore=corners(toe,[.211,.211,.211,.211],.67);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      b.face('metal',0x645840,[end[i],end[j],back[j],back[i]]);
      b.face('metal',i===1?0x79674c:0x5b5040,[end[j],end[i],bore[i],bore[j]]);
    }
    b.face('metal',0x645840,back);
    b.face('metal',0x332d25,bore.slice().reverse());
    b.at(-1.402,-.47,w*.546,0,()=>{
      sign(b,1,0,0,0,2.714,1.082,0xb5b49b);
      for(const s of [-1,1])b.box('metal',0x4e4e41,s*.99,.626,-.093,.082,1.126,.074);
    },.164,-.084);
    b.ivy(-7.203,.947,1.434,2.161,2.791,0,1,1.258);
    b.ivy(-4.133,.827,1.452,1.998,1.973,0,1,.953);
    b.ivy(5.429,1.153,1.411,4.477,3.157,0,1,1.187);
    b.ivy(2.085,-.037,1.457,1.508,1.462,0,1,.953);
    b.ivy(-3.872,1.002,-1.486,4.128,2.887,0,-1,.888);
    ribbonCable(b,[1.34,-.366,1.507],[6.36,-.134,1.52],11,.762,.025);
  },0,-.076);
  // The other leg still bears on the stone pier, not on the roller shutter.
  // Its tapered side plate spans the offset without moving the old brace.
  b.box('metal',0x68604e,7.833,2.463,6.374,.086,.438,.164,43);
  const shoe=[[6.356,2.265],[6.396,2.582],[6.836,2.501]];
  const outer=shoe.map(([z,y])=>[7.729,y,z]);
  const inner=shoe.map(([z,y])=>[7.852,y,z]);
  b.face('metal',0x5c5142,outer.slice().reverse());
  b.face('metal',0x4b4339,inner);
  for(let i=0;i<shoe.length;i++){
    const j=(i+1)%shoe.length;
    b.face('metal',i===1?0x817359:0x554a3b,[outer[i],outer[j],inner[j],inner[i]]);
  }
  ribbonCable(b,[-8.23,4.38,17.17],[9.21,7.42,9.64],23,.92,.013);
  ribbonCable(b,[-8.12,4.29,17.32],[9.25,7.22,9.81],23,1.21,.019);
  ribbonCable(b,[-8.21,7.417,-4.093],[-21.064,9.743,-13.874],17,1.352,.014);
}
export function quarter(b) {
  const r=rng(343688);
  b.section('willow',()=>{mainEast(b,r);hotelWing(b,rng(488642));gallery(b,rng(911665));escapeStair(b)});
  b.section('opposite',()=>westAvenue(b,r));
  b.section('foundry',()=>{serviceWing(b,r);tannery(b,r);apartmentBay(b,rng(47890))});
  b.section('hoarding',()=>ironYard(b,r),true);
  b.section('skywalk',()=>{bridge(b,r);signalBox(b)},true);
}
