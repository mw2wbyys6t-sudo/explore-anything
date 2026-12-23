import { getConfig } from '../config.js';
import { getDb } from '../db.js';
import { listIntelItems } from '../intelHub.js';

export type WebSourceCategory =
  | 'news'
  | 'video'
  | 'article'
  | 'encyclopedia'
  | 'opensource'
  | 'community'
  | 'academic'
  | 'web'
  | 'local_index';

export interface WebSearchSourceMeta {
  id: string;
  label: string;
  category: WebSourceCategory;
  live: boolean;
  requiresKey: boolean;
  configured: boolean;
  description: string;
}

export interface WebSearchResultItem {
  id: string;
  title: string;
  url: string;
  snippet: string;
  sourceId: string;
  sourceLabel: string;
  category: WebSourceCategory;
  publishedAt?: string;
  freshnessDays?: number;
  relevanceScore: number;
  authorityScore: number;
  domainHost: string;
  isLive: boolean;
  metrics?: string;
}

export interface EngineExecutionStat {
  sourceId: string;
  sourceLabel: string;
  category: WebSourceCategory;
  status: 'ok' | 'cached' | 'empty' | 'error' | 'skipped';
  latencyMs: number;
  rawCount: number;
  keptCount: number;
}

export interface MetaSearchMetrics {
  totalRaw: number;
  totalUnique: number;
  freshRatioPct: number;
  diversityScore: number;
  avgRelevance: number;
  indexSize: number;
  sourceMix: Array<{ sourceId: string; label: string; category: WebSourceCategory; count: number; pct: number }>;
  freshnessBuckets: Array<{ bucket: string; count: number }>;
}

export interface MetaSearchResponse {
  query: string;
  expandedTerms: string[];
  englishQuery: string;
  latencyMs: number;
  cacheHit: boolean;
  engines: EngineExecutionStat[];
  items: WebSearchResultItem[];
  metrics: MetaSearchMetrics;
  searchedAt: string;
}

const CACHE_TTL_MS = 18 * 60 * 1000;
const USER_AGENT = 'QijingMetaSearch/1.0 (+explore-anything)';
let schemaReady = false;

