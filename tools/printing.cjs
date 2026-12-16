/*
 * Painted windows, distant city, ghost signs, stains & paper. The atlases
 * carry no Internet assets, snapshots or screenshots. Run with Node,
 * @napi-rs/canvas and sharp: node tools/printing.cjs [marks signs ...]
 * QD_PRINT_OUT selects an optional output directory. For matching letters,
 * install Bebas Neue, Barlow Condensed, Bodoni Moda, Caveat, and Eczar
 * locally. Font files are not needed to play the shipped game.
 */
const {createCanvas}=require('@napi-rs/canvas');
const fs=require('node:fs'),path=require('node:path');
const sharp=require('sharp');
const dir=process.env.QD_PRINT_OUT||path.resolve(__dirname,'../dist/street/surfaces');
fs.mkdirSync(dir,{recursive:true});
let seed=0x5EED2311;
const rand=(a=0,b=1)=>{seed=seed+0x6d2b79f5|0;let t=seed;t=Math.imul(t^t>>>15,1|t);t=t+Math.imul(t^t>>>7,61|t)^t;return a+(b-a)*((t^t>>>14)>>>0)/4294967296};
const pick=l=>l[Math.floor(rand(0,l.length))];
const sat=v=>Math.max(0,Math.min(1,v));
const tau=2*Math.PI;
let cv,g,W,H;
function rect(col,x,y,w,h){g.fillStyle=col;g.fillRect(x,y,w,h)}
function line(col,w,p,close=false) {
  g.strokeStyle=col;g.lineWidth=w;g.beginPath();g.moveTo(p[0][0],p[0][1]);
  for(let i=1;i<p.length;i++)g.lineTo(p[i][0],p[i][1]);
  if(close)g.closePath();g.stroke();
}
function poly(col,p) {
  g.fillStyle=col;g.beginPath();g.moveTo(p[0][0],p[0][1]);
  for(let i=1;i<p.length;i++)g.lineTo(p[i][0],p[i][1]);
  g.closePath();g.fill();
}
function stroke(c,x,y,w,h,d) {g.strokeStyle=c;g.lineWidth=d;g.strokeRect(x,y,w,h);}
function ellipse(col,x,y,rx,ry,a=0){g.fillStyle=col;g.beginPath();g.ellipse(x,y,rx,ry,a,0,tau);g.fill()}
function text(t,col,x,y,size,face='Bebas Neue',w=480,weight=400){
  g.fillStyle=col;g.font=weight+' '+size+'px "'+face+'"';g.textAlign='center';g.textBaseline='middle';g.fillText(t,x,y,w)
}
function grad(c,x,y,w,h,dx=0){
  const u=g.createLinearGradient(x,y,x+dx,y+h);
  c.forEach((v,i)=>Array.isArray(v)?u.addColorStop(v[0],v[1]):u.addColorStop(i/(c.length-1),v));
  rect(u,x,y,w,h)
}
function spray(amount=1,dark=true) {
  for(let i=0;i<1900*amount;i++){
    const x=rand(1,W-1),y=rand(1,H-1),r=rand(.3,1.8);
    const v=dark?pick(['#16170a49','#2019105c','#36331744','#eee6ca4a','#e7debb38']):'#b6ada044';
    rect(v,x,y,r*rand(.55,2.4),r*rand(.72,2.4))
  }
}
function streaks(count,w=1){
  for(let i=0;i<count;i++){
    const x=rand(0,W),y=rand(0,H),a=rand(1,8)*w,b=rand(5,H*.59);
    grad([pick(['#26241655','#31373242','#edefeb35','#9d83583a','#11151450']),'#22222200'],x,y,a,b,rand(-.8,.8));
  }
}
function grunge(n=1) {
  for(let i=0;i<120*n;i++){
    const x=rand(0,W),y=rand(0,H),r=rand(3,W*.11);
    const q=g.createRadialGradient(x,y,0,x,y,r);
    q.addColorStop(0,pick(['#36220b29','#121a1729','#e8dbab2b','#27141040']));q.addColorStop(1,'#11111100');rect(q,x-r,y-r,2*r,2*r);
  }
  streaks(120*n,.49);spray(n);
}
function grit(intensity,wear=0){
  const pixels=g.getImageData(0,0,cv.width,cv.height);const data=pixels.data;
  for(let i=0;i<data.length;i+=4){
    if(!data[i+3])continue;
    const d=(rand()+rand()-1)*intensity;data[i]+=d;data[i+1]+=d;data[i+2]+=d;
    if(wear && rand()<wear)data[i+3]*=rand(0,.78);
  }
  g.putImageData(pixels,0,0);
}
function cracks(x,y,n=11,len=200,m=1) {
  const segs=[];
  for(let i=0;i<n;i++){
    const t=(i+rand(-.24,.24))*tau/n;
    const s=rand(.25,1.2)*len;
    let a=x,b=y,branch=[];
    for(let k=0;k<8;k++){
      const u=t+rand(-.36,.36);
      let c=a+s*Math.cos(u)/8,d=b+s*Math.sin(u)/8;
      line(pick(['#eef3ddbf','#c5ccbe95','#a9b5b677']),rand(.7,1.8)*m,[[a,b],[c,d]]);
      if(k>1 && rand()>.64)line('#dde3d8a0',.85*m,[[a,b],[a+Math.cos(u+1.3)*s*.22,b+Math.sin(u+1.3)*s*.22]]);
      a=c;b=d;branch.push([a,b]);
    }
    segs.push(branch);
  }
  for(let i=0;i<n;i++)if(rand()>.36){
    let j=0|rand(1,6);
    line('#eeeac983',m, [segs[i][j],segs[(i+1)%n][j]])
  }
  ellipse('#e3ebe6df',x,y,5*m,4*m);
}
function mullion(x,y,w,h,dark=false){
  rect('#111816ba',x+2,y+4,w+2,h+3);
  rect(dark?'#55554c':'#a29982',x,y,w,h);
  rect('#383d33',x+w-2,y,2,h);rect('#15181590',x,y+h-3,w,3);
  rect('#f1edcf60',x,y,2,h);rect('#fce9b873',x,y,w,2);
}
// A bare pane for the hotel recesses. Physical rails are in the scene;
// don't bake a second set of mullions into their optics. The broad sky
// reflection, ghosted tree line, rain tracks and dust can mix across a
// whole pane or the small pieces remaining in a broken lead.
function bareGlass(){
  const sky=g.createLinearGradient(W*.39,0,W*.61,H);
  for(const [p,c] of [[0,'#a8b7b7'],[.32,'#85999c'],[.64,'#647778'],[1,'#404a45']])sky.addColorStop(p,c);
  rect(sky,0,0,W,H);
  const outline=[];
  for(let i=0;i<42;i++){
    const u=i/41,x=u*W;
    outline.push([x,H*(.59+.036*Math.cos(u*7)+.043*Math.sin(u*19)+.016*Math.sin(u*51)+rand(-.011,.013))]);
  }
  poly('#18251f3b',[...outline,[W,H],[0,H]]);
  poly('#baceca20',[[0,H*.17],[W,H*.105],[W,H*.155],[0,H*.252]]);
  for(let i=0;i<46;i++){
    const x=rand(0,W),y=rand(-H*.17,H*.78),len=rand(H*.14,H*.82),w=rand(.43,3.8);
    const stain=g.createLinearGradient(x,y,x+w,y+len);
    stain.addColorStop(0,'#7f856e20');stain.addColorStop(.41,'#78847754');stain.addColorStop(1,'#49564e00');
    poly(stain,[[x,y],[x+w,y+14],[x+w*.37,y+len],[x-.22,y+len*.83]]);
  }
  for(const [side,p] of [-1,1].entries()){
    const x=p>0?W:0,j=g.createLinearGradient(x,0,x-p*W*.123,0);
    j.addColorStop(0,'#2b2c2584');j.addColorStop(1,'#485a4100');rect(j,side?W*.86:0,0,W*.14,H);
  }
  grad(['#3637298a','#42443800'],0,H*.88,W,H*.16);
  grunge(.25);
}
function windows(i){
  if(i===3){bareGlass();return;}
  // Four families: shop, residential, factory sash, boarded shell.
  const pal=[
    ['#70848a','#354245','#1a2326'],['#68757b','#4a4b41','#1e2826'],
    ['#3b4649','#232a27','#1c2524'],['#5d6e72','#485354','#213233'],
    ['#6b7b7f','#303b43','#162125'],['#6a7471','#3d4841','#222922'],
    ['#3c413f','#2b302e','#141711'],['#6a8287','#455150','#293738']
  ];
  grad(pal[i%8],-2,-2,W+4,H+4,rand(-60,60));
  for(let s=0;s<8;s++){
    const x=rand(-15,W),y=rand(27,H*.57),d=rand(27,95);
    rect('#14201f39',x,y,d,H-y);
    for(let sy=y+12;sy<H;sy+=18)rect('#bac9bf17',x+4,sy,d-8,3);
  }
  const muted=i%5===1||i%7===0;
  if(i===2||i===8||i===9||i===14){
    const j=rand(70,H*.75);
    for(let y=5;y<j;y+=10){
      rect('#baae92c3',2,y,W*.5-5,8);rect('#353e379e',3,y+6,W*.5-9,3);
    }
    for(let x=14;x<W*.5;x+=69)rect('#ddd1a9b2',x,0,1.4,j);
  }
  if(i===1||i===4||i===6||i===10){
    const end=rand(55,145);
    for(let x=0;x<end;x+=5){
      const a=15+11*Math.sin(x*.31);
      const shade='rgba(195,175,142,'+(a/37)+')';
      poly(shade,[[x,0],[x+5,0],[x*.69+5,H],[x*.69,H]])
    }
  }
  poly('#d4edff0b',[[0,18],[W,0],[W,H*.24],[0,H*.52]]);
  poly('#e5e9d615',[[0,H*.65],[W,H*.33],[W,H*.38],[0,H*.75]]);
  if(i===11||i===13||i===7||i===3||i===12||i===15){
    const u=i%2?W*.5:0,v=i%3?H*.5:0,dx=W*.5,dy=H*.49;
    poly('#101614',[[u,v+12],[u+dx*.21,v+7],[u+dx*.4,v+34],[u+dx*.62,v+5],[u+dx*.78,v+45],[u+dx-5,v+21],[u+dx-8,v+dy-20],[u+dx*.81,v+dy-34],[u+dx*.57,v+dy-6],[u+dx*.41,v+dy-26],[u+dx*.12,v+dy-4],[u,v+dy-12]]);
    cracks(u+dx*.75,v+dy*.07,7,69,.85);
  }
  grunge(.58);
  const a=i%4===0?3:2,b=i>11?3:2;
  for(let j=0;j<=a;j++)mullion(j*(W-10)/a,0,10,H,muted);
  for(let j=0;j<=b;j++)mullion(0,j*(H-10)/b,W,j===1?13:10,muted);
  if(i===12||i===14||i===15){
    for(let k=0;k<(i===14?2:4);k++){
      g.save();g.translate(W*.5,rand(.3,.85)*H);g.rotate(rand(-.32,.37));
      const h=rand(24,56);rect('#0d0a079d',-W*.5,7,W,h);
      rect(pick(['#725642','#785c41','#8e7c56','#514e3a']),-W*.5,0,W,h);
      for(let j=0;j<20;j++)rect('#d7ba8545',rand(-W*.5,W*.3),rand(0,h),rand(13,W*.62),rand(.5,2));
      for(const x of [-1,1])ellipse('#201f17',x*W*.43,h*.5,3,3);
      g.restore();
    }
  }
  grad(['#0b100eb0','#12161000'],0,0,W,30);stroke('#1c2422',1,1,W-2,H-2,5);
}
function skyline(i) {
  const isStone=i===2,grid=i===3;
  const c=isStone?8:(grid?12:10), rows=i===0?13:10;
  const dx=W/c,dy=H/rows;
  grad(isStone?['#c2bbab','#8f8a7f']:i===1?['#a6bdc9','#567183']:['#7d8d9f','#344754'],0,0,W,H);
  for(let j=0;j<rows;j++){
    rect('#11151d58',0,j*dy,W,i===0?7:3);
    rect('#deedf67b',0,j*dy+8,W,2);
    for(let k=0;k<c;k++){
      const x=k*dx,y=j*dy;
      if(isStone){
        const e=dx*.20;
        rect('#706962',x+e-5,y+dy*.17,dx-2*e+8,dy*.73);
        rect(pick(['#45535d','#41484a','#7f898c','#2c393f','#64717c']),x+e,y+dy*.21,dx-2*e,dy*.63);
        rect('#373e40',x+e,y+dy*.22,dx-2*e,dy*.073);
        rect('#ded7c3',x+e*.55,y+dy*.83,dx-1.10*e,dy*.06);
        if(k%2===0)rect('#cec8b6a8',x+2,y,9,dy);
        rect('#b4b4ac',x+dx*.5,y+dy*.21,3,dy*.60);
      }else{
        const tone=rand();rect(tone<.11?'#131a21a2':tone<.4?'#0916272b':'#dce4e71a',x+2,y+3,dx-3,dy-5);
        if(tone>.92)rect('#d3ceac58',x+3,y+9,dx-4,dy*rand(.15,.80));
        rect('#243443ac',x,y,3,dy);rect('#c5d6d648',x+3,y,2,dy);
        if(i===1)rect('#1419233b',x,y+dy*.78,dx,dy*.23);
        if(grid){rect('#213344',x,y+dy*.6,dx,dy*.37);rect('#caccc2b1',x-3,y,9,dy);}
      }
    }
  }
  if(!isStone)for(let k=0;k<5;k++)rect('#eef8fb1b',rand(0,W-40),0,rand(6,84),H);
  streaks(130,.6);
}
// The last packet belongs to the gardener. Its green thumb mark links
// the greenhouse observation to the folded paper in the chapel.
function seedPacket(){
  g.save();g.scale(W/210,H/256);
  rect('#eeddb7',0,0,210,256);
  stroke('#8a693b',6,6,198,244,2.4);
  rect('#245340',8,8,194,41);
  text('SUNFLOWER','#f6e8aa',105,29,30,'Bebas Neue',177);
  line('#6c8139',7,[[103,198],[99,163],[91,126]]);
  for(const p of [
    [[98,191],[61,181],[36,148],[58,146],[85,157]],
    [[100,179],[114,151],[137,143],[159,152],[137,177]],
    [[104,199],[128,183],[148,187],[132,199]]
  ])poly('#607937',p);
  line('#abb07c',2.2,[[46,153],[91,178]]);
  line('#abb07c',2.2,[[147,151],[113,173]]);
  for(let i=0;i<27;i++){
    const t=i*tau/27,a=64+6*Math.cos(7*t);
    const p=(u,r)=>[89+Math.cos(u)*r,115+Math.sin(u)*r*.91];
    poly(['#dd821d','#eca71f','#d79b24'][i%3],[p(t,31),p(t-.17,44),p(t-.04,a),p(t+.151,45)]);
    line('#f3c23c',3.3,[p(t-.048,36),p(t-.031,a-9)]);
  }
  ellipse('#714224',89,115,35,32,.16);
  ellipse('#442c1d',89,115,29,26,.17);
  for(let j=0;j<90;j++){
    const a=2.39996*j,r=2.94*Math.sqrt(j);
    ellipse(j%3?'#8a5d35':'#c3904b',89+Math.cos(a)*r,115+Math.sin(a)*r*.9,1.3,1.7,a);
  }
  // Pencil annotation on the fold; the thumb print has uneven ink ridges.
  text('Helianthus','#65432b',75,215,22,'Caveat',113,700);
  for(let j=0;j<2;j++)line('#8c6849',1.39,Array.from({length:36},(_,k)=>
    [21+k*3.23,228+j*8+3*Math.sin(k*2.581+j)+1.4*Math.cos(k*1.173)]));
  g.save();g.translate(170,215);g.rotate(-.391);
  ellipse('#2c6e3ec4',0,0,21,29);ellipse('#365835a0',-4,-4,18,24);
  for(let j=0;j<9;j++){
    const r=2+j*2.029;
    const points=Array.from({length:29},(_,i)=>{
      const t=i/28*5.87+1.66;
      return [r*Math.cos(t)+.61*Math.sin(t*5.6+j*.4),1.37*r*Math.sin(t)+2*Math.cos(t*2.6)];
    });
    line(j%2?'#205736da':'#9faf63b8',1.133,points);
  }
  g.restore();g.restore();
}
// The last unassigned half-width plates sit together in the cutout atlas.
// The stem slits, edge nicks and small veins hold up at grass-level angles.
function lilyPlate(side){
  g.save();
  g.translate(128+side*256,128);
  const a=side?.219:.145,sz=side?1.121:1;
  const point=(t,r)=>[r*Math.cos(t),r*Math.sin(t)];
  const shape=[];
  for(let n=0;n<181;n++){
    const t=a+n/180*(tau-2*a);
    const wave=2.67*Math.sin(t*5+side)+2.19*Math.sin(t*10)+1.85*Math.cos(t*7.2);
    const lip=sat(Math.min(n,180-n)/13);
    const rad=108+wave+rand(-.91,.73)-14*(1-lip)**2;
    shape.push(point(t,rad));
  }
  g.beginPath();g.moveTo(-2,0);
  g.bezierCurveTo(22,4,65,4+side*4,...shape[0]);
  for(const p of shape)g.lineTo(...p);
  g.bezierCurveTo(77,-5-side*4,25,-2,-2,0);g.closePath();
  const skin=g.createRadialGradient(-12,-19,8,2,2,118);
  const tones=side?['#516334','#719242','#758c43','#71452f']:['#53652f','#869a48','#99a456','#835938'];
  for(const [i,t] of [0,.54,.88,1].entries())skin.addColorStop(t,tones[i]);
  g.fillStyle=skin;g.fill();g.clip();
  // Mottled waxy flesh, edge bruises and tiny rain beads.
  for(let j=0;j<93;j++){
    const t=rand(0,tau),r=rand(12,117),[x,y]=point(t,r);
    const radius=rand(3,29)*(r>94?.56:1);
    const stain=g.createRadialGradient(x,y,0,x,y,radius);
    stain.addColorStop(0,pick(r>89?['#76341d58','#65702789','#c9a949a8']:['#40442236','#27412641','#dfda6445','#ccd77c2e']));
    stain.addColorStop(1,'#18240000');
    rect(stain,x-radius,y-radius,radius*2,radius*2);
  }
  for(let j=0;j<14;j++){
    const t=a+(tau-2*a)*(j+.41)/14+rand(-.063,.033);
    const bend=rand(-.142,.092),shade=rand(.82,1.14);
    const at=(d,s=0)=>point(t+bend*Math.sin(d/168*Math.PI)+s,d);
    for(let i=1;i<=6;i++){
      const d=i*12;
      for(const dir of [-1,1]){
        const v=dir*rand(.12,.249);
        const vein=[at(d),at(d+11,v*.26),at(d+19,v*.67),at(d+27,v)];
        line('#39582781',1.31,vein);
        line('#d1d46b68',.566,vein.map(([x,y])=>[x-.671,y+.291]));
      }
    }
    const midrib=Array.from({length:10},(_,i)=>at(i*11.54));
    line('#3b482498',2.352*shade*sz,midrib);
    line('#c5d476a8',1.095*shade,midrib.map(([x,y])=>[x-.84,y+.73]));
  }
  line('#ae863481',1.674,shape);
  for(let j=0;j<120;j++){
    const [x,y]=point(rand(0,tau),rand(18,109)),s=rand(.32,1.71);
    ellipse(pick(['#e4e89c64','#71443597','#203b1d86']),x,y,s*rand(.89,2.1),s,rand(0,tau));
  }
  for(let j=0;j<(side?5:12);j++){
    const [x,y]=point(rand(0,tau),rand(31,83)),s=rand(.82,3.719);
    ellipse('#233719b1',x+.31*s,y+.26*s,s,s*.86);
    ellipse('#a4bf8998',x,y,s,s*.87);
    ellipse('#e3f5d6e8',x-.397*s,y-.38*s,s*.317,s*.241);
  }
  g.globalCompositeOperation='destination-out';
  for(let j=0;j<6;j++){
    const [x,y]=point(rand(0,tau),rand(87,110)),s=rand(1.33,4.114);
    ellipse('#fff',x,y,s*rand(.6,1.4),s*.73,rand(0,tau));
  }
  g.restore();
}
function signs(i){
  // 512 × 256 source tiles; retain a gutter against atlas bleeding.
  if(i===0){
    g.translate(24,48);g.transform(.96,-.082,-.044,.98,0,0);
    text('DREAM  IN','#faf6e9',243,35,135,'Caveat',447,700);
    text('GREEN','#fffbea',285,138,140,'Caveat',415,700);
    line('#ddd5ae',7,[[47,189],[234,198],[409,194],[479,183]]);
    for(let n=0;n<27;n++){const x=rand(80,428),y=rand(171,201);line('#dec5986f',rand(1,5),[[x,y],[x,y+rand(2,27)]])}
    return;
  }
  if(i===1){
    rect('#33574e',0,0,W,H);stroke('#e5e3d3',12,12,W-24,H-24,6);
    text('HILL ST','#eeebd4',230,85,110);text('NORTH PARK','#c0d0be',219,176,77); 
    line('#ebe9d3',12,[[405,196],[405,62]]);line('#ebe9d3',12,[[368,97],[405,57],[444,97]]);
  }else if(i===2){
    rect('#a28f71',0,0,W,H);rect('#7f3629',0,62,W,132);
    text('R I V E R S I D E','#2d3730',256,36,49);text('GARAGE','#efe5c2',256,134,157);
    text('SERVICE   •   TIRES   •   TOW','#372417',256,229,35);
  }else if(i===3){
    text('HOLLIS & SONS','#ede2c9',256,87,105,'Bebas Neue',484);
    line('#eddcbc',5,[[18,146],[493,146]]);text('FOUNDRY','#fbf3d9',256,205,94,'Bebas Neue',463);
  }else if(i===4){
    rect('#344452',0,0,W,H);stroke('#bdc6b7',12,12,W-24,H-24,7);
    text('P','#d4e3d8',104,139,239,'Bebas Neue',185);
    text('HILL ST','#d7d9ca',332,94,83);text('GARAGE','#dfdec1',337,160,79);
  }else if(i===5){
    rect('#dbd9cc',0,0,W,H);stroke('#413e33',10,10,W-20,H-20,7);
    text('LIMIT','#3a3834',256,53,72,'Barlow Condensed',421,700);
    text('25','#262c2a',256,165,190,'Barlow Condensed',395,700);
  }else if(i===6){
    rect('#2f493e',0,0,W,H);stroke('#c3c6b3',9,9,W-18,H-18,6);
    text('HILL','#d8dfce',191,133,158,'Barlow Condensed',318,700);
    text('ST','#c4c6bf',421,103,90,'Barlow Condensed',101,600);
    text('200','#bdd0ba',424,173,54,'Barlow Condensed',117);
  }else if(i===7){
    seedPacket();
  }else if(i===8){
    rect('#dfd2ad',0,0,W,H);rect('#783424',13,17,W-26,67);text('NOTICE','#f1e7cd',256,55,72);
    text('ROAD CLOSED','#342e1f',256,138,84);
    text('FLOOD DAMAGE','#634f38',256,207,54);
  }else if(i===9){
    rect('#9e935a',0,0,W,H);
    ellipse('#ddba75',371,101,93,78);
    for(let k=0;k<30;k++){const a=rand(32,W-10),b=rand(82,212);poly(pick(['#34493e','#415841','#5a6847']),[[a-53,211],[a,b-61],[a+31,217]])}
    text('THE   CONSERVATORY','#f3e5b7',255,45,56);
    rect('#243f35',0,185,W,H-185);text('S P R I N G   F A I R','#d0cfaf',255,222,48);
  }else if(i===10){
    rect('#bfb591',0,0,W,H);stroke('#415945',11,11,W-22,H-22,8);
    text('C I T Y    S E R V I C E','#374133',256,55,43);
    text('NO DUMPING','#384a34',256,135,90);text('555   08   21','#473f32',256,206,44);
  }else if(i===11){
    const p=Array.from({length:8},(_,j)=>[256+241*Math.cos((j+.5)*tau/8),128+126*Math.sin((j+.5)*tau/8)]);
    poly('#973f30',p);line('#e8ddae',8,p,true);text('STOP','#f5eeda',256,135,129,'Barlow Condensed',410,700);
  }else if(i===12){
    rect('#485540',0,0,W,H);stroke('#e5cea6',10,10,W-20,H-20,5);stroke('#d7c296',18,18,W-36,H-36,2);
    text('NORTH','#e8ddc0',256,78,78,'Bodoni Moda',422,700);text('P A R K','#d6c784',256,171,93,'Bodoni Moda',436,700);
  }else if(i===13){
    rect('#2f463d',0,0,W,H);stroke('#c4ccb9',9,9,W-18,H-18,5);text('WILLOW','#d2ddce',202,129,114,'Barlow Condensed',333,600);
    text('ST','#c4c6bf',437,110,78,'Barlow Condensed',84,600);text('100','#bdcfc2',441,172,49,'Barlow Condensed',86);
  }else if(i===14){
    lilyPlate(0);lilyPlate(1);return;
  }else{
    rect('#394342',0,0,W,H);stroke('#aaa183',12,12,W-24,H-24,5);
    text('RIVERTON','#e3ddbd',256,88,113,'Bebas Neue');
    text('PRINT  •  BINDERY','#ccb385',256,188,62,'Bebas Neue');
  }
  grunge(1.7);
}
// Fallen birch and chestnut leaves, viewed at ground level. Preserve the
// neighbouring atlas cells' random streams while refining a single motif.
function isolated(fn){
  const before=seed;
  g.save();fn();g.restore();
  seed=before;
}
function fallenLeaf(amber){
  const spots=Array.from({length:7},()=>rand(.23,.71));
  isolated(()=>{
    const sides=[[],[]],bend=t=>Math.sin(4.33*t)*(amber?11.2:-9.75);
    const width=t=>Math.max(0,Math.sin(t*Math.PI))**(amber?.82:.933)
      *(amber?83:58)*(1.07-.286*t);
    g.translate(183,191);g.rotate(-.751);
    g.lineJoin='round';
    const bark=amber?'#6a4520':'#6a693a';
    line(bark,5.3,[[-209,0],[-162,5],[-136,0]]);
    line('#d5b468',2.4,[[-209,1],[-167,3],[-134,2]]);
    for(let i=0;i<2;i++){
      const sign=i===0?-1:1;
      for(let j=0;j<=126;j++){
        const t=j/126;
        const tear=i===1&&j>88&&j<94?.79:1;
        const tooth=rand(.981,1.022)-(j%3===0?.077:0);
        sides[i].push([-158+368*t,bend(t)+sign*width(t)*tooth*tear]);
      }
    }
    const p=sides[0].concat(sides[1].slice().reverse());
    poly(bark,p);g.clip();
    grad(amber?['#62401d','#b88e44','#d3ac5b','#9e6d32','#704622']:
      ['#404929','#8e974e','#b1ae60','#606933','#3e452c'],-187,-108,406,206,27);
    for(let j=0;j<90;j++){
      const x=rand(-160,205),y=rand(-77,74);
      ellipse(pick(['#5d482b3d','#55341a33','#26331d2e','#d4c68c50']),x,y,rand(1.7,17),rand(1.6,8),rand(-1,1));
    }
    for(const t of spots)ellipse('#a86633a6',-158+t*368,bend(t)+width(t)*rand(-.79,.89),rand(1.7,5.4),rand(2,7),.257);
    const rib=Array.from({length:49},(_,i)=>[-160+371*i/48,bend(i/48)]);
    const underside=rib.map(([x,y])=>[x,y+1.9]);
    line('#513519bf',4.2,underside);line('#ebcf82',2.9,rib);
    for(let side of [-1,1]){
      for(let j=0;j<13;j++){
        const t=.032+j*.061+(side<0?.021:0);
        const x=-158+t*368,y=bend(t),u=t+.126;
        const end=-158+368*u,v=bend(u)+side*width(u);
        const mid=[x+16,y*.58+v*.42];
        line('#59432292',2.65,[[x,y+1],[mid[0],mid[1]+1],[end,v+1]]);
        line('#e4d985b0',1.64,[[x,y],mid,[end,v]]);
        line('#d1bd7f72',.9,[mid,[mid[0]+5,v*.72+mid[1]*.28]]);
      }
    }
    for(let i=0;i<310;i++){
      const x=rand(-160,205),y=rand(-77,74);
      ellipse(pick(['#3727197e','#a34e213b','#d3ba6462']),x,y,rand(.39,2.1),rand(.52,3.8));
    }
    line('#62422394',5,p,true);
    for(const [x,y,r] of [[-72,27,6.8],[34,-18,4.7],[64,-14,2.5]]){
      ellipse('#311d1a90',x+2.7,y+2,r,r*.81);
      ellipse('#afb68876',x,y,r,r*.8);ellipse('#f6f7dcda',x-1.6,y-2.1,r*.48,r*.24,-.26);
    }
    g.globalCompositeOperation='destination-out';
    for(let i=0;i<56;i++){
      const t=rand(),s=pick([-1,1]);
      ellipse('#111',-158+t*368,bend(t)+s*width(t)*rand(.827,1.08),rand(1.2,6.9),rand(1.4,4.8));
    }
  });
}
function parkBulletin(){
  isolated(()=>{
    // Local letterpress woodcut of the conservatory, before its glass fell.
    const ink='#444534';
    rect('#e3d6af',44,93,191,131);
    rect(ink,48,98,179,93);
    grad(['#a39c79','#d6c6a1'],52,101,171,85);
    for(let i=0;i<21;i++){
      const x=rand(47,218),y=rand(123,142);
      ellipse('#605d45',x,y,rand(6,13),rand(4,13));
    }
    rect('#514d38',82,137,123,40);
    poly('#c5b88d',[[73,142],[106,113],[168,113],[210,142]]);
    for(let j=0;j<6;j++){
      const x=88+j*19;
      line(ink,2.1,[[x,142],[104+j*13,114]]);
      rect('#ab9c75',x,144,14,24);
      rect(ink,x,155,15,2);
    }
    for(const x of [70,73,203,207]){
      line(ink,2.1,[[x,143],[139+(x>120?4:0),107]]);
    }
    poly(ink,[[114,174],[114,138],[141,115],[166,138],[166,174]]);
    poly('#cfb886',[[118,168],[118,139],[141,119],[162,139],[162,168]]);
    rect(ink,134,144,14,24);ellipse(ink,141,133,4,4);
    for(let i=0;i<16;i++)line('#685b4396',.92,[[51,104+i*5],[222,104+i*5]]);
    text('NORTH PARK',ink,140,207,31,'Bebas Neue',177);
    rect('#d6cba8',237,99,91,67);
    text('SPRING FAIR',ink,281,126,22,'Barlow Condensed',83,700);
    text('SUNDAY',ink,281,151,24,'Bebas Neue',79);
    for(let i=0;i<82;i++){
      const x=rand(47,325),y=rand(29,335);
      ellipse('#725a3421',x,y,rand(1,7),rand(1.3,9),rand(-.73,.75));
    }
    line('#f3e8b87a',3,[[36,193],[329,181]]);
    line('#54473366',4,[[36,196],[329,184]]);
  });
}
function marks(i){
  if(i===0){
    poly('#d5c9a8',[[30,17],[337,27],[354,252],[330,361],[28,347]]);
    text('Evening News','#36362b',190,60,44,'Eczar',309,600);
    rect('#34382d',42,82,284,4);rect('#71746a',52,101,123,104);
    for(let a=0;a<3;a++)for(let y=101;y<335;y+=8)if(a>1||y>210)rect('#41392ec0',43+96*a,y,rand(45,90),rand(1.9,4.2));
    parkBulletin();
    line('#efe6c0',4,[[170,18],[180,354]]);return;
  }
  if(i===1||i===2){
    fallenLeaf(i===1);
    return;
  }
  if(i===3||i===4){
    if(i===3)rect('#25262114',2,2,W-4,H-4);
    cracks(rand(105,235),rand(128,235),i===4?16:9,149,i===4?1.32:1);return;
  }
  if(i===5||i===6||i===10||i===11||i===13||i===15){
    const green=i===10||i===11,drip=i===6||i===10||i===13;
    for(let k=0;k<1500;k++){
      const x=rand(8,W-8),y=rand(6,H-6),a=(x-W/2)/(W/2),b=drip?y/H:(y-H/2)/(H/2);
      let f=sat(1-Math.hypot(a,b));
      if(rand()>f*1.6)continue;
      let rx=rand(1,27)*(.23+.82*f),ry=rand(1,31)*(.3+.81*f);
      if(drip){rx*=.54;ry*=2.6;}
      const col=green?pick(['#303a1dde','#56602cd5','#7986458f','#465129c7']):i===6?
        pick(['#27291dbb','#221d1396','#4c412786']):i===15?pick(['#45433851','#32271e3d','#23211d59']):pick(['#4d2e1f99','#8339199a','#ab5e2e8a','#783415a4']);
      ellipse(col,x,y,rx,ry,rand(-.067,.067));
    }
    return;
  }
  if(i===7){
    function crack(x,y,a,s,d){
      for(let k=0;k<8;k++){
        const theta=a+rand(-.62,.62),l=rand(.55,1.3)*s;
        const u=x+l*Math.cos(theta),v=y+l*Math.sin(theta);
        const thickness=d*(1-.072*k);
        line('#5a4a3638',thickness*2.52,[[x,y],[u,v]]);
        line('#e1d7b279',thickness*.74,[[x-1.6,y-2.1],[u-1.6,v-2.1]]);
        line('#443930ae',thickness*1.41,[[x,y],[u,v]]);
        line('#1e1b14cb',thickness*.59,[[x,y],[u,v]]);
        if(rand()<.19&&d>1.3)crack(u,v,a+rand(-1.3,1.3),s*.61,d*.46);
        x=u;y=v;
      }
    }
    for(let a=0;a<3;a++)crack(183,170,rand(0,.4)+a*tau/3,22,3.8);return;
  }
  if(i===8||i===9) {
    for(let k=0;k<5;k++){const a=rand(11,38);rect(i===8?'#d8c178d4':'#e3dfc5cc',a,rand(21,51),W-a-rand(21,42),H-rand(79,106))}
    g.globalCompositeOperation='destination-out';
    for(let k=0;k<690;k++)ellipse('#525147e0',rand(12,W-12),rand(13,H-13),rand(1,5),rand(1,21),rand(-.33,.33));
    return;
  }
  if(i===12) {
    // The notebook in the side pocket is open on today's drawing. A
    // giraffe's two short horns poke out above the treetops and rain beads
    // on the unprotected corner. Draw in paper coordinates, not screen space.
    rect('#ecdfc3',13,11,W-28,H-25);
    for(let y=63;y<363;y+=23)rect('#8daca49c',27,y,W-55,1.3);
    rect('#b46b6a8c',54,23,1.9,H-42);
    ellipse('#d8ad4c',106,91,31,25);
    for(let a=0;a<12;a++)line('#c9a33d',5,[[106+Math.cos(a*tau/12)*38,91+Math.sin(a*tau/12)*32],[106+Math.cos(a*tau/12)*57,91+Math.sin(a*tau/12)*45]]);
    line('#9a693d',9,[[216,87],[208,53]]);
    line('#925f3a',8,[[244,84],[252,47]]);
    ellipse('#6b442b',207,51,10,7);ellipse('#6d4228',253,46,9,8);
    poly('#c7954c',[[213,88],[179,72],[164,75],[179,92],[211,99]]);
    line('#a86a35',43,[[181,265],[206,179],[225,98]]);
    line('#da9d40',33,[[180,264],[206,179],[225,98]]);
    ellipse('#c49a46',177,261,69,34);
    ellipse('#d69d4c',236,93,42,24,.25);
    ellipse('#ae723e',271,106,22,12,.27);
    ellipse('#302815',249,88,5,4);ellipse('#553725',283,103,3.8,2.1);
    line('#5c3c28',2.5,[[263,111],[271,114],[285,112]]);
    for(const x of [134,147,211,223])line('#936f37',10,[[x,260],[x+8,329]]);
    for(let a=0;a<18;a++)ellipse('#895226',rand(120,226),rand(241,277),rand(3,10),rand(4,9),rand(-1,1));
    for(let y=113;y<223;y+=17)ellipse('#895226',219-(y-113)*.218+6*Math.sin(y*.18),y,10,rand(3,7));
    for(const [x,y,r,pine] of [[143,191,54,0],[268,188,51,1],[72,225,42,1],[322,223,43,0],[211,253,36,0]]){
      const fg=pine?'#456e3e':'#758648',bg=pine?'#577a40':'#8c9952';
      line('#784832',9,[[x+3,312],[x-3,255],[x+1,y]]);
      line('#86643e',5,[[x,y+63],[x-23,y+29]]);
      for(let j=0;j<5;j++){
        const a=tau*j/5-.123;
        ellipse(bg,x+Math.cos(a)*r*.56,y+Math.sin(a)*r*.43,r*.59,r*.47,a*.7);
      }
      ellipse(fg,x-2,y+5,r*.86,r*.56,-.11);
      line('#36552f93',2.7,Array.from({length:12},(_,k)=>[x-r*.72+k*r*.125,y+9*Math.sin(k*2.4)]));
    }
    for(const [x,y,r] of [[336,42,9],[319,65,6],[340,124,5],[309,132,3]]){
      ellipse('#916b4685',x+2,y+2,r,r*.79,.33);
      ellipse('#b7c8bbd1',x,y,r*.94,r*.74,.33);
      ellipse('#fffff2fc',x-r*.37,y-r*.35,r*.32,r*.19,-.5);
    }
    return;
  }
  if(i===14){
    for(let j=0;j<33;j++)ellipse('#c4b391ce',rand(46,345),rand(46,341),rand(3,19),rand(2,6),rand(-1,1));
  }
}
function plates(i){
  const numbers=['891 • VEL','4D8 • 113','JWA • 257','B75 • 264','K38 • 841','638 • CLM',
    'RW6 • 937','156 • ADM','997 • HLL','BX2 • 087','F18 • 451'];
  if(i<numbers.length){
    const warm=[1,4,8].includes(i),dark=[6,10].includes(i);
    const base=dark?'#34545b':warm?'#ddbb79':'#d6d8d1';
    const ink=dark?'#e4dfcd':warm?'#343329':'#273b48';
    rect(base,0,0,W,H);
    stroke(ink,5,4,W-10,H-8,2);
    grad(['#ffffff32','#ffffff00','#321e185d'],5,5,W-10,H-10);
    text(warm?'H A R B O R':dark?'R I V E R T O N':'N O R T H W E S T',ink,W*.5,17,18,'Barlow Condensed',171,600);
    text(numbers[i],ink,W*.5,57,60,'Bebas Neue',205,400);
    for(const x of [19,W-19])for(const y of [16,H-16]){
      ellipse('#e7dfc94f',x+2,y+2,4.7,4.7);
      ellipse('#33291b',x,y,4.5,4.3);
      line('#776543',1.8,[[x-2,y+2],[x+2,y-2]]);
    }
    rect('#876331',W-37,H-24,23,13);
    text('06','#d7c698',W-25,H-18,12,'Barlow Condensed',21,600);
    grunge(i===7?1.32:.57);
  }else if(i===11){
    stroke('#313331',4,4,W-8,H-8,3);
    text('HILL DISTRICT','#242b2a',W*.5,32,48,'Bebas Neue',231);
    text('C  A  B  S','#242b2a',W*.5,74,40,'Bebas Neue',209);
  }else if(i===12){
    rect('#314c51',0,0,W,H);stroke('#bdbbad',5,4,W-10,H-8,3);
    text('RIVERTON','#e8e4ce',W*.5,34,52,'Bebas Neue',224);
    text('MUNICIPAL  WORKS','#c5c6ae',W*.5,75,27,'Barlow Condensed',225,700);
    grunge(.58);
  }else if(i===13){
    rect('#cdc782',0,0,W,H);stroke('#424532',7,7,W-14,H-14,4);
    text('NORTH PARK','#353a32',W*.5,31,37,'Bebas Neue',212);
    text('PASS   1403','#30372b',W*.5,67,42,'Bebas Neue',200);
  }else if(i===14){
    rect('#8f5a2c',0,0,W,H);text('PAY HERE','#e6ce93',W*.5,H*.5,59,'Bebas Neue',221);
    grunge(.38);
  }else{
    rect('#313733',0,0,W,H);stroke('#ece3bd',7,7,W-14,H-14,2);
    text('DOWNTOWN','#ebe5c7',W*.5,35,43,'Bebas Neue',204);
    text('R A I L   L I N E','#e6e2d4',W*.5,73,28,'Bebas Neue',195);
    grunge(.45);
  }
}
// Sealed beams, ribbed turn indicators, rear reflectors and one failed lens.
// The silver and amber bowls are drawn behind the Fresnel flutes. No source
// images, logos or albedo sampled from existing cars.
function optics(i){
  const front=i===0||i===3;
  const bowl=(x,y,w,h,red=false)=>{
    g.save();g.beginPath();g.rect(x,y,w,h);g.clip();
    grad(red?['#32120a','#a5381b','#662312','#a83d21','#53180c']:
      ['#40423f','#959c92','#e9e9d8','#7d8277','#c8be97','#7d785e'],x,y,w,h);
    const cx=x+w*.498,cy=y+h*.485;
    for(let k=0;k<54;k++){
      const a=k*tau/54,b=a+tau/54;
      const pt=(t,s)=>[cx+Math.cos(t)*w*s,cy+Math.sin(t)*h*s];
      poly(k%2?'#10131036':'#fffac830',[pt(a,.087),pt(b,.087),pt(b,.724),pt(a,.724)]);
    }
    const s=red?'#641207':'#514c3b';
    for(let j=0;j<4;j++){
      g.beginPath();g.strokeStyle=j%2?'#2418073a':'#fffbe89d';g.lineWidth=1.97;
      g.ellipse(cx,cy,w*(.184+j*.093),h*(.184+j*.093),0,0,tau);g.stroke();
    }
    ellipse(s,cx,cy,w*.092,h*.117);
    ellipse(red?'#a32a0f':'#e0dbb7',cx,cy-2,w*.077,h*.089);
    rect('#efdeac8f',cx-w*.146,cy-2,w*.295,3);
    for(let x0=x+1;x0<x+w;x0+=5.84){
      rect('#2823147f',x0,y,1.3,h);
      rect('#fffde52d',x0+1.66,y,2.1,h);
    }
    for(let y0=y+1;y0<y+h;y0+=12.6){
      rect('#241e175e',x,y0,w,1.24);rect('#fffcd238',x,y0+1.36,w,1.44);
    }
    g.restore();
  };
  const amber=(x,y,w,h)=>{
    grad(['#4d291a','#cb6b20','#d68b37','#75431b','#462611'],x,y,w,h);
    for(let i=1;i<w-3;i+=4){
      rect('#2b160a8a',x+i,y,1.41,h);rect('#f4bf7799',x+i+1.67,y,1.41,h);
    }
    for(let j=1;j<h-1;j+=6.171)rect('#44291360',x,y+j,w,1.21);
  };
  rect('#252622',0,0,W,H);
  if(i===2){
    bowl(2,0,W-4,H);
    // The full tile is projected onto a circular face by the mesh.
    for(let x=14;x<W;x+=21){
      rect('#dce5d551',x,0,4.2,H);
      rect('#1f2c234f',x+4.31,0,2.86,H);
    }
  }else if(front){
    bowl(2,4,126,H-8);bowl(131,4,119,H-8);
    amber(254,4,W-258,H-8);
    rect('#3f403c',250,3,4,H-4);
    if(i===3){
      const p=[[8,0],[104,0],[124,21],[114,29],[153,32],[172,68],[143,94],[192,107],[160,128],[33,133],[41,110],[9,96]];
      poly('#24251f',p);
      line('#cbc7ae',2.52,p);
      poly('#645f4d',[[53,15],[98,22],[65,52],[85,65],[71,70],[45,39]]);
      ellipse('#161712',100,67,22,17);
      line('#86512e',3.65,[[76,66],[55,87],[53,107]]);
      cracks(193,71,7,59,.96);
    }
  }else{
    bowl(3,3,126,H-6,true);bowl(132,3,116,H-6,true);
    amber(251,3,W-254,64);
    bowl(252,71,64,H-75,false);
    for(let y=9;y<H;y+=16){
      rect('#8c20168f',3,y,244,5);
      rect('#ff5a384f',3,y+5,244,1.6);
    }
  }
  grad(['#090a0d9b','#34363046','#edf3f228','#faffef13','#59513d09'],2,0,W-4,H*.354);
  for(const a of [7,H-15]){
    rect('#1a1d1b73',2,a,W-4,2.51);
    rect('#edeeb38f',2,a+2.7,W-4,2.89);
  }
  for(const x of [12,242,W-13])for(const y of [16,H-17]){
    ellipse('#372f22b9',x,y,4.1,4.1);ellipse('#a2a186',x,y-1,2.1,1.82);
  }
  stroke('#22282690',2.53,2.53,W-5,H-5,4.17);
  streaks(27,.42);spray(.218);
}
function sidewall(){
  const cx=W*.5,cy=H*.5,R=W*.486;
  const shade=g.createRadialGradient(cx,cy,R*.52,cx,cy,R);
  for(const [t,col] of [[0,'#262724'],[.16,'#3b3d34'],[.23,'#20211e'],[.31,'#454640'],
    [.37,'#2d312d'],[.61,'#3d3f38'],[.72,'#393c35'],[.87,'#272b27'],[1,'#20251e']])shade.addColorStop(t,col);
  rect(shade,0,0,W,H);
  const at=(a,k)=>[cx+Math.cos(a)*k*R,cy+Math.sin(a)*k*R];
  for(const r of [.628,.648,.668,.708,.723,.899,.925,.943,.974]){
    for(const dy of [-1,1]){
      g.beginPath();g.strokeStyle=dy<0?'#141713b5':'#76746a80';
      g.lineWidth=1.201;g.arc(cx,cy+dy*.49,r*R,0,tau);g.stroke();
    }
  }
  for(let i=0;i<176;i++){
    const a=i/176*tau;
    line('#10131097',1.814,[at(a,.957),at(a+.026,.998)]);
    line('#62615882',1.519,[at(a+.008,.96),at(a+.031,.997)]);
    if(i%3===0)line('#827d6a64',1.538,[at(a,.673),at(a+.023,.708)]);
  }
  function letters(str,mid,span,size){
    const n=str.length;
    for(let i=0;i<n;i++){
      const angle=mid+span*((i+.5)/n-.5),[x,y]=at(angle,.815);
      g.save();g.translate(x,y);g.rotate(angle+Math.PI*.5);
      for(const [dx,dy,col] of [[1.117,1.617,'#11140fcc'],[-.883,-.607,'#89887a99'],[0,0,'#52534a']])
        text(str[i],col,dx,dy,size,'Barlow Condensed',size*.841,700);
      g.restore();
    }
  }
  letters('R I V E R T O N',-tau*.25,1.524,23.5);
  letters('ALL WEATHER',tau*.25,1.397,19.5);
  letters('225 / 75   R 15',0,1.12,12.891);
  letters('RADIAL   6 PLY',tau*.5,1.11,12.891);
  for(let i=0;i<37;i++){
    const a=rand(0,tau),r=rand(.64,.938);
    const p0=at(a,r),p1=at(a+rand(-.009,.017),r+.028),p2=at(a+rand(-.022,.025),r+.051);
    line('#16191368',rand(.87,1.58),[p0,p1,p2]);
  }
  for(let i=0;i<200;i++){
    const [x,y]=at(rand(.249,3.126),rand(.637,.951));
    ellipse(pick(['#846a4f86','#947b6053','#b7ab8d55']),x,y,rand(.4,2.1),rand(.4,1.6));
  }
  spray(.16);
}
// One folded wire weave; repeats in both axes without visible edge strands.
function mesh(){
  const u=W/6,v=H/4;
  for(let i=-1;i<7;i++){
    const points=[];
    for(let j=-1;j<5;j++){
      const x=u*i,y=v*j;
      points.push([x-1.6,y-2.071],[x+2.331,y+2.217],
        [x+u*.5-1.447,y+v*.5-2.078],[x+u*.5+1.103,y+v*.5+.4],
        [x+u*.5-.955,y+v*.5+2.461]);
    }
    for(const strand of [points,points.map(([x,y])=>[u*i*2-x,y])]){
      line('#2c2d26',4.01,strand);
      line('#726752',2.82,strand.map(([x,y])=>[x-.245,y-.428]));
      line('#b5ac95',1.22,strand.map(([x,y])=>[x-.532,y-.911]));
    }
    for(let j=0;j<4;j++){
      const x=(i+.5)*u,y=v*(j+.5);
      line('#341e14',4.109,[[x+2.082,y-2.026],[x-1.339,y+.343],[x-3.24,y+3.294]]);
      line('#966742',2.35,[[x+2.282,y-2.52],[x-1.751,y-.532],[x-3.24,y+2.262]]);
    }
  }
}

