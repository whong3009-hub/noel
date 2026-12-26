import {t} from './i18n.js';
// 时序手势识别：拇指双击（单指）与「拇指敲四指两下」。
//
// 为什么不用固定阈值：真实样本里同样是「拇指敲食指」，接触时的指尖距离在
// 0.01~0.34 掌宽之间大幅波动（敲得轻、手离镜头远、手掌带角度都会让距离变大）。
// 固定阈值（比如 0.26）在 20 段样本里只能稳定命中一半左右。这里改成
// 「相对自身基线」：每根手指各自维护一个缓慢跟随的基线 ref，
// 接触 = 当前距离 / ref < onRatio，释放 = > offRatio，因此手大手小、远近都自适应。
//
// 单指双击与「四指同时被敲」的区分靠形态差异：
//   · 单指双击：目标指比值掉到 0.05~0.3，其余三指几乎不动（>0.8）→ 有主导指；
//   · 敲四指：  四指比值同时掉到 0.4~0.75（拇指一次压过四根蜷起的手指）→ 无主导指。
// 所以先判「是否 3 指以上同时下沉」，再判单一主导指，避免互相误触。
//
// 无名指与小指在生理上共用肌腱，很多人敲小指时无名指会跟着动（敲无名指时
// 小指也常跟着动）。因此这两指在这里被视为「搭车组」(PAIRS)：组内不要求
// 谁压倒谁，只要目标指是组内更深的那一根即可；主导性只与食指、中指比较。
// 否则「小指 0.10 / 无名指 0.33」会被 1.7 倍判据挡掉，白白丢掉一次敲击。

