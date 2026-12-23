import assert from 'node:assert/strict';
import test from 'node:test';
import { extractTravelNeeds, runCityMateAgent } from '../src/agent/orchestrator.js';
import {
  createActivityRecord,
  createTripRecord,
  joinActivityRecord,
  listActivities,
  listActivityMembers,
  listTrips,
  recommendPartners,
  saveUserAvatarConfig,
} from '../src/citymateDb.js';
import { getDb, initDatabase } from '../src/db.js';
import { updateRuntimeConfig } from '../src/config.js';
import { appendAgentChatTurn, learnPreferencesFromMessage, listAgentChatHistory } from '../src/agent/memoryStore.js';
import { createApp } from '../src/index.js';

test('CityMate Agent extracts travel needs and generates grounded itinerary without hallucination', async () => {
  initDatabase();
  updateRuntimeConfig({ amapWebKey: '' });

  const needs = extractTravelNeeds('我准备在成都玩两天，预算800元，喜欢美食、动漫和摄影，希望行程不要太赶。');
  assert.equal(needs.city, '成都');
  assert.equal(needs.days, 2);
  assert.equal(needs.budget, 800);
  assert.ok(needs.interests.includes('美食'));
  assert.ok(needs.interests.includes('动漫'));
  assert.ok(needs.interests.includes('摄影'));
  assert.equal(needs.relaxedPace, true);

  const agentRes = await runCityMateAgent({
    message: '我准备在成都玩两天，预算800元，喜欢美食、动漫和摄影，希望行程不要太赶。',
    city: '成都',
    userId: 1,
  });

  assert.ok(agentRes.toolTraces.length >= 4);
  assert.ok(agentRes.suggestedTrip);
  assert.equal(agentRes.suggestedTrip.city, '成都');
  assert.ok(agentRes.suggestedTrip.stops.length > 0);
  assert.ok(agentRes.suggestedTrip.budgetBasis.includes('合计约'));
  assert.ok(Array.isArray(agentRes.matchedActivities));
  assert.ok(Array.isArray(agentRes.matchedPartners));
});

test('访客智能体不读取或写入共享对话与偏好', async () => {
  initDatabase(':memory:');
  updateRuntimeConfig({ amapWebKey: '', llmApiKey: '' });
  learnPreferencesFromMessage(0, '记住我喜欢摄影', '杭州');
  appendAgentChatTurn(0, 'user', '旧访客对话', '杭州');
  const before = listAgentChatHistory(0, 20);
  const result = await runCityMateAgent({ message: '你记得我的偏好吗', city: '杭州' });
  assert.deepEqual(listAgentChatHistory(0, 20), before);
  assert.deepEqual(result.memorySnapshot?.favoriteTags, []);
  assert.ok(result.reply.includes('访客模式不会保存'));
  assert.ok(!result.knowledgeSources?.includes('长期记忆'));
});

