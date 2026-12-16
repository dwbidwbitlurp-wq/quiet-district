const MIME='image/jpeg',QUALITY=.94;
const timeout=()=>new DOMException('Обработка кадра прервана','TimeoutError');
const stopped=signal=>signal?.reason??new DOMException('Съёмка отменена','AbortError');

function bounded(signal,deadline,start,dispose){
  return new Promise((resolve,reject)=>{
    let timer,finished=false;
    function settle(error,result){
      if(finished)return;
      finished=true;
      clearTimeout(timer);
      signal?.removeEventListener('abort',cancel);
      try {dispose?.();}catch{}
      if(error)reject(error);else resolve(result);
    }
    const cancel=()=>settle(stopped(signal));
    if(signal?.aborted){cancel();return;}
    const left=deadline-performance.now();
    if(left<=0){settle(timeout());return;}
    signal?.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>settle(timeout()),Math.ceil(left));
    try {start(settle,()=>finished);}catch(error){settle(error);}
  });
}

function workerJPEG(canvas,signal,deadline){
  let worker=null;
  return bounded(signal,deadline,(settle,finished)=>{
    worker=new Worker(new URL('./jpeg-worker.js',import.meta.url),{name:'Quiet District JPEG'});
    const failed=()=>settle(new Error('Кодировщик снимка недоступен'));
    worker.onmessage=event=>{
      const file=event.data;
      if(file?.type===MIME&&file.size>0)settle(null,file);
      else failed();
    };
    worker.onmessageerror=failed;
    worker.onerror=event=>{event.preventDefault?.();failed();};
    createImageBitmap(canvas).then(bitmap=>{
      if(finished()){bitmap.close();return;}
      try {worker.postMessage({bitmap,quality:QUALITY},[bitmap]);}
      catch(error){bitmap.close();settle(error);}
    },settle);
  },()=>{
    if(!worker)return;
    worker.onmessage=worker.onmessageerror=worker.onerror=null;
    worker.terminate();worker=null;
  });
}

export function canOffloadStill(){
  return typeof Worker==='function'&&typeof createImageBitmap==='function'&&
    typeof OffscreenCanvas==='function'&&typeof OffscreenCanvas.prototype.convertToBlob==='function';
}

export async function encodeStill(canvas,{offload=false,signal}={}){
  const deadline=performance.now()+30000;
  // Keep the worker path optional. A denied worker or unavailable encoder
  // uses the same captured bitmap and the same remaining time budget.
  if(offload&&canOffloadStill()){
    try {return await workerJPEG(canvas,signal,deadline);}
    catch(error){if(signal?.aborted||error?.name==='TimeoutError')throw error;}
  }
  return bounded(signal,deadline,settle=>canvas.toBlob(blob=>settle(null,blob),MIME,QUALITY));
}
