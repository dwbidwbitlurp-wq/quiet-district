/*
 * Materials for the non-WebGL renderer. Textures are decoded once, while
 * loading, never read back from the game canvas or downloaded again.
 */
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const closestPower=x=>2**Math.round(Math.log2(x));
function workCanvas(w,h) {
  if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(w,h);
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
function rawImage(image){
  const {width:w,height:h,data}=image;
  const canvas=workCanvas(w,h);
  try{
    const c=canvas.getContext('2d',{willReadFrequently:true});
    const ready=c.createImageData(w,h), dst=ready.data,channels=data.length/(w*h);
    const mul=data instanceof Float32Array?255:1;
    for(let i=0,k=0;i<dst.length;i+=4,k+=channels){
      dst[i]=data[k]*mul;
      dst[i+1]=data[k+(channels>1?1:0)]*mul;
      dst[i+2]=data[k+(channels>2?2:0)]*mul;
      dst[i+3]=channels>3?data[k+3]*mul:255;
    }
    c.putImageData(ready,0,0);return canvas;
  }catch(error){releaseCanvas(canvas);throw error;}
}
// A mobile browser can defer releasing backing stores long after these
// canvases become unreachable. Keep at most two scratch surfaces live.
// Never resize an incoming atlas, game canvas, or caller-owned texture.
function releaseCanvas(canvas){
  if(canvas){canvas.width=1;canvas.height=1;}
}
// A decoded RGBA atlas may itself be the emergency replacement for a
// missing WebP. Do not send it straight back through another canvas when
// the browser could not allocate one. Filtering keeps alpha premultiplied
// until the four source samples are combined, avoiding dark leaf fringes.
function dataPyramid(image,limit,cutout,levelsMax){
  const {width:w,height:h,data}=image;
  if((w&(w-1))||(h&(h-1))||w>limit||h>limit||data.length!==w*h*4||
      !(data instanceof Uint8Array||data instanceof Uint8ClampedArray))return null;
  const pixels=new Uint32Array(w*h);
  new Uint8Array(pixels.buffer).set(data);
  return levelsFrom(pixels,w,h,cutout,levelsMax);
}
// One readback per input. The remaining levels are 2x2 box averages of
// the previous one, not temporary canvases with new GPU backing stores.
function levelsFrom(pixels,w,h,cutout,levelsMax){
  const levels=[];
  for(let level=0;level<levelsMax;level++){
    levels.push({data:pixels,w,h,wm:w-1,hm:h-1});
    if(Math.max(w,h)<=(cutout?64:4)||level+1>=levelsMax)break;
    const W=Math.max(w>>1,1),H=Math.max(h>>1,1);
    const next=new Uint32Array(W*H);
    for(let y=0,d=0;y<H;y++)for(let x=0;x<W;x++,d++){
      const left=y*2*w+x*2,right=left+(w>1?1:0),down=h>1?w:0;
      const a=pixels[left],b=pixels[right],c=pixels[left+down],e=pixels[right+down];
      const A=a>>>24,B=b>>>24,C=c>>>24,E=e>>>24;
      const alpha=A+B+C+E;
      if(alpha===1020){
        // Opaque textures dominate street surfaces. Red and blue have
        // enough space between them to average both in a packed word.
        const rb=(a&0xff00ff)+(b&0xff00ff)+(c&0xff00ff)+(e&0xff00ff)+0x20002;
        const g=(a&0xff00)+(b&0xff00)+(c&0xff00)+(e&0xff00)+0x200;
        next[d]=0xff000000|(rb>>>2&0xff00ff)|(g>>>2&0xff00);
        continue;
      }
      if(!alpha)continue;
      const r=((a&255)*A+(b&255)*B+(c&255)*C+(e&255)*E)/alpha;
      const g=((a>>8&255)*A+(b>>8&255)*B+(c>>8&255)*C+(e>>8&255)*E)/alpha;
      const blue=((a>>16&255)*A+(b>>16&255)*B+(c>>16&255)*C+(e>>16&255)*E)/alpha;
      next[d]=Math.round(r)|(Math.round(g)<<8)|(Math.round(blue)<<16)|(Math.round(alpha*.25)<<24);
    }
    w=W;h=H;pixels=next;
  }
  return levels;
}
function readPyramid(image,limit,cutout,levelsMax=9) {
  if(ArrayBuffer.isView(image.data)){
    const raw=dataPyramid(image,limit,cutout,levelsMax);
    if(raw)return raw;
  }
  const scale=Math.min(1,limit/Math.max(image.width,image.height));
  const w=clamp(closestPower(image.width*scale),1,limit);
  const h=clamp(closestPower(image.height*scale),1,limit);
  const canvas=workCanvas(w,h);
  let src=image;
  try {
    if(image.data&&typeof image.data!=='function')src=rawImage(image);
    const c=canvas.getContext('2d',{willReadFrequently:true});
    c.imageSmoothingEnabled=true;c.imageSmoothingQuality='medium';
    c.drawImage(src,0,0,w,h);
    const texels=c.getImageData(0,0,w,h).data;
    return levelsFrom(new Uint32Array(texels.buffer,texels.byteOffset,w*h),w,h,cutout,levelsMax);
  }finally{
    if(src!==image)releaseCanvas(src);
    releaseCanvas(canvas);
  }
}
export function textureBank(compact=false){
  const cache=new WeakMap(),atlasCache=new WeakMap();
  const attempted=new WeakSet(),unreadable=new WeakSet();
  let bytes=0,images=0;
  const warnings=[];
  function get(map,cutout=false) {
    if(!map)return null;
    let image=map.image;
    if(!image?.width||!image?.height){
      // A request can still be in flight when the loading ceiling expires.
      // Let the atlas repaint itself once; otherwise a foliage card without
      // its alpha mask would turn into a wall across the player's view.
      if(!attempted.has(map)&&typeof map.userData?.softwareFallback==='function'){
        attempted.add(map);
        try{map.userData.softwareFallback();image=map.image;}
        catch(error){warnings.push((map.name||'texture')+': '+String(error));}
      }
      if(!image?.width||!image?.height)return null;
    }
    if(unreadable.has(image))return null;
    const cached=cache.get(image);
    if(cached)return cached;
    try{
      // Handheld fallback: keep signs, clues, foliage, wildlife and local
      // panoramas sharp. The larger repeating city textures cost ~40 MiB
      // extra at native size, even before decoding the source WebPs.
      const city=map.name?.startsWith('District / '),panorama=city&&map.name.endsWith('reflection');
      const reduced=compact&&!cutout&&city&&!panorama;
      const answer=readPyramid(image,reduced?512:1024,cutout,panorama?1:9);
      cache.set(image,answer); images++;
      for(const level of answer)bytes+=level.data.byteLength;
      return answer;
    } catch (error) {
      // A third-party image blocked by CORS must not taint the whole game.
      unreadable.add(image);
      warnings.push((map.name||'texture')+': '+String(error));
      return null;
    }
  }
  // Keep the 16 periodic interiors separate. Software wrapping must not
  // spill from one room texture to its neighbour at any mip distance.
  function getRoomBank(map) {
    const source=map?.image;
    if(!source?.width||!source?.height||unreadable.has(source))return null;
    if(atlasCache.has(source))return atlasCache.get(source);
    try {
      const roomBank=[],sw=source.width/4,sh=source.height/4;
      const canvas=workCanvas(256,256);
      try {
        const c=canvas.getContext('2d',{willReadFrequently:true});
        c.imageSmoothingEnabled=true;c.imageSmoothingQuality='medium';
        for(let i=0;i<16;i++){
          if(i)c.clearRect(0,0,256,256);
          c.drawImage(source,(i%4+1/48)*sw,((i>>2)+1/48)*sh,sw*23/24,sh*23/24,0,0,256,256);
          const texels=c.getImageData(0,0,256,256).data;
          const levels=levelsFrom(new Uint32Array(texels.buffer,texels.byteOffset,256*256),256,256,false,9);
          roomBank.push(levels);
        }
      }finally{releaseCanvas(canvas);}
      for(const group of roomBank)for(const level of group)bytes+=level.data.byteLength;
      atlasCache.set(source,roomBank);images++;
      return roomBank;
    } catch (error) {
      unreadable.add(source);
      warnings.push('room atlas: '+String(error));return null;
    }
  }
  return {get,getRoomBank,warnings,get stats(){return {images,bytes,compact};}};
}

export const TILE = Object.freeze({solid:0,foliage:1,room:2,window:3,glass:4,water:5,pond:6,noShade:7,giraffe:8,floor:9});
export function describeSurface(material,mesh,textures,THREE,animal=false) {
  const name=material.name||'',g=mesh.geometry;
  const room=!!g.attributes.roomTile;
  const leaves=!!g.attributes.flex;
  const water=name==='District / puddle'||name==='District / pond';
  const skip=material.isShaderMaterial&&!water;
  const map=material.map;
  const texture=textures.get(map,leaves||!!material.alphaTest);
  const unmasked=!!map&&!texture&&(leaves||!!material.alphaTest||material.transparent);
  const roomBank=room?textures.getRoomBank(material.userData?.softwareRoomAtlas):null;
  const alpha=clamp(material.opacity??1,0,1);
  const tint=material.color||new THREE.Color(material.userData?.softwareColor??0xffffff);
  const kind=water?(name.endsWith('pond')?TILE.pond:TILE.water):room?TILE.room:
    leaves?TILE.foliage:animal?TILE.giraffe:name==='District / glass'?TILE.glass:
    material.isMeshBasicMaterial||!mesh.receiveShadow?TILE.noShade:TILE.solid;
  if(map?.matrixAutoUpdate)map.updateMatrix();
  const uv=map?.matrix?.elements;
  return {
    skip:skip||unmasked||!alpha||!material.visible, id:material.id, name, kind, color:tint,
    vertexColors:!!material.vertexColors, texture, roomBank, unlit:!!material.isMeshBasicMaterial,
    ripples:water?material.userData?.softwareRipples:null,
    reflection:water?textures.get(material.userData?.softwareReflection)?.[0]:null,
    reflectionBlocks:water?textures.get(material.userData?.softwareBlockReflection)?.[0]:null,
    bank:water?textures.get(material.userData?.softwareBank)?.[0]:null,
    flipY:!!map?.flipY, repeatS:room||map?.wrapS===THREE.RepeatWrapping,
    repeatT:room||map?.wrapT===THREE.RepeatWrapping, uv,
    alpha, cutout:Math.round((material.alphaTest||0)*255),
    transparent:!!material.transparent&&!water,
    additive:material.blending===THREE.AdditiveBlending,
    side:material.side??0, depthWrite:material.depthWrite!==false||water,
    bias:material.polygonOffset?1.00045:water?1.00008:1,
    emissive:material.emissive, eScale:material.emissiveIntensity||1,
    casts:!!mesh.castShadow && !material.transparent && !water && !animal
  };
}
