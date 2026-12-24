// Renders screenshots/ (1280x720) from the real engine: the same duels,
// league and comparison the browser app shows at ?shot=arena|replay|
// leaderboard|compare, painted with Canvas2D in the app's own layout/colours.
// Needs a Node Canvas2D:  npm install --no-save @napi-rs/canvas
// then:  node tools/render-shots.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDuel, roundRobin, compareVersions, flatEntries } from '../game/src/engine.js';
import { BOTS, botById, displayName } from '../game/src/bots.js';

let createCanvas;
try { ({ createCanvas } = await import('@napi-rs/canvas')); }
catch { ({ createCanvas } = await import('../../.shotdeps/node_modules/@napi-rs/canvas/index.js')); }

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'screenshots');
mkdirSync(outDir, { recursive: true });
const W = 1280, H = 720;
const C = { bg: '#0d1220', panel: '#1c2745', panel2: '#161e33', ink: '#eef2ff', mut: '#9fb0d8', line: '#2b3a63', acc: '#4cc9f0', good: '#06d6a0', gold: '#ffd166', dark: '#0b1020' };
const F = (s, w = 400) => `${w} ${s}px "DejaVu Sans", sans-serif`;

function base(ctx, tab) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1b2a52'); g.addColorStop(0.35, C.bg); g.addColorStop(1, C.bg);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.acc; ctx.font = F(30, 800); ctx.fillText('◈', 28, 46);
  ctx.fillStyle = C.ink; ctx.fillText('BotArena', 66, 46);
  ctx.fillStyle = C.mut; ctx.font = F(14); ctx.fillText('replayable duel arena for autonomous bots', 66, 68);
  const tabs = ['Arena', 'Replay', 'Leaderboard', 'Version compare', 'Developer'];
  let x = 560;
  for (const t of tabs) {
    ctx.font = F(15, 700);
    const w = ctx.measureText(t).width + 30;
    ctx.fillStyle = t === tab ? C.acc : C.panel2;
    ctx.beginPath(); ctx.roundRect(x, 22, w, 36, 18); ctx.fill();
    ctx.fillStyle = t === tab ? '#06222f' : C.mut;
    ctx.fillText(t, x + 15, 46);
    x += w + 9;
  }
  ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(0, 82); ctx.lineTo(W, 82); ctx.stroke();
}
function card(ctx, x, y, w, h, top) {
  ctx.fillStyle = C.panel; ctx.strokeStyle = C.line;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill(); ctx.stroke();
  if (top) { ctx.fillStyle = top; ctx.beginPath(); ctx.roundRect(x, y, w, 6, 3); ctx.fill(); }
}
function pill(ctx, x, y, label, value) {
  ctx.font = F(14); const lw = ctx.measureText(label).width;
  ctx.font = F(14, 700); const w = lw + ctx.measureText(value).width + 40;
  ctx.fillStyle = C.dark; ctx.strokeStyle = C.line;
  ctx.beginPath(); ctx.roundRect(x, y, w, 32, 16); ctx.fill(); ctx.stroke();
  ctx.fillStyle = C.mut; ctx.fillText(label, x + 14, y + 21);
  ctx.fillStyle = C.gold; ctx.font = F(14, 700);
  ctx.fillText(value, x + 14 + lw + 6, y + 21);
  return x + w + 10;
}
function wrap(ctx, text, x, y, maxW, lh, maxLines = 3) {
  const words = text.split(' '); let line = '', n = 0;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      ctx.fillText(line.trim(), x, y); y += lh; line = ''; if (++n >= maxLines) return y;
    }
    line += word + ' ';
  }
  if (line.trim() && n < maxLines) ctx.fillText(line.trim(), x, y);
  return y + lh;
}