function ensureSearchSchema() {
  if (schemaReady) return;
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS web_search_cache (
      cache_key TEXT PRIMARY KEY,
      query TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS web_knowledge_index (
      url_hash TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      title TEXT NOT NULL,
      snippet TEXT NOT NULL,
      tokens_text TEXT NOT NULL,
      source_id TEXT NOT NULL,
      source_label TEXT NOT NULL,
      category TEXT NOT NULL,
      domain_host TEXT NOT NULL,
      published_at TEXT,
      authority_score INTEGER NOT NULL DEFAULT 60,
      hit_count INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL
    );
  `);
  schemaReady = true;
}

export function listSearchSources(): WebSearchSourceMeta[] {
  const cfg = getConfig();
  return [
    {
      id: 'qijing_index',
      label: '栖境自建索引',
      category: 'local_index',
      live: false,
      requiresKey: false,
      configured: true,
      description: '持续沉淀实时抓取与破界情报的本地倒排知识库，秒级召回',
    },
    {
      id: 'bilibili_video',
      label: 'B站精选视频',
      category: 'video',
      live: true,
      requiresKey: false,
      configured: true,
      description: '实时检索 B站实探、教程、评测与深度科普视频（含播放量与时长）',
    },
    {
      id: 'wechat_articles',
      label: '公众号与深度文章',
      category: 'article',
      live: true,
      requiresKey: false,
      configured: true,
      description: '聚合微信公众号、中文专栏与深度报道文章',
    },
    {
      id: 'live_news',
      label: '实时资讯流',
      category: 'news',
      live: true,
      requiresKey: false,
      configured: true,
      description: '聚合中文主流新闻与动态报道，感知最新趋势',
    },
    {
      id: 'bing_web',
      label: '全网网页检索',
      category: 'web',
      live: true,
      requiresKey: false,
      configured: true,
      description: '实时网页摘要聚合与相关度重排',
    },
    {
      id: 'zh_wiki',
      label: '中文百科',
      category: 'encyclopedia',
      live: true,
      requiresKey: false,
      configured: true,
      description: '跨学科概念定义与背景脉络核验',
    },
    {
      id: 'en_wiki',
      label: '国际百科',
      category: 'encyclopedia',
      live: true,
      requiresKey: false,
      configured: true,
      description: '全球前沿术语与英文资料对照',
    },
    {
      id: 'hn_community',
      label: '全球极客社区',
      category: 'community',
      live: true,
      requiresKey: false,
      configured: true,
      description: '科技创业、独立开发与新品发布讨论',
    },
    {
      id: 'github_repos',
      label: '开源项目库',
      category: 'opensource',
      live: true,
      requiresKey: false,
      configured: true,
      description: '实时开源工具、框架与活跃项目星标趋势',
    },
    {
      id: 'arxiv_papers',
      label: '前沿学术预印本',
      category: 'academic',
      live: true,
      requiresKey: false,
      configured: true,
      description: '最新论文与科学探索动态',
    },
    {
      id: 'devto_articles',
      label: '工程实践专栏',
      category: 'community',
      live: true,
      requiresKey: false,
      configured: true,
      description: '一线开发者实战教程与避坑复盘',
    },
    {
      id: 'bocha',
      label: '中文增强搜索',
      category: 'web',
      live: true,
      requiresKey: true,
      configured: cfg.bochaApiKey.length > 0,
      description: '通过环境变量接入的中文网页精排检索',
    },
    {
      id: 'tavily',
      label: '深度研究搜索',
      category: 'web',
      live: true,
      requiresKey: true,
      configured: cfg.tavilyApiKey.length > 0,
      description: '面向研究型问答的实时网页正文摘录',
    },
    {
      id: 'serper',
      label: '全球精排搜索',
      category: 'web',
      live: true,
      requiresKey: true,
      configured: cfg.serperApiKey.length > 0,
      description: '高覆盖度全球网页结果聚合',
    },
  ];
}

const ZH_TO_EN_MAP: Array<[RegExp, string]> = [
  [/一人公司|超级个体/i, 'solopreneur one person company'],
  [/独立开发|独立制作/i, 'indie hacker developer'],
  [/人工智能|大模型|LLM|GPT/i, 'AI agent LLM'],
  [/创业|副业|商业模式|变现/i, 'startup business model'],
  [/开源|免费/i, 'open source tool'],
  [/艺术|美术|策展|装置/i, 'digital art installation'],
  [/咖啡|第三空间|书店/i, 'third wave coffee coworking'],
  [/科技|芯片|机器人|具身/i, 'robotics technology'],
  [/设计|建筑|空间/i, 'architecture spatial design'],
  [/旅游|城市|街区|漫步/i, 'urban exploration citywalk'],
  [/非遗|手作|陶艺|文创/i, 'craft design cultural creative'],
  [/健康|跑步|骑行|户外/i, 'outdoor running cycling community'],
  [/量化|投资|金融/i, 'quantitative finance'],
  [/自动化|工作流/i, 'workflow automation'],
  [/知识图谱/i, 'knowledge graph'],
  [/搜索|推理/i, 'reasoning search engine'],
];

const STOP_TOKENS = new Set([
  '的', '了', '和', '与', '在', '有', '是', '我', '你', '他', '想', '去', '做', '看', '先', '哪些', '什么', '怎么', '如何',
  '值得', '适合', '可以', '关于', '没有', '一下', '一些', '一个', '这个', '那个', '探索', '发现', '了解', '领域', '新事物',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'how', 'what', 'which', 'are', 'to', 'of', 'in',
]);

function decodeEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeHost(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./, '');
  } catch {
    return 'web';
  }
}

function normalizeUrlKey(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    u.hash = '';
    const dropParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'spm'];
    for (const p of dropParams) u.searchParams.delete(p);
    return u.toString().replace(/\/+$/, '').toLowerCase();
  } catch {
    return urlStr.trim().toLowerCase();
  }
}

function tokenizeQuery(query: string): string[] {
  const cleaned = query
    .replace(/[？?！!，,。；;：:（）()【】\[\]「」“”"'\s]+/g, ' ')
    .trim();
  const out = new Set<string>();
  for (const part of cleaned.split(' ')) {
    const t = part.trim();
    if (!t || STOP_TOKENS.has(t.toLowerCase())) continue;
    if (/^[a-zA-Z0-9._+-]{2,}$/.test(t)) {
      out.add(t.toLowerCase());
    } else if (t.length <= 6) {
      out.add(t);
    } else {
      // Split long Chinese clauses into overlapping 2-4 char n-grams for recall
      out.add(t.slice(0, 4));
      for (let i = 0; i < t.length - 1; i += 2) {
        const bi = t.slice(i, i + 2);
        if (!STOP_TOKENS.has(bi)) out.add(bi);
      }
      for (let i = 0; i < t.length - 2; i += 3) {
        const tri = t.slice(i, i + 3);
        if (tri.length >= 2) out.add(tri);
      }
    }
  }
  return Array.from(out).slice(0, 12);
}

function buildEnglishQuery(query: string, tokens: string[]): string {
  const parts: string[] = [];
  for (const [re, en] of ZH_TO_EN_MAP) {
    if (re.test(query)) parts.push(en.split(' ').slice(0, 2).join(' '));
    if (parts.length >= 2) break;
  }
  for (const t of tokens) {
    if (/^[a-z0-9._+-]{2,}$/i.test(t) && !parts.some((p) => p.toLowerCase().includes(t.toLowerCase()))) {
      parts.push(t);
    }
    if (parts.length >= 3) break;
  }
  const cityMatch = query.match(/杭州|上海|北京|成都|深圳|广州/);
  if (cityMatch && parts.length === 0) {
    const map: Record<string, string> = {
      杭州: 'Hangzhou',
      上海: 'Shanghai',
      北京: 'Beijing',
      成都: 'Chengdu',
      深圳: 'Shenzhen',
      广州: 'Guangzhou',
    };
    parts.push(map[cityMatch[0]] || 'China');
  }
  if (parts.length === 0) parts.push('AI agent');
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 42);
}

function freshnessDaysFrom(dateStr?: string): number | undefined {
  if (!dateStr) return undefined;
  const ts = Date.parse(dateStr);
  if (!Number.isFinite(ts)) return undefined;
  const diff = (Date.now() - ts) / (24 * 3600 * 1000);
  return Math.max(0, Math.round(diff));
}

function bigramSet(s: string): Set<string> {
  const norm = s.toLowerCase().replace(/[\s\p{P}]/gu, '');
  const set = new Set<string>();
  for (let i = 0; i < norm.length - 1; i++) {
    set.add(norm.slice(i, i + 2));
  }
  return set;
}

function jaccardSim(a: string, b: string): number {
  const sa = bigramSet(a);
  const sb = bigramSet(b);
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter += 1;
  return inter / (sa.size + sb.size - inter);
}

function computeRelevance(item: { title: string; snippet: string; publishedAt?: string; authorityScore: number; category: WebSourceCategory }, tokens: string[], englishTerms: string[]): number {
  const titleLower = item.title.toLowerCase();
  const bodyLower = item.snippet.toLowerCase();
  const matchTerms = [...tokens, ...englishTerms.filter((t) => t.length >= 3)];

  let hits = 0;
  let score = 0;
  for (const term of matchTerms) {
    const tl = term.toLowerCase();
    if (!tl || tl.length < 2) continue;
    const inTitle = titleLower.includes(tl);
    const inBody = bodyLower.includes(tl);
    if (inTitle) {
      hits += 1;
      score += 22;
    } else if (inBody) {
      hits += 1;
      score += 9;
    }
  }

  // Slight base score for curated/encyclopedic sources so valid cross-language results still surface cleanly
  const base = hits > 0 ? 34 : item.category === 'encyclopedia' || item.category === 'local_index' ? 28 : 8;
  const days = freshnessDaysFrom(item.publishedAt);
  const freshnessBonus = days === undefined ? 4 : days <= 7 ? 18 : days <= 30 ? 12 : days <= 180 ? 7 : 3;
  const authBonus = Math.round(item.authorityScore * 0.14);

  return Math.min(99, Math.max(10, Math.round(base + Math.min(score, 44) + freshnessBonus + authBonus)));
}

function hashKey(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36) + '_' + input.length.toString(36);
}

function upsertLocalIndex(items: WebSearchResultItem[]) {
  try {
    ensureSearchSchema();
    const db = getDb();
    const stmt = db.prepare(`
      INSERT INTO web_knowledge_index (
        url_hash, url, title, snippet, tokens_text, source_id, source_label, category,
        domain_host, published_at, authority_score, hit_count, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      ON CONFLICT(url_hash) DO UPDATE SET
        title = excluded.title,
        snippet = CASE WHEN length(excluded.snippet) > length(snippet) THEN excluded.snippet ELSE snippet END,
        hit_count = hit_count + 1,
        updated_at = excluded.updated_at
    `);
    const now = Date.now();
    for (const it of items) {
      if (!it.url || !/^https?:\/\//i.test(it.url) || it.sourceId === 'qijing_index') continue;
      const key = hashKey(normalizeUrlKey(it.url));
      const tokensText = `${it.title} ${it.snippet}`.toLowerCase().slice(0, 800);
      stmt.run(
        key,
        it.url,
        it.title.slice(0, 200),
        it.snippet.slice(0, 420),
        tokensText,
        it.sourceId,
        it.sourceLabel,
        it.category,
        it.domainHost,
        it.publishedAt || null,
        it.authorityScore,
        now,
      );
    }
  } catch (err) {
    console.warn('[meta-search] index upsert skipped:', err instanceof Error ? err.message : err);
  }
}

function getLocalIndexSize(): number {
  try {
    ensureSearchSchema();
    const db = getDb();
    const row = db.prepare('SELECT COUNT(*) as cnt FROM web_knowledge_index').get() as { cnt: number } | undefined;
    return Number(row?.cnt ?? 0);
  } catch {
    return 0;
  }
}

function searchLocalIndexAndIntel(tokens: string[], limit = 10): WebSearchResultItem[] {
  const results: WebSearchResultItem[] = [];
  try {
    ensureSearchSchema();
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM web_knowledge_index ORDER BY updated_at DESC LIMIT 200')
      .all() as Array<{
      url_hash: string;
      url: string;
      title: string;
      snippet: string;
      tokens_text: string;
      source_id: string;
      source_label: string;
      category: WebSourceCategory;
      domain_host: string;
      published_at: string | null;
      authority_score: number;
    }>;

    for (const r of rows) {
      const matched = tokens.some((t) => r.tokens_text.includes(t.toLowerCase()));
      if (!matched) continue;
      results.push({
        id: `idx_${r.url_hash}`,
        title: r.title,
        url: r.url,
        snippet: r.snippet,
        sourceId: 'qijing_index',
        sourceLabel: '栖境自建索引',
        category: 'local_index',
        publishedAt: r.published_at || undefined,
        freshnessDays: freshnessDaysFrom(r.published_at || undefined),
        relevanceScore: 0,
        authorityScore: Math.max(58, r.authority_score),
        domainHost: r.domain_host,
        isLive: false,
      });
    }
  } catch {
    // ignore index read failure
  }

  // Also recall curated 破界情报 items
  const intel = listIntelItems();
  for (const it of intel) {
    const hay = `${it.title} ${it.summary} ${it.highlight} ${(it.tags || []).join(' ')} ${it.city || ''}`.toLowerCase();
    const matched = tokens.some((t) => t.length >= 2 && hay.includes(t.toLowerCase()));
    if (!matched) continue;
    results.push({
      id: `intel_${it.id}`,
      title: it.title,
      url: it.url,
      snippet: `${it.highlight || it.summary}`.slice(0, 220),
      sourceId: 'qijing_index',
      sourceLabel: '栖境情报索引',
      category: 'local_index',
      publishedAt: it.createdAt,
      freshnessDays: freshnessDaysFrom(it.createdAt),
      relevanceScore: 0,
      authorityScore: 72,
      domainHost: safeHost(it.url),
      isLive: false,
    });
  }

  return results.slice(0, limit);
}

async function fetchGoogleNewsZh(query: string): Promise<WebSearchResultItem[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 ' + USER_AGENT },
    signal: AbortSignal.timeout(5500),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const xml = await resp.text();
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  return blocks.slice(0, 8).map((b, i) => {
    const title = decodeEntities((b.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] || '').trim());
    const link = decodeEntities((b.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '').trim());
    const desc = decodeEntities((b.match(/<description[^>]*>([\s\S]*?)<\/description>/)?.[1] || '').trim());
    const pubDate = (b.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '').trim();
    const source = decodeEntities((b.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || '').trim());
    const parsedIso = pubDate ? new Date(pubDate).toISOString() : undefined;
    return {
      id: `news_${hashKey(link || title)}_${i}`,
      title: title.slice(0, 140),
      url: link,
      snippet: (desc && desc !== title ? desc : `${source || '权威资讯源'}最新动态报道`).slice(0, 220),
      sourceId: 'live_news',
      sourceLabel: source ? `资讯 · ${source.slice(0, 8)}` : '实时资讯流',
      category: 'news' as const,
      publishedAt: parsedIso,
      freshnessDays: freshnessDaysFrom(parsedIso),
      relevanceScore: 0,
      authorityScore: 78,
      domainHost: safeHost(link),
      isLive: true,
    };
  }).filter((x) => x.title && /^https?:\/\//i.test(x.url));
}

async function fetchBingRss(query: string): Promise<WebSearchResultItem[]> {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&mkt=zh-CN`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 ' + USER_AGENT },
    signal: AbortSignal.timeout(5500),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const xml = await resp.text();
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  return blocks.slice(0, 8).map((b, i) => {
    const title = decodeEntities((b.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] || '').trim());
    const link = decodeEntities((b.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '').trim());
    const desc = decodeEntities((b.match(/<description[^>]*>([\s\S]*?)<\/description>/)?.[1] || '').trim());
    const pubDate = (b.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '').trim();
    const parsedIso = pubDate && Number.isFinite(Date.parse(pubDate)) ? new Date(pubDate).toISOString() : undefined;
    return {
      id: `bing_${hashKey(link || title)}_${i}`,
      title: title.slice(0, 140),
      url: link,
      snippet: desc.slice(0, 220),
      sourceId: 'bing_web',
      sourceLabel: '全网网页检索',
      category: 'web' as const,
      publishedAt: parsedIso,
      freshnessDays: freshnessDaysFrom(parsedIso),
      relevanceScore: 0,
      authorityScore: 72,
      domainHost: safeHost(link),
      isLive: true,
    };
  }).filter((x) => x.title && /^https?:\/\//i.test(x.url) && !/telegram\.org/i.test(x.domainHost));
}

async function fetchWiki(lang: 'zh' | 'en', query: string): Promise<WebSearchResultItem[]> {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=&format=json&srlimit=5`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    query?: { search?: Array<{ pageid: number; title: string; snippet: string; timestamp?: string }> };
  };
  return (data.query?.search || []).map((s) => {
    const pageUrl = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(s.title.replace(/ /g, '_'))}`;
    return {
      id: `${lang}wiki_${s.pageid}`,
      title: s.title,
      url: pageUrl,
      snippet: decodeEntities(s.snippet).slice(0, 220),
      sourceId: lang === 'zh' ? 'zh_wiki' : 'en_wiki',
      sourceLabel: lang === 'zh' ? '中文百科' : '国际百科',
      category: 'encyclopedia' as const,
      publishedAt: s.timestamp,
      freshnessDays: freshnessDaysFrom(s.timestamp),
      relevanceScore: 0,
      authorityScore: 86,
      domainHost: `${lang}.wikipedia.org`,
      isLive: true,
    };
  });
}

