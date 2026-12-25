import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from './sqliteCompat.js';
import type {
  CollectionRecord,
  CommercialReportRecord,
  DomainId,
  FootprintRecord,
  UserProfile,
} from './types.js';
import { initCityMateSchema } from './citymateDb.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDbPath = path.join(
  process.env.TMPDIR || process.env.TEMP || '/tmp',
  'citymate',
  'explore.db'
);

let dbInstance: DatabaseSync | null = null;

function hashInitialPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function hasColumn(db: DatabaseSync, table: string, column: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === column);
}

export function initDatabase(dbPath = process.env.EXPLORE_DB_PATH || defaultDbPath): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS api_cache (
      cache_key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'explorer',
      password_hash TEXT NOT NULL,
      default_city TEXT NOT NULL DEFAULT '杭州',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS footprints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 0,
      poi_id TEXT NOT NULL,
      name TEXT NOT NULL,
      domain TEXT NOT NULL,
      typecode TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      adname TEXT NOT NULL DEFAULT '',
      lng REAL NOT NULL,
      lat REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'visited',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(user_id, poi_id)
    );
    CREATE TABLE IF NOT EXISTS collections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'explorer',
      city TEXT NOT NULL DEFAULT '',
      items_json TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS commercial_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      city TEXT NOT NULL,
      center_lng REAL NOT NULL,
      center_lat REAL NOT NULL,
      radius INTEGER NOT NULL,
      category TEXT NOT NULL,
      opportunity_score INTEGER NOT NULL,
      metrics_json TEXT NOT NULL,
      markdown TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS qianyu_tasks (
      task_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL DEFAULT 0,
      task_type TEXT NOT NULL DEFAULT '',
      tool_name TEXT NOT NULL,
      request_id TEXT NOT NULL DEFAULT '',
      label TEXT NOT NULL DEFAULT '',
      params_json TEXT NOT NULL,
      status_code INTEGER NOT NULL DEFAULT 0,
      status_name TEXT NOT NULL DEFAULT '排队中',
      result_json TEXT,
      error_msg TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  migrateLegacySchemaIfNeeded(db);
  seedInitialDataIfEmpty(db);
  initCityMateSchema(db);
  dbInstance = db;
  return db;
}

function migrateLegacySchemaIfNeeded(db: DatabaseSync): void {
  if (!hasColumn(db, 'footprints', 'user_id')) {
    db.exec(`
      CREATE TABLE footprints_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL DEFAULT 0,
        poi_id TEXT NOT NULL,
        name TEXT NOT NULL,
        domain TEXT NOT NULL,
        typecode TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        adname TEXT NOT NULL DEFAULT '',
        lng REAL NOT NULL,
        lat REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'visited',
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        UNIQUE(user_id, poi_id)
      );
      INSERT INTO footprints_v2 (id, user_id, poi_id, name, domain, typecode, city, adname, lng, lat, status, note, created_at)
      SELECT id, 0, poi_id, name, domain, typecode, city, adname, lng, lat, status, note, created_at FROM footprints;
      DROP TABLE footprints;
      ALTER TABLE footprints_v2 RENAME TO footprints;
    `);
  }
  if (!hasColumn(db, 'collections', 'user_id')) {
    db.exec('ALTER TABLE collections ADD COLUMN user_id INTEGER NOT NULL DEFAULT 0;');
  }
  if (!hasColumn(db, 'commercial_reports', 'user_id')) {
    db.exec('ALTER TABLE commercial_reports ADD COLUMN user_id INTEGER NOT NULL DEFAULT 0;');
  }
}