export const TAP_CONFIG = Object.freeze({
  onRatio: 0.26,        // 单指：低于基线的 26% 视为接触
  offRatio: 0.38,       // 单指：回到基线的 38% 以上视为释放（迟滞防抖）
  // 每指可单独放宽阈值：无名指/小指的肌腱联动，接触深度往往比食中指浅。
  // 中指最长，拇指跨过去时指尖距离天然更远，实测最低点常在 0.30 上下（食指 0.15）。
  fingerOn: Object.freeze({ middle: 0.34, ring: 0.30, pinky: 0.40 }),
  fingerOff: Object.freeze({ middle: 0.44 }),
  dominance: 1.7,       // 目标指必须比「非同组」的第二低者再低 1.7 倍
  // 中指单独放行（2026-12-12 用户报「拇指敲中指一直识别不到」）：
  //   中指最长，拇指跨过去敲它时，指尖到拇指的距离天然比食指远，
  //   而且整条拇指路径会顺带扫过食指/无名指，后面那两根的比值也一起掉。
  //   用全局 1.7 倍主导性要求，中指的实测独立度大多只有 1.0~1.5 倍 → 起手全被挡。
  //   这里只放宽中指：接触门槛 0.26→0.34、主导 1.7→1.30、浅接触上限 0.55→0.62。
  //   放宽不会抢食指/无名指的手势，因为「谁最深谁当领指」的排序没动。
  fingerDominance: Object.freeze({ middle: 1.30 }),
  fingerShallowOn: Object.freeze({ middle: 0.62 }),
  // 中指 / 无名指专项裁决：两根同时沉到基线 75% 以内时，改看「拇指尖到指尖的绝对距离」。
  // tapPairOn 是「算同时在沉」的上限，tapPairGain 是「另一根必须近这么多倍才算数」。
  // 设成 1.0 表示绝对距离更近就认；留一点余量（gain>1）可以避免两边打平来回跳。
  tapPairOn: 0.75,
  tapPairGain: 1.0,
  // 「第二下往往比第一下轻」：敲第二下时手已经在收，指头只压到基线的 0.3~0.5。
  // 只靠 onRatio(0.26) 会整次丢掉。下面这条允许「浅但明显只有它一根指头在沉」起手，
  // 额外要求主导性更强（dominance * shallowExtra），避免手整体倾斜被误判。
  shallowOn: 0.55,      // 浅接触上限：低于基线的 55% 也算搭上了（0 = 关闭）
  shallowExtra: 1.2,    // 浅接触需要更强的单向性：1.7 × 1.2 ≈ 2.0 倍
  // 「第二下」专用放宽（2026-12-12，用户报「拇指敲中指一直识别不到」）：
  // 第一下已经确认是哪根指头之后，第二下只要这根指头「再次明显下沉」就够，
  // 不再要求它比别人独占 1.7 倍——敲第二下时手正在收，别的指头会跟着一起沉，
  // 硬要主导性会把整次敲击丢掉（中指的实测漏检几乎全卡在这里）。
  // 但仍然要求它不明显比别人浅（> followUpRival 倍就说明沉的是别的指头）。
  followUpOn: 0.50,     // 第二下只要低于基线的 50%
  followUpRival: 1.35,  // 且不能比同时下沉的「第二低指」浅 35% 以上
  followUpOff: 0.62,    // 第二下的「抬起」门槛：它本来就没沉到 0.38，用常规门槛会起手即释放
  minContactMs: 40,     // 过短视为抖动（实测放宽到 18 会多出误触，保持 40）
  reArmDelta: 0.10,     // 连敲时手指抬不到 offRatio：比本次最低点回升 0.10 即视为抬手
  reArmHoldMs: 20,      // 回升需维持这么久，避免敲击过程中的抖动被当成抬手
  minGapMs: 150,        // 两次敲击起点的最小间隔（更短视为同一次抖动）
  maxContactMs: 950,    // 过长视为「捏住」而不是敲击（慢速敲击实测可到 0.8s）
  tapGapMs: 1400,       // 两次敲击起点间隔上限（慢速录制留足余量）
  cooldownMs: 1700,     // 触发后冷却，避免连击重复触发
  // —— 以下 knock* 参数只服务「拇指敲四指两下」，该手势已于 2026-12-12 停用 ——
  // 参数保留不删：knockDown 的判定仍用来提前冻结形态（见 step 里的 activeUntil），
  // 将来若要恢复敲四指，把 step 里注释掉的事件生成段落解开即可。
  knockOn: 0.86,        // 敲四指：至少 3 根手指同时低于基线的 86%
  knockOff: 0.90,       // 敲四指：最多 1 根手指仍低于 90% 视为抬起
  knockMinDip: 3,       // 需要同时下沉的手指数
  knockMinRatio: 0.50,  // 敲四指是「浅而宽」的下沉：最深一指也不低于基线的 50%
                        // （单指双击会掉到 0.05~0.2，靠这一条把两者彻底分开）
  knockGapMs: 1400,
  knockCooldownMs: 2000,
  knockArbitrateMs: 400, // 单指深敲前手掌会整体微收，看着像敲四指；配对后等 400ms，
                         // 这期间只要出现单指双击就让位，避免「暂停」顺带触发「开始播放」
  baseAlpha: 0.05,      // 基线跟随速度（每帧），只在「非接触」时更新
  lostResetMs: 600,     // 手离开画面超过这么久就清空状态，避免半截手势跨场景粘连
  warmMs: 1000,          // 手一进接触区就进入「音乐手势会话」，这段时间别让形态乱切
  eventWarmMs: 2600,    // 双击命中后继续冻结形态，留出「敲完把手抬走」的时间
});

export const TAP_KEYS = Object.freeze({
  index: 'tap:index',
  middle: 'tap:middle',
  ring: 'tap:ring',
  pinky: 'tap:pinky',
  knock: 'knock:four',   // 已停用（2026-12-12）：键名保留，绑定表里已注释
});

const TAP_LABEL_FALLBACK = {
  'tap:index': '拇指敲食指两下',
  'tap:middle': '拇指敲中指两下',
  'tap:ring': '拇指敲无名指两下',
  'tap:pinky': '拇指敲小指两下',
  'knock:four': '拇指敲四指两下（已停用）',
};
export const TAP_LABELS = Object.freeze(Object.defineProperties({},
  Object.fromEntries(Object.entries(TAP_LABEL_FALLBACK).map(([key, fallback]) => [key, {
    enumerable: true,
    get: () => t('tapLabels.' + key) || fallback,
  }]))));

