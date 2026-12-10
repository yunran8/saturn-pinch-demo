/* ============================================================
   行星资料（知识卡的内容源）

   数据全部来自 NASA NSSDCA 行星事实表，2025-03 版：
     土星参数   https://nssdc.gsfc.nasa.gov/planetary/factsheet/saturnfact.html
     土星光环   https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html

   以后加八大行星时，只要往 PLANETS 里补条目，知识卡会按 order 自动显示编号。
   注意：卡片只放"浅显的三到五条"，不堆参数；数值必须能在上面两张表里查到。
   ============================================================ */

export const PLANETS = {
  mercury: {
    id: 'mercury',
    order: 1,
    ordinal: '第一颗',
    name: '水星',
    en: 'MERCURY',
    kind: '类地行星',
    distance: '距太阳 5,790 万公里',
    facts: [
      {
        label: '赤道直径',
        value: '4,879',
        unit: 'km',
        note: '太阳系最小的行星，比土卫六还小一圈（5,150 km）',
      },
      {
        label: '公转周期',
        value: '88.0',
        unit: '天',
        note: '地球上过完一个季度，它已经绕太阳跑完一整圈',
      },
      {
        label: '自转周期',
        value: '58.6',
        unit: '天',
        note: '自转 3 圈刚好公转 2 圈，这叫 3:2 自旋轨道共振',
      },
      {
        label: '昼夜温度',
        value: '−173 / 427',
        unit: '°C',
        note: '几乎没有大气保温，白天最热、夜里最冷，温差六百摄氏度',
      },
      {
        label: '太阳辐照度',
        value: '9,083',
        unit: 'W/m²',
        note: '是地球的 6.7 倍：看太阳比地球上大 2.6 倍、亮 6.7 倍',
      },
    ],
    source: 'NASA NSSDCA',
    sourceDate: '2024-01',
  },

  saturn: {
    id: 'saturn',
    order: 6,
    ordinal: '第六颗',
    name: '土星',
    en: 'SATURN',
    kind: '气态巨行星',
    distance: '距太阳 14.3 亿公里',
    facts: [
      {
        label: '赤道直径',
        value: '120,536',
        unit: 'km',
        note: '把 9.4 个地球并排起来，才和它一样宽',
      },
      {
        label: '公转周期',
        value: '29.4',
        unit: '年',
        note: '地球上过完 29 个生日，它才绕太阳转完一圈',
      },
      {
        label: '平均密度',
        value: '0.687',
        unit: 'g/cm³',
        note: '只有水的 0.69 倍，太阳系唯一能浮在水上的行星',
      },
      {
        label: '主环跨度',
        value: '27.4',
        unit: '万公里',
        note: '厚度却只有 5–30 米，薄得像一张铺开的纸',
      },
      {
        label: '已确认卫星',
        value: '274',
        unit: '颗',
        note: '2025 年 3 月一次补了 128 颗，太阳系里最多',
      },
    ],
    source: 'NASA NSSDCA',
    sourceDate: '2025-03',

    /* 云顶场景（第 2 级）里的知识标注。
       anchor 是 js/surface.js 里预先摆好的 3D 点，文字在这里。 */
    surface: {
      title: '云顶',
      en: 'CLOUD TOPS',
      lead: '土星没有固体地面。你悬在云层顶端，脚下是氨冰晶组成的云海。',
      marks: [
        { anchor: 'ring', label: '光环', value: '水冰碎块 · 厚 5–30 米' },
        { anchor: 'wind', label: '风速', value: '最高 400 m/s' },
        { anchor: 'temp', label: '云顶温度', value: '−139 °C（1 巴）' },
        { anchor: 'air', label: '大气', value: '96.3% 氢 · 3.25% 氦' },
      ],
    },

    /* 云层之下（第 3 级）。云层分界来自热化学模型，温度来自 NASA NSSDCA 事实表。 */
    below: {
      title: '云层之下',
      en: 'UNDER THE CLOUDS',
      marks: [
        { anchor: 'layers', label: '云层结构', value: '氨冰 1–1.5 巴 · 硫化氢铵 3–4 巴' },
        { anchor: 'deck', label: '平台气压', value: '约 2 巴 · 温度随深度上升' },
        { anchor: 'wind', label: '高速风', value: '云顶可达 400 m/s' },
        { anchor: 'flash', label: '闪电', value: '卡西尼记录到静电放电（SED）' },
        { anchor: 'nope', label: '没有地面', value: '再往下是氢流体，直至金属氢' },
      ],
    },

    /* 卫星：土星确认的卫星有 274 颗，这里只放有代表性的几颗。
       半径与轨道周期来自 NASA NSSDCA 土星卫星事实表；
       土卫六的地表数据来自 Cassini-Huygens。 */
    moons: [
      {
        id: 'titan',
        name: '土卫六',
        en: 'TITAN',
        radius: '2,575 km',
        period: '15.9 天',
        one: '太阳系唯一有厚大气的卫星：橙色氮大气、有机沙丘、甲烷湖',
        hasSurface: true,
        facts: [
          ['半径', '2,575 km'],
          ['轨道周期', '15.9 天'],
          ['地表温度', '−179 °C'],
          ['地表气压', '约 1.47 巴'],
          ['大气', '95% 氮 · 5% 甲烷'],
          ['地表', '水冰基岩 + 有机沙丘'],
        ],
        surfaceMarks: [
          { anchor: 'haze', label: '大气', value: '95% 氮 · 5% 甲烷' },
          { anchor: 'dune', label: '有机沙丘', value: '托林颗粒 · 不是硅酸盐' },
          { anchor: 'lake', label: '甲烷湖', value: '液态甲烷 / 乙烷' },
          { anchor: 'temp', label: '地表温度', value: '−179 °C' },
          { anchor: 'ground', label: '水冰地表', value: '脚下是冰，不是岩石' },
        ],
      },
      {
        id: 'enceladus',
        name: '土卫二',
        en: 'ENCELADUS',
        radius: '252 km',
        period: '1.37 天',
        one: '南极裂缝喷出水汽与冰粒，喂出了土星的 E 环',
        hasSurface: false,
        facts: [
          ['半径', '252 km'],
          ['轨道周期', '1.37 天'],
          ['反照率', '接近 1（太阳系最亮）'],
          ['表面', '纯水冰'],
          ['已知', '南极冰喷泉'],
        ],
      },
      {
        id: 'mimas',
        name: '土卫一',
        en: 'MIMAS',
        radius: '198 km',
        period: '0.94 天',
        one: '赫歇尔陨石坑占了它直径的三分之一，看上去像"死星"',
        hasSurface: false,
        facts: [
          ['半径', '约 198 km'],
          ['轨道周期', '0.94 天'],
          ['标志', '赫歇尔坑（约 130 km）'],
          ['表面', '水冰，布满撞击坑'],
        ],
      },
      {
        id: 'iapetus',
        name: '土卫八',
        en: 'IAPETUS',
        radius: '735 km',
        period: '79.3 天',
        one: '两个半球一黑一白，赤道上还有一道 13 km 高的山脊',
        hasSurface: false,
        facts: [
          ['半径', '约 735 km'],
          ['轨道周期', '79.3 天'],
          ['反照率', '0.05 / 0.5（两半球差 10 倍）'],
          ['标志', '赤道山脊'],
        ],
      },
    ],
  },
};

export const PLANET_LIST = Object.values(PLANETS).sort((a, b) => a.order - b.order);

export function getPlanet(id) {
  return PLANETS[id] ?? null;
}
