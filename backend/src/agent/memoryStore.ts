import { listActivities, listMomentPosts, recommendPartners } from '../citymateDb.js';
import { getDb } from '../db.js';
import { listIntelItems } from '../intelHub.js';

export interface AgentUserMemory {
  userId: number;
  identity: string;
  preferredCities: string[];
  favoriteTags: string[];
  dislikedTags: string[];
  budgetPref: string;
  pacePref: string;
  customNotes: string[];
  updatedAt: string;
}

export interface AgentChatTurn {
  id: number;
  userId: number;
  role: 'user' | 'assistant';
  content: string;
  city: string;
  sources: string[];
  createdAt: string;
}

export interface KnowledgeHit {
  sourceType: '风物笔记' | '社区评论' | '破界情报' | '同城活动' | '平台百科';
  title: string;
  snippet: string;
  meta?: string;
}

const BUILTIN_KB: Array<{ keywords: string[]; title: string; snippet: string }> = [
  {
    keywords: ['高德', '地图', '路线', '步行圈', '热力', '导航'],
    title: '栖境高德空间能力指南',
    snippet: '「漫游·地图」集成了高德 POI 检索、15 分钟步行可达圈（约 1200 米）、实况天气、步行/骑行/公交/打车四模式耗时对比，以及区域盲区雷达分析。',
  },
  {
    keywords: ['opc', '一人公司', '独立开发', 'api', '比赛', '黑客松', '信息差'],
    title: 'OPC 与独立开发者资源指南',
    snippet: '「破界·情报」每日自动巡检全球 AI 赛事、开源 Agent 项目、免费 API 额度渠道及创业补贴政策，并保留近 7 天记录，支持社区评论找队友。',
  },
  {
    keywords: ['3d', '形象', 'vrm', '语音', '少女音', '配音', '口型', '栖伴'],
    title: '3D VRM 形象与神经拟真语音',
    snippet: '在「3D 形象」工作室可切换高精 VRM 模型、调节表情与光影，试听 5 种 Neural TTS 神经音色或上传本地 .mp3/.wav 替换；在地图中还可让 3D 栖伴沿路线行走并语音播报。',
  },
  {
    keywords: ['下雨', '雨天', '天气', '室内', '冷'],
    title: '雨天与降温城市出行建议',
    snippet: '遇到小雨或降温时，优先选择有落地窗与插座的独立咖啡馆、独立书店、美术馆或市集室内馆，既能避雨也适合拍照和久坐办公。',
  },
];

export function initAgentMemorySchema(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_user_memory (
      user_id INTEGER PRIMARY KEY,
      identity TEXT NOT NULL DEFAULT '',
      preferred_cities_json TEXT NOT NULL DEFAULT '[]',
      favorite_tags_json TEXT NOT NULL DEFAULT '[]',
      disliked_tags_json TEXT NOT NULL DEFAULT '[]',
      budget_pref TEXT NOT NULL DEFAULT '',
      pace_pref TEXT NOT NULL DEFAULT '',
      custom_notes_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_chat_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      city TEXT NOT NULL DEFAULT '',
      sources_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_agent_chat_user ON agent_chat_history(user_id, id);
  `);
}

export function getAgentUserMemory(userId: number): AgentUserMemory {
  initAgentMemorySchema();
  const db = getDb();
  const row = db.prepare('SELECT * FROM agent_user_memory WHERE user_id = ?').get(userId) as Record<string, unknown> | undefined;
  if (!row) {
    return {
      userId,
      identity: '',
      preferredCities: [],
      favoriteTags: [],
      dislikedTags: [],
      budgetPref: '',
      pacePref: '',
      customNotes: [],
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    userId,
    identity: String(row.identity || ''),
    preferredCities: JSON.parse(String(row.preferred_cities_json || '[]')),
    favoriteTags: JSON.parse(String(row.favorite_tags_json || '[]')),
    dislikedTags: JSON.parse(String(row.disliked_tags_json || '[]')),
    budgetPref: String(row.budget_pref || ''),
    pacePref: String(row.pace_pref || ''),
    customNotes: JSON.parse(String(row.custom_notes_json || '[]')),
    updatedAt: String(row.updated_at || ''),
  };
}

export function saveAgentUserMemory(mem: AgentUserMemory): AgentUserMemory {
  initAgentMemorySchema();
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO agent_user_memory (
      user_id, identity, preferred_cities_json, favorite_tags_json, disliked_tags_json,
      budget_pref, pace_pref, custom_notes_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      identity = excluded.identity,
      preferred_cities_json = excluded.preferred_cities_json,
      favorite_tags_json = excluded.favorite_tags_json,
      disliked_tags_json = excluded.disliked_tags_json,
      budget_pref = excluded.budget_pref,
      pace_pref = excluded.pace_pref,
      custom_notes_json = excluded.custom_notes_json,
      updated_at = excluded.updated_at`
  ).run(
    mem.userId,
    mem.identity,
    JSON.stringify([...new Set(mem.preferredCities)].slice(-6)),
    JSON.stringify([...new Set(mem.favoriteTags)].slice(-12)),
    JSON.stringify([...new Set(mem.dislikedTags)].slice(-8)),
    mem.budgetPref,
    mem.pacePref,
    JSON.stringify([...new Set(mem.customNotes)].slice(-10)),
    now
  );
  return { ...mem, updatedAt: now };
}

