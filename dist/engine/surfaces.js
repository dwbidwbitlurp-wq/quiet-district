/*
 * A phone need not keep a 5MP tile in CPU memory *and* in the GPU's mip
 * chain to show a run of pavement 350 screen pixels wide. Trim known opaque
 * repeats and the large body atlas before the first upload. Do not touch line art,
 * street signs, decals, plates, panoramas, foliage or clue illustrations.
 * Limits refer to the long side; preserve the texture's original UV ratio.
 */
const limits=Object.freeze({
  'District / brick':768,
  'District / brick-n':576,
  'District / lime':768,
  'District / render':640,
  'District / render-n':512,
  'District / metal':640,
  'District / enamel-n':512,
  'District / asphalt':864,
  'District / asphalt-n':640,
  'District / soil':576,
  'District / skyline':832,
  'District / windows':960,
  'Шерсть / body':1280
});

export function atlasSize(name,w,h) {
  const max=Object.prototype.hasOwnProperty.call(limits,name)?limits[name]:null;
  if(!max||!(w>0&&h>0)||!Number.isFinite(w+h))return null;
  const scale=max/Math.max(w,h);
  if(scale>=1)return null;
  return [Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))];
}

export function prepareSurfaces(ctx,makeCanvas=()=>document.createElement('canvas')) {
  const stats={changed:0,freedPixels:0,skipped:0};
  if(ctx.software||!ctx.mobile)return stats;
  const seen=new Set();
  let scratch=null;
  function trim(texture){
    if(!texture?.isTexture||texture.isRenderTargetTexture||texture.isDataTexture||seen.has(texture))return;
    seen.add(texture);
    const image=texture.image;
    if(!image)return;
    const size=atlasSize(texture.name,image.width,image.height);
    if(!size)return;
    try{
      scratch??=makeCanvas();
      const [width,height]=size;
      scratch.width=width;scratch.height=height;
      const paint=scratch.getContext('2d',{alpha:false,willReadFrequently:true});
      if(!paint){stats.skipped++;return;}
      paint.imageSmoothingEnabled=true;
      paint.imageSmoothingQuality='high';
      paint.drawImage(image,0,0,width,height);
      const copy=paint.getImageData(0,0,width,height);
      if(!copy?.data||copy.data.length!==4*width*height){stats.skipped++;return;}
      // ImageData is a valid TexImageSource and can be uploaded again after
      // context recovery. No additional canvases or GL contexts are retained.
      texture.image=copy;
      texture.needsUpdate=true;
      stats.changed++;
      stats.freedPixels+=image.width*image.height-width*height;
    } catch {stats.skipped++;}
  }
  ctx.scene.traverse(obj=>{
    const materials=Array.isArray(obj.material)?obj.material:[obj.material];
    for(const material of materials)if(material){
      trim(material.map);trim(material.normalMap);
    }
  });
  if(scratch){scratch.width=1;scratch.height=1;}
  return stats;
}
