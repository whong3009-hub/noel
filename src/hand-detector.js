import {createHandModel} from './hand-model.js';

export async function createHandDetector(){
  if(typeof Worker==='function'&&typeof VideoFrame==='function'&&typeof OffscreenCanvas==='function'){
    let worker;
    try{
      worker=new Worker(new URL('./hand-worker.js',import.meta.url));
      let pending=null,failure=null;
      worker.onmessage=({data})=>{
        if(data.error){const error=new Error(data.error);if(data.i18nKey)error.i18nKey=data.i18nKey;pending?.reject(error);}
        else pending?.resolve(data.result);
        pending=null;
      };
      worker.onerror=event=>{
        failure=new Error(event.message||'workerUnavailable');failure.i18nKey=event.message?null:'workerUnavailable';
        pending?.reject(failure);
        pending=null;
      };
      const request=(message,transfer=[])=>new Promise((resolve,reject)=>{
        if(failure){reject(failure);return;}
        pending={resolve,reject};
        try{worker.postMessage(message,transfer);}
        catch(error){pending=null;reject(error);}
      });
      await request({type:'init'});
      return {
        async detect(video,time){
          const frame=new VideoFrame(video,{timestamp:Math.round(time*1000)});
          try{return await request({frame,time},[frame]);}
          finally{frame.close();}
        },
        close(){worker.terminate();},
      };
    }catch{worker?.terminate();}
  }
  const model=await createHandModel();
  return {detect:(video,time)=>model.detectForVideo(video,time),close:()=>model.close()};
}
