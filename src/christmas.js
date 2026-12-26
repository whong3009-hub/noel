import * as THREE from 'three';
import {ChristmasScene} from './scene.js';
import {demoCards,makeDemoCard} from './demo-photos.js';
import {fingerShapes} from './hand-routing.js';
import {nextPhotoIndex,movePhotoInOrder} from './shapes.js';
import {SpreadMotion} from './particle-motion.js';
import {connectLighting,MAX_PHOTO_COUNT,DEFAULT_LOVE_TEXT} from './lighting-settings.js';
import {loadSettings,getLighting,getUi,getExtra,uiValue,patchSettings,flushSettings,settingsBackend} from './settings-store.js';
import {SceneBells} from './scene-bells.js';
import {returnPhotoFlight} from './photo-effects.js';
import {ChristmasPhotoFrame} from './photo-frame.js';
import {AnimatedPhoto,AnimatedPlayer,isAnimatedBlob} from './animated-photo.js';
import {VideoPhoto,isVideoFile,VIDEO_LIMITS} from './video-photo.js';
import {MusicPlayer} from './music-player.js';
import {MUSIC_ACTIONS,MUSIC_ACTION_LABELS,registerMusicGesture,unregisterMusicGesture,listMusicGestures,resolveMusicAction,musicGestureBindings,setMusicGesturesEnabled,areMusicGesturesEnabled} from './music-gestures.js';
import './camera.js';
import {isUsageLogEnabled,setUsageLogEnabled,logLine,usageLogInfo,usageLogText,downloadUsageLog,onUsageLogChange} from './usage-log.js';
import {t,initLanguage,onLanguageChange,refreshTranslations,getLanguage} from './i18n.js';
const $=id=>document.getElementById(id),dialog=$('photo-dialog');
// 署名：作者在前，优化维护在后；原来那行英文（Made of A lazy sleep）已按要求删除。
function renderCreatorCredit(){const el=$('creator-credit');if(el)el.innerHTML=t('creatorCreditHtml');}
renderCreatorCredit();
const spreadMotion=new SpreadMotion();
let scene,christmasFrame=null,currentPhoto=-1,previousGesture='none',lastPinchPhoto=-1,handPhotoHeld=false,importing=false;
let mountedVideo=null;   // 当前搬进弹窗的那个视频（全片一个解码器，不重复开）
let mountedTheater=null; // 当前搬进弹窗的动图播放器（单遍播放）
let theaterTimer=0,theaterPhoto=null; // 播完后的「停 1 秒没有新动作就重播」计时
let dialogMediaToken=0;
let dialogObjectUrl='';   // 相框里临时用的 blob URL（原生动画兜底），换图时释放
const captions={tree:['THE CHRISTMAS TREE','让美好，慢慢聚拢'],cloud:['A SKY FULL OF MEMORIES','每一颗星，都有故事'],ring:['THE CHRISTMAS WREATH','把祝福，编成花环'],heart:['ALL THE LOVE WE KEEP','把心意，藏进星光']};
function currentCaptions(shape){const c=t('caption.'+shape);return Array.isArray(c)?c:['',''];}
const shapeGestures={...fingerShapes};
let lastMusicGestureKey='',lastMusicGestureAt=0;   // 音乐手势去抖
let tapProgressKey='';                              // 「1/2」进度提示的去重键
let bootUi={};                                      // 启动时从 user-settings.json 读到的界面偏好
let loveTextSettings={text:DEFAULT_LOVE_TEXT};     // 彩蛋文字，由设置面板更新（默认「你好世界，Hello World」）

// —— 页面存活心跳：让本地服务在浏览器关闭后立刻退出、释放文件占用 ——
// 每 0.8 秒报活一次；页面关闭/刷新时用 sendBeacon 主动通知 /close。
// 即使 beacon 没发出，服务端也会在心跳超时（默认 3 秒）后自行退出。
(()=>{
 let closing=false;
 const ping=()=>{if(closing||settingsBackend()!=='json')return;try{fetch('/heartbeat',{cache:'no-store'}).catch(()=>{});}catch{}};
 const timer=setInterval(ping,800);
 ping();
 const notifyClose=()=>{
  if(closing)return;
  closing=true;clearInterval(timer);
  try{if(navigator.sendBeacon)navigator.sendBeacon('/close','');}catch{}
 };
 addEventListener('pagehide',notifyClose);
 addEventListener('beforeunload',notifyClose);
})();

// —— 比心彩蛋的顺序手势状态机（严格顺序 + 触发后锁定爱心直到真正松手）——
// 严格序列：比 1 指 → 比 2 指 → 比 3 指 → 比爱心（单手或双手）。
//   · 1/2/3 仅作前奏、无视觉反应，只记录进度。
//   · 只有「走完 1→2→3 后再比爱心」才触发「爱心 + 彩蛋文字」。
//   · 直接比爱心（没走前奏，stage=0）→ 忽略，不触发。
//   · 触发后立即切爱心并锁定：至少 LOVE_MIN_HOLD，且必须连续 LOVE_RELEASE_MS
//     检测不到手才解锁。手一直保持爱心不会重复触发；分类抖动成 Fist/joined
//     也不会把爱心误切成树。
const loveSeq={stage:0,lastKey:null,keySince:0,fired:false,needRelease:false,releaseSince:0,activeUntil:0,stage3At:0};
// 独立的爱心锁定：触发后无论分类怎么抖动，都不允许切回树，直到「手真正离开画面」。
const loveLock={armed:false,until:0,releaseSince:0};
let lastHandKey='';
const SEQ_HOLD=200;        // 手势需稳定保持的时长(ms)，防手抖误判
const LOVE_HOLD_MS=340;    // BUGFIX(比3误触彩蛋)：走完3之后，爱心要比前奏数字稳定更久才算数，
                          // 过滤「三指收拢成爱心」过渡帧被误判成 Heart 的情况。
const LOVE_GAP_MS=220;     // 走完3后这段窗口内不接受爱心，隔绝紧邻的收拢过渡帧；不要求松手。
const SEQ_ACTIVE_WINDOW=3000;  // 序列推进后保持「活跃」的时长，期间抑制形态切换，防比123时误触发星云/花环
const LOVE_MIN_HOLD=2800;  // 触发后最短锁定时间，覆盖彩蛋文字整段动画
const LOVE_RELEASE_MS=420; // 连续这么久检测不到手才算松手，单帧抖动不解锁

// —— 形态切换的「延迟确认」——
// 敲击音乐手势时，手的形态和「花环(C形)」「握拳(收树)」几乎一模一样：实测同一个敲击段里
// 花环会闪现 150~300ms、敲四指时整只手全程都是拳头。所以姿态触发的形态切换不再立即生效，
// 而是先挂起一小段，期间若确认是在敲音乐手势，就直接丢弃这次切换。
// 提速：tapDetector 的 activeUntil/lockUntil 已从「拇指碰上手指」就冻结形态切换，
// 敲击期由 tapActive 拦截，dwell 无需再叠加那么久。缩短到刚好盖住误触、又不拖慢正常切换。
const SHAPE_DWELL=260;      // 一般形态（花环/爱心）需要稳定这么久才切（原 420）
const TREE_DWELL=420;       // 收回圣诞树（握拳）（原 760；敲击期由 tapActive 兜底）
const SHAPE_REVERT_MS=2600; // 敲击命中后，可撤销的「误切换」时间窗
const SHAPE_LABELS={tree:'圣诞树',cloud:'星光云',ring:'圣诞花环',heart:'爱心'};
function shapeLabel(shape){return t('shapeName.'+shape)||SHAPE_LABELS[shape]||shape;}
function trackNote(name,index,count){return name+' ('+index+'/'+count+')';}
function syncMotionButton(){const b=$('motion');if(b&&scene)b.textContent=scene.autoRotate?t('pauseRotate'):t('resumeRotate');}
function refreshDynamicTexts(){
 renderCreatorCredit();
 if(!scene)return;
 const cap=currentCaptions(scene.shape);
 const label=$('shape-label'),desc=$('shape-description');
 if(label)label.textContent=cap[0];if(desc)desc.textContent=cap[1];
 const pick=$('photo-pick-hint');if(pick)pick.textContent=t('photoPickHint');
 hudShape(scene.shape);
 hudText('hud-music',lastMusicSnap&&lastMusicSnap.count?t('hudMusicLine',{icon:lastMusicSnap.playing?'▶':'⏸',state:lastMusicSnap.playing?t('statePlaying'):t('statePaused'),name:lastMusicSnap.name,index:lastMusicSnap.index+1,count:lastMusicSnap.count,mode:lastMusicSnap.modeLabel}):t('hudMusicEmpty'));
 if(!hudTouched){hudText('hud-last',t('hudLastWait'));hudText('hud-note',t('hudWaitNote'));}
 if(typeof window.__refreshMusicLabels==='function')window.__refreshMusicLabels();
 if(typeof window.__cameraRefresh==='function')window.__cameraRefresh();
 refreshDemoCards();
 syncMotionButton();
}
let pendingShape=null;      // {shape,interaction,pose,at,dwell} 挂起中的形态
let lastPoseSwitch=null;    // {at,shape,before:{...}} 最近一次姿态触发的切换（供撤销）

