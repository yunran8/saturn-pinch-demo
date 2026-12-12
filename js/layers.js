/* ============================================================
   各行星的"深入层"配置

   土星那套（近景 → 云顶 → 云下）现在被抽象成通用层，行星之间只差这张表：
     PLANET_LAYERS  这颗粒能往下钻几层、分别是哪一层
     CLOUD_CFG      云顶（第一人称）的参数
     UNDER_CFG      云下（云层底部）的参数
     GROUND_CFG     地表的参数（也用于卫星地表：月球 / 木卫一 / 木卫二 / 海卫一）
     MOON_SKY       近景层里挂在天上的卫星（和土星那层的做法一致）

   数据（半径、周期、气压温度）：NASA NSSDCA 行星 / 卫星事实表
   ============================================================ */

/* 地表的六种地形，对应 js/ground.js 里的 uType */
export const GROUND_TYPES = {
  craters: 0,
  dunes: 1,
  ice: 2,
  sulfur: 3,
  coast: 4,
  basalt: 5,
};

/* 每颗行星往下走的层（第 1 层都是近景，这里只列它之后） */
export const PLANET_LAYERS = {
  mercury: ['ground'],
  venus: ['top', 'under'],
  earth: ['top', 'ground'],
  mars: ['ground'],
  saturn: ['top', 'below', 'deep'], // 土星走自己的 clouds.js / below.js
  jupiter: ['top', 'under', 'deep'],
  uranus: ['top', 'under', 'deep'],
  neptune: ['top', 'under', 'deep'],
};

/* ---------------- 云顶 ---------------- */

export const CLOUD_CFG = {
  venus: {
    name: '金星 · 云顶',
    skyZenith: '#8a6a3e',
    skyHorizon: '#f0d8a2',
    haze: '#e8cd96',
    hazeStrength: 0.95,
    sunColor: '#fff0cc',
    sunEl: 0.55,
    sunAz: 0.4,
    sunGlow: 1.3,
    bands: ['#b08f52', '#e8d3a4', '#f8eed6'],
    bandFreq: 26000,
    turb: 2.0,
    speed: 0.012,
    eyeHeight: 9000,
    fov: 64,
    fogK: 0.00003,
    hazeBand: 0.5,
    lightning: false,
  },
  earth: {
    name: '地球 · 云顶',
    skyZenith: '#1c4f9e',
    skyHorizon: '#bcd8f5',
    haze: '#a8c6e8',
    hazeStrength: 0.6,
    sunColor: '#fff6e2',
    sunEl: 0.42,
    sunAz: -0.5,
    sunGlow: 1.6,
    bands: ['#b9c8d8', '#eef4fb', '#ffffff'],
    bandFreq: 9000,
    turb: 3.2,
    speed: 0.02,
    eyeHeight: 7000,
    fov: 62,
    fogK: 0.000008,
    hazeBand: 0.35,
  },
  jupiter: {
    name: '木星 · 云顶',
    skyZenith: '#2a231a',
    skyHorizon: '#b5a186',
    haze: '#a89070',
    hazeStrength: 0.8,
    sunColor: '#fff0d0',
    sunEl: 0.30,
    sunAz: 0.35,
    sunGlow: 0.55,
    // 按 NASA PIA22946（Jupiter Marble）主色：暗带 #695d4f / 中带 #968672 / 亮区 #c9beaf
    bands: ['#6b5f52', '#c9beaf', '#e6dfd2'],
    bandFreq: 16000,
    turb: 2.6,
    speed: 0.03,
    eyeHeight: 5000,
    fov: 62,
    fogK: 0.0000012,
    spots: 1.0,
    hazeBand: 0.4,
    lightning: true,
    lightningColor: '#cfe0ff',
  },
  uranus: {
    name: '天王星 · 云顶',
    skyZenith: '#1d4a54',
    skyHorizon: '#a8dfe4',
    haze: '#9fd6dc',
    hazeStrength: 0.75,
    sunColor: '#e6fbff',
    sunEl: 0.34,
    sunAz: 0.5,
    sunGlow: 0.3,
    bands: ['#7fb0b6', '#95ccd1', '#b4e2e6'],
    bandFreq: 40000,
    turb: 1.0,
    speed: 0.008,
    eyeHeight: 7000,
    fov: 64,
    fogK: 0.00002,
    hazeBand: 0.55,
  },
  neptune: {
    name: '海王星 · 云顶',
    skyZenith: '#081a3c',
    skyHorizon: '#4a6ea8',
    haze: '#3f5f96',
    hazeStrength: 0.7,
    sunColor: '#dfe8ff',
    sunEl: 0.32,
    sunAz: 0.45,
    sunGlow: 0.25,
    bands: ['#1f3a72', '#2c4f92', '#4a74b4'],
    bandFreq: 22000,
    turb: 1.6,
    speed: 0.014,
    eyeHeight: 7000,
    fov: 64,
    fogK: 0.000012,
    hazeBand: 0.5,
    stars: 0.35,
    lightning: true,
    lightningColor: '#bcd4ff',
  },
};

