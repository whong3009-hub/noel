// A classic worker lets the local WASM loader use importScripts.
let model;
self.onmessage=async({data})=>{
  try{
    if(data.type==='init'){
      const {createHandModel}=await import('./hand-model.js');
      model=await createHandModel();
      self.postMessage({ready:true});
    }else{
      const {landmarks,worldLandmarks,handedness}=model.detectForVideo(data.frame,data.time);
      self.postMessage({result:{landmarks,worldLandmarks,handedness}});
    }
  }catch(error){self.postMessage({error:String(error.message||error),i18nKey:error.i18nKey||null});}
  finally{data.frame?.close();}
};
