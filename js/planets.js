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
        compare: 'size',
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
      {
        label: '平均密度',
        value: '5,427',
        unit: 'kg/m³',
        note: '太阳系密度第二高，仅次于地球——因为它有一个占体积一半以上的铁核',
        compare: 'density',
      },
      {
        label: '表面重力',
        value: '3.70',
        unit: 'm/s²',
        note: '只有地球的 38%：60 公斤的人站上去约 23 公斤',
      },
    ],
    ground: {
      title: '水星 · 地表',
      en: 'MERCURIAN SURFACE',
      lead: '这里几乎没有大气：白天能把铅熔化，夜里冷到液氮都凝住。',
      marks: [
        { anchor: 'sky', label: '天空', value: '纯黑 · 白天也看得见星', detail: ["水星几乎没有大气，阳光不会被散射，所以白天抬头也是黑天，太阳旁边就能看见星。", "没有大气保温，同一块地面白天到 427 °C、夜里跌到 −173 °C。"] },
        { anchor: 'haze', label: '日光', value: '太阳大 2.6 倍 · 亮 6.7 倍', detail: ["水星离太阳 0.39 AU，太阳视直径是地球看到的 2.6 倍，能流约 6.7 倍（9,083 W/m²）。", "没有大气削弱，直射光足以把铅熔化。"] },
        { anchor: 'ground', label: '地表', value: '−173 ~ 427 °C', detail: ["自转 58.6 天、公转 88 天：一个太阳日约 176 个地球日，白天和黑夜各约 88 天。", "昼夜温差接近 600 °C，是太阳系里最极端的之一。"] },
        { anchor: 'far', label: '远处', value: '卡路里盆地 · 直径 1,550 km', detail: ["卡路里盆地直径约 1,550 km，是水星最大的撞击构造之一。", "这次撞击还在对面震出\"怪异地形\"，说明它的岩石圈很薄。"] },
      ],
    },

    source: 'NASA NSSDCA',
    sourceDate: '2024-10',
  },

  venus: {
    id: 'venus',
    order: 2,
    ordinal: '第二颗',
    name: '金星',
    en: 'VENUS',
    kind: '类地行星',
    distance: '距太阳 1.08 亿公里',
    facts: [
      {
        label: '赤道直径',
        value: '12,104',
        unit: 'km',
        note: '只比地球小 660 km，却被 92 个大气压压着',
        compare: 'size',
      },
      {
        label: '自转周期',
        value: '243',
        unit: '天',
        note: '倒着转，而且一天比一年还长（一年 225 天）',
      },
      {
        label: '表面温度',
        value: '464',
        unit: '°C',
        note: '温室效应把它烤成太阳系最热的行星，比水星还热',
      },
      {
        label: '表面气压',
        value: '92',
        unit: 'bar',
        note: '相当于地球海面下 900 米的压力',
      },
      {
        label: '已确认卫星',
        value: '0',
        unit: '颗',
        note: '和水星一样没有卫星，太阳系里只有这两颗',
      },
      {
        label: '平均密度',
        value: '5,243',
        unit: 'kg/m³',
        note: '和地球几乎一样密，说明内部同样是岩石包着铁核',
        compare: 'density',
      },
      {
        label: '表面重力',
        value: '8.87',
        unit: 'm/s²',
        note: '接近地球的 90%，但 92 个大气压才是真正要命的',
      },
    ],
    // 金星没有卫星（太阳系里只有水星和金星如此）
    moons: [],
    cloudTop: {
      title: '金星 · 云顶',
      en: 'CLOUD TOPS',
      lead: '云顶是最像地球的一层：气压和温度都接近地面，但云是硫酸做的。',
      marks: [
        { anchor: 'sky', label: '天空', value: '橙黄 · 看不见太阳', detail: ["硫酸云把阳光散射成均匀的橙黄色，看不到太阳圆面，也没有清楚的昼夜。", "云顶在 60 km 高处，气压和温度反而接近地球海平面。"] },
        { anchor: 'band', label: '云层', value: '硫酸云滴 · 96.5% 二氧化碳', detail: ["大气 96.5% 是二氧化碳，云由硫酸液滴组成。", "这是\"温室失控\"的教科书案例：反射掉大部分阳光，地表仍有 464 °C。"] },
        { anchor: 'sun', label: '高空风', value: '约 100 m/s · 4 天绕一圈', detail: ["云顶的风 4 天绕金星一圈，这叫\"超级自转\"，比行星本身自转（243 天）快几十倍。", "驱动机制至今没有完全解释清楚。"] },
        { anchor: 'low', label: '下方', value: '464 °C · 92 巴', detail: ["往下 50 km，压强涨到 92 个大气压、温度 464 °C，探测器在表面最多坚持两小时。", "金星 7 号 1970 年软着陆，是第一个从金星表面传回数据的探测器。"] },
      ],
    },

    cloudBelow: {
      title: '金星 · 云下',
      en: 'UNDER THE CLOUDS',
      lead: '穿下去就没有任何像地球的地方了：92 个大气压、464 摄氏度。',
      marks: [
        { anchor: 'ceiling', label: '头顶', value: '硫酸云底 · 橙光', detail: ["云层底部约 48–50 km，硫酸云在这里蒸发，往下是一层高温高压的\"空气\"。", "光被反复散射，整个天空是橙色的，几乎没有地平线。"] },
        { anchor: 'deep', label: '下方', value: '92 巴 · 464 °C', detail: ["相当于地球海面下 900 米的压力，温度足以熔化铅。", "比离太阳更近的水星还热，全靠二氧化碳的温室效应。"] },
        { anchor: 'flash', label: '风', value: '近地面不到 1 m/s', detail: ["和云顶的 100 m/s 相反，近地面风速不到 1 m/s，稠密的大气像糖浆。", "风虽慢，但大气密度是地球的 50 倍，推力的绝对值并不小。"] },
        { anchor: 'far', label: '地表', value: '约 90% 是火山岩平原', detail: ["雷达测绘显示地表以玄武岩平原为主，已辨认出上千座火山，其中数百座可能仍活跃。", "没有液态水，岩石不风化，地貌主要靠火山和构造运动改写。"] },
      ],
    },

    source: 'NASA NSSDCA',
    sourceDate: '2024-10',
  },

  earth: {
    id: 'earth',
    order: 3,
    ordinal: '第三颗',
    name: '地球',
    en: 'EARTH',
    kind: '类地行星',
    distance: '距太阳 1.50 亿公里',
    facts: [
      {
        label: '赤道直径',
        value: '12,756',
        unit: 'km',
        note: '类地行星里最大的一颗',
      },
      {
        label: '公转周期',
        value: '365.2',
        unit: '天',
        note: '一天 23.9 小时，一年多出那 0.2 天靠闰年补上',
      },
      {
        label: '平均温度',
        value: '15',
        unit: '°C',
        note: '正好让水以液态存在——这是生命的前提',
      },
      {
        label: '大气',
        value: '78% N₂ / 21% O₂',
        unit: '',
        note: '氧气是生命造出来的，原始大气里几乎没有',
      },
      {
        label: '卫星',
        value: '1',
        unit: '颗',
        note: '月球直径 3,475 km，是相对母星最大的卫星',
      },
      {
        label: '平均密度',
        value: '5,514',
        unit: 'kg/m³',
        note: '太阳系密度最大的行星：岩石地幔包着铁核',
        compare: 'density',
      },
      {
        label: '表面重力',
        value: '9.81',
        unit: 'm/s²',
        note: '1 g 的定义就来自这里；跳起来能离地多久全靠它',
      },
    ],
    moons: [
      {
        id: 'moon',
        name: '月球',
        en: 'MOON',
        radius: '1,737 km',
        period: '27.3 天',
        one: '太阳系里相对母星最大的卫星：它把地球的自转轴稳住了，潮汐也由它带动',
        hasSurface: true,
        facts: [
          ['半径', '1,737 km'],
          ['直径', '3,475 km（地球的 0.27 倍）'],
          ['轨道周期', '27.3 天'],
          ['距地球', '38.4 万 km'],
          ['表面重力', '1.62 m/s²（地球的 1/6）'],
          ['昼夜温差', '−173 ~ 127 °C'],
          ['没有大气', '所以白天也能看见星'],
          ['潮汐锁定', '自转 = 公转，永远同一面朝地球'],
          ['月海', '玄武岩平原，正面约 31%'],
          ['人类登陆', '1969–1972 年，12 人'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '地球', value: '挂在月球的天空里，角直径约 1.9°' },
          { anchor: 'haze', label: '撞击坑', value: '没有大气，四十亿年的坑都留着' },
          { anchor: 'ground', label: '月壤', value: '细到扎人的玻璃质颗粒' },
          { anchor: 'far', label: '昼夜温差', value: '−173 ~ 127 °C' },
        ],
      },
    ],
    ground: {
      title: '地球 · 地表',
      en: 'EARTH SURFACE',
      lead: '太阳系里唯一表面有液态水海洋的行星，也是唯一有生命的地方。',
      marks: [
        { anchor: 'sky', label: '天空', value: '蓝色 · 瑞利散射', detail: ["氮气、氧气分子把短波蓝光散射得更强，所以天是蓝的、日落是红的。", "换一颗没有大气的星球（比如月球），白天抬头就是黑的。"] },
        { anchor: 'haze', label: '大气', value: '78% 氮 · 21% 氧', detail: ["氮 78%、氧 21%，剩下 1% 是氩、二氧化碳和水汽。", "氧气是光合作用攒出来的：24 亿年前的\"大氧化事件\"改写了整颗星球。"] },
        { anchor: 'ground', label: '地表', value: '平均 15 °C · 液态水', detail: ["全球平均 15 °C，刚好让水以液态存在——目前已知唯一做到这一点的行星。", "液态水、磁场、板块运动同时在场，才有能住人的表面。"] },
        { anchor: 'far', label: '远处', value: '海洋覆盖 71%', detail: ["71% 的表面是海，平均深度 3.7 km，陆地只占 29%。", "从太空看地球是蓝的，原因就在这里。"] },
      ],
    },

    cloudTop: {
      title: '地球 · 云顶',
      en: 'CLOUD TOPS',
      lead: '云是水汽凝结成的：从太空看，云层大约遮住地表的三分之二。',
      marks: [
        { anchor: 'sky', label: '天空', value: '蓝 · 有卷云和积云', detail: ["云顶的天空比地面更深蓝，少了气溶胶的散射；卷云在 8–12 km 高空飘。", "云的形状记录着当时的上升气流，是\"看得见的天气\"。"] },
        { anchor: 'band', label: '云层', value: '水汽凝结 · 覆盖约 67%', detail: ["任一时刻约 2/3 的地表被云盖住，云的多少直接改变地球的反照率。", "云顶反射阳光，也像被子一样留住地面热量，两个方向都在起作用。"] },
        { anchor: 'sun', label: '光', value: '太阳光穿过大气被散开', detail: ["阳光被大气分子散射，天空因此发亮；云层再把一部分反射回太空。", "厚云能反射掉 70–90% 的入射光，这就是阴天凉快的原因。"] },
        { anchor: 'low', label: '下方', value: '地表 15 °C · 71% 是海', detail: ["从 10 km 高的云顶往下看，海洋占七成，陆地被云影切成碎片。", "云和地表之间这 10 km 空气，正是所有天气发生的地方。"] },
      ],
    },

    source: 'NASA NSSDCA',
    sourceDate: '2024-10',
  },

  mars: {
    id: 'mars',
    order: 4,
    ordinal: '第四颗',
    name: '火星',
    en: 'MARS',
    kind: '类地行星',
    distance: '距太阳 2.28 亿公里',
    facts: [
      {
        label: '赤道直径',
        value: '6,792',
        unit: 'km',
        note: '差不多是地球的一半',
        compare: 'size',
      },
      {
        label: '自转周期',
        value: '24.6',
        unit: '小时',
        note: '一天和地球几乎一样长，只是公转要 687 天',
      },
      {
        label: '平均温度',
        value: '−65',
        unit: '°C',
        note: '大气只有地球的 1%，留不住热量',
      },
      {
        label: '最高峰',
        value: '21.9',
        unit: 'km',
        note: '奥林匹斯山，太阳系最高的火山，比珠峰高一倍多',
      },
      {
        label: '卫星',
        value: '2',
        unit: '颗',
        note: '火卫一、火卫二，都是被捕获的小天体',
      },
      {
        label: '平均密度',
        value: '3,933',
        unit: 'kg/m³',
        note: '比地球轻三成，铁核也更小',
        compare: 'density',
      },
      {
        label: '表面重力',
        value: '3.71',
        unit: 'm/s²',
        note: '地球的 38%——火星车能跳很高，就是这个原因',
      },
    ],
    moons: [
      {
        id: 'phobos',
        name: '火卫一',
        en: 'PHOBOS',
        radius: '11 km',
        period: '7.66 小时',
        one: '离火星表面只有 6,000 km，比任何卫星都近，正被潮汐一点点拉下来',
        hasSurface: true,
        facts: [
          ['平均半径', '11 km'],
          ['轨道周期', '7.66 小时'],
          ['距火星', '约 6,000 km'],
          ['命运', '几千万年后会撞上或碎成环'],
        ],
        /* 火卫一地表：火星占掉大半个天空，地平线只有 6,000 km 远。
           锚点用 js/ground.js 的 sky / haze / ground / far 四个位置。 */
        surfaceMarks: [
          { anchor: 'sky', label: '火星', value: '视直径约 42°，占掉大半个天空' },
          { anchor: 'haze', label: '地平线', value: '离火星表面只有约 6,000 km' },
          { anchor: 'ground', label: '斯蒂克尼坑', value: '直径约 9 km，接近卫星本身大小' },
          { anchor: 'far', label: '轨道', value: '7.66 小时一圈 · 从西边升起', compare: 'orbit', tag: '看轨道' },
        ],
        /* 轨道演示的原始数字：周期与半径都来自 NASA NSSDCA 卫星事实表 / 火星事实表。
           倍数与"一天两次"在 buildOrbitPanel 里算，别写死。 */
        orbit: {
          marsDayH: 24.62,
          phobosPeriodH: 7.66,
          marsRadiusKm: 3390,
          orbitRadiusKm: 9376,
          note: '火卫一的轨道低于火星同步高度，所以比火星自转还快：从西边升起、东边落下。它正以约 1.8 cm/年的速度靠近火星，几千万年后会撞上或碎成环。',
        },
      },
      {
        id: 'deimos',
        name: '火卫二',
        en: 'DEIMOS',
        radius: '6.2 km',
        period: '1.26 天',
        one: '火星的另一颗小卫星，表面被细尘盖住，看起来比火卫一光滑',
        hasSurface: true,
        facts: [
          ['平均半径', '6.2 km'],
          ['轨道周期', '1.26 天'],
          ['距火星', '约 23,500 km'],
          ['表面', '一层细尘，起伏很小'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '火星', value: '视直径约 16°，比火卫一小一圈' },
          { anchor: 'haze', label: '地平线', value: '离火星中心约 23,500 km' },
          { anchor: 'ground', label: '细尘地表', value: '被尘埃覆盖，几乎没有起伏' },
          { anchor: 'far', label: '逃逸速度', value: '5.6 m/s · 用力一跳就离开' },
        ],
      },
    ],
    /* 火星地表（第 3 级）的 4 条标注。锚点是 js/ground.js 里摆好的四个位置：
       sky 天顶 / haze 左地平线 / ground 近处地面 / far 远处地标。
       数据：NASA NSSDCA 火星事实表 + Mars Fact Sheet（大气、气压、温度）。 */
    ground: {
      title: '火星 · 地表',
      en: 'MARTIAN SURFACE',
      lead: '脚下是含氧化铁的沙尘，天是黄褐色的——不是滤镜，是尘埃在散射阳光。',
      marks: [
        { anchor: 'sky', label: '天空', value: '黄褐色 · 日落偏蓝', detail: ["火星大气里悬浮的尘埃把光散射成黄褐色；日落时尘埃挡掉红光，太阳附近反而偏蓝。", "大气只有 6 毫巴，是地球的 0.6%。"] },
        { anchor: 'haze', label: '大气', value: '95.3% 二氧化碳 · 6 毫巴', detail: ["95.3% 是二氧化碳，压强只有 6 毫巴，液态水会立刻沸腾蒸发。", "但风足以卷起全球性沙尘暴，一刮就是几个月。"] },
        { anchor: 'ground', label: '地表', value: '平均 −65 °C · 高氯酸盐土壤', detail: ["土壤含高氯酸盐，对微生物有毒，也把水锁在盐里。", "平均 −65 °C：赤道正午能到 20 °C，夜里又跌到 −70 °C。"] },
        { anchor: 'far', label: '远处', value: '奥林帕斯山 21.9 km（太阳系最高）', detail: ["奥林帕斯山高 21.9 km，是珠峰的 2.4 倍，底座有整个法国那么大。", "火星重力小、又没有板块运动，火山才能一直长高。"] },
      ],
    },
    source: 'NASA NSSDCA',
    sourceDate: '2024-10',
  },

  jupiter: {
    id: 'jupiter',
    order: 5,
    ordinal: '第五颗',
    name: '木星',
    en: 'JUPITER',
    kind: '气态巨行星',
    distance: '距太阳 7.79 亿公里',
    facts: [
      {
        label: '赤道直径',
        value: '142,984',
        unit: 'km',
        note: '能装下 1,300 多个地球',
        compare: 'size',
      },
      {
        label: '自转周期',
        value: '9.9',
        unit: '小时',
        note: '太阳系转得最快的行星，一天不到 10 小时',
      },
      {
        label: '公转周期',
        value: '11.9',
        unit: '年',
        note: '地球过 12 个生日，它才绕太阳一圈',
      },
      {
        label: '大红斑',
        value: '约 1.6 万',
        unit: 'km',
        note: '一场刮了几百年的风暴，比整个地球还宽',
      },
      {
        label: '已确认卫星',
        value: '95',
        unit: '颗',
        note: '四颗伽利略卫星 1610 年就被伽利略看到了',
      },
      {
        label: '平均密度',
        value: '1,326',
        unit: 'kg/m³',
        note: '只比水重 0.3 倍：它是流体，没有可以站立的硬表面',
        compare: 'density',
      },
      {
        label: '表面重力',
        value: '25.92',
        unit: 'm/s²',
        note: '赤道 23.1、极区 27.0；60 公斤的人到那里约 155 公斤',
      },
    ],
    moons: [
      {
        id: 'io',
        name: '木卫一',
        en: 'IO',
        radius: '1,822 km',
        period: '1.77 天',
        one: '四百多座活火山，被木星的潮汐揉得太阳系最活跃的地方',
        hasSurface: true,
        facts: [
          ['半径', '1,822 km'],
          ['轨道周期', '1.77 天'],
          ['火山', '400 多座，喷发高度可达 300 km'],
          ['表面', '硫与二氧化硫霜，黄橙相间'],
          ['潮汐加热', '木星+木卫二木卫三的共振'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '木星', value: '天空里的视直径约 19°，太阳系最震撼的天空' },
          { anchor: 'haze', label: '火山口', value: '硫磺喷发，落回来的是霜' },
          { anchor: 'ground', label: '硫磺平原', value: '黄橙斑块不是土，是硫和二氧化硫' },
          { anchor: 'far', label: '地表温度', value: '−143 °C，火山口附近上千度' },
        ],
      },
      {
        id: 'europa',
        name: '木卫二',
        en: 'EUROPA',
        radius: '1,561 km',
        period: '3.55 天',
        one: '冰壳上全是裂纹，下面是一层比地球所有海水还多的液态水',
        hasSurface: true,
        facts: [
          ['半径', '1,561 km'],
          ['轨道周期', '3.55 天'],
          ['冰壳厚度', '约 15–25 km'],
          ['下方海洋', '约 60–150 km 深'],
          ['表面温度', '约 −160 °C'],
          ['表面', '水冰，几乎没起伏'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '木星', value: '挂在冰原上空，视直径约 16°' },
          { anchor: 'haze', label: '冰裂纹', value: '潮汐揉出来的线，一条能绕半个球' },
          { anchor: 'ground', label: '冰壳', value: '最年轻的地方只有几百万年' },
          { anchor: 'far', label: '地表温度', value: '约 −160 °C' },
        ],
      },
      {
        id: 'ganymede',
        name: '木卫三',
        en: 'GANYMEDE',
        radius: '2,634 km',
        period: '7.15 天',
        one: '太阳系最大的卫星，比水星还大，也是唯一有自己磁场的卫星',
        hasSurface: true,
        facts: [
          ['半径', '2,634 km'],
          ['轨道周期', '7.15 天'],
          ['特点', '比水星大，唯一有磁场的卫星'],
          ['表面', '老坑地 + 年轻的沟槽地'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '木星', value: '视直径约 8°（示意放大）' },
          { anchor: 'haze', label: '地平线', value: '冰岩平原一直铺到天边' },
          { anchor: 'ground', label: '沟槽地', value: '年轻地壳被拉开后留下的平行沟' },
          { anchor: 'far', label: '磁场', value: '唯一有自己磁场的卫星' },
        ],
      },
      {
        id: 'callisto',
        name: '木卫四',
        en: 'CALLISTO',
        radius: '2,410 km',
        period: '16.7 天',
        one: '太阳系撞击坑最密的天体之一，表面四十亿年几乎没变过',
        hasSurface: true,
        facts: [
          ['半径', '2,410 km'],
          ['轨道周期', '16.7 天'],
          ['表面', '撞击坑饱和，几乎没有地质活动'],
          ['意义', '太阳系里最"原始"的表面之一'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '木星', value: '视直径约 4°（示意放大）' },
          { anchor: 'haze', label: '地平线', value: '撞击坑一直排到天边' },
          { anchor: 'ground', label: '老坑地', value: '四十亿年几乎没变过的原始表面' },
          { anchor: 'far', label: '撞击坑', value: '太阳系撞击坑最密的地方之一' },
        ],
      },
    ],
    cloudTop: {
      title: '木星 · 云顶',
      en: 'CLOUD TOPS',
      lead: '你脚下没有地面：云带是氨冰晶，风一直沿东西方向吹。',
      marks: [
        { anchor: 'sky', label: '天空', value: '米黄 · 氨冰晶反射', detail: ["云顶主要由氨冰晶组成，所以是米黄色；不同高度的云叠出棕、白、橙的条带。", "这里没有固体表面，\"云顶\"指的是 1 巴等压面。"] },
        { anchor: 'band', label: '云带', value: '风速约 150 m/s · 东西向', detail: ["东西向的急流把云拉成条带，相邻条带风向相反，形成强烈的剪切。", "条带颜色不同，说明它们来自不同深度、成分也不一样。"] },
        { anchor: 'sun', label: '温度', value: '1 巴处 −108 °C', detail: ["1 巴处约 −108 °C，比地球冷得多，却比\"理论温度\"高。", "木星辐射出的热量约是它从太阳收到的 1.7 倍，内部还在放热。"] },
        { anchor: 'low', label: '大红斑', value: '约 1.6 万 km 宽', detail: ["大红斑是一场反气旋风暴，宽约 1.6 万公里，比整个地球还大。", "它至少存在了 190 年，近几十年一直在缩小。"] },
      ],
    },

    cloudBelow: {
      title: '木星 · 云下',
      en: 'UNDER THE CLOUDS',
      lead: '往下不是岩石，是越来越密的氢；到深处，氢被压成能导电的金属。',
      marks: [
        { anchor: 'ceiling', label: '头顶', value: '氨冰云底', detail: ["穿到云底，头顶是褐色的氨冰云，光从上面透下来是暗淡的棕橙。", "这里氨冰、硫化氢铵和水滴混在一起，湍流最剧烈。"] },
        { anchor: 'deep', label: '深处', value: '氢逐渐变成金属氢', detail: ["往下压力超过 100 万巴，氢变成能导电的\"金属氢\"。", "这一层的流动产生了木星最强的磁场。"] },
        { anchor: 'flash', label: '闪电', value: '旅行者 / 伽利略记录到', detail: ["旅行者 1 号 1979 年首次记录到木星闪电，伽利略号后来拍到闪电照亮云层的照片。", "放电能量比地球强得多，说明这里的对流非常剧烈。"] },
        { anchor: 'far', label: '底部', value: '压力超过 1,000 巴', detail: ["1,000 巴已经是很深的地方，再往下没有\"底\"，只有越来越稠密的流体。", "1995 年伽利略投下的探测器在这里传回 57 分钟数据，就被压毁了。"] },
      ],
    },

    /* 深处剖面标注（锚点在 js/deep.js） */
    deep: {
      title: '木星 · 深处',
      en: 'JUPITER INTERIOR',
      lead: '太阳系最大的行星，内部压力能把氢压成金属。',
      marks: [
        { anchor: 'top', label: '云顶', value: '1 巴处 −108 °C', detail: ["云顶是 1 巴等压面，−108 °C；再往下 100 km，温度升到上千度。", "没有明确的地面，只有连续过渡的流体。"] },
        { anchor: 'mid', label: '氢层', value: '89.8% 氢 · 10.2% 氦', detail: ["大气约 89.8% 氢、10.2% 氦，和太阳的成分很接近。", "越往深处密度越大，但不存在一个明确的\"液面\"。"] },
        { anchor: 'low', label: '金属氢', value: '半径的 0.8 以内', detail: ["在约 0.8 个木星半径以内，氢被压成导电的金属态。", "这一层对流是木星磁场的发电机。"] },
        { anchor: 'core', label: '核心', value: '约 10–25 个地球质量（模型估算）', detail: ["核心质量估计 10–25 个地球质量，可能是被压碎的岩石和冰。", "朱诺号的引力场测量更支持\"弥散核心\"，而不是一个硬球。"] },
      ],
    },

    source: 'NASA NSSDCA',
    sourceDate: '2024-10',
  },

  uranus: {
    id: 'uranus',
    order: 7,
    ordinal: '第七颗',
    name: '天王星',
    en: 'URANUS',
    kind: '冰巨星',
    distance: '距太阳 28.7 亿公里',
    facts: [
      {
        label: '赤道直径',
        value: '51,118',
        unit: 'km',
        note: '四颗巨行星里最小的一颗',
        compare: 'size',
      },
      {
        label: '自转轴倾角',
        value: '97.8',
        unit: '°',
        note: '几乎是躺着绕太阳转，一个极区会连续 42 年白天',
      },
      {
        label: '公转周期',
        value: '83.7',
        unit: '年',
        note: '1781 年被发现，到现在才绕了两圈多',
      },
      {
        label: '平均温度',
        value: '−195',
        unit: '°C',
        note: '太阳系里测到过的最低大气温度',
      },
      {
        label: '已确认卫星',
        value: '28',
        unit: '颗',
        note: '名字都取自莎士比亚和蒲柏的作品',
      },
      {
        label: '平均密度',
        value: '1,270',
        unit: 'kg/m³',
        note: '冰巨星：水、氨、甲烷的“冰”占了大半质量',
        compare: 'density',
      },
      {
        label: '表面重力',
        value: '8.87',
        unit: 'm/s²',
        note: '和金星几乎一样；但它整颗星是“躺着”转的',
      },
    ],
    moons: [
      {
        id: 'titania',
        name: '天卫三',
        en: 'TITANIA',
        radius: '788 km',
        period: '8.71 天',
        one: '天王星最大的卫星，表面有一道道巨大的断层崖',
        hasSurface: true,
        facts: [
          ['半径', '788 km'],
          ['轨道周期', '8.71 天'],
          ['表面', '冰与岩石，断层崖绵延上千公里'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '天王星', value: '视直径约 6.5°（示意放大）' },
          { anchor: 'haze', label: '地平线', value: '冰岩断层崖延伸到天边' },
          { anchor: 'ground', label: '断层崖', value: '绵延上千公里，高数公里' },
          { anchor: 'far', label: '温度', value: '约 −203 °C' },
        ],
      },
      {
        id: 'miranda',
        name: '天卫五',
        en: 'MIRANDA',
        radius: '236 km',
        period: '1.41 天',
        one: '那张"拼起来"的脸：20 km 高的悬崖，太阳系最高的已知陡壁',
        hasSurface: true,
        facts: [
          ['半径', '236 km'],
          ['轨道周期', '1.41 天'],
          ['标志', '维罗纳断崖，高约 20 km'],
          ['表面', '几种完全不同的地形拼在一起'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '天王星', value: '视直径约 18°（示意放大）' },
          { anchor: 'haze', label: '地平线', value: '几种完全不同的地形拼在一起' },
          { anchor: 'ground', label: '维罗纳断崖', value: '高约 20 km，太阳系最高的已知陡壁' },
          { anchor: 'far', label: '温度', value: '约 −187 °C' },
        ],
      },
      {
        id: 'ariel',
        name: '天卫一',
        en: 'ARIEL',
        radius: '579 km',
        period: '2.52 天',
        one: '天王星卫星里最亮的一颗，表面有大量流冰留下的沟槽',
        hasSurface: true,
        facts: [
          ['半径', '579 km'],
          ['轨道周期', '2.52 天'],
          ['表面', '最年轻、最亮，沟槽密布'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '天王星', value: '视直径约 15°（示意放大）' },
          { anchor: 'haze', label: '地平线', value: '天王星卫星里最亮的冰面' },
          { anchor: 'ground', label: '沟槽冰面', value: '流冰留下的沟槽密布' },
          { anchor: 'far', label: '温度', value: '约 −213 °C' },
        ],
      },
      {
        id: 'oberon',
        name: '天卫四',
        en: 'OBERON',
        radius: '761 km',
        period: '13.5 天',
        one: '天王星最外侧的大卫星，坑底有暗色物质',
        hasSurface: true,
        facts: [
          ['半径', '761 km'],
          ['轨道周期', '13.5 天'],
          ['表面', '老坑地，坑底有暗色沉积'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '天王星', value: '视直径约 5°（示意放大）' },
          { anchor: 'haze', label: '地平线', value: '老坑地一直铺到天边' },
          { anchor: 'ground', label: '坑底暗色沉积', value: '坑底有暗色物质' },
          { anchor: 'far', label: '温度', value: '约 −203 °C' },
        ],
      },
    ],
    cloudTop: {
      title: '天王星 · 云顶',
      en: 'CLOUD TOPS',
      lead: '淡淡的青色来自甲烷：它吸收红光，把剩下的蓝绿反回来。',
      marks: [
        { anchor: 'sky', label: '天空', value: '淡青 · 甲烷吸红光', detail: ["甲烷吸收红光，剩下的蓝绿光被散射，所以整颗星是淡青色。", "它比海王星浅，因为大气里悬浮着更多雾霾。"] },
        { anchor: 'band', label: '云带', value: '几乎没有特征的霾层', detail: ["1986 年旅行者 2 号只看到一片平滑的蓝，几乎找不到云带。", "哈勃后来拍到一些亮斑，说明季节变化确实在起作用。"] },
        { anchor: 'sun', label: '温度', value: '1 巴处 −197 °C', detail: ["1 巴处约 −197 °C，天王星大气是太阳系里测得最冷的（最低到 −224 °C）。", "它比海王星离太阳更近却更冷，多出来的热量不知去哪了。"] },
        { anchor: 'low', label: '自转', value: '倾角 97.8° · 躺着转', detail: ["自转轴几乎躺平，一个极地会连续 42 年白天、42 年黑夜。", "这种倾角很可能来自早期一次巨大撞击。"] },
      ],
    },

    cloudBelow: {
      title: '天王星 · 云下',
      en: 'UNDER THE CLOUDS',
      lead: '冰巨星的意思不是全是冰：水、氨、甲烷的高温高压流体占了大半。',
      marks: [
        { anchor: 'ceiling', label: '头顶', value: '甲烷冰晶云底', detail: ["云底是甲烷冰晶，往下很快就进入\"热气腾腾\"的冰幔。", "天王星云层很薄，穿过去几乎没有阻力感。"] },
        { anchor: 'deep', label: '深处', value: '水、氨、甲烷的冰幔', detail: ["地幔是水、氨、甲烷在高温高压下的流体，既不是冰，也不是普通液体。", "这种超临界流体能导电，可能产生它的磁场。"] },
        { anchor: 'flash', label: '闪电', value: '至今没有直接观测到', detail: ["旅行者 2 号没看到闪电，地面望远镜也没有确证。", "但射电观测有可疑的放电信号，可能被深层大气挡住了。"] },
        { anchor: 'far', label: '底部', value: '没有固体表面', detail: ["没有固体表面，往下只有越来越稠密的流体。", "所谓\"表面\"只是 1 巴等压面，是气压刻度，不是地面。"] },
      ],
    },

    /* 深处剖面标注（锚点在 js/deep.js） */
    deep: {
      title: '天王星 · 深处',
      en: 'URANUS INTERIOR',
      lead: '冰巨星：水、氨、甲烷在高温高压下是流体，不是冰块。',
      marks: [
        { anchor: 'top', label: '云顶', value: '甲烷霾 · 1 巴处 −197 °C', detail: ["云顶的\"云\"主要是甲烷霾，1 巴处约 −197 °C。", "再往下温度迅速升高，几百公里后就没有\"云\"这个概念了。"] },
        { anchor: 'mid', label: '冰幔', value: '水 / 氨 / 甲烷流体', detail: ["冰幔由水、氨、甲烷组成，压强把它们挤成超临界流体。", "它占整颗星的大部分体积，也是天王星密度偏低的原因。"] },
        { anchor: 'low', label: '深处', value: '压力升高，分子被拆开', detail: ["越深压强越大，水分子、甲烷分子会被拆开、重组。", "这里可能出现\"钻石雨\"：碳被压成金刚石往下沉。"] },
        { anchor: 'core', label: '核心', value: '岩石核心 · 不到 1 个地球质量', detail: ["核心是岩石和冰的混合物，质量不到 1 个地球。", "相比木星、土星，它的核心占整颗星的比例大得多。"] },
      ],
    },

    source: 'NASA NSSDCA',
    sourceDate: '2024-10',
  },

  neptune: {
    id: 'neptune',
    order: 8,
    ordinal: '第八颗',
    name: '海王星',
    en: 'NEPTUNE',
    kind: '冰巨星',
    distance: '距太阳 45.2 亿公里',
    facts: [
      {
        label: '赤道直径',
        value: '49,528',
        unit: 'km',
        note: '比天王星略小，质量却重 18%',
        compare: 'size',
      },
      {
        label: '公转周期',
        value: '163.7',
        unit: '年',
        note: '1846 年发现，2011 年才走完第一圈',
      },
      {
        label: '最大风速',
        value: '2,100',
        unit: 'km/h',
        note: '太阳系最猛的风，比地球最强台风快 5 倍',
      },
      {
        label: '平均温度',
        value: '−200',
        unit: '°C',
        note: '1 巴处；离太阳最远，却没有天王星冷',
      },
      {
        label: '已确认卫星',
        value: '16',
        unit: '颗',
        note: '海卫一是逆行卫星，多半是捕获来的柯伊伯带天体',
      },
      {
        label: '平均密度',
        value: '1,638',
        unit: 'kg/m³',
        note: '比天王星更密，所以同样大小下更重',
        compare: 'density',
      },
      {
        label: '表面重力',
        value: '11.27',
        unit: 'm/s²',
        note: '地球的 1.15 倍，是巨行星里表面重力最接近地球的',
      },
    ],
    moons: [
      {
        id: 'triton',
        name: '海卫一',
        en: 'TRITON',
        radius: '1,353 km',
        period: '5.88 天（逆行）',
        one: '唯一一颗大型逆行卫星，−235 °C 还在喷氮气，多半是被捕获的柯伊伯带天体',
        hasSurface: true,
        facts: [
          ['半径', '1,353 km'],
          ['轨道周期', '5.88 天（逆行）'],
          ['地表温度', '约 −235 °C'],
          ['表面', '氮冰，有"哈密瓜皮"地形'],
          ['喷泉', '旅行者 2 号拍到氮气喷柱'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '海王星', value: '挂在天空里，视直径约 8°' },
          { anchor: 'haze', label: '氮冰', value: '−235 °C，表面还在缓慢翻新' },
          { anchor: 'ground', label: '氮气喷泉', value: '喷到 8 km 高，旅行者 2 号拍到' },
          { anchor: 'far', label: '逆行', value: '轨道方向和海王星自转相反' },
        ],
      },
      {
        id: 'proteus',
        name: '海卫八',
        en: 'PROTEUS',
        radius: '210 km',
        period: '1.12 天',
        one: '形状像个不规则的土豆，已经大到快被自己的引力揉圆了',
        hasSurface: true,
        facts: [
          ['平均半径', '210 km'],
          ['轨道周期', '1.12 天'],
          ['形状', '不规则，接近流体的极限'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '海王星', value: '视直径约 20°（示意放大）' },
          { anchor: 'haze', label: '地平线', value: '轮廓不规则，像个土豆' },
          { anchor: 'ground', label: '坑原', value: '接近流体极限的土豆状天体' },
          { anchor: 'far', label: '温度', value: '约 −220 °C' },
        ],
      },
      {
        id: 'nereid',
        name: '海卫二',
        en: 'NEREID',
        radius: '170 km',
        period: '360 天',
        one: '轨道偏心率 0.75，是太阳系里最"扁"的卫星轨道之一',
        hasSurface: true,
        facts: [
          ['平均半径', '170 km'],
          ['轨道周期', '360 天'],
          ['轨道偏心率', '0.75（极高）'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '海王星', value: '挂在天边，示意放大' },
          { anchor: 'haze', label: '地平线', value: '冰岩表面，几乎没有大气' },
          { anchor: 'ground', label: '地表', value: '细尘与冰，起伏很小' },
          { anchor: 'far', label: '轨道', value: '偏心率 0.75，太阳系最扁的卫星轨道之一' },
        ],
      },
    ],
    cloudTop: {
      title: '海王星 · 云顶',
      en: 'CLOUD TOPS',
      lead: '太阳系风速纪录保持者：云顶的风最快到 580 米每秒。',
      marks: [
        { anchor: 'sky', label: '天空', value: '深蓝 · 甲烷吸红光', detail: ["甲烷吸收红光，大气又比天王星透明，所以是更深的蓝。", "蓝色里还混着一种尚未确认的\"暗色物质\"。"] },
        { anchor: 'band', label: '云带', value: '最高 580 m/s · 太阳系最快', detail: ["风速最高约 580 m/s（2,100 km/h），是太阳系已知最快的风。", "风比行星自转还快，能量来自内部热源，不是阳光。"] },
        { anchor: 'sun', label: '温度', value: '1 巴处 −201 °C', detail: ["1 巴处约 −201 °C，比天王星略暖，说明它内部还在放热。", "它离太阳 30 AU，阳光强度只有地球的 1/900。"] },
        { anchor: 'low', label: '风暴', value: '大暗斑 · 1989 年拍到', detail: ["旅行者 2 号 1989 年拍到\"大暗斑\"，几年后哈勃再看已经消失。", "这类风暴寿命只有几年，不像木星大红斑那样持久。"] },
      ],
    },

    cloudBelow: {
      title: '海王星 · 云下',
      en: 'UNDER THE CLOUDS',
      lead: '它离太阳最远，却比天王星热：内部有热源，辐射出去的能量比收到的多。',
      marks: [
        { anchor: 'ceiling', label: '头顶', value: '甲烷冰云底', detail: ["甲烷冰云下面是更稠密的氢氦大气，光几乎透不进来。", "这里的\"空气\"密度已经接近地球海水的量级。"] },
        { anchor: 'deep', label: '深处', value: '内部热源 · 辐射是吸收的 2.6 倍', detail: ["海王星辐射出的能量约是它从太阳吸收的 2.6 倍。", "这股内部热流正是风速能到 580 m/s 的能量来源。"] },
        { anchor: 'flash', label: '风', value: '高纬度 400 m/s 以上', detail: ["高纬度地区风速常年在 400 m/s 以上，方向随纬度改变。", "和木星一样，风的方向由深层流体和自转共同决定。"] },
        { anchor: 'far', label: '底部', value: '没有固体表面', detail: ["没有固体表面，往下只有越来越稠密的流体。", "\"表面\"是 1 巴等压面，一个气压刻度而已。"] },
      ],
    },

    /* 深处剖面标注（锚点在 js/deep.js） */
    deep: {
      title: '海王星 · 深处',
      en: 'NEPTUNE INTERIOR',
      lead: '它自己发热：辐射出去的能量约为吸收太阳能的 2.6 倍。',
      marks: [
        { anchor: 'top', label: '云顶', value: '甲烷冰云 · 1 巴处 −201 °C', detail: ["云顶是甲烷冰晶，1 巴处约 −201 °C。", "从云顶往下 1,000 km，温度就能升到上千度。"] },
        { anchor: 'mid', label: '冰幔', value: '水 / 氨 / 甲烷流体', detail: ["冰幔是水、氨、甲烷的超临界流体，可能还混着离子化的水。", "这层\"热冰\"能导电，是海王星磁场的来源。"] },
        { anchor: 'low', label: '深处', value: '内部热源持续加热', detail: ["内部热源让海王星比天王星活跃得多：有风暴、有云带、有高速风。", "热源本身是什么（潮汐？放射性？残余热量？）还没有定论。"] },
        { anchor: 'core', label: '核心', value: '岩石核心 · 约 1 个地球质量', detail: ["核心约 1 个地球质量，由岩石和冰组成。", "它的质量占整颗星的比例，比木星、土星都高。"] },
      ],
    },

    source: 'NASA NSSDCA',
    sourceDate: '2024-10',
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
        compare: 'size',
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
        compare: 'density',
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
      {
        label: '表面重力',
        value: '10.44',
        unit: 'm/s²',
        note: '只比地球大 6%——质量虽是地球 95 倍，体积大得更多',
      },
      {
        label: '自转周期',
        value: '10.7',
        unit: '小时',
        note: '自转最快的行星之一：一天只有 10 小时 39 分',
      },
    ],
    /* 深处剖面标注（锚点在 js/deep.js） */
    deep: {
      title: '土星 · 深处',
      en: 'SATURN INTERIOR',
      lead: '没有地面可以站：往下只有越来越密的氢，直到它变成能导电的金属。',
      marks: [
        { anchor: 'top', label: '云顶', value: '氨冰云 · 1–1.5 巴', detail: ["云顶是氨冰云，1–1.5 巴，约 −139 °C。", "往下 1,000 km 温度升到几千度，没有明确的地面。"] },
        { anchor: 'mid', label: '氢层', value: '氢氦流体 · 越深越密', detail: ["大气 96.3% 氢、3.25% 氦，比木星\"缺氦\"。", "氦在深处凝成液滴下沉（\"氦雨\"），释放的能量让土星比预期更亮。"] },
        { anchor: 'low', label: '金属氢', value: '氢被压成导电态', detail: ["压强足够大时氢变成导电的金属态，这一层流动产生磁场。", "土星磁场几乎和自转轴对齐，这在行星里很罕见。"] },
        { anchor: 'core', label: '核心', value: '岩石与冰 · 约 15 个地球质量', detail: ["核心约 15 个地球质量，由岩石和冰组成，外面包着金属氢。", "它的质量只有木星的三分之一，半径却有木星的 84%——土星更\"虚\"。"] },
      ],
    },

    source: 'NASA NSSDCA',
    sourceDate: '2025-03',

    /* 云顶场景（第 2 级）里的知识标注。
       anchor 是 js/surface.js 里预先摆好的 3D 点，文字在这里。 */
    surface: {
      title: '云顶',
      en: 'CLOUD TOPS',
      lead: '土星没有固体地面。你悬在云层顶端，脚下是氨冰晶组成的云海。',
      marks: [
        { anchor: 'ring', label: '光环', value: '水冰碎块 · 厚 5–30 米', compare: 'ring' },
        { anchor: 'wind', label: '风速', value: '最高 400 m/s', compare: 'wind' },
        { anchor: 'temp', label: '云顶温度', value: '−139 °C（1 巴）', detail: ["土星云顶 1 巴处约 −139 °C，比木星冷，因为离太阳更远。", "它辐射出的热量约是吸收的 1.8 倍，内部还在缓慢收缩放热。"] },
        { anchor: 'air', label: '大气', value: '96.3% 氢 · 3.25% 氦', compare: 'air' },
      ],

      /* 点「光环」后的对比：宽度和厚度同比例放大到能看懂。
         NASA NSSDCA 土星环事实表：主环跨度 274,000 km，厚度 5–30 m。 */
      ring: {
        note: '土星环的宽度快赶上地月距离了，厚度却只有一栋小楼那么高——' +
          '把它放大到能看见厚度，宽度就长到没边。',
        spanKm: 274000,
        thickM: [5, 30],
        moonKm: 384400,
        hairMm: 0.07,
      },

      /* 点「大气」标点后的对比数据：土星 vs 地球。
         土星按 NASA NSSDCA（H₂ 96.3% / He 3.25%，余量为甲烷、氨等）；
         地球是干燥空气的常规组成（水汽另计）。 */
      air: {
        note: '土星以氢氦为主，组成接近太阳；地球以氮氧为主，那 21% 的氧气是生命造出来的。' +
          '土星没有"大气层到头"的分界——往下一直是同一团流体。',
        saturn: {
          name: '土星',
          tag: '96.3% 氢 · 3.25% 氦',
          note: '氢氦为主，组成接近太阳',
          parts: [
            { label: '氢 H₂', pct: 96.3, color: '#e8c98f' },
            { label: '氦 He', pct: 3.25, color: '#bfa06a' },
            { label: '其他（甲烷、氨…）', pct: 0.45, color: '#6f5d45' },
          ],
        },
        earth: {
          name: '地球',
          tag: '78% 氮 · 21% 氧',
          note: '干燥空气；水汽另计',
          parts: [
            { label: '氮 N₂', pct: 78.08, color: '#7fb3e8' },
            { label: '氧 O₂', pct: 20.95, color: '#8fe0c0' },
            { label: '氩 Ar', pct: 0.93, color: '#c0a8e8' },
            { label: '二氧化碳 CO₂', pct: 0.04, color: '#e8a08a' },
          ],
        },
      },

      /* 点「风速」后的对比：三条同比例横条。
         400 这个数单看没感觉；和音速 343、地球最强台风 62 放在同一把尺上，
         "比声音还快"才是量出来的（倍数在 main.js 里算）。 */
      wind: {
        note: '土星云顶最高风速 400 m/s，是音速的 1.17 倍；' +
          '地球最强的台风中心风速约 62 m/s，连它的六分之一都不到。',
        saturnMs: 400,
        soundMs: 343,
        typhoonMs: 62,
      },
    },

    /* 云层之下（第 3 级）。云层分界来自热化学模型，温度来自 NASA NSSDCA 事实表。 */
    below: {
      title: '云层之下',
      en: 'UNDER THE CLOUDS',
      marks: [
        { anchor: 'layers', label: '云层结构', value: '氨冰 1–1.5 巴 · 硫化氢铵 3–4 巴', detail: ["氨冰云在 1–1.5 巴，下面是硫化氢铵云（3–4 巴），再往下是水云。", "三种云叠在一起，就是照片里那些层次分明的条纹。"] },
        { anchor: 'deck', label: '所处气压', value: '约 2 巴 · 温度随深度上升', detail: ["这里约 2 巴，温度比云顶高几十度；往下每 100 km 还在继续升温。", "云层分界由化学决定：气压到某个值，某种化合物就凝结。"] },
        { anchor: 'wind', label: '高速风', value: '云顶可达 400 m/s', detail: ["赤道急流可达 400 m/s，比地球最强台风快 4 倍。", "风速随深度衰减，到 10 巴以下几乎为零。"] },
        { anchor: 'flash', label: '闪电', value: '卡西尼记录到静电放电（SED）', detail: ["卡西尼记录到\"静电放电\"（SED）的射电信号，平均每秒几次。", "土星闪电比地球强上千倍，说明水云层里在剧烈翻腾。"] },
        { anchor: 'nope', label: '没有地面', value: '再往下是氢流体，直至金属氢', compare: 'inside' },
      ],

      /* 点「没有地面」后的剖面：土星没有"地表"这一层，
         往下只是同一团流体在加压。深度/压力是量级示意，不按比例。 */
      inside: {
        note: '土星没有"地面"这一层。往下只会越来越热、越来越密，' +
          '直到氢被压成能导电的金属氢——中间没有任何一条界线可以站人。',
        layers: [
          {
            name: '云层',
            at: '0 – 约 10 巴',
            desc: '氨冰 → 硫化氢铵 → 水云，三层叠在一起',
            color: '#c9a26c',
            grow: 1.6,
          },
          {
            name: '分子氢流体',
            at: '约 10 巴 – 数百万巴',
            desc: '没有云了，只是越来越稠密的氢',
            color: '#8a7350',
            grow: 2.4,
          },
          {
            name: '金属氢',
            at: '数百万巴以上',
            desc: '电子被压得可以自由流动，氢变成导体',
            color: '#4c5f80',
            grow: 2.4,
          },
          {
            name: '核心',
            at: '中心',
            desc: '约 9–22 个地球质量的岩石与冰（示意图）',
            color: '#343848',
            grow: 1.2,
          },
        ],
        // 这条虚线画在云层和氢流体之间：本该是地面的位置
        dashedAt: 0,
        dashedLabel: '这里本该是地面 —— 没有',
      },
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
          { anchor: 'sky', label: '大气', value: '95% 氮 · 5% 甲烷，橙色霾' },
          { anchor: 'haze', label: '土星', value: '厚霾里只剩一个暗黄的圆盘，视直径约 5.7°' },
          { anchor: 'ground', label: '冰岩地表', value: '水冰基岩 + 有机颗粒，−179 °C' },
          { anchor: 'far', label: '极区湖海', value: 'SAR 暗斑：北极圈内的甲烷/乙烷湖海' },
        ],
      },
      {
        id: 'enceladus',
        name: '土卫二',
        en: 'ENCELADUS',
        radius: '252 km',
        period: '1.37 天',
        one: '南极裂缝喷出水汽与冰粒，喂出了土星的 E 环',
        hasSurface: true,
        facts: [
          ['半径', '252 km'],
          ['轨道周期', '1.37 天'],
          ['反照率', '接近 1（太阳系最亮）'],
          ['表面', '纯水冰'],
          ['已知', '南极冰喷泉'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '土星', value: '视直径约 24°（示意放大）' },
          { anchor: 'haze', label: '地平线', value: '纯水冰表面，反照率接近 1' },
          { anchor: 'ground', label: '南极冰喷泉', value: '水汽与冰粒喷到数百公里高' },
          { anchor: 'far', label: 'E 环', value: '喷出来的冰粒喂出了土星 E 环' },
        ],
      },
      {
        id: 'mimas',
        name: '土卫一',
        en: 'MIMAS',
        radius: '198 km',
        period: '0.94 天',
        one: '赫歇尔陨石坑占了它直径的三分之一，看上去像"死星"',
        hasSurface: true,
        facts: [
          ['半径', '约 198 km'],
          ['轨道周期', '0.94 天'],
          ['标志', '赫歇尔坑（约 130 km）'],
          ['表面', '水冰，布满撞击坑'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '土星', value: '视直径约 30°（示意放大）' },
          { anchor: 'haze', label: '地平线', value: '冰原上全是撞击坑' },
          { anchor: 'ground', label: '赫歇尔坑', value: '直径约 130 km，占卫星直径三分之一' },
          { anchor: 'far', label: '温度', value: '约 −200 °C' },
        ],
      },
      {
        id: 'iapetus',
        name: '土卫八',
        en: 'IAPETUS',
        radius: '735 km',
        period: '79.3 天',
        one: '两个半球一黑一白，赤道上还有一道 13 km 高的山脊',
        hasSurface: true,
        facts: [
          ['半径', '约 735 km'],
          ['轨道周期', '79.3 天'],
          ['反照率', '0.05 / 0.5（两半球差 10 倍）'],
          ['标志', '赤道山脊'],
        ],
        surfaceMarks: [
          { anchor: 'sky', label: '土星', value: '视直径约 2°（示意放大）' },
          { anchor: 'haze', label: '地平线', value: '一黑一白的分界就在远处' },
          { anchor: 'ground', label: '暗面', value: '有机尘埃覆盖，反照率只有 0.05' },
          { anchor: 'far', label: '赤道山脊', value: '高约 13 km，绕了半圈' },
        ],
      },
    ],
  },
};

export const PLANET_LIST = Object.values(PLANETS).sort((a, b) => a.order - b.order);

export function getPlanet(id) {
  return PLANETS[id] ?? null;
}
