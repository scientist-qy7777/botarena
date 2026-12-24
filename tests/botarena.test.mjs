// BotArena engine tests — run: node --test tests/botarena.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ordersForSeed, runDuel, runLeg, judgeBid, roundRobin,
  compareVersions, validateLog, flatEntries, hashLog,
} from '../game/src/engine.js';
import { BOTS, botById } from '../game/src/bots.js';

test('orders: exactly 30, size 1-5, ceiling 8-28, cost 3/unit', () => {
  for (const seed of ['a', 'arena-42', 7, 'xyz-999']) {
    const orders = ordersForSeed(seed);
    assert.equal(orders.length, 30);
    for (const o of orders) {
      assert.ok(o.size >= 1 && o.size <= 5);
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28);
      assert.equal(o.cost, 3 * o.size);
      assert.ok(o.ceiling > o.cost, 'every order winnable in principle');
    }
  }
});

test('determinism: same seed + bots => identical log and hash', () => {
  const a = runDuel(botById('taktik-v2'), botById('zufall-fix'), 'seed-1');
  const b = runDuel(botById('taktik-v2'), botById('zufall-fix'), 'seed-1');
  assert.deepEqual(a, b);
  assert.equal(a.hash, b.hash);
  const c = runDuel(botById('taktik-v2'), botById('zufall-fix'), 'seed-2');
  assert.notEqual(a.hash, c.hash);
});

test('duel structure: two legs, seats swapped, 60 entries, totals add up', () => {
  const log = runDuel(botById('sprint'), botById('marge'), 'arena-42');
  assert.equal(log.legs.length, 2);
  assert.equal(flatEntries(log).length, 60);
  assert.equal(log.legs[0].seats[0].botId, 'sprint');
  assert.equal(log.legs[1].seats[0].botId, 'marge'); // swapped
  assert.deepEqual(log.legs[0].entries.map((e) => e.size), log.orders.map((o) => o.size));
  assert.deepEqual(log.legs[1].entries.map((e) => e.ceiling), log.orders.map((o) => o.ceiling));
  for (const bot of log.bots) {
    const sum = flatEntries(log).filter((e) => e.winnerBotId === bot.id)
      .reduce((s, e) => s + e.profit, 0);
    assert.equal(log.totals[bot.id], sum);
  }
  const [x, y] = log.bots.map((b) => log.totals[b.id]);
  assert.equal(log.winnerBotId, x === y ? null : x > y ? log.bots[0].id : log.bots[1].id);
});

test('rules: capacity never negative, winner profit = bid - cost, lowest valid wins', () => {
  for (const seed of ['s1', 's2', 's3', 's4', 's5']) {
    const log = runDuel(botById('wall'), botById('taktik-v1'), seed);
    for (const e of flatEntries(log)) {
      assert.ok(e.capacityAfter.every((c) => c >= 0 && c <= 24));
      const valid = e.bids.filter((b) => b.valid);
      if (!valid.length) { assert.equal(e.winnerSeat, null); assert.equal(e.profit, 0); continue; }
      const lowest = Math.min(...valid.map((b) => b.bid));
      assert.equal(e.bids[e.winnerSeat].bid, lowest);
      if (valid.length === 2 && valid[0].bid === valid[1].bid) assert.equal(e.winnerSeat, 0);
      assert.equal(e.profit, lowest - e.cost);
      assert.ok(e.profit > 0);
    }
  }
});

test('judgeBid rejects pass / at-cost / over-ceiling / no capacity / non-integer', () => {
  const order = { size: 3, ceiling: 20, cost: 9 };
  assert.equal(judgeBid(null, order, 24).valid, false);
  assert.equal(judgeBid(9, order, 24).valid, false);   // not above cost
  assert.equal(judgeBid(21, order, 24).valid, false);  // above ceiling
  assert.equal(judgeBid(12, order, 2).valid, false);   // capacity
  assert.equal(judgeBid(12.5, order, 24).valid, false);
  assert.equal(judgeBid(12, order, 24).valid, true);
});

test('seat priority: identical bots, ties go to seat 0 in each leg', () => {
  const clone = { ...botById('sprint'), id: 'sprint-clone', name: 'SprintClone' };
  const log = runDuel(botById('sprint'), clone, 'tie-seed');
  for (const e of flatEntries(log)) {
    const [b0, b1] = e.bids;
    if (b0.valid && b1.valid && b0.bid === b1.bid) assert.equal(e.winnerSeat, 0);
  }
});

test('all built-in bots are deterministic and never crash a leg', () => {
  assert.ok(BOTS.length >= 4);
  for (const bot of BOTS) {
    const leg1 = runLeg(ordersForSeed('det'), [bot, botById('sprint')], 'det', 0);
    const leg2 = runLeg(ordersForSeed('det'), [bot, botById('sprint')], 'det', 0);
    assert.deepEqual(leg1, leg2, bot.id);
  }
});

test('round-robin: points = 3W + D, played counts, sorted', () => {
  const { rows, duels } = roundRobin(BOTS, [11, 22, 33]);
  assert.equal(rows.length, BOTS.length);
  for (const r of rows) {
    assert.equal(r.points, 3 * r.wins + r.draws);
    assert.equal(r.played, r.wins + r.draws + r.losses);
    assert.equal(r.played, (BOTS.length - 1) * 2 * 3);
    assert.ok(r.avgScore > 0);
  }
  assert.equal(duels, BOTS.length * (BOTS.length - 1) * 3);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].points >= rows[i].points);
});

test('version comparison: same opponents/seeds, diff and changed orders consistent', () => {
  const cmp = compareVersions(botById('taktik-v1'), botById('taktik-v2'),
    [botById('sprint'), botById('marge'), botById('zufall-fix')], [101, 202, 303]);
  assert.equal(cmp.matchups.length, 9);
  assert.equal(cmp.diff, cmp.totalY - cmp.totalX);
  assert.equal(cmp.totalX, cmp.matchups.reduce((s, m) => s + m.scoreX, 0));
  for (const c of cmp.changedOrders) assert.ok(c.bidX !== c.bidY || c.outcomeX !== c.outcomeY);
  // Identical version vs itself: zero diff, zero changed orders.
  const same = compareVersions(botById('taktik-v1'), botById('taktik-v1'), [botById('sprint')], [1]);
  assert.equal(same.diff, 0);
  assert.equal(same.changedOrders.length, 0);
});

test('log export/import validation incl. hash tamper detection', () => {
  const log = runDuel(botById('taktik-v2'), botById('sprint'), 'arena-42');
  assert.deepEqual(validateLog(JSON.parse(JSON.stringify(log))), { ok: true, errors: [] });
  const tampered = JSON.parse(JSON.stringify(log));
  tampered.totals.sprint += 100;
  assert.equal(validateLog(tampered).ok, false);
  assert.equal(validateLog({}).ok, false);
  const { hash, ...rest } = log;
  assert.equal(hashLog(rest), hash);
});
