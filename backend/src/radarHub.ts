import { EventEmitter } from 'node:events';
import { getDb } from './db.js';
import { getUserAvatarConfig, listActivities, listPublicMapUsers } from './citymateDb.js';
import { listIntelItems } from './intelHub.js';
import { toolPlanRoute } from './agent/tools.js';
import { haversineMeters } from './utils/geo.js';
import type { AvatarConfig } from './types.js';

export const realtimeBus = new EventEmitter();
realtimeBus.setMaxListeners(100);

export interface EtaModeItem {
  mode: 'walking' | 'bicycling' | 'transit' | 'driving';
  label: string;
  durationMinutes: number;
  distanceMeters: number;
  costEstimate: number;
  source: 'amap' | 'estimate';
}

export interface RadarBlip {
  id: string;
  kind: 'user' | 'activity' | 'intel';
  refId: number;
  name: string;
  subtitle: string;
  category: string;
  city: string;
  lng: number;
  lat: number;
  distanceMeters: number;
  bearingDeg: number;
  statusText: string;
  online: boolean;
  isLivePresence: boolean;
  avatarConfig?: AvatarConfig;
  slotsLeft?: number;
  capacity?: number;
  budgetPerPerson?: number;
  startTime?: string;
  isVerified?: boolean;
  sourceLabel: string;
  vrSceneId: string;
  eta: {
    walkingMinutes: number;
    bicyclingMinutes: number;
    transitMinutes: number;
    drivingMinutes: number;
    recommendedMode: 'walking' | 'bicycling' | 'transit' | 'driving';
    recommendedMinutes: number;
    recommendedLabel: string;
    source: 'estimate';
  };
}

export interface CityChatMessage {
  id: number;
  city: string;
  channel: string;
  userId: number;
  nickname: string;
  avatarConfig: AvatarConfig;
  content: string;
  msgType: 'text' | 'invite' | 'location';
  createdAt: string;
}

const CITY_ANCHORS: Record<string, { lng: number; lat: number }> = {
  杭州: { lng: 120.1551, lat: 30.2588 },
  上海: { lng: 121.4737, lat: 31.2304 },
  成都: { lng: 104.0668, lat: 30.657 },
  北京: { lng: 116.4074, lat: 39.9042 },
  广州: { lng: 113.2644, lat: 23.1291 },
  深圳: { lng: 114.0579, lat: 22.5431 },
};

const CITY_DEFAULT_VR: Record<string, string> = {
  杭州: 'hangzhou-westlake',
  上海: 'shanghai-westbund',
  成都: 'chengdu-yulin',
  北京: 'beijing-798',
  广州: 'chengdu-yulin',
  深圳: 'shanghai-westbund',
};

let radarSchemaReady = false;