// —— 运行日志（调试用）：记录手势分类、形态切换与序列状态机，写入服务端 .debug.log ——
// 浏览器无法直接写本地文件，这里通过 fetch POST 到 /log 端点，由 start_server.py 追加写入文件。
const DBG=[];
let dbgBuf=[];
let dbgTimer=null;
function dbg(tag,msg){
  const line=`[${(performance.now()/1000).toFixed(1)}s] ${tag} ${msg}`;
  DBG.push(line); if(DBG.length>400)DBG.shift();
  // 用户开启「本次使用日志」时同步进日志缓冲：出问题时让他一键导出，不用再靠回忆描述。
  logLine(tag,msg);
  dbgBuf.push(line);
  if(!dbgTimer){
    dbgTimer=setTimeout(()=>{
      dbgTimer=null;
      const chunk=dbgBuf.join('\n'); dbgBuf=[];
      try{fetch('/log',{method:'POST',headers:{'Content-Type':'text/plain'},body:chunk,keepalive:true}).catch(()=>{});}catch(e){}
    },500);
  }
}
window.__dumpDbg=()=>{console.log(DBG.join('\n'));return DBG.join('\n');};
// 归一化当前手势为序列信号：point/two/three/heart/heartHalf/other/none
function loveSeqKey(detail){
  if(detail.bothHeart)return 'heart';            // 双手爱心
  if(detail.rightFinger)return detail.rightFinger; // 数字手势
  if(detail.gesture==='Heart')return 'heartHalf';  // 单手爱心（大爱心/心尖尖）
  if(['HalfCircle','OpenPalm','Fist','spread','joined','edgeHold','pinch'].includes(detail.gesture))return 'other';
  return 'none';
}
const isHeartKey = k => k==='heart'||k==='heartHalf';
function resetLoveSeq(){
 loveSeq.stage=0;loveSeq.lastKey=null;loveSeq.keySince=0;loveSeq.fired=false;
 loveSeq.needRelease=false;loveSeq.releaseSince=0;loveSeq.activeUntil=0;
 loveSeq.stage3At=0;
}
// 返回 'heart' 表示本次严格序列成功触发（应保持爱心显示 + 播放彩蛋文字），否则返回 null。
function handleLoveSequence(detail,now){
  const key=loveSeqKey(detail);

  // —— 触发后的等待：只要「爱心手势结束」（松手 或 换成一个稳定的新手势）就解锁 ——
  // 旧逻辑只认「完全松手 none」，用户比完爱心直接换手势（手没离开画面）会永久卡死。
  // 但也不能一帧抖动就解锁（Heart/Fist 抖动会把爱心误切树），所以要求连续 LOVE_RELEASE_MS
  // 都不是爱心手势才解锁；期间保持爱心、不重置、不重复触发。
  if(loveSeq.needRelease){
    if(isHeartKey(key)){                 // 仍是爱心：保持锁定，不重置、不重复触发
      loveSeq.releaseSince=0;
      loveSeq.lastKey=key;loveSeq.keySince=now;loveSeq.fired=true;
      return null;
    }
    // 非爱心（松手 none / 换手势 Fist、数字、张手…）连续稳定 LOVE_RELEASE_MS 即视为「爱心结束」。
    if(!loveSeq.releaseSince)loveSeq.releaseSince=now;
    if(now-loveSeq.releaseSince<LOVE_RELEASE_MS)return null;
    // 爱心已结束 → 彻底重置，恢复后续手势；本帧继续往下走正常逻辑
    resetLoveSeq();
  }

  // —— 爱心只在 stage 3 触发（走完 1→2→3 之后）——
  if(isHeartKey(key)){
    if(loveSeq.stage!==3){
      // 没走完前奏就比爱心 → 忽略（stage 0/1/2 时爱心不触发）
      if(loveSeq.stage===0){loveSeq.lastKey=key;loveSeq.keySince=now;loveSeq.fired=false;}
      return null;
    }
    // BUGFIX(比3误触彩蛋)：走完 3 后的一小段窗口内不接受爱心。
    // 比 3（三指伸直、小指收拢）在收拢过渡的瞬间常被原始分类判成 Heart，
    // 若此时 stage 已到 3，就会提前触发并消费掉彩蛋 → 用户真正比爱心时反而不出文字。
    // 用时间窗口过滤紧邻的过渡帧，不强制松手，保持连贯比划的顺畅。
    if(now-loveSeq.stage3At<LOVE_GAP_MS){
      if(key!==loveSeq.lastKey){loveSeq.lastKey=key;loveSeq.keySince=now;loveSeq.fired=false;}
      return null;
    }
    // stage 3 且保持爱心稳定 LOVE_HOLD_MS → 触发（比前奏更久，过滤过渡帧）
    if(key!==loveSeq.lastKey){loveSeq.lastKey=key;loveSeq.keySince=now;loveSeq.fired=false;}
    if(loveSeq.fired||now-loveSeq.keySince<LOVE_HOLD_MS)return null;
    loveSeq.fired=true;
    dbg('SEQ',`触发！走完 1→2→3→爱心 → 锁定爱心 ${LOVE_MIN_HOLD}ms + 播放「${loveTextSettings.text}」`);
    resetLoveSeq();
    loveSeq.needRelease=true;   // 触发后必须松手才能再来一轮
    loveLock.armed=true;loveLock.until=now+LOVE_MIN_HOLD;loveLock.releaseSince=0;
    return 'heart';
  }

  // —— 前奏逐级推进：stage 0 期望 point，stage 1 期望 two，stage 2 期望 three ——
  const expect = loveSeq.stage===0?'point':loveSeq.stage===1?'two':loveSeq.stage===2?'three':null;
  if(key===expect){
    if(key!==loveSeq.lastKey){loveSeq.lastKey=key;loveSeq.keySince=now;loveSeq.fired=false;}
    if(loveSeq.fired||now-loveSeq.keySince<SEQ_HOLD)return null; // 稳定保持防抖
    loveSeq.fired=true;
    const next=loveSeq.stage+1;
    loveSeq.stage=next;
    loveSeq.activeUntil=now+SEQ_ACTIVE_WINDOW;   // 刷新活跃窗口，抑制形态切换
    // BUGFIX(比3误触彩蛋)：记录刚走完 3 的时刻，短时间内不接受爱心。
    if(next===3)loveSeq.stage3At=now;
    dbg('SEQ',`前奏推进 stage ${next-1}→${next}（识别到 ${expect}）`);
    return null;
  }

  // —— 其余：保持当前手势 / 无手 / 其他手势 ——
  // 前奏阶段比了别的手势只覆盖记录，不推进也不失败；等下一个期望手势或（stage3 时）爱心。
  // 只要还在比数字手势（key 是 point/two/three），就保持活跃窗口，抑制形态切换。
  if(key==='point'||key==='two'||key==='three'){
    loveSeq.activeUntil=now+SEQ_ACTIVE_WINDOW;
  }
  loveSeq.lastKey=key;
  loveSeq.keySince=now;
  loveSeq.fired=false;
  return null;
}
function setShape(shape,interaction){
 dbg('反应',`形态→${shape}${interaction?(' ('+interaction+')'):''}`);
 spreadMotion.reset();scene.setShape(shape,interaction);
 document.querySelectorAll('[data-shape]').forEach(b=>{b.classList.toggle('selected',b.dataset.shape===shape);b.setAttribute('aria-pressed',String(b.dataset.shape===shape));});
 const cap=currentCaptions(shape);$('shape-label').textContent=cap[0];$('shape-description').textContent=cap[1];
 $('photo-pick-hint').textContent=t('photoPickHint');
 hudShape(shape);
}

// —— 姿态触发的切换：先挂起，稳定够久才真正生效 ——
function requestShape(shape,interaction,pose,dwell=SHAPE_DWELL){
 if(scene.shape===shape&&!scene.immersive&&!scene.palmCloud)return;
 if(pendingShape&&pendingShape.shape===shape&&pendingShape.pose===pose)return;
 pendingShape={shape,interaction,pose,at:performance.now(),dwell};
}
function cancelPendingShape(reason){
 if(!pendingShape)return;
 dbg('反应',`取消形态切换 ${pendingShape.shape}（${reason}）`);
 pendingShape=null;
}
function commitPendingShape(now){
 if(!pendingShape||now-pendingShape.at<pendingShape.dwell)return;
 const p=pendingShape;pendingShape=null;
 // 记录切换前的状态，供「敲击命中后撤销」用
 lastPoseSwitch={at:now,shape:p.shape,before:{
  shape:scene.shape,immersive:scene.immersive,
  spreadTarget:scene.spreadTarget,palmCloud:scene.palmCloud,
 }};
 setShape(p.shape,p.interaction);
}
// 敲击命中：把刚才（敲击前那一下）误切过去的形态撤回来。
// 只对「收回树」「花环」生效——花环是拇指越过手指时的 C 形误读，
// 树是敲四指时整只手的拳头；星云是张掌的自然结果，不动它。
function revertGestureShape(now,label){
 const s=lastPoseSwitch;
 if(!s)return false;
 if(now-s.at>SHAPE_REVERT_MS){lastPoseSwitch=null;return false;}
 if(s.shape!=='tree'&&s.shape!=='ring'){lastPoseSwitch=null;return false;}
 lastPoseSwitch=null;
 const before=s.before;
 setShape(before.shape);
 scene.immersive=before.immersive;
 scene.spreadTarget=before.spreadTarget;
 scene.palmCloud=before.palmCloud;
 dbg('反应',`撤销误切换：${SHAPE_LABELS[s.shape]||s.shape} → ${SHAPE_LABELS[before.shape]||before.shape}`);
 hudGesture(t('hudGestureSuccess',{label}),true,t('hudShapeRestored',{shape:shapeLabel(s.shape)}));
 return true;
}

// —— 左上角「手势指令反馈」面板 ——
// 作用：让人当场知道「这次敲击被认成了什么、执行了什么、到底成没成」。
// 没有这块反馈时，敲完只能靠音乐有没有变来猜，很容易以为是识别不准。
let hudFlashTimer=0;
function hudText(id,text){const el=$(id);if(el)el.textContent=text;}
let hudTouched=false,lastMusicSnap=null;
function hudShape(shape){hudText('hud-shape',shapeLabel(shape));}
function hudMusic(snap){
 if(!snap)return;
 lastMusicSnap=snap;
 const el=$('hud-music');if(!el)return;
 if(!snap.count){el.textContent=t('hudMusicEmpty');el.dataset.tone='idle';return;}
 el.dataset.tone=snap.playing?'ok':'idle';
 el.textContent=t('hudMusicLine',{icon:snap.playing?'▶':'⏸',state:snap.playing?t('statePlaying'):t('statePaused'),name:snap.name,index:snap.index+1,count:snap.count,mode:snap.modeLabel});
}
// ok=true 绿点，false 红点；note 一行补充说明（为什么没成）
// 整块面板也闪一下：只闪一行小字时，人在打字/看画面时根本注意不到。
function hudGesture(main,ok,note){
 hudTouched=true;
 const box=$('hud-last'),noteEl=$('hud-note'),panel=$('gesture-hud');
 if(!box)return;
 box.textContent=main;
 box.dataset.tone=ok?'ok':'bad';
 if(noteEl){noteEl.textContent=note||'';noteEl.dataset.tone=ok?'ok':'bad';}
 // 日志只记「用户可见的指令与结果」：这是排查「我说了但没反应」最直接的证据。
 logLine('指令',`${main}${ok?'':'［未成功］'}${note?' · '+note:''}`);
 box.classList.remove('flash');
 if(panel)panel.classList.remove('flash');
 void box.offsetWidth;      // 强制回流，让动画可重复播放
 box.classList.add('flash');
 if(panel)panel.classList.add('flash');
 clearTimeout(hudFlashTimer);
 hudFlashTimer=setTimeout(()=>{
  box.classList.remove('flash');
  if(panel)panel.classList.remove('flash');
 },900);
}
let photoTransition=null;
let suppressedPhotoPose=null;
let photoPalmLastSeen=-Infinity;
let importedCount=0,skippedCount=0,preloadedCount=0;
// Playback positions can change; tree ornaments retain their original scene indices.
const photoOrder=[];
function visibleOrder(){return photoOrder.filter(slot=>slot<scene.visiblePhotoCount);}

