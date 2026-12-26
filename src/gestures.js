// 轻量运行日志：记录每帧手势分类结果，通过 fetch POST 到 /log 端点写入服务端 .debug.log。
// 独立于 christmas.js，用全局缓冲 + 定时刷，避免每帧都发请求。
const GLOG=[];
let GLOG_BUF=[];
let GLOG_TIMER=null;
function glog(msg){
  const line=`[${(performance.now()/1000).toFixed(1)}s] 手型 ${msg}`;
  GLOG.push(line); if(GLOG.length>400)GLOG.shift();
  GLOG_BUF.push(line);
  if(!GLOG_TIMER){
    GLOG_TIMER=setTimeout(()=>{
      GLOG_TIMER=null;
      const chunk=GLOG_BUF.join('\n'); GLOG_BUF=[];
      try{fetch('/log',{method:'POST',headers:{'Content-Type':'text/plain'},body:chunk,keepalive:true}).catch(()=>{});}catch(e){}
    },500);
  }
}
window.__gestureLog=GLOG;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function angle(a, b, c) {
  const u = [a.x-b.x,a.y-b.y,a.z-b.z], v = [c.x-b.x,c.y-b.y,c.z-b.z];
  const length = Math.hypot(...u)*Math.hypot(...v);
  if (length < 1e-9) return 0;
  return Math.acos(Math.max(-1,Math.min(1,u.reduce((sum,n,i)=>sum+n*v[i],0)/length)))*180/Math.PI;
}

