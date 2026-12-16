/* One detached JPEG job per worker. No scene, storage or UI is shared. */
self.onmessage=async({data:{bitmap,quality}})=>{
  let frame,file;
  try{
    frame=new OffscreenCanvas(bitmap.width,bitmap.height);
    const paint=frame.getContext('2d',{alpha:false,willReadFrequently:true});
    if(!paint||paint.isContextLost?.())throw new Error('Снимок недоступен');
    paint.drawImage(bitmap,0,0);
    if(paint.isContextLost?.())throw new Error('Снимок недоступен');
    bitmap.close();bitmap=null;
    file=await frame.convertToBlob({type:'image/jpeg',quality});
  }catch{file=null;}
  finally{
    bitmap?.close();
    if(frame){frame.width=1;frame.height=1;}
  }
  self.postMessage(file);
};