function photoFlight(index, returning){
 const origin=scene.screenPhoto(index);
 if(!origin || scene.reduced)return null;
 const bounds=dialog.getBoundingClientRect();
 // Cloud ornaments may be behind the viewer or project far outside the viewport.
 const projected=Number.isFinite(origin.x)&&Number.isFinite(origin.y)&&origin.z>=-1&&origin.z<=1;
 const startX=projected?Math.max(0,Math.min(innerWidth,origin.x)):innerWidth/2;
 const startY=projected?Math.max(0,Math.min(innerHeight,origin.y)):innerHeight*.82;
 const x=startX-bounds.left-bounds.width/2;
 const y=startY-bounds.top-bounds.height/2;
 const diameter=Math.min(bounds.width,bounds.height);
 const roundClip='circle('+diameter/2+'px at center)';
 const openClip='circle('+(Math.hypot(bounds.width,bounds.height)/2+150)+'px at center)';
 const lift=Math.min(110,Math.max(48,Math.hypot(x,y)*.22));
 const tilt=x<0?-22:22;
 const frames=[
  {offset:0,transform:`translate(${x}px,${y}px) scale(${30/diameter}) rotate(${tilt}deg)`,clipPath:roundClip,borderRadius:'50%'},
  {offset:.32,transform:`translate(${x*.48}px,${y*.48-lift}px) scale(.18) rotate(${-tilt}deg)`,clipPath:roundClip,borderRadius:'50%'},
  {offset:.6,transform:'translate(0,-14px) scale(.34) rotate(4deg)',clipPath:roundClip,borderRadius:'50%'},
  {offset:.86,transform:'translate(0,2px) scale(1.025) rotate(-1deg)',clipPath:openClip,borderRadius:'12px'},
  {offset:1,transform:'translate(0,0) scale(1) rotate(0deg)',clipPath:openClip,borderRadius:'12px'}
 ];
 if(returning){
  frames.reverse();
  for(const frame of frames)frame.offset=1-frame.offset;
 }
 const duration=returning?580:900;
 const animation=dialog.animate(frames,{
  duration,easing:'cubic-bezier(.32,.05,.24,1)',fill:'both'
 });
 if(!returning){
  const reflection=dialog.querySelector('.photo-glass').animate([
   {offset:0,opacity:0,backgroundPosition:'100% 0'},
   {offset:.34,opacity:0,backgroundPosition:'100% 0'},
   {offset:.63,opacity:.85,backgroundPosition:'52% 0'},
   {offset:1,opacity:0,backgroundPosition:'0% 0'},
  ],{duration,easing:'ease-out'});
  animation.finished.catch(()=>reflection.cancel());
 }
 const trail=document.createElement('div');
 trail.className='photo-flight-trail';
 trail.setAttribute('aria-hidden','true');
 trail.popover='manual';
 dialog.append(trail);

 // Keep the trail in the dialog's top layer, while tracking viewport coordinates.
 if(typeof trail.showPopover!=='function'){trail.remove();return animation;}
 trail.showPopover();
 let request=0,previous=null,burst=false;
 function sparkAt(x,y,dx,dy,large=false){
  const spark=document.createElement('i');
  spark.style.left=x+'px';spark.style.top=y+'px';
  spark.style.setProperty('--dx',dx+'px');spark.style.setProperty('--dy',dy+'px');
  spark.style.setProperty('--life',(.45+Math.random()*.4)+'s');
  if(large)spark.className='bright';
  trail.append(spark);spark.onanimationend=()=>spark.remove();
 }
 function emit(){
  if(animation.playState!=='running')return;
  const progress=Number(animation.currentTime)/duration;
  const rect=dialog.getBoundingClientRect();
  const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  const distance=previous?Math.hypot(x-previous.x,y-previous.y):0;
  if(returning||progress<.62){
   const steps=Math.min(24,Math.max(1,Math.ceil(distance/5)));
   for(let i=0;i<steps;i++){
    const u=(i+.5)/steps;
    sparkAt(previous?previous.x+(x-previous.x)*u:x,previous?previous.y+(y-previous.y)*u:y,(Math.random()-.5)*35,12+Math.random()*30,i%7===0);
   }
  }
  if(!burst&&progress>(returning?.94:.61)){
   burst=true;
   const ring=document.createElement('span');ring.className='photo-arrival-ring';
   ring.style.left=x+'px';ring.style.top=y+'px';trail.append(ring);
   ring.onanimationend=()=>ring.remove();
   for(let i=0;i<40;i++){
    const angle=i*Math.PI*2/40,radius=40+Math.random()*100;
    sparkAt(x,y,Math.cos(angle)*radius,Math.sin(angle)*radius,i%6===0);
   }
  }
  previous={x,y};request=requestAnimationFrame(emit);
 }
 request=requestAnimationFrame(emit);
 const clean=()=>{cancelAnimationFrame(request);trail.remove();};
 animation.finished.then(()=>{cancelAnimationFrame(request);setTimeout(()=>trail.remove(),900);},clean);
 return animation;
}

function showNextPinchPhoto(){
 if(!scene.visiblePhotoCount)return;
 if(photoTransition){
  photoTransition.nextPinch=true;
  return;
 }
 showPhoto(nextPhotoIndex(scene.visiblePhotoCount,lastPinchPhoto),true);
}
// 弹窗里的「大图」有三种：静态图、动图、视频。
// 动图与视频都是「召唤出来就从头播一遍」，播完**停在最后一帧、不自动收回**：
// 停 1 秒，这期间没有新的动作（捏合换张、挥手关掉）就从第一帧重播，一直循环下去；
// 只有用户主动收回（捏合松开 / 挥手 / 关掉弹窗）时才真正停止播放、缩回小球。
function clearTheaterEnd(){
 if(theaterTimer){clearTimeout(theaterTimer);theaterTimer=0;}
 theaterPhoto=null;
}
// 从头重播：视频要先把 currentTime 归零（播完停在末尾，直接 play() 不会重来）；
// 动图播放器每次 play() 本身就自带归零（内部 stop() 后 index 从 0 开始）。
function replayTheater(){
 if(mountedVideo){
  try{mountedVideo.video.currentTime=0;}catch{}
  mountedVideo.play();
  return;
 }
 if(mountedTheater) mountedTheater.play();
}
function armTheaterEnd(photo,delay=1000){
 clearTheaterEnd();
 theaterPhoto=photo;
 theaterTimer=setTimeout(()=>{
  theaterTimer=0;
  const same=theaterPhoto===photo;
  theaterPhoto=null;
  if(!same||!dialog.open||currentPhoto<0)return;
  if(scene.photos[scene.selected]!==photo)return;
  // 播完不收回小球：等满 1 秒还是没人动，就从头再放一遍。
  replayTheater();
 },delay);
}
// 画面完全展开后才开始播：视频从头播（loop 已关），动图逐帧播一遍。
function startTheater(){
 if(mountedVideo){mountedVideo.play();return;}
 mountedTheater?.play();
}
function releaseDialogNative(){
 if(dialogObjectUrl){URL.revokeObjectURL(dialogObjectUrl);dialogObjectUrl='';}
}
function releaseDialogVideo(){
 if(!mountedVideo)return;
 mountedVideo.onEnded=null;
 mountedVideo.unmount();
 mountedVideo=null;
}
function releaseDialogPlayer(){
 if(!mountedTheater)return;
 mountedTheater.onEnded=null;
 mountedTheater.stop();
 mountedTheater.canvas.remove();
 mountedTheater=null;
}
async function setDialogMedia(photo){
 const token=++dialogMediaToken;
 const img=$('large-photo'),frame=dialog.querySelector('.photo-frame');
 clearTheaterEnd();
 releaseDialogNative();
 if(photo.video){
  releaseDialogPlayer();
  if(mountedVideo && mountedVideo!==photo.video) mountedVideo.unmount();
  img.style.display='none';
  img.removeAttribute('src');
  mountedVideo=photo.video;
  mountedVideo.onEnded=()=>armTheaterEnd(photo);
  const el=mountedVideo.mount(frame,{play:false});   // 先就位，等飞入动画结束再开播
  christmasFrame?.retarget(el);
  return;
 }
 releaseDialogVideo();
 // 只要原始文件本身是动图，相框里就按帧播——**不依赖**球面那次解码是否成功。
 // 以前球面解码失败（帧数超上限、编码特殊）会退化成静态 JPEG，
 // 相框里拿到的自然也是那张静态图，看起来就是「动图怎么都播不了」。
 const animatedBlob=photo.animated?.blob||photo.mediaBlob||null;
 if(animatedBlob&&(photo.animated||await isAnimatedBlob(animatedBlob))){
  const player=photo.animated
   ?await photo.animated.openTheater().catch(()=>null)
   :await (photo.player??=AnimatedPlayer.create(animatedBlob,{maxSize:960}).catch(()=>null));
  if(token!==dialogMediaToken)return;
  if(player){
   releaseDialogPlayer();
   mountedTheater=player;
   mountedTheater.onEnded=()=>armTheaterEnd(photo);
   img.style.display='none';
   img.removeAttribute('src');
   frame.appendChild(player.canvas);
   christmasFrame?.retarget(player.canvas);
   return;
  }
 }
 if(token!==dialogMediaToken)return;
 releaseDialogPlayer();
 img.style.display='';
 // 最后的兜底：如果浏览器不支持按帧解码（ImageDecoder 不可用），
 // 但文件本身是动图，就直接把原文件交给 <img>，让它按浏览器原生方式动起来，
 // 总比显示一张永远不动的首帧好。
 if(dialogObjectUrl){URL.revokeObjectURL(dialogObjectUrl);dialogObjectUrl='';}
 if(photo.mediaBlob&&await isAnimatedBlob(photo.mediaBlob)){
  dialogObjectUrl=URL.createObjectURL(photo.mediaBlob);
  img.src=dialogObjectUrl;
  dbg('相框','动图播放器不可用，改用浏览器原生播放');
 }else{
  img.src=photo.url;
 }
 christmasFrame?.retarget(img);
}
async function showPhoto(index,fromPinch=false){
 const count=scene.visiblePhotoCount;
 if(!count || photoTransition)return;
 const next=(index+count)%count;
 const slot=visibleOrder()[next];
 const photo=scene.photos[slot];
 const transition={animation:null};
 photoTransition=transition;
 try{
  const image=new Image();
  if(!photo.video&&!photo.animated){
   image.src=photo.url;
   await image.decode().catch(()=>{});
  }
  if(photoTransition!==transition)return;

  if(dialog.open && currentPhoto>=0){
   transition.animation=photoFlight(scene.selected,true);
   await transition.animation?.finished;
   if(photoTransition!==transition)return;
   transition.animation?.cancel();
  }

  currentPhoto=next;
  scene.selected=slot;
  await setDialogMedia(photo);
  $('photo-title').textContent=photo.title;
  $('photo-index').textContent=`${next+1} / ${count}`;
  if(!dialog.open)dialog.showModal();
  christmasFrame?.start();
  if(fromPinch)lastPinchPhoto=next;
  scene.photoRipple(slot);
  transition.arriving=true;
  transition.animation=photoFlight(slot,false);
  await transition.animation?.finished;
  // 飞入动画结束、画面完全展开之后再开始播，避免开头 1 秒被动画挡住。
  if(photoTransition===transition&&dialog.open)startTheater();
 }catch(error){
  if(error.name!=='AbortError')console.error(error);
 }finally{
  if(photoTransition===transition){
   transition.animation?.cancel();
   photoTransition=null;
   if(transition.nextPinch&&handPhotoHeld)showNextPinchPhoto();
  }
 }
}

