import https from 'node:https';
import { getDb } from './db.js';

export type IntelCategory =
  | 'ai_contest'
  | 'opc_community'
  | 'free_api'
  | 'dev_tool'
  | 'industry_biz'
  | 'design_media'
  | 'policy_grant'
  | 'city_art'
  | 'local_food';

export interface IntelItem {
  id: number;
  category: IntelCategory;
  title: string;
  summary: string;
  sourceName: string;
  url: string;
  tags: string[];
  highlight: string;
  city?: string;
  placeName?: string;
  lng?: number;
  lat?: number;
  isLive: boolean;
  createdAt: string;
}

function fetchJsonHttps<T>(url: string, timeoutMs = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        family: 4,
        headers: {
          'User-Agent': 'CityMate-IntelHub/1.0',
          Accept: 'application/json',
        },
        timeout: timeoutMs,
      },
      (res) => {
        if ((res.statusCode ?? 500) >= 400) {
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(raw) as T);
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Request timeout'));
    });
  });
}

export function initIntelSchema(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_intel_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      source_name TEXT NOT NULL,
      url TEXT NOT NULL UNIQUE,
      tags_json TEXT NOT NULL DEFAULT '[]',
      highlight TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      place_name TEXT NOT NULL DEFAULT '',
      lng REAL,
      lat REAL,
      is_live INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  const cols = db.prepare('PRAGMA table_info(ai_intel_items)').all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'city')) {
    db.exec(`
      ALTER TABLE ai_intel_items ADD COLUMN city TEXT NOT NULL DEFAULT '';
      ALTER TABLE ai_intel_items ADD COLUMN place_name TEXT NOT NULL DEFAULT '';
      ALTER TABLE ai_intel_items ADD COLUMN lng REAL;
      ALTER TABLE ai_intel_items ADD COLUMN lat REAL;
    `);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS user_intel_vault (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 0,
      intel_id INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(user_id, intel_id)
    );
  `);

  seedInitialIntel();
}

function seedInitialIntel(): void {
  const db = getDb();
  const now = new Date().toISOString();
  const ins = db.prepare(`
    INSERT OR IGNORE INTO ai_intel_items (category, title, summary, source_name, url, tags_json, highlight, is_live, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);

  const seeds: Array<[IntelCategory, string, string, string, string, string[], string]> = [
    // AI 比赛与活动
    [
      'ai_contest',
      'Kaggle 全球 AI 与数据科学竞赛广场',
      '全球最大的机器学习与大模型应用竞赛平台，涵盖 LLM 微调、多模态推理与真实商业数据集挑战。',
      'Kaggle',
      'https://www.kaggle.com/competitions',
      ['AI竞赛', '大模型', '奖金池'],
      '常年开放 · 最高 $100,000+ 奖金',
    ],
    [
      'ai_contest',
      '魔搭社区 ModelScope AI 开发者挑战赛',
      '阿里云旗下开源模型社区，定期举办大模型 Agent、多模态生成与行业应用黑客松，提供免费算力支持。',
      '魔搭社区',
      'https://modelscope.cn/competition',
      ['国内AI大赛', 'Agent', '免费算力'],
      '提供免费 GPU 算力券',
    ],
    [
      'ai_contest',
      'Lablab.ai 全球 48 小时 AI Hackathon',
      '专注于最新大模型与 AI Agent 的全球线上黑客松，适合个人开发者快速组队验证产品原型并获取投资曝光。',
      'Lablab.ai',
      'https://lablab.ai/event',
      ['黑客松', '全球组队', 'AI产品'],
      '每周都有新主题黑客松',
    ],
    [
      'ai_contest',
      '阿里云天池大数据与 AI 竞赛',
      '国内极具影响力的算法与 AI 应用赛事平台，适合积累实战履历与获取大厂直通机会。',
      '阿里云天池',
      'https://tianchi.aliyun.com/competition',
      ['算法竞赛', '产业落地'],
      '高额奖金 + 算力补贴',
    ],

    // OPC 独立开发者社区
    [
      'opc_community',
      'Indie Hackers（全球独立开发者变现社区）',
      '聚焦一人公司（OPC）与 Micro-SaaS 变现经验分享，大量真实月收入（MRR）拆解与冷启动复盘。',
      'Indie Hackers',
      'https://www.indiehackers.com/',
      ['OPC', '变现复盘', 'SaaS'],
      '打破商业化信息差必逛',
    ],
    [
      'opc_community',
      'Product Hunt（全球新产品首发阵地）',
      '每日全球最新 AI 工具与独立开发者产品发布榜，是获取早期种子用户与寻找产品灵感的核心窗口。',
      'Product Hunt',
      'https://www.producthunt.com/',
      ['产品首发', '冷启动', 'AI工具'],
      '每日更新全球新锐产品',
    ],
    [
      'opc_community',
      'Hacker News · Show HN（极客产品展示）',
      'Y Combinator 旗下技术社区，独立开发者发布开源项目与 MVP 产品的第一现场，反馈极其硬核真实。',
      'Hacker News',
      'https://news.ycombinator.com/show',
      ['Show HN', '极客反馈', '出海'],
      '支持实时 API 自动同步',
    ],
    [
      'opc_community',
      'V2EX 创造者 & 分享发现',
      '国内活跃的独立开发者与技术人聚集地，适合交流技术选型、独立产品推广与接单合作。',
      'V2EX',
      'https://www.v2ex.com/go/create',
      ['中文社区', '独立开发', '产品交流'],
      '国内开发者高密度社区',
    ],

    // 免费 AI API 渠道
    [
      'free_api',
      'Google AI Studio（Gemini 免费 API 额度）',
      '提供 Gemini 2.0 / 2.5 Flash 等多模态大模型的免费 API Key，支持长上下文与工具调用，适合个人项目直接接入。',
      'Google AI',
      'https://aistudio.google.com/apikey',
      ['免费API', 'Gemini', '多模态'],
      '免费层每分钟高并发额度',
    ],
    [
      'free_api',
      'Groq Cloud（超高速免费大模型推理 API）',
      '自研 LPU 芯片提供极速 Llama 3.3 / Qwen / DeepSeek 开源模型推理，兼容 OpenAI 接口格式，注册即送免费额度。',
      'Groq',
      'https://console.groq.com/keys',
      ['免费API', '极速推理', 'OpenAI兼容'],
      '免费层每日数千次请求',
    ],
    [
      'free_api',
      'SiliconFlow 硅基流动（国内直连免费开源模型）',
      '国内可直接访问的大模型推理平台，集成 Qwen、DeepSeek、GLM 等主流开源模型，注册赠送免费 Token 额度。',
      '硅基流动',
      'https://cloud.siliconflow.cn/',
      ['国内直连', 'DeepSeek', 'Qwen'],
      '部分小尺寸模型长期免费',
    ],
    [
      'free_api',
      'OpenRouter（全球模型聚合 · 含大量 :free 免费模型）',
      '一个 API Key 调度全球上百款模型，筛选 `:free` 后缀即可零成本调用 Llama、Mistral、Qwen 等开源大模型。',
      'OpenRouter',
      'https://openrouter.ai/models?q=free',
      ['聚合API', '零成本', ':free'],
      '统一 OpenAI SDK 格式',
    ],
    [
      'free_api',
      'Cloudflare Workers AI（每日免费 10,000 Neurons）',
      '无需自建 GPU 服务器，直接在 Cloudflare 边缘节点调用大模型、文生图与 Embedding 向量服务。',
      'Cloudflare',
      'https://developers.cloudflare.com/workers-ai/',
      ['边缘AI', '免费额度', 'Embedding'],
      '每天免费 10,000 Neurons',
    ],
    [
      'free_api',
      '智谱 AI 开放平台（GLM-4-Flash 免费调用）',
      '国内大模型代表之一，其 GLM-4-Flash 模型面向开发者提供免费 API 调用额度，中文理解与工具调用表现稳定。',
      '智谱 BigModel',
      'https://open.bigmodel.cn/',
      ['国内直连', 'GLM-4-Flash', '免费'],
      'GLM-4-Flash 长期免费',
    ],

    // 避免重复造轮子（OPC 开源基建）
    [
      'dev_tool',
      'Supabase / PocketBase（一人公司开箱即用后端）',
      '告别重复编写用户鉴权、数据库 CRUD 与文件存储，10 分钟搭好全套后端基础设施，专注核心业务逻辑。',
      '开源基建',
      'https://supabase.com/',
      ['BaaS', '不重复造轮子', '免费层'],
      '免费层支持 50,000 月活用户',
    ],
    [
      'dev_tool',
      'Dify / Coze（开源 AI Agent 可视化编排平台）',
      '快速搭建 RAG 知识库、工作流与工具调用 Agent，支持直接导出 API 嵌入自己的网站，大幅缩短 AI 产品上线周期。',
      'Dify',
      'https://dify.ai/',
      ['AI工作流', 'RAG', '开源'],
      '支持私有化部署与云端免费版',
    ],
    [
      'dev_tool',
      'Vercel / Cloudflare Pages（零成本前端与边缘部署）',
      'GitHub 推送即自动部署 HTTPS 公网站点，全球 CDN 加速，个人开发者与 OPC 团队免费额度极其慷慨。',
      'Vercel',
      'https://vercel.com/',
      ['免费托管', 'CI/CD', '边缘函数'],
      'Hobby 个人版永久免费',
    ],
    [
      'dev_tool',
      'PostHog & Resend（开源产品分析与开发者邮件 API）',
      'PostHog 提供免费 100 万事件/月埋点与录屏；Resend 提供每月 3,000 封免费事务邮件，开箱即用。',
      'OPC 工具链',
      'https://posthog.com/',
      ['数据分析', '邮件API', '免费额度'],
      '免费层覆盖早期全部需求',
    ],
    [
      'free_api',
      'Cerebras Inference（免费超高速 Llama3 推理 API）',
      '基于晶圆级芯片提供每秒 2000+ tokens 的极速推理，注册即可免费获取 API Key 测试与开发。',
      'Cerebras',
      'https://cloud.cerebras.ai/',
      ['免费API', '超高速', 'Llama3'],
      '免费开发者层高吞吐',
    ],
    [
      'free_api',
      'Hugging Face Inference API（海量开源模型免费调用）',
      '一个 Token 即可调用数万个开源文本、图像、语音模型，适合快速验证多模态创意。',
      'Hugging Face',
      'https://huggingface.co/docs/api-inference',
      ['开源模型', '多模态', '免费层'],
      '支持数万个开源模型',
    ],
    [
      'free_api',
      '百度千帆 · ERNIE-Speed-8K（免费中文大模型）',
      '国内直连稳定的大模型平台，ERNIE-Speed-8K 等轻量主力模型面向个人开发者长期免费开放。',
      '百度千帆',
      'https://cloud.baidu.com/product/wenxinworkshop',
      ['国内直连', '中文优化', '免费模型'],
      'ERNIE-Speed 长期免费',
    ],
  ];

  for (const [cat, title, summary, source, url, tags, highlight] of seeds) {
    ins.run(cat, title, summary, source, url, JSON.stringify(tags), highlight, now);
  }

  // Geo-linked offline AI hackathons & OPC community hubs (clickable to jump to Map!)
  const insGeo = db.prepare(`
    INSERT OR IGNORE INTO ai_intel_items (category, title, summary, source_name, url, tags_json, highlight, city, place_name, lng, lat, is_live, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);
  const geoSeeds: Array<[IntelCategory, string, string, string, string, string[], string, string, string, number, number]> = [
    [
      'ai_contest',
      '上海模速空间 · AI 大模型黑客松与开发者沙龙',
      '位于上海徐汇滨江的大模型创新生态社区，定期举办线下 AI Agent 黑客松、Demo Day 与算力对接会。',
      '模速空间',
      'https://www.xuhui.gov.cn/',
      ['线下黑客松', '上海', '大模型生态'],
      '📍 上海 · 徐汇滨江模速空间',
      '上海',
      '徐汇滨江模速空间',
      121.4567,
      31.1743,
    ],
    [
      'opc_community',
      '杭州梦想小镇 · AI 创业与独立开发者线下聚会',
      '杭州未来科技城核心创业社区，聚集大量 AI 应用团队与一人公司（OPC）创业者，周末常有路演与茶话会。',
      '梦想小镇',
      'https://www.dreamtown.cn/',
      ['线下Meetup', '杭州', 'OPC创业'],
      '📍 杭州 · 余杭梦想小镇',
      '杭州',
      '杭州梦想小镇',
      120.0042,
      30.2815,
    ],
    [
      'opc_community',
      '北京中关村创业大街 · 开源 AI 与黑客松基地',
      '国内最早的科技创业与开源技术沙龙聚集地，每周均有 AI 基础设施、Agent 开源项目线下交流。',
      '中关村创业大街',
      'https://www.zgcstreet.com/',
      ['线下沙龙', '北京', '开源社区'],
      '📍 北京 · 中关村创业大街',
      '北京',
      '中关村创业大街',
      116.3065,
      39.9836,
    ],
    [
      'opc_community',
      '成都天府软件园 · 独立开发者与游戏/AI 创造者夜话',
      '成都最具活力的程序员与独立开发者聚集区，定期举办独立产品 Demo 展示与出海经验交流。',
      '天府软件园',
      'https://www.tianfusoftwarepark.com/',
      ['线下交流', '成都', '独立开发'],
      '📍 成都 · 天府软件园',
      '成都',
      '成都天府软件园',
      104.0694,
      30.5419,
    ],
    [
      'industry_biz',
      '广交会 · 中国进出口商品交易会（广州琶洲）',
      '覆盖机电、家居、消费品、纺织服装、大健康等全行业外贸与供应链对接，适合实体创业与跨境选品。',
      '广交会官网',
      'https://www.cantonfair.org.cn/',
      ['全行业展会', '供应链', '跨境选品'],
      '📍 广州 · 琶洲国际会展中心',
      '广州',
      '琶洲国际会展中心',
      113.3616,
      23.1003,
    ],
    [
      'industry_biz',
      '中国国际进口博览会 & 新消费品牌展（上海虹桥）',
      '汇聚食品农产品、美妆日化、智能制造、服务贸易等全球品牌与渠道商，获取一线消费趋势与代理合作。',
      '进博会官网',
      'https://www.ciie.org/',
      ['新消费', '品牌合作', '上海'],
      '📍 上海 · 国家会展中心',
      '上海',
      '国家会展中心（上海）',
      121.3005,
      31.1883,
    ],
    [
      'industry_biz',
      '义乌国际商贸城 · 小微创业与实体/电商选品基地',
      '全球最大的小商品集散中心，支持一件代发与小批量柔性定制，覆盖日用百货、文创礼品、宠物用品等全品类。',
      '义乌购',
      'https://www.yiwugo.com/',
      ['实体创业', '供应链', '全品类'],
      '📍 金华义乌 · 国际商贸城',
      '杭州',
      '义乌国际商贸城',
      120.0956,
      29.3189,
    ],
    [
      'design_media',
      '杭州白马湖文创中心 · 设计/非遗/动漫文创市集',
      '集结独立设计师、插画师、手工非遗与国漫文创品牌，定期举办大型文创市集与商业联名对接。',
      '杭州文创',
      'https://www.hzwh.gov.cn/',
      ['文创设计', '非遗手作', '线下市集'],
      '📍 杭州 · 白马湖生态创意城',
      '杭州',
      '白马湖生态创意城',
      120.1932,
      30.1511,
    ],
    [
      'design_media',
      '小红书 / B站 / 抖音创作者激励与商业变现计划',
      '面向美食、旅行、摄影、家居、知识科普等全行业内容创作者的流量扶持、商单对接与蒲公英/花火平台入口。',
      '新媒体矩阵',
      'https://pgy.xiaohongshu.com/',
      ['新媒体', '内容变现', '全行业'],
      '零门槛开通创作者变现',
      '',
      '',
      0,
      0,
    ],
    [
      'policy_grant',
      '全国青年创业补贴、创业担保贷款与小微企业税收减免',
      '各地人社局面向高校毕业生、返乡创业者及个体工商户提供一次性创业补贴（5,000-20,000元）与贴息贷款。',
      '国家政务服务',
      'https://www.gjzwfw.gov.cn/',
      ['创业补贴', '政策红利', '全行业通用'],
      '最高可申请贴息创业贷款',
      '',
      '',
      0,
      0,
    ],
    [
      'city_art',
      '上海西岸美术馆 · 国际当代艺术与先锋建筑展区',
      '沿黄浦江徐汇滨江分布的艺术集群，常年举办蓬皮杜合作展、摄影双年展与建筑装置展，适合看展与扫街。',
      '西岸美术馆',
      'https://www.westbund.com/',
      ['当代艺术', '摄影看展', '上海'],
      '上海 · 徐汇滨江艺术带',
      '上海',
      '西岸美术馆',
      121.4648,
      31.1753,
    ],
    [
      'city_art',
      '北京 798 艺术区 · 画廊集群与独立出版书店',
      '包豪斯风格老厂房改造的先锋艺术社区，汇集画廊、独立摄影空间、黑胶唱片与周末市集。',
      '798艺术区',
      'https://www.798art.org/',
      ['画廊展览', '独立出版', '北京'],
      '北京 · 朝阳酒仙桥',
      '北京',
      '798艺术区',
      116.4957,
      39.9844,
    ],
    [
      'city_art',
      '杭州良渚文化艺术中心（大屋顶）· 剧场/樱花/书屋',
      '安藤忠雄设计的清水混凝土文化空间，兼具晓书馆、艺术展览、独立电影放映与草坪音乐会。',
      '大屋顶文化',
      'https://www.liangzhuculture.com/',
      ['建筑美学', '独立书店', '杭州'],
      '杭州 · 良渚文化村',
      '杭州',
      '良渚文化艺术中心',
      120.0258,
      30.3693,
    ],
    [
      'city_art',
      '成都东郊记忆 · 工业遗址演出与潮流展演基地',
      '由老工业厂房转型而来的音乐、戏剧、动漫快闪与摄影打卡地标，周末常有 Livehouse 与创意市集。',
      '东郊记忆',
      'https://www.cdmemory.com/',
      ['Livehouse', '工业风摄影', '成都'],
      '成都 · 成华区东郊',
      '成都',
      '东郊记忆',
      104.1228,
      30.6685,
    ],
    [
      'local_food',
      '杭州北山街与保俶塔 · 日落机位与独立手冲咖啡带',
      '西湖西北岸的梧桐林荫老街，傍晚光线绝佳，沿途藏有多家安静可办公的独立咖啡馆与老洋房书吧。',
      '栖境实地挖掘',
      'https://ditu.amap.com/search?query=北山街咖啡',
      ['手冲咖啡', '日落摄影', '杭州'],
      '杭州 · 西湖西北岸',
      '杭州',
      '北山街',
      120.1456,
      30.2591,
    ],
    [
      'local_food',
      '成都玉林西路与芳草街 · 老社区咖啡与独立小酒馆',
      '烟火气与文艺感并存的老居民区街巷，聚集了大量独立精品咖啡、精酿酒馆、黑胶店与本地小吃。',
      '栖境实地挖掘',
      'https://ditu.amap.com/search?query=玉林西路咖啡',
      ['社区咖啡', '精酿小酒馆', '成都'],
      '成都 · 武侯区玉林',
      '成都',
      '玉林西路',
      104.0558,
      30.6311,
    ],
    [
      'local_food',
      '深圳南头古城 · 岭南老街与设计师买手店聚落',
      '融合历史城墙与现代设计的城市更新街区，涵盖独立咖啡、甜品烘焙、非遗手作与小型设计展厅。',
      '栖境实地挖掘',
      'https://ditu.amap.com/search?query=南头古城',
      ['城市漫游', '设计买手店', '深圳'],
      '深圳 · 南山区',
      '深圳',
      '南头古城',
      113.9225,
      22.5396,
    ],
    [
      'local_food',
      '广州东山口 · 民国红砖洋房与独立买手/咖啡街区',
      '广州最具代表性的老洋房街区，集中了大量本土设计品牌、胶片冲扫店、艺术画廊与社区咖啡。',
      '栖境实地挖掘',
      'https://ditu.amap.com/search?query=东山口',
      ['洋房扫街', '胶片摄影', '广州'],
      '广州 · 越秀区',
      '广州',
      '东山口',
      113.2961,
      23.1235,
    ],
  ];
  for (const [cat, title, summary, source, url, tags, highlight, city, placeName, lng, lat] of geoSeeds) {
    insGeo.run(cat, title, summary, source, url, JSON.stringify(tags), highlight, city, placeName, lng || null, lat || null, now);
  }
}

export function listIntelItems(category?: string, query?: string): IntelItem[] {
  initIntelSchema();
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM ai_intel_items ORDER BY is_live DESC, id DESC')
    .all() as Array<Record<string, unknown>>;

  return rows
    .filter((r) => {
      if (category && category !== 'all' && r.category !== category) return false;
      if (query && query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${r.title} ${r.summary} ${r.source_name} ${r.tags_json} ${r.city || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map((r) => ({
      id: Number(r.id),
      category: r.category as IntelCategory,
      title: String(r.title),
      summary: String(r.summary),
      sourceName: String(r.source_name),
      url: String(r.url),
      tags: JSON.parse(String(r.tags_json || '[]')),
      highlight: String(r.highlight || ''),
      city: r.city ? String(r.city) : undefined,
      placeName: r.place_name ? String(r.place_name) : undefined,
      lng: r.lng != null ? Number(r.lng) : undefined,
      lat: r.lat != null ? Number(r.lat) : undefined,
      isLive: Number(r.is_live) === 1,
      createdAt: String(r.created_at),
    }));
}

export function addIntelItem(input: {
  category: IntelCategory;
  title: string;
  summary: string;
  sourceName: string;
  url: string;
  tags?: string[];
  highlight?: string;
}): IntelItem {
  initIntelSchema();
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO ai_intel_items (category, title, summary, source_name, url, tags_json, highlight, is_live, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    input.category,
    input.title.trim(),
    input.summary.trim(),
    input.sourceName.trim() || '社区投稿',
    input.url.trim(),
    JSON.stringify(input.tags || ['社区分享']),
    input.highlight || '开发者投稿',
    now
  );
  const row = db.prepare('SELECT * FROM ai_intel_items WHERE url = ?').get(input.url.trim()) as Record<string, unknown>;
  return {
    id: Number(row.id),
    category: row.category as IntelCategory,
    title: String(row.title),
    summary: String(row.summary),
    sourceName: String(row.source_name),
    url: String(row.url),
    tags: JSON.parse(String(row.tags_json || '[]')),
    highlight: String(row.highlight || ''),
    isLive: Number(row.is_live) === 1,
    createdAt: String(row.created_at),
  };
}

export async function refreshLiveIntel(): Promise<{ added: number; sources: string[] }> {
  initIntelSchema();
  const db = getDb();
  const now = new Date().toISOString();
  const ins = db.prepare(`
    INSERT OR IGNORE INTO ai_intel_items (category, title, summary, source_name, url, tags_json, highlight, is_live, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  let added = 0;
  const sources: string[] = [];

  // 1. Live fetch Hacker News Show HN (OPC & AI launches)
  try {
    const ids = await fetchJsonHttps<number[]>('https://hacker-news.firebaseio.com/v0/showstories.json');
    const topIds = ids.slice(0, 6);
    for (const id of topIds) {
      const item = await fetchJsonHttps<{ title?: string; url?: string; score?: number }>(
        `https://hacker-news.firebaseio.com/v0/item/${id}.json`
      );
      if (item?.title) {
        const targetUrl = item.url || `https://news.ycombinator.com/item?id=${id}`;
        const res = ins.run(
          'opc_community',
          item.title,
          `来自 Hacker News Show HN 实时抓取的独立开发者最新上线项目（当前热度 ${item.score ?? 0} 分）。`,
          'Hacker News 实时',
          targetUrl,
          JSON.stringify(['Show HN', '实时抓取', 'OPC']),
          `实时热度 ${item.score ?? 0} ★`,
          now
        );
        if (res.changes > 0) added++;
      }
    }
    sources.push('Hacker News Show HN');
  } catch {
    // ignore network failure in offline env
  }

  // 2. Live fetch GitHub Trending AI Repositories
  try {
    const gh = await fetchJsonHttps<{
      items?: Array<{ full_name: string; description: string | null; html_url: string; stargazers_count: number; language: string | null }>;
    }>('https://api.github.com/search/repositories?q=topic:ai-agent+stars:>200&sort=updated&per_page=5');
    for (const repo of gh.items || []) {
      const res = ins.run(
        'dev_tool',
        `[GitHub] ${repo.full_name}`,
        repo.description || 'GitHub 近期活跃的 AI Agent 开源项目，可直接复用避免重复造轮子。',
        'GitHub 实时',
        repo.html_url,
        JSON.stringify(['开源项目', repo.language || 'AI', '实时抓取']),
        `${repo.stargazers_count.toLocaleString()} Stars`,
        now
      );
      if (res.changes > 0) added++;
    }
    sources.push('GitHub AI-Agent');
  } catch {
    // ignore network failure
  }

  // Retain live-fetched items for 7 days so previously fetched intel stays available across days
  db.prepare("DELETE FROM ai_intel_items WHERE is_live = 1 AND created_at < datetime('now', '-7 days')").run();

  lastSyncAt = new Date().toISOString();
  return { added, sources };
}

let lastSyncAt: string | null = null;
let schedulerStarted = false;

export function getIntelSyncStatus() {
  return {
    autoSyncEnabled: true,
    intervalHours: 24,
    retentionDays: 7,
    lastSyncAt,
  };
}

export function startDailyIntelScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  const ONE_DAY_MS = 1000 * 60 * 60 * 24;

  // Initial background sync 5s after boot
  setTimeout(() => {
    refreshLiveIntel()
      .then((res) => {
        console.log(`[intel-scheduler] 初始实时抓取完成，新增 ${res.added} 条 (${res.sources.join(', ')})`);
      })
      .catch(() => {});
  }, 5000);

  // Daily recurring sync every 24h
  setInterval(() => {
    refreshLiveIntel()
      .then((res) => {
        console.log(`[intel-scheduler] 每日定时抓取完成，新增 ${res.added} 条 (${res.sources.join(', ')})`);
      })
      .catch(() => {});
  }, ONE_DAY_MS);
}

export interface VaultItem extends IntelItem {
  vaultId: number;
  note: string;
  savedAt: string;
}

export function listVaultItems(userId: number): VaultItem[] {
  initIntelSchema();
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT v.id AS vault_id, v.note, v.created_at AS saved_at, i.*
       FROM user_intel_vault v
       JOIN ai_intel_items i ON i.id = v.intel_id
       WHERE v.user_id = ?
       ORDER BY v.id DESC`
    )
    .all(userId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    vaultId: Number(r.vault_id),
    note: String(r.note || ''),
    savedAt: String(r.saved_at),
    id: Number(r.id),
    category: r.category as IntelCategory,
    title: String(r.title),
    summary: String(r.summary),
    sourceName: String(r.source_name),
    url: String(r.url),
    tags: JSON.parse(String(r.tags_json || '[]')),
    highlight: String(r.highlight || ''),
    city: r.city ? String(r.city) : undefined,
    placeName: r.place_name ? String(r.place_name) : undefined,
    lng: r.lng != null ? Number(r.lng) : undefined,
    lat: r.lat != null ? Number(r.lat) : undefined,
    isLive: Number(r.is_live) === 1,
    createdAt: String(r.created_at),
  }));
}

export function addToVault(userId: number, intelId: number, note = ''): boolean {
  initIntelSchema();
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO user_intel_vault (user_id, intel_id, note, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, intel_id) DO UPDATE SET note = excluded.note, created_at = excluded.created_at`
  ).run(userId, intelId, note.trim(), now);
  return true;
}

export function removeFromVault(userId: number, intelId: number): boolean {
  initIntelSchema();
  const db = getDb();
  db.prepare('DELETE FROM user_intel_vault WHERE user_id = ? AND intel_id = ?').run(userId, intelId);
  return true;
}

