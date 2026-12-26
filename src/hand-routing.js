function palmNormal(hand){
 const points=hand.worldPoints;
 if(!points?.[0]||!points[5]||!points[17])return null;
 const a=points[5],b=points[17],w=points[0];
 const ax=a.x-w.x,ay=a.y-w.y,az=a.z-w.z,bx=b.x-w.x,by=b.y-w.y,bz=b.z-w.z;
 const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
 const scale=(hand.side==='右手'?1:-1)/Math.max(.000001,Math.hypot(nx,ny,nz));
 return {x:nx*scale,y:ny*scale,z:nz*scale};
}
function palmsJoined(right,left,rNormal,lNormal,heightOverWidth){
 if(!rNormal||!lNormal||right.gesture==='Fist'||left.gesture==='Fist')return false;
 // 正面视角下，两掌相对时法向量朝左右两侧、方向相反。
 if(rNormal.x*lNormal.x>-.24)return false;
 if(rNormal.x*lNormal.x+rNormal.y*lNormal.y+rNormal.z*lNormal.z>-.32)return false;
 const r=right.points,l=left.points;
 if(![0,9,12,16].every(i=>r?.[i]&&l?.[i]))return false;
 const distance=(a,b)=>Math.hypot(a.x-b.x,(a.y-b.y)*heightOverWidth);
 const handSize=Math.min(distance(r[0],r[9]),distance(l[0],l[9]));
 if(handSize<.001)return false;
 // 旧判据要求「中指根比第一关节低 45% 手长」（即手必须笔直立起），
 // 真实合十时手常带 10~30° 倾斜，该值只有 0.25~0.35，导致合十几乎永不成立。
 // 改为纯几何靠近判据：掌心中点、中指指尖、无名指指尖三对都要贴近，
 // 且两掌必须在画面中部附近（避免左右两侧各自成掌被误判成合十）。
 const midX=(r[9].x+l[9].x)/2;
 if(midX<.18||midX>.82)return false;
 const gap=Math.abs(r[9].x-l[9].x);
 if(gap>handSize*1.15)return false;
 return distance(r[9],l[9])<handSize*.92&&distance(r[12],l[12])<handSize*.88&&distance(r[16],l[16])<handSize*.95;
}
// 语义手势 → 形态映射（重构后不再用数字 1/2/3/4 指示）。
//  HalfCircle(单手花环 C 型)/FullCircle(双手围圆) 都指向花环 ring；
//  Heart(单手半爱心)/双手完整爱心 指向 heart。
export const fingerShapes={HalfCircle:'ring',Heart:'heart',FullCircle:'ring'};

// 手掌「张开」：五指张开（OpenPalm）。原 open/four 已合并进语义 OpenPalm。
function isOpenPalm(hand){
 const g=hand?.gesture;
 return g==='OpenPalm';
}

// 双手是否围成一个完整圆形（花圈）：
// 两只手的拇指尖(4)与食指尖(8)分别相触，形成「左半圆 + 右半圆」拼接的完整圆。
// 判定：左右手各自的拇指-食指指尖距离都小（各自成弧），且两手对应的指尖彼此靠近。
function fullCircle(right,left,heightOverWidth){
 if(!right?.points||!left?.points)return false;
 const d=(a,b)=>Math.hypot(a.x-b.x,(a.y-b.y)*heightOverWidth);
 const rp=right.points,lp=left.points;
 const size=Math.max(d(rp[0],rp[9]),d(lp[0],lp[9]));
 if(size<.001)return false;
 // 每只手自身拇指+食指捏成半圆（指尖距 < 掌宽的 0.6 倍）
 const rPinch=d(rp[4],rp[8])<size*.6;
 const lPinch=d(lp[4],lp[8])<size*.6;
 if(!rPinch||!lPinch)return false;
 // 双手的拇指尖与食指尖彼此靠近，围合成圆：右拇指↔左拇指、右食指↔左食指
 const thumbMeet=d(rp[4],lp[4])<size*.9;
 const indexMeet=d(rp[8],lp[8])<size*.9;
 return thumbMeet||indexMeet;
}

// 双手是否合成一个完整爱心（双心尖）：
// 两只手各自比出「半爱心」，且手部彼此靠近（双心尖对合）。
function fullHeart(right,left,heightOverWidth){
 if(!right?.points||!left?.points)return false;
 const d=(a,b)=>Math.hypot(a.x-b.x,(a.y-b.y)*heightOverWidth);
 const rp=right.points,lp=left.points;
 const size=Math.max(d(rp[0],rp[9]),d(lp[0],lp[9]));
 if(size<.001)return false;
 const isHalfHeart=h=>h.gesture==='Heart';
 if(!isHalfHeart(right)||!isHalfHeart(left))return false;
 return d(rp[9],lp[9])<size*1.4;
}

