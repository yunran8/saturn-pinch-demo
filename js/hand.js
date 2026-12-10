import { FilesetResolver, HandLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

/* ============================================================
   手势层：校准 + 最近邻分类

   不再由我手写阈值，改由使用者自己的手来定：

     1) 依次让用户做「张开 / 捏合 / 五指聚拢」各 1.5 秒
     2) 每个手型收集几十帧特征，算出中心点与离散程度
     3) 之后每帧按「离哪个中心最近」分类
     4) 离三个中心都远，或第一名不够突出 → 什么都不做

   第 4 条是治"不想做也识别出来"的关键：没有把握就不产生动作。

   特征向量（全部按掌长归一化，与手的远近无关）：
     [ 拇·食距离, 拇·其余三指平均距离, 四指最小伸展, 四指平均伸展 ]
   ============================================================ */

const WASM_DIR = './vendor/mediapipe/wasm';
const MODEL_URL = './assets/hand_landmarker.task';

/* 判定阈值（这两个不是手型阈值，是"有多大把握才认"的通用门槛） */
const ACCEPT_D = 2.0;   // 最近中心的距离（已按该类的离散程度归一化）超过它就不认
const MARGIN = 0.85;    // 第一名必须比第二名小这么多倍，否则算模糊

/* 特征平滑：实测同一只摊开的手，帧间归一化距离会在 0.5~2.1 之间跳。
   不平滑的话，去抖计时会被抖动不断清零，手明明保持着却永远不算数。 */
const FEATURE_SMOOTH = 0.35;

const MIN_FRAMES = 10;  // 校准一个手型至少需要多少帧
const MIN_SPREAD = 0.28; // 离散度下限，防止"保持太稳"把分类器变得过于敏感

/* 每个手型需要「保持」多久才算数（毫秒）。
   关键在"退回"：手掌从攥着到张开，中间必然经过"五指聚拢"这个过渡姿态，
   如果它也只要零点几秒，张开之前就会被当成退回。
   所以给它的保持时间远长于其他两个，过渡态过不去。 */
const DWELL = { pinch: 220, open: 300, fist: 900 };

/** 姿态去抖：把瞬时的原始判定变成需要"保持"才生效的确认姿态 */
export class PoseDebouncer {
  constructor(dwell = DWELL) {
    this.dwell = dwell;
    this.confirmed = 'none';
    this._cand = 'none';
    this._since = 0;
  }

  push(pose, now) {
    if (pose !== this._cand) {
      this._cand = pose;
      this._since = now;
    }
    if (pose === 'none') {
      this.confirmed = 'none';
      return this.confirmed;
    }
    if (pose === this.confirmed) return this.confirmed;

    const need = this.dwell[pose] ?? 250;
    if (now - this._since >= need) this.confirmed = pose;
    return this.confirmed;
  }

  progress(now) {
    if (this.confirmed === this._cand || this._cand === 'none') return 0;
    const need = this.dwell[this._cand] ?? 250;
    return Math.min(1, Math.max(0, (now - this._since) / need));
  }

  get candidate() {
    return this._cand;
  }
}

const MAP_LOW = 0.12;
const MAP_HIGH = 0.88;

const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const POSES = ['open', 'pinch', 'fist'];
export const POSE_LABEL = { open: '张开', pinch: '捏合', fist: '五指聚拢' };

const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));

/* 手有没有完整落在画面里。
   手贴边或出画时，MediaPipe 补出来的关节点是残缺的，特征会整体塌掉——
   表现为"明明是张开的手，却被判成别的"。这种帧必须直接丢掉，不能参与判定。 */
export function fullyInFrame(lm, margin = 0.03) {
  for (let i = 0; i < lm.length; i++) {
    const p = lm[i];
    if (!p) return false;
    if (p.x < margin || p.x > 1 - margin || p.y < margin || p.y > 1 - margin) return false;
  }
  return true;
}
const euclid = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2;
  return Math.sqrt(s);
};
const remap = (v) => Math.min(1, Math.max(0, (v - MAP_LOW) / (MAP_HIGH - MAP_LOW)));

/** 从 21 个关键点算特征向量 */
export function featuresFrom(P) {
  const palm = Math.max(1e-6, dist3(P[0], P[9]));
  const d48 = dist3(P[4], P[8]) / palm;
  const dT = [12, 16, 20].map((i) => dist3(P[4], P[i]) / palm);
  const exts = [8, 12, 16, 20].map((i) => dist3(P[i], P[0]) / palm);
  return [
    d48,
    (dT[0] + dT[1] + dT[2]) / 3,
    Math.min(...exts),
    (exts[0] + exts[1] + exts[2] + exts[3]) / 4,
  ];
}