function seedStarterFootprintsForUser(db: DatabaseSync, userId: number): void {
  const existing = db
    .prepare('SELECT COUNT(*) as cnt FROM footprints WHERE user_id = ?')
    .get(userId) as { cnt: number };
  if (existing.cnt > 0) return;

  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT INTO footprints (user_id, poi_id, name, domain, typecode, city, adname, lng, lat, status, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insert.run(
    userId,
    'hz-coffee-001',
    '单向街旁 · 晓风暗香咖啡馆',
    'coffee_third_space',
    '050500',
    '杭州',
    '拱墅区',
    120.1604,
    30.2649,
    'visited',
    '适合周末下午安静阅读与笔记本办公',
    now
  );
  insert.run(
    userId,
    'hz-night-001',
    '大马弄烟火夜市食集',
    'night_flavor',
    '050100',
    '杭州',
    '上城区',
    120.1722,
    30.2368,
    'visited',
    '老城烟火气浓厚，晚间人流旺盛',
    now
  );
}

function seedInitialDataIfEmpty(db: DatabaseSync): void {
  // Guest (userId = 0) starter footprints
  seedStarterFootprintsForUser(db, 0);

  // Seed two preset demo accounts for 1-click experience
  const userCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (userCount.cnt === 0) {
    const now = new Date().toISOString();
    const insertUser = db.prepare(`
      INSERT INTO users (email, display_name, role, password_hash, default_city, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const explorerRes = insertUser.run(
      'explorer@qianyu.map',
      '林栖 · 城市探索家',
      'explorer',
      hashInitialPassword('Explore2026!'),
      '杭州',
      now
    );
    seedStarterFootprintsForUser(db, Number(explorerRes.lastInsertRowid));

    insertUser.run(
      'merchant@qianyu.map',
      '周策 · 选址策略师',
      'commercial',
      hashInitialPassword('BizMap2026!'),
      '杭州',
      now
    );
  }
}

export function getDb(): DatabaseSync {
  return dbInstance ?? initDatabase();
}

// ================== Auth & Users ==================

interface UserRow {
  id: number;
  email: string;
  display_name: string;
  role: 'explorer' | 'commercial' | 'admin';
  password_hash: string;
  default_city: string;
  created_at: string;
}

function toUserProfile(row: UserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role === 'commercial' ? 'commercial' : row.role === 'admin' ? 'admin' : 'explorer',
    defaultCity: row.default_city,
    createdAt: row.created_at,
  };
}

export function findUserRecordByEmail(email: string): (UserProfile & { passwordHash: string }) | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, email, display_name, role, password_hash, default_city, created_at
       FROM users WHERE lower(email) = lower(?)`
    )
    .get(email.trim()) as UserRow | undefined;
  if (!row) return null;
  return {
    ...toUserProfile(row),
    passwordHash: row.password_hash,
  };
}

export function createUserAccount(input: {
  email: string;
  displayName: string;
  role: 'explorer' | 'commercial';
  passwordHash: string;
  defaultCity?: string;
}): UserProfile {
  const db = getDb();
  const now = new Date().toISOString();
  const cleanEmail = input.email.trim().toLowerCase();
  const res = db
    .prepare(
      `INSERT INTO users (email, display_name, role, password_hash, default_city, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      cleanEmail,
      input.displayName.trim(),
      input.role,
      input.passwordHash,
      input.defaultCity || '杭州',
      now
    );
  return {
    id: Number(res.lastInsertRowid),
    email: cleanEmail,
    displayName: input.displayName.trim(),
    role: input.role,
    defaultCity: input.defaultCity || '杭州',
    createdAt: now,
  };
}

export function createSessionRecord(token: string, userId: number, ttlMs: number): void {
  const db = getDb();
  const now = new Date().toISOString();
  const expiresAt = Date.now() + ttlMs;
  db.prepare(
    `INSERT INTO sessions (token, user_id, expires_at, created_at)
     VALUES (?, ?, ?, ?)`
  ).run(token, userId, expiresAt, now);
}

export function getUserBySessionToken(token: string): UserProfile | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.display_name, u.role, u.password_hash, u.default_city, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token) as (UserRow & { expires_at: number }) | undefined;
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return toUserProfile(row);
}

export function deleteSessionRecord(token: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

// ================== Cache ==================

export function getCached<T>(cacheKey: string): T | null {
  const db = getDb();
  const now = Date.now();
  const row = db
    .prepare('SELECT payload, expires_at FROM api_cache WHERE cache_key = ?')
    .get(cacheKey) as { payload: string; expires_at: number } | undefined;
  if (!row) return null;
  if (row.expires_at < now) {
    db.prepare('DELETE FROM api_cache WHERE cache_key = ?').run(cacheKey);
    return null;
  }
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

export function setCached(cacheKey: string, payload: unknown, ttlMs = 1000 * 60 * 15): void {
  const db = getDb();
  const expiresAt = Date.now() + ttlMs;
  db.prepare(
    `INSERT INTO api_cache (cache_key, payload, expires_at)
     VALUES (?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, expires_at = excluded.expires_at`
  ).run(cacheKey, JSON.stringify(payload), expiresAt);
}

// ================== Footprints, Collections & Reports (User-Scoped) ==================

export function listFootprints(userId = 0): FootprintRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, poi_id, name, domain, typecode, city, adname, lng, lat, status, note, created_at
       FROM footprints WHERE user_id = ? ORDER BY id DESC`
    )
    .all(userId) as Array<{
    id: number;
    poi_id: string;
    name: string;
    domain: DomainId;
    typecode: string;
    city: string;
    adname: string;
    lng: number;
    lat: number;
    status: 'discovered' | 'visited' | 'saved';
    note: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    poiId: r.poi_id,
    name: r.name,
    domain: r.domain,
    typecode: r.typecode,
    city: r.city,
    adname: r.adname,
    lng: r.lng,
    lat: r.lat,
    status: r.status,
    note: r.note,
    createdAt: r.created_at,
  }));
}

export function upsertFootprint(
  input: {
    poiId: string;
    name: string;
    domain: DomainId;
    typecode?: string;
    city?: string;
    adname?: string;
    lng: number;
    lat: number;
    status?: 'discovered' | 'visited' | 'saved';
    note?: string;
  },
  userId = 0
): FootprintRecord {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO footprints (user_id, poi_id, name, domain, typecode, city, adname, lng, lat, status, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, poi_id) DO UPDATE SET
       name = excluded.name,
       domain = excluded.domain,
       status = excluded.status,
       note = COALESCE(NULLIF(excluded.note, ''), footprints.note)`
  ).run(
    userId,
    input.poiId,
    input.name,
    input.domain,
    input.typecode || '',
    input.city || '',
    input.adname || '',
    input.lng,
    input.lat,
    input.status || 'visited',
    input.note || '',
    now
  );
  const row = db
    .prepare(
      `SELECT id, poi_id, name, domain, typecode, city, adname, lng, lat, status, note, created_at
       FROM footprints WHERE user_id = ? AND poi_id = ?`
    )
    .get(userId, input.poiId) as {
    id: number;
    poi_id: string;
    name: string;
    domain: DomainId;
    typecode: string;
    city: string;
    adname: string;
    lng: number;
    lat: number;
    status: 'discovered' | 'visited' | 'saved';
    note: string;
    created_at: string;
  };
  return {
    id: row.id,
    poiId: row.poi_id,
    name: row.name,
    domain: row.domain,
    typecode: row.typecode,
    city: row.city,
    adname: row.adname,
    lng: row.lng,
    lat: row.lat,
    status: row.status,
    note: row.note,
    createdAt: row.created_at,
  };
}

export function deleteFootprint(id: number, userId = 0): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM footprints WHERE id = ? AND user_id = ?').run(id, userId);
  return res.changes > 0;
}

export function listCollections(userId = 0): CollectionRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, title, mode, city, items_json, summary, created_at
       FROM collections WHERE user_id = ? ORDER BY id DESC`
    )
    .all(userId) as Array<{
    id: number;
    title: string;
    mode: 'explorer' | 'commercial';
    city: string;
    items_json: string;
    summary: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    mode: r.mode,
    city: r.city,
    items: JSON.parse(r.items_json),
    summary: r.summary,
    createdAt: r.created_at,
  }));
}