// 搭车组：同一组内的两根手指只比「谁更深」，不再要求 1.7 倍主导。
const PAIRS = Object.freeze({ ring: 'pinky', pinky: 'ring' });

const FINGERS = ['index', 'middle', 'ring', 'pinky'];
const TIPS = { index: 8, middle: 12, ring: 16, pinky: 20 };
const THUMB_TIP = 4;
const PALM_A = 5;   // 食指根
const PALM_B = 17;  // 小指根

function dist(a, b) {
  const dz = (a.z ?? 0) - (b.z ?? 0);
  return Math.hypot(a.x - b.x, a.y - b.y, dz);
}

// 从 21 个世界坐标点算出「拇指尖到四根指尖」的归一化距离（除以掌宽）。
// 归一化后与手的绝对大小、离镜头远近基本无关，这也是采集器用的同一套特征。
export function tipDistances(points) {
  if (!Array.isArray(points) || points.length !== 21) return null;
  const thumb = points[THUMB_TIP];
  if (!thumb) return null;
  const width = dist(points[PALM_A], points[PALM_B]);
  if (!(width > 1e-6)) return null;
  const out = {};
  for (const f of FINGERS) {
    const tip = points[TIPS[f]];
    if (!tip) return null;
    out[f] = dist(thumb, tip) / width;
  }
  return out;
}

export class TapDetector {
  constructor(config = TAP_CONFIG) {
    this.cfg = {
      ...TAP_CONFIG,
      ...config,
      fingerOn: { ...TAP_CONFIG.fingerOn, ...(config.fingerOn || {}) },
      fingerOff: { ...TAP_CONFIG.fingerOff, ...(config.fingerOff || {}) },
      fingerDominance: { ...TAP_CONFIG.fingerDominance, ...(config.fingerDominance || {}) },
      fingerShallowOn: { ...TAP_CONFIG.fingerShallowOn, ...(config.fingerShallowOn || {}) },
    };
    this.reset();
  }

  onOf(f) {
    return this.cfg.fingerOn[f] ?? this.cfg.onRatio;
  }

  offOf(f) {
    return this.cfg.fingerOff[f] ?? this.cfg.offRatio;
  }

  domOf(f) {
    return this.cfg.fingerDominance[f] ?? this.cfg.dominance;
  }

  shallowOnOf(f) {
    return this.cfg.fingerShallowOn[f] ?? this.cfg.shallowOn;
  }

  reset() {
    this.base = {};        // 每根手指的基线
    this.contact = {};     // 每根手指的接触状态
    this.knockDownAt = 0;  // 敲四指「按下」的起手时刻（0=未按下）
    this.knockMin = 1;     // 本次「按下」期间见过的最深一指（用于排除单指敲击的起手）
    this.pending = null;   // 已完成的第一次敲击，等第二次
    this.pendingKnock = null;
    this.cooldownUntil = 0;
    this.knockCooldownUntil = 0;
    this.knockPending = null;        // 已配对、还在仲裁窗口里的敲四指
    this.knockArbitrateUntil = 0;
    this.lastTapAt = 0;              // 最近一次单指双击的时刻
    this.lockUntil = 0;    // 触发后的一小段「形态冻结」窗口
    this.activeUntil = 0;  // 音乐手势「会话」窗口：接触起手即开始，命中后再延长
    this.lastSeen = 0;
    this.best = null;      // 本次接触中的「最深指」，用于放行搭车指
    for (const f of FINGERS) {
      this.base[f] = null;
      this.contact[f] = null;
    }
  }

  // 返回 {key, label, kind, taps, gapMs, at} 或 null
  update(hand, now = performance.now()) {
    const points = hand?.worldPoints || hand?.world || hand?.points;
    const d = tipDistances(points);
    if (!d) {
      if (this.lastSeen && now - this.lastSeen > this.cfg.lostResetMs) this.reset();
      return null;
    }
    return this.step(d, now);
  }