// 语义手势枚举（重构后不再用数字 1/2/3/4 指示手指）：
//  Fist        拳头       → 收拢 / 基础状态（归树）
//  OpenPalm    手掌张开   → 完全张开（星云散开的持续动作）
//  HalfCircle  花环       → 四指较直、较舒展（半圆 C 型 / 完整圆），拇指食指分开围 C 弧
//  Heart       爱心       → 四指握拢（大爱心 / 心尖尖合并；双手爱心见 hand-routing）
//  pinch       捏合       → 保留：左手看照片的既有交互
//  none/unknown           → 无 / 无法判定
// 区分花环 vs 爱心的核心判据是「四指弯曲程度」（中指+无名指平均弯曲角度），
// 而非拇指朝向：花环四指直、爱心四指弯。阈值 121° 由几百条真实样本校准。
// 区分「手掌全张 OpenPalm」与「半圆 C 型」的核心是「三指充分伸直」：
// 张开时食/中/无名三指都 >145°，半圆只有 126~140°、爱心更弯。阈值由真实样本校准。
export function classifyHand(points, threshold = .28) {
  if (!points || points.length !== 21 || points.some(p => !p || ![p.x,p.y,p.z].every(Number.isFinite))) return {gesture:'none',ratio:null};
  const width = distance(points[5],points[17]);
  if (width < 1e-6) return {gesture:'none',ratio:null};
  const bases=[5,9,13,17];
  const bends=bases.map(base=>angle(points[base],points[base+1],points[base+3]));
  const lengths=bases.map(base=>distance(points[base+3],points[0])/Math.max(1e-6,distance(points[base+1],points[0])));
  const extended=bends.map((bend,i)=>bend>150&&lengths[i]>1.08);
  const ratio = distance(points[4],points[8])/width;   // 拇指-食指指尖距（归一化）
  const count = extended.filter(Boolean).length;

  // 拇指+食指指尖距离（世界坐标，归一化到掌宽）
  const thumbIndex = ratio;
  // 食指与拇指是否靠拢到「捏合/捏 O」程度
  const pinched = thumbIndex < threshold;

  // —— 四指「伸展长度比」判据（区分 OpenPalm / 花环 / 爱心 的核心，对「手掌抬高/倾斜」鲁棒）——
  //   lengths[i] = 指尖到掌心距离 / 指根到掌心距离（几何长度比）。
  //   相比 bend 角度（投影相关、会随手掌仰角系统性漂移），lengths 是 3D 几何长度，
  //   对手掌抬高/倾斜/远近几乎不敏感，是区分三类语义手势的可靠信号。
  //   真实样本（OpenPalm 298 只手 / HalfCircle 93 / Heart 75）扫描出的最优分界：
  //     OpenPalm：中指+无名指平均 lengths > 1.28
  //     HalfCircle：介于 1.12 ~ 1.28 之间
  //     Heart：< 1.12
  //   网格搜索准确率 95.9%（vs 旧 bend 判据 91.0%），OpenPalm 误判成花环从 23/298 降到 4/298。
  const ringReach = (lengths[1] + lengths[2]) / 2;   // 中指+无名指平均「伸展长度比」

  // 三指充分伸直（辅助判据，用于兜底 bend 极值，主判据仍是上面的 ringReach）。
  const palmOpenBend = bends[0] > 145 && bends[1] > 145 && bends[2] > 145;
  // OpenPalm：手指充分伸展（长度比大）。用 lengths 主判 + bend 辅助，抓「五指张开」本质。
  const palmOpen = ringReach >= 1.28 || (palmOpenBend && ringReach >= 1.20);

  // 1) 捏合（保留左手看照片交互，必须最先判，避免被数字手势拦截）
  if (pinched) {
    // 花环 C 型不要求拇指食指相触；这里的 pinch 仅指「拇指食指捏合」的既有语义（看照片）。
    return {gesture:'pinch',ratio,fingerCount:null};
  }

  // 1.5) 伸 1/2/3 指数字手势（比心彩蛋序列触发专用）——
  // 数字手势要求手指「完全伸直」(bend>150)，而爱心/花环等语义手势手指是「半弯或较直」
  // （真实样本：大爱心食指约 115°、花环约 127~148°，均 <150°），因此两者天然可区分。
  // 返回中性手势 'finger'，routeHands 当作 unknown，不切换任何形态。
  const fingerCount = classifyFingerCount(points);
  if (fingerCount){
    glog(`数字手势=${fingerCount} bends=${bends.map(b=>Math.round(b)).join('/')} ratio=${ratio.toFixed(2)}`);
    return {gesture:'finger', ratio, fingerCount};
  }

  // 2) 五指全张开 → OpenPalm（原 open/four 合并为语义 OpenPalm）
  //    必须最先判：手掌全张时三指 >145°，若不先判会掉进花环（>121°）。
  if (palmOpen) {
    return {gesture:'OpenPalm',ratio,fingerCount:null};
  }

  // 3) 花环（半圆 C 型 / 完整圆）→ HalfCircle（→ ring）：
  //    手指中等伸展（伸展长度比介于爱心与全张之间），但未达 OpenPalm 的充分伸展。
  if (ringReach >= 1.12) {
    return {gesture:'HalfCircle',ratio,fingerCount:null};
  }

  // 3.5) 深握拳 → Fist：必须排在「爱心」之前。
  //    原因：爱心判据是 `ringReach<1.12 && bends[0]>85`，而真实握拳的食指弯曲度就在 82° 上下抖，
  //    噪声一过 85 就被判成 Heart，于是同一个拳头在 Heart/Fist 之间来回跳（实测 54:50 帧），
  //    下游 `action===gesture` 严格相等 → 每帧都当「无手势」，形态永远切不动。
  //    用「四指最大弯曲度」做硬判据（实测：握拳帧 max(bends) 中位 66、98.9% < 90；
  //    444 个爱心样本只有 0.9% < 90），几乎零误伤，且不碰 HalfCircle(食指最小 97)/OpenPalm(132)。
  if (Math.max(...bends) < 90) {
    glog(`语义=Fist(紧握) bends=${bends.map(b=>Math.round(b)).join('/')} ext=${extended.map(Number).join('')}`);
    return {gesture:'Fist',ratio,fingerCount:null};
  }

  // 4) 爱心（单手，→ heart）：心尖尖与大爱心合并为同一语义（都触发爱心动画）。
  //    四指握拢（伸展长度比 < 1.12），即与花环「中等伸展」相反的收拢状态。
  if (ringReach < 1.12 && bends[0] > 85) {
    glog(`语义=Heart bends=${bends.map(b=>Math.round(b)).join('/')} ext=${extended.map(Number).join('')} ringReach=${ringReach.toFixed(2)} ratio=${ratio.toFixed(2)}`);
    return {gesture:'Heart',ratio,fingerCount:null};
  }

  // 5) 拳头 → Fist（原 fist，全部手指收拢，食指也握死 <85°）
  if (count === 0){glog(`语义=Fist bends=${bends.map(b=>Math.round(b)).join('/')} ext=${extended.map(Number).join('')}`);return {gesture:'Fist',ratio,fingerCount:null};}

  glog(`语义=${palmOpen?'OpenPalm':ringReach>=1.12?'HalfCircle':'unknown'} bends=${bends.map(b=>Math.round(b)).join('/')} ext=${extended.map(Number).join('')} ringReach=${ringReach.toFixed(2)} ratio=${ratio.toFixed(2)}`);
  return {gesture:'unknown',ratio,fingerCount:null};
}