/** 用三段采样建标定（纯函数，便于自测） */
export function buildCalibration(samples) {
  const centroids = {};
  const spreads = {};
  for (const key of POSES) {
    const arr = (samples[key] || []).filter((f) => f && f.length === 4);
    if (arr.length < MIN_FRAMES) return null;
    const dim = arr[0].length;
    const mean = new Array(dim).fill(0);
    for (const f of arr) for (let i = 0; i < dim; i++) mean[i] += f[i] / arr.length;
    let sp = 0;
    for (const f of arr) sp += euclid(f, mean) / arr.length;
    centroids[key] = mean;
    // 下限很关键：如果用户保持得特别稳，离散度会接近 0，
    // 归一化后一点点抖动就会被放大成很大的距离，导致"怎么都不认"。
    spreads[key] = Math.max(sp, MIN_SPREAD);
  }
  return { centroids, spreads, frames: Object.fromEntries(POSES.map((k) => [k, samples[k].length])) };
}

/** 用标定结果分类（纯函数） */
export function classifyWithCalibration(f, calib) {
  if (!calib || !f) return { pose: 'none', best: null, d1: Infinity, d2: Infinity };
  const scored = POSES.map((k) => ({
    k,
    d: euclid(f, calib.centroids[k]) / calib.spreads[k],
  })).sort((a, b) => a.d - b.d);

  const first = scored[0];
  const second = scored[1];
  const confident = first.d < ACCEPT_D && first.d < second.d * MARGIN;

  return {
    pose: confident ? first.k : 'none',
    best: first.k,
    d1: first.d,
    d2: second.d,
  };
}

export class HandTracker {
  constructor(video, skelCanvas) {
    this.video = video;
    this.skel = skelCanvas;
    this.ctx = skelCanvas.getContext('2d');

    this.landmarker = null;
    this.running = false;
    this.stream = null;

    this.visible = false;
    this.pose = 'none';
    this.calib = null;
    this.match = { d1: Infinity, d2: Infinity, best: null };
    this.lm = null;
    this.inFrame = true;   // 手是否完整在画面内（贴边时关节点不可信）

    this.onMove = null;
    this.onPose = null;
    /* 阶段回调：'camera' 摄像头已出画 / 'model' 开始加载识别模型 / 'ready' 可以用了。
       界面靠它把「摄像头未开启」在出画那一刻就换掉，而不是等模型加载完。 */
    this.onState = null;
    this._abort = false;
    this._prefetched = false;

    this._capture = null; // 校准时收集特征
    this._smooth = null;  // 特征平滑状态
    this.debouncer = new PoseDebouncer();
    this.candidate = 'none';
    this.candidateProgress = 0;
    this._onFrame = this._onFrame.bind(this);
    this._lastVideoTime = -1;
  }

  async start() {
    if (this.running) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('当前浏览器不支持摄像头（需要 https 或 localhost）');
    }
    this._abort = false;

    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();
    // 到这一步摄像头已经出画了：界面不该再显示「摄像头未开启」
    this._emitState('camera');

    const vw = this.video.videoWidth || 640;
    const vh = this.video.videoHeight || 480;
    this.skel.width = 360;
    this.skel.height = Math.round((360 * vh) / vw);

    if (!this.landmarker) {
      // 这里要下载 wasm（约 9 MB）+ 手部模型（7.5 MB），首次在线上可能要等十几秒
      this._emitState('model');
      const fileset = await FilesetResolver.forVisionTasks(WASM_DIR);
      const options = {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };
      try {
        this.landmarker = await HandLandmarker.createFromOptions(fileset, options);
      } catch (err) {
        console.warn('[hand] GPU 初始化失败，改用 CPU', err);
        options.baseOptions.delegate = 'CPU';
        this.landmarker = await HandLandmarker.createFromOptions(fileset, options);
      }
      if (this._abort) {
        // 用户在等待期间切走了：别把摄像头留着
        this.landmarker?.close?.();
        this.landmarker = null;
        this.stop();
        return;
      }
    }

