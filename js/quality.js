/* ============================================================
   画质自适应（低配自动降级）

   目标：帧率掉下来就自动降档，帧率回来了再升回去。
   降得快、升得慢——避免在临界点来回抖（那是比降级更烦人的体验）。

   三档：
     high  像素比 ≤2.0 · 后期 100% · MSAA ≤4x · 泛光 + 太阳光束
     mid   像素比 ≤1.5 · 后期  85% · MSAA ≤2x · 关太阳光束
     low   像素比 ≤1.0 · 后期  68% · 无 MSAA  · 只留弱泛光

   谁在用：scene.renderer（太阳系）与 surface.renderer（近景 / 云顶 /
   云下 / 土卫六共用），由 main.js 创建一份控制器统一分发。

   手动优先：
     ?quality=high|mid|low   锁死在某一档
     ?quality=auto           恢复自动（默认就是自动）
     ?static=1               截图模式，强制锁高，保证出图一致
     面板上点「画质」那一行：自动 → 高 → 中 → 低 → 自动 循环
   ============================================================ */

export const TIERS = {
  high: { key: 'high', label: '高', pixelRatio: 2.0, minPixelRatio: 1.5, rtScale: 1.0, samples: 4, bloom: 0.35, godrays: true },
  mid:  { key: 'mid',  label: '中', pixelRatio: 1.5, minPixelRatio: 1.15, rtScale: 0.85, samples: 2, bloom: 0.35, godrays: false },
  low:  { key: 'low',  label: '低', pixelRatio: 1.0, minPixelRatio: 1.0, rtScale: 0.68, samples: 0, bloom: 0.22, godrays: false },
};

/** 实际像素比：1x 屏也做一点超采样（高/中档），2x 屏按原生；低档保持 1.0。
    以前直接 min(devicePixelRatio, 档位上限)，1080p 屏永远只有 1.0，近景/星球边缘会发软。 */
export function pixelRatioFor(q) {
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  const floor = Number.isFinite(q?.minPixelRatio) ? q.minPixelRatio : 1;
  const cap = Number.isFinite(q?.pixelRatio) ? q.pixelRatio : floor;
  return Math.max(0.5, Math.min(cap, Math.max(dpr, floor)));
}

export const ORDER = ['low', 'mid', 'high'];

const DROP_FPS = 45;        // 低于它开始计"慢"
const EMERGENCY_FPS = 25;   // 低于它立刻降一档
const RAISE_FPS = 57;       // 高于它才考虑升档
const DROP_WINDOWS = 2;     // 连续 2 个统计窗口（约 2 秒）才降
const RAISE_WINDOWS = 8;    // 连续 8 个窗口（约 8 秒）才升
const WARMUP = 2.5;         // 开局不计：着色器编译、首帧、模型加载
const WINDOW = 1.0;         // 统计窗口（秒）
const HOLD_AFTER_DROP = 8000;   // 降档后 8 秒内不许升，防止来回抖
const HOLD_AFTER_RAISE = 12000;
const DROP_COOLOFF = 5000;      // 普通降档后 5 秒内不再降（给新档位一点时间）
const EMERGENCY_COOLOFF = 1500; // 紧急降档之间至少隔 1.5 秒

