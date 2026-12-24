import assert from 'node:assert/strict';
import test from 'node:test';
import { QIANYU_CAPABILITIES } from '../src/amap/qianyuClient.js';
import { initDatabase } from '../src/db.js';
import { createApp } from '../src/index.js';

test('Active Qianyu capability catalog keeps only the 13 wired features without secrets', () => {
  assert.equal(QIANYU_CAPABILITIES.length, 13);
  const names = new Set(QIANYU_CAPABILITIES.map((t) => t.name));
  for (const active of [
    'geo',
    'regeocode',
    'text_search',
    'direction',
    'ip_location',
    'personal_map',
    'brand_search',
    'poi_category_stats',
    'isochrone',
    'grid_traffic_stats',
    'single_location_profile',
    'get_task_status',
    'get_task_result',
  ]) {
    assert.ok(names.has(active as never), `missing active tool: ${active}`);
  }
  for (const removed of [
    'schema_navi',
    'schema_take_taxi',
    'area_select',
    'road_traffic_count',
    'crowd_set_count',
  ]) {
    assert.ok(!names.has(removed as never), `should have removed unused tool: ${removed}`);
  }
});

test('Slimmed Qianyu routes remove deep-links/unrelated endpoints and protect active routes', async () => {
  process.env.EXPLORE_DB_PATH = ':memory:';
  initDatabase(':memory:');
  const app = createApp();
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const addr = server.address() as import('node:net').AddressInfo;
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const statusRes = await fetch(`${base}/api/v1/qianyu/status`);
    assert.equal(statusRes.status, 200);
    const statusText = await statusRes.text();
    const statusJson = JSON.parse(statusText) as { toolCount: number; tools: unknown[] };
    assert.equal(statusJson.toolCount, 13);
    assert.equal(statusJson.tools.length, 13);
    const liveKey = (process.env.QIANYU_API_KEY || process.env.AMAP_WEB_KEY || '').trim();
    if (liveKey.length >= 8) {
      assert.ok(!statusText.includes(liveKey.slice(0, 8)));
    }
    assert.ok(!/sk-[a-zA-Z0-9]{10,}/.test(statusText));

    // Removed routes should return 404
    for (const removedPath of [
      '/api/v1/qianyu/schema-navi',
      '/api/v1/qianyu/schema-taxi',
      '/api/v1/qianyu/async/area-select',
      '/api/v1/qianyu/async/road-traffic',
      '/api/v1/qianyu/async/crowd-set-count',
    ]) {
      const r = await fetch(`${base}${removedPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(r.status, 404, `${removedPath} should be removed (404)`);
    }

    // Active endpoints remain auth-guarded
    for (const [path, body] of [
      ['/api/v1/qianyu/stats/poi-category', { area: { location: '120.1,30.2', radius: 1000 }, nameKeywords: '咖啡' }],
      ['/api/v1/qianyu/async/isochrone', { location: '120.1,30.2', travelTimeMinutes: 15 }],
      ['/api/v1/qianyu/brands/search', { brandNames: '星巴克' }],
      ['/api/v1/qianyu/personal-map', { orgName: 'test', lineList: [] }],
    ] as const) {
      const r = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(r.status, 401, `${path} should require auth`);
    }

    const tasksRes = await fetch(`${base}/api/v1/qianyu/tasks`);
    assert.equal(tasksRes.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