function dismissPhoto(){
 handPhotoHeld=false;
 clearTheaterEnd();
 releaseDialogVideo();
 releaseDialogNative();
 releaseDialogPlayer();
 dialogMediaToken++;
 photoTransition?.animation?.cancel();
 photoTransition=null;
 christmasFrame?.stop();
 if(dialog.open)dialog.close();
 scene.selected=-1;
 currentPhoto=-1;
}
async function closePhoto(){
 handPhotoHeld=false;
 if(photoTransition?.closing){photoTransition.nextPinch=false;return;}
 if(!dialog.open||currentPhoto<0){dismissPhoto();return;}
 const previous=photoTransition;
 const transition={closing:true,animation:previous?.animation};
 photoTransition=transition;
 try{
  transition.animation=returnPhotoFlight(previous,()=>photoFlight(scene.selected,true));
  await transition.animation?.finished;
 }catch(error){
  if(error.name!=='AbortError')console.error(error);
 }finally{
  if(photoTransition===transition){
   const reopen=transition.nextPinch&&handPhotoHeld;
   dismissPhoto();
   if(reopen){handPhotoHeld=true;showNextPinchPhoto();}
  }
 }
}
function updatePhotoButtons(){
 let list=$('photo-shortcuts');
 if(!list){
  list=document.createElement('div');
  list.id='photo-shortcuts';
  list.setAttribute('aria-label',t('quickPhotoAria'));
  $('photo-status').after(list);
 }
 list.replaceChildren();
 const editor=$('photo-order-list');
 editor.replaceChildren();
 const visible=visibleOrder();
 for(const [position,slot] of visible.entries()){
  const photo=scene.photos[slot];
  const button=document.createElement('button');
  button.setAttribute('aria-label',t('viewPhotoAria',{n:position+1,title:photo.title}));
  const image=document.createElement('img');
  image.src=photo.url;image.alt='';
  button.append(image);
  button.addEventListener('click',()=>showPhoto(position));
  list.append(button);
  const row=document.createElement('li'),name=document.createElement('span'),select=document.createElement('select');
  name.textContent=photo.title;
  select.dataset.slot=String(slot);
  select.setAttribute('aria-label',t('adjustPhotoAria',{n:position+1,title:photo.title}));
  for(const [i,target] of visible.entries())select.add(new Option(t('positionSlot',{n:i+1}),String(target)));
  select.value=String(slot);select.disabled=visible.length<2;
  select.addEventListener('change',()=>{
   if(photoTransition||dialog.open)dismissPhoto();
   movePhotoInOrder(photoOrder,slot,Number(select.value));
   lastPinchPhoto=-1;
   updatePhotoButtons();
   savePhotoOrder();
   editor.querySelector(`select[data-slot="${slot}"]`).focus();
  });
  row.append(image.cloneNode(),name,select);editor.append(row);
 }
}
let lastImportAdded=0;
// 照片顺序写进设置文件（extra.photoOrder），下次打开按这个顺序显示。
function savePhotoOrder(){
 try{patchSettings({extra:{photoOrder:photoOrder.slice()}});}catch{}
}
function applySavedPhotoOrder(){
 let saved=null;
 try{saved=getExtra().photoOrder;}catch{}
 if(!Array.isArray(saved)||!saved.length||saved.length!==photoOrder.length)return false;
 const slots=new Set(photoOrder);
 if(saved.some(slot=>!slots.has(slot))||new Set(saved).size!==saved.length)return false;
 photoOrder.splice(0,photoOrder.length,...saved);
 return true;
}
function userPhotoTotal(){return preloadedCount+importedCount;}
function photoExtraText(total,count){return count>total?t('photoExtraDemo',{n:count-total}):'';}
function renderPhotoStatus(){
 const count=scene.lighting.photoCount;
 const total=userPhotoTotal();
 const extra=photoExtraText(total,count);
 let text='';
 if(importedCount||preloadedCount){
  if(lastImportAdded>0){
   text=t('photoStatusAdded',{added:lastImportAdded,total,extra,skipped:skippedCount?t('photoSkipped',{n:skippedCount}):'',persisted:''});
  }else if(importedCount){
   text=t('photoStatusLoaded',{imported:importedCount,shown:Math.min(count,total),extra,skipped:skippedCount?t('photoSkipped',{n:skippedCount}):''});
  }else{
   text=t('photoStatusPreloaded',{preloaded:preloadedCount,shown:Math.min(count,total),extra});
  }
 }
 if(!text)text=t('photoStatusHint');
 const el=$('photo-status');
 if(el)el.textContent=text;
 const clear=$('clear-photos');
 if(clear)clear.hidden=!(importedCount||preloadedCount);
}
function syncPhotoCount(){
 const count=scene.lighting.photoCount;
 if(photoTransition||dialog.open)dismissPhoto();
 scene.hovered=-1;
 if(lastPinchPhoto>=count)lastPinchPhoto=-1;
 // 示例卡片只补在已有照片之后的空位里；已导入的照片保持原位置不动。
 for(let index=scene.photos.length;index<count;index++){
  const card=demoCards[index%demoCards.length];
  const canvas=makeDemoCard(card,index);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  scene.addPhoto({url:canvas.toDataURL('image/png'),title:card.title,texture});
 }
 for(let slot=photoOrder.length;slot<scene.photos.length;slot++)photoOrder.push(slot);
 updatePhotoButtons();
 renderPhotoStatus();
}
function refreshDemoCards(){
 const user=userPhotoTotal();
 const demo=Math.max(0,scene.photos.length-user);
 if(demo)scene.trimPhotos(demo);
 for(let i=photoOrder.length-1;i>=0;i--)if(photoOrder[i]>=user)photoOrder.splice(i,1);
 syncPhotoCount();
}
// 导入得多了，自动把「照片球数量」调高，保证新追加的照片都看得见（上限 21）。
function ensurePhotoCapacity(total){
 const input=$('fx-photo-count');
 if(!input)return;
 const want=Math.min(MAX_PHOTO_COUNT,Math.max(1,total));
 if(Number(input.value)>=want)return;
 input.value=String(want);
 input.dispatchEvent(new Event('input',{bubbles:true}));
 input.dispatchEvent(new Event('change',{bubbles:true}));
}
function clearUserPhotos(){
 if(!userPhotoTotal())return false;
 if(typeof window!=='undefined'&&window.confirm&&!window.confirm(t('clearPhotosConfirm')))return false;
 dismissPhoto();scene.clearPhotos();photoOrder.length=0;lastPinchPhoto=-1;
 importedCount=0;preloadedCount=0;skippedCount=0;lastImportAdded=0;
 syncPhotoCount();
 return true;
}
async function importPhotos(files){
 if(importing)return;importing=true;$('photos').disabled=true;
 // 三类都收：静态图、动图（GIF/APNG/动态 WebP）、视频（MP4/WebM/MOV…）。
 // 动图逐帧解码后按帧播放；视频只保留一个 <video> 常驻解码，每帧缩绘到 384 贴图。
 const IMAGE_RE=/\.(gif|png|jpe?g|webp|avif|bmp)$/i,IMAGE_MAX=25*1024*1024;
 const isImage=f=>f.type.startsWith('image/')||IMAGE_RE.test(f.name||'');
 const all=[...files];
 const valid=all.filter(f=>isVideoFile(f)?f.size<=VIDEO_LIMITS.maxBytes:(isImage(f)&&f.size<=IMAGE_MAX));
 const invalid=all.length-valid.length;
 // 追加式导入：已有照片（预装 + 之前导入的）全部保留，新照片按导入顺序排在后面。
 const capacity=Math.max(0,MAX_PHOTO_COUNT-userPhotoTotal());
 const accepted=valid.slice(0,capacity);
 const limitSkipped=Math.max(0,valid.length-accepted.length);
 if(!accepted.length){
  if(valid.length&&capacity<=0){
   const extra=photoExtraText(userPhotoTotal(),scene.lighting.photoCount);
   $('photo-status').textContent=t('photoStatusAdded',{added:0,total:userPhotoTotal(),extra,skipped:t('photoLimit',{max:MAX_PHOTO_COUNT,n:valid.length}),persisted:''});
  }else if(all.length){
   $('photo-status').textContent=t('photoSelectError',{mb:Math.round(VIDEO_LIMITS.maxBytes/1024/1024)});
  }
  importing=false;$('photos').disabled=false;$('photos').value='';return;
 }
 const loaded=[];let failed=invalid+limitSkipped,videoFailed=0,videoCount=0,videoStatic=0,heavyVideos=0;
 $('photo-status').textContent=t('photoImporting');
 for(const file of accepted){
  const title=file.name.replace(/\.[^.]+$/,'');
  // 视频：保留一个常驻解码的 <video>，球面每帧缩绘到 384 贴图。
  // 同时播放的视频最多 3 个（每个占一个解码器），超出的只取首帧当静态图，
  // 但弹窗里打开时仍然是完整可播放的原片。
  if(isVideoFile(file)){
   try{
    const clip=await VideoPhoto.create(file,{animate:false});
    if(clip){
     const canAnimate=videoCount<VIDEO_LIMITS.maxCount && (!clip.heavy || heavyVideos<VIDEO_LIMITS.maxHeavy);
     if(canAnimate){clip.start();videoCount++;if(clip.heavy)heavyVideos++;}else videoStatic++;
     loaded.push({url:clip.url,title,texture:clip.texture,video:clip});
     continue;
    }
   }catch(error){
    console.warn('视频无法解码：',file.name,error?.code||error);
   }
   videoFailed++;continue;
  }
  // 动图优先：解码成逐帧贴图；失败或帧数过多则自动回退到静态首帧。
  const animated=await AnimatedPhoto.create(file).catch(()=>null);
  if(animated){
   loaded.push({url:URL.createObjectURL(file),title,texture:animated.texture,animated,mediaBlob:file});
   continue;
  }
  let bitmap;
  try{bitmap=await createImageBitmap(file);const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);const url=c.toDataURL('image/jpeg',.9);const thumb=document.createElement('canvas');thumb.width=thumb.height=512;const context=thumb.getContext('2d'),side=Math.min(c.width,c.height);context.drawImage(c,(c.width-side)/2,(c.height-side)/2,side,side,0,0,512,512);const texture=new THREE.CanvasTexture(thumb);texture.colorSpace=THREE.SRGBColorSpace;loaded.push({url,title,texture,mediaBlob:file});}catch{failed++;}finally{bitmap?.close();}
 }
 if(loaded.length){
  dismissPhoto();
  // 只移除排在末尾的示例卡片，已有用户照片一个都不动。
  const oldUser=userPhotoTotal();
  const oldDemo=Math.max(0,scene.photos.length-oldUser);
  if(oldDemo)scene.trimPhotos(oldDemo);
  const keptOrder=photoOrder.filter(slot=>slot<oldUser);
  lastPinchPhoto=-1;
  for(const p of loaded)scene.addPhoto(p);
  importedCount+=loaded.length;
  skippedCount=failed;
  lastImportAdded=loaded.length;
  photoOrder.length=0;
  for(const slot of keptOrder)photoOrder.push(slot);
  for(let i=0;i<loaded.length;i++)photoOrder.push(oldUser+i);
  syncPhotoCount();
  ensurePhotoCapacity(userPhotoTotal());
  syncPhotoCount();
  if(videoFailed){
   $('photo-status').textContent+=t('photoVideoFailed',{n:videoFailed});
  }else if(videoStatic){
   $('photo-status').textContent+=t('photoVideoStatic',{max:VIDEO_LIMITS.maxCount,heavy:VIDEO_LIMITS.maxHeavy,n:videoStatic});
  }
 }else $('photo-status').textContent=t('photoReadError');
 importing=false;$('photos').disabled=false;$('photos').value='';
}
function setMultilineText(element,text){
 if(!element||typeof text!=='string')return;
 const lines=text.split('\n');
 const nodes=[];
 lines.forEach((line,index)=>{
  if(index>0)nodes.push(document.createElement('br'));
  nodes.push(document.createTextNode(line));
 });
 element.replaceChildren(...nodes);
}
function applyCustomConfig(config){
 if(!config||typeof config!=='object')return;
 if(typeof config.pageTitle==='string'&&config.pageTitle.trim())document.title=config.pageTitle;
 const brandSpan=document.querySelector('.brand > span');
 if(brandSpan&&(config.brandTitle||config.brandSubtitle)){
  const small=brandSpan.querySelector('small');
  const title=typeof config.brandTitle==='string'&&config.brandTitle?config.brandTitle:(brandSpan.firstChild?.textContent||'拾光圣诞');
  const sub=typeof config.brandSubtitle==='string'&&config.brandSubtitle?config.brandSubtitle:(small?.textContent||'A LITTLE CHRISTMAS MAGIC');
  const nextSmall=document.createElement('small');
  nextSmall.textContent=sub;
  brandSpan.replaceChildren(document.createTextNode(title),nextSmall);
 }
 if(typeof config.edition==='string'&&config.edition){
  const el=document.querySelector('.intro .edition');
  if(el)el.textContent=config.edition;
 }
 if(typeof config.headline==='string'&&config.headline)setMultilineText(document.querySelector('.intro h1'),config.headline);
 if(typeof config.subtitle==='string'&&config.subtitle)setMultilineText(document.querySelector('.intro > p'),config.subtitle);
 if(typeof config.footerTagline==='string'&&config.footerTagline){
  const el=document.querySelector('.footer-tagline');
  if(el)el.textContent=config.footerTagline;
 }
}
async function decodePhotoBlob(blob,title){
 // 预装照片也可能是动图：先尝试按动画解码，失败再走静态首帧。
 const animated=await AnimatedPhoto.create(blob).catch(()=>null);
 if(animated)return {url:URL.createObjectURL(blob),title,texture:animated.texture,animated,mediaBlob:blob};
 let bitmap;
 try{
  bitmap=await createImageBitmap(blob);
  const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(bitmap.width*scale));
  c.height=Math.max(1,Math.round(bitmap.height*scale));
  c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);
  const url=c.toDataURL('image/jpeg',.9);
  const thumb=document.createElement('canvas');
  thumb.width=thumb.height=512;
  const context=thumb.getContext('2d'),side=Math.min(c.width,c.height);
  context.drawImage(c,(c.width-side)/2,(c.height-side)/2,side,side,0,0,512,512);
  const texture=new THREE.CanvasTexture(thumb);
  texture.colorSpace=THREE.SRGBColorSpace;
  return {url,title,texture,mediaBlob:blob};
 }finally{bitmap?.close();}
}
async function loadPreloadedPhotos(photoItems){
 const items=photoItems.filter(p=>p&&typeof p.src==='string').slice(0,MAX_PHOTO_COUNT);
 if(!items.length)return;
 const loaded=[];
 let videoCount=0,heavyVideos=0;
 for(const item of items){
  const title=typeof item.title==='string'&&item.title?item.title:t('defaultPhotoTitle');
  const loadingEl=$('loading');
  if(loadingEl&&!loadingEl.hidden)loadingEl.textContent=`${t('loading')} (${loaded.length+1}/${items.length})`;
  try{
   const response=await fetch(item.src,{cache:'no-store'});
   if(!response.ok)continue;
   const blob=await response.blob();
   // 预装的视频（mp4/webm/mov）：和手动导入走同一条路，球面最多 3 个同时播放。
   if(isVideoFile(blob)||/\.(mp4|m4v|webm|mov)$/i.test(item.src)){
    const clip=await VideoPhoto.create(blob,{animate:false});
    if(!clip)continue;
    const canAnimate=videoCount<VIDEO_LIMITS.maxCount&&(!clip.heavy||heavyVideos<VIDEO_LIMITS.maxHeavy);
    if(canAnimate){clip.start();videoCount++;if(clip.heavy)heavyVideos++;}
    loaded.push({url:clip.url,title,texture:clip.texture,video:clip});
    continue;
   }
   loaded.push(await decodePhotoBlob(blob,title));
  }catch{}
 }
 if(loaded.length){
  dismissPhoto();scene.clearPhotos();photoOrder.length=0;lastPinchPhoto=-1;
  importedCount=0;skippedCount=0;preloadedCount=loaded.length;lastImportAdded=0;
  loaded.forEach(p=>scene.addPhoto(p));
  syncPhotoCount();
 }
}
// —— 内置音乐 ——
// 随安装包发布在 music/ 目录（manifest.json 列出曲目），装好就有《圣诞快乐，劳伦斯先生》。
// 用户删掉的内置曲目记在 user-settings.json 的 extra.hiddenMusic 里，下次启动不再加载；
// 不直接删磁盘文件（安装目录可能只读，也不好恢复），想找回点「恢复内置音乐」即可。
const BUILTIN_MUSIC_MANIFEST='music/manifest.json';
function hiddenBuiltins(){
 const list=getExtra().hiddenMusic;
 return new Set(Array.isArray(list)?list:[]);
}
async function loadBuiltinMusic(player){
 if(!player)return 0;
 let manifest=null;
 try{
  const response=await fetch(BUILTIN_MUSIC_MANIFEST,{cache:'no-store'});
  if(response.ok)manifest=await response.json();
 }catch{}
 if(!manifest||!Array.isArray(manifest.tracks)||!manifest.tracks.length)return 0;
 const hidden=hiddenBuiltins();
 const list=manifest.tracks
  .filter(item=>item&&item.file&&!hidden.has(item.id||item.file))
  .map(item=>({id:item.id||item.file,name:item.name||'未命名音乐',artist:item.artist||'',url:`music/${item.file}`}));
 const added=player.addBuiltins(list);
 if(added)dbg('音乐',`已加载内置音乐 ${added} 首：${list.map(t=>t.name).join('、')}`);
 return added;
}
function forgetBuiltinTrack(id){
 const hidden=hiddenBuiltins();
 hidden.add(id);
 patchSettings({extra:{hiddenMusic:[...hidden]}});
}
function setupMusic(){
 if(!$('music-files'))return null;
 const onMusicChange=snap=>{
  const list=$('music-list');
  list.replaceChildren();
  if(!snap.count){
   const empty=document.createElement('li');empty.className='subtle';empty.textContent=t('musicEmptyList');list.append(empty);
  }else{
   // 每行：点名字切歌，右侧 × 从列表删除（内置曲目会记进设置，下次不再出现）。
   for(const track of snap.tracks){
    const item=document.createElement('li');
    item.classList.toggle('current',track.current);
    const name=document.createElement('button');
    name.type='button';name.className='music-track-name';
    name.title=track.artist?`${track.name} · ${track.artist}`:track.name;
    name.textContent=(track.current?'▶ ':'')+track.name;
    name.addEventListener('click',()=>player.playIndex(track.index));
    item.append(name);
    if(track.builtin){
     const tag=document.createElement('span');tag.className='music-track-tag';tag.textContent=t('builtinTag');
     item.append(tag);
    }
    const del=document.createElement('button');
    del.type='button';del.className='music-remove';del.title=t('removeTrackTitle');
    del.setAttribute('aria-label',t('removeTrackAria',{name:track.name}));
    del.textContent='×';
    del.addEventListener('click',()=>{
     const removed=player.removeTrack(track.index);
     if(!removed)return;
     if(removed.builtin&&removed.id)forgetBuiltinTrack(removed.id);
     dbg('音乐',`已删除「${removed.name}」，剩余 ${player.tracks.length} 首`);
    });
    item.append(del);
    list.append(item);
   }
  }
  $('music-status').textContent=snap.count
   ?t('musicTrackStatus',{name:snap.name,index:snap.index+1,count:snap.count,state:snap.playing?t('statePlaying'):t('stateStopped'),mode:snap.modeLabel})
   :t('musicNone');
  $('music-toggle').textContent=snap.playing?t('musicPause'):t('musicPlay');
  $('music-mode').value=snap.mode;
  $('music-volume').value=String(Math.round(snap.volume*100));
  $('music-volume-value').value=Math.round(snap.volume*100)+'%';
  hudMusic(snap);   // 左上角同步「现在在放什么、什么模式」
 };
 const player=new MusicPlayer({onChange:onMusicChange});
 window.__refreshMusicLabels=()=>{try{onMusicChange(player.snapshot());}catch(error){console.warn('music refresh',error);}};
 $('music-files').addEventListener('change',event=>{
  const added=player.addFiles(event.target.files);
  if(added)dbg('音乐',`导入 ${added} 首，当前共 ${player.tracks.length} 首`);
  event.target.value='';
 });
 $('music-toggle').addEventListener('click',()=>player.toggle());
 $('music-stop').addEventListener('click',()=>player.stop());
 $('music-prev').addEventListener('click',()=>player.prev());
 $('music-next').addEventListener('click',()=>player.next());
 $('music-mode').addEventListener('change',event=>player.setMode(event.target.value));
 $('music-volume').addEventListener('input',event=>player.setVolume(Number(event.target.value)/100));
 // 「恢复内置音乐」：把删掉的默认曲目找回来（删错了有退路）。
 $('music-restore')?.addEventListener('click',()=>{
  patchSettings({extra:{hiddenMusic:[]}});
  loadBuiltinMusic(player).then(added=>{
   dbg('音乐',added?`已恢复 ${added} 首内置音乐`:'内置音乐都在列表里');
   hudGesture(added?t('musicRestored'):t('musicAllPresent'),true,
    added?t('musicRestoredDetail'):t('musicNoneToRestore'));
  });
 });
 void loadBuiltinMusic(player);
 const gestureToggle=$('music-gesture-enabled');
 // 设置文件里关过就一直关着；没写过则默认开启。
 setMusicGesturesEnabled(bootUi.musicGesturesEnabled!==false);
 if(gestureToggle){
  gestureToggle.checked=areMusicGesturesEnabled();
  gestureToggle.addEventListener('change',()=>{
   setMusicGesturesEnabled(gestureToggle.checked);
   patchSettings({ui:{musicGesturesEnabled:gestureToggle.checked}});
   dbg('音乐',`手势控制已${gestureToggle.checked?'开启':'关闭'}`);
   hudGesture(gestureToggle.checked?t('musicGestureOn'):t('musicGestureOff'),
    gestureToggle.checked,
    gestureToggle.checked?t('musicGestureOnNote'):t('musicGestureOffNote'));
  });
 }
 // 后续录制好手势后，用 window.__music.registerGesture('识别到的手势名','play'|'stop'|'toggle'|'next'|'prev'|'mode') 绑定即可。
 window.__music={
  player,actions:MUSIC_ACTIONS,bindings:musicGestureBindings,
  registerGesture:registerMusicGesture,unregisterGesture:unregisterMusicGesture,listGestures:listMusicGestures,
  setGestureEnabled:setMusicGesturesEnabled,isGestureEnabled:areMusicGesturesEnabled,
 };
 return player;
}
// —— 界面反馈与使用日志的开关 ——
// 左上角 HUD 有人嫌挡画面、日志有人嫌多余，两个都做成显式开关：
//   HUD 默认显示，选择记在 localStorage（纯外观偏好，跨次保留）；
//   日志默认关闭，内容只存在内存里，关掉/刷新即清空（隐私与「不长期记录」）。
const HUD_VISIBLE_KEY='christmas-gesture-hud-visible';
function applyHudVisible(on){const el=$('gesture-hud');if(el)el.hidden=!on;}
function setupFeedbackSettings(){
 const hudToggle=$('gesture-hud-enabled');
 if(hudToggle){
  let on=true;
  try{const v=localStorage.getItem(HUD_VISIBLE_KEY);if(v!==null)on=v==='1';}catch{}
  hudToggle.checked=on;
  applyHudVisible(on);
  hudToggle.addEventListener('change',()=>{
   applyHudVisible(hudToggle.checked);
   try{localStorage.setItem(HUD_VISIBLE_KEY,hudToggle.checked?'1':'0');}catch{}
   dbg('界面',`左上角手势反馈已${hudToggle.checked?'显示':'隐藏'}`);
   if(hudToggle.checked)hudGesture(t('hudVisibleOn'),true,t('hudVisibleNote'));
  });
 }
 const logToggle=$('usage-log-enabled'),exportBtn=$('usage-log-export'),logStatus=$('usage-log-status');
 const syncLogUI=()=>{
  const info=usageLogInfo();
  if(logToggle)logToggle.checked=info.enabled;
  if(exportBtn){
   exportBtn.disabled=!info.enabled||info.count===0;
   exportBtn.textContent=info.enabled&&info.count?t('exportLogCount',{n:info.count}):t('exportLog');
  }
  if(logStatus)logStatus.textContent=info.enabled
   ?t('usageLogOn',{n:info.count})
   :t('usageLogOff');
 };
 window.__usageLog={info:usageLogInfo,text:usageLogText,export:downloadUsageLog,sync:syncLogUI};
 // 便于自检 / 售后排查：控制台里能查当前彩蛋文字，也能立刻预览一次（不依赖比心手势）。
 window.__fx={
  text:()=>loveTextSettings.text,
  play:text=>{scene.playText(text==null?loveTextSettings.text:String(text));return true;},
  heart:text=>{scene.playHeart(text==null?loveTextSettings.text:String(text));return true;},
  state:()=>{
   const p=scene.particleText;
   return {text:loveTextSettings.text,playing:!!(p&&p.playing),phase:p?p.phase:'-',layout:p?p.lastLayout:null};
  },
 };
 // 售后/自检：能查照片是静态、动图还是视频，也能直接按序号打开（不依赖摄像头）。
 window.__media={
  photos:()=>scene.photos.map(p=>({title:p.title,animated:!!p.animated,video:!!p.video,blob:!!p.mediaBlob,player:!!p.player})),
  animatedState:index=>{
   const p=scene.photos[index==null?scene.selected:index];
   const a=p&&p.animated;
   if(!a)return null;
   return {frames:a.frames.length,totalMs:Math.round(a.total),index:a.index,hasTheater:!!a.theater,
    theater: a.theater?{playing:a.theater.playing,ended:a.theater.ended,count:a.theater.count}:null};
  },
  open:index=>showPhoto(index),
  close:()=>closePhoto(),
  theaterPlaying:()=>!!(mountedTheater&&mountedTheater.playing),
 };
 if(logToggle){
  logToggle.addEventListener('change',()=>{
   setUsageLogEnabled(logToggle.checked);
   if(logToggle.checked){
    logLine('系统',`用户开启本次日志 · 形态=${scene?scene.shape:'-'} · 视口=${innerWidth}×${innerHeight} · ${navigator.userAgent}`);
   }
   syncLogUI();
   if(logToggle.checked)hudGesture(t('usageLogStarted'),true,t('usageLogStartedNote'));
  });
 }
 if(exportBtn)exportBtn.addEventListener('click',()=>{
  const size=downloadUsageLog();
  if(logStatus)logStatus.textContent=t('usageLogExported',{n:size});
  setTimeout(syncLogUI,1500);
 });
 // 条数是连续增长的：每次记录后由 usage-log 通知刷新，不用等点开关才看到最新条数。
 onUsageLogChange(syncLogUI);
 syncLogUI();
 // 未捕获异常也记进去：这是日志最值钱的部分。
 window.addEventListener('error',event=>{
  logLine('异常',`${event.message||'脚本错误'} @ ${String(event.filename||'').split('/').pop()}:${event.lineno||0}`);
  syncLogUI();
 });
 window.addEventListener('unhandledrejection',event=>{
  const reason=event.reason;
  logLine('异常',`未处理的 Promise：${reason&&reason.message?reason.message:String(reason)}`);
  syncLogUI();
 });
 if(isUsageLogEnabled())logLine('系统',`页面加载完成 · 形态=${scene?scene.shape:'-'} · 视口=${innerWidth}×${innerHeight}`);
}
async function init(){
 let config={};
 try{
  const response=await fetch('custom-config.json',{cache:'no-store'});
  if(response.ok){
   const parsed=await response.json();
   if(parsed&&typeof parsed==='object')config=parsed;
  }
 }catch{}
 // 先读设置文件（user-settings.json），后面所有「会记住」的项都从它取初值。
 const savedSettings=await loadSettings();
 // 没有本地服务（静态托管 / 直接打开）时，设置无处保存：用 custom-config.json 里的 settings 作为初始值。
 if(settingsBackend()!=='json'&&config.settings&&typeof config.settings==='object'){
  const seed=config.settings;
  patchSettings({lighting:seed.lighting,ui:seed.ui,extra:seed.extra});
  if(savedSettings.lighting&&getLighting())savedSettings.lighting=getLighting();
 }
 bootUi=getUi();
 // 语言：优先使用设置文件里保存的语言，其次跟随浏览器语言（海外用户直接看到对应语言）。
 window.__settingsPatchLanguage=code=>{patchSettings({ui:{language:code}});};
 initLanguage(typeof bootUi.language==='string'&&bootUi.language?bootUi.language:null);
 onLanguageChange(()=>{try{refreshDynamicTexts();}catch(error){console.warn('i18n refresh',error);}});
 applyCustomConfig(config);
 dbg('设置',`读取设置：来源=${settingsBackend()==='json'?'user-settings.json':'localStorage 回退'} · 手势控制=${bootUi.musicGesturesEnabled===false?'关':'开'}`);
 try{
  scene=new ChristmasScene($('scene'),{theme:config.theme});
 christmasFrame=new ChristmasPhotoFrame(dialog,dialog.querySelector('.photo-frame'),$('large-photo'),$('christmas-frame-canvas'),{reducedMotion:scene.reduced});
 const bells=new SceneBells();
 const music=setupMusic();
 setupFeedbackSettings();   // 左上角反馈显隐 + 本次使用日志开关（必须在 scene/music 之后）
 const lightingControls=$('lighting-controls');
 const panelButtons=[$('guide-toggle'),$('settings-toggle')];
 function openSidePanel(active){
  for(const button of panelButtons){
   const open=button===active;
   $(button.getAttribute('aria-controls')).hidden=!open;
   button.setAttribute('aria-expanded',String(open));
  }
 }
 for(const button of panelButtons){
  button.addEventListener('click',()=>openSidePanel(button.getAttribute('aria-expanded')==='true'?null:button));
 }
 window.addEventListener('camera-error',()=>{openSidePanel($('settings-toggle'));$('status').scrollIntoView({block:'nearest'});});
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||dialog.open)return;
  const active=panelButtons.find(button=>button.getAttribute('aria-expanded')==='true');
  if(active){openSidePanel(null);active.focus();}
 });
 scene.onSettle=kind=>bells.play(kind);
 connectLighting(lightingControls,settings=>{
  const countChanged=scene.lighting.photoCount!==settings.photoCount||!scene.photos.length;
  scene.setLighting(settings);
  loveTextSettings={text:settings.loveText};
  if(countChanged)syncPhotoCount();
  bells.setEnabled(settings.bellSound);
 },config.lighting||null,config.configVersion||null,{
  lighting:savedSettings.lighting,
  save:settings=>patchSettings({lighting:settings}),
 });
 if(Array.isArray(config.photos)&&config.photos.length){
  await loadPreloadedPhotos(config.photos);
  if(applySavedPhotoOrder())updatePhotoButtons();
 }
 if(typeof config.defaultShape==='string'&&Object.hasOwn(captions,config.defaultShape)&&config.defaultShape!=='tree'){
  setShape(config.defaultShape);
 }
 hudShape(scene.shape);
 {const cap=currentCaptions(scene.shape);$('shape-label').textContent=cap[0];$('shape-description').textContent=cap[1];}
 hudGesture(t('hudLastWait'),true,t('hudWaitNote'));hudTouched=false;
 const unlockBells=()=>bells.unlock();
 window.addEventListener('pointerdown',unlockBells);
 window.addEventListener('keydown',unlockBells);
 lightingControls.addEventListener('change',event=>{
  if(event.target.name==='bellSound')unlockBells();
 });
 $('loading').hidden=true;
 // 配置里 autoStartCamera=true 时，页面加载完自动开启手势（免得每次刷新都要再点一次）。
 if(config.autoStartCamera===true)setTimeout(()=>{if($('stop').disabled)$('start')?.click();},400);
 document.querySelectorAll('[data-shape]').forEach(b=>b.addEventListener('click',()=>{dbg('操控',`点击形态按钮 ${b.dataset.shape}`);setShape(b.dataset.shape);}));
 $('photos').addEventListener('change',e=>importPhotos(e.target.files));
 $('clear-photos')?.addEventListener('click',()=>{if(clearUserPhotos())dbg('照片','已清空导入照片');});
 window.__photos={count:()=>scene.photos.length,user:()=>userPhotoTotal(),imported:()=>importedCount,preloaded:()=>preloadedCount,demo:()=>scene.photos.length-userPhotoTotal(),titles:()=>scene.photos.map(p=>p.title),order:()=>photoOrder.slice(),status:()=>$('photo-status')?.textContent||'',language:()=>getLanguage()};
 document.querySelector('.upload-button').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('photos').click();}});
 $('close-photo').addEventListener('click',closePhoto);
 dialog.querySelector('.photo-frame').addEventListener('click',()=>{
  if(document.fullscreenElement)closePhoto();
 });
 dialog.addEventListener('cancel',event=>{event.preventDefault();closePhoto();});
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closePhoto();}});
 $('previous-photo').addEventListener('click',()=>showPhoto(currentPhoto-1));$('next-photo').addEventListener('click',()=>showPhoto(currentPhoto+1));
 document.addEventListener('keydown',e=>{if(dialog.open&&e.key==='ArrowRight')showPhoto(currentPhoto+1);if(dialog.open&&e.key==='ArrowLeft')showPhoto(currentPhoto-1);});
 let down=null;
 $('scene').addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY};});
 $('scene').addEventListener('pointermove',e=>{const i=scene.pick(e.clientX,e.clientY);$('scene').style.cursor=i>=0?'pointer':'grab';});
 $('scene').addEventListener('pointerup',e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<8){const i=scene.pick(e.clientX,e.clientY);if(i>=0)showPhoto(visibleOrder().indexOf(i));}down=null;});
 syncMotionButton();$('motion').addEventListener('click',()=>{scene.autoRotate=!scene.autoRotate;syncMotionButton();});
 $('quality').addEventListener('change',()=>scene.setQuality($('quality').value==='low'));
 // —— 全屏手势控制：全屏时 .control-panel 会被 CSS 隐藏，这里补一组悬浮按钮 ——
 const fsControls=$('fullscreen-controls'),fsGesture=$('fs-gesture'),fsCamera=$('fs-camera');
 const syncFsControls=()=>{
  const stopped=$('stop').disabled;
  fsGesture.textContent=stopped?t('fsGestureOn'):t('fsGestureOff');
  fsGesture.disabled=false;
  fsCamera.textContent=document.body.classList.contains('show-fs-camera')?t('fsCameraHide'):t('fsCameraShow');
  fsCamera.disabled=stopped;
 };
 const peekFsControls=()=>{
  if(!document.fullscreenElement)return;
  fsControls.classList.add('show');
  clearTimeout(peekFsControls.timer);
  peekFsControls.timer=setTimeout(()=>fsControls.classList.remove('show'),3000);
 };
 $('fullscreen').addEventListener('click',async()=>{
  try{
   if(document.fullscreenElement)await document.exitFullscreen();
   else{await document.documentElement.requestFullscreen();peekFsControls();}
  }catch{$('photo-status').textContent=t('fullscreenUnsupported');}
 });
 $('fs-exit').addEventListener('click',()=>{document.exitFullscreen().catch(()=>{});});
 fsGesture.addEventListener('click',()=>{
  ($('stop').disabled?$('start'):$('stop')).click();
  syncFsControls();peekFsControls();
 });
 fsCamera.addEventListener('click',()=>{
  const on=!document.body.classList.contains('show-fs-camera');
  document.body.classList.toggle('show-fs-camera',on);
  if(on&&!$('show-camera').checked){$('show-camera').checked=true;$('show-camera').dispatchEvent(new Event('change'));}
  syncFsControls();peekFsControls();
 });
 document.addEventListener('fullscreenchange',()=>{
  if(document.fullscreenElement){syncFsControls();peekFsControls();}
  else{clearTimeout(peekFsControls.timer);fsControls.classList.remove('show');document.body.classList.remove('show-fs-camera');syncFsControls();}
 });
 addEventListener('pointermove',peekFsControls);
 addEventListener('keydown',event=>{
  if(!document.fullscreenElement||dialog.open||event.altKey||event.ctrlKey||event.metaKey)return;
  if(event.key==='g'||event.key==='G'){event.preventDefault();fsGesture.click();}
  if(event.key==='c'||event.key==='C'){event.preventDefault();if(!fsCamera.disabled)fsCamera.click();}
 });
 new MutationObserver(syncFsControls).observe($('stop'),{attributes:true,attributeFilter:['disabled']});
 $('show-camera').addEventListener('change',syncFsControls);
 syncFsControls();