const now = () =>
  (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

export class QualityController {
  /**
   * @param {(q: object) => void} onApply  应用某一档（会被调用于初始化）
   * @param {(s: {tier:string,label:string,auto:boolean,reason:string,fps:number}) => void} onStatus
   */
  constructor({ onApply, onStatus, initial = 'high', auto = true, clock } = {}) {
    this.tier = TIERS[initial] ? initial : 'high';
    this._now = typeof clock === 'function' ? clock : now;
    this.isAuto = auto;
    this.onApply = onApply || (() => {});
    this.onStatus = onStatus || (() => {});
    this.lastFps = 0;
    this._lastDrop = -1e9;
    this._reset();
    this._warm = WARMUP;
    this._holdUntil = 0;
    this._apply();
    this._emit('init');
  }

  get quality() {
    return TIERS[this.tier];
  }

  /** 共用的重置：清空统计窗口与连续计数 */
  _reset() {
    this._win = 0;
    this._frames = 0;
    this._slow = 0;
    this._fast = 0;
  }

  _apply() {
    this.onApply(this.quality);
  }

  _emit(reason) {
    const q = this.quality;
    this.onStatus({
      tier: this.tier,
      label: q.label,
      auto: this.isAuto,
      reason,
      fps: this.lastFps,
    });
  }

  /** 直接切到某一档；返回是否真的变了 */
  set(tier, reason = 'manual') {
    if (!TIERS[tier]) return false;
    this.tier = tier;
    this._reset();
    this._warm = Math.max(this._warm, 1.0);
    this._apply();
    this._emit(reason);
    return true;
  }

  /** 锁档（不再跟随帧率） */
  lock(tier, reason = 'lock') {
    this.isAuto = false;
    if (TIERS[tier] && tier !== this.tier) this.set(tier, reason);
    else this._emit(reason);
  }

  /** 恢复自动 */
  unlock(reason = 'auto') {
    this.isAuto = true;
    this._reset();
    this._warm = Math.max(this._warm, 1.2);
    this._emit(reason);
  }

  /** 自动 → 高 → 中 → 低 → 自动 */
  cycle() {
    const seq = ['auto', 'high', 'mid', 'low'];
    const cur = this.isAuto ? 'auto' : this.tier;
    const next = seq[(seq.indexOf(cur) + 1) % seq.length];
    if (next === 'auto') this.unlock('auto');
    else this.lock(next, 'manual');
    return next;
  }

  /** 切场景时给一点宽限：新场景的着色器要编译，别当成掉帧 */
  grace(seconds = 1.2) {
    this._warm = Math.max(this._warm, seconds);
    this._holdUntil = Math.max(this._holdUntil, this._now() + seconds * 1000);
    this._reset();
  }

  /** 每帧调用一次，dt 用真实帧间隔（不要用被 clamp 过的那份） */
  sample(dt) {
    if (!this.isAuto) return;
    if (typeof document !== 'undefined' && document.hidden) {
      this._reset();
      return;
    }
    if (!(dt > 0) || dt > 0.25) {
      // 首帧、切后台回来、调试器暂停：这一段不算
      this._reset();
      return;
    }
    if (this._warm > 0) {
      this._warm -= dt;
      return;
    }
    this._win += dt;
    this._frames++;
    if (this._win < WINDOW) return;

    const fps = this._frames / this._win;
    this._win = 0;
    this._frames = 0;
    this.lastFps = fps;
    this._decide(fps);
  }

  _decide(fps) {
    const i = ORDER.indexOf(this.tier);

    if (fps < DROP_FPS) {
      this._slow++;
      this._fast = 0;
    } else if (fps > RAISE_FPS) {
      this._fast++;
      this._slow = 0;
    } else {
      this._slow = 0;
      this._fast = 0;
    }

    // 抖得厉害：直接降，不必等第二个窗口（但两次降档之间至少隔 1.5 秒）
    const t = this._now();
    if (i > 0 && fps < EMERGENCY_FPS && t > this._lastDrop + EMERGENCY_COOLOFF) {
      this._go(i - 1, 'drop-fast');
      return;
    }
    // 普通降档：新档位至少跑 5 秒再判断，别一降再降（35 fps 那种情况降一档往往就够了）
    if (i > 0 && this._slow >= DROP_WINDOWS && t > this._lastDrop + DROP_COOLOFF) {
      this._go(i - 1, 'drop');
      return;
    }
    if (i < ORDER.length - 1 && this._fast >= RAISE_WINDOWS && t > this._holdUntil) {
      this._go(i + 1, 'raise');
    }
  }

  _go(index, reason) {
    const t = this._now();
    this.tier = ORDER[index];
    if (reason !== 'raise') this._lastDrop = t;
    this._reset();
    this._warm = Math.max(this._warm, 1.0);
    this._holdUntil = t + (reason === 'raise' ? HOLD_AFTER_RAISE : HOLD_AFTER_DROP);
    this._apply();
    this._emit(reason);
  }
}
