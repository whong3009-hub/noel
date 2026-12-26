// 错误带 i18nKey：界面按当前语言翻译，Worker 里透传这个键而不是写死中文。
function modelError(key){const error=new Error(key);error.i18nKey=key;return error;}
export async function createHandModel(){
  let vision;
  try{
    vision=await import('../vendor/mediapipe/vision_bundle.mjs');
  }catch{
    throw modelError('handModelMissing');
  }
  const {FilesetResolver,HandLandmarker}=vision;
  // 用相对于本模块的绝对 URL：本地服务、GitHub Pages 子目录、Worker 里都能正确定位。
  const asset=path=>new URL(path,import.meta.url).href;
  let files;
  try{
    files=await FilesetResolver.forVisionTasks(asset('../vendor/mediapipe/wasm'));
  }catch{
    throw modelError('handWasmMissing');
  }
  const options={baseOptions:{modelAssetPath:asset('../public/models/hand_landmarker.task'),delegate:'GPU'},runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.4,minHandPresenceConfidence:.5,minTrackingConfidence:.4};
  try{return await HandLandmarker.createFromOptions(files,options);}
  catch{
    options.baseOptions.delegate='CPU';
    try{return await HandLandmarker.createFromOptions(files,options);}
    catch{throw modelError('handModelFailed');}
  }
}