export function createCollection(
  input: {
    title: string;
    mode: 'explorer' | 'commercial';
    city: string;
    items: CollectionRecord['items'];
    summary: string;
  },
  userId = 0
): CollectionRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO collections (user_id, title, mode, city, items_json, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(userId, input.title, input.mode, input.city, JSON.stringify(input.items), input.summary, now);
  return {
    id: Number(res.lastInsertRowid),
    title: input.title,
    mode: input.mode,
    city: input.city,
    items: input.items,
    summary: input.summary,
    createdAt: now,
  };
}

export function deleteCollection(id: number, userId = 0): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM collections WHERE id = ? AND user_id = ?').run(id, userId);
  return res.changes > 0;
}

export function listCommercialReports(userId = 0): CommercialReportRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, title, city, center_lng, center_lat, radius, category, opportunity_score, metrics_json, markdown, created_at
       FROM commercial_reports WHERE user_id = ? ORDER BY id DESC`
    )
    .all(userId) as Array<{
    id: number;
    title: string;
    city: string;
    center_lng: number;
    center_lat: number;
    radius: number;
    category: string;
    opportunity_score: number;
    metrics_json: string;
    markdown: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    city: r.city,
    centerLng: r.center_lng,
    centerLat: r.center_lat,
    radius: r.radius,
    category: r.category,
    opportunityScore: r.opportunity_score,
    metrics: JSON.parse(r.metrics_json),
    markdown: r.markdown,
    createdAt: r.created_at,
  }));
}

export function saveCommercialReport(
  input: {
    title: string;
    city: string;
    centerLng: number;
    centerLat: number;
    radius: number;
    category: string;
    opportunityScore: number;
    metrics: CommercialReportRecord['metrics'];
    markdown: string;
  },
  userId = 0
): CommercialReportRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO commercial_reports (user_id, title, city, center_lng, center_lat, radius, category, opportunity_score, metrics_json, markdown, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      input.title,
      input.city,
      input.centerLng,
      input.centerLat,
      input.radius,
      input.category,
      input.opportunityScore,
      JSON.stringify(input.metrics),
      input.markdown,
      now
    );
  return {
    id: Number(res.lastInsertRowid),
    title: input.title,
    city: input.city,
    centerLng: input.centerLng,
    centerLat: input.centerLat,
    radius: input.radius,
    category: input.category,
    opportunityScore: input.opportunityScore,
    metrics: input.metrics,
    markdown: input.markdown,
    createdAt: now,
  };
}

export interface QianyuTaskRecord {
  taskId: string;
  userId: number;
  taskType: string;
  toolName: string;
  requestId: string;
  label: string;
  params: Record<string, unknown>;
  statusCode: number;
  statusName: string;
  result: unknown;
  errorMsg: string;
  createdAt: string;
  updatedAt: string;
}

function mapQianyuTaskRow(row: Record<string, unknown>): QianyuTaskRecord {
  let params: Record<string, unknown> = {};
  let result: unknown = null;
  try {
    params = JSON.parse(String(row.params_json || '{}')) as Record<string, unknown>;
  } catch {
    params = {};
  }
  if (row.result_json) {
    try {
      result = JSON.parse(String(row.result_json));
    } catch {
      result = String(row.result_json);
    }
  }
  return {
    taskId: String(row.task_id || ''),
    userId: Number(row.user_id || 0),
    taskType: String(row.task_type || ''),
    toolName: String(row.tool_name || ''),
    requestId: String(row.request_id || ''),
    label: String(row.label || ''),
    params,
    statusCode: Number(row.status_code ?? 0),
    statusName: String(row.status_name || '排队中'),
    result,
    errorMsg: String(row.error_msg || ''),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

export function upsertQianyuTask(input: {
  taskId: string;
  userId: number;
  taskType: string;
  toolName: string;
  requestId: string;
  label: string;
  params: Record<string, unknown>;
  statusCode: number;
  statusName: string;
  result: unknown;
  errorMsg?: string;
}): QianyuTaskRecord {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO qianyu_tasks (
      task_id, user_id, task_type, tool_name, request_id, label,
      params_json, status_code, status_name, result_json, error_msg, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(task_id) DO UPDATE SET
      task_type = excluded.task_type,
      status_code = excluded.status_code,
      status_name = excluded.status_name,
      result_json = COALESCE(excluded.result_json, qianyu_tasks.result_json),
      error_msg = excluded.error_msg,
      updated_at = excluded.updated_at
  `).run(
    input.taskId,
    input.userId,
    input.taskType,
    input.toolName,
    input.requestId,
    input.label,
    JSON.stringify(input.params),
    input.statusCode,
    input.statusName,
    input.result !== null && input.result !== undefined ? JSON.stringify(input.result) : null,
    input.errorMsg || '',
    now,
    now
  );
  return getQianyuTask(input.taskId)!;
}