async function fetchHackerNews(enQuery: string): Promise<WebSearchResultItem[]> {
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(enQuery)}&tags=story&hitsPerPage=5`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    hits?: Array<{ objectID: string; title?: string; url?: string; points?: number; num_comments?: number; created_at?: string }>;
  };
  return (data.hits || [])
    .filter((h) => h.title)
    .map((h) => {
      const targetUrl = h.url || `https://news.ycombinator.com/item?id=${h.objectID}`;
      return {
        id: `hn_${h.objectID}`,
        title: String(h.title).slice(0, 140),
        url: targetUrl,
        snippet: `社区热度 ${h.points ?? 0} 赞 · ${h.num_comments ?? 0} 讨论 · 聚焦产品与技术前沿实践`,
        sourceId: 'hn_community',
        sourceLabel: '全球极客社区',
        category: 'community' as const,
        publishedAt: h.created_at,
        freshnessDays: freshnessDaysFrom(h.created_at),
        relevanceScore: 0,
        authorityScore: 76,
        domainHost: safeHost(targetUrl),
        isLive: true,
        metrics: `${h.points ?? 0}↑ ${h.num_comments ?? 0}评`,
      };
    });
}

async function fetchGithubRepos(enQuery: string): Promise<WebSearchResultItem[]> {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(enQuery)}&sort=stars&order=desc&per_page=5`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(5500),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    items?: Array<{
      id: number;
      full_name: string;
      html_url: string;
      description?: string;
      stargazers_count?: number;
      language?: string;
      pushed_at?: string;
    }>;
  };
  return (data.items || []).map((r) => ({
    id: `gh_${r.id}`,
    title: r.full_name,
    url: r.html_url,
    snippet: `${r.description || '活跃开源项目'}`.slice(0, 200),
    sourceId: 'github_repos',
    sourceLabel: '开源项目库',
    category: 'opensource' as const,
    publishedAt: r.pushed_at,
    freshnessDays: freshnessDaysFrom(r.pushed_at),
    relevanceScore: 0,
    authorityScore: 84,
    domainHost: 'github.com',
    isLive: true,
    metrics: `${(r.stargazers_count ?? 0).toLocaleString()} ★${r.language ? ` · ${r.language}` : ''}`,
  }));
}

async function fetchArxiv(enQuery: string): Promise<WebSearchResultItem[]> {
  const words = enQuery.split(/\s+/).filter((w) => w.length >= 2).slice(0, 2);
  const queryExpr = words.map((w) => `all:${encodeURIComponent(w)}`).join('+AND+');
  const url = `https://export.arxiv.org/api/query?search_query=${queryExpr}&sortBy=submittedDate&sortOrder=descending&max_results=4`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const xml = await resp.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  return entries.map((e, i) => {
    const title = decodeEntities((e.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').trim());
    const idUrl = (e.match(/<id>([\s\S]*?)<\/id>/)?.[1] || '').trim();
    const summary = decodeEntities((e.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || '').trim());
    const published = (e.match(/<published>([\s\S]*?)<\/published>/)?.[1] || '').trim();
    return {
      id: `arxiv_${hashKey(idUrl || title)}_${i}`,
      title: title.slice(0, 140),
      url: idUrl,
      snippet: summary.slice(0, 210),
      sourceId: 'arxiv_papers',
      sourceLabel: '前沿学术预印本',
      category: 'academic' as const,
      publishedAt: published || undefined,
      freshnessDays: freshnessDaysFrom(published || undefined),
      relevanceScore: 0,
      authorityScore: 90,
      domainHost: 'arxiv.org',
      isLive: true,
    };
  }).filter((x) => x.title && /^https?:\/\//i.test(x.url));
}

