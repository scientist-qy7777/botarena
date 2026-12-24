# BotArena — replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/scientist-qy7777/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/scientist-qy7777/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A complete browser app where autonomous bot strategies duel over sealed-bid
delivery orders. Watch a duel live, replay a loss move by move from its seed,
run a round-robin league, and compare two versions of your own bot on
identical tasks. Built for the make.fun bounty
**“Build BotArena: a replayable duel arena for autonomous bots”**
([u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)),
$28 winner-takes-all. Static files only: no network request, no build step,
no dependencies.

## Open the app

Open `game/index.html` in desktop Chrome, or serve the folder:

```sh
node serve.ts        # then visit http://localhost:8321/
```

Grader entry (Node 22): `node main.ts` writes `game/`, `screenshots/` and
`dossier.json` to `/output` (`MAKEFUN_OUTPUT_DIR=out node main.ts` locally).
Tests: `node --test tests/botarena.test.mjs`.

## The discipline: sealed-bid delivery orders

- A duel is exactly **30 delivery orders**; each needs **1–5 capacity units**
  and has a **price ceiling of 8–28 points**.
- Each bot starts a leg with **24 capacity units**.
- On every order both bots see the size, the ceiling and their own remaining
  capacity, and submit one hidden whole-number bid — or pass.
- A bid is valid only if it is **above cost (3 pts/unit)**, **not above the
  ceiling**, and the bot has enough capacity left.
- The **lowest valid bid wins**; equal bids go to the fixed seat priority
  (seat 0). The winner spends the capacity and earns **bid − cost**.
- The same 30 orders are played **twice with the seats swapped**, each bot
  starting again at 24. Higher total wins; equal totals draw.
- **Determinism:** same seed + same bots ⇒ byte-identical duel log. The seed
  and a short log hash are shown on the Arena and Replay screens, and Replay
  has a one-click “Verify determinism” re-run.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step
   forward/back (or click any order cell). Both bids, the winner, capacity
   left and running score are visible for every order.
2. **Replay** — reopen any finished duel from its seed, scrub a slider through
   all 60 orders, and read *why* each order was won or lost.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat
   orders, three seeds): wins/draws/losses, league points (3/1/0), average
   score, plus a head-to-head matrix.
4. **Version comparison** — run version X and version Y against the same three
   opponents on the same seeds; see the score difference per matchup and the
   list of orders where the result changed.
5. **Developer** — the bot interface, how to add a bot (in code or live in the
   page), and JSON export/import of a full duel log with hash verification.

## Built-in bots (all deterministic)

| Bot | Idea |
| --- | --- |
| 🏃 Sprint v1.0 | Bids just above cost to win volume; burns capacity early. |
| 💰 Marge v1.0 | Bids for margin; only plays when the headroom is fat. |
| ♟️ Taktik v1.0 | Adapts to capacity left vs orders left; spends faster near the end. |
| 🧠 Taktik v2.0 | Value density (headroom per unit), skips thin orders, endgame dump. |
| 🎲 Zufall-fix v1.0 | Seeded pseudo-random bids — same seed, same bids, every replay. |
| 🧱 Wall v1.0 | Patient sniper: passes until a high-ceiling order, then undercuts. |

## The bot interface

A bot is a JavaScript function (or module) that receives the visible state
and returns a bid or pass:

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', version: '1.0',
  bid(state) {
    // state: { seed, leg, seat, orderIndex, ordersLeft,
    //          size, ceiling, cost, capacityLeft, ownScore, history[] }
    if (state.capacityLeft < state.size) return null;   // pass
    const headroom = state.ceiling - state.cost;
    if (headroom < 4) return null;                      // too thin
    return state.cost + Math.ceil(headroom * 0.3);      // whole-number bid
  },
};
```

### Add a bot

1. Add the object above to `BOTS` in `game/src/bots.js` — it instantly
   appears in Arena, Replay, Leaderboard and Version compare.
2. Or paste a bid function on the Developer screen and register it live.
3. Keep it deterministic: derive randomness from `state.seed` (see
   Zufall-fix), never `Math.random()` or the clock, or replays diverge.

## Layout

```
game/index.html        the app (open this)
game/src/engine.js     pure deterministic engine: orders, legs, duels,
                       round-robin, version compare, log hash/validation
game/src/bots.js       the six built-in bots
game/src/app.js        the five screens
game/src/style.css
main.ts                grader entry: writes game/, screenshots/, dossier.json
tests/                 node --test tests/botarena.test.mjs
screenshots/           1-arena · 2-replay · 3-leaderboard · 4-compare
```

## License

MIT — see [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
