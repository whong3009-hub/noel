import {TwoPalmTracking,PinchLatch,fingerShapes} from './hand-routing.js';
const HAND_CONNECTIONS=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]].map(([start,end])=>({start,end}));
import {createHandDetector} from './hand-detector.js';
import {palmLength} from './particle-motion.js';
import {classifyHand,classifyLeftHand,GestureStabilizer} from './gestures.js';
import {TapDetector} from './tap-gestures.js';
import {t,onLanguageChange} from './i18n.js';
const $ = id => document.getElementById(id);
const video=$('video'),canvas=$('overlay'),ctx=canvas?.getContext('2d');
const placeholder=$('placeholder');
const leftPinch=new PinchLatch();
const twoPalms=new TwoPalmTracking();
const stable=new GestureStabilizer();
// 拇指双击 / 敲四指：时序动作，和「形态手势」是两条独立通道，互不占用。
const tapDetector=new TapDetector();
let model, modelLoad, stream, frame, running=false, lastTime=-1, lastInference=0, rateStart=0, samples=0;
let session=0,detecting=false;
const inset=$('camera-inset'),showCamera=$('show-camera'),scale=$('camera-scale');
function syncPreview(){
  if(inset)inset.hidden=!video.srcObject||!showCamera.checked;
}
showCamera?.addEventListener('change',syncPreview);
$('hide-camera')?.addEventListener('click',()=>{
  showCamera.checked=false;syncPreview();$('settings-toggle').focus();
});
scale?.addEventListener('input',()=>inset.style.setProperty('--camera-width',scale.value+'px'));
function syncVideoSize(){
  const width=video.videoWidth,height=video.videoHeight;
  if(!canvas||!width||!height)return;
  canvas.width=width;canvas.height=height;
  const preview=$('preview');
  if(preview)preview.style.aspectRatio=width+'/'+height;
}
video.addEventListener('resize',syncVideoSize);
// 文案全部走语言包；键名保持稳定（左手/右手/未知 只用于内部判断，显示时再本地化）。
function localizedMap(prefix,fallback){
 const out={};
 for(const key of Object.keys(fallback))Object.defineProperty(out,key,{enumerable:true,get:()=>t(prefix+'.'+key)||fallback[key]});
 return out;
}
const names=localizedMap('gestureNames',{Fist:'拳头',OpenPalm:'手掌张开',HalfCircle:'花环C型',FullCircle:'双手围圆',Heart:'爱心',joined:'双手合十',spread:'双手展开',none:'未检测到手',unknown:'调整手势',pinch:'捏合',finger:'数手指',edgeHold:'双掌到达边缘'});
const gestureLabels=localizedMap('gestureLabels',{Fist:'拳头 · 星光归树',OpenPalm:'手掌张开 · 移动星云',HalfCircle:'花环C型 · 圣诞花环',FullCircle:'双手围圆 · 圣诞花环',Heart:'爱心 · 收藏心愿',joined:'双手合十 · 缓缓收拢星云',spread:'双掌朝外 · 缓缓拉开星云',none:'等待手部入画',unknown:'调整手势',pinch:'左手捏合 · 查看照片',edgeHold:'星云已展开 · 星尘缓缓流动'});
const hints=localizedMap('gestureHints',{Fist:'握紧拳头，星光收拢归树。',OpenPalm:'保持五指张开，上下左右滑动手掌，星云会跟着移动。',HalfCircle:'拇指与食指分开围成C形（不碰指尖），其余三指伸直，选圣诞花环。',FullCircle:'双手各比C形、围合成完整圆，选花环。',Heart:'食指与中指并拢伸开、其余三指收拢，比出半爱心，选爱心。',joined:'掌心相对合十稍停，星云缓缓收拢归树。',spread:'双掌朝前缓缓拉开，星云随距离慢慢散开。',none:'把一只手放进画面，保持指尖完整可见。',unknown:'掌心朝向镜头，保持动作片刻。',pinch:'左手捏住展示照片，松开两指让照片归位。',edgeHold:'停留时星尘会继续漂流，双掌靠近可逐渐收拢。'});
const handLabel=side=>t('handDisplay.'+side)||side;
const CAMERA_ERR_NAMES=['NotAllowedError','NotFoundError','NotReadableError','OverconstrainedError'];
let lastStatus={key:'statusIntro',vars:null,err:false};
function renderStatus(){
 const el=$('status');if(!el)return;
 el.textContent=lastStatus.key?t(lastStatus.key,lastStatus.vars):'';
 el.classList.toggle('error',!!lastStatus.err);
}
function status(key,vars,error=false){
 lastStatus={key,vars,err:error};renderStatus();
 if(error)window.dispatchEvent(new Event('camera-error'));
}
let lastGesture='none',lastRatio=null,lastDeviceLine='';
function showResult(gesture,ratio){
  lastGesture=gesture;lastRatio=ratio;
  $('gesture').textContent=names[gesture];$('hint').textContent=hints[gesture];
  $('ratio').textContent=ratio===null?'—':ratio.toFixed(2);
  $('meter').style.width=ratio===null?'0%':`${Math.min(100,ratio*100)}%`;
  document.querySelectorAll('[data-gesture]').forEach(card=>{const active=card.dataset.gesture===gesture;card.classList.toggle('active',active);});
}
async function listCameras(activeId){
  const previous=activeId||$('camera').value;
  const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
  $('camera').replaceChildren(new Option(t('cameraAuto'),''));
  devices.forEach((d,i)=>$('camera').add(new Option(d.label||t('cameraDevice',{n:i+1}),d.deviceId)));
  if(devices.some(d=>d.deviceId===previous)) $('camera').value=previous;
  else if(!previous){const pocket=devices.find(d=>/pocket|osmo|dji/i.test(d.label));if(pocket)$('camera').value=pocket.deviceId;}
}
async function loadModel(){
  if(model)return;
  status('cameraModelLoading');
  modelLoad??=createHandDetector().finally(()=>{modelLoad=null;});
  model=await modelLoad;
}
function stop(){
  session++;running=false;cancelAnimationFrame(frame);
  if(stream){stream.getTracks().forEach(track=>track.stop());stream=null;}
  video.srcObject=null;ctx?.clearRect(0,0,canvas.width,canvas.height);stable.reset();leftPinch.reset();twoPalms.reset();tapDetector.reset();showResult('none',null);
  syncPreview();
  $('start').disabled=false;$('camera').disabled=false;
  $('start').textContent=$('settings-toggle')?t('startGesture'):t('startCamera');
  if(placeholder)placeholder.hidden=false;
  $('stop').disabled=true;$('fps').textContent=t('fps',{n:'—'});$('device').textContent=t('notConnected');lastDeviceLine='';
  if($('connection'))$('connection').textContent=t('notConnected');window.dispatchEvent(new CustomEvent('hand-frame',{detail:{gesture:'none',action:'none',photoEdge:'release'}}));
}
function explain(error){
  if(CAMERA_ERR_NAMES.includes(error.name))return {key:'cameraErr.'+error.name,vars:null};
  return {key:'cameraErrGeneric',vars:{message:error.message||t('cameraErrFallback')}};
}
async function start(){
  stop();
  const activeSession=session;
  $('start').disabled=true;$('start').textContent=t('starting');$('camera').disabled=true;
  $('stop').disabled=false;
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error(t('cameraErrNoApi'));
    status('cameraAskPermission');
    const id=$('camera').value;
    const acquired=await navigator.mediaDevices.getUserMedia({audio:false,video:{...(id?{deviceId:{exact:id}}:{}),width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30}}});
    if(session!==activeSession){acquired.getTracks().forEach(track=>track.stop());return;}
    stream=acquired;
    const track=stream.getVideoTracks()[0];
    track.addEventListener('ended',()=>{if(session===activeSession){stop();status('cameraDisconnected',null,true);}},{once:true});
    video.srcObject=stream;await video.play();
    if(session!==activeSession)return;
    syncPreview();
    listCameras(track.getSettings().deviceId).catch(()=>{});
    $('device').textContent=`${track.label} · ${video.videoWidth} × ${video.videoHeight}`;
    syncVideoSize();
    if(placeholder)placeholder.hidden=true;
    if($('connection'))$('connection').textContent=t('cameraOn');
    try{await loadModel();}
    catch(error){
      if(session===activeSession)status('cameraModelNotReady',{message:error.i18nKey?t(error.i18nKey):error.message},true);
      return;
    }
    if(session!==activeSession)return;
    lastTime=-1;lastInference=0;rateStart=performance.now();samples=0;running=true;
    if($('connection'))$('connection').textContent=t('connected');status('cameraReady');
    frame=requestAnimationFrame(loop);
  }catch(error){if(session===activeSession){stop();const info=explain(error);status(info.key,info.vars,true);}}
  finally{
    if(session===activeSession){
      $('start').disabled=false;$('camera').disabled=false;$('start').textContent=$('settings-toggle')?t('startGesture'):t('restartCamera');
    }
  }
}
function draw(points,side){
  if(!ctx||!$('skeleton')?.checked||!points)return;
  // 手刚入画时个别关键点可能 undefined，绘制骨骼前先过滤不完整点，避免 .x/.y 访问抛错。
  if(points.length!==21||points.some(p=>!p||![p.x,p.y].every(Number.isFinite)))return;
  ctx.strokeStyle=side==='右手'?'#dfc17c':'#79e9cc';ctx.lineWidth=Math.max(2,canvas.width/500);
  ctx.fillStyle=ctx.strokeStyle;ctx.font="24px sans-serif";ctx.fillText(handLabel(side),points[0].x*canvas.width,points[0].y*canvas.height);
  for(const edge of HAND_CONNECTIONS){const a=points[edge.start],b=points[edge.end];ctx.beginPath();ctx.moveTo(a.x*canvas.width,a.y*canvas.height);ctx.lineTo(b.x*canvas.width,b.y*canvas.height);ctx.stroke();}
  points.forEach((p,i)=>{ctx.fillStyle=i===4||i===8?'#ffb9a4':'#d5f4d7';ctx.beginPath();ctx.arc(p.x*canvas.width,p.y*canvas.height,Math.max(3,canvas.width/250),0,Math.PI*2);ctx.fill();});
}
async function loop(now){
  if(!running)return;
  const activeSession=session;
  try{
    if(!detecting&&video.readyState>=2&&video.currentTime!==lastTime&&now-lastInference>=45){
      lastTime=video.currentTime;lastInference=now;
      let result;
      detecting=true;
      try{result=await model.detect(video,now);}
      finally{detecting=false;}
      if(session!==activeSession)return;
      ctx?.clearRect(0,0,canvas.width,canvas.height);
      const threshold=Number($('threshold').value);
      const aspect=video.videoHeight/video.videoWidth;
      const hands=result.landmarks.map((points,index)=>{
        const label=result.handedness[index]?.[0]?.categoryName;
        const corrected=$('swap-hands')?.checked?(label==='Left'?'Right':label==='Right'?'Left':label):label;
        const side=corrected==='Left'?'右手':corrected==='Right'?'左手':'未知';
        draw(points,side);
        const worldPoints=result.worldLandmarks[index];
        // 手刚入画时 MediaPipe 可能只给出部分关键点（个别点 undefined/缺失），
        // 若直接把坏数据送进手势分类与双手路由，会在访问 .x/.y 时抛错导致识别暂停。
        // 这里先校验 21 个点完整有效，不完整的手直接丢弃，避免下游崩溃。
        const complete=(arr)=>Array.isArray(arr)&&arr.length===21&&arr.every(p=>p&&[p.x,p.y,p.z].every(Number.isFinite));
        if(!complete(points)||!complete(worldPoints))return null;
        const pose=side==='左手'?classifyLeftHand(worldPoints,points,aspect,threshold):classifyHand(worldPoints,threshold);
        return {side,points,worldPoints,...pose};
      }).filter(Boolean);
      const {action,gap,startGap}=twoPalms.update(hands,aspect,now);
      const palmSize=action==='spread'&&hands.length===2?
        (palmLength(hands[0].points,aspect)+palmLength(hands[1].points,aspect))/2:null;
      const left=hands.find(hand=>hand.side==='左手');
      const right=hands.find(hand=>hand.side==='右手');
      const photoEdge=leftPinch.update(left,now,threshold,action);
      const photoControl=leftPinch.held||photoEdge==='release';
      if(photoControl)stable.reset();
      // 双手持续动作（展开/合十/贴边）由 TwoPalmTracking 内部做保持与迟滞，
      // 跳过 180ms 防抖直接采用 action，避免展开过程因防抖而卡顿、忽快忽慢。
      const twoHandLive=action==='spread'||action==='joined'||action==='edgeHold';
      const gesture=photoControl?'pinch':(twoHandLive?action:stable.update(action,now));
      const active=action==='pinch'?left:Object.hasOwn(fingerShapes,action)?right:hands[0];
      showResult(gesture,active?.ratio??null);
      lastDeviceLine=stream.getVideoTracks()[0].label+' · '+hands.length+' '+hands.map(h=>handLabel(h.side)+' '+names[h.gesture]).join(' / ');
      $('device').textContent=lastDeviceLine;
      const connection=$('connection');
      if(connection){
        const summary=leftPinch.held?($('photo-dialog')?.open?t('labelPinchShow'):t('labelPinchHeld')):gestureLabels[gesture]||t('gestureNames.unknown');
        if(connection.textContent!==summary)connection.textContent=summary;
      }
      const palm=hands.length===1&&right&&action==='OpenPalm'&&!photoControl?right.points[9]:null;
      // 比心彩蛋序列：传递右手数字手势(1/2/3指)与当前双手爱心状态。
      // rightFinger 来自 classifyHand 的数字手势判据（point/two/three），仅单手比数字手势时有值。
      const rightFinger=right&&right.fingerCount?right.fingerCount:null;
      const bothHeart=hands.length===2&&action==='Heart';
      // 拇指双击 / 敲四指：只喂右手（与音乐绑定一致），返回一次性事件。
      // 命中后 tapDetector.lockUntil 会冻结一小段形态切换，避免敲击时被判成拳头把树收了。
      // tapActive = 命中后的冻结窗口 + 音乐手势「会话」窗口（从拇指刚碰上手指就开始），
      // 因为敲击进行中手型本身就像握拳/花环，只冻结命中之后那一小段根本来不及。
      const tapEvent=tapDetector.update(right,now);
      const tapActive=now<tapDetector.lockUntil||now<tapDetector.activeUntil;
      window.dispatchEvent(new CustomEvent('hand-frame',{detail:{gesture,gap,startGap,palmSize,action:photoControl?'pinch':action,photoEdge,rightOpen:right?.gesture==='OpenPalm',palm,rightFinger,handCount:hands.length,bothHeart,tap:tapEvent,tapActive,tapProgress:tapDetector.progress}}));
      samples++;if(now-rateStart>=1000){$('fps').textContent=t('fps',{n:Math.round(samples*1000/(now-rateStart))});samples=0;rateStart=now;}
    }
    frame=requestAnimationFrame(loop);
  }catch(error){
    if(session!==activeSession)return;
    model?.close();model=null;
    stop();status('cameraPaused',{message:error.message},true);
  }
}
$('start').addEventListener('click',start);
$('stop').addEventListener('click',()=>{stop();status('cameraStopped');});
$('camera').addEventListener('change',()=>{if(stream)start();});
$('mirror')?.addEventListener('change',()=>{$('preview').classList.toggle('mirror',$('mirror').checked);});
$('skeleton')?.addEventListener('change',()=>{if(!$('skeleton').checked)ctx?.clearRect(0,0,canvas.width,canvas.height);});
$('threshold').addEventListener('input',()=>{$('threshold-value').value=Number($('threshold').value).toFixed(2);stable.reset();});
window.addEventListener('pagehide',stop);
if(navigator.mediaDevices){listCameras().catch(()=>{});navigator.mediaDevices.addEventListener('devicechange',()=>listCameras().catch(()=>{}));}

// 语言切换后刷新摄像头区域里已经渲染出来的状态文字。
window.__cameraRefresh=()=>{
 renderStatus();
 if(!running){
  const start=$('start');if(start&&start.disabled===false)start.textContent=$('settings-toggle')?t('startGesture'):t('startCamera');
  const device=$('device');if(device&&!stream)device.textContent=t('notConnected');
  const fps=$('fps');if(fps&&!running)fps.textContent=t('fps',{n:'—'});
  const conn=$('connection');if(conn&&conn.textContent)conn.textContent=t('notConnected');
  showResult(lastGesture,lastRatio);
 }else if(lastDeviceLine){$('device').textContent=lastDeviceLine;}
};
if(typeof onLanguageChange==='function')onLanguageChange(()=>{try{window.__cameraRefresh();}catch(error){console.warn('camera i18n',error);}});