async function fetchDevTo(enQuery: string): Promise<WebSearchResultItem[]> {
  const tag = (enQuery.split(/\s+/)[0] || 'ai').toLowerCase().replace(/[^a-z0-9]/g, '') || 'ai';
  const url = `https://dev.to/api/articles?tag=${encodeURIComponent(tag)}&per_page=4`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(4500),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const items = (await resp.json()) as Array<{
    id: number;
    title: string;
    url: string;
    description?: string;
    published_at?: string;
    positive_reactions_count?: number;
  }>;
  return items.slice(0, 4).map((a) => ({
    id: `devto_${a.id}`,
    title: a.title.slice(0, 140),
    url: a.url,
    snippet: (a.description || '一线工程实践文章').slice(0, 200),
    sourceId: 'devto_articles',
    sourceLabel: '工程实践专栏',
    category: 'community' as const,
    publishedAt: a.published_at,
    freshnessDays: freshnessDaysFrom(a.published_at),
    relevanceScore: 0,
    authorityScore: 68,
    domainHost: 'dev.to',
    isLive: true,
    metrics: `${a.positive_reactions_count ?? 0} 赞`,
  }));
}

async function fetchTavily(query: string, apiKey: string): Promise<WebSearchResultItem[]> {
  const resp = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey, query, max_results: 6, search_depth: 'basic' }),
    signal: AbortSignal.timeout(7000),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    results?: Array<{ title: string; url: string; content: string; published_date?: string }>;
  };
  return (data.results || []).map((r, i) => ({
    id: `tav_${hashKey(r.url)}_${i}`,
    title: r.title.slice(0, 140),
    url: r.url,
    snippet: r.content.slice(0, 220),
    sourceId: 'tavily',
    sourceLabel: '深度研究搜索',
    category: 'web' as const,
    publishedAt: r.published_date,
    freshnessDays: freshnessDaysFrom(r.published_date),
    relevanceScore: 0,
    authorityScore: 88,
    domainHost: safeHost(r.url),
    isLive: true,
  }));
}