    this.running = true;
    this._emitState('ready');
    requestAnimationFrame(this._onFrame);
  }

  _emitState(state) {
    try {
      this.onState?.(state);
    } catch (e) {
      /* 界面回调出错不影响摄像头 */
    }
  }

  /** 提前把 7.5 MB 手部模型拉进浏览器缓存：第一次点「开启摄像头」时能少等一段 */
  prefetch() {
    if (this._prefetched) return;
    this._prefetched = true;
    try {
      fetch(MODEL_URL, { cache: 'force-cache' }).catch(() => {});
    } catch (e) {
      /* 忽略：预取失败就退回正常加载 */
    }
  }

  /** 放弃正在进行的启动（模型还在下载时切回鼠标）：停摄像头，后续即使模型加载完也不启用 */
  cancel() {
    this._abort = true;
    this.stop();
  }

  stop() {
    this.running = false;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
  }

  setCalibration(calib) {
    this.calib = calib;
    this.pose = 'none';
    this.debouncer = new PoseDebouncer();
    this.candidate = 'none';
    this.candidateProgress = 0;
  }

  beginCapture() {
    this._capture = [];
    this._smooth = null;
  }

  endCapture() {
    const c = this._capture;
    this._capture = null;
    return c || [];
  }

  _onFrame() {
    if (!this.running) return;
    requestAnimationFrame(this._onFrame);

    const v = this.video;
    if (!v || v.readyState < 2 || !this.landmarker) return;
    if (v.currentTime === this._lastVideoTime) return;
    this._lastVideoTime = v.currentTime;

    let result;
    try {
      result = this.landmarker.detectForVideo(v, performance.now());
    } catch {
      return;
    }
    this._consume(result);
    this._draw(result);
  }

  _consume(result) {
    const imgLm = result?.landmarks?.[0];
    const worldLm = result?.worldLandmarks?.[0];
    const now = performance.now();

    if (!imgLm) {
      this.visible = false;
      this.lm = null;
      this.pose = 'none';
      this.debouncer = new PoseDebouncer();
      this._smooth = null;
      this.candidate = 'none';
      this.candidateProgress = 0;
      return;
    }

    this.visible = true;
    this.lm = imgLm;

    // 准星位置始终跟随手掌（哪怕手在边上）
    if (this.onMove) this.onMove(remap(1 - imgLm[9].x), remap(imgLm[9].y));

    /* 手贴边或出画 → 关节点残缺 → 特征全错。
       这种帧不参与判定，姿态直接归"无"，并打标记让界面提示。
       （截图里"明明是张开的手却判成五指聚拢"，就是手卡在画面右上角造成的） */
    this.inFrame = fullyInFrame(imgLm);
    if (!this.inFrame) {
      this._smooth = null;
      this.debouncer = new PoseDebouncer();
      this.candidate = 'none';
      this.candidateProgress = 0;
      if (this.pose !== 'none') {
        this.pose = 'none';
        if (this.onPose) this.onPose('none');
      }
      return;
    }

    const pts = worldLm && worldLm.length === 21 ? worldLm : imgLm;
    const raw = featuresFrom(pts);

    // 指数平滑，压掉帧间抖动
    if (!this._smooth) this._smooth = raw.slice();
    else {
      for (let i = 0; i < raw.length; i++) {
        this._smooth[i] = this._smooth[i] * (1 - FEATURE_SMOOTH) + raw[i] * FEATURE_SMOOTH;
      }
    }
    const f = this._smooth;

    if (this._capture) this._capture.push(f.slice());

    const r = classifyWithCalibration(f, this.calib);
    this.match = { d1: r.d1, d2: r.d2, best: r.best };

    // 去抖：瞬时判定 → 需要"保持"的确认姿态
    const confirmed = this.debouncer.push(r.pose, now);
    this.candidate = this.debouncer.candidate;
    this.candidateProgress = this.debouncer.progress(now);

    if (confirmed !== this.pose) {
      this.pose = confirmed;
      if (this.onPose) this.onPose(confirmed);
    }
  }

  get poseLabel() {
    if (!this.calib) return '未校准';
    if (!this.visible) return '未检测到手';
    if (!this.inFrame) return '手贴边了';
    return POSE_LABEL[this.pose] || '—';
  }

  _draw(result) {
    const ctx = this.ctx;
    const W = this.skel.width;
    const H = this.skel.height;
    ctx.clearRect(0, 0, W, H);

    const lm = result?.landmarks?.[0];
    if (!lm) return;

    // 预览 canvas 在 CSS 里已经镜像过，这里用原始坐标，否则骨架会镜像两次
    const P = (i) => [lm[i].x * W, lm[i].y * H];
    const accent =
      this.pose === 'pinch' ? '#ffd98a' :
      this.pose === 'open' ? '#8fe6c0' :
      this.pose === 'fist' ? '#f0a8a8' : 'rgba(150, 196, 255, 0.85)';

    ctx.lineWidth = Math.max(1.4, W / 190);
    ctx.strokeStyle = 'rgba(120, 170, 240, 0.30)';
    ctx.beginPath();
    for (const [a, b] of CONNECTIONS) {
      const p0 = P(a);
      const p1 = P(b);
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
    }
    ctx.stroke();

    const tips = new Set([4, 8, 12, 16, 20]);
    for (let i = 0; i < lm.length; i++) {
      const [x, y] = P(i);
      const isTip = tips.has(i);
      ctx.beginPath();
      ctx.arc(x, y, isTip ? 5 : 2.2, 0, Math.PI * 2);
      ctx.fillStyle = isTip && this.pose !== 'none' ? accent : 'rgba(140, 186, 245, 0.7)';
      ctx.fill();
    }
  }
}
