import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { initDatabase } from '../src/db.js';
import { updateRuntimeConfig } from '../src/config.js';
import { analyzeIntent } from '../src/engines/intentEngine.js';
import { scanDomainRadar } from '../src/engines/radarEngine.js';
import { runCommercialAnalysis } from '../src/engines/commercialEngine.js';
import { createApp } from '../src/index.js';

updateRuntimeConfig({ amapWebKey: '', amapJsKey: '', amapJsSecret: '', llmApiKey: '' });
initDatabase(':memory:');

test('analyzeIntent classifies explorer quiet coffee query properly', async () => {
  const res = await analyzeIntent({ query: '周末人少安静适合看书写代码的独立咖啡馆', city: '杭州' });
  assert.equal(res.mode, 'explorer');
  assert.equal(res.city, '杭州');
  assert.ok(res.targetDomains.includes('coffee_third_space'));
  assert.ok(res.attributes.includes('quiet'));
  assert.ok(res.attributes.includes('workspace'));
});

test('analyzeIntent detects commercial site selection intent', async () => {
  const res = await analyzeIntent({ query: '杭州武林路周边适合开咖啡店吗', city: '杭州' });
  assert.equal(res.mode, 'commercial');
  assert.equal(res.city, '杭州');
  assert.ok(res.explanation.includes('商业选址'));
});

test('scanDomainRadar highlights unexplored domains with blindSpotScore', async () => {
  const radar = await scanDomainRadar({
    city: '杭州',
    center: { lng: 120.1614, lat: 30.2646 },
    radius: 3000,
  });
  assert.equal(radar.metrics.length, 8);
  const unexplored = radar.metrics.filter((m) => m.status === 'unexplored');
  assert.ok(unexplored.length >= 4);
  assert.ok(radar.metrics[0].blindSpotScore >= radar.metrics[radar.metrics.length - 1].blindSpotScore);
});

test('runCommercialAnalysis produces quantified metrics and markdown report', async () => {
  const result = await runCommercialAnalysis({
    city: '杭州',
    center: { lng: 120.1614, lat: 30.2646 },
    radius: 2500,
    categoryQuery: '精品咖啡',
  });
  assert.ok(result.opportunityScore >= 28 && result.opportunityScore <= 96);
  assert.ok(result.priceDistribution.length === 4);
  assert.ok(result.strategicInsights.length >= 2);
  assert.ok(result.markdownReport.includes('# 商业空间选址与机会洞察简报'));
});

test('HTTP API endpoints respond properly in Demo Mode', async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;

  try {
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.mode, 'demo');

    const anonymousMemory = await fetch(`${baseUrl}/api/v1/agent/memory`);
    assert.equal(anonymousMemory.status, 401);
    const anonymousClearMemory = await fetch(`${baseUrl}/api/v1/agent/memory?clearProfile=1`, { method: 'DELETE' });
    assert.equal(anonymousClearMemory.status, 401);

    const anonymousAdminOverview = await fetch(`${baseUrl}/api/v1/admin/overview`);
    assert.equal(anonymousAdminOverview.status, 401);

    const anonymousRuntimeConfig = await fetch(`${baseUrl}/api/config/runtime`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(anonymousRuntimeConfig.status, 401);

    const anonymousComment = await fetch(`${baseUrl}/api/v1/community/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(anonymousComment.status, 401);

    const adminDemoAuth = await fetch(`${baseUrl}/api/v1/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(adminDemoAuth.status, 403);

    const search = await fetch(`${baseUrl}/api/explore/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '安静看书的独立空间', city: '杭州' }),
    }).then((r) => r.json());
    assert.ok(Array.isArray(search.pois) && search.pois.length > 0);
    assert.ok(Array.isArray(search.radar) && search.radar.length === 8);

    const blindbox = await fetch(`${baseUrl}/api/explore/blindbox`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ city: '杭州' }),
    }).then((r) => r.json());
    assert.ok(blindbox.picked && blindbox.picked.name);

    const routeRes = await fetch(`${baseUrl}/api/route/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'walking',
        stops: [
          { id: 'a', name: '起点', lng: 120.1604, lat: 30.2649 },
          { id: 'b', name: '终点', lng: 120.1542, lat: 30.2688 },
        ],
      }),
    }).then((r) => r.json());
    assert.ok(routeRes.totalDistance > 0);
    assert.ok(routeRes.amapRouteUri.includes('uri.amap.com'));

    const fpCreate = await fetch(`${baseUrl}/api/footprints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        poiId: 'test-art-99',
        name: '测试画廊',
        domain: 'art_exhibition',
        city: '杭州',
        lng: 120.15,
        lat: 30.26,
      }),
    }).then((r) => r.json());
    assert.equal(fpCreate.footprint.poiId, 'test-art-99');

    await fetch(`${baseUrl}/api/footprints/${fpCreate.footprint.id}`, { method: 'DELETE' });

    // Auth flow: register -> me -> isolated footprints -> logout -> demo login
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: '测试探索员',
        email: 'tester@example.com',
        password: 'Password123',
        role: 'commercial',
        defaultCity: '上海',
      }),
    }).then((r) => r.json());
    assert.equal(reg.ok, true);
    assert.ok(reg.token);
    assert.equal(reg.user.role, 'commercial');

    const userAdminUsers = await fetch(`${baseUrl}/api/v1/admin/users`, {
      headers: { Authorization: `Bearer ${reg.token}` },
    });
    assert.equal(userAdminUsers.status, 403);

    const userRuntimeConfig = await fetch(`${baseUrl}/api/config/runtime`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${reg.token}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(userRuntimeConfig.status, 403);

    const me = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${reg.token}` },
    }).then((r) => r.json());
    assert.equal(me.authenticated, true);
    assert.equal(me.user.email, 'tester@example.com');

    // Newly registered user starts with 0 footprints (isolated from guest seeded footprints)
    const userFp = await fetch(`${baseUrl}/api/footprints`, {
      headers: { Authorization: `Bearer ${reg.token}` },
    }).then((r) => r.json());
    assert.equal(userFp.footprints.length, 0);

    // Invalid login rejected with 401
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'tester@example.com', password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    // Valid login succeeds
    const goodLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'tester@example.com', password: 'Password123' }),
    }).then((r) => r.json());
    assert.equal(goodLogin.ok, true);

    // Logout invalidates token
    await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${reg.token}` },
    });
    const meAfterLogout = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${reg.token}` },
    }).then((r) => r.json());
    assert.equal(meAfterLogout.authenticated, false);

    // Demo persona 1-click login works
    const demoAuth = await fetch(`${baseUrl}/api/auth/demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ persona: 'explorer' }),
    }).then((r) => r.json());
    assert.equal(demoAuth.ok, true);
    assert.equal(demoAuth.user.email, 'explorer@qianyu.map');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

