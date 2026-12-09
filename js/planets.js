/* ============================================================
   行星资料（知识卡的内容源）

   数据全部来自 NASA NSSDCA 行星事实表，2025-03 版：
     土星参数   https://nssdc.gsfc.nasa.gov/planetary/factsheet/saturnfact.html
     土星光环   https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html

   以后加八大行星时，只要往 PLANETS 里补条目，知识卡会按 order 自动显示编号。
   注意：卡片只放"浅显的三到五条"，不堆参数；数值必须能在上面两张表里查到。
   ============================================================ */

export const PLANETS = {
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
  },
};

export const PLANET_LIST = Object.values(PLANETS).sort((a, b) => a.order - b.order);

export function getPlanet(id) {
  return PLANETS[id] ?? null;
}
