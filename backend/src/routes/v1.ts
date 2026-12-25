import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { UPLOADS_DIR, getConfig, isDeepSeekEnabled, isQianyuEnabled } from '../config.js';
import { QIANYU_CAPABILITIES } from '../amap/qianyuClient.js';
import { qianyuRouter } from './qianyu.js';
import {
  deleteReasoningHistory,
  getReasoningHistoryById,
  listReasoningHistory,
  runReasoningExploration,
  type ReasoningMode,
} from '../engines/reasoningEngine.js';
import { listSearchSources, runMetaWebSearch } from '../engines/webSearchEngine.js';
import { runCityMateAgent } from '../agent/orchestrator.js';
import {
  addIntelItem,
  getIntelSyncStatus,
  listIntelItems,
  refreshLiveIntel,
  type IntelCategory,
  listVaultItems,
  addToVault,
  removeFromVault,
} from '../intelHub.js';
import { synthesizeNeuralSpeech } from '../voiceTts.js';
import {
  clearAgentMemory,
  getAgentUserMemory,
  listAgentChatHistory,
} from '../agent/memoryStore.js';
import {
  getMultiModeEta,
  getUserPresence,
  listCityChatMessages,
  postCityChatMessage,
  realtimeBus,
  scanNearbyRadar,
  upsertUserPresence,
} from '../radarHub.js';
import {
  runComprehensiveAnalysis,
  runPersonalizedRecommendations,
} from '../engines/unifiedRecommendEngine.js';
import {
  toolGetWeather,
  toolNearbyPlaces,
  toolPlanRoute,
  toolSearchPlaces,
} from '../agent/tools.js';
import { getAmapPoiDetail } from '../amap/client.js';
import { generateSessionToken, hashPassword, verifyPassword } from '../auth.js';
import {
  DEFAULT_AVATAR_CONFIG,
  createActivityRecord,
  createTripRecord,
  getActivityById,
  getUserAvatarConfig,
  getUserFullProfile,
  joinActivityRecord,
  leaveActivityRecord,
  addCommunityComment,
  likeCommunityComment,
  listActivities,
  listActivityMembers,
  listCommunityComments,
  listMomentPosts,
  listPublicMapUsers,
  listTrips,
  recommendPartners,
  saveUserAvatarConfig,
  updateUserFullProfile,
} from '../citymateDb.js';
import {
  createSessionRecord,
  createUserAccount,
  deleteSessionRecord,
  findUserRecordByEmail,
  getDb,
} from '../db.js';
import type { ActivityCategory, AvatarConfig } from '../types.js';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;

function requireAuth(req: Request, res: Response): number | null {
  if (!req.user) {
    res.status(401).json({ error: '请先登录 CityMate 账号' });
    return null;
  }
  return req.user.id;
}

const CITY_FALLBACK_CENTERS: Record<string, { lng: number; lat: number }> = {
  杭州: { lng: 120.1551, lat: 30.2588 },
  上海: { lng: 121.4737, lat: 31.2304 },
  北京: { lng: 116.4074, lat: 39.9042 },
  成都: { lng: 104.0668, lat: 30.5728 },
  广州: { lng: 113.2644, lat: 23.1291 },
  深圳: { lng: 114.0579, lat: 22.5431 },
};