export function learnPreferencesFromMessage(userId: number, message: string, city?: string): AgentUserMemory {
  const mem = getAgentUserMemory(userId);
  if (city && !mem.preferredCities.includes(city)) {
    mem.preferredCities.push(city);
  }
  const tagMap: Array<[RegExp, string]> = [
    [/美食|小吃|火锅|餐厅|吃/, '美食'],
    [/咖啡|手冲|拿铁|美式/, '独立咖啡'],
    [/摄影|拍照|胶片|机位/, '摄影'],
    [/动漫|二次元|谷子|漫展/, '动漫'],
    [/看展|美术馆|博物馆|画廊/, '看展'],
    [/书店|看书|阅读/, '独立书店'],
    [/安静|人少|清静/, '人少安静'],
    [/插座|办公|写代码|电脑/, '适合办公'],
    [/骑行|徒步|运动|公园/, '户外徒步'],
  ];
  for (const [re, tag] of tagMap) {
    if (re.test(message) && !mem.favoriteTags.includes(tag)) {
      mem.favoriteTags.push(tag);
    }
  }
  const dislikeMatch = message.match(/(?:不喜欢|别去|忌口|讨厌|不爱)([^，。,.！!？?]{2,12})/);
  if (dislikeMatch?.[1]) {
    mem.dislikedTags.push(dislikeMatch[1].trim());
  }
  const rememberMatch = message.match(/(?:记住|记一下|我习惯|我偏好)([^。！!？?]{2,36})/);
  if (rememberMatch?.[1]) {
    mem.customNotes.push(rememberMatch[1].trim());
  }
  if (/不要太赶|慢节奏|松弛|慢慢逛/.test(message)) mem.pacePref = '慢节奏松弛';
  else if (/高效|多打卡|特种兵|深度/.test(message)) mem.pacePref = '高效深度打卡';

  const budgetMatch = message.match(/(?:预算|大概)\s*(\d{2,5})\s*(?:元|块)?/);
  if (budgetMatch?.[1]) mem.budgetPref = `约 ¥${budgetMatch[1]}`;

  if (/opc|独立开发|一人公司/i.test(message)) mem.identity = '独立开发者 / OPC';
  else if (/开店|商家|主理人/.test(message)) mem.identity = '本地主理人';

  return saveAgentUserMemory(mem);
}