export function routeHands(hands,heightOverWidth=1){
 const right=hands.find(h=>h.side==='右手'),left=hands.find(h=>h.side==='左手');
  if(hands.length===2&&right&&left){
   const rNormal=palmNormal(right),lNormal=palmNormal(left);
   if(palmsJoined(right,left,rNormal,lNormal,heightOverWidth))return 'joined';
   // 双手围成完整圆形 → FullCircle（花圈动画）
   if(fullCircle(right,left,heightOverWidth))return 'FullCircle';
   // 双手合成完整爱心 → heart（双心尖对合）
   if(fullHeart(right,left,heightOverWidth))return 'Heart';
   // 指南「两掌朝前」：双手张开展开星云时，掌心须朝向镜头。
   // 掌心朝前时法向量 z 分量主导(|z|≈1)，朝上/下(y主导)或相对(x主导)都不算展开。
   if(isOpenPalm(right)&&isOpenPalm(left)){
    if(rNormal&&lNormal&&(Math.abs(rNormal.z)<.55||Math.abs(lNormal.z)<.55))return 'unknown';
    return 'spread';
   }
  }
 if(left?.gesture==='pinch')return 'pinch';
 if(hands.length===2&&isOpenPalm(hands[0])&&isOpenPalm(hands[1]))return 'spread';
 if(hands.length!==1)return hands.length?'unknown':'none';
 if(right&&Object.hasOwn(fingerShapes,right.gesture))return right.gesture;
 if(hands.some(hand=>hand.gesture==='Fist'))return 'Fist';
 if(right?.gesture==='OpenPalm')return 'OpenPalm';
 return hands.length?'unknown':'none';
}

// The palms can hide each other just before contact in a front-facing camera.
export class TwoPalmTracking {
  // startGap 是「双掌展开」的基准距离，只在真正回到合十(joined)或整体重置时才清空。
  // 若把它放进 resetPair，双手短暂掉出 spread（例如掌心朝向微变→unknown）就会清掉基线，
  // 下一帧重新判回 spread 时 startGap 被重置为当前 gap，展开度瞬间回缩到 0——这正是
  // 「双手拉开到指定地点停住后，星云打开到一半又缩回去」的根因。
  resetPair(){ this.lastPair=null; this.lastSeen=-Infinity; this.contact=null; this.edgeHeld=false; this.nearEdges=false; this.inwardSince=null; this.joinedSince=null; }
  reset(){ this.resetPair(); this.startGap=null; this.singleSide=null; this.lastFrame=null; this.frameInterval=0; }
  constructor(){ this.reset(); }
  update(hands,aspect,now){
    const side=hands.length===1?hands[0].side:null;
    const interval=this.lastFrame===null?0:now-this.lastFrame;
    // Reacquire after a long stall without teaching the cadence estimate that the stall is normal.
    const stale=interval>=2000;
    const pauseAfter=Math.max(350,3*this.frameInterval);
    if(side!==this.singleSide||stale||interval>pauseAfter)this.singleSince=now;
    this.frameInterval=stale?0:(this.frameInterval+interval)/2;
    this.singleSide=side;this.lastFrame=now;
    const result=this.trackPair(hands,aspect,now);
    // 提速：单手刚入画/换手的形态抑制由 280ms 缩到 160ms，仍挡住入画瞬间的抖动误判。
    if(side&&now-this.singleSince<160&&(Object.hasOwn(fingerShapes,result.action)||result.action==='OpenPalm'||result.action==='Fist')){
      return {action:'unknown',gap:null};
    }
    return result;
  }
  trackPair(hands,aspect,now){
    let action=routeHands(hands,aspect);
    const gap=hands.length===2?Math.hypot(hands[0].points[9].x-hands[1].points[9].x,(hands[0].points[9].y-hands[1].points[9].y)*aspect):null;
    const recent=now-this.lastSeen<300;
    const centers=hands.map(hand=>hand.points[9].x);
    // 「双掌展开」保持：双手仍五指张开，但掌心朝向微变导致 routeHands 掉成 unknown 时，
    // 若此前正处于展开(spread)状态，则维持 spread，避免「双手拉到指定地点停住后」因掌心
    // 自然放松（法向量 z 分量短暂低于 .55）而掉出 spread → 星云回缩。
    if(action==='unknown'&&hands.length===2&&this.lastPair==='spread'){
      const right=hands.find(h=>h.side==='右手'),left=hands.find(h=>h.side==='左手');
      if(right&&left&&isOpenPalm(right)&&isOpenPalm(left)&&gap!==null&&gap>(this.startGap??0)){
        action='spread';
      }
    }
    // 「双手合十」需持续满足几何条件一小段时间（约 220ms）才确认，
    // 对应指南「双掌合在一起稍停」，避免双手快速靠近擦过时误触发收回圣诞树。
    // 确认期内直接返回 unknown，不进入后续 lastPair 状态机（避免 resetPair 清掉计时）。
    if(action==='joined'){
      if(this.joinedSince===null)this.joinedSince=now;
      if(now-this.joinedSince<220)return {action:'unknown',gap:null};
    }else{
      this.joinedSince=null;
    }

    if(action==='spread'&&!this.edgeHeld)this.startGap=Math.min(this.startGap??gap,gap);
    // 放宽「贴边」阈值：现实中手很难拉到 0.12/0.88 的极端位置，导致展开到接近边缘时
    // 状态在 spread/edgeHold 之间反复横跳、迟迟达不到「完全展开」。
    const atBothEdges=hands.length===2&&Math.min(...centers)<=.22&&Math.max(...centers)>=.78;
    // 只要有一只手贴边、且双手已拉开到明显距离，也认（另一只手常被画面裁掉）。
    const oneHandEdge=hands.length===2&&(Math.min(...centers)<=.14||Math.max(...centers)>=.86);
    const croppedPull=this.nearEdges&&recent&&hands.length===1&&(centers[0]<=.18||centers[0]>=.82);
    const pulledApart=this.startGap!==null&&gap!==null&&gap-this.startGap>.16;
    if(!this.edgeHeld&&((atBothEdges&&this.startGap!==null&&gap-this.startGap>.05&&(action==='spread'||(recent&&this.lastPair==='spread')))||(oneHandEdge&&pulledApart&&(action==='spread'||(recent&&this.lastPair==='spread')))||croppedPull)){
      this.edgeHeld=true;
    }
    if(this.edgeHeld){
      const inward=centers.some(x=>x>.18&&x<.82);
      if(inward)this.inwardSince??=now;
      else this.inwardSince=null;
      if(action!=='joined'&&(this.inwardSince===null||now-this.inwardSince<150)){
        return {action:'edgeHold',gap:null};
      }
      this.edgeHeld=false;this.inwardSince=null;this.nearEdges=false;
    }
    if(action==='spread')this.nearEdges=gap-this.startGap>.04&&Math.min(...centers)<=.22&&Math.max(...centers)>=.78;
    if(action==='joined'){
      const a=hands[0].points,b=hands[1].points;
      this.contact={x:(a[9].x+b[9].x)/2,y:(a[9].y+b[9].y)/2,
        radius:Math.hypot(a[9].x-a[0].x,(a[9].y-a[0].y)*aspect)};
    }else if(this.lastPair==='joined'&&this.contact&&hands.length){
      const {x,y,radius}=this.contact;
      const near=hands.every(({points})=>Math.hypot(points[9].x-x,(points[9].y-y)*aspect)<radius);
      const edgeOn=hands.some(hand=>Math.abs(palmNormal(hand)?.x)>.48);
      if(near&&(edgeOn||recent)&&['OpenPalm','unknown','spread'].includes(action))return {action:'joined',gap:null};
    }
    if(action==='joined'||action==='spread'){
      this.lastPair=action;this.lastSeen=now;
    }else if(recent&&(action==='OpenPalm'||action==='unknown'||action==='none')){
      if(this.lastPair==='spread'&&gap!==null)return {action:'spread',gap,startGap:this.startGap};
      if(this.lastPair==='joined')return {action:'joined',gap:null};
      if(this.lastPair==='spread')return {action:'unknown',gap:null};
    }else{
      this.resetPair();
    }
    if(action==='joined')this.startGap=null;
    return {action,gap,startGap:this.startGap};
  }
}