export function getQianyuTask(taskId: string): QianyuTaskRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM qianyu_tasks WHERE task_id = ?').get(taskId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapQianyuTaskRow(row) : null;
}

export function updateQianyuTask(
  taskId: string,
  patch: { statusCode?: number; statusName?: string; result?: unknown; errorMsg?: string }
): QianyuTaskRecord | null {
  const existing = getQianyuTask(taskId);
  if (!existing) return null;
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE qianyu_tasks
    SET status_code = ?, status_name = ?, result_json = ?, error_msg = ?, updated_at = ?
    WHERE task_id = ?
  `).run(
    patch.statusCode ?? existing.statusCode,
    patch.statusName ?? existing.statusName,
    patch.result !== undefined && patch.result !== null
      ? JSON.stringify(patch.result)
      : existing.result !== null && existing.result !== undefined
        ? JSON.stringify(existing.result)
        : null,
    patch.errorMsg ?? existing.errorMsg,
    now,
    taskId
  );
  return getQianyuTask(taskId);
}

export function listQianyuTasks(userId?: number, limit = 30): QianyuTaskRecord[] {
  const db = getDb();
  const rows =
    typeof userId === 'number'
      ? (db
          .prepare('SELECT * FROM qianyu_tasks WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?')
          .all(userId, limit) as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM qianyu_tasks ORDER BY updated_at DESC LIMIT ?')
          .all(limit) as Array<Record<string, unknown>>);
  return rows.map(mapQianyuTaskRow);
}

