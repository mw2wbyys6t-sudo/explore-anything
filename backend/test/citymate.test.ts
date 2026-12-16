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