/* ---------------- 云下（云层底部） ---------------- */

export const UNDER_CFG = {
  venus: {
    name: '金星 · 云下',
    ceiling: '#e0c78e',
    glow: '#fff0c0',
    abyss: '#6b4a1e',
    haze: '#c9a86e',
    sunEl: 0.5,
    sunAz: 0.4,
    lightningRate: 0,
    particles: 0.6,
  },
  jupiter: {
    name: '木星 · 云下',
    ceiling: '#8a6a44',
    glow: '#d8b070',
    abyss: '#160f0a',
    haze: '#6b5232',
    sunEl: 0.4,
    sunAz: 0.35,
    lightningRate: 0.55,
    particles: 0.8,
  },
  uranus: {
    name: '天王星 · 云下',
    ceiling: '#5f8f96',
    glow: '#a8dce4',
    abyss: '#0b1a1e',
    haze: '#3f6a70',
    sunEl: 0.45,
    sunAz: 0.5,
    lightningRate: 0,
    particles: 0.3,
  },
  neptune: {
    name: '海王星 · 云下',
    ceiling: '#25376b',
    glow: '#7f9fe0',
    abyss: '#04081a',
    haze: '#1e3057',
    sunEl: 0.45,
    sunAz: 0.45,
    lightningRate: 0.4,
    particles: 0.5,
  },
};

/* ---------------- 地表 ---------------- */

