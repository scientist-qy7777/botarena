// Built-in deterministic bots. A bot is { id, name, version, blurb, bid(state) }.
// bid(state) returns a whole-number bid, or null to pass. The state is only
// what the bot may see: the order, its own capacity/score, and past orders.
// No bot uses Math.random or the clock: Zufall-fix derives its "randomness"
// from the duel seed, so every duel replays byte-for-byte.

import { hashSeed, makeRng } from './engine.js';

const clampBid = (bid, state) => {
  const b = Math.round(bid);
  if (state.capacityLeft < state.size) return null;
  if (b <= state.cost || b > state.ceiling) return null;
  return b;
};
// Margin over cost as a share of the headroom (ceiling - cost).
const marginBid = (state, share) =>
  clampBid(state.cost + Math.max(1, Math.round((state.ceiling - state.cost) * share)), state);

export const BOTS = [
  {
    id: 'sprint', name: 'Sprint', version: '1.0', color: '#ff7a59',
    blurb: 'Bids just above cost to win volume; burns capacity early.',
    bid: (s) => marginBid(s, 0.25),
  },
  {
    id: 'marge', name: 'Marge', version: '1.0', color: '#ffd166',
    blurb: 'Bids for margin: only plays when the headroom is fat.',
    bid: (s) => (s.ceiling - s.cost >= 9 ? marginBid(s, 0.5) : null),
  },
  {
    id: 'taktik-v1', name: 'Taktik', version: '1.0', color: '#4cc9f0',
    blurb: 'Adapts to capacity left vs orders left; spends faster near the end.',
    bid: (s) => {
      const pressure = s.capacityLeft / Math.max(1, s.ordersLeft); // units it can afford per order
      if (s.size > pressure * 2.2 && s.ordersLeft > 6) return null; // save capacity for smaller orders
      const share = s.ordersLeft <= 5 ? 0.08 : s.ordersLeft <= 12 ? 0.22 : 0.38;
      return marginBid(s, share);
    },
  },
  {
    id: 'taktik-v2', name: 'Taktik', version: '2.0', color: '#4361ee',
    blurb: 'Taktik 2.0: value density (headroom per unit), endgame dump, skips thin orders.',
    bid: (s) => {
      const headroom = s.ceiling - s.cost;
      const density = headroom / s.size;
      const endgame = s.ordersLeft <= 4;
      if (!endgame && density < 1.6) return null;
      if (!endgame && s.size >= 4 && s.capacityLeft < 12) return null;
      const share = endgame ? 0.05 : density > 3.2 ? 0.45 : 0.26;
      return marginBid(s, share);
    },
  },
  {
    id: 'zufall-fix', name: 'Zufall-fix', version: '1.0', color: '#b388ff',
    blurb: 'Seeded pseudo-random bids — same seed, same bids, every replay.',
    bid: (s) => {
      const rng = makeRng(`zufall:${s.seed}:${s.leg}:${s.seat}:${s.orderIndex}:${hashSeed(s.capacityLeft)}`);
      if (rng() < 0.18) return null;
      return marginBid(s, 0.05 + rng() * 0.8);
    },
  },
  {
    id: 'wall', name: 'Wall', version: '1.0', color: '#06d6a0',
    blurb: 'Patient sniper: passes until a high-ceiling order, then undercuts hard.',
    bid: (s) => {
      const rich = s.ceiling >= 20 || (s.ceiling - s.cost) / s.size >= 3.4;
      if (!rich && s.ordersLeft > 4) return null;
      return marginBid(s, s.ordersLeft <= 4 ? 0.15 : 0.3);
    },
  },
];

export const botById = (id) => BOTS.find((b) => b.id === id) || BOTS[0];
export const displayName = (bot) => `${bot.name} v${bot.version}`;