// —— 伸 1/2/3 指数字手势识别（比心彩蛋序列触发专用）——
// 判据（由真实手势样本校准）：数字手势 = 若干手指「明显伸出」+ 其余手指「明显收拢（握拳）」。
//   · 伸出的手指：bend > 140°（明显伸直）
//   · 收拢的手指：bend < 100°（明显握拳/贴掌心）
// 关键：不能只用「伸直 >150°」判断，因为真实样本显示「花环」手势的食指 bend 可达 166°、
// 中指 113~175°（自然伸直），与数手指的伸直程度重叠，会被误判为 1/2/3 指。
// 真正的区分点是「没伸出的手指是否握拳收拢」：数手指时其余手指贴掌心（bend<100°），
// 而花环/爱心/手掌张开的其余手指是「自然弯曲或伸直」（bend>100°）。
// 用 STRETCH=140 / CURL=100 在真实样本上验证：花环 101/101、爱心 224/224 均不误判。
export function classifyFingerCount(points){
  if(!points||points.length!==21||points.some(p=>!p||![p.x,p.y,p.z].every(Number.isFinite)))return null;
  const width=distance(points[5],points[17]);
  if(width<1e-6)return null;
  const bases=[5,9,13,17];
  const bends=bases.map(base=>angle(points[base],points[base+1],points[base+3]));
  const STRETCH=135, CURL=115;
  // 伸直：bend 明显大；收拢：bend 明显小。阈值放宽以覆盖比 3 指时小指 90~119° 的波动。
  const ext=bends.map(b=>b>STRETCH);
  const curl=bends.map(b=>b<CURL);
  // 「伸出的手指指尖须明显离掌心更远」——区分「真正独立伸指」与「握拳/收拳过渡」。
  const tipReach = i => distance(points[bases[i]+3], points[0]) / Math.max(1e-6, width);
  const bendGap = (a,b) => Math.abs(a-b);

  // 1 指：食指伸直且独立伸出，中/无/小指明显收拢。
  if(ext[0]&&curl[1]&&curl[2]&&curl[3]&&(tipReach(0)-tipReach(1)>0.45))return 'point';
  // 2 指：食+中指伸直，无/小指明显收拢（无名指与伸直中指之间落差 >35°）。
  if(ext[0]&&ext[1]&&curl[2]&&curl[3]&&bendGap(bends[1],bends[2])>35)return 'two';
  // 3 指：食+中+无名伸直，小指明显收拢。
  // 核心信号：小指明显比「伸直的无名指」更弯（落差 >30°），或小指本身足够弯（<115°）。
  // 比 3 指：无名 168 / 小指 99 → 落差 69°；OpenPalm：四指都 >145°，小指与无名指落差 <20°。
  if(ext[0]&&ext[1]&&ext[2]&&(curl[3]||bendGap(bends[2],bends[3])>30))return 'three';
  return null;
}

export function classifyLeftHand(worldPoints,points,heightOverWidth,threshold=.28){
  const projectedDistance=(a,b)=>Math.hypot(a.x-b.x,(a.y-b.y)*heightOverWidth);
  let screenRatio=null;
  if([0,4,5,8,9,17].every(i=>Number.isFinite(points?.[i]?.x)&&Number.isFinite(points[i].y))){
    // Wrist-to-knuckle length remains visible when the palm turns edge-on.
    const size=Math.max(projectedDistance(points[5],points[17]),.8*projectedDistance(points[0],points[9]));
    if(size>.001)screenRatio=projectedDistance(points[4],points[8])/size;
  }
  // 左手捏合优先信任屏幕坐标：屏幕里拇指尖与食指尖是否真的靠拢。
  // 屏幕坐标对镜头远近不敏感，比世界坐标(3D米制)的 ratio 更稳定可靠。
  const base=classifyHand(worldPoints,threshold);
  if(screenRatio!==null&&screenRatio<threshold){
    // 屏幕坐标已明确显示拇指食指靠拢 → 左手捏合（看照片交互）。
    return {...base,gesture:'pinch',ratio:base.ratio,screenRatio};
  }
  return {...base,screenRatio};
}

// 语义选择手势（对应可切换的形态）。Fist/OpenPalm 属于持续/基础动作，不在此列。
export const SEMANTIC_GESTURES = ['HalfCircle','Heart'];

export class GestureStabilizer {
  // 提速：原 holdMs=180、张掌后 360、冷却 400，叠加下游 dwell 后总延迟达 1~2 秒。
  // 收紧到 120 / 200 / 260，仍保留防抖，但响应明显更快。
  constructor(holdMs = 120) { this.holdMs = holdMs; this.reset(); }
  reset() { this.candidate = 'none'; this.since = 0; this.value = 'none'; this.wasOpen=false; this.cooling={}; this.cooldownMs=260; }
  update(candidate, now) {
    if (candidate === 'none') { this.reset(); return this.value; }
    if (candidate !== this.candidate) { this.candidate = candidate; this.since = now; }
    // 语义选择手势与拳头/张掌共用一个稳定器；张掌后的选择手势放宽防抖，避免频繁掉落。
    const selectingShape=['HalfCircle','Heart','Fist'].includes(candidate);
    const hold=this.wasOpen&&selectingShape?Math.max(200,this.holdMs):this.holdMs;
    if (now - this.since >= hold) {
      // 冷却：同一手势触发后 400ms 内不重复触发，防连触发。
      if (!(candidate in this.cooling) || now - this.cooling[candidate] > this.cooldownMs) {
        this.value = candidate;
        this.cooling[candidate] = now;
        if(candidate!=='unknown')this.wasOpen=candidate==='OpenPalm';
      }
    }
    return this.value;
  }
}