export const GROUND_CFG = {
  mercury: {
    name: '水星 · 地表',
    detail: 'rock',
    detailTile: 1.5,
    detailBump: 1.30,
    typeIndex: GROUND_TYPES.craters,
    sunEl: 0.75,
    sunAz: 0.3,
    sunColor: '#fff8ee',
    sunGlow: 1.1,
    skyZenith: '#000205',
    skyHorizon: '#1a1a1c',
    haze: '#141416',
    hazeBand: 0.1,
    stars: 0.5,
    palette: ['#6e6e6e', '#8f8f8f', '#4a4a4a', '#a8a8a8'],
    detail: 'rock',
    detailTile: 1.5,
    detailBump: 1.30,
    macroAmp: 8.0,
    rough: 1.2,
    fogDensity: 0.00012,
    ridge: true,
    ridgeHeight: 0.035,
    ridgeColor: '#2a2723',
    mesas: 7,
    strata: 18,
    mesaNear: 2600,
    mesaFar: 5200,
    mesaHeight: 60,
    mesaHeightVar: 150,
    rocks: {
      colorA: '#8e877c', colorB: '#3a3630',
      small: 1200, medium: 420, large: 90, radius: 90,
    },
    eye: 1.7,
  },
  mars: {
    name: '火星 · 地表',
    typeIndex: GROUND_TYPES.dunes,
    sunEl: 0.62,
    sunAz: -0.62,
    sunColor: '#fff0dc',
    sunGlow: 0.85,
    // 火星的太阳比地球小 1.5 倍，视直径约 0.35°
    sunSize: 0.0031,
    /* 以下数值按 NASA/JPL PIA24264（Perseverance Mastcam-Z 全景）实测校准：
       天空 #8e7051~#a57952、地面 #3a2618~#6b4a30，再按"眼睛适应"抬约 1.4 倍 */
    skyZenith: '#96744f',
    skyHorizon: '#a8855e',
    haze: '#a98a66',
    hazeBand: 0.5,
    stars: 0.06,
    /* 四段色：暗沙 / 主沙 / 深色岩 / 亮浮尘
       照片里火星地表是"暖赭石 + 灰褐浮尘 + 深色玄武岩" */
    palette: ['#63503f', '#8d7458', '#3a2f26', '#a48c6e'],
    detail: 'rock',
    detailTile: 1.5,
    detailBump: 1.30,
    macroAmp: 7.0,
    ambient: 0.33,
    sunPow: 1.06,
    hillHeight: 95,
    rough: 1.5,
    fogDensity: 0.00055,
    ridge: false,
    mesas: 11,
    strata: 30,
    mesaNear: 2400,
    mesaFar: 5200,
    mesaHeight: 48,
    mesaHeightVar: 120,
    rocks: {
      colorA: '#8d7458', colorB: '#33291f',
      small: 6000, medium: 1300, large: 200,
      radiusSmall: 30, radius: 85, radiusLarge: 150,
    },
    eye: 1.7,
    fov: 62,
  },
  earth: {
    name: '地球 · 地表',
    /* 真实 360° 全景：Blender BlendedSkies "Beach 1"（CC0，Sam Schad / Juris Graphix）
       4K HDR → 4096×2048 SDR，见 tools/prepare-earth-panorama.py。
       不再用程序化海岸：之前那版沙地/海面/天空全是假色块。 */
    panorama: {
      image: 'earth_surface_360.jpg',
      credit: 'Blender BlendedSkies Beach 1 / Sam Schad / Juris Graphix, CC0',
      yawRange: 2.2,
      pitchRange: 0.5,
    },
    typeIndex: GROUND_TYPES.coast,
    sunEl: 0.45,
    sunAz: 0.6,
    sunColor: '#fff4e0',
    sunGlow: 1.5,
    skyZenith: '#1f5fbe',
    skyHorizon: '#c2dcf2',
    haze: '#a8c8e4',
    hazeBand: 0.4,
    stars: 0,
    palette: ['#17558f', '#b79a63', '#2f6236', '#8d9455'],
    detail: 'sand',
    detailTile: 1.6,
    detailBump: 0.55,
    sunPow: 1.45,
    ambient: 0.42,
    macroAmp: 4.0,
    rough: 1.2,
    fogDensity: 0.00012,
    sunSize: 0.0093,
    ridge: true,
    ridgeHeight: 0.03,
    ridgeColor: '#5a7a58',
    eye: 1.7,
    fov: 68,
  },
  /* ---- 卫星地表 ---- */
  moon: {
    name: '月球 · 地表',
    detail: 'rock',
    detailTile: 1.5,
    detailBump: 1.30,
    typeIndex: GROUND_TYPES.craters,
    sunEl: 0.52,
    sunAz: 1.25,
    sunColor: '#fffaf0',
    sunGlow: 1.2,
    skyZenith: '#000205',
    skyHorizon: '#141418',
    haze: '#101014',
    hazeBand: 0.08,
    stars: 0.6,
    palette: ['#6e6e6e', '#8f8f8f', '#4a4a4a', '#a8a8a8'],
    rough: 1.2,
    fogDensity: 0.00022,
    ridge: true,
    ridgeHeight: 0.04,
    ridgeColor: '#26241f',
    rocks: { count: 26 },
    skyBodies: [
      // 地球挂在月球的天空里（真实的角直径约 1.9°，这里放大到 6° 才看得清）
      { angularDeg: 8, az: -0.32, el: 0.33, colorA: '#4a8fd8', colorB: '#e8f4ff', bands: 0, gain: 2.4, tex: 'earth_atmos_2048.jpg' },
    ],
    eye: 1.7,
  },
  io: {
    name: '木卫一 · 地表',
    detail: 'rock',
    detailTile: 1.8,
    detailBump: 1.15,
    typeIndex: GROUND_TYPES.sulfur,
    sunEl: 0.40,
    sunAz: 1.95,
    sunColor: '#fff0d8',
    sunGlow: 0.7,
    // 木卫一只有极稀薄的 SO2，抬头就是黑天
    skyZenith: '#020208',
    skyHorizon: '#0a0a12',
    haze: '#0a0a10',
    hazeBand: 0.03,
    stars: 0.55,
    stars: 0.4,
    palette: ['#b8a866', '#d9d4a0', '#4a4128', '#f0ecca'],
    rough: 1.4,
    fogDensity: 0.00025,
    ridge: true,
    ridgeHeight: 0.05,
    ridgeColor: '#3a2c10',
    skyBodies: [
      // 木星：视直径约 19°，真实就是这个量级（这里是太阳系里最震撼的"天空"）
      { angularDeg: 19, az: 0.2, el: 0.42, colorA: '#e8dcc0', colorB: '#8a5a30', bands: 46, gain: 1.5 },
    ],
    eye: 1.7,
  },
  europa: {
    name: '木卫二 · 地表',
    detail: 'crack',
    detailTile: 3.2,
    detailBump: 0.85,
    typeIndex: GROUND_TYPES.ice,
    sunEl: 0.42,
    sunAz: 2.05,
    sunColor: '#f4f8ff',
    sunGlow: 0.6,
    skyZenith: '#010208',
    skyHorizon: '#0a0f16',
    haze: '#080c12',
    hazeBand: 0.04,
    stars: 0.5,
    // 真实的木卫二几乎没有散落石块，冰面非常干净
    rocks: {
      colorA: '#cfc9c0', colorB: '#8a8078',
      small: 180, medium: 50, large: 8,
      radiusSmall: 24, radius: 55, radiusLarge: 100,
    },
    palette: ['#cdc6bd', '#eeeae2', '#8a6a58', '#f8f6f1'],
    rough: 0.9,
    fogDensity: 0.0002,
    ridge: false,
    rocks: { count: 12 },
    skyBodies: [
      { angularDeg: 16, az: 0.15, el: 0.44, colorA: '#e8dcc0', colorB: '#8a5a30', bands: 46, gain: 1.5 },
    ],
    eye: 1.7,
  },
  triton: {
    name: '海卫一 · 地表',
    detail: 'crack',
    detailTile: 2.6,
    detailBump: 0.95,
    typeIndex: GROUND_TYPES.ice,
    sunEl: 0.38,
    sunAz: 2.15,
    sunColor: '#e8f0ff',
    sunGlow: 0.25,
    skyZenith: '#010108',
    skyHorizon: '#080b12',
    haze: '#070a10',
    hazeBand: 0.04,
    stars: 0.7,
    palette: ['#b9b3b3', '#ded9d7', '#6a6464', '#f2efee'],
    rough: 1.0,
    fogDensity: 0.00022,
    ridge: true,
    ridgeHeight: 0.03,
    ridgeColor: '#2a2530',
    skyBodies: [
      { angularDeg: 8, az: 0.3, el: 0.5, colorA: '#2c4f92', colorB: '#4a74b4', bands: 30, gain: 1.2 },
    ],
    eye: 1.7,
  },
};