  // 直接喂入「拇指尖到四指指尖的归一化距离」，便于用录制样本回放验证。
  step(d, now) {
    if (this.lastSeen && now - this.lastSeen > this.cfg.lostResetMs) this.reset();
    this.lastSeen = now;

    // 基线：慢速跟随。接触期间不更新，避免把「敲下去的低值」学成新基线。
    for (const f of FINGERS) {
      const v = d[f];
      if (this.base[f] === null) { this.base[f] = v; continue; }
      const busy = this.contact[f] || this.knockDownAt;
      if (busy) continue;
      const ratio = v / Math.max(1e-6, this.base[f]);
      if (ratio > this.cfg.offRatio) {
        // 远离接触区时才更新；向上放宽可以快一些（手换姿势），向下只做微调。
        const alpha = v > this.base[f] ? 0.18 : this.cfg.baseAlpha;
        this.base[f] += (v - this.base[f]) * alpha;
      }
    }

    const ratio = {};
    for (const f of FINGERS) ratio[f] = d[f] / Math.max(1e-6, this.base[f] || d[f]);
    // 留一份给 _pushTap：日志里能看到「当时每根手指压到基线的几成」，
    // 下次再出现「敲无名指却被认成中指」时，直接把比值翻出来看，不用靠猜。
    this.lastRatios = ratio;
    this.lastDistances = d;

    let event = null;
    const dipped = FINGERS.filter(f => ratio[f] < this.cfg.knockOn);
    const deepest = Math.min(...FINGERS.map(f => ratio[f]));
    // 敲四指 = 3 指以上同时下沉，且没有哪根指头被按到极深。
    // 逐帧求布尔值，不维护锁存状态：单指深敲时 deepest 会远低于 knockMinRatio，
    // 这里是 false，不会卡在「敲四指」里把后续双击全挡掉。
    const knockDown = dipped.length >= this.cfg.knockMinDip && deepest >= this.cfg.knockMinRatio;
    // 2026-12-12 修 bug：这里原先把「四指齐沉」当成敲四指的起手，把音乐手势会话窗口一路推开。
    // 结果**握着拳头时几乎每一帧都命中**：activeUntil 被无限延长 → camera.js 的 tapActive 永远为真
    // → christmas.js 每帧 `cancelPendingShape('正在做音乐手势')` 后 return，形态切换被彻底冻结。
    // 表现就是「拳头明明识别到了（HUD 显示拳头），但场景一点反应都没有」。
    // 日志实证：[181.4s] 反应 取消形态切换 tree（正在做音乐手势），而当时距上次敲击已过去 7 秒。
    // 敲四指已于 2026-12-12 停用，这行不再需要；knockDown 只保留给下面「深敲排除」判据使用。
    // if (knockDown) this.activeUntil = Math.max(this.activeUntil, now + this.cfg.warmMs);

    // 单指深敲的「起手」阶段，四根手指会先浅浅地一起沉一下，那一刻看起来和敲四指
    // 一模一样。所以整次下沉期间记录最浅的那一帧：只要中途被按深过（< knockMinRatio），
    // 就说明这是单指敲击，这一下不算敲四指，避免无名指/中指敲击顺带触发「开始播放」。
    if (knockDown) {
      if (!this.knockDownAt) {
        this.knockDownAt = now;
        this.knockMin = deepest;
      } else if (deepest < this.knockMin) {
        this.knockMin = deepest;
      }
    } else if (this.knockDownAt) {
      // 只保留状态复位：不清零的话 base 会永久停更（busy 恒真），单指识别就废了。
      this.knockDownAt = 0;
      // ———— 「拇指敲四指两下」已停用（2026-12-12），整段只注释、不删除 ————
      // 原因：敲四指时整只手就是拳头，与「握拳收树」的手型完全一致，实测经常互相撞车
      // （收树变成开始播放、敲四指变成收树）。功能已顺延给「拇指敲食指」。
      // 恢复方式：把下面这段的注释符号去掉，并在 music-gestures.js 里恢复 knock:four 绑定。
      // const dur = now - this.knockDownAt;
      // const shallowAllTheWay = this.knockMin >= this.cfg.knockMinRatio;
      // if (shallowAllTheWay && dur >= this.cfg.minContactMs && dur <= this.cfg.maxContactMs && now >= this.knockCooldownUntil) {
      //   const knockEvent = this._pushKnock(now);
      //   if (knockEvent) {
      //     // 先押着，给单指双击一个让位的窗口；到点还没被顶掉才真发出。
      //     this.knockPending = knockEvent;
      //     this.knockArbitrateUntil = now + this.cfg.knockArbitrateMs;
      //     this.lockUntil = Math.max(this.lockUntil, now + 1000);
      //   }
      // }
    }

    // —— 2) 单指双击：找主导指 ——
    // 同一时刻只跟踪一根手指：取当前最深的那根作为「领指」。
    const order = FINGERS.slice().sort((a, b) => ratio[a] - ratio[b]);
    let lead = order[0];
    // —— 中指 / 无名指专项裁决 ——
    // 这两根手指挨得最近，拇指去够无名指时必然扫过中指，中指往往被顺带压下去。
    // 只看「谁压得更深（比值）」时，中指基线本来就比无名指短（≈2.08 vs ≈2.23），
    // 深度百分比很容易被放大，于是「敲无名指」被判成「敲中指」——用户实测就是这个现象
    // （日志：连续四次都是「拇指敲中指两下 → next」，而当时手指是按在无名指上）。
    // 两根同时在沉时，改比「拇指尖到指尖的绝对距离」：谁真的被拇指压到，距离就更近。
    if (lead === 'middle' || lead === 'ring') {
      const other = lead === 'middle' ? 'ring' : 'middle';
      const bothDown = ratio[lead] < this.cfg.tapPairOn && ratio[other] < this.cfg.tapPairOn;
      if (bothDown && d[other] * this.cfg.tapPairGain < d[lead]) lead = other;
    }
    const partner = PAIRS[lead];
    // 搭车组（无名指/小指）互不竞争，主导性只与组外的手指比较。
    const rivals = FINGERS.filter(f => f !== lead && f !== partner);
    const rivalRatio = Math.min(...rivals.map(f => ratio[f]));
    // 两种起手：正常接触（够深）或「第二下的浅接触」（浅但只有它一根在沉）。
    const dom = this.domOf(lead);
    const shallowOn = this.shallowOnOf(lead);
    const shallow = shallowOn > 0
      && ratio[lead] < shallowOn
      && ratio[lead] * dom * this.cfg.shallowExtra < rivalRatio;
    // 第三种起手：「这已经是同一个 pending 手指的第二下」。
    // 手在收，其他指头会跟着沉，没法定 1.7 倍主导性；只要求它本身够沉、且不比别人浅太多。
    const followUp = !!this.pending && this.pending.finger === lead
      && ratio[lead] < this.cfg.followUpOn
      && ratio[lead] * this.cfg.followUpRival > rivalRatio;
    const dominant = ((ratio[lead] < this.onOf(lead) || shallow) && ratio[lead] * dom < rivalRatio)
      || followUp;

    const tracking = FINGERS.some(f => this.contact[f]);

    for (const f of FINGERS) {
      const st = this.contact[f];
      if (!st) {
        // 只在没有其它手指在跟踪、且自己是领指并有主导性时才起手。
        if (f === lead && dominant && !tracking) {
          this.contact[f] = { at: now, min: ratio[f], reArmAt: 0, via: followUp ? 'follow' : 'normal' };
          this.best = f;
          // 拇指一碰上手指，就进入「音乐手势会话」：此后一段时间冻结形态切换，
          // 免得敲击时手指收拢被读成「花环」或「握拳」。
          this.activeUntil = Math.max(this.activeUntil, now + this.cfg.warmMs);
        }
        continue;
      }
      if (ratio[f] < st.min) st.min = ratio[f];
      // 第二下的接触本来就浅（0.5 上下），用常规 0.38 门槛会「刚起手就判抬起」，
      // 整次敲击丢掉。跟随起手的接触改用更宽的门槛。
      const off = st.via === 'follow'
        ? Math.max(this.offOf(f), this.cfg.followUpOff)
        : this.offOf(f);
      let release = ratio[f] > off;
      if (!release && ratio[f] > st.min + this.cfg.reArmDelta) {
        // 连敲时手指常常抬不回 offRatio，只要从最低点回升够多、够久，也算抬手。
        if (!st.reArmAt) st.reArmAt = now;
        else if (now - st.reArmAt >= this.cfg.reArmHoldMs) release = true;
      } else if (!release) {
        st.reArmAt = 0;
      }
      if (release) {
        const dur = now - st.at;
        this.contact[f] = null;
        this.best = null;
        if (dur >= this.cfg.minContactMs && dur <= this.cfg.maxContactMs) {
          const hit = this._pushTap(f, st.at, now);
          if (hit && !event) event = hit;
        }
      }
    }

    if (event) {
      this.lastTapAt = now;
      this.knockPending = null;   // 单指双击成立：刚才那次「整手微收」不是敲四指
      this.activeUntil = Math.max(this.activeUntil, now + this.cfg.eventWarmMs);
      return event;
    }
    // ———— 敲四指仲裁已停用，整段只注释、不删除 ————
    // if (this.knockPending && now >= this.knockArbitrateUntil) {
    //   const pendingEvent = this.knockPending;
    //   this.knockPending = null;
    //   this.knockCooldownUntil = now + this.cfg.knockCooldownMs;
    //   this.cooldownUntil = now + 600;
    //   this.activeUntil = Math.max(this.activeUntil, now + this.cfg.eventWarmMs);
    //   return pendingEvent;
    // }
    return null;
  }