function duelShot(name, tab, pos, controls) {
  const log = runDuel(botById('taktik-v2'), botById('wall'), 'arena-42');
  const entries = flatEntries(log);
  const cur = entries[pos - 1];
  const bots = [botById('taktik-v2'), botById('wall')];
  const totals = { 'taktik-v2': 0, wall: 0 }, won = { 'taktik-v2': 0, wall: 0 };
  for (const e of entries.slice(0, pos)) if (e.winnerBotId) { totals[e.winnerBotId] += e.profit; won[e.winnerBotId]++; }
  const caps = {}; log.legs[cur.leg].seats.forEach((s, seat) => { caps[s.botId] = cur.capacityAfter[seat]; });

  const cv = createCanvas(W, H), ctx = cv.getContext('2d');
  base(ctx, tab);
  card(ctx, 28, 96, W - 56, 52);
  ctx.fillStyle = C.ink; ctx.font = F(16, 700); ctx.fillText(controls, 48, 129);
  let x = 28;
  ctx.font = F(22, 800); ctx.fillStyle = C.ink;
  ctx.fillText('Taktik v2.0  vs  Wall v1.0', x, 186);
  x = pill(ctx, 430, 162, 'seed', log.seed);
  x = pill(ctx, x, 162, 'log hash', log.hash);
  pill(ctx, x, 162, 'order', `${pos} / 60 · leg ${cur.leg + 1} of 2`);
  ctx.fillStyle = C.dark; ctx.beginPath(); ctx.roundRect(28, 206, W - 56, 10, 5); ctx.fill();
  ctx.fillStyle = C.acc; ctx.beginPath(); ctx.roundRect(28, 206, (W - 56) * pos / 60, 10, 5); ctx.fill();

  const faces = { 'taktik-v2': '🧠', wall: '🧱' };
  bots.forEach((bot, i) => {
    const bx = i === 0 ? 28 : 882, bw = 370;
    card(ctx, bx, 232, bw, 300, bot.color);
    ctx.textAlign = 'center';
    ctx.font = F(44); ctx.fillText(faces[bot.id], bx + bw / 2, 292);
    ctx.fillStyle = C.ink; ctx.font = F(25, 800); ctx.fillText(displayName(bot), bx + bw / 2, 326);
    ctx.fillStyle = C.mut; ctx.font = F(13);
    wrap(ctx, bot.blurb, bx + bw / 2, 348, 320, 17, 2);
    ctx.fillStyle = C.ink; ctx.font = F(48, 850);
    ctx.fillText(`${totals[bot.id]} pts`, bx + bw / 2, 432);
    ctx.fillStyle = C.mut; ctx.font = F(14);
    ctx.fillText(`${won[bot.id]} orders won · capacity left ${caps[bot.id]} / 24`, bx + bw / 2, 456);
    ctx.fillStyle = C.dark; ctx.beginPath(); ctx.roundRect(bx + 30, 468, bw - 60, 14, 7); ctx.fill();
    ctx.fillStyle = bot.color; ctx.beginPath(); ctx.roundRect(bx + 30, 468, (bw - 60) * caps[bot.id] / 24, 14, 7); ctx.fill();
    const bid = cur.bids.find((b) => b.botId === bot.id);
    const isWin = cur.winnerBotId === bot.id;
    ctx.strokeStyle = isWin ? C.good : C.line; ctx.fillStyle = C.dark;
    ctx.beginPath(); ctx.roundRect(bx + 30, 492, bw - 60, 30, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = isWin ? C.good : C.ink; ctx.font = F(17, 800);
    ctx.fillText(`sealed bid ${bid.bid ?? 'PASS'}${isWin ? `  ★ wins +${cur.profit}` : bid.valid ? '  · outbid' : ''}`, bx + bw / 2, 513);
    ctx.textAlign = 'left';
  });

  card(ctx, 422, 232, 436, 300);
  ctx.textAlign = 'center';
  ctx.fillStyle = C.mut; ctx.font = F(14, 700);
  ctx.fillText(`LEG ${cur.leg + 1} · ORDER ${cur.index + 1} / 30${cur.leg ? ' (SEATS SWAPPED)' : ''}`, 640, 264);
  ctx.fillStyle = C.acc; ctx.font = F(38);
  ctx.fillText('▦'.repeat(cur.size) + '▢'.repeat(5 - cur.size), 640, 308);
  ctx.textAlign = 'left';
  const rows = [['size', `${cur.size} units`], ['price ceiling', `${cur.ceiling} pts`], ['cost (3/unit)', `${cur.cost} pts`],
    ['winner', cur.winnerBotId ? botById(cur.winnerBotId).name : 'nobody']];
  rows.forEach(([k, v], i) => {
    const y = 348 + i * 34;
    ctx.fillStyle = C.mut; ctx.font = F(15); ctx.fillText(k, 452, y);
    ctx.fillStyle = C.ink; ctx.font = F(17, 750);
    ctx.fillText(v, 828 - ctx.measureText(v).width, y);
    ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(452, y + 10); ctx.lineTo(828, y + 10); ctx.stroke();
  });
  ctx.fillStyle = C.dark; ctx.beginPath(); ctx.roundRect(452, 482, 376, 42, 10); ctx.fill();
  ctx.fillStyle = C.gold; ctx.font = F(13.5, 700);
  wrap(ctx, `Why: ${cur.why}`, 464, 499, 352, 16, 2);

  entries.forEach((e, i) => {
    const cx = 28 + (i % 30) * 41, cy = 552 + Math.floor(i / 30) * 42;
    const done = i < pos;
    ctx.fillStyle = done ? (e.winnerBotId ? botById(e.winnerBotId).color : '#3a4a78') : C.dark;
    ctx.strokeStyle = i === pos - 1 ? '#ffffff' : C.line;
    ctx.beginPath();
    if (e.leg) ctx.arc(cx + 15, cy + 15, 15, 0, Math.PI * 2); else ctx.roundRect(cx, cy, 30, 30, 8);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = done ? C.dark : C.mut; ctx.font = F(12, 700); ctx.textAlign = 'center';
    ctx.fillText(String(e.index + 1), cx + 15, cy + 19); ctx.textAlign = 'left';
  });
  ctx.fillStyle = C.mut; ctx.font = F(13.5);
  ctx.fillText('Squares = leg 1 · circles = leg 2 (seats swapped) · colour = order winner · click any cell to jump', 28, 662);
  ctx.fillText(`Final: ${log.result} ${log.totals['taktik-v2']} : ${log.totals.wall} · same seed + same bots = identical log`, 28, 688);
  writeFileSync(join(outDir, name), cv.toBuffer('image/png'));
  console.log(name, log.hash);
}

function boardShot() {
  const { rows, duels } = roundRobin(BOTS);
  const cv = createCanvas(W, H), ctx = cv.getContext('2d');
  base(ctx, 'Leaderboard');
  card(ctx, 28, 96, W - 56, 52);
  ctx.fillStyle = C.ink; ctx.font = F(16, 700);
  ctx.fillText(`Round-robin league — every pair, both seat orders, seeds 11 · 22 · 33 · ${duels} duels · 3 pts win / 1 draw`, 48, 129);
  const cols = [70, 560, 640, 710, 780, 900, 1060];
  ctx.fillStyle = C.mut; ctx.font = F(13, 700);
  ['#  BOT', 'PLAYED', 'W', 'D', 'L', 'LEAGUE PTS', 'AVG SCORE'].forEach((h, i) => ctx.fillText(h, cols[i], 186));
  rows.forEach((r, i) => {
    const y = 196 + i * 72, bot = botById(r.botId);
    card(ctx, 28, y, W - 56, 62, i === 0 ? C.gold : null);
    ctx.fillStyle = bot.color; ctx.beginPath(); ctx.arc(88, y + 31, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.ink; ctx.font = F(20, 800);
    ctx.fillText(`${i === 0 ? '🏆 ' : ''}${i + 1}. ${displayName(bot)}`, 108, y + 30);
    ctx.fillStyle = C.mut; ctx.font = F(13); ctx.fillText(bot.blurb.length > 54 ? bot.blurb.slice(0, 53) + '…' : bot.blurb, 108, y + 50);
    ctx.fillStyle = C.ink; ctx.font = F(19, 700);
    [r.played, r.wins, r.draws, r.losses, r.points, r.avgScore].forEach((v, j) =>
      ctx.fillText(String(v), cols[j + 1] + 8, y + 40));
  });
  ctx.fillStyle = C.mut; ctx.font = F(14);
  ctx.fillText('Each duel: 30 orders played twice with seats swapped · head-to-head matrix in the app · re-run any time, results are deterministic', 28, 680);
  writeFileSync(join(outDir, '3-leaderboard.png'), cv.toBuffer('image/png'));
  console.log('3-leaderboard.png');
}

function compareShot() {
  const cmp = compareVersions(botById('taktik-v1'), botById('taktik-v2'),
    [botById('sprint'), botById('marge'), botById('zufall-fix')], [101, 202, 303]);
  const cv = createCanvas(W, H), ctx = cv.getContext('2d');
  base(ctx, 'Version compare');
  card(ctx, 28, 96, W - 56, 52);
  ctx.fillStyle = C.ink; ctx.font = F(16, 700);
  ctx.fillText('Version X: Taktik v1.0    Version Y: Taktik v2.0    Opponents: Sprint · Marge · Zufall-fix    Seeds: 101,202,303', 48, 129);
  ctx.fillStyle = '#173a2e'; ctx.strokeStyle = C.good;
  ctx.beginPath(); ctx.roundRect(28, 162, W - 56, 56, 14); ctx.fill(); ctx.stroke();
  ctx.fillStyle = C.ink; ctx.font = F(19, 800); ctx.textAlign = 'center';
  ctx.fillText(`Taktik v2.0 vs v1.0 on identical tasks: ${cmp.totalY} vs ${cmp.totalX} pts (${cmp.diff >= 0 ? '+' : ''}${cmp.diff}) · duel wins ${cmp.winsY} vs ${cmp.winsX} · ${cmp.changedOrders.length} orders changed`, W / 2, 198);
  ctx.textAlign = 'left';
  card(ctx, 28, 234, 700, 330);
  ctx.fillStyle = C.ink; ctx.font = F(16, 800); ctx.fillText('Same opponents, same seeds — only the version differs', 52, 266);
  const max = Math.max(...cmp.matchups.map((m) => Math.max(m.scoreX, m.scoreY)));
  cmp.matchups.forEach((m, i) => {
    const y = 286 + i * 30;
    ctx.fillStyle = C.mut; ctx.font = F(13.5);
    ctx.fillText(`${m.opponent} · ${m.seed}`, 52, y + 12);
    ctx.fillStyle = C.dark; ctx.fillRect(210, y, 380, 11); ctx.fillRect(210, y + 13, 380, 11);
    ctx.fillStyle = botById('taktik-v1').color; ctx.fillRect(210, y, 380 * m.scoreX / max, 11);
    ctx.fillStyle = botById('taktik-v2').color; ctx.fillRect(210, y + 13, 380 * m.scoreY / max, 11);
    ctx.fillStyle = C.ink; ctx.font = F(13.5, 700);
    ctx.fillText(`X ${m.scoreX}  Y ${m.scoreY}  (${m.diff >= 0 ? '+' : ''}${m.diff})`, 604, y + 20);
  });
  card(ctx, 748, 234, 504, 330);
  ctx.fillStyle = C.ink; ctx.font = F(16, 800); ctx.fillText('Orders where the result changed', 772, 266);
  ctx.fillStyle = C.mut; ctx.font = F(13);
  cmp.changedOrders.slice(0, 11).forEach((c, i) => {
    ctx.fillText(`${c.opponent} s${c.seed} · ${c.leg}.${c.index} · size ${c.size} ceil ${c.ceiling} · bid ${c.bidX ?? 'pass'}→${c.bidY ?? 'pass'} · ${c.outcomeX} → ${c.outcomeY}`, 772, 296 + i * 24);
  });
  ctx.fillStyle = C.mut; ctx.font = F(14);
  ctx.fillText('Full changed-order list + per-matchup table in the app · export any duel log as JSON from the Developer screen', 28, 612);
  ctx.fillText('Deterministic engine: re-running the same seeds always reproduces these numbers and hashes', 28, 640);
  writeFileSync(join(outDir, '4-compare.png'), cv.toBuffer('image/png'));
  console.log('4-compare.png', cmp.totalX, cmp.totalY);
}

duelShot('1-arena.png', 'Arena', 17, 'Bot A: Taktik v2.0    vs    Bot B: Wall v1.0    Seed: arena-42    [New duel]   ⏮  ▶ Play  ⏭   Speed: normal');
duelShot('2-replay.png', 'Replay', 38, 'Replay from seed: arena-42    [Open replay]  [Verify determinism ✓]    ⏮ Prev order  ──●──────  Next order ⏭');
boardShot();
compareShot();