/* ---------------- 深处剖面（⚠️ 推测示意，没有实拍） ----------------

   没有任何探测器进过巨行星内部。这一层按内部结构模型做示意：
     · 木星/土星：氢 → 金属氢（约 0.8 R 处），温度上万 K
     · 天王星/海王星："冰"幔（水/氨/甲烷超临界流体），理论上会下钻石雨
   界面上常驻一句"推测剖面 · 无人到达"，不冒充实拍。
*/
export const DEEP_CFG = {
  jupiter: {
    name: '木星 · 深处',
    skyTop: '#0a0603',
    skyBottom: '#c25a14',
    coreColor: '#ffb464',
    coreStrength: 3.4,
    coreSize: 2.6,
    // 云层是逆光的剪影：比背景暗，才看得出"有厚度"
    bands: ['#170d05', '#4a2a10'],
    fog: '#2a1204',
    particles: 'ember',
    particleColor: '#ffb070',
    particleSize: 30,
    particleCount: 1800,
    note: '木星内部：约 0.8 个半径处氢转为金属氢，温度上万 K',
  },
  saturn: {
    name: '土星 · 深处',
    skyTop: '#0a0803',
    skyBottom: '#b9882a',
    coreColor: '#ffd896',
    coreStrength: 3.0,
    coreSize: 2.8,
    bands: ['#181204', '#4c3c14'],
    fog: '#241a06',
    particles: 'ember',
    particleColor: '#ffd090',
    particleSize: 28,
    particleCount: 1500,
    note: '土星内部：金属氢层比木星更厚，核心相对更小',
  },
  uranus: {
    name: '天王星 · 深处',
    skyTop: '#03080c',
    skyBottom: '#1d6c80',
    coreColor: '#9df0ff',
    coreStrength: 2.8,
    coreSize: 2.8,
    bands: ['#06171d', '#12414d'],
    fog: '#082028',
    particles: 'diamond',
    particleColor: '#bfe8ff',
    particleSize: 20,
    particleCount: 1300,
    note: '天王星内部：氢氦外壳下的冰幔，甲烷高压下可能析出碳（钻石雨）',
  },
  neptune: {
    name: '海王星 · 深处',
    skyTop: '#04060e',
    skyBottom: '#2b4fa8',
    coreColor: '#9db8ff',
    coreStrength: 3.2,
    coreSize: 2.6,
    bands: ['#050d1e', '#132a55'],
    fog: '#0a1430',
    particles: 'diamond',
    particleColor: '#cfe0ff',
    particleSize: 22,
    particleCount: 1500,
    note: '海王星内部：高温高压冰幔，内部热流比天王星强得多',
  },
};

