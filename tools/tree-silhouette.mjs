// Original broadleaf clusters. The large branches read through several
// thin whorls of smaller leaves; transparent gaps break up the silhouette.
import {random,clamp} from '../dist/atmosphere/math.js';

export function paintCrowns(canvas){
  const g=canvas.getContext('2d'),span=canvas.width*.25;
  const scale=.84,density=.96;
  for(let tree=0;tree<2;tree++){
    const rng=random(tree?0x314509b:0x9fe187);
    const r=(lo,hi)=>lo+(hi-lo)*rng();
    const rgb=(tone,gain=1)=>{
      const v=x=>Math.round(clamp(x*gain,0,255));
      return 'rgb('+v(tone[0])+','+v(tone[1])+','+v(tone[2])+')';
    };
    const green=tree?[88,120,59]:[76,106,58];
    const gold=[154,143,72],pale=tree?[126,148,69]:[102,140,75];
    const underside=tree?[126,141,101]:[118,139,112];
    const bark=[74,68,39];
    g.save();
    g.translate(tree*span,span);
    g.clearRect(0,0,span,span);
    g.scale(span/256,span/256);
    g.beginPath();g.rect(2,2,252,252);g.clip();
    g.lineCap='round';g.lineJoin='round';
    function twig(x,y,u,v,w,c){
      g.beginPath();g.moveTo(x,y);g.lineTo(u,v);
      g.lineWidth=w;g.strokeStyle=c;g.stroke();
    }
    function leaf(x,y,angle,size,tint,top){
      const h=size*scale,w=h*r(tree?.48:.35,tree?.78:.6);
      const dx=Math.cos(angle),dy=Math.sin(angle);
      const chance=rng(),hue=chance<.037?gold:chance<.145?underside:chance<.31?pale:green;
      const light=tint*r(.79,1.24);
      g.save();g.transform(-dy*w,dx*w,dx*h,dy*h,x,y);
      const curl=r(-.19,.25);
      g.beginPath();g.moveTo(0,0);
      if(!tree){
        g.bezierCurveTo(-.53,.1,-.58,.44,-.23+.6*curl,.76);
        g.quadraticCurveTo(-.12+curl,.86,curl,1);
        g.bezierCurveTo(.47+curl,.52,.65,.31,0,0);
      }else{
        g.quadraticCurveTo(-.45,.07,-.29,.21);
        g.bezierCurveTo(-.61,.3,-.48,.46,-.36,.5);
        g.quadraticCurveTo(-.61,.66,-.28,.73);
        g.quadraticCurveTo(-.17,.92,curl,.99);
        g.quadraticCurveTo(.25+curl,.91,.26,.7);
        g.bezierCurveTo(.51,.68,.59,.48,.31,.44);
        g.quadraticCurveTo(.64,.27,.25,.19);
        g.quadraticCurveTo(.4,.1,0,0);
      }
      const falloff=g.createLinearGradient(-.36,.1,.47,.77);
      falloff.addColorStop(0,rgb(hue,light*.67));
      falloff.addColorStop(.54,rgb(hue,light*1.04));
      falloff.addColorStop(1,rgb(hue,light*1.17));
      g.fillStyle=falloff;g.fill();g.clip();
      g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(-.02,.52,curl,.95);
      g.quadraticCurveTo(-.51,.59,-.34,.19);g.lineTo(0,0);g.fillStyle='rgba(15,32,14,.18)';g.fill();
      if(h>=8){
        g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(-.02,.52,curl,.90);
        g.lineWidth=.044;g.strokeStyle=top?'rgba(220,225,164,.47)':'rgba(194,214,155,.29)';g.stroke();
        for(let l=1;l<4;l++){
          const v=.12+l*.164;
          twig(curl*v*.57,v,-.39+curl*v,.11+v,.025,'rgba(182,201,138,.21)');
          twig(curl*v*.61,v,.42+curl*v,.14+v,.026,'rgba(211,224,153,.22)');
        }
        if(top){
          g.beginPath();g.moveTo(.21,.23);g.quadraticCurveTo(.49,.39,.19,.68);
          g.lineWidth=.074;g.strokeStyle='rgba(217,227,169,.16)';g.stroke();
        }
      }
      g.restore();
    }
    function shoot(x,y,angle,len,shade){
      const segments=5;
      const bend=r(-.47,.60),size=r(tree?9.8:7.8,tree?16.5:13.6);
      let px=x,py=y;
      for(let j=1;j<=segments;j++){
        const s=j/segments,turn=angle+bend*s;
        const u=px+Math.cos(turn)*len/segments,v=py+Math.sin(turn)*len/segments;
        twig(px,py,u,v,1.04-.67*s,rgb(bark,shade));
        for(const sign of [-1,1]){
          const a=turn+sign*r(.43,1.23);
          const off=r(.05,.69)+(sign<0?.12:0);
          const sx=u+(px-u)*off,sy=v+(py-v)*off;
          leaf(sx,sy,a,size*r(.74,1.18)*(1-.22*s),shade*(.68+.54*s),j>=4);
        }
        px=u;py=v;
      }
      leaf(px,py,angle+bend*.7,size*r(.64,.93),shade*1.08,true);
    }
    const turns=(tree?18:22)*density;
    const base=125+r(-7,10),root=137+r(-4,8);
    const bearing=r(0,Math.PI*2);
    for(let i=0;i<turns;i++){
      const angle=i*2.399963+r(-.32,.44);
      const lean=r(-.47,.56);
      const shape=1-.080*Math.sin(angle)+.11*Math.cos(3*angle+bearing)
        +.091*Math.sin(5*angle-bearing);
      const len=(i<turns*.45?r(73,98):r(38,88))*shape;
      const shade=r(.71,1.15)*(i<turns*.46?.78:1.04);
      let x=base+r(-12,10),y=root+r(-10,14);
      for(let j=0;j<5;j++){
        const s=(j+1)*.2,a=angle+lean*(s-.45)+r(-.19,.23);
        const u=x+Math.cos(a)*len*.2,v=y+Math.sin(a)*len*.2;
        twig(x,y,u,v,(1.89-1.42*s)*r(.81,1.11),rgb(bark,shade));
        const side=j%2?1:-1;
        shoot(u,v,a+side*r(.49,1.38),r(18,34)*(1.13-.29*s),shade*r(.86,1.17));
        if(j>=3&&rng()<.66)
          shoot(u,v,a-side*r(.34,1.01),r(13,31),shade*r(.84,1.24));
        x=u;y=v;
      }
      shoot(x,y,angle+lean*.68,r(11,27),shade*1.17);
    }
    g.restore();
  }
}