async function fetchSerper(query: string, apiKey: string): Promise<WebSearchResultItem[]> {
  const resp = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-KEY': apiKey },
    body: JSON.stringify({ q: query, gl: 'cn', hl: 'zh-cn', num: 6 }),
    signal: AbortSignal.timeout(7000),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    organic?: Array<{ title: string; link: string; snippet: string; date?: string }>;
  };
  return (data.organic || []).map((r, i) => ({
    id: `srp_${hashKey(r.link)}_${i}`,
    title: r.title.slice(0, 140),
    url: r.link,
    snippet: (r.snippet || '').slice(0, 220),
    sourceId: 'serper',
    sourceLabel: '全球精排搜索',
    category: 'web' as const,
    publishedAt: r.date && Number.isFinite(Date.parse(r.date)) ? new Date(r.date).toISOString() : undefined,
    relevanceScore: 0,
    authorityScore: 87,
    domainHost: safeHost(r.link),
    isLive: true,
  }));
}

async function fetchBocha(query: string, apiKey: string): Promise<WebSearchResultItem[]> {
  const resp = await fetch('https://api.bochaai.com/v1/web-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ query, summary: true, count: 6 }),
    signal: AbortSignal.timeout(7000),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    data?: { webPages?: { value?: Array<{ name: string; url: string; snippet?: string; summary?: string; datePublished?: string }> } };
  };
  return (data.data?.webPages?.value || []).map((r, i) => ({
    id: `bch_${hashKey(r.url)}_${i}`,
    title: r.name.slice(0, 140),
    url: r.url,
    snippet: (r.summary || r.snippet || '').slice(0, 220),
    sourceId: 'bocha',
    sourceLabel: '中文增强搜索',
    category: 'web' as const,
    publishedAt: r.datePublished,
    freshnessDays: freshnessDaysFrom(r.datePublished),
    relevanceScore: 0,
    authorityScore: 88,
    domainHost: safeHost(r.url),
    isLive: true,
  }));
}

