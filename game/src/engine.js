// BotArena engine — pure, deterministic, no DOM, no network, no Math.random.
// Rules (sealed-bid delivery orders):
//   * a duel is exactly 30 orders; each needs 1..5 capacity units and has a
//     price ceiling of 8..28 points;
//   * each bot starts a leg with 24 capacity units;
//   * a bid is a hidden integer (or a pass); it is valid only if it is above
//     the bot's cost (3 points per unit), not above the ceiling, and the bot
//     has enough capacity left;
//   * the lowest valid bid wins; equal bids go to the fixed seat priority
//     (seat 0); the winner spends the capacity and earns bid - cost;
//   * the same 30 orders are played twice with the seats swapped, each bot
//     starting again at 24; the higher total wins, equal totals draw.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const MIN_CEILING = 8;
export const MAX_CEILING = 28;

/** Hash any seed (string or number) to a 32-bit integer (xmur3-style). */
export function hashSeed(seed) {
  const s = String(seed);
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

/** Deterministic PRNG (mulberry32) seeded from any seed value. */
export function makeRng(seed) {
  let a = hashSeed(seed);
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The 30 orders for a seed. Ceilings stay inside 8..28 and always leave at
 * least a small margin over cost, so every order is winnable in principle.
 */
export function ordersForSeed(seed) {
  const rng = makeRng(`botarena:orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const cost = COST_PER_UNIT * size;
    const lo = Math.max(MIN_CEILING, cost + 2);
    const ceiling = Math.min(MAX_CEILING, lo + Math.floor(Math.pow(rng(), 1.7) * (MAX_CEILING - lo + 1)));
    orders.push({ index: i, size, ceiling, cost });
  }
  return orders;
}

/** Why a bid is (in)valid, in words a replay screen can show. */
export function judgeBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: `bid ${bid} is not a whole number` };
  if (capacityLeft < order.size) return { valid: false, reason: `needs ${order.size} capacity, only ${capacityLeft} left` };
  if (bid <= order.cost) return { valid: false, reason: `bid ${bid} is not above cost ${order.cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, reason: 'valid bid' };
}

/**
 * Play one leg: seat0 and seat1 bid on the same orders, each starting with
 * 24 capacity. Bots only ever see their own visible state.
 */
export function runLeg(orders, seatBots, seed, legIndex) {
  const state = seatBots.map((bot, seat) => ({
    botId: bot.id, name: bot.name, seat, capacityLeft: START_CAPACITY, score: 0, won: 0,
  }));
  const history = [];
  const entries = [];
  for (const order of orders) {
    const bids = seatBots.map((bot, seat) => {
      const visible = {
        seed, leg: legIndex, seat,
        orderIndex: order.index, ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size, ceiling: order.ceiling, cost: order.cost,
        capacityLeft: state[seat].capacityLeft, ownScore: state[seat].score,
        history: history.map((h) => ({ ...h })),
      };
      let bid;
      try { bid = bot.bid(visible); } catch { bid = null; }
      if (bid === undefined) bid = null;
      const verdict = judgeBid(bid, order, state[seat].capacityLeft);
      return { seat, botId: bot.id, bid, valid: verdict.valid, reason: verdict.reason };
    });
    const valid = bids.filter((b) => b.valid);
    let winnerSeat = null;
    let why;
    if (valid.length === 0) {
      why = 'No valid bid — the order goes to nobody.';
    } else if (valid.length === 1) {
      winnerSeat = valid[0].seat;
      why = `Only ${state[winnerSeat].name} bid validly (${valid[0].bid}); the other ${bids[1 - winnerSeat].reason === 'passed' ? 'passed' : `bid was invalid (${bids[1 - winnerSeat].reason})`}.`;
    } else if (valid[0].bid === valid[1].bid) {
      winnerSeat = 0; // fixed seat priority
      why = `Equal bids (${valid[0].bid}) — seat priority gives the order to seat 0, ${state[0].name}.`;
    } else {
      winnerSeat = valid[0].bid < valid[1].bid ? 0 : 1;
      why = `${state[winnerSeat].name} bid lower (${bids[winnerSeat].bid} vs ${bids[1 - winnerSeat].bid}) and wins.`;
    }
    let profit = 0;
    if (winnerSeat !== null) {
      profit = bids[winnerSeat].bid - order.cost;
      state[winnerSeat].capacityLeft -= order.size;
      state[winnerSeat].score += profit;
      state[winnerSeat].won += 1;
    }
    const entry = {
      leg: legIndex, index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bids: bids.map((b) => ({ seat: b.seat, botId: b.botId, bid: b.bid, valid: b.valid, reason: b.reason })),
      winnerSeat, winnerBotId: winnerSeat === null ? null : state[winnerSeat].botId,
      profit, why,
      capacityAfter: state.map((s) => s.capacityLeft),
      scoreAfter: state.map((s) => s.score),
    };
    entries.push(entry);
    history.push({
      index: order.index, size: order.size, ceiling: order.ceiling,
      bids: bids.map((b) => b.bid), winnerSeat,
    });
  }
  return { leg: legIndex, seats: state.map((s) => ({ ...s })), entries };
}

/** Short stable hash of a duel log (cyrb53 over canonical JSON). */
export function hashLog(log) {
  const text = JSON.stringify(log);
  let h1 = 0xdeadbeef ^ 0, h2 = 0x41c6ce57 ^ 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/**
 * A full duel: the same orders twice, seats swapped. botA is seat 0 in leg 1
 * and seat 1 in leg 2. Same seed + same bots => byte-identical log.
 */
export function runDuel(botA, botB, seed) {
  const orders = ordersForSeed(seed);
  const legs = [runLeg(orders, [botA, botB], seed, 0), runLeg(orders, [botB, botA], seed, 1)];
  const totals = {
    [botA.id]: legs[0].seats[0].score + legs[1].seats[1].score,
    [botB.id]: legs[0].seats[1].score + legs[1].seats[0].score,
  };
  const winnerBotId = totals[botA.id] === totals[botB.id] ? null
    : totals[botA.id] > totals[botB.id] ? botA.id : botB.id;
  const log = {
    format: 'botarena-duel/1', seed: String(seed),
    bots: [{ id: botA.id, name: botA.name }, { id: botB.id, name: botB.name }],
    orders, legs, totals, winnerBotId,
    result: winnerBotId === null ? 'draw' : `${winnerBotId === botA.id ? botA.name : botB.name} wins`,
  };
  log.hash = hashLog({ ...log });
  return log;
}

/** Flatten a duel log to its 60 order entries in play order. */
export function flatEntries(log) {
  return log.legs.flatMap((leg) => leg.entries);
}

/**
 * Round-robin leaderboard: every pair meets in both seat orders over several
 * seeds. League points: 3 per win, 1 per draw.
 */
export function roundRobin(bots, seeds = [11, 22, 33]) {
  const table = new Map(bots.map((b) => [b.id, {
    botId: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0,
    points: 0, totalScore: 0, avgScore: 0,
  }]));
  const matrix = {};
  for (let i = 0; i < bots.length; i++) {
    for (let j = 0; j < bots.length; j++) {
      if (i === j) continue;
      // One ordered pairing: bots[i] starts as seat 0 in leg 1.
      for (const seed of seeds) {
        const log = runDuel(bots[i], bots[j], `${seed}-${bots[i].id}-vs-${bots[j].id}`);
        const a = table.get(bots[i].id), b = table.get(bots[j].id);
        a.played++; b.played++;
        a.totalScore += log.totals[bots[i].id];
        b.totalScore += log.totals[bots[j].id];
        const key = `${bots[i].id}>${bots[j].id}`;
        matrix[key] = matrix[key] || { wins: 0, draws: 0, losses: 0 };
        if (log.winnerBotId === null) {
          a.draws++; b.draws++; a.points += 1; b.points += 1; matrix[key].draws++;
        } else if (log.winnerBotId === bots[i].id) {
          a.wins++; b.losses++; a.points += 3; matrix[key].wins++;
        } else {
          b.wins++; a.losses++; b.points += 3; matrix[key].losses++;
        }
      }
    }
  }
  const rows = [...table.values()];
  for (const r of rows) r.avgScore = r.played ? Math.round((r.totalScore / r.played) * 10) / 10 : 0;
  rows.sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
  return { rows, matrix, seeds, duels: rows.reduce((s, r) => s + r.played, 0) / 2 };
}

/**
 * Version comparison: botX and botY face the same opponents on the same
 * seeds. Returns per-matchup totals and every order whose outcome for the
 * focal bot changed between the two versions.
 */
export function compareVersions(botX, botY, opponents, seeds = [101, 202, 303]) {
  const matchups = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0, draws = 0;
  for (const opp of opponents) {
    for (const seed of seeds) {
      const logX = runDuel(botX, opp, seed);
      const logY = runDuel(botY, opp, seed);
      const sx = logX.totals[botX.id], sy = logY.totals[botY.id];
      totalX += sx; totalY += sy;
      if (logX.winnerBotId === botX.id) winsX++; else if (logX.winnerBotId === null) draws++;
      if (logY.winnerBotId === botY.id) winsY++; else if (logY.winnerBotId === null) draws++;
      matchups.push({
        opponent: opp.name, opponentId: opp.id, seed: String(seed),
        scoreX: sx, scoreY: sy, oppScoreX: logX.totals[opp.id], oppScoreY: logY.totals[opp.id],
        diff: sy - sx, hashX: logX.hash, hashY: logY.hash,
      });
      const fx = flatEntries(logX), fy = flatEntries(logY);
      for (let k = 0; k < fx.length; k++) {
        const out = (e, focalId) => e.winnerBotId === focalId ? `won +${e.profit}`
          : e.winnerBotId === null ? 'nobody' : 'lost';
        const ox = out(fx[k], botX.id), oy = out(fy[k], botY.id);
        const bidX = fx[k].bids.find((b) => b.botId === botX.id)?.bid ?? null;
        const bidY = fy[k].bids.find((b) => b.botId === botY.id)?.bid ?? null;
        if (ox !== oy || bidX !== bidY) {
          changedOrders.push({
            opponent: opp.name, seed: String(seed), leg: fx[k].leg + 1, index: fx[k].index + 1,
            size: fx[k].size, ceiling: fx[k].ceiling, bidX, bidY, outcomeX: ox, outcomeY: oy,
          });
        }
      }
    }
  }
  return {
    botX: { id: botX.id, name: botX.name }, botY: { id: botY.id, name: botY.name },
    opponents: opponents.map((o) => o.name), seeds: seeds.map(String),
    matchups, changedOrders, totalX, totalY, diff: totalY - totalX, winsX, winsY, draws,
  };
}

/** Validate an imported duel log; returns {ok, errors[]}. */
export function validateLog(log) {
  const errors = [];
  if (!log || typeof log !== 'object') return { ok: false, errors: ['not a JSON object'] };
  if (log.format !== 'botarena-duel/1') errors.push('format must be "botarena-duel/1"');
  if (typeof log.seed !== 'string') errors.push('seed missing');
  if (!Array.isArray(log.bots) || log.bots.length !== 2) errors.push('bots must list two bots');
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL) errors.push('orders must list 30 orders');
  if (!Array.isArray(log.legs) || log.legs.length !== 2) errors.push('legs must list two legs');
  else for (const leg of log.legs) {
    if (!Array.isArray(leg.entries) || leg.entries.length !== ORDERS_PER_DUEL) {
      errors.push('each leg must list 30 order entries');
      break;
    }
  }
  if (errors.length === 0 && log.hash) {
    const { hash, ...rest } = log;
    if (hashLog(rest) !== hash) errors.push('hash does not match the log contents');
  }
  return { ok: errors.length === 0, errors };
}
