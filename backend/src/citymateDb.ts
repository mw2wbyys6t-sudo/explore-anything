import crypto from 'node:crypto';
import type { DatabaseSync } from './sqliteCompat.js';
import { getDb } from './db.js';
import type {
  ActivityCategory,
  ActivityMemberRecord,
  ActivityRecord,
  ActivityStatus,
  AvatarConfig,
  MomentPostRecord,
  PartnerRecommendation,
  TripRecord,
  TripStopRecord,
  UserFullProfile,
  UserProfile,
} from './types.js';

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  bodyType: 'standard',
  faceShape: 'oval',
  skinTone: '#FDE2D2',
  eyes: 'sparkle',
  eyebrows: 'natural',
  mouth: 'smile',
  frontHair: 'bangs',
  backHair: 'bob',
  hairColor: '#2B2D42',
  top: 'hoodie',
  topColor: '#2563EB',
  bottom: 'jeans',
  coat: 'none',
  shoes: 'sneakers',
  hat: 'none',
  glasses: 'none',
  earrings: 'none',
  bag: 'crossbody',
  accessory: 'camera',
  bgColor: '#E0F2FE',
};

function hashSeedPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function initCityMateSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_profiles (
      user_id INTEGER PRIMARY KEY,
      bio TEXT NOT NULL DEFAULT '',
      age_range TEXT NOT NULL DEFAULT '22-26',
      resident_city TEXT NOT NULL DEFAULT '杭州',
      interests_json TEXT NOT NULL DEFAULT '["摄影","咖啡社交","Citywalk"]',
      travel_prefs_json TEXT NOT NULL DEFAULT '["慢节奏","人文探索"]',
      budget_pref TEXT NOT NULL DEFAULT '500-1500元',
      social_pref TEXT NOT NULL DEFAULT '小队同行（2-4人）',
      show_on_map INTEGER NOT NULL DEFAULT 1,
      show_city INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS avatar_configs (
      user_id INTEGER PRIMARY KEY,
      config_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS avatar_outfits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      config_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_relations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_user_id INTEGER NOT NULL,
      to_user_id INTEGER NOT NULL,
      relation_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(from_user_id, to_user_id, relation_type)
    );

    CREATE TABLE IF NOT EXISTS activities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      creator_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      cover_url TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      time_type TEXT NOT NULL DEFAULT 'short',
      description TEXT NOT NULL,
      place_name TEXT NOT NULL,
      poi_id TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      lng REAL NOT NULL,
      lat REAL NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 6,
      budget_per_person REAL NOT NULL DEFAULT 0,
      conditions TEXT NOT NULL DEFAULT '欢迎同频伙伴加入',
      is_paid INTEGER NOT NULL DEFAULT 0,
      price REAL NOT NULL DEFAULT 0,
      needs_approval INTEGER NOT NULL DEFAULT 0,
      contact_info TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'recruiting',
      is_merchant_activity INTEGER NOT NULL DEFAULT 0,
      is_ad INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      activity_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'approved',
      joined_at TEXT NOT NULL,
      UNIQUE(activity_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS activity_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      activity_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      rating INTEGER NOT NULL DEFAULT 5,
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trips (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      city TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      budget REAL NOT NULL DEFAULT 800,
      preferences_json TEXT NOT NULL DEFAULT '[]',
      transport_mode TEXT NOT NULL DEFAULT 'transit',
      source TEXT NOT NULL DEFAULT 'manual',
      ai_summary TEXT NOT NULL DEFAULT '',
      budget_basis TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trip_stops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trip_id INTEGER NOT NULL,
      day_index INTEGER NOT NULL DEFAULT 1,
      order_index INTEGER NOT NULL DEFAULT 1,
      poi_id TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT '',
      lng REAL NOT NULL,
      lat REAL NOT NULL,
      estimated_cost REAL NOT NULL DEFAULT 0,
      duration_minutes INTEGER NOT NULL DEFAULT 90,
      note TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'amap'
    );

    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      images_json TEXT NOT NULL DEFAULT '[]',
      city TEXT NOT NULL DEFAULT '杭州',
      place_name TEXT NOT NULL DEFAULT '',
      poi_id TEXT NOT NULL DEFAULT '',
      lng REAL,
      lat REAL,
      activity_id INTEGER,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS post_likes (
      post_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS post_favorites (
      post_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS post_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS community_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      reply_to_id INTEGER,
      reply_to_name TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      likes_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_community_comments_target ON community_comments(target_type, target_id);

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL DEFAULT 'direct',
      title TEXT NOT NULL DEFAULT '',
      activity_id INTEGER,
      participant_ids_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      msg_type TEXT NOT NULL DEFAULT 'text',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'system',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS merchants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      merchant_name TEXT NOT NULL,
      store_name TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT NOT NULL,
      lng REAL NOT NULL,
      lat REAL NOT NULL,
      category TEXT NOT NULL,
      contact TEXT NOT NULL,
      license_note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      merchant_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      discount_text TEXT NOT NULL,
      city TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      total_count INTEGER NOT NULL DEFAULT 100,
      claimed_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL,
      target_type TEXT NOT NULL,
      target_id INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id INTEGER NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  seedCityMateDemoData(db);
}

function seedCityMateDemoData(db: DatabaseSync): void {
  const now = new Date().toISOString();

  // Ensure admin & extra demo travelers exist
  const ensureUser = (
    email: string,
    displayName: string,
    role: string,
    defaultCity: string,
    password: string,
    profile: {
      bio: string;
      ageRange: string;
      interests: string[];
      travelPrefs: string[];
      budgetPref: string;
      socialPref: string;
    },
    avatar: Partial<AvatarConfig>
  ): number => {
    const existing = db
      .prepare('SELECT id FROM users WHERE lower(email) = lower(?)')
      .get(email) as { id: number } | undefined;
    let userId: number;
    if (existing) {
      userId = existing.id;
    } else {
      const res = db
        .prepare(
          `INSERT INTO users (email, display_name, role, password_hash, default_city, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(email, displayName, role, hashSeedPassword(password), defaultCity, now);
      userId = Number(res.lastInsertRowid);
    }

    const hasProf = db.prepare('SELECT user_id FROM user_profiles WHERE user_id = ?').get(userId);
    if (!hasProf) {
      db.prepare(
        `INSERT INTO user_profiles (user_id, bio, age_range, resident_city, interests_json, travel_prefs_json, budget_pref, social_pref, show_on_map, show_city, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 'active', ?)`
      ).run(
        userId,
        profile.bio,
        profile.ageRange,
        defaultCity,
        JSON.stringify(profile.interests),
        JSON.stringify(profile.travelPrefs),
        profile.budgetPref,
        profile.socialPref,
        now
      );
    }

    const hasAvatar = db.prepare('SELECT user_id FROM avatar_configs WHERE user_id = ?').get(userId);
    if (!hasAvatar) {
      const fullAvatar: AvatarConfig = { ...DEFAULT_AVATAR_CONFIG, ...avatar };
      db.prepare('INSERT INTO avatar_configs (user_id, config_json, updated_at) VALUES (?, ?, ?)').run(
        userId,
        JSON.stringify(fullAvatar),
        now
      );
    }

    return userId;
  };

  const explorerId = ensureUser(
    'explorer@qianyu.map',
    '林栖 · 城市探索家',
    'explorer',
    '杭州',
    'Explore2026!',
    {
      bio: '喜欢在老城区找独立咖啡馆和胶片机位，周末常出没西湖与运河边。',
      ageRange: '22-26',
      interests: ['摄影', '咖啡社交', '动漫', 'Citywalk'],
      travelPrefs: ['慢节奏', '人文探索', '街头美食'],
      budgetPref: '500-1200元',
      socialPref: '小队同行（2-4人）',
    },
    {
      frontHair: 'airy',
      backHair: 'ponytail',
      hairColor: '#3B2F2F',
      top: 'hoodie',
      topColor: '#2563EB',
      accessory: 'camera',
      bgColor: '#DBEAFE',
    }
  );

  const merchantIdUser = ensureUser(
    'merchant@qianyu.map',
    '周策 · 选址策略师',
    'commercial',
    '杭州',
    'BizMap2026!',
    {
      bio: '独立咖啡与城市文化空间主理人，定期举办周末胶片沙龙与城市漫步。',
      ageRange: '27-32',
      interests: ['咖啡社交', '看展', '商业空间', '摄影'],
      travelPrefs: ['深度探店', '建筑美学'],
      budgetPref: '800-2000元',
      socialPref: '兴趣沙龙（4-8人）',
    },
    {
      frontHair: 'side_part',
      backHair: 'short',
      hairColor: '#1E293B',
      top: 'shirt',
      topColor: '#0F766E',
      coat: 'trench',
      glasses: 'square',
      accessory: 'none',
      bgColor: '#CCFBF1',
    }
  );

  ensureUser(
    'admin@citymate.app',
    'CityMate 运营官',
    'admin',
    '杭州',
    'Admin2026!',
    {
      bio: 'CityMate 平台审核与城市安全守护者。',
      ageRange: '25-30',
      interests: ['城市运营', '旅游', '看展'],
      travelPrefs: ['全城探索'],
      budgetPref: '500-1500元',
      socialPref: '平台活动',
    },
    {
      frontHair: 'curtain',
      backHair: 'short',
      hairColor: '#312E81',
      top: 'knit',
      topColor: '#4338CA',
      glasses: 'round',
      bgColor: '#E0E7FF',
    }
  );

  const suheId = ensureUser(
    'suhe@citymate.app',
    '苏禾 · 胶片与次元',
    'explorer',
    '成都',
    'CityMate2026!',
    {
      bio: '成都土著二次元摄影师，周末喜欢去玉林路喝手冲、逛谷子店、拍街景。',
      ageRange: '20-24',
      interests: ['动漫', '摄影', '美食', '咖啡社交'],
      travelPrefs: ['美食打卡', '二次元巡礼', '不赶行程'],
      budgetPref: '500-1000元',
      socialPref: '2-3人小队',
    },
    {
      eyes: 'cat',
      mouth: 'cat_mouth',
      frontHair: 'bangs',
      backHair: 'twin_tails',
      hairColor: '#9D174D',
      top: 'sailor',
      topColor: '#EC4899',
      hat: 'beret',
      bag: 'camera_bag',
      accessory: 'camera',
      bgColor: '#FCE7F3',
    }
  );

  const luliId = ensureUser(
    'luli@citymate.app',
    '陆离 · 展馆漫游者',
    'explorer',
    '上海',
    'CityMate2026!',
    {
      bio: '在沪设计师，热爱当代艺术展、静安老洋房和周末 Citywalk。',
      ageRange: '24-28',
      interests: ['看展', '摄影', '动漫', '美食'],
      travelPrefs: ['艺术漫步', '建筑摄影'],
      budgetPref: '800-1500元',
      socialPref: '安静同频搭子',
    },
    {
      eyes: 'calm',
      frontHair: 'side_part',
      backHair: 'long_straight',
      hairColor: '#0F172A',
      top: 'knit',
      topColor: '#0284C7',
      coat: 'cardigan',
      glasses: 'round',
      bag: 'crossbody',
      accessory: 'headphones',
      bgColor: '#E0F2FE',
    }
  );

  const chenyuId = ensureUser(
    'chenyu@citymate.app',
    '陈屿 · 山野骑行侠',
    'explorer',
    '杭州',
    'CityMate2026!',
    {
      bio: '环西湖与龙井山路常客，喜欢户外徒步、运动社交与夜市小吃。',
      ageRange: '23-27',
      interests: ['运动', '旅游', '美食', '摄影'],
      travelPrefs: ['户外轻徒步', '日落打卡'],
      budgetPref: '300-800元',
      socialPref: '活力小队',
    },
    {
      eyes: 'gentle',
      mouth: 'grin',
      frontHair: 'spiky',
      backHair: 'short',
      hairColor: '#92400E',
      top: 'tee',
      topColor: '#EA580C',
      hat: 'cap',
      bag: 'backpack',
      accessory: 'none',
      bgColor: '#FFEDD5',
    }
  );

  // Seed merchants
  const merchantCount = db.prepare('SELECT COUNT(*) as cnt FROM merchants').get() as { cnt: number };
  if (merchantCount.cnt === 0) {
    const mRes = db
      .prepare(
        `INSERT INTO merchants (user_id, merchant_name, store_name, city, address, lng, lat, category, contact, license_note, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?)`
      )
      .run(
        merchantIdUser,
        '晓风暗香文化空间',
        '晓风暗香咖啡馆（拱墅店）',
        '杭州',
        '杭州市拱墅区丽水路108号',
        120.1604,
        30.2649,
        '咖啡社交',
        '13800138000',
        '营业执照已核验 · 统一社会信用代码 91330105MA2K...',
        now
      );
    const mId = Number(mRes.lastInsertRowid);
    db.prepare(
      `INSERT INTO coupons (merchant_id, title, discount_text, city, valid_until, total_count, claimed_count, created_at)
       VALUES (?, ?, ?, ?, ?, 100, 18, ?)`
    ).run(mId, '周末胶片沙龙手冲立减券', '满50减15元', '杭州', '2026-12-31', now);
  }

  // Seed activities
  const actCount = db.prepare('SELECT COUNT(*) as cnt FROM activities').get() as { cnt: number };
  if (actCount.cnt === 0) {
    const insertAct = db.prepare(`
      INSERT INTO activities (
        creator_id, title, cover_url, category, time_type, description,
        place_name, poi_id, city, address, lng, lat,
        start_time, end_time, capacity, budget_per_person, conditions,
        is_paid, price, needs_approval, contact_info, status, is_merchant_activity, is_ad, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const addAct = (
      creatorId: number,
      title: string,
      category: ActivityCategory,
      timeType: 'instant' | 'short' | 'long',
      description: string,
      placeName: string,
      city: string,
      address: string,
      lng: number,
      lat: number,
      startTime: string,
      endTime: string,
      capacity: number,
      budget: number,
      isMerchant: boolean,
      memberIds: number[]
    ) => {
      const r = insertAct.run(
        creatorId,
        title,
        '',
        category,
        timeType,
        description,
        placeName,
        '',
        city,
        address,
        lng,
        lat,
        startTime,
        endTime,
        capacity,
        budget,
        '友善守时，AA制透明消费',
        0,
        0,
        0,
        '报名后在活动群内沟通',
        'recruiting',
        isMerchant ? 1 : 0,
        isMerchant ? 1 : 0,
        now
      );
      const actId = Number(r.lastInsertRowid);
      const insMem = db.prepare(
        `INSERT OR IGNORE INTO activity_members (activity_id, user_id, status, joined_at) VALUES (?, ?, 'approved', ?)`
      );
      insMem.run(actId, creatorId, now);
      for (const uid of memberIds) insMem.run(actId, uid, now);
      return actId;
    };

    const a1 = addAct(
      explorerId,
      '西湖断桥日落胶片摄影局',
      '摄影',
      'short',
      '周六下午4点在断桥残雪集合，沿着北山街拍秋日光影与湖面日落，结束后去附近小馆吃杭帮菜。',
      '西湖断桥残雪',
      '杭州',
      '杭州市西湖区北山街断桥',
      120.1515,
      30.2591,
      '2026-12-19 16:00',
      '2026-12-19 19:30',
      6,
      80,
      false,
      [chenyuId]
    );

    addAct(
      merchantIdUser,
      '【商家合作】晓风咖啡周末二次元手冲与摄影沙龙',
      '咖啡社交',
      'short',
      '门店包场交流手冲咖啡、富士色彩配方与城市探店机位，到店即享 CityMate 专属饮品优惠。',
      '晓风暗香咖啡馆（拱墅店）',
      '杭州',
      '杭州市拱墅区丽水路108号',
      120.1604,
      30.2649,
      '2026-12-20 14:00',
      '2026-12-20 17:00',
      10,
      45,
      true,
      [explorerId]
    );

    addAct(
      chenyuId,
      '今晚七点 · 大马弄烟火夜市找3位饭搭子',
      '美食',
      'instant',
      '想尝葱包桧、定胜糕和砂锅面，一个人点不了太多，欢迎附近爱吃的伙伴一起拼桌！',
      '大马弄市集',
      '杭州',
      '杭州市上城区大马弄',
      120.1722,
      30.2368,
      '2026-12-16 19:00',
      '2026-12-16 21:00',
      4,
      60,
      false,
      []
    );

    addAct(
      suheId,
      '成都玉林路动漫谷子店+地道美食慢逛',
      '美食',
      'short',
      '从玉林东路出发，打卡独立咖啡、天府红二次元楼层和巷子串串，全程慢节奏不赶路。',
      '玉林东路特色街区',
      '成都',
      '成都市武侯区玉林东路',
      104.0668,
      30.6382,
      '2026-12-20 13:30',
      '2026-12-20 18:30',
      5,
      120,
      false,
      []
    );

    addAct(
      luliId,
      '上海西岸美术馆看展 + 滨江咖啡漫步',
      '看展',
      'short',
      '一起看近期当代艺术特展，展后沿徐汇滨江散步拍照，寻找审美同频的设计/摄影伙伴。',
      '西岸美术馆',
      '上海',
      '上海市徐汇区龙腾大道2600号',
      121.4567,
      31.1743,
      '2026-12-21 14:00',
      '2026-12-21 17:30',
      6,
      100,
      false,
      []
    );

    // Seed an activity group conversation for a1
    const convRes = db
      .prepare(
        `INSERT INTO conversations (type, title, activity_id, participant_ids_json, created_at)
         VALUES ('activity', ?, ?, ?, ?)`
      )
      .run('西湖断桥日落胶片摄影局 · 活动群', a1, JSON.stringify([explorerId, chenyuId]), now);
    const convId = Number(convRes.lastInsertRowid);
    db.prepare(
      `INSERT INTO messages (conversation_id, sender_id, content, msg_type, created_at)
       VALUES (?, ?, ?, 'text', ?)`
    ).run(convId, explorerId, '欢迎大家加入西湖日落摄影局！记得带好相机或手机广角镜头~', now);
  }

  // Seed moments posts
  const postCount = db.prepare('SELECT COUNT(*) as cnt FROM posts').get() as { cnt: number };
  if (postCount.cnt === 0) {
    const insPost = db.prepare(`
      INSERT INTO posts (user_id, content, images_json, city, place_name, poi_id, lng, lat, activity_id, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'published', ?)
    `);
    insPost.run(
      explorerId,
      '北山街傍晚五点半那段梧桐影子最长。顺着巷子拐进去有两家手冲，一家只有六个座位，老板话少但豆子很好。周末想再约一次日落。',
      JSON.stringify([]),
      '杭州',
      '北山街',
      '',
      120.1489,
      30.2584,
      now
    );
    insPost.run(
      suheId,
      '成都两天八百块，花了六百出头。上午天府红淘谷子，走十分钟到人民公园喝茶，晚上玉林路串串，一点都不赶。',
      JSON.stringify([]),
      '成都',
      '人民公园',
      '',
      104.0581,
      30.6596,
      now
    );
    insPost.run(
      luliId,
      '徐汇滨江的展太好拍了，建筑线条和江风很配。欢迎同在上海喜欢看展和咖啡的朋友来找我组队！',
      JSON.stringify([]),
      '上海',
      '西岸美术馆',
      '',
      121.4567,
      31.1743,
      now
    );
  }

  // Seed human-voice 探店笔记 (idempotent: keyed by content prefix), with staggered timestamps
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const NOTES: Array<[number, string, string, string, number, number, number]> = [
    [chenyuId, '满觉陇那家没招牌的桂花酿小铺还开着，老板娘说今年桂花晚了十天。下午四点去光线最好，记得带零钱，扫码信号时有时无。', '杭州', '满觉陇路', 120.1352, 30.2296, 38],
    [explorerId, '下雨天别去断桥了，人挤人。去北山街的纯真年代书吧，二楼靠窗那张桌子能看到保俶塔，一杯茶坐一下午没人赶。', '杭州', '北山街', 120.1489, 30.2584, 95],
    [suheId, '玉林西路的串串我吃了七年，这家换了老板味道没变。九点以后排队短，冰粉加一份醪糟，别客气。', '成都', '玉林西路', 104.0573, 30.6305, 160],
    [luliId, '武康路周六上午十点前人还少，梧桐叶黄了一半。拐进湖南路那段更安静，有家花店门口的猫会主动蹭人。', '上海', '武康路', 121.4378, 31.2068, 260],
    [suheId, '鹤鸣茶社的盖碗茶涨到了 25，还是值。掏耳朵师傅姓王，手很稳。建议工作日去，周末全是拍照的。', '成都', '人民公园', 104.0581, 30.6596, 420],
    [chenyuId, '五道营胡同那家黑胶店周三下午有老板自己放碟，不卖票，买杯咖啡就能听。今天放的是邓丽君日语专辑。', '北京', '五道营胡同', 116.4106, 39.9478, 600],
  ];
  const findPost = db.prepare('SELECT id FROM posts WHERE content LIKE ? LIMIT 1');
  const insNote = db.prepare(`
    INSERT INTO posts (user_id, content, images_json, city, place_name, poi_id, lng, lat, activity_id, status, created_at)
    VALUES (?, ?, '[]', ?, ?, '', ?, ?, NULL, 'published', ?)
  `);
  const insComment = db.prepare('INSERT INTO post_comments (post_id, user_id, content, created_at) VALUES (?, ?, ?, ?)');
  const insLike = db.prepare('INSERT OR IGNORE INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)');
  const REPLIES = ['收藏了，周末就去', '真的！上次去刚好碰到老板在', '求个具体门牌号', '这个时间点很懂行'];
  NOTES.forEach(([uid, content, city, place, lng, lat, minutesAgo], i) => {
    if (findPost.get(content.slice(0, 12) + '%')) return;
    const r = insNote.run(uid, content, city, place, lng, lat, ago(minutesAgo));
    const pid = Number(r.lastInsertRowid);
    const others = [explorerId, suheId, luliId, chenyuId].filter((x) => x !== uid);
    insComment.run(pid, others[i % others.length], REPLIES[i % REPLIES.length], ago(Math.max(1, minutesAgo - 12)));
    others.slice(0, 1 + (i % 3)).forEach((o) => insLike.run(pid, o, ago(minutesAgo - 5)));
  });

  // Seed starter notifications for explorer
  const notifCount = db
    .prepare('SELECT COUNT(*) as cnt FROM notifications WHERE user_id = ?')
    .get(explorerId) as { cnt: number };
  if (notifCount.cnt === 0) {
    db.prepare(
      `INSERT INTO notifications (user_id, title, body, category, is_read, created_at)
       VALUES (?, ?, ?, 'activity', 0, ?)`
    ).run(explorerId, '新成员加入活动', '陈屿 · 山野骑行侠 已加入你的「西湖断桥日落胶片摄影局」', now);
  }
}

export function getUserAvatarConfig(userId: number): AvatarConfig {
  const db = getDb();
  const row = db.prepare('SELECT config_json FROM avatar_configs WHERE user_id = ?').get(userId) as
    | { config_json: string }
    | undefined;
  if (!row) return { ...DEFAULT_AVATAR_CONFIG };
  try {
    return { ...DEFAULT_AVATAR_CONFIG, ...JSON.parse(row.config_json) };
  } catch {
    return { ...DEFAULT_AVATAR_CONFIG };
  }
}

export function saveUserAvatarConfig(userId: number, config: Partial<AvatarConfig>): AvatarConfig {
  const db = getDb();
  const merged: AvatarConfig = { ...getUserAvatarConfig(userId), ...config };
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO avatar_configs (user_id, config_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET config_json = excluded.config_json, updated_at = excluded.updated_at`
  ).run(userId, JSON.stringify(merged), now);
  return merged;
}

export function getUserFullProfile(userId: number): UserFullProfile | null {
  const db = getDb();
  const u = db
    .prepare('SELECT id, email, display_name, role, default_city, created_at FROM users WHERE id = ?')
    .get(userId) as
    | {
        id: number;
        email: string;
        display_name: string;
        role: UserProfile['role'];
        default_city: string;
        created_at: string;
      }
    | undefined;
  if (!u) return null;

  const p = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(userId) as
    | {
        bio: string;
        age_range: string;
        resident_city: string;
        interests_json: string;
        travel_prefs_json: string;
        budget_pref: string;
        social_pref: string;
        show_on_map: number;
        show_city: number;
        status: 'active' | 'banned';
      }
    | undefined;

  return {
    id: u.id,
    email: u.email,
    displayName: u.display_name,
    role: u.role,
    defaultCity: u.default_city,
    createdAt: u.created_at,
    bio: p?.bio ?? '热爱城市探索与同频社交',
    ageRange: p?.age_range ?? '22-26',
    residentCity: p?.resident_city ?? u.default_city,
    interests: p ? JSON.parse(p.interests_json) : ['摄影', '咖啡社交'],
    travelPreferences: p ? JSON.parse(p.travel_prefs_json) : ['慢节奏'],
    budgetPref: p?.budget_pref ?? '500-1200元',
    socialPref: p?.social_pref ?? '小队同行（2-4人）',
    showOnMap: p ? p.show_on_map === 1 : true,
    showCity: p ? p.show_city === 1 : true,
    status: p?.status ?? 'active',
    avatarConfig: getUserAvatarConfig(userId),
  };
}

export function updateUserFullProfile(
  userId: number,
  patch: Partial<{
    displayName: string;
    defaultCity: string;
    bio: string;
    ageRange: string;
    residentCity: string;
    interests: string[];
    travelPreferences: string[];
    budgetPref: string;
    socialPref: string;
    showOnMap: boolean;
    showCity: boolean;
  }>
): UserFullProfile | null {
  const db = getDb();
  const current = getUserFullProfile(userId);
  if (!current) return null;

  if (patch.displayName || patch.defaultCity) {
    db.prepare('UPDATE users SET display_name = ?, default_city = ? WHERE id = ?').run(
      patch.displayName?.trim() || current.displayName,
      patch.defaultCity?.trim() || current.defaultCity,
      userId
    );
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO user_profiles (
       user_id, bio, age_range, resident_city, interests_json, travel_prefs_json,
       budget_pref, social_pref, show_on_map, show_city, status, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
     ON CONFLICT(user_id) DO UPDATE SET
       bio = excluded.bio,
       age_range = excluded.age_range,
       resident_city = excluded.resident_city,
       interests_json = excluded.interests_json,
       travel_prefs_json = excluded.travel_prefs_json,
       budget_pref = excluded.budget_pref,
       social_pref = excluded.social_pref,
       show_on_map = excluded.show_on_map,
       show_city = excluded.show_city,
       updated_at = excluded.updated_at`
  ).run(
    userId,
    patch.bio ?? current.bio,
    patch.ageRange ?? current.ageRange,
    patch.residentCity ?? current.residentCity,
    JSON.stringify(patch.interests ?? current.interests),
    JSON.stringify(patch.travelPreferences ?? current.travelPreferences),
    patch.budgetPref ?? current.budgetPref,
    patch.socialPref ?? current.socialPref,
    (patch.showOnMap ?? current.showOnMap) ? 1 : 0,
    (patch.showCity ?? current.showCity) ? 1 : 0,
    now
  );

  return getUserFullProfile(userId);
}

export function listPublicMapUsers(city?: string): Array<{
  userId: number;
  nickname: string;
  city: string;
  interests: string[];
  bio: string;
  avatarConfig: AvatarConfig;
  lng: number;
  lat: number;
}> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.id, u.display_name, u.default_city, p.bio, p.resident_city, p.interests_json, p.show_on_map
       FROM users u
       JOIN user_profiles p ON p.user_id = u.id
       WHERE p.show_on_map = 1 AND p.status = 'active' AND u.role != 'admin'`
    )
    .all() as Array<{
    id: number;
    display_name: string;
    default_city: string;
    bio: string;
    resident_city: string;
    interests_json: string;
  }>;

  const cityAnchors: Record<string, { lng: number; lat: number }> = {
    杭州: { lng: 120.1551, lat: 30.2588 },
    上海: { lng: 121.4737, lat: 31.2304 },
    成都: { lng: 104.0668, lat: 30.657 },
    北京: { lng: 116.4074, lat: 39.9042 },
  };

  return rows
    .filter((r) => !city || r.resident_city === city || r.default_city === city)
    .map((r, idx) => {
      const c = r.resident_city || r.default_city || '杭州';
      const anchor = cityAnchors[c] ?? cityAnchors['杭州'];
      // Privacy-preserving coarse offset (~500m-1.5km) rather than exact live GPS
      const angle = ((r.id * 137.5 + idx * 45) % 360) * (Math.PI / 180);
      const dist = 0.008 + ((r.id % 5) * 0.003);
      return {
        userId: r.id,
        nickname: r.display_name,
        city: c,
        interests: JSON.parse(r.interests_json),
        bio: r.bio,
        avatarConfig: getUserAvatarConfig(r.id),
        lng: Number((anchor.lng + Math.cos(angle) * dist).toFixed(5)),
        lat: Number((anchor.lat + Math.sin(angle) * dist).toFixed(5)),
      };
    });
}

// ================== Activities ==================

export function listActivities(filters: {
  city?: string;
  category?: string;
  keyword?: string;
  status?: string;
  viewerUserId?: number;
}): ActivityRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT a.*, u.display_name as creator_name
       FROM activities a
       JOIN users u ON u.id = a.creator_id
       ORDER BY a.id DESC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows
    .filter((r) => {
      if (filters.city && r.city !== filters.city) return false;
      if (filters.category && filters.category !== '全部' && r.category !== filters.category) return false;
      if (filters.status && r.status !== filters.status) return false;
      if (filters.keyword) {
        const q = filters.keyword.toLowerCase();
        const hay = `${r.title} ${r.description} ${r.place_name} ${r.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map((r) => mapActivityRow(db, r, filters.viewerUserId));
}

function mapActivityRow(
  db: DatabaseSync,
  r: Record<string, unknown>,
  viewerUserId?: number
): ActivityRecord {
  const actId = Number(r.id);
  const counts = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as approved_cnt,
         SUM(CASE WHEN status = 'waitlist' THEN 1 ELSE 0 END) as waitlist_cnt
       FROM activity_members WHERE activity_id = ?`
    )
    .get(actId) as { approved_cnt: number | null; waitlist_cnt: number | null };

  let myStatus: ActivityRecord['myStatus'] = null;
  if (viewerUserId && viewerUserId > 0) {
    const mine = db
      .prepare('SELECT status FROM activity_members WHERE activity_id = ? AND user_id = ?')
      .get(actId, viewerUserId) as { status: ActivityRecord['myStatus'] } | undefined;
    myStatus = mine?.status ?? null;
  }

  return {
    id: actId,
    creatorId: Number(r.creator_id),
    creatorName: String(r.creator_name || '城市发起人'),
    creatorAvatar: getUserAvatarConfig(Number(r.creator_id)),
    title: String(r.title),
    coverUrl: String(r.cover_url || ''),
    category: r.category as ActivityCategory,
    timeType: r.time_type as ActivityRecord['timeType'],
    description: String(r.description),
    placeName: String(r.place_name),
    poiId: String(r.poi_id || ''),
    city: String(r.city),
    address: String(r.address || ''),
    lng: Number(r.lng),
    lat: Number(r.lat),
    startTime: String(r.start_time),
    endTime: String(r.end_time),
    capacity: Number(r.capacity),
    memberCount: Number(counts.approved_cnt ?? 0),
    waitlistCount: Number(counts.waitlist_cnt ?? 0),
    budgetPerPerson: Number(r.budget_per_person ?? 0),
    conditions: String(r.conditions || ''),
    isPaid: Number(r.is_paid) === 1,
    price: Number(r.price ?? 0),
    needsApproval: Number(r.needs_approval) === 1,
    contactInfo: String(r.contact_info || ''),
    status: r.status as ActivityStatus,
    isMerchantActivity: Number(r.is_merchant_activity) === 1,
    isAd: Number(r.is_ad) === 1,
    joinedByMe: myStatus === 'approved' || myStatus === 'pending' || myStatus === 'waitlist',
    myStatus,
    createdAt: String(r.created_at),
  };
}

export function getActivityById(id: number, viewerUserId?: number): ActivityRecord | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT a.*, u.display_name as creator_name
       FROM activities a
       JOIN users u ON u.id = a.creator_id
       WHERE a.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  return mapActivityRow(db, row, viewerUserId);
}

export function createActivityRecord(
  creatorId: number,
  input: {
    title: string;
    category: ActivityCategory;
    timeType?: 'instant' | 'short' | 'long';
    description: string;
    placeName: string;
    poiId?: string;
    city: string;
    address?: string;
    lng: number;
    lat: number;
    startTime: string;
    endTime?: string;
    capacity?: number;
    budgetPerPerson?: number;
    conditions?: string;
    isPaid?: boolean;
    price?: number;
    needsApproval?: boolean;
    contactInfo?: string;
    isMerchantActivity?: boolean;
  }
): ActivityRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO activities (
        creator_id, title, cover_url, category, time_type, description,
        place_name, poi_id, city, address, lng, lat, start_time, end_time,
        capacity, budget_per_person, conditions, is_paid, price, needs_approval,
        contact_info, status, is_merchant_activity, is_ad, created_at
      ) VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recruiting', ?, ?, ?)`
    )
    .run(
      creatorId,
      input.title.trim(),
      input.category,
      input.timeType || 'short',
      input.description.trim(),
      input.placeName.trim(),
      input.poiId || '',
      input.city.trim(),
      input.address || '',
      input.lng,
      input.lat,
      input.startTime,
      input.endTime || input.startTime,
      Math.max(2, Number(input.capacity ?? 6)),
      Number(input.budgetPerPerson ?? 0),
      input.conditions || '友善守时，AA制',
      input.isPaid ? 1 : 0,
      Number(input.price ?? 0),
      input.needsApproval ? 1 : 0,
      input.contactInfo || '活动群内联系',
      input.isMerchantActivity ? 1 : 0,
      input.isMerchantActivity ? 1 : 0,
      now
    );

  const actId = Number(res.lastInsertRowid);
  db.prepare(
    `INSERT INTO activity_members (activity_id, user_id, status, joined_at) VALUES (?, ?, 'approved', ?)`
  ).run(actId, creatorId, now);

  // Auto-create activity group chat
  db.prepare(
    `INSERT INTO conversations (type, title, activity_id, participant_ids_json, created_at)
     VALUES ('activity', ?, ?, ?, ?)`
  ).run(`${input.title.trim()} · 活动群`, actId, JSON.stringify([creatorId]), now);

  return getActivityById(actId, creatorId)!;
}

export function joinActivityRecord(
  activityId: number,
  userId: number
): { ok: boolean; status: string; message: string } {
  const db = getDb();
  const act = getActivityById(activityId, userId);
  if (!act) return { ok: false, status: 'not_found', message: '活动不存在' };
  if (act.status === 'cancelled' || act.status === 'ended') {
    return { ok: false, status: act.status, message: '该活动已结束或已取消' };
  }

  const existing = db
    .prepare('SELECT id, status FROM activity_members WHERE activity_id = ? AND user_id = ?')
    .get(activityId, userId) as { id: number; status: string } | undefined;
  if (existing && existing.status !== 'rejected') {
    return { ok: true, status: existing.status, message: '你已在报名名单中' };
  }

  let nextStatus: 'approved' | 'pending' | 'waitlist' = 'approved';
  if (act.memberCount >= act.capacity) {
    nextStatus = 'waitlist';
  } else if (act.needsApproval) {
    nextStatus = 'pending';
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO activity_members (activity_id, user_id, status, joined_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(activity_id, user_id) DO UPDATE SET status = excluded.status, joined_at = excluded.joined_at`
  ).run(activityId, userId, nextStatus, now);

  if (nextStatus === 'approved' && act.memberCount + 1 >= act.capacity) {
    db.prepare(`UPDATE activities SET status = 'full' WHERE id = ?`).run(activityId);
  }

  // Notify creator
  if (act.creatorId !== userId) {
    const joiner = getUserFullProfile(userId);
    db.prepare(
      `INSERT INTO notifications (user_id, title, body, category, is_read, created_at)
       VALUES (?, ?, ?, 'activity', 0, ?)`
    ).run(
      act.creatorId,
      '活动报名更新',
      `${joiner?.displayName ?? '有新伙伴'} ${nextStatus === 'waitlist' ? '加入候补' : nextStatus === 'pending' ? '申请加入' : '已加入'}「${act.title}」`,
      now
    );
  }

  // Add to activity group conversation if approved
  if (nextStatus === 'approved') {
    const conv = db.prepare('SELECT id, participant_ids_json FROM conversations WHERE activity_id = ?').get(activityId) as
      | { id: number; participant_ids_json: string }
      | undefined;
    if (conv) {
      const ids = JSON.parse(conv.participant_ids_json) as number[];
      if (!ids.includes(userId)) {
        ids.push(userId);
        db.prepare('UPDATE conversations SET participant_ids_json = ? WHERE id = ?').run(
          JSON.stringify(ids),
          conv.id
        );
      }
    }
  }

  return {
    ok: true,
    status: nextStatus,
    message:
      nextStatus === 'approved'
        ? '报名成功！已加入活动群聊'
        : nextStatus === 'pending'
          ? '已提交报名申请，等待发起人审核'
          : '名额已满，已进入候补名单',
  };
}

export function leaveActivityRecord(activityId: number, userId: number): boolean {
  const db = getDb();
  const res = db
    .prepare('DELETE FROM activity_members WHERE activity_id = ? AND user_id = ?')
    .run(activityId, userId);
  if (res.changes > 0) {
    db.prepare(`UPDATE activities SET status = 'recruiting' WHERE id = ? AND status = 'full'`).run(activityId);
  }
  return res.changes > 0;
}

export function listActivityMembers(activityId: number): ActivityMemberRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT m.id, m.activity_id, m.user_id, m.status, m.joined_at, u.display_name, p.interests_json
       FROM activity_members m
       JOIN users u ON u.id = m.user_id
       LEFT JOIN user_profiles p ON p.user_id = m.user_id
       WHERE m.activity_id = ?
       ORDER BY m.id ASC`
    )
    .all(activityId) as Array<{
    id: number;
    activity_id: number;
    user_id: number;
    status: ActivityMemberRecord['status'];
    joined_at: string;
    display_name: string;
    interests_json: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    activityId: r.activity_id,
    userId: r.user_id,
    nickname: r.display_name,
    avatarConfig: getUserAvatarConfig(r.user_id),
    interests: r.interests_json ? JSON.parse(r.interests_json) : [],
    status: r.status,
    joinedAt: r.joined_at,
  }));
}

// ================== Partner Matching (0.35I + 0.30T + 0.20D + 0.15B) ==================

function parseBudgetRange(str: string): [number, number] {
  const nums = str.match(/\d+/g)?.map(Number) ?? [];
  if (nums.length >= 2) return [nums[0], nums[1]];
  if (nums.length === 1) return [0, nums[0]];
  return [500, 1500];
}

export function recommendPartners(
  viewerUserId: number,
  filters?: { city?: string; interest?: string; maxBudget?: number }
): PartnerRecommendation[] {
  const db = getDb();
  const viewer = viewerUserId > 0 ? getUserFullProfile(viewerUserId) : null;
  const rows = db
    .prepare(`SELECT id FROM users WHERE id != ? AND role != 'admin'`)
    .all(viewerUserId) as Array<{ id: number }>;

  const results: PartnerRecommendation[] = [];
  for (const r of rows) {
    const candidate = getUserFullProfile(r.id);
    if (!candidate || candidate.status === 'banned') continue;

    if (filters?.city && candidate.residentCity !== filters.city && candidate.defaultCity !== filters.city) {
      continue;
    }
    if (filters?.interest && !candidate.interests.some((i) => i.includes(filters.interest!))) {
      continue;
    }
    const [cMin, cMax] = parseBudgetRange(candidate.budgetPref);
    if (filters?.maxBudget && cMin > filters.maxBudget) {
      continue;
    }

    const viewerInterests = viewer?.interests ?? ['摄影', '咖啡社交', '动漫'];
    const common = candidate.interests.filter((i) => viewerInterests.includes(i));
    const unionSize = new Set([...viewerInterests, ...candidate.interests]).size || 1;
    const interestScore = Math.min(100, Math.round((common.length / Math.min(viewerInterests.length || 1, 4)) * 85 + (common.length / unionSize) * 30));

    const targetCity = filters?.city || viewer?.residentCity || '杭州';
    const destScore = candidate.residentCity === targetCity || candidate.defaultCity === targetCity ? 100 : 55;

    // Time compatibility based on travel prefs / instant availability
    const timeScore = candidate.travelPreferences.some((t) => viewer?.travelPreferences.includes(t)) ? 92 : 76;

    const [vMin, vMax] = parseBudgetRange(viewer?.budgetPref ?? '500-1500');
    const overlap = Math.max(0, Math.min(vMax, cMax) - Math.max(vMin, cMin));
    const budgetScore = overlap > 0 ? 92 : 65;

    const total = Math.round(0.35 * interestScore + 0.3 * timeScore + 0.2 * destScore + 0.15 * budgetScore);

    let relationStatus: PartnerRecommendation['relationStatus'] = 'none';
    if (viewerUserId > 0) {
      const rel = db
        .prepare(
          `SELECT relation_type, status FROM user_relations
           WHERE from_user_id = ? AND to_user_id = ?`
        )
        .all(viewerUserId, candidate.id) as Array<{ relation_type: string; status: string }>;
      if (rel.some((x) => x.relation_type === 'block')) continue;
      if (rel.some((x) => x.relation_type === 'partner_request' && x.status === 'accepted')) relationStatus = 'connected';
      else if (rel.some((x) => x.relation_type === 'partner_request')) relationStatus = 'requested';
      else if (rel.some((x) => x.relation_type === 'follow')) relationStatus = 'following';
    }

    results.push({
      user: candidate,
      score: total,
      breakdown: {
        interest: interestScore,
        time: timeScore,
        destination: destScore,
        budget: budgetScore,
      },
      commonInterests: common,
      relationStatus,
    });
  }

  return results.sort((a, b) => b.score - a.score);
}

// ================== Trips ==================

export function listTrips(userId: number): TripRecord[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM trips WHERE user_id = ? ORDER BY id DESC').all(userId) as Array<
    Record<string, unknown>
  >;
  return rows.map((r) => mapTripRow(db, r));
}

function mapTripRow(db: DatabaseSync, r: Record<string, unknown>): TripRecord {
  const tripId = Number(r.id);
  const stops = db
    .prepare('SELECT * FROM trip_stops WHERE trip_id = ? ORDER BY day_index ASC, order_index ASC, id ASC')
    .all(tripId) as Array<Record<string, unknown>>;

  return {
    id: tripId,
    userId: Number(r.user_id),
    title: String(r.title),
    city: String(r.city),
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    budget: Number(r.budget),
    preferences: JSON.parse(String(r.preferences_json || '[]')),
    transportMode: (r.transport_mode as TripRecord['transportMode']) || 'transit',
    source: (r.source as TripRecord['source']) || 'manual',
    aiSummary: String(r.ai_summary || ''),
    budgetBasis: String(r.budget_basis || ''),
    stops: stops.map((s) => ({
      id: Number(s.id),
      tripId,
      dayIndex: Number(s.day_index),
      orderIndex: Number(s.order_index),
      poiId: String(s.poi_id || ''),
      name: String(s.name),
      address: String(s.address || ''),
      category: String(s.category || ''),
      lng: Number(s.lng),
      lat: Number(s.lat),
      estimatedCost: Number(s.estimated_cost ?? 0),
      durationMinutes: Number(s.duration_minutes ?? 90),
      note: String(s.note || ''),
      source: (s.source as TripStopRecord['source']) || 'amap',
    })),
    createdAt: String(r.created_at),
  };
}

export function createTripRecord(
  userId: number,
  input: {
    title: string;
    city: string;
    startDate: string;
    endDate: string;
    budget: number;
    preferences?: string[];
    transportMode?: TripRecord['transportMode'];
    source?: 'manual' | 'ai';
    aiSummary?: string;
    budgetBasis?: string;
    stops?: Omit<TripStopRecord, 'id' | 'tripId'>[];
  }
): TripRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO trips (user_id, title, city, start_date, end_date, budget, preferences_json, transport_mode, source, ai_summary, budget_basis, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      input.title.trim(),
      input.city.trim(),
      input.startDate,
      input.endDate,
      Number(input.budget || 800),
      JSON.stringify(input.preferences || []),
      input.transportMode || 'transit',
      input.source || 'manual',
      input.aiSummary || '',
      input.budgetBasis || '',
      now
    );
  const tripId = Number(res.lastInsertRowid);
  if (input.stops?.length) {
    const insStop = db.prepare(
      `INSERT INTO trip_stops (trip_id, day_index, order_index, poi_id, name, address, category, lng, lat, estimated_cost, duration_minutes, note, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const s of input.stops) {
      insStop.run(
        tripId,
        s.dayIndex || 1,
        s.orderIndex || 1,
        s.poiId || '',
        s.name,
        s.address || '',
        s.category || '',
        s.lng,
        s.lat,
        Number(s.estimatedCost || 0),
        Number(s.durationMinutes || 90),
        s.note || '',
        s.source || 'amap'
      );
    }
  }
  const row = db.prepare('SELECT * FROM trips WHERE id = ?').get(tripId) as Record<string, unknown>;
  return mapTripRow(db, row);
}

// ================== Moments Posts ==================

export function listMomentPosts(viewerUserId = 0, city?: string): MomentPostRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.*, u.display_name, a.title as activity_title
       FROM posts p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN activities a ON a.id = p.activity_id
       WHERE p.status = 'published'
       ORDER BY p.created_at DESC, p.id DESC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows
    .filter((r) => !city || r.city === city)
    .map((r) => {
      const postId = Number(r.id);
      const likes = db.prepare('SELECT COUNT(*) as cnt FROM post_likes WHERE post_id = ?').get(postId) as {
        cnt: number;
      };
      const comments = db.prepare('SELECT COUNT(*) as cnt FROM post_comments WHERE post_id = ?').get(postId) as {
        cnt: number;
      };
      const liked =
        viewerUserId > 0
          ? Boolean(db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?').get(postId, viewerUserId))
          : false;
      const fav =
        viewerUserId > 0
          ? Boolean(
              db.prepare('SELECT 1 FROM post_favorites WHERE post_id = ? AND user_id = ?').get(postId, viewerUserId)
            )
          : false;

      return {
        id: postId,
        userId: Number(r.user_id),
        nickname: String(r.display_name),
        avatarConfig: getUserAvatarConfig(Number(r.user_id)),
        content: String(r.content),
        images: JSON.parse(String(r.images_json || '[]')),
        city: String(r.city || ''),
        placeName: String(r.place_name || ''),
        poiId: String(r.poi_id || ''),
        lng: r.lng != null ? Number(r.lng) : null,
        lat: r.lat != null ? Number(r.lat) : null,
        activityId: r.activity_id != null ? Number(r.activity_id) : null,
        activityTitle: r.activity_title ? String(r.activity_title) : undefined,
        likesCount: likes.cnt,
        commentsCount: comments.cnt,
        likedByMe: liked,
        favoritedByMe: fav,
        createdAt: String(r.created_at),
      };
    });
}

export interface CommunityCommentRecord {
  id: number;
  targetType: 'place' | 'activity' | 'intel' | 'post';
  targetId: string;
  userId: number;
  nickname: string;
  avatarConfig: AvatarConfig;
  replyToId: number | null;
  replyToName: string;
  content: string;
  likesCount: number;
  createdAt: string;
}

export function listCommunityComments(targetType: string, targetId: string): CommunityCommentRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.*, u.display_name
       FROM community_comments c
       LEFT JOIN users u ON u.id = c.user_id
       WHERE c.target_type = ? AND c.target_id = ?
       ORDER BY c.id DESC
       LIMIT 100`
    )
    .all(targetType, targetId) as Array<Record<string, unknown>>;

  return rows.map((r) => {
    const uid = Number(r.user_id || 1);
    return {
      id: Number(r.id),
      targetType: String(r.target_type) as CommunityCommentRecord['targetType'],
      targetId: String(r.target_id),
      userId: uid,
      nickname: String(r.display_name || '城市探索者'),
      avatarConfig: getUserAvatarConfig(uid),
      replyToId: r.reply_to_id != null ? Number(r.reply_to_id) : null,
      replyToName: String(r.reply_to_name || ''),
      content: String(r.content),
      likesCount: Number(r.likes_count || 0),
      createdAt: String(r.created_at),
    };
  });
}

export function addCommunityComment(input: {
  targetType: string;
  targetId: string;
  userId: number;
  content: string;
  replyToId?: number | null;
  replyToName?: string;
}): CommunityCommentRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO community_comments (target_type, target_id, user_id, reply_to_id, reply_to_name, content, likes_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(
      input.targetType,
      input.targetId,
      input.userId,
      input.replyToId ?? null,
      input.replyToName ?? '',
      input.content.trim(),
      now
    );

  const row = db
    .prepare(
      `SELECT c.*, u.display_name FROM community_comments c LEFT JOIN users u ON u.id = c.user_id WHERE c.id = ?`
    )
    .get(Number(info.lastInsertRowid)) as Record<string, unknown>;

  return {
    id: Number(row.id),
    targetType: String(row.target_type) as CommunityCommentRecord['targetType'],
    targetId: String(row.target_id),
    userId: Number(row.user_id),
    nickname: String(row.display_name || '城市探索者'),
    avatarConfig: getUserAvatarConfig(Number(row.user_id)),
    replyToId: row.reply_to_id != null ? Number(row.reply_to_id) : null,
    replyToName: String(row.reply_to_name || ''),
    content: String(row.content),
    likesCount: Number(row.likes_count || 0),
    createdAt: String(row.created_at),
  };
}

export function likeCommunityComment(commentId: number): number {
  const db = getDb();
  db.prepare('UPDATE community_comments SET likes_count = likes_count + 1 WHERE id = ?').run(commentId);
  const row = db.prepare('SELECT likes_count FROM community_comments WHERE id = ?').get(commentId) as { likes_count?: number } | undefined;
  return Number(row?.likes_count ?? 0);
}