// The old print shop used to supply the conservatory and the streetcar
// line. Two-ink posters, uncoated stock, a weathered station clock and an
// arrivals sheet share this small cutout atlas. Draw at final print size.
function headOfFlower(x,y,r,turn){
  g.save();g.translate(x,y);g.rotate(turn);
  for(let pass=0;pass<2;pass++){
    for(let n=0;n<14;n++){
      const a=tau*(n+.43*pass)/14;
      g.save();g.rotate(a);
      const h=r*rand(.88,1.14)*(pass?.86:1);
      const p=[[-r*.143,0],[-r*.203,-h*.689],[r*.057,-h],[r*.214,-h*.578],[r*.1,0]];
      poly(pass?'#d5a040':'#a3682f',p);
      line('#82572f',1.31,[[0,-h*.409],[r*.055,-h*.863]]);
      g.restore();
    }
  }
  ellipse('#553724',0,0,r*.481,r*.48);
  for(let j=0;j<93;j++){
    const t=j*2.39,d=Math.sqrt(j/93)*r*.456;
    ellipse(j>66?'#b47931':'#7b5834',Math.cos(t)*d,Math.sin(t)*d,1.214,1.307);
  }
  g.restore();
}
function bloomPrint(){
  const ink='#29493e',paper='#e9d8b0',mint='#849176';
  rect(paper,0,0,W,H);stroke(ink,15,15,W-30,H-30,4);stroke(ink,21,21,W-42,H-42,1.3);
  text('R I V E R T O N',ink,160,40,20,'Barlow Condensed',231,700);
  rect(ink,25,61,270,236);ellipse('#a4aa78',160,177,119,107);
  ellipse('#e3bb5a',193,135,47,47);
  for(let i=0;i<18;i++){
    const x=42+i*13.85,base=215+rand(-32,14);
    poly(i%2?mint:'#697e62',[[x-15,249],[x,base],[x+17,249]]);
  }
  for(const s of [-1,1]) {
    const x=v=>160+s*v;
    for(const z of [0,6]){
      line(paper,z?1.4:3.3,[[x(0),114+z],[x(6),124+z],[x(38),142+z],[x(60),166+z],
        [x(73),195+z],[x(118),217+z],[x(118),244]]);
    }
    for(const [w,h] of [[6,127],[24,138],[38,147],[59,169],[74,197],[94,211]]){
      line(ink,2.4,[[x(w),h],[x(w),262]]);
    }
    line(paper,2.2,[[x(0),166],[x(58),166]]);
    line(paper,2.8,[[x(0),195],[x(75),195]]);
    line(ink,5.6,[[x(57),292],[x(67),248],[x(86),206]]);
    for(const [px,py,a] of [[41,264,s*.53],[86,245,-s*.43],[96,271,-s*.69]]){
      ellipse(ink,x(px),py,31,9,a);
      line(mint,1.7,[[x(px-22),py-22*Math.sin(a)*s],[x(px+22),py+22*Math.sin(a)*s]]);
    }
  }
  rect(ink,145,204,30,51);line(paper,2.3,[[160,209],[160,254]]);
  line(paper,3,[[160,117],[160,97]]);ellipse(paper,160,95,3.8,3.8);
  headOfFlower(76,208,37,-.163);headOfFlower(242,211,42,.102);
  headOfFlower(137,258,26,.438);headOfFlower(213,273,21,-.217);
  text('SPRING FAIR',ink,160,338,82,'Bebas Neue',258);
  line('#96632e',3,[[30,378],[290,378]]);
  text('T H E   C O N S E R V A T O R Y',ink,160,402,23,'Barlow Condensed',259,700);
}
function railPrint(){
  const ink='#263b47',pale='#e2d5b3',blue='#658790',red='#a75134';
  rect(ink,0,0,W,H);rect(pale,13,16,294,416);
  rect(blue,21,23,278,318);ellipse('#decfae',134,126,79,79);
  poly('#a3b4a1',[[21,219],[21,137],[86,92],[159,173],[221,125],[299,208],[299,246]]);
  for(let k=0;k<15;k++){
    const x=k*18+22,top=rand(141,198);
    rect(k%2?'#5c7978':'#3e5a59',x,top,rand(12,21),218-top);
    if(k%4===0)rect('#374f50',x+2,top-12,9,13);
  }
  poly('#687b52',[[21,180],[299,225],[299,319],[21,314]]);
  poly('#a2a577',[[21,237],[299,247],[299,335],[21,332]]);
  poly(ink,[[21,264],[299,297],[299,341],[21,341]]);
  const wire=[[21,116],[228,68],[298,44]];
  line(ink,2.6,wire);line(ink,4.5,[[184,143],[139,91]]);
  poly(ink,[[34,181],[68,149],[223,132],[277,156],[277,289],[68,263],[34,240]]);
  poly(red,[[42,190],[74,168],[212,157],[266,171],[266,279],[76,256],[42,235]]);
  for(let j=0;j<6;j++){
    const x=79+j*21;
    rect(pale,x,173-(x-79)*.069,16,34+(x-79)*.072);
    rect(blue,x+3,176-(x-79)*.069,13,27+(x-79)*.072);
  }
  rect(pale,213,167,47,47);rect(blue,218,170,39,39);rect(ink,235,166,3,47);
  line(pale,4.2,[[48,215],[76,219],[266,230]]);
  ellipse(ink,93,262,16,18);ellipse(ink,189,272,18,19);
  ellipse(blue,93,262,6,6);ellipse(blue,189,272,6,7);
  for(const x of [214,252])ellipse(pale,x,252,4.8,5.4);
  text('7',ink,234,244,27,'Bebas Neue',22);
  rect(ink,21,23,278,43);
  text('N O R T H   P A R K',pale,160,44,35,'Barlow Condensed',266,700);
  text('HILL STREET',ink,160,376,58,'Bebas Neue',264);
  text('V I A   W I L L O W',red,160,411,21,'Barlow Condensed',253,700);
}
function shopPrint(){
  const ink='#542d27',red='#98482e',paper='#efe0b7',tan='#c99f66';
  rect(paper,0,0,W,H);stroke(ink,12,12,W-24,H-24,3);stroke(ink,24,24,W-48,H-48,2);
  text('RIVERTON',ink,160,64,62,'Bodoni Moda',252,700);
  text('P R I N T   ·   B I N D E R Y',red,160,104,23,'Barlow Condensed',247,700);
  for(const y of [125,328])line(ink,3.5,[[34,y],[286,y]]);
  ellipse(tan,160,224,91,91);
  for(let i=0;i<36;i++){
    const a=i*tau/36,p=r=>[160+r*Math.cos(a),224+r*Math.sin(a)];
    line(paper,1.17,[p(45),p(88)]);
  }
  poly(ink,[[64,299],[86,284],[92,223],[113,245],[109,281],[166,281],[150,196],[182,189],
    [206,284],[245,298],[245,306],[64,306]]);
  for(let k=0;k<2;k++){
    const x=143+k*9;
    ellipse(ink,x,225,47,54);ellipse(tan,x,225,38,46);
    for(let i=0;i<8;i++)line(ink,6,[[x,225],[x+38*Math.cos(i*tau/8),225+47*Math.sin(i*tau/8)]]);
    ellipse(ink,x,225,12,12);
  }
  line(ink,9,[[146,223],[207,194],[247,190],[249,173]]);
  line(red,12,[[233,172],[265,167]]);
  line(ink,5,[[152,225],[86,171],[78,164]]);rect(ink,55,156,56,11);
  text('LETTERPRESS',red,160,366,56,'Bebas Neue',253);
  text('BOOKS    TICKETS    CARDS',ink,160,403,20,'Barlow Condensed',245,600);
}
function timeBoard(){
  const ink='#37392e',paper='#ddcfad',rust='#9a5a3d',blue='#3a555e';
  const point=(angle,d)=>[160+d*Math.sin(angle),112-d*Math.cos(angle)];
  g.save();g.beginPath();g.arc(160,112,106,0,tau);g.clip();
  ellipse(ink,160,112,106,106);ellipse(paper,160,112,99,99);
  ellipse('#696548',160,112,95,95);ellipse(paper,160,112,93,93);
  for(let j=0;j<60;j++){
    const hour=j%5===0,angle=j*tau/60;
    line(ink,hour?3.8:1.55,[point(angle,91),point(angle,hour?80:86)]);
    if(hour)text(String(j?j/5:12),ink,...point(angle,62),26,'Barlow Condensed',34,700);
  }
  line(ink,7.2,[point(-1.733,-17),point(-1.733,48)]);
  line(ink,3.9,[point(3.254,-11),point(3.254,83)]);
  line(rust,1.96,[point(.841,-14),point(.841,78)]);
  ellipse(rust,160,112,6,6);
  grunge(.77);g.restore();
  g.save();g.beginPath();g.rect(6,231,308,210);g.clip();
  rect(paper,6,231,308,210);rect(blue,12,239,296,49);
  text('HILL ST.  /  ARRIVALS',paper,160,263,35,'Barlow Condensed',266,700);
  for(let i=0;i<5;i++){
    const y=303+i*25;
    rect(i===1?rust:blue,15,y-4,9,11);
    text(['05 : 40','07 : 15','08 : 10','10 : 55','13 : 10'][i],ink,74,y,19,'Barlow Condensed',57,600);
    text(['NORTH PARK','WILLOW','RIVER MARKET','NORTH PARK','HARBOR'][i],ink,203,y,17,'Barlow Condensed',134,600);
    line(ink,.98,[[15,y+12.5],[297,y+12.5]]);
  }
  grunge(.78);g.restore();
}
function bills(i){
  if(i===3){timeBoard();return;}
  g.save();g.beginPath();
  const tear=(x,y,n,dx,dy)=>{
    for(let k=0;k<n;k++){
      const v=rand(-1.7,2.8)+(rand()>.914?rand(2,13):0);
      const f=i===1?1.64:1;
      const a=x+k*dx+Math.sign(dy)*-v*f,b=y+k*dy+Math.sign(dx)*v*f;
      if(!k&&dx>0)g.moveTo(a,b);else g.lineTo(a,b);
    }
  };
  tear(4,4,52,6,0);tear(316,4,i===2?60:68,0,6.45);
  if(i===2){g.lineTo(316,387);g.lineTo(277,422);g.lineTo(258,434);g.lineTo(246,444);}
  tear(i===2?246:316,444,i===2?40:52,-6,0);
  tear(4,444,68,0,-6.47);
  g.closePath();g.clip();
  [bloomPrint,railPrint,shopPrint][i]();
  grad(['#35271412','#ffffff00','#b3a26b1c','#41321b40'],0,0,W,H);
  for(const [y,x] of [[117,43],[232,123],[337,204]]){
    grad(['#382a1635','#f8eabd4f','#edd4ad00'],0,y,W,8,2);
    line('#eeeac049',1.1,[[x,0],[x-8,H]]);
  }
  grunge(i===0?1.02:1.31);spray(.76);
  // Paper fibres, exposed paste and patches washed away by rain.
  g.globalCompositeOperation='destination-out';
  for(let k=0;k<126;k++){
    const x=rand(0,W),y=rand(0,H),size=k<8?rand(5,14):rand(.7,3.6);
    const count=k<8?14:7;
    const p=[];
    for(let j=0;j<count;j++){
      const a=j*tau/count,r=rand(.24,1.1)*size;
      p.push([x+r*Math.cos(a),y+1.6*r*Math.sin(a)]);
    }
    poly('#000000e0',p);
  }
  g.restore();
}
function shades(i){
  // Two soft pools and two contact bands, entirely in alpha.
  const d=g.createImageData(W,H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const a=2*(x+.5)/W-1,b=2*(y+.5)/H-1,v=i===0?Math.hypot(a,b):i===1?Math.pow(a**6+b**6,1/6):i===2?Math.pow(a**8+b**4,1/5):Math.hypot(a,b);
    let alpha=i===0?.73*(1-sat(v)**1.39)**1.7:i===1?.85*Math.pow(1-sat(v)**3,1.4):i===2?.63*Math.pow(1-sat(v)**1.75,2):.28*(1-sat(v))**1.49;
    let off=(y*W+x)*4;
    d.data[off]=d.data[off+1]=d.data[off+2]=240;
    d.data[off+3]=255*alpha;
  }
  g.drawImage((()=>{const c=createCanvas(W,H);c.getContext('2d').putImageData(d,0,0);return c})(),0,0)
}
function weatherChalk(){
  // Align worn paint to the actual courses of the foundry wall, rather
  // than overlaying a fresh decal that covers the recessed mortar.
  const image=g.getImageData(0,0,W,H),p=image.data;
  const dist=t=>Math.abs(t-Math.round(t)),pad=.006;
  const unit=t=>(t-pad)/(1-2*pad)-.5;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const a=4*(W*y+x)+3;
    if(!p[a])continue;
    const wy=1.927-unit((y+.5)/H)*1.684;
    const wz=-7.29-.636-unit((x+.5)/W)*2.806;
    const row=-wy*24/1.689+.018*Math.sin(.126*x+.066*y);
    const col=-wz*10/2.157+.5*(Math.floor(row)&1);
    const joint=sat(1-Math.min(dist(row),3.25*dist(col))/.113);
    const wave=Math.sin(x*.087+y*.091+2*Math.sin(x*.24))*.44
      +Math.sin(y*.092+Math.cos(x*.177)*1.54)*.35+Math.cos(x*.153+y*.32)*.21;
    const crumble=sat((wave+rand(-.27,.41)-.647)*3.5);
    const patina=.968-.43*joint-.589*crumble+rand(-.088,.107);
    p[a]*=sat(patina);
  }
  g.putImageData(image,0,0);
}
async function bake(id,cols,w,h,artist,grain,wear,q=90){
  if(process.argv.length>2 && !process.argv.slice(2).includes(id))return;
  W=w;H=h;cv=createCanvas(w*cols,h*cols);g=cv.getContext('2d');
  seed=id.split('').reduce((n,c)=>n*31+c.codePointAt(0)|0,109);
  for(let i=0;i<cols*cols;i++){
    g.save();g.translate((i%cols)*w,Math.floor(i/cols)*h);g.beginPath();g.rect(0,0,W,H);g.clip();
    artist(i);g.restore();
  }
  if(grain)grit(grain,wear);
  if(id==='signs')weatherChalk();
  const target=path.join(dir,id+'.webp'),temp=target+'.partial';
  const r=await sharp(await cv.encode('png')).webp({quality:q,alphaQuality:85,effort:5,smartSubsample:true}).toFile(temp);
  fs.renameSync(temp,target);
  console.info(id,r.width,r.height,(r.size/1024|0)+'k');
}
(async()=>{
  // Match the grain across paper, enamel and window art. Preserve the
  // cutout alpha, native type resolution and all surface chips at every mip.
  await bake('windows',4,256,320,windows,18,0,84);
  await bake('skyline',2,640,640,skyline,8,0,89);
  await bake('signs',4,512,256,signs,18,.034,84);
  await bake('marks',4,384,384,marks,18,.012,84);
  await bake('shades',2,256,256,shades,0,0,77);
  await bake('plates',4,256,98,plates,25,0,90);
  await bake('bills',2,320,448,bills,12,0,82);
  await bake('mesh',1,256,256,mesh,0,0,86);
  await bake('optics',2,320,138,optics,14,0,94);
  await bake('sidewall',1,384,384,sidewall,12,0,90);
})().catch(err=>{console.error(err);process.exit(1)});
