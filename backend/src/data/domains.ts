import type { CityPreset, DomainId, DomainMeta } from '../types.js';

export const DOMAINS: Record<DomainId, DomainMeta> = {
  coffee_third_space: {
    id: 'coffee_third_space',
    name: '独立咖啡与第三空间',
    shortName: '第三空间',
    color: '#9E5A2B',
    typecodes: ['050500', '050501', '050502', '050503', '050600'],
    keywords: ['独立咖啡', '安静咖啡', '茶室', '办公空间', '自习'],
    description: '适合独处阅读、灵感办公、慢节奏对话的独立咖啡馆与城市茶室',
  },
  book_thought: {
    id: 'book_thought',
    name: '独立书店与思想空间',
    shortName: '书店人文',
    color: '#1C5D99',
    typecodes: ['061205', '140500', '140600'],
    keywords: ['书店', '独立书店', '图书馆', '文化沙龙'],
    description: '独立书局、旧书阁、主题图书馆与城市公共阅读角落',
  },
  art_exhibition: {
    id: 'art_exhibition',
    name: '美术馆与小众展演',
    shortName: '艺术展演',
    color: '#0F62FE',
    typecodes: ['140100', '140200', '140300', '140400', '080600'],
    keywords: ['美术馆', '画廊', '艺术空间', 'livehouse', '小剧场', '展览'],
    description: '当代画廊、独立艺术空间、先锋剧场与声景现场',
  },
  craft_heritage: {
    id: 'craft_heritage',
    name: '手作非遗与体验工坊',
    shortName: '手作非遗',
    color: '#C2532B',
    typecodes: ['080500', '140800', '061200'],
    keywords: ['手作', '陶艺', '非遗', '木工', '银饰', '香道', '胶片'],
    description: '可亲手参与创作的陶艺、金工、香道、非遗工坊与器物买手店',
  },
  nature_trail: {
    id: 'nature_trail',
    name: '隐秘自然与城市绿道',
    shortName: '自然秘境',
    color: '#0E7C66',
    typecodes: ['110101', '110100', '110200', '110202'],
    keywords: ['公园', '绿道', '植物园', '古道', '观景台', '露营', '湿地'],
    description: '人少景幽的林荫漫步道、滨水公园、城市山地与郊野秘境',
  },
  night_flavor: {
    id: 'night_flavor',
    name: '夜经济与在地风味',
    shortName: '夜色风味',
    color: '#B87414',
    typecodes: ['050100', '050400', '050200', '080300'],
    keywords: ['夜市', '深夜食堂', '精酿', '老字号', '地方菜', 'Bistro'],
    description: '避开千篇一律连锁的本地风味小馆、精酿吧与深夜烟火聚落',
  },
  sport_community: {
    id: 'sport_community',
    name: '运动社群与户外据点',
    shortName: '运动社群',
    color: '#2B7A78',
    typecodes: ['080100', '080200', '080400'],
    keywords: ['攀岩', '骑行', '滑板', '羽毛球', '桨板', '夜跑'],
    description: '室内攀岩馆、城市骑行驿站、滑板公园与新兴户外社群据点',
  },
  tech_creator: {
    id: 'tech_creator',
    name: '科技文创与孵化聚落',
    shortName: '科创聚落',
    color: '#3F4E63',
    typecodes: ['170200', '120200', '140700', '141200'],
    keywords: ['文创园', '众创空间', '黑客空间', '科技馆', '设计园'],
    description: '硬件创客空间、设计园区、产业沙龙与新兴商业策源地',
  },
};

export const DOMAIN_LIST: DomainMeta[] = Object.values(DOMAINS);

