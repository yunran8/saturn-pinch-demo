import * as THREE from 'three';

/* ============================================================
   行星外观（程序化着色器）

   为什么不用贴图：
     512×256 的 canvas 贴图拉到 64 段球面上，近看就是一块块色斑（"太假"的主要原因）。
     这里全部用**三维噪声在球面上直接算**，所以没有接缝、没有像素块，
     远景近景都是同一套连续细节。

   三类表面：
     rocky  —— 岩石星（水星、火星）：起伏 + 撞击坑 + 极冠
     earth  —— 有海陆、云层、海洋高光（地球、金星改色）
     gas    —— 气态/冰巨星（木星、土星、天王星、海王星）：纬向云带 + 涡旋 + 临边变暗
   ============================================================ */

const NOISE_GLSL = /* glsl */ `
  float hash31(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float vnoise3(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
          mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
          mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm3(vec3 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * vnoise3(p); p *= 2.03; a *= 0.5; }
    return s;
  }
  float ridged3(vec3 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * (1.0 - abs(vnoise3(p) * 2.0 - 1.0)); p *= 2.07; a *= 0.5; }
    return s;
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vLocalN;

  uniform vec3 uSunDir;
  uniform vec3 uSunCol;
  uniform vec3 uColA;   // 主色
  uniform vec3 uColB;   // 次色（暗部 / 云带）
  uniform vec3 uColC;   // 点缀色（极冠 / 大红斑 / 冰）
  uniform float uStyle; // 0 岩石 1 地球型 2 气态
  uniform float uBandFreq;
  uniform float uNoiseScale;
  uniform float uSpot;  // 大红斑强度
  uniform float uIce;   // 极冠强度
  uniform float uTime;
  uniform sampler2D uAlbedo;
  uniform float uHasAlbedo;
  uniform float uTexGain;
  uniform float uFade;

  ${NOISE_GLSL}

  void main() {
    vec3 n = normalize(vNormalW);
    vec3 nL = normalize(vLocalN);
    vec3 V = normalize(cameraPosition - vPosW);
    vec3 L = normalize(uSunDir);

    float lat = asin(clamp(nL.y, -1.0, 1.0));
    float ndl = dot(n, L);
    float mu = clamp(dot(n, V), 0.0, 1.0);

    vec3 albedo = uColA;
    float spec = 0.0;
    float alpha = 1.0;

    if (uStyle < 0.5) {
      /* 岩石星：大尺度明暗 + 暗色海 + 撞击坑 + 极冠 */
      float base = fbm3(nL * uNoiseScale);
      float maria = smoothstep(0.42, 0.62, fbm3(nL * uNoiseScale * 0.55 + 11.0));
      float craters = ridged3(nL * uNoiseScale * 3.6);
      float shade = 0.76 + base * 0.42 + (craters - 0.5) * 0.30;
      shade += maria * 0.18;
      albedo = mix(uColB, uColA, clamp(shade, 0.0, 1.0));
      // 暗色区域（火星的 Syrtis Major 那种）
      albedo *= 1.0 - 0.22 * smoothstep(0.52, 0.72, fbm3(nL * 1.7 + 4.3));
      // 极冠（两极更亮）
      float cap = smoothstep(0.72, 0.95, abs(nL.y)) * uIce;
      albedo = mix(albedo, uColC, cap);
    } else if (uStyle < 1.5) {
      /* 地球型：海陆 + 云 + 海洋高光 */
      float land = fbm3(nL * uNoiseScale);
      float cont = smoothstep(0.52, 0.585, land);

      // 生物群区：赤道偏深绿、中纬偏黄褐（沙漠）、高纬偏灰
      float desert = smoothstep(0.18, 0.42, abs(lat)) * (1.0 - smoothstep(0.55, 0.8, abs(lat)));
      vec3 landCol = mix(uColA, vec3(0.72, 0.60, 0.38), desert * 0.85);
      landCol = mix(landCol, vec3(0.36, 0.34, 0.30), smoothstep(0.62, 0.9, abs(lat)));
      albedo = mix(uColB, landCol, cont);

      // 云：两层不同尺度，边缘更碎
      vec3 cp1 = nL * uNoiseScale * 2.1 + vec3(uTime * 0.005, 0.0, uTime * 0.002);
      vec3 cp2 = nL * uNoiseScale * 6.5 + vec3(uTime * 0.012, 1.0, 0.0);
      float cloud = smoothstep(0.55, 0.78, fbm3(cp1) * 0.75 + fbm3(cp2) * 0.5);
      albedo = mix(albedo, vec3(0.96, 0.97, 1.0), cloud * 0.9);

      // 极冠
      float cap = smoothstep(0.78, 0.97, abs(nL.y)) * uIce;
      albedo = mix(albedo, vec3(0.95, 0.97, 1.0), cap);

      // 海洋镜面（只有海区有）
      vec3 H = normalize(L + V);
      spec = pow(max(dot(n, H), 0.0), 42.0) * (1.0 - cont) * 0.9;
    } else {
      /* 气态：纬向云带 + 湍流 + 涡旋 */
      // 两层湍流：大尺度把带揉弯，高频让带边缘起毛
      float turb = fbm3(nL * uNoiseScale * 1.7) - 0.5;
      float turb2 = fbm3(nL * uNoiseScale * 5.5 + 2.3) - 0.5;
      float w = lat * uBandFreq + turb * 3.4 + turb2 * 0.9;
      float bands = sin(w);
      float s = smoothstep(0.10, 0.90, bands * 0.5 + 0.5);
      albedo = mix(uColB, uColA, s);
      // 带内细纹
      albedo *= 0.95 + 0.09 * (sin(lat * uBandFreq * 6.7 + turb * 11.0) * 0.5 + 0.5);

      // 大红斑：木星那只，纬度固定、经度固定
      if (uSpot > 0.001) {
        vec3 spotDir = normalize(vec3(0.30, -0.16, 0.94));
        float d = distance(nL, spotDir);
        float oval = smoothstep(0.30, 0.17, d);
        albedo = mix(albedo, uColC, oval * uSpot);
      }

      // 极区略偏色
      float pole = smoothstep(0.55, 1.0, abs(nL.y));
      albedo = mix(albedo, uColB * 1.05, pole * 0.35);
    }

    // 有真实影像就直接用（等距圆柱 UV）；没有才用上面那套程序化配色
    if (uHasAlbedo > 0.5) {
      float lon = atan(nL.z, nL.x);
      vec2 uvT = vec2(lon / 6.2831853 + 0.5, 0.5 - lat / 3.14159265);
      albedo = texture2D(uAlbedo, uvT).rgb * uTexGain;
      spec = 0.0;
    }

    // 昼夜：晨昏线柔一点，夜面留一层很弱的"星空补光"，否则半边全黑像贴片
    float day = smoothstep(-0.16, 0.34, ndl);
    vec3 ambient = vec3(0.055, 0.065, 0.095) * (0.35 + 0.65 * mu);
    vec3 col = albedo * (uSunCol * max(ndl, 0.0) * 1.55 + ambient);

    // 临边变暗：球面上越靠边，视线穿过的大气/表面越斜
    float limb = mix(0.55, 1.0, pow(mu, 0.55));
    col *= limb;

    // 迎光边缘的薄光
    col += uSunCol * pow(1.0 - mu, 3.0) * day * 0.22 * (uStyle > 1.5 ? 0.5 : 1.0);

    // 海洋高光
    col += uSunCol * spec * day;

    // 夜面留一点点
    col = mix(col * 0.16, col, day);

    /* 视向补光：太阳系视角是"从外往内看"，内行星（水星、金星）永远只露夜面，
       不补这一层它们就是两个纯黑的圆点——在概述层根本看不见，更点不到。
       只落在夜面上，且按视角衰减，所以不会把晨昏线洗掉。 */
    float viewFill = pow(clamp(dot(n, V), 0.0, 1.0), 1.6);
    col += albedo * vec3(0.86, 0.90, 1.0) * viewFill * 0.14 * (1.0 - day);

    gl_FragColor = vec4(col, alpha * uFade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const VERT = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vLocalN;
  void main() {
    vLocalN = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * 生成一颗行星的材质。
 * @param {object} def  scene.js 里 PLANETS 的条目（含 kind / color / radiusKm）
 * @param {object} opts { sun: Vector3 }
 */
export function createPlanetMaterial(def, opts = {}) {
  const sun = (opts.sun ?? new THREE.Vector3(-0.6, 0.25, 0.75)).clone().normalize();
  const kind = def.kind ?? 'rock';
  const c = new THREE.Color(def.color ?? '#888888');

  let style = 0;
  let bandFreq = 0;
  let noiseScale = 3.5;
  let spot = 0;
  let ice = 0;
  let colA = c.clone();
  let colB = c.clone().multiplyScalar(0.55);
  let colC = new THREE.Color('#ffffff');

  if (kind === 'bands') {
    style = 2;
    bandFreq = 17.0;
    noiseScale = 2.6;
    colA = new THREE.Color('#e8d3ab');
    colB = new THREE.Color('#9c7a52');
    colC = new THREE.Color('#c9603a');
    spot = def.key === 'jupiter' ? 0.9 : 0.0;
  } else if (kind === 'ice') {
    style = 2;
    bandFreq = 7.0;
    noiseScale = 1.9;
    const base = c.clone();
    colA = base.clone().lerp(new THREE.Color('#ffffff'), 0.25);
    colB = base.clone().multiplyScalar(0.62);
    colC = base.clone().multiplyScalar(1.3);
    spot = def.key === 'neptune' ? 0.35 : 0.0;
  } else if (kind === 'earth') {
    style = 1;
    noiseScale = 2.3;
    colA = new THREE.Color('#3f7a45'); // 陆地
    colB = new THREE.Color('#123a6b'); // 海洋
    colC = new THREE.Color('#ffffff');
    ice = 0.75;
  } else if (kind === 'venus') {
    style = 1;
    noiseScale = 3.1;
    colA = new THREE.Color('#d8bd8e');
    colB = new THREE.Color('#a88860');
    colC = new THREE.Color('#f2e2c0');
    ice = 0.0;
  } else if (kind === 'mars') {
    style = 0;
    noiseScale = 3.0;
    colA = new THREE.Color('#b5623c');
    colB = new THREE.Color('#6d3a26');
    colC = new THREE.Color('#e9e4dc');
    ice = 0.55;
  } else {
    // 水星
    style = 0;
    noiseScale = 4.2;
    colA = new THREE.Color('#9a9288');
    colB = new THREE.Color('#5b554e');
    colC = new THREE.Color('#cfcac2');
    ice = 0.0;
  }

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: sun },
      uSunCol: { value: new THREE.Color('#fff4e2') },
      uColA: { value: colA },
      uColB: { value: colB },
      uColC: { value: colC },
      uStyle: { value: style },
      uBandFreq: { value: bandFreq },
      uNoiseScale: { value: noiseScale },
      uSpot: { value: spot },
      uIce: { value: ice },
      uTime: { value: 0 },
      uFade: { value: 1 },
      uAlbedo: { value: null },
      uHasAlbedo: { value: 0 },
      uTexGain: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  mat.toneMapped = true;
  mat.transparent = true;
  return mat;
}