/* ---------------- 近景层里的卫星 ----------------
   size 是视直径（弧度，示意放大过：真实视直径只有 0.5–4°，点不中也看不清）。
   颜色用来在近景层里把卫星"画"成一个有明暗的球，而不是一个亮点。 */
export const MOON_SKY = {
  moon: { lon: 0.42, lat: 0.24, size: 0.10, a: '#efeae0', b: '#8d8880' },
  io: { lon: 0.5, lat: 0.28, size: 0.085, a: '#f0e2a8', b: '#b0702c' },
  europa: { lon: 0.66, lat: 0.32, size: 0.078, a: '#f2f6fa', b: '#a9bccb' },
  ganymede: { lon: 0.78, lat: 0.2, size: 0.092, a: '#c9c3b8', b: '#6f6559' },
  callisto: { lon: 0.88, lat: 0.38, size: 0.088, a: '#a29a8e', b: '#4e4740' },
  titan: { lon: 0.36, lat: 0.42, size: 0.1, a: '#e8b96a', b: '#a9701f' },
  enceladus: { lon: 0.5, lat: 0.34, size: 0.07, a: '#fbfdff', b: '#c2d2de' },
  mimas: { lon: 0.7, lat: 0.14, size: 0.062, a: '#dcdcd6', b: '#8f8d88' },
  iapetus: { lon: 0.86, lat: 0.46, size: 0.074, a: '#8d8880', b: '#2b2926' },
  phobos: { lon: 0.55, lat: 0.12, size: 0.058, a: '#9a9086', b: '#4a423b' },
  deimos: { lon: 0.72, lat: 0.5, size: 0.05, a: '#a8a196', b: '#544d45' },
  triton: { lon: 0.6, lat: 0.3, size: 0.076, a: '#e6dcdd', b: '#9c8b90' },
  titania: { lon: 0.44, lat: 0.44, size: 0.068, a: '#c2c2c6', b: '#6b6a70' },
  miranda: { lon: 0.8, lat: 0.16, size: 0.058, a: '#c6cace', b: '#70747a' },
  ariel: { lon: 0.56, lat: 0.2, size: 0.064, a: '#d8dade', b: '#7f838a' },
  oberon: { lon: 0.9, lat: 0.3, size: 0.066, a: '#b2aea8', b: '#5b5751' },
  proteus: { lon: 0.5, lat: 0.42, size: 0.055, a: '#8a8e94', b: '#41464c' },
  nereid: { lon: 0.8, lat: 0.12, size: 0.048, a: '#948f89', b: '#4a4641' },
};


/* ---------------- 其余卫星的地表（都是无大气的黑天 + 满天星） ---------------- */