// Allow brief gaps in tracking a held photo pinch.
export class PinchLatch {
  constructor(){ this.reset(); }
  reset(){ this.held=false; this.pressAt=null; this.releaseAt=null; this.releaseKind=null; this.releaseSamples=0; }
  update(hand,now,threshold,action){
    if(action==='joined')hand=null;
    if(action==='edgeHold'&&hand){
      const visible=i=>{
        const tip=hand.points?.[i];
        return tip&&tip.x>.01&&tip.x<.99&&tip.y>.01&&tip.y<.99;
      };
      if(!visible(4)||!visible(8))hand=null;
    }
    if(hand?.gesture==='pinch'){
      this.releaseAt=null;
      if(this.held)return null;
      this.pressAt??=now;
      if(now-this.pressAt<35)return null;
      this.held=true;
      return 'press';
    }
    this.pressAt=null;
    if(!this.held)return null;
    const missing=!Number.isFinite(hand?.ratio);
    const projected=Number.isFinite(hand?.screenRatio);
    // 左手（带 screenRatio）优先用屏幕坐标判断是否分开，世界坐标 ratio 对手距远近不稳。
    const separated=projected
      ? hand.screenRatio>threshold+.1
      : (!missing&&hand.ratio>threshold+.1);
    const overlapping=projected&&hand.screenRatio<=threshold+.04;
    // When the fingertips overlap in the image, require a much clearer, longer depth separation.
    if(!missing&&(!separated||(overlapping&&hand.ratio<threshold+.35))){
      this.releaseAt=null;
      return null;
    }
    const kind=missing?'missing':overlapping?'depth':'apart';
    if(this.releaseAt===null||kind!==this.releaseKind){
      this.releaseAt=now;this.releaseKind=kind;this.releaseSamples=0;
    }
    this.releaseSamples++;
    const wait=missing?550:overlapping?360:120;
    if(now-this.releaseAt<wait||(!missing&&this.releaseSamples<3))return null;
    this.reset();
    return 'release';
  }
}