export function createV1Router(): Router {
  const router = Router();
  const authLimiter = createRateLimiter({ name: 'auth', windowMs: 5 * 60_000, max: 20, message: '登录或注册过于频繁，请稍后再试' });
  const chatLimiter = createRateLimiter({ name: 'agent_chat', windowMs: 60_000, max: 24, message: '对话太快啦，稍等片刻再继续问我' });
  const searchLimiter = createRateLimiter({ name: 'web_search', windowMs: 60_000, max: 20, message: '搜索请求过于频繁，请稍后再试' });
  const reasoningLimiter = createRateLimiter({ name: 'reasoning', windowMs: 60_000, max: 10, message: '探索分析请求过于频繁，请稍候再试' });
  const analysisLimiter = createRateLimiter({ name: 'analysis', windowMs: 60_000, max: 24, message: '分析请求过于频繁，请稍后再试' });
  const ttsLimiter = createRateLimiter({ name: 'tts', windowMs: 60_000, max: 35, message: '语音播报请求过于频繁，请稍后再试' });

  router.use('/admin', (req, res, next) => {
    if (!requireAuth(req, res)) return;
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: '需要管理员权限' });
      return;
    }
    next();
  });

  // ================== Auth ==================
  router.post('/auth/register', authLimiter, (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const displayName = String(req.body?.displayName || '').trim();
    const role = req.body?.role === 'commercial' ? 'commercial' : 'explorer';
    const defaultCity = String(req.body?.defaultCity || '杭州').trim() || '杭州';
    const interests = Array.isArray(req.body?.interests) ? req.body.interests.map(String) : ['摄影', '咖啡社交'];

    if (!email || !email.includes('@')) {
      res.status(400).json({ error: '请输入有效邮箱' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: '密码长度至少 6 位' });
      return;
    }
    if (!displayName) {
      res.status(400).json({ error: '请输入昵称' });
      return;
    }
    if (findUserRecordByEmail(email)) {
      res.status(409).json({ error: '该邮箱已注册' });
      return;
    }

    const user = createUserAccount({
      email,
      displayName,
      role,
      passwordHash: hashPassword(password),
      defaultCity,
    });
    updateUserFullProfile(user.id, { residentCity: defaultCity, interests });
    saveUserAvatarConfig(user.id, DEFAULT_AVATAR_CONFIG);

    const token = generateSessionToken();
    createSessionRecord(token, user.id, SESSION_TTL_MS);
    res.status(201).json({ token, user: getUserFullProfile(user.id) });
  });

  router.post('/auth/login', authLimiter, (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const found = findUserRecordByEmail(email);
    if (!found || !verifyPassword(password, found.passwordHash)) {
      res.status(401).json({ error: '邮箱或密码错误' });
      return;
    }
    const full = getUserFullProfile(found.id);
    if (full?.status === 'banned') {
      res.status(403).json({ error: '该账号已被平台限制登录' });
      return;
    }
    const token = generateSessionToken();
    createSessionRecord(token, found.id, SESSION_TTL_MS);
    res.json({ token, user: full });
  });

  router.post('/auth/demo', (req, res) => {
    if (req.body?.role === 'admin') {
      res.status(403).json({ error: '管理员账号必须使用密码登录' });
      return;
    }
    const role = req.body?.role === 'commercial' ? 'commercial' : 'explorer';
    const email = role === 'commercial' ? 'merchant@qianyu.map' : 'explorer@qianyu.map';
    const found = findUserRecordByEmail(email);
    if (!found) {
      res.status(404).json({ error: '演示账号未初始化' });
      return;
    }
    const token = generateSessionToken();
    createSessionRecord(token, found.id, SESSION_TTL_MS);
    res.json({ token, user: getUserFullProfile(found.id) });
  });

  router.post('/auth/logout', (req, res) => {
    if (req.sessionToken) deleteSessionRecord(req.sessionToken);
    res.json({ ok: true });
  });

  // ================== Users & Map Public Avatars ==================
  router.get('/users/me', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    res.json({ user: getUserFullProfile(uid) });
  });

  router.patch('/users/me', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const updated = updateUserFullProfile(uid, req.body || {});
    res.json({ user: updated });
  });

  router.get('/users/:id', (req, res) => {
    const id = Number(req.params.id);
    const profile = getUserFullProfile(id);
    if (!profile) {
      res.status(404).json({ error: '用户不存在' });
      return;
    }
    res.json({ user: profile });
  });

  router.get('/map/users', (req, res) => {
    const city = typeof req.query.city === 'string' ? req.query.city : undefined;
    res.json({ users: listPublicMapUsers(city) });
  });

  // ================== Avatar Studio ==================
  router.get('/avatar/assets', (_req, res) => {
    res.json({
      assets: {
        bodyTypes: [
          { id: 'slim', label: '纤细少年/少女' },
          { id: 'standard', label: '标准日系' },
          { id: 'athletic', label: '活力运动' },
        ],
        faceShapes: [
          { id: 'oval', label: '鹅蛋脸' },
          { id: 'round', label: '元气圆脸' },
          { id: 'sharp', label: '精致瓜子脸' },
        ],
        skinTones: ['#FFF0E5', '#FDE2D2', '#F5CFA8', '#E5B887'],
        eyes: [
          { id: 'sparkle', label: '星辰大眼' },
          { id: 'calm', label: '清冷丹凤' },
          { id: 'cat', label: '灵动猫眼' },
          { id: 'gentle', label: '温柔下垂眼' },
        ],
        eyebrows: [
          { id: 'natural', label: '自然眉' },
          { id: 'arch', label: '英气挑眉' },
          { id: 'soft', label: '温柔平眉' },
        ],
        mouths: [
          { id: 'smile', label: '元气微笑' },
          { id: 'grin', label: '露齿笑' },
          { id: 'cat_mouth', label: '猫猫嘴 :3' },
          { id: 'cool', label: '酷酷浅笑' },
        ],
        frontHairs: [
          { id: 'bangs', label: '齐刘海' },
          { id: 'side_part', label: '偏分斜刘海' },
          { id: 'airy', label: '空气感刘海' },
          { id: 'spiky', label: '碎发少年' },
          { id: 'curtain', label: '八字刘海' },
        ],
        backHairs: [
          { id: 'short', label: '利落短发' },
          { id: 'bob', label: '日系波波头' },
          { id: 'long_straight', label: '黑长直' },
          { id: 'ponytail', label: '高马尾' },
          { id: 'twin_tails', label: '双马尾' },
        ],
        hairColors: ['#2B2D42', '#3B2F2F', '#9D174D', '#1D4ED8', '#0F766E', '#D97706', '#7C3AED', '#E2E8F0'],
        tops: [
          { id: 'hoodie', label: '潮流卫衣' },
          { id: 'shirt', label: 'Citywalk衬衫' },
          { id: 'tee', label: '印花T恤' },
          { id: 'knit', label: '针织毛衣' },
          { id: 'sailor', label: '学院水手服' },
        ],
        topColors: ['#2563EB', '#EC4899', '#0F766E', '#EA580C', '#334155', '#7C3AED', '#F59E0B'],
        bottoms: [
          { id: 'jeans', label: '直筒牛仔裤' },
          { id: 'shorts', label: '工装短裤' },
          { id: 'skirt', label: '百褶短裙' },
          { id: 'cargo', label: '机能工装裤' },
        ],
        coats: [
          { id: 'none', label: '无外套' },
          { id: 'trench', label: '长款风衣' },
          { id: 'denim_jacket', label: '牛仔夹克' },
          { id: 'cardigan', label: '针织开衫' },
        ],
        shoes: [
          { id: 'sneakers', label: '运动板鞋' },
          { id: 'boots', label: '马丁靴' },
          { id: 'loafers', label: '乐福鞋' },
        ],
        hats: [
          { id: 'none', label: '无帽子' },
          { id: 'beret', label: '画家贝雷帽' },
          { id: 'cap', label: '棒球帽' },
          { id: 'beanie', label: '针织冷帽' },
        ],
        glasses: [
          { id: 'none', label: '无眼镜' },
          { id: 'round', label: '圆框眼镜' },
          { id: 'square', label: '方框眼镜' },
          { id: 'sunglasses', label: '潮流墨镜' },
        ],
        earrings: [
          { id: 'none', label: '无耳饰' },
          { id: 'stud', label: '银质耳钉' },
          { id: 'hoop', label: '极简耳环' },
        ],
        bags: [
          { id: 'none', label: '无背包' },
          { id: 'crossbody', label: '斜挎帆布包' },
          { id: 'backpack', label: '双肩旅行包' },
          { id: 'camera_bag', label: '复古相机包' },
        ],
        accessories: [
          { id: 'none', label: '无装饰' },
          { id: 'camera', label: '挂脖胶片机' },
          { id: 'headphones', label: '头戴耳机' },
          { id: 'scarf', label: '格纹围巾' },
        ],
        bgColors: ['#DBEAFE', '#FCE7F3', '#CCFBF1', '#FEF3C7', '#E0E7FF', '#F1F5F9'],
      },
      compatibilityRules: [
        { ifHat: 'cap', conflictBackHair: ['twin_tails', 'ponytail'], note: '戴棒球帽时自动收束高马尾/双马尾，避免穿模' },
        { ifHat: 'beanie', conflictBackHair: ['ponytail'], note: '戴针织冷帽时自动调整发顶高度' },
      ],
    });
  });

  router.get('/avatar/config', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    res.json({ config: getUserAvatarConfig(uid) });
  });

  router.put('/avatar/config', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const saved = saveUserAvatarConfig(uid, req.body as Partial<AvatarConfig>);
    res.json({ config: saved });
  });

  router.get('/avatar/outfits', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const db = getDb();
    const rows = db
      .prepare('SELECT id, name, config_json, created_at FROM avatar_outfits WHERE user_id = ? ORDER BY id DESC')
      .all(uid) as Array<{ id: number; name: string; config_json: string; created_at: string }>;
    res.json({
      outfits: rows.map((r) => ({
        id: r.id,
        name: r.name,
        config: JSON.parse(r.config_json),
        createdAt: r.created_at,
      })),
    });
  });

  router.post('/avatar/outfits', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const name = String(req.body?.name || '我的穿搭方案').trim();
    const config = req.body?.config || getUserAvatarConfig(uid);
    const db = getDb();
    const now = new Date().toISOString();
    const r = db
      .prepare('INSERT INTO avatar_outfits (user_id, name, config_json, created_at) VALUES (?, ?, ?, ?)')
      .run(uid, name, JSON.stringify(config), now);
    res.status(201).json({ id: Number(r.lastInsertRowid), name, config, createdAt: now });
  });

  // ================== Places (Amap Wrapper) ==================
  router.get('/places', async (req, res) => {
    const q = String(req.query.q || '景点').trim();
    const city = String(req.query.city || '杭州').trim();
    const result = await toolSearchPlaces({ keywords: q, city, limit: 12 });
    res.json({ places: result.data, summary: result.summary });
  });

  router.get('/places/nearby', async (req, res) => {
    const lng = Number(req.query.lng || 120.1551);
    const lat = Number(req.query.lat || 30.2588);
    const keywords = String(req.query.keywords || '');
    const radius = Number(req.query.radius || 2000);
    const city = String(req.query.city || '杭州');
    const result = await toolNearbyPlaces({ lng, lat, keywords, radius, city });
    res.json({ places: result.data, summary: result.summary });
  });

  router.get('/places/route', async (req, res) => {
    const origLng = Number(req.query.origLng);
    const origLat = Number(req.query.origLat);
    const destLng = Number(req.query.destLng);
    const destLat = Number(req.query.destLat);
    const mode = (String(req.query.mode || 'transit') as 'walking' | 'bicycling' | 'driving' | 'transit');
    const city = String(req.query.city || '杭州');
    if (![origLng, origLat, destLng, destLat].every(Number.isFinite)) {
      res.status(400).json({ error: '缺少有效的起终点坐标' });
      return;
    }
    const result = await toolPlanRoute({
      origin: { lng: origLng, lat: origLat },
      destination: { lng: destLng, lat: destLat },
      mode,
      city,
    });
    res.json({ route: result.data, summary: result.summary });
  });

  router.get('/places/weather', async (req, res) => {
    const city = String(req.query.city || '杭州');
    const result = await toolGetWeather({ city });
    res.json({ weather: result.data, summary: result.summary });
  });

  router.get('/places/:id', async (req, res) => {
    const detail = await getAmapPoiDetail(req.params.id, { lng: 120.1551, lat: 30.2588 });
    if (!detail) {
      res.status(404).json({ error: '未找到该地点', place: null });
      return;
    }
    res.json({ place: detail });
  });

  // ================== Activities ==================
  router.get('/activities', (req, res) => {
    const items = listActivities({
      city: typeof req.query.city === 'string' ? req.query.city : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      keyword: typeof req.query.q === 'string' ? req.query.q : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      viewerUserId: req.user?.id,
    });
    res.json({ activities: items });
  });

  router.post('/activities', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const b = req.body || {};
    if (!b.title || !b.placeName || !b.city) {
      res.status(400).json({ error: '请填写活动标题、地点和城市' });
      return;
    }
    const created = createActivityRecord(uid, {
      title: String(b.title),
      category: (b.category as ActivityCategory) || '旅游',
      timeType: b.timeType || 'short',
      description: String(b.description || '欢迎同频朋友一起参加！'),
      placeName: String(b.placeName),
      poiId: String(b.poiId || ''),
      city: String(b.city),
      address: String(b.address || b.placeName),
      lng: Number(b.lng || 120.1551),
      lat: Number(b.lat || 30.2588),
      startTime: String(b.startTime || `${new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)} 14:00`),
      endTime: String(b.endTime || `${new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)} 17:30`),
      capacity: Number(b.capacity || 6),
      budgetPerPerson: Number(b.budgetPerPerson || 50),
      conditions: String(b.conditions || '友善守时，AA制'),
      isPaid: Boolean(b.isPaid),
      price: Number(b.price || 0),
      needsApproval: Boolean(b.needsApproval),
      contactInfo: String(b.contactInfo || '活动群内联系'),
      isMerchantActivity: req.user?.role === 'commercial' && Boolean(b.isMerchantActivity),
    });
    res.status(201).json({ activity: created });
  });

  router.get('/activities/:id', (req, res) => {
    const id = Number(req.params.id);
    const act = getActivityById(id, req.user?.id);
    if (!act) {
      res.status(404).json({ error: '活动不存在' });
      return;
    }
    const members = listActivityMembers(id);
    const db = getDb();
    const reviews = db
      .prepare(
        `SELECT r.id, r.rating, r.comment, r.created_at, u.display_name
         FROM activity_reviews r JOIN users u ON u.id = r.user_id
         WHERE r.activity_id = ? ORDER BY r.id DESC`
      )
      .all(id);
    res.json({ activity: act, members, reviews });
  });

  router.post('/activities/:id/join', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const id = Number(req.params.id);
    const result = joinActivityRecord(id, uid);
    if (!result.ok) {
      res.status(400).json({ error: result.message });
      return;
    }
    res.json({ ...result, activity: getActivityById(id, uid), members: listActivityMembers(id) });
  });

  router.post('/activities/:id/leave', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const id = Number(req.params.id);
    const ok = leaveActivityRecord(id, uid);
    res.json({ ok, activity: getActivityById(id, uid), members: listActivityMembers(id) });
  });

  router.post('/activities/:id/members/:memberId/review', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const actId = Number(req.params.id);
    const memberId = Number(req.params.memberId);
    const decision = req.body?.status === 'rejected' ? 'rejected' : 'approved';
    const act = getActivityById(actId, uid);
    if (!act || act.creatorId !== uid) {
      res.status(403).json({ error: '仅活动发起人可审核成员' });
      return;
    }
    const db = getDb();
    db.prepare('UPDATE activity_members SET status = ? WHERE id = ? AND activity_id = ?').run(
      decision,
      memberId,
      actId
    );
    res.json({ ok: true, members: listActivityMembers(actId) });
  });

  router.post('/activities/:id/reviews', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const actId = Number(req.params.id);
    const rating = Math.min(5, Math.max(1, Number(req.body?.rating || 5)));
    const comment = String(req.body?.comment || '').trim();
    if (!comment) {
      res.status(400).json({ error: '请填写评价内容' });
      return;
    }
    const db = getDb();
    db.prepare(
      'INSERT INTO activity_reviews (activity_id, user_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(actId, uid, rating, comment, new Date().toISOString());
    res.status(201).json({ ok: true });
  });

  // ================== Partner Matching & Social ==================
  router.get('/matching/recommendations', (req, res) => {
    const uid = req.user?.id ?? 0;
    const city = typeof req.query.city === 'string' && req.query.city ? req.query.city : undefined;
    const interest = typeof req.query.interest === 'string' && req.query.interest ? req.query.interest : undefined;
    const maxBudget = req.query.maxBudget ? Number(req.query.maxBudget) : undefined;
    const list = recommendPartners(uid, { city, interest, maxBudget });
    res.json({ recommendations: list });
  });

  router.post('/matching/requests', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const targetUserId = Number(req.body?.targetUserId);
    const note = String(req.body?.note || '你好，看到我们兴趣很同频，想约一起探索城市！');
    if (!targetUserId || targetUserId === uid) {
      res.status(400).json({ error: '无效的目标用户' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO user_relations (from_user_id, to_user_id, relation_type, status, note, created_at)
       VALUES (?, ?, 'partner_request', 'pending', ?, ?)
       ON CONFLICT(from_user_id, to_user_id, relation_type) DO UPDATE SET status = 'pending', note = excluded.note`
    ).run(uid, targetUserId, note, now);

    const me = getUserFullProfile(uid);
    db.prepare(
      `INSERT INTO notifications (user_id, title, body, category, is_read, created_at)
       VALUES (?, '收到新的搭子同行申请', ?, 'social', 0, ?)`
    ).run(targetUserId, `${me?.displayName ?? '有伙伴'} 向你发起同行申请：${note}`, now);

    // Ensure direct conversation exists so they can chat
    const convs = db
      .prepare(`SELECT id, participant_ids_json FROM conversations WHERE type = 'direct'`)
      .all() as Array<{ id: number; participant_ids_json: string }>;
    let conv = convs.find((c) => {
      const ids = JSON.parse(c.participant_ids_json) as number[];
      return ids.includes(uid) && ids.includes(targetUserId);
    });
    if (!conv) {
      const target = getUserFullProfile(targetUserId);
      const r = db
        .prepare(
          `INSERT INTO conversations (type, title, activity_id, participant_ids_json, created_at)
           VALUES ('direct', ?, NULL, ?, ?)`
        )
        .run(`${me?.displayName ?? '我'} & ${target?.displayName ?? '搭子'}`, JSON.stringify([uid, targetUserId]), now);
      const convId = Number(r.lastInsertRowid);
      db.prepare('INSERT INTO messages (conversation_id, sender_id, content, msg_type, created_at) VALUES (?, ?, ?, ?, ?)').run(
        convId,
        uid,
        note,
        'text',
        now
      );
      conv = { id: convId, participant_ids_json: JSON.stringify([uid, targetUserId]) };
    }

    res.status(201).json({ ok: true, conversationId: conv.id });
  });

  router.post('/social/follow', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const targetUserId = Number(req.body?.targetUserId);
    const db = getDb();
    db.prepare(
      `INSERT OR IGNORE INTO user_relations (from_user_id, to_user_id, relation_type, status, note, created_at)
       VALUES (?, ?, 'follow', 'active', '', ?)`
    ).run(uid, targetUserId, new Date().toISOString());
    res.json({ ok: true });
  });

  router.post('/social/block', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const targetUserId = Number(req.body?.targetUserId);
    const db = getDb();
    db.prepare(
      `INSERT OR IGNORE INTO user_relations (from_user_id, to_user_id, relation_type, status, note, created_at)
       VALUES (?, ?, 'block', 'active', '', ?)`
    ).run(uid, targetUserId, new Date().toISOString());
    res.json({ ok: true });
  });

  router.post('/social/report', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const targetType = String(req.body?.targetType || 'post');
    const targetId = Number(req.body?.targetId || 0);
    const reason = String(req.body?.reason || '内容违规/骚扰');
    const db = getDb();
    db.prepare(
      `INSERT INTO reports (reporter_id, target_type, target_id, reason, status, created_at)
       VALUES (?, ?, ?, ?, 'pending', ?)`
    ).run(uid, targetType, targetId, reason, new Date().toISOString());
    res.status(201).json({ ok: true, message: '举报已提交，平台管理员将尽快核实处理' });
  });

  // ================== Trips & AI Agent ==================
  router.get('/trips', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    res.json({ trips: listTrips(uid) });
  });

  router.post('/trips', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const b = req.body || {};
    if (!b.title || !b.city) {
      res.status(400).json({ error: '请填写行程标题和目的地城市' });
      return;
    }
    const trip = createTripRecord(uid, {
      title: String(b.title),
      city: String(b.city),
      startDate: String(b.startDate || new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)),
      endDate: String(b.endDate || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)),
      budget: Number(b.budget || 800),
      preferences: Array.isArray(b.preferences) ? b.preferences : [],
      transportMode: b.transportMode || 'transit',
      source: b.source === 'ai' ? 'ai' : 'manual',
      aiSummary: String(b.aiSummary || ''),
      budgetBasis: String(b.budgetBasis || ''),
      stops: Array.isArray(b.stops) ? b.stops : [],
    });
    res.status(201).json({ trip });
  });

  router.post('/trips/:id/stops', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const tripId = Number(req.params.id);
    const db = getDb();
    const trip = db.prepare('SELECT id, user_id, city FROM trips WHERE id = ?').get(tripId) as
      | { id: number; user_id: number; city?: string }
      | undefined;
    if (!trip || trip.user_id !== uid) {
      res.status(404).json({ error: '行程不存在' });
      return;
    }
    const b = req.body || {};
    db.prepare(
      `INSERT INTO trip_stops (trip_id, day_index, order_index, poi_id, name, address, category, lng, lat, estimated_cost, duration_minutes, note, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      tripId,
      Number(b.dayIndex || 1),
      Number(b.orderIndex || 1),
      String(b.poiId || ''),
      String(b.name || '未命名地点'),
      String(b.address || ''),
      String(b.category || '景点'),
      Number(b.lng || (CITY_FALLBACK_CENTERS[trip.city || '杭州']?.lng ?? 120.1551)),
      Number(b.lat || (CITY_FALLBACK_CENTERS[trip.city || '杭州']?.lat ?? 30.2588)),
      Number(b.estimatedCost || 0),
      Number(b.durationMinutes || 90),
      String(b.note || ''),
      String(b.source || 'manual')
    );
    const updated = listTrips(uid).find((t) => t.id === tripId);
    res.status(201).json({ trip: updated });
  });

  router.delete('/trips/:id/stops/:stopId', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const tripId = Number(req.params.id);
    const stopId = Number(req.params.stopId);
    const db = getDb();
    const trip = db.prepare('SELECT id, user_id FROM trips WHERE id = ?').get(tripId) as
      | { id: number; user_id: number }
      | undefined;
    if (!trip || trip.user_id !== uid) {
      res.status(404).json({ error: '行程不存在' });
      return;
    }
    db.prepare('DELETE FROM trip_stops WHERE id = ? AND trip_id = ?').run(stopId, tripId);
    const updated = listTrips(uid).find((t) => t.id === tripId);
    res.json({ trip: updated });
  });

  router.post('/trips/:id/ai-plan', async (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const prompt = String(req.body?.prompt || '帮我规划两天轻松城市探索');
    const city = String(req.body?.city || '杭州');
    const result = await runCityMateAgent({ message: prompt, city, userId: uid });
    res.json(result);
  });

  router.post('/agent/chat', chatLimiter, async (req, res) => {
    const message = String(req.body?.message || '').trim();
    if (!message) {
      res.status(400).json({ error: '请输入旅行或探索需求' });
      return;
    }
    const city = typeof req.body?.city === 'string' ? req.body.city : '杭州';
    const result = await runCityMateAgent({
      message,
      city,
      userId: req.user?.id,
    });
    res.json(result);
  });

  // ================== Moments Posts ==================
  router.get('/posts', (req, res) => {
    const city = typeof req.query.city === 'string' && req.query.city ? req.query.city : undefined;
    res.json({ posts: listMomentPosts(req.user?.id ?? 0, city) });
  });

  // 城市脉搏：最近真实发生的打卡/评论/点赞，用于首页“刚刚有人打卡”滚动条
  router.get('/pulse', (req, res) => {
    const city = typeof req.query.city === 'string' && req.query.city ? req.query.city : '杭州';
    const db = getDb();
    const since = new Date(Date.now() - 72 * 3600_000).toISOString();
    const rows = db
      .prepare(
        `SELECT * FROM (
           SELECT 'checkin' AS kind, u.display_name AS nickname, p.place_name AS place, p.created_at AS at
             FROM posts p JOIN users u ON u.id = p.user_id WHERE p.city = ? AND p.created_at >= ?
           UNION ALL
           SELECT 'comment', u.display_name, p.place_name, c.created_at
             FROM post_comments c JOIN posts p ON p.id = c.post_id JOIN users u ON u.id = c.user_id
             WHERE p.city = ? AND c.created_at >= ?
           UNION ALL
           SELECT 'like', u.display_name, p.place_name, l.created_at
             FROM post_likes l JOIN posts p ON p.id = l.post_id JOIN users u ON u.id = l.user_id
             WHERE p.city = ? AND l.created_at >= ?
         ) ORDER BY at DESC LIMIT 12`
      )
      .all(city, since, city, since, city, since) as Array<{ kind: string; nickname: string; place: string; at: string }>;
    const hour = new Date().getHours();
    // 按时段估算的附近活跃人数（午后与傍晚是出门高峰），再叠加真实事件里的去重用户
    const baseline = [2, 1, 1, 0, 0, 1, 3, 6, 9, 11, 14, 17, 19, 16, 15, 18, 22, 26, 24, 20, 15, 10, 6, 3][hour];
    const realUsers = new Set(rows.map((r) => r.nickname)).size;
    res.json({
      city,
      nearbyActive: baseline + realUsers,
      events: rows.map((r) => ({ ...r, nickname: String(r.nickname || '').split('·')[0].trim() })),
    });
  });

  router.post('/posts', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const content = String(req.body?.content || '').trim();
    if (!content) {
      res.status(400).json({ error: '请输入动态内容' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    const safeImages = Array.isArray(req.body?.images)
      ? req.body.images
          .filter((u: unknown): u is string => {
            if (typeof u !== 'string') return false;
            const s = u.trim();
            if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(s) && !s.includes('..')) return true;
            try {
              const parsed = new URL(s);
              return parsed.protocol === 'http:' || parsed.protocol === 'https:';
            } catch {
              return false;
            }
          })
          .map((s: string) => s.trim())
          .slice(0, 4)
      : [];
    const r = db
      .prepare(
        `INSERT INTO posts (user_id, content, images_json, city, place_name, poi_id, lng, lat, activity_id, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)`
      )
      .run(
        uid,
        content,
        JSON.stringify(safeImages),
        String(req.body?.city || '杭州'),
        String(req.body?.placeName || ''),
        String(req.body?.poiId || ''),
        req.body?.lng != null ? Number(req.body.lng) : null,
        req.body?.lat != null ? Number(req.body.lat) : null,
        req.body?.activityId != null ? Number(req.body.activityId) : null,
        now
      );
    const posts = listMomentPosts(uid);
    res.status(201).json({ post: posts.find((p) => p.id === Number(r.lastInsertRowid)) });
  });

  // ================== Media Upload (Photos) ==================
  router.post('/uploads', async (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const dataUrl = String(req.body?.dataUrl || '').trim();
    const m = /^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i.exec(dataUrl);
    if (!m) {
      res.status(400).json({ error: '仅支持 PNG / JPG / WEBP / GIF 图片格式' });
      return;
    }
    const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    const buffer = Buffer.from(m[2], 'base64');
    if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) {
      res.status(400).json({ error: '单张图片大小须在 1B 至 6MB 之间' });
      return;
    }
    const isPng = buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isGif = buffer.length >= 6 && /^(GIF87a|GIF89a)$/.test(buffer.subarray(0, 6).toString('ascii'));
    const isWebp = buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    const magicOk =
      (ext === 'png' && isPng) ||
      (ext === 'jpg' && isJpg) ||
      (ext === 'gif' && isGif) ||
      (ext === 'webp' && isWebp);
    if (!magicOk) {
      res.status(400).json({ error: '图片内容与声明格式不符，请上传有效的图片文件' });
      return;
    }
    const fsMod = await import('node:fs');
    const pathMod = await import('node:path');
    const cryptoMod = await import('node:crypto');
    fsMod.mkdirSync(UPLOADS_DIR, { recursive: true });
    const filename = `${Date.now()}-${cryptoMod.randomBytes(6).toString('hex')}.${ext}`;
    fsMod.writeFileSync(pathMod.join(UPLOADS_DIR, filename), buffer);
    res.status(201).json({ url: `/uploads/${filename}`, size: buffer.length });
  });

  router.post('/posts/:id/like', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const postId = Number(req.params.id);
    const db = getDb();
    if (!db.prepare('SELECT 1 FROM posts WHERE id = ?').get(postId)) {
      res.status(404).json({ error: '动态不存在' });
      return;
    }
    const exists = db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?').get(postId, uid);
    if (exists) {
      db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(postId, uid);
    } else {
      db.prepare('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(
        postId,
        uid,
        new Date().toISOString()
      );
    }
    res.json({ liked: !exists });
  });

  router.post('/posts/:id/favorite', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const postId = Number(req.params.id);
    const db = getDb();
    if (!db.prepare('SELECT 1 FROM posts WHERE id = ?').get(postId)) {
      res.status(404).json({ error: '动态不存在' });
      return;
    }
    const exists = db.prepare('SELECT 1 FROM post_favorites WHERE post_id = ? AND user_id = ?').get(postId, uid);
    if (exists) {
      db.prepare('DELETE FROM post_favorites WHERE post_id = ? AND user_id = ?').run(postId, uid);
    } else {
      db.prepare('INSERT INTO post_favorites (post_id, user_id, created_at) VALUES (?, ?, ?)').run(
        postId,
        uid,
        new Date().toISOString()
      );
    }
    res.json({ favorited: !exists });
  });

  router.get('/posts/:id/comments', (req, res) => {
    const postId = Number(req.params.id);
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT c.id, c.content, c.created_at, c.user_id, u.display_name
         FROM post_comments c JOIN users u ON u.id = c.user_id
         WHERE c.post_id = ? ORDER BY c.id ASC`
      )
      .all(postId) as Array<{ id: number; content: string; created_at: string; user_id: number; display_name: string }>;
    res.json({
      comments: rows.map((r) => ({
        id: r.id,
        content: r.content,
        createdAt: r.created_at,
        userId: r.user_id,
        nickname: r.display_name,
        avatarConfig: getUserAvatarConfig(r.user_id),
      })),
    });
  });

  router.post('/posts/:id/comments', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const postId = Number(req.params.id);
    const content = String(req.body?.content || '').trim();
    if (!content) {
      res.status(400).json({ error: '请输入评论内容' });
      return;
    }
    const db = getDb();
    if (!db.prepare('SELECT 1 FROM posts WHERE id = ?').get(postId)) {
      res.status(404).json({ error: '动态不存在' });
      return;
    }
    const now = new Date().toISOString();
    const r = db
      .prepare('INSERT INTO post_comments (post_id, user_id, content, created_at) VALUES (?, ?, ?, ?)')
      .run(postId, uid, content, now);
    res.status(201).json({ id: Number(r.lastInsertRowid), content, createdAt: now });
  });

  // ================== Chat & Notifications ==================
  router.get('/conversations', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const db = getDb();
    const rows = db.prepare('SELECT * FROM conversations ORDER BY id DESC').all() as Array<{
      id: number;
      type: string;
      title: string;
      activity_id: number | null;
      participant_ids_json: string;
      created_at: string;
    }>;
    const mine = rows.filter((r) => (JSON.parse(r.participant_ids_json) as number[]).includes(uid));
    res.json({
      conversations: mine.map((c) => {
        const lastMsg = db
          .prepare('SELECT content, created_at FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1')
          .get(c.id) as { content: string; created_at: string } | undefined;
        return {
          id: c.id,
          type: c.type,
          title: c.title,
          activityId: c.activity_id,
          lastMessage: lastMsg?.content || '暂无消息',
          lastTime: lastMsg?.created_at || c.created_at,
        };
      }),
    });
  });

  router.get('/conversations/:id/messages', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const convId = Number(req.params.id);
    const db = getDb();
    const conversation = db.prepare('SELECT participant_ids_json FROM conversations WHERE id = ?').get(convId) as
      | { participant_ids_json: string }
      | undefined;
    if (!conversation || !(JSON.parse(conversation.participant_ids_json) as number[]).includes(uid)) {
      res.status(404).json({ error: '会话不存在或无权访问' });
      return;
    }
    const rows = db
      .prepare(
        `SELECT m.id, m.sender_id, m.content, m.msg_type, m.created_at, u.display_name
         FROM messages m JOIN users u ON u.id = m.sender_id
         WHERE m.conversation_id = ? ORDER BY m.id ASC`
      )
      .all(convId) as Array<{
      id: number;
      sender_id: number;
      content: string;
      msg_type: string;
      created_at: string;
      display_name: string;
    }>;
    res.json({
      messages: rows.map((m) => ({
        id: m.id,
        senderId: m.sender_id,
        senderName: m.display_name,
        avatarConfig: getUserAvatarConfig(m.sender_id),
        content: m.content,
        msgType: m.msg_type,
        createdAt: m.created_at,
      })),
    });
  });

  router.post('/conversations/:id/messages', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const convId = Number(req.params.id);
    const db = getDb();
    const conversation = db.prepare('SELECT participant_ids_json FROM conversations WHERE id = ?').get(convId) as
      | { participant_ids_json: string }
      | undefined;
    if (!conversation || !(JSON.parse(conversation.participant_ids_json) as number[]).includes(uid)) {
      res.status(404).json({ error: '会话不存在或无权访问' });
      return;
    }
    const content = String(req.body?.content || '').trim();
    if (!content || content.length > 5000) {
      res.status(400).json({ error: '消息内容应为 1 至 5000 字符' });
      return;
    }
    const now = new Date().toISOString();
    const r = db
      .prepare('INSERT INTO messages (conversation_id, sender_id, content, msg_type, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(convId, uid, content, 'text', now);
    res.status(201).json({ id: Number(r.lastInsertRowid), content, createdAt: now });
  });

  router.get('/notifications', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30')
      .all(uid) as Array<{
      id: number;
      title: string;
      body: string;
      category: string;
      is_read: number;
      created_at: string;
    }>;
    res.json({
      notifications: rows.map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        category: n.category,
        isRead: n.is_read === 1,
        createdAt: n.created_at,
      })),
    });
  });

  router.post('/notifications/read-all', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const db = getDb();
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(uid);
    res.json({ ok: true });
  });

  // ================== Merchants ==================
  router.get('/merchants/public', (_req, res) => {
    const db = getDb();
    const merchants = db.prepare(`SELECT * FROM merchants WHERE status = 'approved' ORDER BY id DESC`).all();
    const coupons = db
      .prepare(
        `SELECT c.*, m.store_name FROM coupons c JOIN merchants m ON m.id = c.merchant_id
         WHERE m.status = 'approved' ORDER BY c.id DESC`
      )
      .all();
    res.json({ merchants, coupons });
  });

  router.post('/merchants/apply', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const b = req.body || {};
    if (!b.merchantName || !b.storeName || !b.address) {
      res.status(400).json({ error: '请填写商家名称、门店名称和地址' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    const r = db
      .prepare(
        `INSERT INTO merchants (user_id, merchant_name, store_name, city, address, lng, lat, category, contact, license_note, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
      )
      .run(
        uid,
        String(b.merchantName),
        String(b.storeName),
        String(b.city || '杭州'),
        String(b.address),
        Number(b.lng || 120.1604),
        Number(b.lat || 30.2649),
        String(b.category || '咖啡社交'),
        String(b.contact || ''),
        String(b.licenseNote || ''),
        now
      );
    res.status(201).json({ id: Number(r.lastInsertRowid), status: 'pending' });
  });

  router.get('/merchants/me', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const db = getDb();
    const merchant = db.prepare('SELECT * FROM merchants WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(uid) as
      | Record<string, unknown>
      | undefined;
    const coupons = merchant
      ? db.prepare('SELECT * FROM coupons WHERE merchant_id = ? ORDER BY id DESC').all(Number(merchant.id))
      : [];
    const activities = listActivities({ viewerUserId: uid }).filter((a) => a.creatorId === uid);
    res.json({ merchant: merchant || null, coupons, activities });
  });

  router.post('/merchants/coupons', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const db = getDb();
    const merchant = db.prepare('SELECT * FROM merchants WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(uid) as
      | { id: number; city: string }
      | undefined;
    if (!merchant) {
      res.status(400).json({ error: '请先完成商家入驻' });
      return;
    }
    const b = req.body || {};
    const now = new Date().toISOString();
    const r = db
      .prepare(
        `INSERT INTO coupons (merchant_id, title, discount_text, city, valid_until, total_count, claimed_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        merchant.id,
        String(b.title || '到店消费立减券'),
        String(b.discountText || '满50减10'),
        merchant.city,
        String(b.validUntil || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)),
        Number(b.totalCount || 100),
        now
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.post('/merchants/coupons/:id/claim', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const couponId = Number(req.params.id);
    if (!Number.isInteger(couponId) || couponId <= 0) {
      res.status(400).json({ error: '无效的优惠券 ID' });
      return;
    }
    const db = getDb();
    db.exec(`
      CREATE TABLE IF NOT EXISTS coupon_claims (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        coupon_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        code TEXT NOT NULL,
        claimed_at TEXT NOT NULL,
        UNIQUE(coupon_id, user_id)
      );
    `);
    const coupon = db.prepare('SELECT * FROM coupons WHERE id = ?').get(couponId) as
      | { id: number; title: string; discount_text: string; total_count: number; claimed_count: number; valid_until: string }
      | undefined;
    if (!coupon) {
      res.status(404).json({ error: '优惠券不存在' });
      return;
    }
    const existing = db
      .prepare('SELECT code, claimed_at FROM coupon_claims WHERE coupon_id = ? AND user_id = ?')
      .get(couponId, uid) as { code: string; claimed_at: string } | undefined;
    if (existing) {
      res.json({
        alreadyClaimed: true,
        code: existing.code,
        claimedCount: coupon.claimed_count,
        totalCount: coupon.total_count,
        title: coupon.title,
      });
      return;
    }
    if (coupon.claimed_count >= coupon.total_count) {
      res.status(409).json({ error: '该优惠券已领完' });
      return;
    }
    const code = `CM-${String(couponId).padStart(2, '0')}${String(uid).padStart(2, '0')}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    db.prepare('INSERT INTO coupon_claims (coupon_id, user_id, code, claimed_at) VALUES (?, ?, ?, ?)').run(couponId, uid, code, now);
    db.prepare('UPDATE coupons SET claimed_count = claimed_count + 1 WHERE id = ?').run(couponId);
    res.status(201).json({
      alreadyClaimed: false,
      code,
      claimedCount: coupon.claimed_count + 1,
      totalCount: coupon.total_count,
      title: coupon.title,
    });
  });

  router.get('/business/snapshot', (_req, res) => {
    const db = getDb();
    const safeCount = (sql: string) => {
      try {
        return Number((db.prepare(sql).get() as { c: number } | undefined)?.c ?? 0);
      } catch {
        return 0;
      }
    };
    const userCount = safeCount('SELECT COUNT(*) AS c FROM users');
    const activityCount = safeCount('SELECT COUNT(*) AS c FROM activities');
    const signupCount = safeCount('SELECT COUNT(*) AS c FROM activity_members');
    const merchantCount = safeCount("SELECT COUNT(*) AS c FROM merchants WHERE status = 'approved'");
    const couponTotal = safeCount('SELECT COALESCE(SUM(total_count), 0) AS c FROM coupons');
    const couponClaimed = safeCount('SELECT COALESCE(SUM(claimed_count), 0) AS c FROM coupons');
    const postCount = safeCount('SELECT COUNT(*) AS c FROM posts');
    const tripCount = safeCount('SELECT COUNT(*) AS c FROM trips');
    const intelCount = safeCount('SELECT COUNT(*) AS c FROM ai_intel_items');
    const vaultCount = safeCount('SELECT COUNT(*) AS c FROM user_intel_vault');
    const chatCount = safeCount('SELECT COUNT(*) AS c FROM city_chat_messages');
    const reasoningCount = safeCount('SELECT COUNT(*) AS c FROM reasoning_history');
    const webIndexCount = safeCount('SELECT COUNT(*) AS c FROM web_knowledge_index');
    const qianyuTaskCount = safeCount('SELECT COUNT(*) AS c FROM qianyu_tasks');
    const estExposure = activityCount * 420 + postCount * 180 + couponClaimed * 65 + merchantCount * 680;
    const estGmv = signupCount * 68 + couponClaimed * 52;
    const estServiceRev = Math.round(merchantCount * 299 + estGmv * 0.06 + userCount * 9.9 * 0.15);

    res.json({
      generatedAt: new Date().toISOString(),
      metrics: {
        userCount,
        activityCount,
        signupCount,
        merchantCount,
        couponTotal,
        couponClaimed,
        postCount,
        tripCount,
        intelCount,
        vaultCount,
        chatCount,
        reasoningCount,
        webIndexCount,
        qianyuTaskCount,
        qianyuEnabled: isQianyuEnabled(),
        qianyuToolCount: QIANYU_CAPABILITIES.length,
        estimatedExposure: estExposure,
        estimatedGmv: estGmv,
        estimatedMonthlyRevenue: estServiceRev,
      },
      monetizationStreams: [
        { name: '单次探索简报', model: '按次交付', unit: '¥19 / 次', status: '街区机会与近期动态速览（支持导出 Markdown）' },
        { name: '深度商业选址报告', model: '单次报告', unit: '¥49 / 份', status: '含可达范围、客群画像、周边竞品与收益测算' },
        { name: '探索者会员', model: '按月订阅', unit: '¥99 / 月', status: '不限次深度探索、历史记录与多城关注' },
        { name: '商家本地曝光与撮合', model: '置顶月费 + 抽佣', unit: '¥299 / 店·月 起', status: '入驻、发券、到店领券与效果追踪' },
      ],
      capabilityHighlights: [
        { dimension: '实时空间洞察', scoreRef: '全城同步', evidence: '街区找点、出行耗时对比、可达范围与片区客群评估' },
        { dimension: '量化分析深度', scoreRef: '实时测算', evidence: '商圈生态配比、品牌分布、机会分与不同客流下的收益测算' },
        { dimension: '多元信息融合', scoreRef: '动态更新', evidence: '精选视频、深度文章、开源动态与城市新鲜事持续汇总并联动地图' },
        { dimension: '商业价值闭环', scoreRef: '真实落库', evidence: '商家入驻、发券曝光、到店领券核销与经营数据回流完整打通' },
        { dimension: '决策表达导出', scoreRef: '一键导出', evidence: '结构化商业报告一键导出 Markdown / 打印 PDF，全站视觉统一流畅' },
      ],
    });
  });

  router.get('/merchants/statistics', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const activities = listActivities({ viewerUserId: uid }).filter((a) => a.creatorId === uid);
    const totalMembers = activities.reduce((s, a) => s + a.memberCount, 0);
    const db = getDb();
    const couponClaims = (db
      .prepare(
        `SELECT COALESCE(SUM(c.claimed_count), 0) AS c
         FROM coupons c JOIN merchants m ON m.id = c.merchant_id
         WHERE m.user_id = ?`
      )
      .get(uid) as { c: number } | undefined)?.c ?? 0;
    res.json({
      stats: {
        publishedActivities: activities.length,
        totalSignups: totalMembers,
        couponClaims: Number(couponClaims),
        estimatedExposure: activities.length * 420 + totalMembers * 35 + Number(couponClaims) * 65,
        conversionRatePct: activities.length > 0 ? Math.min(68, Math.round(((totalMembers + Number(couponClaims)) / (activities.length * 10)) * 100)) : 0,
      },
    });
  });

  // ================== Admin ==================
  router.get('/admin/overview', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const db = getDb();
    const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    const actCount = (db.prepare('SELECT COUNT(*) as c FROM activities').get() as { c: number }).c;
    const memberCount = (db.prepare('SELECT COUNT(*) as c FROM activity_members').get() as { c: number }).c;
    const merchantCount = (db.prepare('SELECT COUNT(*) as c FROM merchants').get() as { c: number }).c;
    const postCount = (db.prepare('SELECT COUNT(*) as c FROM posts').get() as { c: number }).c;
    const tripCount = (db.prepare('SELECT COUNT(*) as c FROM trips').get() as { c: number }).c;
    const reportCount = (db.prepare(`SELECT COUNT(*) as c FROM reports WHERE status = 'pending'`).get() as { c: number }).c;
    res.json({
      stats: {
        userCount,
        actCount,
        memberCount,
        merchantCount,
        postCount,
        tripCount,
        pendingReports: reportCount,
      },
    });
  });

  router.get('/admin/users', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT u.id, u.email, u.display_name, u.role, u.default_city, u.created_at, COALESCE(p.status, 'active') as status
         FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id ORDER BY u.id ASC`
      )
      .all();
    res.json({ users: rows });
  });

  router.patch('/admin/users/:id', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: '需要管理员权限' });
      return;
    }
    const targetId = Number(req.params.id);
    const status = req.body?.status === 'banned' ? 'banned' : 'active';
    const db = getDb();
    db.prepare('UPDATE user_profiles SET status = ? WHERE user_id = ?').run(status, targetId);
    db.prepare(
      'INSERT INTO audit_logs (actor_id, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(uid, `user_${status}`, 'user', targetId, `状态变更为 ${status}`, new Date().toISOString());
    res.json({ ok: true });
  });

  router.get('/admin/merchants', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const db = getDb();
    res.json({ merchants: db.prepare('SELECT * FROM merchants ORDER BY id DESC').all() });
  });

  router.patch('/admin/merchants/:id/review', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: '需要管理员权限' });
      return;
    }
    const status = req.body?.status === 'rejected' ? 'rejected' : 'approved';
    const db = getDb();
    db.prepare('UPDATE merchants SET status = ? WHERE id = ?').run(status, Number(req.params.id));
    res.json({ ok: true });
  });

  router.patch('/admin/activities/:id/review', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: '需要管理员权限' });
      return;
    }
    const status = req.body?.status || 'recruiting';
    const db = getDb();
    db.prepare('UPDATE activities SET status = ? WHERE id = ?').run(status, Number(req.params.id));
    res.json({ ok: true });
  });

  router.get('/admin/reports', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const db = getDb();
    res.json({ reports: db.prepare('SELECT * FROM reports ORDER BY id DESC').all() });
  });

  router.patch('/admin/reports/:id', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: '需要管理员权限' });
      return;
    }
    const db = getDb();
    db.prepare('UPDATE reports SET status = ? WHERE id = ?').run(
      String(req.body?.status || 'resolved'),
      Number(req.params.id)
    );
    res.json({ ok: true });
  });

  // ================== AI Intel Hub (Contests, OPC, Free APIs, Open Source) ==================
  router.get('/intel', (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const allItems = listIntelItems(category, q);
    const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : NaN;
    const items = Number.isFinite(rawLimit) && rawLimit > 0
      ? allItems.slice(0, Math.min(500, Math.floor(rawLimit)))
      : allItems;
    res.json({ items, total: allItems.length, syncStatus: getIntelSyncStatus() });
  });

  router.post('/intel/refresh', async (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const result = await refreshLiveIntel();
    res.json({ ...result, items: listIntelItems() });
  });

  router.post('/intel', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const b = req.body || {};
    if (!b.title || !b.url) {
      res.status(400).json({ error: '请填写标题和链接' });
      return;
    }
    const rawUrl = String(b.url).trim();
    let safeUrl = '';
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        res.status(400).json({ error: '链接仅支持 http:// 或 https:// 协议' });
        return;
      }
      safeUrl = parsed.toString();
    } catch {
      res.status(400).json({ error: '请填写有效的 http:// 或 https:// 链接' });
      return;
    }
    const item = addIntelItem({
      category: (b.category as IntelCategory) || 'free_api',
      title: String(b.title),
      summary: String(b.summary || '社区开发者分享'),
      sourceName: String(b.sourceName || '社区投稿'),
      url: safeUrl,
      tags: Array.isArray(b.tags) ? b.tags.map(String) : ['社区分享'],
      highlight: String(b.highlight || '开发者投稿'),
    });
    res.status(201).json({ item });
  });

  // ================== Intel Vault (收容箱) ==================
  router.get('/intel/vault', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const items = listVaultItems(uid);
    res.json({ items, ids: items.map((i) => i.id) });
  });

  router.post('/intel/vault', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const intelId = Number(req.body?.intelId);
    const note = typeof req.body?.note === 'string' ? req.body.note : '';
    if (!Number.isFinite(intelId) || intelId <= 0) {
      res.status(400).json({ error: '无效的情报 ID' });
      return;
    }
    addToVault(uid, intelId, note);
    const items = listVaultItems(uid);
    res.status(201).json({ items, ids: items.map((i) => i.id) });
  });

  router.delete('/intel/vault/:intelId', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const intelId = Number(req.params.intelId);
    removeFromVault(uid, intelId);
    const items = listVaultItems(uid);
    res.json({ items, ids: items.map((i) => i.id) });
  });

  // ================== Neural Voice TTS ==================
  router.get('/voice/tts', ttsLimiter, async (req, res) => {
    const text = String(req.query.text || '').trim();
    const timbre = String(req.query.timbre || 'shaonv');
    if (!text) {
      res.status(400).json({ error: '缺少播报文本' });
      return;
    }
    try {
      const mp3 = await synthesizeNeuralSpeech(text, timbre);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(mp3);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : '语音合成失败' });
    }
  });

  router.post('/voice/tts', ttsLimiter, async (req, res) => {
    const text = String(req.body?.text || '').trim();
    const timbre = String(req.body?.timbre || 'shaonv');
    if (!text) {
      res.status(400).json({ error: '缺少播报文本' });
      return;
    }
    try {
      const mp3 = await synthesizeNeuralSpeech(text, timbre);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.send(mp3);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : '语音合成失败' });
    }
  });

  // ================== Same-Origin Amap Tile Proxy ==================
  const tileCache = new Map<string, Buffer>();
  router.get('/map/tile', async (req, res) => {
    const z = Number(req.query.z);
    const x = Number(req.query.x);
    const y = Number(req.query.y);
    if (!Number.isInteger(z) || z < 3 || z > 18 || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) {
      res.status(400).json({ error: 'Invalid tile coordinates' });
      return;
    }
    const cacheKey = `${z}/${x}/${y}`;
    const cached = tileCache.get(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached);
      return;
    }
    const hostIdx = 1 + (Math.abs(x + y) % 4);
    const url = `https://webrd0${hostIdx}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x=${x}&y=${y}&z=${z}`;
    try {
      const upstream = await fetch(url, {
        headers: { 'User-Agent': 'CityMate-MapTileProxy/1.0' },
      });
      if (!upstream.ok) {
        res.status(upstream.status).end();
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (tileCache.size >= 300) {
        const firstKey = tileCache.keys().next().value;
        if (firstKey) tileCache.delete(firstKey);
      }
      tileCache.set(cacheKey, buf);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(502).end();
    }
  });

  // ================== Comprehensive Analysis & Personalized Recommendations ==================
  router.post('/analysis/comprehensive', analysisLimiter, async (req, res) => {
    try {
      const b = req.body || {};
      const report = await runComprehensiveAnalysis({
        city: typeof b.city === 'string' ? b.city : '杭州',
        center: b.center && typeof b.center.lng === 'number' && typeof b.center.lat === 'number' ? b.center : undefined,
        radius: typeof b.radius === 'number' ? b.radius : 3000,
        keyword: typeof b.keyword === 'string' ? b.keyword : '咖啡',
        userId: req.user?.id,
      });
      res.json({ report });
    } catch (err) {
      console.error('[api] comprehensive analysis error:', err);
      res.status(500).json({ error: '分析服务暂时繁忙，请稍后再试' });
    }
  });

  router.post('/recommendations/personalized', async (req, res) => {
    try {
      const b = req.body || {};
      const result = await runPersonalizedRecommendations({
        userId: req.user?.id,
        city: typeof b.city === 'string' ? b.city : '杭州',
        identity: b.identity,
        goal: b.goal,
        pace: b.pace,
        budget: b.budget,
        interests: Array.isArray(b.interests) ? b.interests : undefined,
        center: b.center && typeof b.center.lng === 'number' && typeof b.center.lat === 'number' ? b.center : undefined,
      });
      res.json(result);
    } catch (err) {
      console.error('[api] personalized rec error:', err);
      res.status(500).json({ error: '推荐服务暂时繁忙，请稍后再试' });
    }
  });

  // ================== Unified Community Comments (Place / Activity / Intel / Post) ==================
  router.get('/community/comments', (req, res) => {
    const targetType = String(req.query.targetType || '').trim();
    const targetId = String(req.query.targetId || '').trim();
    if (!targetType || !targetId) {
      res.status(400).json({ error: '缺少 targetType 或 targetId' });
      return;
    }
    res.json({ comments: listCommunityComments(targetType, targetId) });
  });

  router.post('/community/comments', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const b = req.body || {};
    const targetType = String(b.targetType || '').trim();
    const targetId = String(b.targetId || '').trim();
    const content = String(b.content || '').trim();
    if (!targetType || !targetId || !content) {
      res.status(400).json({ error: '评论内容不能为空' });
      return;
    }
    const comment = addCommunityComment({
      targetType,
      targetId,
      userId: uid,
      content: content.slice(0, 500),
      replyToId: typeof b.replyToId === 'number' ? b.replyToId : null,
      replyToName: typeof b.replyToName === 'string' ? b.replyToName.slice(0, 40) : '',
    });
    res.status(201).json({ comment });
  });

  router.post('/community/comments/:id/like', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: '无效的评论 ID' });
      return;
    }
    const likesCount = likeCommunityComment(id);
    res.json({ likesCount });
  });

  // ================== Agent Long-Context Memory & Preferences ==================
  router.get('/agent/memory', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    res.json({
      memory: getAgentUserMemory(uid),
      history: listAgentChatHistory(uid, 24),
    });
  });

  router.delete('/agent/memory', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const clearProfile = req.query.clearProfile === '1';
    clearAgentMemory(uid, clearProfile);
    res.json({ ok: true, memory: getAgentUserMemory(uid), history: [] });
  });

  // ================== Real-Time Radar & Multi-Mode ETA ==================
  router.get('/radar/nearby', (req, res) => {
    const city = typeof req.query.city === 'string' && req.query.city ? req.query.city : '杭州';
    const origLng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;
    const origLat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const radiusMeters = req.query.radius !== undefined ? Number(req.query.radius) : undefined;
    const data = scanNearbyRadar({
      city,
      origLng,
      origLat,
      radiusMeters,
      viewerUserId: req.user?.id,
    });
    const myPresence = req.user ? getUserPresence(req.user.id) : null;
    res.json({ ...data, myPresence });
  });

  router.post('/radar/presence', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const b = req.body || {};
    const city = typeof b.city === 'string' && b.city ? b.city : '杭州';
    const lng = Number(b.lng);
    const lat = Number(b.lat);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      res.status(400).json({ error: '缺少有效的坐标信息' });
      return;
    }
    const result = upsertUserPresence(uid, {
      city,
      lng,
      lat,
      statusText: typeof b.statusText === 'string' ? b.statusText : undefined,
      activityIntent: typeof b.activityIntent === 'string' ? b.activityIntent : undefined,
      visible: b.visible !== false,
    });
    res.json({ presence: result });
  });

  router.get('/radar/stream', (req, res) => {
    const city = typeof req.query.city === 'string' && req.query.city ? req.query.city : '杭州';
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ city, at: new Date().toISOString() })}\n\n`);

    const onUpdate = (evt: { city: string; updatedAt: string; userId: number }) => {
      if (evt.city === city) {
        res.write(`event: radar\ndata: ${JSON.stringify(evt)}\n\n`);
      }
    };
    const ping = setInterval(() => {
      res.write(`: ping ${Date.now()}\n\n`);
    }, 20_000);
    realtimeBus.on('radar_update', onUpdate);
    req.on('close', () => {
      clearInterval(ping);
      realtimeBus.off('radar_update', onUpdate);
    });
  });

  router.get('/eta', async (req, res) => {
    const origLng = Number(req.query.origLng);
    const origLat = Number(req.query.origLat);
    const destLng = Number(req.query.destLng);
    const destLat = Number(req.query.destLat);
    const city = typeof req.query.city === 'string' && req.query.city ? req.query.city : '杭州';
    if (![origLng, origLat, destLng, destLat].every(Number.isFinite)) {
      res.status(400).json({ error: '缺少有效的起终点坐标' });
      return;
    }
    const result = await getMultiModeEta({
      origin: { lng: origLng, lat: origLat },
      destination: { lng: destLng, lat: destLat },
      city,
    });
    res.json(result);
  });

  // ================== Real-Time City Chatroom (in Partners) ==================
  router.get('/chatroom/messages', (req, res) => {
    const city = typeof req.query.city === 'string' && req.query.city ? req.query.city : '杭州';
    const channel = typeof req.query.channel === 'string' ? req.query.channel : undefined;
    const messages = listCityChatMessages(city, channel, 80);
    res.json({ city, channel: channel || '全部', messages });
  });

  router.post('/chatroom/messages', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const b = req.body || {};
    const content = String(b.content || '').trim();
    if (!content || content.length > 1000) {
      res.status(400).json({ error: '发言内容需在 1 至 1000 字之间' });
      return;
    }
    const city = typeof b.city === 'string' && b.city ? b.city : '杭州';
    const channel = typeof b.channel === 'string' && b.channel ? b.channel : '同频广场';
    const msgType = b.msgType === 'invite' || b.msgType === 'location' ? b.msgType : 'text';
    const message = postCityChatMessage({ userId: uid, city, channel, content, msgType });
    res.status(201).json({ message });
  });

  router.get('/chatroom/stream', (req, res) => {
    const city = typeof req.query.city === 'string' && req.query.city ? req.query.city : '杭州';
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ city, at: new Date().toISOString() })}\n\n`);

    const onMsg = (msg: { city: string }) => {
      if (msg.city === city) {
        res.write(`event: message\ndata: ${JSON.stringify(msg)}\n\n`);
      }
    };
    const ping = setInterval(() => {
      res.write(`: ping ${Date.now()}\n\n`);
    }, 20_000);
    realtimeBus.on('chat_message', onMsg);
    req.on('close', () => {
      clearInterval(ping);
      realtimeBus.off('chat_message', onMsg);
    });
  });

  // ================== 灵枢推理引擎与实时元搜索 ==================
  router.get('/reasoning/status', (_req, res) => {
    const cfg = getConfig();
    const sources = listSearchSources();
    res.json({
      enabled: isDeepSeekEnabled() || cfg.llmApiKey.length > 0,
      engineLabel: isDeepSeekEnabled() || cfg.llmApiKey.length > 0 ? '灵枢推理内核' : '本地空间聚合引擎',
      flashLabel: '极速推演',
      deepLabel: '深度思辨',
      contextWindow: isDeepSeekEnabled() ? '1M' : 'Standard',
      liveSearchCount: sources.filter((s) => s.live && s.configured).length,
      totalSearchCount: sources.length,
    });
  });

  router.get('/search/sources', (_req, res) => {
    res.json({ sources: listSearchSources() });
  });

  router.post('/search/web', searchLimiter, async (req, res) => {
    const b = req.body || {};
    const query = String(b.query || '').trim();
    if (!query || query.length > 300) {
      res.status(400).json({ error: '请输入 1 至 300 字的搜索关键词或问题' });
      return;
    }
    const city = typeof b.city === 'string' && b.city.trim() ? b.city.trim() : undefined;
    const sources = Array.isArray(b.sources) ? b.sources.map((x: unknown) => String(x)).filter(Boolean) : undefined;
    const limit = Number(b.limit) || 18;
    const bypassCache = Boolean(b.bypassCache && req.user?.id);
    try {
      const search = await runMetaWebSearch({ query, city, sources, limit, bypassCache });
      res.json({ search });
    } catch (err) {
      console.error('[api] web search error:', err);
      res.status(500).json({ error: '检索服务暂时繁忙，请稍后再试' });
    }
  });

  router.post('/reasoning/explore', reasoningLimiter, async (req, res) => {
    const b = req.body || {};
    const query = String(b.query || '').trim();
    if (!query || query.length > 600) {
      res.status(400).json({ error: '请输入 1 至 600 字的探索问题或主题' });
      return;
    }
    const city = typeof b.city === 'string' && b.city.trim() ? b.city.trim() : '杭州';
    const radius = Number(b.radius) || 3000;
    const mode: ReasoningMode = b.mode === 'deep' ? 'deep' : 'flash';
    const searchSources = Array.isArray(b.searchSources)
      ? b.searchSources.map((x: unknown) => String(x)).filter(Boolean)
      : undefined;
    try {
      const result = await runReasoningExploration({
        query,
        city,
        radius,
        mode,
        searchSources,
        userId: req.user?.id,
      });
      res.json({ result });
    } catch (err) {
      console.error('[api] reasoning explore error:', err);
      res.status(500).json({ error: '探索分析暂时繁忙，请稍后再试' });
    }
  });

  router.get('/reasoning/history', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    res.json({ history: listReasoningHistory(uid, Number(req.query.limit) || 20) });
  });

  router.get('/reasoning/history/:id', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: '无效的历史记录 ID' });
      return;
    }
    const result = getReasoningHistoryById(uid, id);
    if (!result) {
      res.status(404).json({ error: '未找到该推理记录' });
      return;
    }
    res.json({ result });
  });

  router.delete('/reasoning/history/:id', (req, res) => {
    const uid = requireAuth(req, res);
    if (!uid) return;
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: '无效的历史记录 ID' });
      return;
    }
    const ok = deleteReasoningHistory(uid, id);
    if (!ok) {
      res.status(404).json({ error: '未找到该推理记录' });
      return;
    }
    res.json({ deleted: true });
  });

  router.use('/qianyu', qianyuRouter);

  return router;
}