export function inferDomainFromTypecode(typecode = '', typeStr = '', name = ''): DomainId {
  const text = `${typecode} ${typeStr} ${name}`;
  if (typecode.startsWith('0505') || /咖啡|茶室|烘焙|烘培|Roastery/i.test(text)) {
    return 'coffee_third_space';
  }
  if (typecode.includes('061205') || typecode.startsWith('1405') || /书店|书局|图书馆|阅览/.test(text)) {
    return 'book_thought';
  }
  if (
    typecode.startsWith('1401') ||
    typecode.startsWith('1402') ||
    typecode.startsWith('1403') ||
    typecode.startsWith('0806') ||
    /美术馆|画廊|博物馆|艺术|剧场|Live/i.test(text)
  ) {
    return 'art_exhibition';
  }
  if (/手作|陶艺|非遗|工坊|木工|皮具|香道|银饰|买手/.test(text)) {
    return 'craft_heritage';
  }
  if (typecode.startsWith('11') || /公园|绿道|植物|山|湖|步道|湿地|露营/.test(text)) {
    return 'nature_trail';
  }
  if (typecode.startsWith('0801') || typecode.startsWith('0802') || /攀岩|骑行|滑板|桨板|球馆|运动/.test(text)) {
    return 'sport_community';
  }
  if (typecode.startsWith('17') || typecode.startsWith('1202') || /文创|科创|产业园|设计|科技馆|众创/.test(text)) {
    return 'tech_creator';
  }
  if (typecode.startsWith('05') || typecode.startsWith('0803') || /酒|餐|面|粉|火锅|夜市|Bistro/i.test(text)) {
    return 'night_flavor';
  }
  return 'craft_heritage';
}

export const CITY_PRESETS: CityPreset[] = [
  {
    id: 'hangzhou',
    name: '杭州',
    adcode: '330100',
    center: { lng: 120.1614, lat: 30.2646 },
    defaultZoom: 14,
    tagline: '山水与新消费交织，武林商圈与西湖人文聚落的绝佳试验场',
    hotDistricts: [
      { name: '武林路 · 凤起路', lng: 120.1614, lat: 30.2646, focus: '高频咖啡与买手店选址热区' },
      { name: '大兜路 · 小河直街', lng: 120.1455, lat: 30.2998, focus: '运河非遗手作与慢生活盲区' },
      { name: '西湖群山 · 茅家埠', lng: 120.1195, lat: 30.2368, focus: '隐秘茶空间与自然绿道' },
    ],
  },
  {
    id: 'shanghai',
    name: '上海',
    adcode: '310100',
    center: { lng: 121.4518, lat: 31.2175 },
    defaultZoom: 14,
    tagline: '高密度梧桐街区，精品生活服务差异化突围最鲜活的样本',
    hotDistricts: [
      { name: '安福路 · 武康路', lng: 121.4426, lat: 31.2118, focus: '潮流首店与高溢价体验消费' },
      { name: '苏州河 · M50 沿线', lng: 121.4488, lat: 31.2485, focus: '画廊群落与河畔夜经济机会点' },
      { name: '愚园路 · 静安寺', lng: 121.4342, lat: 31.2225, focus: '社区微更新与第三空间密度带' },
    ],
  },
  {
    id: 'beijing',
    name: '北京',
    adcode: '110100',
    center: { lng: 116.4535, lat: 39.9362 },
    defaultZoom: 13,
    tagline: '胡同肌理与艺术园区并存，长半径探索与文化垂类消费极具潜力',
    hotDistricts: [
      { name: '798 · 751 艺术区', lng: 116.4955, lat: 39.9844, focus: '艺术展演与文创商业聚落' },
      { name: '五道营 · 雍和宫胡同', lng: 116.4168, lat: 39.9478, focus: '独立书店与手作匠人小店' },
      { name: '亮马河 · 三里屯', lng: 116.4586, lat: 39.9395, focus: '水岸夜经济与高净值社交消费' },
    ],
  },
  {
    id: 'chengdu',
    name: '成都',
    adcode: '510100',
    center: { lng: 104.0725, lat: 30.6425 },
    defaultZoom: 14,
    tagline: '社区松弛感与高频在地消费并重，小众赛道跑出高复购的代表城市',
    hotDistricts: [
      { name: '玉林 · 芳草街', lng: 104.0608, lat: 30.6318, focus: '社区型夜酒、独立咖啡与书局' },
      { name: '东郊记忆 · 建设路', lng: 104.1225, lat: 30.6688, focus: '工业文创与年轻人演艺空间' },
      { name: '锦江绿道 · 合江亭', lng: 104.0842, lat: 30.6468, focus: '滨水夜跑骑行与在地夜味' },
    ],
  },
];

export function resolveCityPreset(cityNameOrId?: string): CityPreset {
  if (!cityNameOrId) return CITY_PRESETS[0];
  const clean = cityNameOrId.replace(/市$/, '').trim().toLowerCase();
  const found = CITY_PRESETS.find(
    (c) => c.id === clean || c.name.toLowerCase() === clean || clean.includes(c.name.toLowerCase())
  );
  return found ?? CITY_PRESETS[0];
}