// 手势／键盘触发音乐动作的统一入口（按钮走播放器自身监听，这里只管手势）。
function runMusicAction(player,action){
 if(!player||!action)return;
 if(action===MUSIC_ACTIONS.PLAY)player.play();
 else if(action===MUSIC_ACTIONS.PAUSE)player.pause();
 else if(action===MUSIC_ACTIONS.STOP)player.stop();
 else if(action===MUSIC_ACTIONS.TOGGLE)player.toggle();
 else if(action===MUSIC_ACTIONS.NEXT)player.next();
 else if(action===MUSIC_ACTIONS.PREV)player.prev();
 else if(action===MUSIC_ACTIONS.MODE)player.cycleMode();
}
// 执行一条手势音乐指令，并把「认成了什么 / 执行了什么 / 成没成」写到左上角。
function performMusicCommand(label,action,player){
 if(!action){
  hudGesture(t('gestureNotExecuted',{label}),false,areMusicGesturesEnabled()
   ?t('musicNotBoundNote')
   :t('musicGestureDisabledNote'));
  return false;
 }
 const before=player?player.snapshot():null;
 // 敲击前那一下常把形态误切（花环/收树）。只要认出了敲击手势，就先把形态还原回去——
 // 不管有没有导入音乐，敲手指都不该顺手改掉画面。
 revertGestureShape(performance.now(),label);
 if(!player||!before.count){
  hudGesture(t('gestureExecuted',{label,action:MUSIC_ACTION_LABELS[action]}),false,t('musicNeedImportNote'));
  return false;
 }
 // —— 变通：先看「现在是什么状态」，再决定这个手势要不要真的动手 ——
 // 同一个敲击，在「正在播」和「没在播」两种状态下该做的事正好相反。
 // 如果已经处在目标状态（比如本来就是暂停又敲暂停），不要装作执行成功，
 // 直接把「当前就是这个状态、该用哪个手势」写清楚，否则人会以为手势没被认出来。
 if(action===MUSIC_ACTIONS.PAUSE&&!before.playing){
  hudGesture(t('gestureExecuted',{label,action:t('musicAlreadyPaused')}),true,t('musicWantContinue',{name:before.name,index:before.index+1,count:before.count}));
  return true;
 }
 if(action===MUSIC_ACTIONS.PLAY&&before.playing){
  hudGesture(t('gestureExecuted',{label,action:t('musicAlreadyPlaying')}),true,t('musicWantStop',{name:before.name,index:before.index+1,count:before.count}));
  return true;
 }
 // toggle：这一下到底是「开始」还是「暂停」，由敲之前的播放状态决定。
 const wantPlaying=action===MUSIC_ACTIONS.PAUSE?false
  :action===MUSIC_ACTIONS.PLAY?true
  :!before.playing;      // TOGGLE
 runMusicAction(player,action);
 const snap=player.snapshot();
 if(action===MUSIC_ACTIONS.PLAY||action===MUSIC_ACTIONS.PAUSE||action===MUSIC_ACTIONS.TOGGLE){
  // play() 是异步的，浏览器还可能拦截自动播放；等 400ms 看真实结果再定论。
  // 关键：这里必须按「想要的结果」判断，不能只看 playing——否则「切到暂停」会被误报成拦截。
  hudGesture(t('gestureExecuted',{label,action:wantPlaying?t('musicActionLabels.play'):t('musicActionLabels.pause')}),true,trackNote(snap.name,snap.index+1,snap.count));
  const targetPlaying=wantPlaying;
  setTimeout(()=>{
   const now=player.snapshot();
   if(targetPlaying&&!now.playing)
    hudGesture(t('gestureExecuted',{label,action:t('musicActionLabels.play')}),false,t('musicAutoplayBlockedNote'));
   else if(!targetPlaying&&now.playing)
    hudGesture(t('gestureExecuted',{label,action:t('musicActionLabels.pause')}),false,t('musicPauseFailedNote'));
   else
    hudGesture(t('gestureExecuted',{label,action:(now.playing?'▶ ':'⏸ ')+(now.playing?t('statePlaying'):t('statePaused'))}),true,trackNote(now.name,now.index+1,now.count));
  },400);
  return true;
 }
 let note='';
 if(action===MUSIC_ACTIONS.MODE)note=t('musicModeNote',{mode:snap.modeLabel});
 else if(action===MUSIC_ACTIONS.NEXT||action===MUSIC_ACTIONS.PREV)
  note=snap.playing?trackNote(snap.name,snap.index+1,snap.count)+' · '+t('statePlaying'):t('musicTapPausedNote',{name:snap.name,index:snap.index+1,count:snap.count});
 else note=trackNote(snap.name,snap.index+1,snap.count)+' · '+(snap.playing?t('statePlaying'):t('statePaused'));
 hudGesture(t('gestureExecuted',{label,action:MUSIC_ACTION_LABELS[action]}),true,note);
 return true;
}
window.addEventListener('hand-frame',({detail:{gesture,gap,startGap,palmSize,action,photoEdge,rightOpen,palm,rightFinger,bothHeart,tap,tapActive,tapProgress}})=>{
  // 记录检测结果：仅在手势发生变化时打点，避免每帧刷屏。
  const handKey=`${gesture}/${action}/f=${rightFinger||'-'}/bh=${bothHeart?1:0}`;
  if(handKey!==lastHandKey){
    lastHandKey=handKey;
    dbg('手型',`gesture=${gesture} action=${action} 数字=${rightFinger||'-'} 双手爱心=${bothHeart?'是':'否'}`);
  }
  if(photoEdge==='release'&&handPhotoHeld)closePhoto();
  if(photoEdge==='press'){
   handPhotoHeld=true;
   showNextPinchPhoto();
  }

  const now=performance.now();
  // —— 音乐手势接口：录制好新手势后把它绑定到动作即可，无需改这里 ——
  const musicAction=music?resolveMusicAction({gesture,action}):null;
  if(musicAction){
   const musicKey=`${gesture}/${action}/${musicAction}`;
   if(musicKey!==lastMusicGestureKey&&now-lastMusicGestureAt>350){
    lastMusicGestureKey=musicKey;lastMusicGestureAt=now;
    dbg('音乐',`手势 ${gesture}/${action} → ${musicAction}`);
    performMusicCommand(`${gesture}`,musicAction,music);
   }
  }
  // —— 时序手势（拇指敲两下）：独立通道，来了就执行，不走上面的 350ms 去抖 ——
  //    tap-gestures.js 内部已有自己的去抖与冷却，两次敲击本就是两个离散事件，
  //    再用 350ms 门限会把第二次击打吞掉。
  if(tap){
   const tapAction=music?resolveMusicAction({musicGesture:tap.key}):null;
   // 把四指比值一起记下来：以后再有「敲无名指却认成中指」这类问题，
   // 直接从日志看当时谁压得更深，不必再靠猜。
   const r=tap.ratios?` [比值 食${(tap.ratios.index??0).toFixed(2)} 中${(tap.ratios.middle??0).toFixed(2)} 无名${(tap.ratios.ring??0).toFixed(2)} 小${(tap.ratios.pinky??0).toFixed(2)}]`:'';
   dbg('手势',`${tap.label}（间隔 ${tap.gapMs}ms）→ ${tapAction||'未绑定'}${r}`);
   performMusicCommand(tap.label,tapAction,music);
   tapProgressKey='';
  }else{
   // 只敲了一下时给个「1/2」的进度提示，让人知道第一下已经被记下了。
   const finger=tapProgress?.pendingFinger;
   const key=finger?('1/2-'+finger):(tapProgress?.pendingKnock?'1/2-knock':'');
   if(key&&key!==tapProgressKey){
    tapProgressKey=key;
    const who=finger?t('fingerNames.'+finger):'';
    hudGesture(finger?t('tapProgressOne',{who}):t('tapProgressFour'),true,t('tapProgressNote'));
   }else if(!key&&tapProgressKey){
    tapProgressKey='';
   }
  }

  // 比心彩蛋：走完 1→2→3 后比爱心，才触发。
  // action 是未经过 180ms 稳定器的原始路由结果：触发帧用它判断「是否还在爱心」，
  // 避免稳定器还停留在 Fist 时爱心形态晚一拍出现、被下一帧切回树。
  if(handleLoveSequence({gesture,action,rightFinger,bothHeart},now)==='heart'){
   if(scene.shape!=='heart')setShape('heart');   // 触发帧立刻切爱心，和文字同步
   // 文字留空 = 用户不要那句话（只留形态爱心，不放粒子文字），不能偷偷回退默认值。
   if(loveTextSettings.text.trim())scene.playText(loveTextSettings.text);
  }
  // 注意：action 是原始路由结果，但若稳定器已经稳定在 Fist（拳头），就不能因为某一帧
  // 原始判定飘成 Heart 而把 heartNow 拉成真——否则握拳会被当成「比心」，还会误触爱心锁定。
  const heartNow = bothHeart || (action==='Heart'&&gesture!=='Fist') || gesture==='Heart';

  // —— 触发后锁定爱心：最短保持 LOVE_MIN_HOLD 覆盖「我爱你」动画，期间任何形态切换都拦截。
  //    之后只要「爱心手势结束」（松手 或 换成稳定的新手势）连续 LOVE_RELEASE_MS 即解锁，
  //    不再要求手必须完全离开画面，避免比完爱心换手势后再也不响应。
  if(loveLock.armed){
   if(heartNow||now<loveLock.until){
    loveLock.releaseSince=0;
   }else{
    if(!loveLock.releaseSince)loveLock.releaseSince=now;
    if(now-loveLock.releaseSince>=LOVE_RELEASE_MS){
     loveLock.armed=false;loveLock.releaseSince=0;
     dbg('SEQ','爱心手势结束，解除锁定，恢复形态切换');
     // 关键：让解锁后的第一帧新手势必定被当作「新变化」处理，
     // 否则锁定期被刷新的 previousGesture 会让同一个手势被忽略。
     previousGesture='__love_lock__';
    }
   }
  }

  // —— 音乐手势会话期间冻结形态切换 ——
  //    拇指敲击时手型本身就像「C 形花环」「握拳收树」，只冻结命中之后那一小段根本来不及：
  //    tap-gestures.js 现在从「拇指刚碰上手指」就算会话开始（activeUntil），命中后再延长 2.2s。
  //    这期间挂起中的形态切换直接作废，一帧都不许切。
  if(tapActive){
   cancelPendingShape('正在做音乐手势');
   previousGesture='none';
   return;
  }

  // —— 序列/爱心活跃期间抑制形态切换：比 1/2/3 前奏时手指易被误判成
  //    OpenPalm(星云)/HalfCircle(花环)，期间任何非爱心形态都必须跳过。
  //    注意：needRelease 只负责「彩蛋是否可再次触发」，不参与形态抑制——
  //    否则比完爱心只要手还在画面里，所有手势形态都会被永久锁住。
  const seqActive = now < loveSeq.activeUntil;
  const seqLocked = seqActive || loveLock.armed;
  if(seqLocked){
   // BUGFIX(比3误变爱心)：这里原本用 heartNow 判断，而 heartNow 里含
   // `action==='Heart'&&gesture!=='Fist'`——action 是未经稳定器的原始路由结果。
   // 比 1/2/3 前奏时，手指收拢/张开的过渡帧常被原始分类飘成 Heart，只要一帧命中
   // 就把形态切到爱心。改为只认稳定器已确认的 gesture==='Heart' 或双手爱心，
   // 单帧原始 action 不再能触发切形态。
   const heartConfirmed=bothHeart||gesture==='Heart';
   if(heartConfirmed&&scene.shape!=='heart')setShape('heart');
   // 锁定期不刷新 previousGesture，解锁后新手势才能正常触发切换。
   return;
  }

  // 原始路由(action)与稳定器(gesture)偶尔会不一致：拳头与「心尖尖」在几何上高度重叠，
  // 边界帧可能一边判 Fist 一边判 Heart。以前这里要求严格相等，不一致就当作 'none'，
  // 结果 pendingShape 每帧被 cancelPendingShape('姿态已改变') 作废，形态永远到不了 760ms 就重来。
  // 现在对同一族（爱心/拳头）做容错：以稳定器为准，且**拳头优先**——握拳是明确的收势。
  const heartFistPair=(a,b)=>(a==='Fist'&&b==='Heart')||(a==='Heart'&&b==='Fist');
  const pose=action===gesture?gesture:(heartFistPair(action,gesture)?gesture:'none');
  const photoControl=photoEdge||handPhotoHeld||photoTransition?.closing;
  if(rightOpen&&(photoControl||Number.isFinite(photoPalmLastSeen)))photoPalmLastSeen=now;
  else if(!rightOpen&&now-photoPalmLastSeen>250)photoPalmLastSeen=-Infinity;
  if(pose!=='OpenPalm'||photoControl||Number.isFinite(photoPalmLastSeen)||suppressedPhotoPose)scene.movePalm(null);
  if(photoControl){
   if(pose!=='none'&&pose!=='unknown'&&pose!=='pinch')suppressedPhotoPose=pose;
   previousGesture='none';
   return;
  }
  if(suppressedPhotoPose){
   if(action===suppressedPhotoPose)return;
   if(action!==gesture)return;
   suppressedPhotoPose=null;
  }
  // 快速炸开：双手合十后快速张开，应立即触发完全炸开，不按缓慢拉开处理。
  // 判定：上一帧处于合十(joined)，本帧直接进入 spread，且双手拉开速度足够快。
  if(pose==='spread'&&previousGesture==='joined'&&Number.isFinite(gap)&&Number.isFinite(startGap)){
    const {speed}=spreadMotion.update(gap,performance.now(),palmSize,startGap);
    if(speed>1.2||gap-startGap>.18){
      if(!scene.immersive)setShape('cloud',true);
      scene.edgeHeld=false;
      scene.spreadTarget=1; // 直接完全炸开
      if(!scene.reduced)scene.spin=Math.max(scene.spin,2);
      spreadMotion.reset();
      previousGesture=gesture;
      return;
    }
  }
  if(pose!=='spread'&&pose!=='none'&&pose!=='unknown')spreadMotion.reset();
  // 只有这几类姿态会触发形态切换；换到别的姿态就把挂起的切换作废。
  const shapePose=Object.hasOwn(shapeGestures,pose)||pose==='Fist'||pose==='joined';
  if(!shapePose)cancelPendingShape('姿态已改变');
  commitPendingShape(now);
  if(Object.hasOwn(shapeGestures,pose)){
   const shape=shapeGestures[pose];
   if(previousGesture!==pose&&(scene.shape!==shape||scene.immersive||scene.palmCloud))requestShape(shape,undefined,pose,SHAPE_DWELL);
  }else if(pose==='Fist'||pose==='joined'){
   if(dialog.open||photoTransition)closePhoto();
   requestShape('tree',pose==='joined',pose,TREE_DWELL);
  }else if(pose==='OpenPalm'&&!Number.isFinite(photoPalmLastSeen)){
   if(!scene.palmCloud)setShape('cloud','openPalm');
   scene.movePalm(palm,now);
  }else if(pose==='edgeHold'){
   // 拉到画面边缘：不再一帧把展开度打到 1（会瞬跳、镜头同时前冲），
   // 改成按帧渐进（约 0.8 秒到满），手继续外推才继续开，观感跟随手。
   if(!scene.immersive&&scene.shape!=='cloud')setShape('cloud',true);
   else if(!scene.immersive&&scene.spreadTarget>.62)setShape('cloud',true);
   scene.edgeHeld=true;
   scene.spreadTarget=Math.min(1,scene.spreadTarget+.07);
  }else if(pose==='spread'&&Number.isFinite(gap)&&Number.isFinite(startGap)){
   const {spread,speed}=spreadMotion.update(gap,performance.now(),palmSize,startGap);
   // 双掌朝外缓缓拉开：展开度由双手距离(gap)渐进驱动，拉得越开星云越散。
   const target=spread;
   if(target>.002||scene.immersive){
    if(!scene.immersive)setShape('cloud',true);
    scene.edgeHeld=false;
    scene.spreadTarget=target;
    if(!scene.reduced)scene.spin=Math.max(scene.spin,Math.min(2,speed*1.15));
   }
  }
  // 离开贴边状态：只解除「星尘减速」，保持当前展开度，交给后续 spread 帧按双手距离接管，
  // 避免手收回时星云突然从全开猛缩回去。
  if(previousGesture==='edgeHold'&&pose!=='edgeHold')scene.edgeHeld=false;
  previousGesture=gesture;
 });
 window.addEventListener('pagehide',()=>{christmasFrame?.dispose();bells.dispose();scene.dispose();},{once:true});
 }catch(error){$('loading').textContent=t('loadingError',{message:error.message});}
}
init();