  _pushTap(finger, downAt, upAt) {
    const cfg = this.cfg;
    if (upAt < this.cooldownUntil) return null;
    const p = this.pending;
    const gap = p ? downAt - p.downAt : Infinity;
    // 敲一下手指常会回弹两三次：第一次下沉后 100ms 内又出现一次「接触→释放」，
    // 那是同一下的抖动，不是第二下。原来这里会把它当成新的「第一下」覆盖 pending，
    // 于是后面真正的第二下（间隔 300ms 左右）反而配不上，整次敲击丢掉。
    if (p && p.finger === finger && gap < cfg.minGapMs) return null;
    if (p && p.finger === finger && gap >= cfg.minGapMs && gap <= cfg.tapGapMs) {
      this.pending = null;
      const event = {
        key: TAP_KEYS[finger], label: TAP_LABELS[TAP_KEYS[finger]], kind: 'tap',
        finger, taps: 2, gapMs: Math.round(gap), at: upAt,
        // 诊断用：这一刻四根手指各自压到基线的几成，写进日志便于事后定位误判。
        ratios: this.lastRatios ? { ...this.lastRatios } : null,
      };
      this.cooldownUntil = upAt + cfg.cooldownMs;
      this.lockUntil = upAt + 900;
      return event;
    }
    this.pending = { finger, downAt };
    return null;
  }