async function fetchBilibiliVideos(query: string): Promise<WebSearchResultItem[]> {
  const url = `https://api.bilibili.com/x/web-interface/search/all/v2?keyword=${encodeURIComponent(query)}`;
  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      Referer: 'https://search.bilibili.com/',
    },
    signal: AbortSignal.timeout(5500),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    data?: {
      result?: Array<{
        result_type: string;
        data?: Array<{
          bvid?: string;
          aid?: number;
          arcurl?: string;
          title?: string;
          author?: string;
          description?: string;
          play?: number;
          duration?: string;
          pubdate?: number;
        }>;
      }>;
    };
  };
  const videoGroup = (data.data?.result || []).find((g) => g.result_type === 'video');
  const rows = videoGroup?.data || [];
  return rows.slice(0, 6).map((v, i) => {
    const cleanTitle = decodeEntities(String(v.title || 'B站视频')).slice(0, 120);
    const targetUrl = v.bvid
      ? `https://www.bilibili.com/video/${v.bvid}`
      : String(v.arcurl || '').replace(/^http:/, 'https:');
    const pubIso = v.pubdate ? new Date(v.pubdate * 1000).toISOString() : undefined;
    const playText =
      typeof v.play === 'number'
        ? v.play >= 10000
          ? `${(v.play / 10000).toFixed(1)}万播放`
          : `${v.play}播放`
        : '';
    return {
      id: `bili_${v.bvid || v.aid || i}`,
      title: cleanTitle,
      url: targetUrl,
      snippet: (decodeEntities(v.description || '') || `UP主：${v.author || '创作者'} · 实探/科普视频`).slice(0, 200),
      sourceId: 'bilibili_video',
      sourceLabel: v.author ? `B站 · ${v.author.slice(0, 8)}` : 'B站精选视频',
      category: 'video' as const,
      publishedAt: pubIso,
      freshnessDays: freshnessDaysFrom(pubIso),
      relevanceScore: 0,
      authorityScore: 80,
      domainHost: 'bilibili.com',
      isLive: true,
      metrics: [playText, v.duration].filter(Boolean).join(' · ') || undefined,
    };
  }).filter((x) => x.title && /^https?:\/\//i.test(x.url));
}

async function fetchWeChatArticles(query: string): Promise<WebSearchResultItem[]> {
  // Query Google News Chinese RSS scoped toward WeChat / deep Chinese columns (avoids Sogou CAPTCHA)
  const q = `${query} (微信公众号 OR 公众号 OR 深度解读)`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 ' + USER_AGENT },
    signal: AbortSignal.timeout(5500),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const xml = await resp.text();
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  return blocks.slice(0, 6).map((b, i) => {
    const title = decodeEntities((b.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] || '').trim());
    const link = decodeEntities((b.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '').trim());
    const desc = decodeEntities((b.match(/<description[^>]*>([\s\S]*?)<\/description>/)?.[1] || '').trim());
    const pubDate = (b.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '').trim();
    const source = decodeEntities((b.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || '').trim());
    const parsedIso = pubDate ? new Date(pubDate).toISOString() : undefined;
    return {
      id: `wx_${hashKey(link || title)}_${i}`,
      title: title.slice(0, 140),
      url: link,
      snippet: (desc && desc !== title ? desc : `${source || '公众号/深度专栏'}专题文章`).slice(0, 220),
      sourceId: 'wechat_articles',
      sourceLabel: source ? `文章 · ${source.slice(0, 8)}` : '公众号与专栏',
      category: 'article' as const,
      publishedAt: parsedIso,
      freshnessDays: freshnessDaysFrom(parsedIso),
      relevanceScore: 0,
      authorityScore: 76,
      domainHost: safeHost(link),
      isLive: true,
    };
  }).filter((x) => x.title && /^https?:\/\//i.test(x.url));
}

