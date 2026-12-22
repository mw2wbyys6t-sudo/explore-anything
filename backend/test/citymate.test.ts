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
import { initDatabase } from '../src/db.js';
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
});