export function listAgentChatHistory(userId: number, limit = 24): AgentChatTurn[] {
  initAgentMemorySchema();
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM (
        SELECT * FROM agent_chat_history WHERE user_id = ? ORDER BY id DESC LIMIT ?
      ) sub ORDER BY id ASC`
    )
    .all(userId, limit) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    userId: Number(r.user_id),
    role: String(r.role) as 'user' | 'assistant',
    content: String(r.content),
    city: String(r.city || ''),
    sources: JSON.parse(String(r.sources_json || '[]')),
    createdAt: String(r.created_at),
  }));
}

export function appendAgentChatTurn(
  userId: number,
  role: 'user' | 'assistant',
  content: string,
  city = '',
  sources: string[] = []
): void {
  initAgentMemorySchema();
  const db = getDb();
  db.prepare(
    `INSERT INTO agent_chat_history (user_id, role, content, city, sources_json, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(userId, role, content, city, JSON.stringify(sources), new Date().toISOString());
}

export function clearAgentMemory(userId: number, clearProfile = false): void {
  initAgentMemorySchema();
  const db = getDb();
  db.prepare('DELETE FROM agent_chat_history WHERE user_id = ?').run(userId);
  if (clearProfile) {
    db.prepare('DELETE FROM agent_user_memory WHERE user_id = ?').run(userId);
  }
}

export function searchKnowledgeBase(query: string, city: string, userId = 0): KnowledgeHit[] {
  const hits: KnowledgeHit[] = [];
  const q = query.toLowerCase();
  const tokens = q
    .replace(/[，。！？、,.!?]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const scoreText = (text: string) => {
    const low = text.toLowerCase();
    let s = 0;
    for (const t of tokens) {
      if (low.includes(t)) s += 2;
    }
    if (low.includes(city.toLowerCase())) s += 1;
    return s;
  };

  // 1. Moments (风物探店笔记)
  const posts = listMomentPosts(userId, city);
  const scoredPosts = posts
    .map((p) => ({ p, s: scoreText(`${p.placeName} ${p.content} ${p.city}`) }))
    .filter((x) => x.s > 0 || posts.length <= 4)
    .sort((a, b) => b.s - a.s)
    .slice(0, 3);
  for (const { p } of scoredPosts) {
    hits.push({
      sourceType: '风物笔记',
      title: `${p.nickname.split('·')[0].trim()} 在 ${p.placeName || p.city} 的记录`,
      snippet: p.content.slice(0, 110),
      meta: `${p.likesCount} 赞`,
    });
  }

  // 2. Community comments (真实避坑/体验评论)
  try {
    const db = getDb();
    const cmts = db
      .prepare('SELECT content, target_type, likes_count FROM community_comments ORDER BY id DESC LIMIT 30')
      .all() as Array<{ content: string; target_type: string; likes_count: number }>;
    for (const c of cmts) {
      if (scoreText(c.content) > 0) {
        hits.push({
          sourceType: '社区评论',
          title: `用户真实反馈（${c.target_type}）`,
          snippet: c.content.slice(0, 100),
          meta: c.likes_count ? `${c.likes_count} 赞` : undefined,
        });
        if (hits.length >= 6) break;
      }
    }
  } catch {
    // ignore if table not yet queried
  }

  // 3. Intel Hub (破界情报库)
  const intel = listIntelItems();
  const scoredIntel = intel
    .map((item) => ({
      item,
      s: scoreText(`${item.title} ${item.summary} ${item.tags.join(' ')} ${item.highlight}`),
    }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 3);
  for (const { item } of scoredIntel) {
    hits.push({
      sourceType: '破界情报',
      title: item.title,
      snippet: `${item.summary.slice(0, 95)}（${item.highlight}）`,
      meta: item.sourceName,
    });
  }

  // 4. Activities (同城组局)
  const acts = listActivities({ city });
  for (const a of acts.slice(0, 2)) {
    if (scoreText(`${a.title} ${a.category} ${a.placeName} ${a.description}`) > 0 || /活动|组局|搭子/.test(query)) {
      hits.push({
        sourceType: '同城活动',
        title: `${a.title}（${a.category}）`,
        snippet: `${a.placeName} · ${a.startTime} · 已有 ${a.memberCount}/${a.capacity} 人`,
      });
    }
  }

  // 5. Built-in Platform KB
  for (const kb of BUILTIN_KB) {
    if (kb.keywords.some((k) => q.includes(k))) {
      hits.push({
        sourceType: '平台百科',
        title: kb.title,
        snippet: kb.snippet,
      });
    }
  }

  // Also include partner summary if asking about partners
  if (/搭子|朋友|一起/.test(query) && userId > 0) {
    const partners = recommendPartners(userId, { city }).slice(0, 2);
    for (const pr of partners) {
      hits.push({
        sourceType: '同城活动',
        title: `同频推荐：${pr.user.displayName}（契合 ${pr.score}%）`,
        snippet: `${pr.user.bio}（标签：${pr.user.interests.join('、')}）`,
      });
    }
  }

  return hits.slice(0, 8);
}