function buildMetrics(items: WebSearchResultItem[], totalRaw: number): MetaSearchMetrics {
  const bySource = new Map<string, { sourceId: string; label: string; category: WebSourceCategory; count: number }>();
  let freshCount = 0;
  let relSum = 0;

  const bucketCounts = { '7天内': 0, '30天内': 0, '半年内': 0, '更早/常青': 0 };

  for (const it of items) {
    const key = it.category;
    const prev = bySource.get(key) || {
      sourceId: key,
      label:
        key === 'news'
          ? '实时资讯'
          : key === 'video'
          ? 'B站视频'
          : key === 'article'
          ? '公众号/文章'
          : key === 'encyclopedia'
          ? '权威百科'
          : key === 'opensource'
          ? '开源项目'
          : key === 'community'
          ? '极客社区'
          : key === 'academic'
          ? '学术论文'
          : key === 'local_index'
          ? '自建索引'
          : '全网网页',
      category: key,
      count: 0,
    };
    prev.count += 1;
    bySource.set(key, prev);

    relSum += it.relevanceScore;
    if (it.freshnessDays !== undefined && it.freshnessDays <= 30) freshCount += 1;
    if (it.freshnessDays === undefined || it.freshnessDays > 180) bucketCounts['更早/常青'] += 1;
    else if (it.freshnessDays <= 7) bucketCounts['7天内'] += 1;
    else if (it.freshnessDays <= 30) bucketCounts['30天内'] += 1;
    else bucketCounts['半年内'] += 1;
  }

  const total = items.length || 1;
  // Normalized Shannon entropy across source categories (0-100 diversity score)
  let entropy = 0;
  const maxCats = Math.max(2, bySource.size);
  for (const s of bySource.values()) {
    const p = s.count / total;
    entropy -= p * Math.log2(p);
  }
  const diversityScore = bySource.size <= 1 ? 25 : Math.min(99, Math.round((entropy / Math.log2(maxCats)) * 100));

  return {
    totalRaw,
    totalUnique: items.length,
    freshRatioPct: Math.round((freshCount / total) * 100),
    diversityScore,
    avgRelevance: Math.round(relSum / total),
    indexSize: getLocalIndexSize(),
    sourceMix: Array.from(bySource.values())
      .map((s) => ({ ...s, pct: Math.round((s.count / total) * 100) }))
      .sort((a, b) => b.count - a.count),
    freshnessBuckets: Object.entries(bucketCounts).map(([bucket, count]) => ({ bucket, count })),
  };
}

