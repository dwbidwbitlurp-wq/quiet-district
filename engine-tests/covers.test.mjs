import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

/*
 * The loading image is fetched before the simulation starts. Verify the
 * delivered WebP headers without requiring a Node decoder or altering the
 * real `picture` / preload pairing used during rotation.
 */
function stillWebP(input) {
  assert.equal(input.toString('ascii',0,4),'RIFF');
  assert.equal(input.toString('ascii',8,12),'WEBP');
  assert.equal(input.readUInt32LE(4)+8,input.length);
  for(let offset=12;offset+8<=input.length;){
    const type=input.toString('ascii',offset,offset+4);
    const length=input.readUInt32LE(offset+4),start=offset+8;
    assert.ok(start+length<=input.length,'truncated WebP chunk');
    if(type==='VP8X'){
      assert.ok(length>=10&&!(input[start]&0x02),'loading art must still render as one frame');
      return [1+input.readUIntLE(start+4,3),1+input.readUIntLE(start+7,3)];
    }
    if(type==='VP8 '){
      assert.ok(length>=10&&input[start+3]===0x9d&&input[start+4]===0x01&&input[start+5]===0x2a);
      return [input.readUInt16LE(start+6)&0x3fff,input.readUInt16LE(start+8)&0x3fff];
    }
    if(type==='VP8L'){
      assert.ok(length>=5&&input[start]===0x2f);
      const n=input.readUInt32LE(start+1);
      return [1+(n&0x3fff),1+((n>>>14)&0x3fff)];
    }
    offset=start+length+(length%2);
  }
  assert.fail('no WebP image chunk');
}

const site=new URL('../dist/',import.meta.url);
test('the two game-native cover images keep their orientation and first-paint weight',()=>{
  let total=0;
  for(const [name,w,h,limit] of [['dawn',960,540,84*1024],['dawn-tall',520,1125,54*1024]]){
    const bytes=readFileSync(new URL('assets/'+name+'.webp',site));
    assert.deepEqual(stillWebP(bytes),[w,h],name);
    assert.ok(bytes.length<limit,name+' cover exceeds its startup budget');
    total+=bytes.length;
  }
  assert.ok(total<=138*1024);
});

test('responsive loading preloads and picture choose the same variant',()=>{
  const html=readFileSync(new URL('index.html',site),'utf8');
  const preloads=Array.from(html.matchAll(/<link\b[^>]*\brel=["']preload["'][^>]*>/gi)).map(m=>m[0]);
  const preload=file=>preloads.find(s=>s.includes('href="./assets/'+file+'.webp"'));
  const media=tag=>tag?.match(/\bmedia="([^"]+)"/)?.[1];
  const tallPreload=preload('dawn-tall');
  assert.ok(tallPreload&&tallPreload.includes('as="image"')&&tallPreload.includes('fetchpriority="high"'));
  const picture=html.match(/<picture\s+id="dawn"[^>]*>([\s\S]+?)<\/picture>/i)?.[1];
  const tall=picture?.match(/<source\b[^>]*\bsrcset="\.\/assets\/dawn-tall\.webp"[^>]*>/i)?.[0];
  const wide=picture?.match(/<img\b[^>]*\bsrc="\.\/assets\/dawn\.webp"[^>]*>/i)?.[0];
  assert.ok(tall&&wide&&picture.indexOf(tall)<picture.indexOf(wide));
  assert.ok(wide.includes('fetchpriority="high"'));
  const tallMedia=media(tall);
  assert.match(tallMedia,/^\(max-aspect-ratio:\s*\d+\/\d+\)$/);
  assert.equal(media(tallPreload),tallMedia);
  const optionalWidePreload=preload('dawn');
  if(optionalWidePreload)assert.match(media(optionalWidePreload),/^\(min-aspect-ratio:\s*\d+\/\d+\)$/);
});
