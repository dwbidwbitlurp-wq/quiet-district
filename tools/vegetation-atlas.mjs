/**
 * Bake the original, seeded plant paintings at both texture sizes.
 * Run from anywhere with Node and @napi-rs/canvas. No input images.
 */
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {paintFoliage, SPRITE, GUTTER} from '../dist/atmosphere/atlas.js';
import {random,field,smooth} from '../dist/atmosphere/math.js';
import {paintCrowns} from './tree-silhouette.mjs';
import * as THREE from '../dist/vendor/three.module.js';
const {createCanvas,loadImage}=createRequire(import.meta.url)('@napi-rs/canvas');
globalThis.document={createElement(type){
  if(type!=='canvas')throw Error('Only procedural canvases are expected.');
  return createCanvas(1,1);
}};

function stipple(canvas){
  const size=canvas.width,span=size/4;
  const ctx=canvas.getContext('2d');
  const image=ctx.getImageData(0,0,size,size),v=image.data;
  const rng=random(0xd011f1a);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const at=(y*size+x)*4;
    if(!v[at+3])continue;
    const tile=(x/span|0)+4*(y/span|0);
    const u=(x%span)/span,w=(y%span)/span;
    const leaf=tile===SPRITE.ivyLeaf,flat=tile===SPRITE.moss;
    const fine=rng()-.5;
    const veins=field((u+.42*w)*59,w*78,89)-.5;
    const patina=field(u*12,w*16,5527+tile)-.5;
    const grain=(leaf?.21:.137)*fine+.15*veins+.22*patina;
    const wear=field(u*36,w*31,28+tile)-.5;
    v[at]=v[at]*(1+grain+wear*.17)+fine*4;
    v[at+1]=v[at+1]*(1+grain*.93)+fine*4;
    v[at+2]=v[at+2]*(1+grain*.91-wear*.14)+fine*4;
    if(flat){
      // Small, interlocking patches of moss, broken round the outer edge.
      const d=Math.hypot(u-.5,w-.5);
      v[at+3]*=1-smooth(.34,.48,d+patina*.18+wear*.19);
    }
    if(tile!==SPRITE.ivyLeaf){
      const edge=Math.min(u,1-u);
      v[at+3]*=smooth(GUTTER,GUTTER+.053,edge+patina*.023);
      if(tile===SPRITE.oak||tile===SPRITE.lime||tile===SPRITE.bramble||flat)
        v[at+3]*=smooth(GUTTER,GUTTER+.05,Math.min(w,1-w)+patina*.013);
    }
  }
  ctx.putImageData(image,0,0);
}

for(const [quality,name,compression] of [
  ['high','canopy.webp',82],['low','canopy-compact.webp',79]
]){
  const atlas=paintFoliage(THREE,null,quality);
  const canvas=atlas.image;
  paintCrowns(canvas);
  stipple(canvas);
  const data=canvas.toBuffer('image/webp',compression);
  const check=await loadImage(data);
  if(check.width!==canvas.width||check.height!==canvas.height)throw Error('Texture size mismatch');
  await writeFile(new URL('../dist/atmosphere/'+name,import.meta.url),data);
  console.log(name,check.width+'×'+check.height,data.length,'bytes');
  atlas.dispose();
}