export async function runMetaWebSearch(options: {
  query: string;
  city?: string;
  sources?: string[];
  limit?: number;
  bypassCache?: boolean;
}): Promise<MetaSearchResponse> {
  ensureSearchSchema();
  const startedAt = Date.now();
  const rawQuery = options.query.trim();
  const cityPrefix = options.city && !rawQuery.includes(options.city) ? `${options.city} ` : '';
  const searchQuery = `${cityPrefix}${rawQuery}`.trim().slice(0, 140);
  const tokens = tokenizeQuery(rawQuery);
  const englishQuery = buildEnglishQuery(rawQuery, tokens);
  const englishTerms = englishQuery.toLowerCase().split(/\s+/).filter((w) => w.length >= 2);
  const limit = Math.min(28, Math.max(6, options.limit ?? 18));

  const allowed = options.sources && options.sources.length > 0 ? new Set(options.sources) : null;
  const useSource = (id: string) => !allowed || allowed.has(id);

  const cacheKey = hashKey(`${searchQuery.toLowerCase()}|${allowed ? [...allowed].sort().join(',') : 'all'}|${limit}`);

  if (!options.bypassCache) {
    try {
      const db = getDb();
      const row = db
        .prepare('SELECT payload_json, created_at FROM web_search_cache WHERE cache_key = ?')
        .get(cacheKey) as { payload_json: string; created_at: number } | undefined;
      if (row && Date.now() - row.created_at < CACHE_TTL_MS) {
        const cached = JSON.parse(row.payload_json) as MetaSearchResponse;
        return {
          ...cached,
          cacheHit: true,
          latencyMs: Date.now() - startedAt,
          engines: cached.engines.map((e) => ({ ...e, status: e.status === 'ok' ? 'cached' : e.status })),
        };
      }
    } catch {
      // cache read miss
    }
  }

  const cfg = getConfig();
  const engineJobs: Array<{
    sourceId: string;
    sourceLabel: string;
    category: WebSourceCategory;
    enabled: boolean;
    fn: () => Promise<WebSearchResultItem[]>;
  }> = [
    {
      sourceId: 'qijing_index',
      sourceLabel: '栖境自建索引',
      category: 'local_index',
      enabled: useSource('qijing_index'),
      fn: async () => searchLocalIndexAndIntel(tokens, 8),
    },
    {
      sourceId: 'bilibili_video',
      sourceLabel: 'B站精选视频',
      category: 'video',
      enabled: useSource('bilibili_video'),
      fn: () => fetchBilibiliVideos(searchQuery),
    },
    {
      sourceId: 'wechat_articles',
      sourceLabel: '公众号与深度文章',
      category: 'article',
      enabled: useSource('wechat_articles'),
      fn: () => fetchWeChatArticles(searchQuery),
    },
    {
      sourceId: 'live_news',
      sourceLabel: '实时资讯流',
      category: 'news',
      enabled: useSource('live_news'),
      fn: () => fetchGoogleNewsZh(searchQuery),
    },
    {
      sourceId: 'bing_web',
      sourceLabel: '全网网页检索',
      category: 'web',
      enabled: useSource('bing_web'),
      fn: () => fetchBingRss(searchQuery),
    },
    {
      sourceId: 'zh_wiki',
      sourceLabel: '中文百科',
      category: 'encyclopedia',
      enabled: useSource('zh_wiki'),
      fn: () => fetchWiki('zh', tokens.slice(0, 3).join(' ') || rawQuery),
    },
    {
      sourceId: 'en_wiki',
      sourceLabel: '国际百科',
      category: 'encyclopedia',
      enabled: useSource('en_wiki'),
      fn: () => fetchWiki('en', englishQuery),
    },
    {
      sourceId: 'hn_community',
      sourceLabel: '全球极客社区',
      category: 'community',
      enabled: useSource('hn_community'),
      fn: () => fetchHackerNews(englishQuery),
    },
    {
      sourceId: 'github_repos',
      sourceLabel: '开源项目库',
      category: 'opensource',
      enabled: useSource('github_repos'),
      fn: () => fetchGithubRepos(englishQuery),
    },
    {
      sourceId: 'arxiv_papers',
      sourceLabel: '前沿学术预印本',
      category: 'academic',
      enabled: useSource('arxiv_papers'),
      fn: () => fetchArxiv(englishQuery),
    },
    {
      sourceId: 'devto_articles',
      sourceLabel: '工程实践专栏',
      category: 'community',
      enabled: useSource('devto_articles'),
      fn: () => fetchDevTo(englishQuery),
    },
    {
      sourceId: 'bocha',
      sourceLabel: '中文增强搜索',
      category: 'web',
      enabled: useSource('bocha') && cfg.bochaApiKey.length > 0,
      fn: () => fetchBocha(searchQuery, cfg.bochaApiKey),
    },
    {
      sourceId: 'tavily',
      sourceLabel: '深度研究搜索',
      category: 'web',
      enabled: useSource('tavily') && cfg.tavilyApiKey.length > 0,
      fn: () => fetchTavily(searchQuery, cfg.tavilyApiKey),
    },
    {
      sourceId: 'serper',
      sourceLabel: '全球精排搜索',
      category: 'web',
      enabled: useSource('serper') && cfg.serperApiKey.length > 0,
      fn: () => fetchSerper(searchQuery, cfg.serperApiKey),
    },
  ];

  const engines: EngineExecutionStat[] = [];
  const allRaw: WebSearchResultItem[] = [];

  await Promise.all(
    engineJobs.map(async (job) => {
      if (!job.enabled) {
        engines.push({
          sourceId: job.sourceId,
          sourceLabel: job.sourceLabel,
          category: job.category,
          status: 'skipped',
          latencyMs: 0,
          rawCount: 0,
          keptCount: 0,
        });
        return;
      }
      const t0 = Date.now();
      try {
        const res = await job.fn();
        allRaw.push(...res);
        engines.push({
          sourceId: job.sourceId,
          sourceLabel: job.sourceLabel,
          category: job.category,
          status: res.length > 0 ? 'ok' : 'empty',
          latencyMs: Date.now() - t0,
          rawCount: res.length,
          keptCount: 0,
        });
      } catch (err) {
        console.warn(`[meta-search] ${job.sourceId} skipped:`, err instanceof Error ? err.message : err);
        engines.push({
          sourceId: job.sourceId,
          sourceLabel: job.sourceLabel,
          category: job.category,
          status: 'error',
          latencyMs: Date.now() - t0,
          rawCount: 0,
          keptCount: 0,
        });
      }
    }),
  );

  // Score, deduplicate by URL & title similarity, diversify sources
  const scored = allRaw.map((item) => ({
    ...item,
    relevanceScore: computeRelevance(item, tokens, englishTerms),
  }));
  scored.sort((a, b) => b.relevanceScore - a.relevanceScore);

  const seenUrls = new Set<string>();
  const kept: WebSearchResultItem[] = [];
  const catCount = new Map<WebSourceCategory, number>();

  for (const it of scored) {
    // Filter out clearly irrelevant bing fallback noise
    if (it.sourceId === 'bing_web' && it.relevanceScore < 42) continue;
    const normUrl = normalizeUrlKey(it.url);
    if (seenUrls.has(normUrl)) continue;
    if (kept.some((prev) => jaccardSim(prev.title, it.title) > 0.72)) continue;
    const cc = catCount.get(it.category) || 0;
    if (cc >= 5 && kept.length >= 10) continue; // enforce source diversity
    seenUrls.add(normUrl);
    catCount.set(it.category, cc + 1);
    kept.push(it);
    if (kept.length >= limit) break;
  }

  for (const st of engines) {
    st.keptCount = kept.filter((k) => k.sourceId === st.sourceId).length;
  }
  engines.sort((a, b) => b.keptCount - a.keptCount || a.latencyMs - b.latencyMs);

  // Feed fresh live results back into our self-owned persistent search index
  upsertLocalIndex(kept.filter((k) => k.isLive));

  const response: MetaSearchResponse = {
    query: rawQuery,
    expandedTerms: tokens,
    englishQuery,
    latencyMs: Date.now() - startedAt,
    cacheHit: false,
    engines,
    items: kept,
    metrics: buildMetrics(kept, allRaw.length),
    searchedAt: new Date().toISOString(),
  };

  try {
    const db = getDb();
    db.prepare(
      'INSERT OR REPLACE INTO web_search_cache (cache_key, query, payload_json, created_at) VALUES (?, ?, ?, ?)',
    ).run(cacheKey, searchQuery, JSON.stringify(response), Date.now());
  } catch {
    // cache write failure non-fatal
  }

  return response;
}
