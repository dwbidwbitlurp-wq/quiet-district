import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {finishLight} from '../dist/software/light.js';
import {cameraFrame} from '../dist/software/raster.js';
import {TILE} from '../dist/software/surface.js';

function picture(width,height,quality=1){
  const count=width*height,camera=new T.PerspectiveCamera(54,1,.05,480);
  const f={width,height,pixels:new Uint32Array(count),
    role:new Uint8Array(count),depth:new Float32Array(count)};
  camera.position.set(-.56,1.64,32);camera.rotation.x=-.31;
  cameraFrame(f,camera,quality,1,{});
  f.pixels.fill(0xffffffff);f.role.fill(TILE.water);f.depth.fill(.2);
  return f;
}
const solid=colour=>({w:512,h:8,wm:511,hm:7,data:new Uint32Array(512*8).fill(colour)});
const draw=f=>finishLight(f,{scene:{},settings:{motion:false}},1.15);

test('a water preview resamples coherent spans, while stills filter every pixel separately',()=>{
  const counts=[];
  for(const still of [false,true]){
    const f=picture(17,2),map=solid(0xffcc9966);
    let reads=0;
    map.data=new Proxy(map.data,{get:(data,key)=>{reads++;return data[key];}});
    f.still=still;f.water={reflection:map};draw(f);
    counts.push(reads);
  }
  assert.equal(counts[0],9*2);
  assert.equal(counts[1],17*2*4);
});

test('preview interpolation cannot cross a bank, dry object, probe address, or end of row',()=>{
  for(const quality of [0,1,2]){
    const f=picture(17,2,quality),bank=solid(0xff323232);
    const blocks=solid(0xff00ff00);
    f.water={reflection:solid(0xff0000ff),reflectionBlocks:blocks,bank};
    f.pond={reflection:solid(0xffff0000),bank};
    f.role[3]=TILE.water|16;
    f.pixels[5]=0xff000000;
    f.role[7]=TILE.noShade;f.pixels[7]=0xff887766;
    f.role[9]=f.role[15]=f.role[17]=TILE.pond|(7<<4);
    draw(f);
    for(let i=0;i<f.pixels.length;i++){
      const colour=f.pixels[i],r=colour&255,g=colour>>>8&255,b=colour>>>16&255;
      if(i===3)assert.ok(g>r+55&&g>b+55);
      else if(i===5)assert.ok(r<60&&g<60&&b<60);
      else if(i===7)assert.ok(b>g&&g>r);
      else if(i===9||i===15||i===17)assert.ok(b>r+45&&b>g+45);
      else assert.ok(r>g+45&&r>b+45,'unexpected spill into water pixel '+i);
    }
  }
});
