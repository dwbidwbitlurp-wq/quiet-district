/** Quiet District: original miniature prints, synthesized from drawn geometry.
 * Build with: node dev/inside-print.cjs [path-to-Caveat_700Bold.ttf]
 * Optional handwriting font: Caveat Bold with Cyrillic glyphs. No source images.
 * Tested with Node 24 and @napi-rs/canvas 0.1.100. Neither needed to play.
 */
const {createCanvas,GlobalFonts}=require('@napi-rs/canvas');
const fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'..','dist','inside');
fs.mkdirSync(dir,{recursive:true});
const font=process.argv[2]||process.env.QD_CAVEAT_FONT;
if(font&&!GlobalFonts.registerFromPath(path.resolve(font),'CaveatInk')){
  throw Error('Cannot open handwriting font: '+font);
}
const lettering=font?'CaveatInk':'Caveat, "Segoe Print", "DejaVu Sans", Arial, sans-serif';
function art(w,h){
  const c=createCanvas(w,h),p=c.getContext('2d');
  p.lineCap='round';p.lineJoin='round';
  function paint(points,color,line,weight){
    p.beginPath();p.moveTo(...points[0]);points.slice(1).forEach(v=>p.lineTo(...v));
    if(color){p.closePath();p.fillStyle=color;p.fill();}
    if(line){p.lineWidth=weight||1;p.strokeStyle=line;p.stroke();}
  }
  function rect(x,y,w,h,t){p.fillStyle=t;p.fillRect(x,y,w,h);}
  function dot(x,y,r,t){p.beginPath();p.arc(x,y,r,0,Math.PI*2);p.fillStyle=t;p.fill();}
  function tr(x,y,text,font,t,limit,align='center'){
    p.textAlign=align;
    p.font=(lettering==='CaveatInk'?'':'700 ')+font.replace('CaveatInk',lettering);
    p.fillStyle=t;p.fillText(text,x,y,limit);
  }
  return {c,p,paint,rect,dot,tr};
}
let seed=191993;
const rand=(a=0,b=1)=>{seed=1664525*seed+1013904223>>>0;return a+(b-a)*seed/4294967296;};
const pick=l=>l[Math.floor(rand()*l.length)],TAU=Math.PI*2;
function postcard(){
  const {c,p,paint,rect,dot,tr}=art(768,576);
  rect(0,0,768,576,'#ecd595');
  const sky=p.createLinearGradient(0,0,0,425);
  sky.addColorStop(0,'#83a3a0');sky.addColorStop(.83,'#d7cfa8');sky.addColorStop(1,'#eee0ab');
  p.save();p.beginPath();p.rect(27,24,714,478);p.clip();
  rect(0,0,768,525,sky);
  dot(287,140,51,'#f2df9e');
  for(let i=0;i<47;i++){
    const x=rand(12,760),y=rand(50,181),w=rand(10,78);
    p.globalAlpha=rand(.036,.16);
    paint([[x-w,y],[x+w*.21,y-2],[x+w,y+2],[x-w*.77,y+2]],'#fbe5b9');
  }
  p.globalAlpha=1;
  paint([[0,237],[62,201],[97,215],[154,133],[181,144],[218,183],[255,166],[314,209],[357,159],[381,174],[437,127],[466,156],[514,184],[590,126],[685,222],[768,182],[768,320],[0,330]],'#85958a');
  paint([[0,263],[63,222],[105,259],[154,192],[178,202],[189,183],[261,232],[302,209],[352,225],[381,204],[400,227],[466,163],[532,222],[622,202],[676,217],[768,185],[768,347],[0,360]],'#687e73');
  for(let i=0;i<24;i++){
    const x=rand(306,761),y=rand(185,252),w=rand(15,38);
    rect(x,y,w,300-y,pick(['#8b907f','#838572','#a8a489']));
  }
  for(const [x,w,h] of [[393,76,108],[476,52,174],[545,43,123],[609,58,192],[686,53,95],[308,58,63]]){
    const y=292-h;
    rect(x,y,w,h,'#b3a581');rect(x+w*.77,y,w*.23,h,'#776f59');
    rect(x-2,y-2,w+4,3,'#4e625c');rect(x+5,y-6,w*.34,5,'#847861');
    for(let i=0;i<w*.71;i+=10)for(let j=y+6;j<290;j+=11){
      rect(x+4+i,j,rand(3,6),rand(5,8),pick(['#646654','#526b69','#827b66','#a59373']));
    }
    for(let j=y+8;j<290;j+=12)rect(x+w*.77,j,w*.22,3,'#564e40');
  }
  paint([[0,282],[110,243],[180,267],[250,248],[315,265],[421,270],[515,276],[640,263],[730,243],[768,239],[768,526],[0,526]],'#727e50');
  paint([[0,304],[144,266],[240,296],[451,281],[621,272],[768,310],[768,517],[0,521]],'#969554');
  p.beginPath();p.moveTo(420,277);p.bezierCurveTo(566,284,312,309,365,333);p.bezierCurveTo(396,349,531,337,473,399);
  p.bezierCurveTo(453,418,342,440,346,513);p.lineTo(182,515);p.bezierCurveTo(227,415,349,428,397,392);p.bezierCurveTo(469,351,281,364,299,321);
  p.bezierCurveTo(319,296,489,299,397,279);p.closePath();p.fillStyle='#9db9a7';p.fill();
  for(let i=0;i<82;i++){
    let x=rand(161,513),y=rand(292,497),w=rand(2,29);
    p.globalAlpha=rand(.11,.33);rect(x,y,w,rand(.9,2.1),'#d0c995');
  }
  p.globalAlpha=1;
  function tree(x,y,h,stem,shade,mid,tip){
    const w=rand(.179,.304)*h;
    paint([[x-h*.019,y],[x-h*.008,y-h*.714],[x+h*.013,y-h*.62],[x+h*.018,y]],stem);
    for(let i=-1;i<=1;i++)paint([[x,y-h*.179],[x+w*.46*i,y-h*.51]],null,stem,h*.015);
    for(let i=0;i<53;i++){
      const a=i/53*TAU,R=Math.sqrt(rand())*.763;
      const X=x+Math.cos(a)*w*R,Y=y-h*.678+Math.sin(a)*h*.391*R;
      const tone=Y>y-h*.664?shade:rand()<.36?tip:mid;
      dot(X,Y,rand(.047,.124)*h,tone);
    }
    for(let i=0;i<24;i++){
      const a=rand(0,TAU),R=Math.sqrt(rand())*.849;
      const X=x+Math.cos(a)*w*R,Y=y-h*.682+Math.sin(a)*h*.337*R;
      dot(X,Y,rand(.008,.025)*h,pick([tip,mid,shade]));
    }
  }
  for(let i=0;i<18;i++){
    const x=i<9?rand(44,250):rand(490,731),y=rand(284,359);
    tree(x,y,rand(22,79),'#49422c','#4d6239','#637339','#858b43');
  }
  tree(124,414,262,'#594e30','#354c35','#455b38','#737e44');
  tree(210,383,182,'#4f472f','#4b5e38','#6d7534','#85934d');
  tree(664,423,164,'#5b402c','#344e37','#43633a','#707f47');
  tree(578,378,98,'#544635','#414f2d','#587031','#808b3e');
  for(let i=0;i<975;i++){
    let x=rand(-15,780),y=rand(361,520),u=rand(0,5);
    if((x>205&&x<445&&y>428)||(x>263&&x<508&&y<430))continue;
    p.globalAlpha=rand(.13,.74);
    paint([[x,y],[x+u,y-rand(1,9)]],null,pick(['#5f763e','#625c27','#a4a243','#c4b961']),rand(.7,1.9));
  }
  p.globalAlpha=1;
  // Paired faded vermilion postmark and cancellation waves, like the journal sketch.
  p.save();p.translate(623,91);p.rotate(-.172);p.strokeStyle='#a34325';p.lineWidth=3.1;p.globalAlpha=.78;
  for(let i=0;i<2;i++){
    p.beginPath();p.arc(0,0,[65,52][i],0,TAU);p.setLineDash(i?[19,2]:[7,1]);p.stroke();
  }
  p.setLineDash([]);
  for(let i=-1;i<=1;i++){
    p.beginPath();p.moveTo(-92,i*18);p.bezierCurveTo(-80,i*18-9,-58,i*18+11,-27,i*18);
    p.bezierCurveTo(12,i*18-8,43,i*18+11,71,i*18-1);p.lineTo(123,i*18);p.stroke();
  }
  p.restore();p.restore();p.globalAlpha=1;
  p.strokeStyle='#8c753f';p.lineWidth=2.1;p.strokeRect(24,21,720,485);
  tr(379,553,'Парк у старой оранжереи','39px CaveatInk','#665130',670);
  // Fine paper flecks and almost-vanished scratches are integral to this print.
  for(let i=0;i<28000;i++){
    const x=rand(0,768),y=rand(0,576);p.globalAlpha=rand(.014,.22);
    rect(x,y,rand(.5,2.1),rand(.38,2.37),pick(['#342719','#f2ddb6','#f9f1d4']));
  }
  p.globalAlpha=.209;
  for(let i=0;i<8;i++){
    const x=rand(0,767),y=rand(0,576);
    paint([[x,y],[x+rand(-43,44),y+rand(23,126)]],null,'#f0d99c',rand(.36,1.32));
  }
  fs.writeFileSync(path.join(dir,'park.webp'),c.toBuffer('image/webp',90));
}
function note(){
  const {c,p,paint,rect,dot,tr}=art(512,512);
  p.save();p.translate(256,0);p.rotate(-.033);
  for(const [message,h,y,w] of [['Я жду',58,192,137],['у старой',59,264,224],['оранжереи',59,331,253]]){
    tr(-8,y,message,h+'px CaveatInk','#724f2e',w);
  }
  p.restore();
  p.save();p.translate(361,407);p.rotate(-.41);p.scale(.733,1);
  p.globalAlpha=.8;
  for(let i=0;i<11;i++){
    let r=3+i*5.5;
    p.beginPath();
    for(let j=0;j<93;j++){
      const a=TAU*(j/96-.14),v=r+Math.sin(a*3.1)*1.3+Math.sin(a*7.7)*.64;
      let u=Math.cos(a)*v+Math.sin(a*1.73)*2.5;
      if(j===0)p.moveTo(u,Math.sin(a)*v);else p.lineTo(u,Math.sin(a)*v);
    }
    p.strokeStyle=pick(['#3f5324','#626633','#475a2d']);p.lineWidth=rand(1.7,3.8);p.stroke();
  }
  p.restore();
  fs.writeFileSync(path.join(dir,'ink.webp'),c.toBuffer('image/webp',94));
}
postcard();note();
// Three photographs a resident once hung on the west wall. Engravings are
// drawn at their actual aspect ratios, not re-used scene captures.
function housePrints(){
  const {c,p,paint,rect,dot,tr}=art(1536,624);
  const brown='#40392e',ink='#30281f',cream='#d0b991',paper='#baa27e';
  seed=614495;
  function branch(x,y,angle,d,w,generation=0){
    const u=x+d*Math.cos(angle),v=y+d*Math.sin(angle);
    paint([[x,y],[u,v]],null,brown,w);
    if(generation>4||d<5){
      for(let j=0;j<8;j++){
        p.globalAlpha=rand(.14,.66);
        dot(u+rand(-14,14),v+rand(-12,10),rand(2,12),pick([brown,'#5e5036','#453f2f','#77694b']));
      }
      p.globalAlpha=1;
    }else{
      branch(u,v,angle-rand(.14,.57),d*rand(.55,.88),w*.686,generation+1);
      branch(u,v,angle+rand(.14,.59),d*rand(.51,.89),w*.72,generation+1);
    }
  }
  function landscape(index){
    p.save();p.beginPath();p.rect(0,0,512,512);p.clip();
    const sky=p.createLinearGradient(46,8,186,439);
    sky.addColorStop(0,'#7b6952');sky.addColorStop(.29,'#c7ae83');
    sky.addColorStop(.71,'#e1c99c');sky.addColorStop(1,'#96846b');
    rect(0,0,512,512,sky);
    dot([195,345,298][index],137,43,'#e8cfa2');
    for(let i=0;i<96;i++){
      p.globalAlpha=rand(.03,.24);
      const x=rand(-54,509),y=rand(31,281);
      paint([[x,y],[x+rand(5,94),y+rand(-1,4)]],null,i%2?brown:cream,rand(.3,2));
    }
    p.globalAlpha=1;
    for(let k=0;k<3;k++){
      const points=[[0,512]];
      for(let j=0;j<=32;j++){
        const s=j/32*512;
        points.push([s,180+34*k+30*Math.sin((s+index*73)/79+k)+rand(-14,20)]);
      }
      points.push([512,512]);
      paint(points,['#948269','#79634d','#584c3c'][k]);
    }
    rect(-3,342,518,188,paper);
    for(let j=0;j<430;j++){
      const y=rand(344,512),x=rand(-10,520);
      p.globalAlpha=rand(.07,.53);
      paint([[x,y],[x+rand(11,69),y+rand(-1,5)]],null,pick([ink,cream,brown]),rand(.4,2.1));
    }
    p.globalAlpha=1;
    if(index===0){
      // A wrought-iron winter garden, now seen outside the chapel.
      paint([[15,321],[76,218],[365,202],[475,283],[480,356],[56,379],[13,362]],'#97805f',brown,6);
      paint([[45,312],[92,223],[357,211],[455,284]],'#d5bc8e',brown,4);
      paint([[19,306],[64,228],[109,310],[113,377],[19,363]],'#79674f',brown,5);
      paint([[26,306],[67,246],[100,306]],cream,brown,4);
      paint([[39,362],[39,311],[78,311],[78,364]],ink);
      for(let i=0;i<12;i++){
        const t=i/11;
        paint([[64+295*t,220-11*t],[110+357*t,309-26*t],[113+357*t,377-21*t]],null,brown,3.8);
      }
      for(let i=0;i<4;i++)paint([[109,310+i*19],[468,284+i*18]],null,brown,2);
      for(let i=0;i<16;i++){
        const x=rand(110,483),y=rand(347,388);
        dot(x,y,rand(6,23),pick([brown,ink,'#705a43']));
      }
      branch(47,398,-1.69,163,13);
      branch(489,392,-1.67,129,12);
      paint([[0,386],[45,380],[76,387],[114,398],[274,512],[0,512]],brown);
      paint([[510,348],[494,345],[371,396],[220,512],[512,512]],brown);
    }else if(index===1){
      // Chapel before the northern wall came down.
      paint([[52,344],[52,179],[215,61],[412,95],[476,193],[473,368],[225,409]],'#6f5842',ink,5);
      paint([[60,185],[218,63],[347,191],[347,382],[224,405],[60,341]],'#a78c67',ink,5);
      paint([[218,63],[414,91],[486,193],[346,191]],'#504333',ink,5);
      for(let j=0;j<13;j++){
        const t=j/12;
        paint([[217+130*t,67+123*t],[411+72*t,94+98*t]],null,brown,2);
      }
      for(const [x,y,w,h] of [[138,211,37,106],[269,212,37,122],[198,230,54,149],[381,211,23,113],[442,214,21,111]]){
        paint([[x-w*.5,y+h],[x-w*.5,y+37],[x,y],[x+w*.5,y+37],[x+w*.5,y+h]],ink);
        paint([[x,y+13],[x,y+h],[x,y+44],[x-w*.5,y+44],[x+w*.5,y+44]],null,paper,2);
      }
      dot(206,161,39,brown);dot(206,161,34,cream);dot(206,161,30,ink);
      for(let j=0;j<12;j++){
        const theta=TAU*j/12;
        paint([[206,161],[206+32*Math.cos(theta),161+32*Math.sin(theta)]],null,paper,j%3?1.5:4);
      }
      for(let i=0;i<8;i++){
        const y=402+i*6;
        paint([[129-i*9,y],[253+i*15,y]],null,brown,3.7);
      }
      branch(12,412,-1.489,139,14);branch(490,409,-1.915,131,12);
    }else{
      // The old stone footbridge over the pond.
      paint([[0,270],[36,258],[109,252],[210,234],[333,238],[479,271],[512,285],[512,335],[0,337]],brown);
      p.beginPath();p.moveTo(112,338);p.bezierCurveTo(127,239,352,239,396,337);p.fillStyle='#beaa8a';p.fill();
      p.beginPath();p.moveTo(96,337);p.bezierCurveTo(126,216,371,244,408,337);p.strokeStyle=paper;p.lineWidth=4;p.stroke();
      for(let i=0;i<14;i++){
        const x=i*39.4,y=238+46*(x/258-1)**2;
        paint([[x,y],[x,y-30]],null,ink,4);
      }
      p.beginPath();p.moveTo(0,254);p.bezierCurveTo(113,200,371,195,512,251);p.strokeStyle=brown;p.lineWidth=3.5;p.stroke();
      branch(82,394,-1.777,157,18);branch(472,383,-1.454,171,18);
      paint([[0,397],[84,367],[193,412],[262,512],[0,512]],'#463b2d');
      for(let j=0;j<139;j++){
        const x=rand(-2,512),y=rand(422,518);
        paint([[x,y],[x+rand(-17,11),y-rand(6,43)]],null,pick([ink,brown,'#6e624d']),rand(.5,2.3));
      }
    }
    if(index===2){
      // A small graphite arrow, not an on-screen cue.
      p.globalAlpha=.87;
      paint([[365,358],[351,367],[326,375],[292,381],[259,383]],null,'#3e2e20',4.6);
      paint([[281,370],[257,383],[280,393]],null,'#3e2e20',4.8);
      paint([[359,361],[321,377],[280,384]],null,'#716146',1.8);
      p.globalAlpha=1;
    }
    const edge=p.createRadialGradient(252,266,96,256,256,365);
    edge.addColorStop(0,'#21160b00');edge.addColorStop(.6,'#25160e2c');edge.addColorStop(1,'#302318e6');
    rect(0,0,512,512,edge);
    for(let k=0;k<22000;k++){
      p.globalAlpha=rand(.022,.31);
      rect(rand(0,512),rand(0,512),rand(.38,2.1),rand(.39,2.44),pick([ink,cream,brown,'#fff2cd']));
    }
    for(let k=0;k<26;k++){
      p.globalAlpha=rand(.051,.28);
      const x=rand(0,512),y=rand(0,512);
      paint([[x,y],[x+rand(-18,24),y+rand(28,186)]],null,cream,rand(.35,2.17));
    }
    p.restore();
  }
  for(let i=0;i<3;i++){p.save();p.translate(i*512,0);landscape(i);p.restore();}
  // The spare strip beneath the third exposure holds the pencilled mount.
  rect(1024,516,512,108,'#d7bd93');
  p.save();p.translate(1277,566);p.rotate(-.021);
  tr(0,-6,'Здесь папа впервые','44px CaveatInk','#473425',457);
  tr(0,37,'посадил меня на плечи','44px CaveatInk','#433121',470);
  p.restore();
  fs.writeFileSync(path.join(dir,'archive.webp'),c.toBuffer('image/webp',88));
}
housePrints();