/* 无大气天体共用的天空：黑、星多、地平线一点点尘霾 */
const AIRLESS = {
  typeIndex: GROUND_TYPES.craters,
  sunEl: 0.42,
  sunAz: 2.1,
  sunColor: '#fffaf2',
  sunGlow: 0.65,
  sunSize: 0.0075,
  skyZenith: '#01020a',
  skyHorizon: '#0d0f16',
  haze: '#0b0d13',
  hazeBand: 0.07,
  stars: 0.65,
  detail: 'rock',
  detailTile: 2.4,
  detailBump: 0.68,
  macroAmp: 9.0,
  rough: 1.2,
  fogDensity: 0.00012,
  mesas: 7,
  strata: 14,
  mesaNear: 2600,
  mesaFar: 5200,
  mesaHeight: 60,
  mesaHeightVar: 150,
  rocks: {
    colorA: '#8a8278', colorB: '#39352f',
    small: 1100, medium: 380, large: 70, radius: 85,
  },
  eye: 1.7,
};

export const MOON_GROUND_EXTRA = {
  /* ---- 火星的两颗小卫星：火星占满天空 ---- */
  phobos: {
    ...AIRLESS,
    name: '火卫一 · 地表',
    /* 不是程序化沙漠：USGS Astrogeology 的 Mars Express 数据。
       DEM：Phobos_ME_HRSC_DEM_Global_2ppd.tif（100 m/px，裁 Stickney 坑 120°×80°）
       影像：Phobos_ME_SRC_Mosaic_Global_16ppd.tif（12 m/px）
       产品页：astrogeology.usgs.gov/search/map/phobos_mars_express_hrsc_dem_global_100m
       切图脚本：tools/prepare-phobos-terrain.py */
    heightfield: {
      albedo: 'phobos_albedo.jpg',
      dem: 'phobos_dem.png',
      widthM: 23244,
      heightM: 15498,
      minM: -1545,
      maxM: 2448,
      centerM: 130,
      radiusM: 11100,
      curvature: 1.0,
      segX: 512,
      segY: 340,
      gain: 1.0,
      ambient: 0.05,
    },
    // 无大气：天空纯黑、没有霾、没有远山剪影
    skyZenith: '#000000',
    skyHorizon: '#000000',
    haze: '#000000',
    hazeBand: 0,
    stars: 0.95,
    ridge: false,
    fogDensity: 0,
    // 太阳在镜头背后，火星正面被照亮；火星视直径按真实 42.4°
    sunEl: 0.55,
    sunAz: 3.35,
    sunColor: '#fffaf2',
    sunGlow: 0.5,
    sunSize: 0.0075,
    eye: 1.7,
    skyBodies: [
      { angularDeg: 42.4, az: 0.0, el: 0.24, tex: 'mars.jpg', gain: 1.15 },
    ],
  },
  deimos: {
    ...AIRLESS,
    name: '火卫二 · 地表',
    palette: ['#7a736a', '#94908a', '#4a463f'],
    skyBodies: [
      { angularDeg: 15, az: -0.2, el: 0.36, colorA: '#b06a42', colorB: '#63381f', bands: 0, gain: 1.1 },
    ],
  },
  /* ---- 木星的两颗伽利略卫星 ---- */
  ganymede: {
    ...AIRLESS,
    name: '木卫三 · 地表',
    palette: ['#8a857c', '#a8a29a', '#565049'],
    rough: 1.0,
    ridge: true, ridgeHeight: 0.03, ridgeColor: '#3e3a34',
    skyBodies: [
      { angularDeg: 7.6, az: 0.2, el: 0.4, colorA: '#e8dcc0', colorB: '#7a4a26', bands: 40, gain: 1.4 },
    ],
  },
  callisto: {
    ...AIRLESS,
    name: '木卫四 · 地表',
    palette: ['#5e5a54', '#7e786f', '#3a3732'],
    rough: 1.3,
    skyBodies: [
      { angularDeg: 4.2, az: -0.1, el: 0.42, colorA: '#e8dcc0', colorB: '#7a4a26', bands: 40, gain: 1.35 },
    ],
  },
  /* ---- 土星的冰卫星：土星和环占掉半个天空 ---- */
  enceladus: {
    ...AIRLESS,
    typeIndex: GROUND_TYPES.ice,
    name: '土卫二 · 地表',
    palette: ['#e8eef4', '#fbfdff', '#9fb0bf'],
    rough: 0.8,
    sunColor: '#f4f8ff',
    sunGlow: 0.5,
    skyBodies: [
      {
        angularDeg: 24, az: 0.15, el: 0.34, colorA: '#e4d6b4', colorB: '#b09a72', bands: 30, gain: 1.2,
        rings: '#e8dcc8',
      },
    ],
  },
  mimas: {
    ...AIRLESS,
    name: '土卫一 · 地表',
    palette: ['#9a9a96', '#bab8b2', '#5e5c58'],
    sunColor: '#f4f8ff',
    sunGlow: 0.5,
    skyBodies: [
      {
        angularDeg: 30, az: -0.2, el: 0.3, colorA: '#e4d6b4', colorB: '#b09a72', bands: 30, gain: 1.2,
        rings: '#e8dcc8',
      },
    ],
  },
  iapetus: {
    ...AIRLESS,
    name: '土卫八 · 地表',
    palette: ['#3a3835', '#6e6a64', '#1e1c1a'],
    skyBodies: [
      {
        angularDeg: 2.2, az: 0.1, el: 0.45, colorA: '#e4d6b4', colorB: '#b09a72', bands: 24, gain: 1.3,
        rings: '#e8dcc8',
      },
    ],
  },
  /* ---- 天王星的卫星 ---- */
  titania: {
    ...AIRLESS,
    name: '天卫三 · 地表',
    palette: ['#8a8a8e', '#a8a7ab', '#565559'],
    sunColor: '#eaf6ff',
    sunGlow: 0.4,
    ridge: true, ridgeHeight: 0.035, ridgeColor: '#3a3a3e',
    skyBodies: [
      { angularDeg: 6.5, az: 0.2, el: 0.4, colorA: '#a8dce4', colorB: '#7fb0b6', bands: 22, gain: 1.0 },
    ],
  },
  miranda: {
    ...AIRLESS,
    name: '天卫五 · 地表',
    palette: ['#7e8288', '#a2a6ac', '#4e5156'],
    ridge: true, ridgeHeight: 0.05, ridgeColor: '#33363a',
    sunColor: '#eaf6ff',
    sunGlow: 0.4,
    skyBodies: [
      { angularDeg: 18, az: -0.15, el: 0.36, colorA: '#a8dce4', colorB: '#7fb0b6', bands: 22, gain: 1.0 },
    ],
  },
  ariel: {
    ...AIRLESS,
    typeIndex: GROUND_TYPES.ice,
    name: '天卫一 · 地表',
    palette: ['#a8acb0', '#c8ccd0', '#6e7276'],
    rough: 0.9,
    sunColor: '#eaf6ff',
    sunGlow: 0.4,
    skyBodies: [
      { angularDeg: 15, az: 0.25, el: 0.32, colorA: '#a8dce4', colorB: '#7fb0b6', bands: 22, gain: 1.0 },
    ],
  },
  oberon: {
    ...AIRLESS,
    name: '天卫四 · 地表',
    palette: ['#6a6660', '#8a867e', '#3e3b37'],
    sunColor: '#eaf6ff',
    sunGlow: 0.4,
    skyBodies: [
      { angularDeg: 5, az: 0.05, el: 0.44, colorA: '#a8dce4', colorB: '#7fb0b6', bands: 22, gain: 1.0 },
    ],
  },
  /* ---- 海王星的卫星 ---- */
  proteus: {
    ...AIRLESS,
    name: '海卫八 · 地表',
    palette: ['#4e5258', '#6a6e74', '#2e3136'],
    sunColor: '#dfe8ff',
    sunGlow: 0.3,
    skyBodies: [
      { angularDeg: 20, az: 0.2, el: 0.34, colorA: '#2c4f92', colorB: '#4a74b4', bands: 26, gain: 0.9 },
    ],
  },
  nereid: {
    ...AIRLESS,
    name: '海卫二 · 地表',
    palette: ['#5e5a56', '#7a7672', '#35322e'],
    sunColor: '#dfe8ff',
    sunGlow: 0.25,
    skyBodies: [
      { angularDeg: 2.5, az: -0.1, el: 0.46, colorA: '#2c4f92', colorB: '#4a74b4', bands: 26, gain: 0.9 },
    ],
  },
};

/* 合并进主表（放文件末尾合并，省得上面那张表被撑得很长） */
Object.assign(GROUND_CFG, MOON_GROUND_EXTRA);
