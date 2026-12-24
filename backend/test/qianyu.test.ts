import assert from 'node:assert/strict';
import test from 'node:test';
import { QIANYU_CAPABILITIES } from '../src/amap/qianyuClient.js';
import { initDatabase } from '../src/db.js';
import { createApp } from '../src/index.js';

test('Qianyu capability catalog covers all 24 Open Platform tools without secrets', () => {
  assert.equal(QIANYU_CAPABILITIES.length, 24);
  const names = new Set(QIANYU_CAPABILITIES.map((t) => t.name));
  const required = [
    'geo',
    'regeocode',
    'text_search',
    'direction',
    'ip_location',
    'personal_map',
    'schema_navi',
    'schema_take_taxi',
    'brand_search',
    'poi_category_stats',
    'poi_brand_stats',
    'grid_poi_category_stats',
    'grid_poi_brand_stats',
    'isochrone',
    'area_select',
    'grid_traffic_stats',
    'road_traffic_count',
    'stay_statistics',
    'crowd_set_count',
    'single_location_profile',
    'crowd_aggregate_profile',
    'crowd_batch_profile',
    'get_task_status',
    'get_task_result',
  ];
  for (const r of required) {
    assert.ok(names.has(r as never), `missing Qianyu tool: ${r}`);
  }
});

test('Qianyu routes enforce auth on credit-consuming endpoints and validate free links', async () => {
  process.env.EXPLORE_DB_PATH = ':memory:';
  initDatabase(':memory:');
  const app = createApp();
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const addr = server.address() as import('node:net').AddressInfo;
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // Free status endpoint (never leaks key)
    const statusRes = await fetch(`${base}/api/v1/qianyu/status`);
    assert.equal(statusRes.status, 200);
    const statusText = await statusRes.text();
    const statusJson = JSON.parse(statusText) as { toolCount: number; tools: unknown[] };
    assert.equal(statusJson.toolCount, 24);
    assert.equal(statusJson.tools.length, 24);
    const liveKey = (process.env.QIANYU_API_KEY || process.env.AMAP_WEB_KEY || '').trim();
    if (liveKey.length >= 8) {
      assert.ok(!statusText.includes(liveKey.slice(0, 8)));
    }
    assert.ok(!/sk-[a-zA-Z0-9]{10,}/.test(statusText));

    // Free deep-link validation
    const badNavi = await fetch(`${base}/api/v1/qianyu/schema-navi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(badNavi.status, 400);

    const badTaxi = await fetch(`${base}/api/v1/qianyu/schema-taxi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dlon: 120.1 }),
    });
    assert.equal(badTaxi.status, 400);

    // Paid endpoints require authentication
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
