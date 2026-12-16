import {createRequire} from 'node:module';
import {writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
// Rebuild the app icons from the title's original folded-paper silhouette.
const {createCanvas}=createRequire(import.meta.url)('@napi-rs/canvas');
const output=resolve(process.argv[2]||'generated/menu');
mkdirSync(output,{recursive:true});
for(const size of [180,192,512]){
  const canvas=createCanvas(size,size);
  const c=canvas.getContext('2d',{alpha:false});
  c.scale(size/512,size/512);
  const moss=c.createRadialGradient(178,135,0,295,280,392);
  moss.addColorStop(0,'#354e40');moss.addColorStop(.65,'#192e26');moss.addColorStop(1,'#0a1612');
  c.fillStyle=moss;c.fillRect(0,0,512,512);
  let seed=3419014;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<1600;i++){
    c.fillStyle=rand()<.52?'rgba(246,242,209,.055)':'rgba(0,9,3,.087)';
    c.fillRect(rand()*512,rand()*512,.6+rand()*1.7,.45+rand()*2.9);
  }
  c.translate(256,263);c.scale(8.13,8.13);c.translate(-24,-17);
  const points=[[1,14],[9,10],[18,18],[39,1],[32,19],[47,14],[34,29],[24,33],[12,23],[9,13]];
  function shape(pts,fill) {
    c.beginPath();for(const [x,y] of pts)c.lineTo(x,y);c.closePath();
    c.fillStyle=fill;c.fill();
  }
  c.save();c.shadowColor='#080a06';c.shadowBlur=size*.035;c.shadowOffsetY=size*.016;
  shape(points,'#d7a24f');c.restore();
  const wing=c.createLinearGradient(22,4,36,22);wing.addColorStop(0,'#ffecab');wing.addColorStop(1,'#efbd59');
  shape([[1,14],[9,10],[9,13]],'#fbe5a0');
  shape([[9,10],[18,18],[12,23]],'#ffe7a9');
  shape([[9,10],[12,23],[9,13]],'#d8953a');
  shape([[12,23],[39,1],[24,33]],wing);
  shape([[24,33],[39,1],[32,19]],'#c78936');
  shape([[24,33],[32,19],[47,14]],'#f5ce77');
  shape([[24,33],[47,14],[34,29]],'#e4ac50');
  c.strokeStyle='rgba(104,59,14,.60)';c.lineWidth=.25;c.lineJoin='round';
  for(const fold of [[[9,10],[12,23],[18,18]],[[39,1],[24,33],[47,14]],[[32,19],[24,33]]]){
    c.beginPath();for(const [x,y] of fold)c.lineTo(x,y);c.stroke();
  }
  c.strokeStyle='rgba(255,244,197,.8)';c.lineWidth=.19;
  c.beginPath();c.moveTo(12,23);c.lineTo(39,1);c.lineTo(32,19);c.lineTo(47,14);c.stroke();
  writeFileSync(join(output,'crane-'+size+'.png'),canvas.toBuffer('image/png'));
}