test('私信会话端点只允许参与者读取并发送消息', async () => {
  initDatabase(':memory:');
  const db = (await import('../src/db.js')).getDb();
  const userIds = db.prepare('SELECT id FROM users ORDER BY id LIMIT 2').all() as Array<{ id: number }>;
  const ownerId = userIds[0].id;
  const otherId = userIds[1].id;
  const uniqueEmail = `outsider-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.invalid`;
  const outsiderId = Number(db.prepare("INSERT INTO users (email, display_name, role, password_hash, default_city, created_at) VALUES (?, '测试访客', 'explorer', '', '杭州', ?)").run(uniqueEmail, new Date().toISOString()).lastInsertRowid);
  const ownerToken = `owner-${ownerId}-${Date.now()}`;
  const outsiderToken = `outsider-${outsiderId}-${Date.now()}`;
  const now = new Date().toISOString();
  const conversation = db.prepare('SELECT id FROM conversations WHERE participant_ids_json = ?').get(JSON.stringify([ownerId, otherId])) as { id: number } | undefined;
  const conversationId = conversation?.id ?? Number(db.prepare("INSERT INTO conversations (type, title, activity_id, participant_ids_json, created_at) VALUES ('direct', '测试会话', NULL, ?, ?)").run(JSON.stringify([ownerId, otherId]), now).lastInsertRowid);
  db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(ownerToken, ownerId, Date.now() + 60_000, now);
  db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(outsiderToken, outsiderId, Date.now() + 60_000, now);
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  try {
    const ownerRead = await fetch(`${baseUrl}/api/v1/conversations/${conversationId}/messages`, { headers: { Authorization: `Bearer ${ownerToken}` } });
    assert.equal(ownerRead.status, 200);
    const outsiderRead = await fetch(`${baseUrl}/api/v1/conversations/${conversationId}/messages`, { headers: { Authorization: `Bearer ${outsiderToken}` } });
    assert.equal(outsiderRead.status, 404);
    const outsiderSend = await fetch(`${baseUrl}/api/v1/conversations/${conversationId}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${outsiderToken}` }, body: JSON.stringify({ content: '不应进入会话' }) });
    assert.equal(outsiderSend.status, 404);
    const ownerSend = await fetch(`${baseUrl}/api/v1/conversations/${conversationId}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` }, body: JSON.stringify({ content: '会话交互测试' }) });
    assert.equal(ownerSend.status, 201);
  } finally {
    db.prepare('DELETE FROM sessions WHERE token IN (?, ?)').run(ownerToken, outsiderToken);
    db.prepare('DELETE FROM users WHERE id = ?').run(outsiderId);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('CityMate Avatar, Activity lifecycle, Matching, and Trip persistence work with SQLite', () => {
  initDatabase();

  // Avatar config save
  const savedAvatar = saveUserAvatarConfig(1, { hairColor: '#7C3AED', hat: 'beret' });
  assert.equal(savedAvatar.hairColor, '#7C3AED');
  assert.equal(savedAvatar.hat, 'beret');

  // Partner matching formula (0.35I + 0.30T + 0.20D + 0.15B)
  const matches = recommendPartners(1, { city: '杭州' });
  assert.ok(matches.length >= 1);
  assert.ok(matches[0].score >= 0 && matches[0].score <= 100);

  // Activity creation and join
  const act = createActivityRecord(1, {
    title: '单元测试西湖摄影局',
    category: '摄影',
    description: '测试活动流程',
    placeName: '西湖断桥',
    city: '杭州',
    lng: 120.1515,
    lat: 30.2591,
    startTime: '2026-12-22 15:00',
    capacity: 4,
    budgetPerPerson: 50,
  });
  assert.ok(act.id > 0);
  const joinRes = joinActivityRecord(act.id, 2);
  assert.equal(joinRes.ok, true);
  const members = listActivityMembers(act.id);
  assert.ok(members.some((m) => m.userId === 2));
  assert.ok(listActivities({ city: '杭州' }).some((a) => a.id === act.id));

  // Trip save
  const trip = createTripRecord(1, {
    title: '测试成都行程',
    city: '成都',
    startDate: '2026-12-20',
    endDate: '2026-12-21',
    budget: 800,
    source: 'ai',
    stops: [
      {
        dayIndex: 1,
        orderIndex: 1,
        poiId: 'test-poi-1',
        name: '玉林东路',
        address: '武侯区',
        category: '美食',
        lng: 104.0668,
        lat: 30.6382,
        estimatedCost: 60,
        durationMinutes: 90,
        note: 'test',
        source: 'amap',
      },
    ],
  });
  assert.ok(trip.id > 0);
  assert.ok(listTrips(1).some((t) => t.id === trip.id));

  // Clean up test rows so live db stays clean
  const db = getDb();
  db.prepare('DELETE FROM activity_members WHERE activity_id = ?').run(act.id);
  db.prepare('DELETE FROM activities WHERE id = ?').run(act.id);
  db.prepare('DELETE FROM trip_stops WHERE trip_id = ?').run(trip.id);
  db.prepare('DELETE FROM trips WHERE id = ?').run(trip.id);
});

test('实时雷达、多方式耗时估算与城市聊天室正常运作且保护隐私与鉴权', async () => {
  initDatabase();
  const { scanNearbyRadar, upsertUserPresence, getMultiModeEta, listCityChatMessages, postCityChatMessage } = await import('../src/radarHub.js');

  const p = upsertUserPresence(1, {
    city: '杭州',
    lng: 120.1551,
    lat: 30.2588,
    statusText: '在西湖断桥拍照中',
    visible: true,
  });
  assert.equal(p.visible, true);

  const radar = scanNearbyRadar({ city: '杭州', origLng: 120.1551, origLat: 30.2588, radiusMeters: 10000 });
  assert.ok(radar.blips.length >= 2);
  assert.ok(radar.blips.some((b) => b.kind === 'activity'));
  assert.ok(radar.blips.every((b) => b.eta.walkingMinutes >= 1 && b.eta.recommendedMinutes >= 1));

  const eta = await getMultiModeEta({
    origin: { lng: 120.1551, lat: 30.2588 },
    destination: { lng: 120.1722, lat: 30.2368 },
    city: '杭州',
  });
  assert.equal(eta.modes.length, 4);
  assert.ok(eta.bestMode.durationMinutes >= 1);

  const msg = postCityChatMessage({
    userId: 1,
    city: '杭州',
    channel: '同频广场',
    content: `单元测试实时消息-${Date.now()}`,
  });
  assert.ok(msg.id > 0);
  const msgs = listCityChatMessages('杭州', '同频广场', 20);
  assert.ok(msgs.some((m) => m.id === msg.id));

  // Verify auth on write endpoints
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  try {
    const unauthPresence = await fetch(`${baseUrl}/api/v1/radar/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ city: '杭州', lng: 120.15, lat: 30.25 }),
    });
    assert.equal(unauthPresence.status, 401);
    const unauthChat = await fetch(`${baseUrl}/api/v1/chatroom/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ city: '杭州', channel: '同频广场', content: '未登录发言' }),
    });
    assert.equal(unauthChat.status, 401);
    const db = (await import('../src/db.js')).getDb();
    db.prepare('DELETE FROM city_chat_messages WHERE id = ?').run(msg.id);
    db.prepare('DELETE FROM user_presence WHERE user_id = 1').run();
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('商业闭环快照与优惠券领券核销码接口正常运作', async () => {
  initDatabase();
  const db = getDb();
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  const tok = `biz-test-${Date.now()}`;
  const now = new Date().toISOString();
  try {
    const snapRes = await fetch(`${baseUrl}/api/v1/business/snapshot`);
    assert.equal(snapRes.status, 200);
    const snap = (await snapRes.json()) as {
      metrics: { userCount: number; estimatedExposure: number };
      monetizationStreams: unknown[];
      capabilityHighlights: unknown[];
    };
    assert.ok(snap.metrics.userCount >= 1);
    assert.equal(snap.monetizationStreams.length, 4);
    assert.equal(snap.capabilityHighlights.length, 5);

    const unauthClaim = await fetch(`${baseUrl}/api/v1/merchants/coupons/1/claim`, { method: 'POST' });
    assert.equal(unauthClaim.status, 401);

    const coupon = db.prepare('SELECT id, claimed_count FROM coupons LIMIT 1').get() as { id: number; claimed_count: number } | undefined;
    if (coupon) {
      db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, 1, ?, ?)').run(tok, Date.now() + 60_000, now);
      const claimRes = await fetch(`${baseUrl}/api/v1/merchants/coupons/${coupon.id}/claim`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}` },
      });
      assert.ok(claimRes.status === 200 || claimRes.status === 201);
      const claimData = (await claimRes.json()) as { code: string };
      assert.ok(claimData.code.startsWith('CM-'));
      // Clean up test claim if newly created
      if (claimRes.status === 201) {
        db.prepare('DELETE FROM coupon_claims WHERE coupon_id = ? AND user_id = 1').run(coupon.id);
        db.prepare('UPDATE coupons SET claimed_count = ? WHERE id = ?').run(coupon.claimed_count, coupon.id);
      }
    }
  } finally {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(tok);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('灵枢推理引擎状态脱敏、联网元搜索信源与参数鉴权正常运作', async () => {
  initDatabase();
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  try {
    const statusRes = await fetch(`${baseUrl}/api/v1/reasoning/status`);
    assert.equal(statusRes.status, 200);
    const status = (await statusRes.json()) as Record<string, unknown>;
    assert.equal(typeof status.enabled, 'boolean');
    assert.ok(String(status.engineLabel || '').length > 0);
    assert.equal(status.provider, undefined);
    assert.equal(status.model, undefined);
    assert.ok(!JSON.stringify(status).includes('sk-'));

    const srcRes = await fetch(`${baseUrl}/api/v1/search/sources`);
    assert.equal(srcRes.status, 200);
    const srcJson = (await srcRes.json()) as { sources: Array<{ id: string; configured: boolean }> };
    assert.ok(srcJson.sources.length >= 8);
    assert.ok(srcJson.sources.some((s) => s.id === 'qijing_index' && s.configured));

    const badSearch = await fetch(`${baseUrl}/api/v1/search/web`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '' }),
    });
    assert.equal(badSearch.status, 400);

    const badRes = await fetch(`${baseUrl}/api/v1/reasoning/explore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '   ', city: '杭州' }),
    });
    assert.equal(badRes.status, 400);

    const histUnauth = await fetch(`${baseUrl}/api/v1/reasoning/history`);
    assert.equal(histUnauth.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});