export function initRadarSchema(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_presence (
      user_id INTEGER PRIMARY KEY,
      city TEXT NOT NULL DEFAULT '杭州',
      lng REAL NOT NULL,
      lat REAL NOT NULL,
      status_text TEXT NOT NULL DEFAULT '正在城市漫游中',
      activity_intent TEXT NOT NULL DEFAULT 'explore',
      visible INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS city_chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      city TEXT NOT NULL DEFAULT '杭州',
      channel TEXT NOT NULL DEFAULT '同频广场',
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      msg_type TEXT NOT NULL DEFAULT 'text',
      created_at TEXT NOT NULL
    );
  `);

  if (!radarSchemaReady) {
    seedCityChatMessages();
    radarSchemaReady = true;
  }
}

function seedCityChatMessages(): void {
  const db = getDb();
  const cnt = db.prepare('SELECT COUNT(*) AS cnt FROM city_chat_messages').get() as { cnt: number };
  if (cnt.cnt > 0) return;

  const users = db.prepare("SELECT id, display_name, default_city FROM users WHERE role != 'admin' ORDER BY id LIMIT 6").all() as Array<{
    id: number;
    display_name: string;
    default_city: string;
  }>;
  if (!users.length) return;

  const u = (idx: number) => users[idx % users.length].id;
  const now = Date.now();
  const iso = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString();

  const ins = db.prepare(
    `INSERT INTO city_chat_messages (city, channel, user_id, content, msg_type, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  const seeds: Array<[string, string, number, string, string, string]> = [
    ['杭州', '同频广场', u(0), '今天北山街梧桐光线超温柔，准备四点过去断桥那边拍一卷富士胶片，有顺路的搭子吗？', 'text', iso(42)],
    ['杭州', '同频广场', u(1), '刚从大马弄出来，砂锅面不用排队！顺便看了一眼地图估算，从西湖骑车过去大概 14 分钟。', 'text', iso(28)],
    ['杭州', '同频广场', u(2), '想先确认一下现场环境的话，可以先点开断桥的 VR 实景预览看看机位和人流。', 'text', iso(15)],
    ['杭州', '找人同行', u(1), '今晚七点大马弄拼桌缺 2 位饭搭子，人均 60 左右，AA 制不踩雷～', 'invite', iso(12)],
    ['杭州', '找人同行', u(0), '周末想去良渚大屋顶看展顺便坐一下午，有人从西湖这边出发吗？可以拼车分摊。', 'invite', iso(6)],
    ['杭州', '情报速递', u(2), '白马湖文创市集本周开放报名了，已在「破界」同步标注坐标，方便大家提前看要花多久过去。', 'text', iso(33)],
    ['成都', '同频广场', u(3), '玉林西路下午三点以后阳光洒在竹椅上超级舒服，这边的手冲咖啡厅基本都有插座。', 'text', iso(35)],
    ['成都', '找人同行', u(3), '周末玉林东路谷子店 + 串串慢逛小队招募中，地铁过去也很方便，来不来？', 'invite', iso(18)],
    ['上海', '同频广场', u(4), '西岸美术馆门口滨江步道风不大，拍浦东天际线很出片，刚开了 VR 全景预览可以先云看一眼。', 'text', iso(25)],
    ['上海', '找人同行', u(4), '周末西岸看展后去滨江喝咖啡，还差 3 个人，审美同频的设计/摄影朋友欢迎加入！', 'invite', iso(10)],
    ['北京', '同频广场', u(5), '798 红砖广场今天人不算多，包豪斯老厂房光影很适合扫街。', 'text', iso(20)],
  ];

  for (const [city, channel, userId, content, msgType, createdAt] of seeds) {
    ins.run(city, channel, userId, content, msgType, createdAt);
  }
}

export function bearingDegrees(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toR = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(toR(lng2 - lng1)) * Math.cos(toR(lat2));
  const x =
    Math.cos(toR(lat1)) * Math.sin(toR(lat2)) -
    Math.sin(toR(lat1)) * Math.cos(toR(lat2)) * Math.cos(toR(lng2 - lng1));
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function estimateEta(distanceMeters: number) {
  const roadDist = Math.max(50, distanceMeters * 1.24);
  const walkingMinutes = Math.max(1, Math.round(roadDist / 78)); // ~4.7 km/h
  const bicyclingMinutes = Math.max(1, Math.round(roadDist / 235)); // ~14 km/h
  const drivingMinutes = Math.max(2, Math.round(roadDist / 480) + 3); // urban avg + pickup
  const transitMinutes = Math.max(4, Math.round(roadDist / 310) + 6); // wait + walk

  let recommendedMode: 'walking' | 'bicycling' | 'transit' | 'driving' = 'walking';
  let recommendedMinutes = walkingMinutes;
  let recommendedLabel = '步行';

  if (distanceMeters <= 1200) {
    recommendedMode = 'walking';
    recommendedMinutes = walkingMinutes;
    recommendedLabel = '步行';
  } else if (distanceMeters <= 4200) {
    recommendedMode = 'bicycling';
    recommendedMinutes = bicyclingMinutes;
    recommendedLabel = '骑行';
  } else if (distanceMeters <= 12000) {
    recommendedMode = 'transit';
    recommendedMinutes = transitMinutes;
    recommendedLabel = '地铁公交';
  } else {
    recommendedMode = 'driving';
    recommendedMinutes = drivingMinutes;
    recommendedLabel = '驾车';
  }

  return {
    walkingMinutes,
    bicyclingMinutes,
    transitMinutes,
    drivingMinutes,
    recommendedMode,
    recommendedMinutes,
    recommendedLabel,
    source: 'estimate' as const,
  };
}

export async function getMultiModeEta(input: {
  origin: { lng: number; lat: number };
  destination: { lng: number; lat: number };
  city: string;
}): Promise<{ distanceMeters: number; modes: EtaModeItem[]; bestMode: EtaModeItem; hasLiveAmap: boolean }> {
  const straightDist = Math.round(haversineMeters(input.origin.lat, input.origin.lng, input.destination.lat, input.destination.lng));
  const est = estimateEta(straightDist);
  const roadDist = Math.round(Math.max(50, straightDist * 1.24));

  const fallbackModes: EtaModeItem[] = [
    { mode: 'walking', label: '步行', durationMinutes: est.walkingMinutes, distanceMeters: roadDist, costEstimate: 0, source: 'estimate' },
    { mode: 'bicycling', label: '骑行', durationMinutes: est.bicyclingMinutes, distanceMeters: roadDist, costEstimate: roadDist > 2000 ? 2 : 1.5, source: 'estimate' },
    { mode: 'transit', label: '地铁公交', durationMinutes: est.transitMinutes, distanceMeters: roadDist, costEstimate: roadDist > 6000 ? 4 : 2, source: 'estimate' },
    { mode: 'driving', label: '打车/驾车', durationMinutes: est.drivingMinutes, distanceMeters: roadDist, costEstimate: Math.max(12, Math.round(11 + (roadDist / 1000) * 2.6)), source: 'estimate' },
  ];

  let hasLiveAmap = false;
  const resolved = await Promise.all(
    (['walking', 'bicycling', 'transit', 'driving'] as const).map(async (mode, idx) => {
      try {
        const res = await toolPlanRoute({
          origin: input.origin,
          destination: input.destination,
          mode,
          city: input.city,
        });
        if (res.ok && res.data && res.data.duration > 0 && res.data.distance > 0) {
          const isReal = res.summary.includes('高德') && !res.summary.includes('估算');
          if (isReal) hasLiveAmap = true;
          const dist = Math.round(res.data.distance);
          const mins = Math.max(1, Math.round(res.data.duration / 60));
          const costEstimate =
            mode === 'walking'
              ? 0
              : mode === 'bicycling'
                ? dist > 2000 ? 2 : 1.5
                : mode === 'transit'
                  ? 'cost' in res.data && res.data.cost > 0 ? Math.round(res.data.cost) : (dist > 6000 ? 4 : 2)
                  : Math.max(12, Math.round(11 + (dist / 1000) * 2.6));
          return {
            mode,
            label: fallbackModes[idx].label,
            durationMinutes: mins,
            distanceMeters: dist,
            costEstimate,
            source: (isReal ? 'amap' : 'estimate') as 'amap' | 'estimate',
          };
        }
      } catch {
        // use fallback below
      }
      return fallbackModes[idx];
    })
  );

  const bestMode = [...resolved].sort((a, b) => a.durationMinutes - b.durationMinutes)[0] ?? resolved[0];
  return {
    distanceMeters: bestMode.distanceMeters || straightDist,
    modes: resolved,
    bestMode,
    hasLiveAmap,
  };
}

function fuzzCoord(val: number, seed: number): number {
  // Subtle ~120-260m privacy jitter so exact home/live GPS is never exposed to strangers
  const offset = (((seed * 9301 + 49297) % 233280) / 233280 - 0.5) * 0.0036;
  return Number((val + offset).toFixed(5));
}

export function upsertUserPresence(
  userId: number,
  input: {
    city: string;
    lng: number;
    lat: number;
    statusText?: string;
    activityIntent?: string;
    visible?: boolean;
  }
) {
  initRadarSchema();
  const db = getDb();
  const now = new Date().toISOString();
  const visible = input.visible === false ? 0 : 1;
  const fuzzedLng = fuzzCoord(input.lng, userId + 3);
  const fuzzedLat = fuzzCoord(input.lat, userId + 17);
  const statusText = (input.statusText || '正在附近探索，欢迎打招呼').trim().slice(0, 60);
  const activityIntent = (input.activityIntent || 'explore').trim().slice(0, 32);

  db.prepare(
    `INSERT INTO user_presence (user_id, city, lng, lat, status_text, activity_intent, visible, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       city = excluded.city,
       lng = excluded.lng,
       lat = excluded.lat,
       status_text = excluded.status_text,
       activity_intent = excluded.activity_intent,
       visible = excluded.visible,
       updated_at = excluded.updated_at`
  ).run(userId, input.city || '杭州', fuzzedLng, fuzzedLat, statusText, activityIntent, visible, now);

  realtimeBus.emit('radar_update', { city: input.city || '杭州', updatedAt: now, userId });
  return { visible: Boolean(visible), city: input.city || '杭州', statusText, updatedAt: now };
}

export function getUserPresence(userId: number) {
  initRadarSchema();
  const db = getDb();
  const row = db.prepare('SELECT * FROM user_presence WHERE user_id = ?').get(userId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    city: String(row.city),
    lng: Number(row.lng),
    lat: Number(row.lat),
    statusText: String(row.status_text),
    activityIntent: String(row.activity_intent),
    visible: Number(row.visible) === 1,
    updatedAt: String(row.updated_at),
  };
}

function matchVrSceneForPlace(city: string, title = ''): string {
  const hay = `${city} ${title}`;
  if (hay.includes('西湖') || hay.includes('断桥') || hay.includes('北山街') || hay.includes('杭州')) return 'hangzhou-westlake';
  if (hay.includes('玉林') || hay.includes('芳草街') || hay.includes('成都')) return 'chengdu-yulin';
  if (hay.includes('西岸') || hay.includes('徐汇') || hay.includes('滨江') || hay.includes('上海')) return 'shanghai-westbund';
  if (hay.includes('798') || hay.includes('酒仙桥') || hay.includes('北京')) return 'beijing-798';
  return CITY_DEFAULT_VR[city] ?? 'hangzhou-westlake';
}

export function scanNearbyRadar(input: {
  city: string;
  origLng?: number;
  origLat?: number;
  radiusMeters?: number;
  viewerUserId?: number;
}): {
  city: string;
  origin: { lng: number; lat: number };
  radiusMeters: number;
  scannedAt: string;
  blips: RadarBlip[];
  stats: { onlineUsers: number; openActivities: number; geoIntel: number; nearestMinutes: number };
} {
  initRadarSchema();
  const city = input.city || '杭州';
  const anchor = CITY_ANCHORS[city] ?? CITY_ANCHORS['杭州'];
  const origin = {
    lng: Number.isFinite(input.origLng) ? Number(input.origLng) : anchor.lng,
    lat: Number.isFinite(input.origLat) ? Number(input.origLat) : anchor.lat,
  };
  const radiusMeters = Math.min(25000, Math.max(1000, Number(input.radiusMeters || 6000)));
  const db = getDb();

  // Live opt-in presence rows within last 24h
  const presenceRows = db
    .prepare(
      `SELECT p.user_id, p.city, p.lng, p.lat, p.status_text, p.activity_intent, p.visible, p.updated_at, u.display_name
       FROM user_presence p
       JOIN users u ON u.id = p.user_id
       WHERE p.visible = 1`
    )
    .all() as Array<Record<string, unknown>>;
  const presenceByUser = new Map<number, Record<string, unknown>>();
  for (const row of presenceRows) {
    presenceByUser.set(Number(row.user_id), row);
  }

  const blips: RadarBlip[] = [];
  const publicUsers = listPublicMapUsers(city);
  const seenUsers = new Set<number>();

  for (const u of publicUsers) {
    if (input.viewerUserId && u.userId === input.viewerUserId) continue;
    seenUsers.add(u.userId);
    const live = presenceByUser.get(u.userId);
    const lng = live ? Number(live.lng) : u.lng;
    const lat = live ? Number(live.lat) : u.lat;
    const dist = Math.round(haversineMeters(origin.lat, origin.lng, lat, lng));
    if (dist > radiusMeters) continue;
    const isFresh = live ? Date.now() - Date.parse(String(live.updated_at)) < 3600_000 : false;
    blips.push({
      id: `user-${u.userId}`,
      kind: 'user',
      refId: u.userId,
      name: u.nickname,
      subtitle: (live ? String(live.status_text) : u.bio) || '同城探索者，欢迎打招呼',
      category: u.interests[0] || '探索',
      city: u.city,
      lng,
      lat,
      distanceMeters: dist,
      bearingDeg: bearingDegrees(origin.lat, origin.lng, lat, lng),
      statusText: live ? String(live.status_text) : `关注：${u.interests.slice(0, 2).join(' · ')}`,
      online: true,
      isLivePresence: isFresh,
      avatarConfig: u.avatarConfig,
      sourceLabel: isFresh ? '实时位置授权' : '同城活跃档案',
      vrSceneId: matchVrSceneForPlace(city, u.nickname),
      eta: estimateEta(dist),
    });
  }

  // Also include any live-presence user in this city who wasn't in publicUsers list
  for (const [uid, live] of presenceByUser) {
    if (seenUsers.has(uid) || (input.viewerUserId && uid === input.viewerUserId)) continue;
    if (String(live.city) !== city) continue;
    const lng = Number(live.lng);
    const lat = Number(live.lat);
    const dist = Math.round(haversineMeters(origin.lat, origin.lng, lat, lng));
    if (dist > radiusMeters) continue;
    blips.push({
      id: `user-${uid}`,
      kind: 'user',
      refId: uid,
      name: String(live.display_name),
      subtitle: String(live.status_text),
      category: '实时雷达',
      city,
      lng,
      lat,
      distanceMeters: dist,
      bearingDeg: bearingDegrees(origin.lat, origin.lng, lat, lng),
      statusText: String(live.status_text),
      online: true,
      isLivePresence: true,
      avatarConfig: getUserAvatarConfig(uid),
      sourceLabel: '实时位置授权',
      vrSceneId: matchVrSceneForPlace(city),
      eta: estimateEta(dist),
    });
  }

  // Activities in the city (solve closed activity silos + show real travel ETA)
  const acts = listActivities({ city, viewerUserId: input.viewerUserId });
  for (const act of acts) {
    const dist = Math.round(haversineMeters(origin.lat, origin.lng, act.lat, act.lng));
    if (dist > Math.max(radiusMeters, 15000)) continue;
    const slotsLeft = Math.max(0, act.capacity - act.memberCount);
    blips.push({
      id: `act-${act.id}`,
      kind: 'activity',
      refId: act.id,
      name: act.title,
      subtitle: `${act.placeName} · ${act.startTime}`,
      category: act.category,
      city: act.city,
      lng: act.lng,
      lat: act.lat,
      distanceMeters: dist,
      bearingDeg: bearingDegrees(origin.lat, origin.lng, act.lat, act.lng),
      statusText: slotsLeft > 0 ? `招募中 · 余 ${slotsLeft} 位` : '名额已满',
      online: slotsLeft > 0,
      isLivePresence: true,
      slotsLeft,
      capacity: act.capacity,
      budgetPerPerson: act.budgetPerPerson,
      startTime: act.startTime,
      isVerified: act.isMerchantActivity,
      sourceLabel: act.isMerchantActivity ? '认证商家活动' : '社区发起人活动',
      vrSceneId: matchVrSceneForPlace(act.city, `${act.title} ${act.placeName}`),
      eta: estimateEta(dist),
    });
  }

  // Geo-anchored Intel items (breaking scattered info silos)
  const intelItems = listIntelItems().filter((i) => i.city === city && i.lng && i.lat);
  for (const intel of intelItems) {
    const dist = Math.round(haversineMeters(origin.lat, origin.lng, intel.lat!, intel.lng!));
    if (dist > Math.max(radiusMeters, 20000)) continue;
    blips.push({
      id: `intel-${intel.id}`,
      kind: 'intel',
      refId: intel.id,
      name: intel.title,
      subtitle: intel.placeName || intel.sourceName,
      category: intel.category,
      city: intel.city!,
      lng: intel.lng!,
      lat: intel.lat!,
      distanceMeters: dist,
      bearingDeg: bearingDegrees(origin.lat, origin.lng, intel.lat!, intel.lng!),
      statusText: intel.highlight || intel.sourceName,
      online: true,
      isLivePresence: intel.isLive,
      sourceLabel: `破界情报 · ${intel.sourceName}`,
      vrSceneId: matchVrSceneForPlace(intel.city!, `${intel.title} ${intel.placeName || ''}`),
      eta: estimateEta(dist),
    });
  }

  blips.sort((a, b) => a.distanceMeters - b.distanceMeters);
  const nearestMinutes = blips.length ? Math.min(...blips.map((b) => b.eta.recommendedMinutes)) : 0;

  return {
    city,
    origin,
    radiusMeters,
    scannedAt: new Date().toISOString(),
    blips,
    stats: {
      onlineUsers: blips.filter((b) => b.kind === 'user').length,
      openActivities: blips.filter((b) => b.kind === 'activity').length,
      geoIntel: blips.filter((b) => b.kind === 'intel').length,
      nearestMinutes,
    },
  };
}

export function listCityChatMessages(city: string, channel?: string, limit = 60): CityChatMessage[] {
  initRadarSchema();
  const db = getDb();
  const safeCity = city || '杭州';
  const rows = (
    channel && channel !== '全部'
      ? db
          .prepare(
            `SELECT m.*, u.display_name
             FROM city_chat_messages m
             JOIN users u ON u.id = m.user_id
             WHERE m.city = ? AND m.channel = ?
             ORDER BY m.id DESC LIMIT ?`
          )
          .all(safeCity, channel, limit)
      : db
          .prepare(
            `SELECT m.*, u.display_name
             FROM city_chat_messages m
             JOIN users u ON u.id = m.user_id
             WHERE m.city = ?
             ORDER BY m.id DESC LIMIT ?`
          )
          .all(safeCity, limit)
  ) as Array<Record<string, unknown>>;

  return rows.reverse().map((r) => ({
    id: Number(r.id),
    city: String(r.city),
    channel: String(r.channel),
    userId: Number(r.user_id),
    nickname: String(r.display_name),
    avatarConfig: getUserAvatarConfig(Number(r.user_id)),
    content: String(r.content),
    msgType: (r.msg_type === 'invite' || r.msg_type === 'location' ? r.msg_type : 'text') as CityChatMessage['msgType'],
    createdAt: String(r.created_at),
  }));
}

export function postCityChatMessage(input: {
  userId: number;
  city: string;
  channel: string;
  content: string;
  msgType?: 'text' | 'invite' | 'location';
}): CityChatMessage {
  initRadarSchema();
  const db = getDb();
  const city = (input.city || '杭州').trim().slice(0, 20);
  const channel = (input.channel || '同频广场').trim().slice(0, 20);
  const content = input.content.trim().slice(0, 1000);
  const msgType = input.msgType || 'text';
  const now = new Date().toISOString();

  const res = db
    .prepare(
      `INSERT INTO city_chat_messages (city, channel, user_id, content, msg_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(city, channel, input.userId, content, msgType, now);

  const user = db.prepare('SELECT display_name FROM users WHERE id = ?').get(input.userId) as { display_name: string } | undefined;
  const msg: CityChatMessage = {
    id: Number(res.lastInsertRowid),
    city,
    channel,
    userId: input.userId,
    nickname: user?.display_name || '探索者',
    avatarConfig: getUserAvatarConfig(input.userId),
    content,
    msgType,
    createdAt: now,
  };

  realtimeBus.emit('chat_message', msg);
  return msg;
}