  // ———— 敲四指配对函数已停用（2026-12-12），只注释、不删除 ————
  // 保留原实现，方便日后恢复；当前没有任何调用点。
  // _pushKnock(now) {
  //   const cfg = this.cfg;
  //   const p = this.pendingKnock;
  //   if (p && now - p.at <= cfg.knockGapMs) {
  //     this.pendingKnock = null;
  //     // 刚敲过单指：这是那一击起手时的整手微收，不能算敲四指。
  //     if (this.lastTapAt && now - this.lastTapAt < cfg.knockArbitrateMs) return null;
  //     return {
  //       key: TAP_KEYS.knock, label: TAP_LABELS[TAP_KEYS.knock], kind: 'knock',
  //       finger: 'four', taps: 2, gapMs: Math.round(now - p.at), at: now,
  //     };
  //   }
  //   this.pendingKnock = { at: now };
  //   return null;
  // }

  get active() {
    return performance.now() < this.lockUntil;
  }

  // 给界面看的「进度」：已敲了一下在等第二下、当前拇指搭在哪根手指上。
  // 有了它，用户不用猜「到底认没认出来」，界面上直接显示 1/2。
  get progress() {
    const contactFinger = FINGERS.find(f => this.contact[f]) || null;
    return {
      pendingFinger: this.pending ? this.pending.finger : null,
      contactFinger,
      pendingKnock: !!this.pendingKnock,
      touching: !!contactFinger || !!this.knockDownAt,
    };
  }
}
