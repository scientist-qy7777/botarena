// BotArena UI — five screens over the pure engine in engine.js.
// Arena (live duel, play/pause/step), Replay (seed + hash, why each order was
// won/lost), Leaderboard (round-robin), Version compare, Developer (bot
// interface + JSON export/import). ?shot=arena|replay|leaderboard|compare
// presets a screen for screenshots; everything shown is real engine output.

import { runDuel, roundRobin, compareVersions, flatEntries, validateLog, START_CAPACITY } from './engine.js';
import { BOTS, botById, displayName } from './bots.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const bots = [...BOTS];
const findBot = (id) => bots.find((b) => b.id === id) || botById(id);
const FACES = { sprint: '🏃', marge: '💰', 'taktik-v1': '♟️', 'taktik-v2': '🧠', 'zufall-fix': '🎲', wall: '🧱' };
const face = (bot) => FACES[bot.id] || '🤖';

function fillSelect(el, selectedId) {
  el.innerHTML = bots.map((b) => `<option value="${b.id}">${esc(displayName(b))}</option>`).join('');
  if (selectedId) el.value = selectedId;
}
function fillAllSelects() {
  fillSelect($('arena-a'), 'taktik-v2'); fillSelect($('arena-b'), 'wall');
  fillSelect($('replay-a'), 'taktik-v2'); fillSelect($('replay-b'), 'wall');
  fillSelect($('cmp-x'), 'taktik-v1'); fillSelect($('cmp-y'), 'taktik-v2');
  fillSelect($('cmp-o1'), 'sprint'); fillSelect($('cmp-o2'), 'marge'); fillSelect($('cmp-o3'), 'zufall-fix');
}

// ---------- shared duel stage rendering ----------
function stageHTML(log, pos, mode) {
  const entries = flatEntries(log);
  const [botA, botB] = log.bots.map((b) => findBot(b.id));
  const shown = entries.slice(0, pos);
  const cur = pos > 0 ? entries[pos - 1] : null;
  // Running totals per bot after `pos` orders (both legs).
  const totals = { [botA.id]: 0, [botB.id]: 0 };
  const caps = { [botA.id]: START_CAPACITY, [botB.id]: START_CAPACITY };
  const wonCount = { [botA.id]: 0, [botB.id]: 0 };
  for (const e of shown) {
    if (e.winnerBotId) { totals[e.winnerBotId] += e.profit; wonCount[e.winnerBotId]++; }
  }
  if (cur) {
    const leg = log.legs[cur.leg];
    leg.seats.forEach((s, seat) => { caps[s.botId] = cur.capacityAfter[seat]; });
  }
  const legNo = cur ? cur.leg + 1 : 1;
  const orderNo = cur ? cur.index + 1 : 0;
  const bidFor = (bot) => cur ? cur.bids.find((b) => b.botId === bot.id) : null;
  const botCard = (bot) => {
    const bid = bidFor(bot);
    const isWinner = cur && cur.winnerBotId === bot.id;
    const seat = cur ? bid.seat : (bot.id === botA.id ? 0 : 1);
    return `<div class="card botcard" style="--c:${bot.color || '#888'}">
      <div class="avatar">${face(bot)}</div><h3>${esc(displayName(bot))}</h3>
      <div class="blurb">${esc(bot.blurb || 'Custom bot')}</div>
      <div class="score">${totals[bot.id]} <small>pts · ${wonCount[bot.id]} orders won · seat ${seat}</small></div>
      <div class="capbar"><i style="width:${(caps[bot.id] / START_CAPACITY) * 100}%"></i></div>
      <div class="meta">capacity left <b>${caps[bot.id]}</b> / ${START_CAPACITY} (this leg)</div>
      <div class="bidbox ${isWinner ? 'win' : ''}">
        <div class="tag">${cur ? `sealed bid · leg ${legNo} order ${orderNo}` : 'sealed bid'}</div>
        <div class="bid">${!cur ? '—' : bid.bid === null ? 'PASS' : bid.bid}</div>
        <div class="tag ${isWinner ? 'good' : bid && !bid.valid && bid.bid !== null ? 'bad' : ''}">${
          !cur ? 'press play or step' : isWinner ? `★ wins · +${cur.profit} pts` : bid.valid ? 'valid, but outbid' : esc(bid.reason)}</div>
      </div></div>`;
  };
  const orderCard = cur ? `<div class="card ordercard">
      <h3>Leg ${legNo} · Order ${orderNo} / 30</h3>
      <div class="units">${'▦'.repeat(cur.size)}${'▢'.repeat(5 - cur.size)}</div>
      <div class="kv"><span>size</span><b>${cur.size} units</b></div>
      <div class="kv"><span>price ceiling</span><b>${cur.ceiling} pts</b></div>
      <div class="kv"><span>cost (3/unit)</span><b>${cur.cost} pts</b></div>
      <div class="kv"><span>winner</span><b>${cur.winnerBotId ? esc(findBot(cur.winnerBotId).name) : 'nobody'}</b></div>
      <div class="why"><b>Why:</b> ${esc(cur.why)}</div></div>`
    : `<div class="card ordercard"><h3>Ready</h3><div class="units">▦▦▦</div>
       <p class="meta">30 orders, then the same 30 again with seats swapped.<br>Lowest valid bid wins; ties go to seat 0.</p></div>`;
  const strip = entries.map((e, i) => {
    const done = i < pos;
    const col = e.winnerBotId ? (findBot(e.winnerBotId).color || '#888') : '#3a4a78';
    return `<button class="cell ${e.leg ? 'leg2' : ''} ${done ? 'done' : ''} ${i === pos - 1 ? 'cur' : ''}"
      data-pos="${i + 1}" title="leg ${e.leg + 1} order ${e.index + 1}: size ${e.size}, ceiling ${e.ceiling}"
      style="${done ? `background:${col}` : ''}">${e.index + 1}</button>`;
  }).join('');
  const rows = shown.map((e, i) => `<tr class="${i === pos - 1 ? 'cur' : ''}">
    <td>${e.leg + 1}.${e.index + 1}</td><td>${e.size}</td><td>${e.ceiling}</td><td>${e.cost}</td>
    ${log.bots.map((b) => { const bid = e.bids.find((x) => x.botId === b.id);
      return `<td>${bid.bid === null ? 'pass' : bid.bid}${bid.valid ? '' : ' ✗'}</td>`; }).join('')}
    <td>${e.winnerBotId ? esc(findBot(e.winnerBotId).name) : '—'}</td><td>${e.profit ? '+' + e.profit : '0'}</td>
    <td>${e.capacityAfter.join(' / ')}</td><td>${e.scoreAfter.join(' / ')}</td></tr>`).join('');
  const finished = pos >= entries.length;
  return `<div class="stage-head">
      <span class="big">${esc(displayName(botA))} <span class="vs">vs</span> ${esc(displayName(botB))}</span>
      <span class="pill">seed <b>${esc(log.seed)}</b></span>
      <span class="pill">log hash <b>${esc(log.hash || '—')}</b></span>
      <span class="pill">order <b>${pos} / 60</b> · leg ${legNo} of 2 (seats ${legNo === 1 ? 'as drawn' : 'swapped'})</span>
    </div>
    <progress value="${pos}" max="60"></progress>
    <div class="duel" style="margin-top:12px">${botCard(botA)}${orderCard}${botCard(botB)}</div>
    ${finished ? `<div class="banner">🏁 ${esc(log.result)} — final ${totals[botA.id]} : ${totals[botB.id]} pts · seed ${esc(log.seed)} · hash ${esc(log.hash || '')}</div>` : ''}
    <div class="strip" data-mode="${mode}">${strip}</div>
    <div class="meta">Squares = leg 1, circles = leg 2 (seats swapped). Colour = order winner. Click any cell to jump.</div>
    <div class="scroll" style="margin-top:10px"><table><thead><tr>
      <th>leg.order</th><th>size</th><th>ceiling</th><th>cost</th><th>${esc(botA.name)} bid</th><th>${esc(botB.name)} bid</th>
      <th>winner</th><th>profit</th><th>capacity L/R seat</th><th>leg score</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="10" style="text-align:center" class="meta">No orders played yet.</td></tr>'}</tbody></table></div>`;
}

// ---------- Arena ----------
const arena = { log: null, pos: 0, timer: null };
function arenaNew(keepPos = 0) {
  arena.log = runDuel(findBot($('arena-a').value), findBot($('arena-b').value), $('arena-seed').value.trim() || 'arena-42');
  arena.pos = keepPos;
  arenaRender();
}
function arenaRender() {
  $('arena-stage').innerHTML = stageHTML(arena.log, arena.pos, 'arena');
  $('arena-meta').innerHTML = `seed <b>${esc(arena.log.seed)}</b> · hash <b>${arena.log.hash}</b>`;
  $('arena-play').textContent = arena.timer ? '⏸ Pause' : arena.pos >= 60 ? '↺ Replay duel' : '▶ Play';
  document.querySelectorAll('#arena-stage .cell').forEach((c) =>
    c.addEventListener('click', () => { arenaStop(); arena.pos = +c.dataset.pos; arenaRender(); }));
}
function arenaStop() { if (arena.timer) { clearInterval(arena.timer); arena.timer = null; } }
$('arena-new').addEventListener('click', () => { arenaStop(); arenaNew(0); });
$('arena-step').addEventListener('click', () => { arenaStop(); arena.pos = Math.min(60, arena.pos + 1); arenaRender(); });
$('arena-back').addEventListener('click', () => { arenaStop(); arena.pos = Math.max(0, arena.pos - 1); arenaRender(); });
$('arena-play').addEventListener('click', () => {
  if (arena.timer) { arenaStop(); arenaRender(); return; }
  if (arena.pos >= 60) arena.pos = 0;
  arena.timer = setInterval(() => {
    arena.pos++;
    if (arena.pos >= 60) arenaStop();
    arenaRender();
  }, +$('arena-speed').value);
  arenaRender();
});

// ---------- Replay ----------
const replay = { log: null, pos: 0 };
function replayLoad(log, pos = 0) {
  replay.log = log; replay.pos = pos;
  $('replay-slider').value = pos;
  replayRender();
}
function replayRender() {
  $('replay-stage').innerHTML = stageHTML(replay.log, replay.pos, 'replay');
  $('replay-meta').innerHTML = `seed <b>${esc(replay.log.seed)}</b> · hash <b>${replay.log.hash || '—'}</b> · ${esc(replay.log.result)}`;
  $('replay-pos').textContent = `order ${replay.pos} / 60`;
  document.querySelectorAll('#replay-stage .cell').forEach((c) =>
    c.addEventListener('click', () => { replay.pos = +c.dataset.pos; $('replay-slider').value = replay.pos; replayRender(); }));
}
$('replay-load').addEventListener('click', () =>
  replayLoad(runDuel(findBot($('replay-a').value), findBot($('replay-b').value), $('replay-seed').value.trim() || 'arena-42'), 0));
$('replay-slider').addEventListener('input', (e) => { replay.pos = +e.target.value; replayRender(); });
$('replay-step').addEventListener('click', () => { replay.pos = Math.min(60, replay.pos + 1); $('replay-slider').value = replay.pos; replayRender(); });
$('replay-back').addEventListener('click', () => { replay.pos = Math.max(0, replay.pos - 1); $('replay-slider').value = replay.pos; replayRender(); });
$('replay-verify').addEventListener('click', () => {
  const again = runDuel(findBot(replay.log.bots[0].id), findBot(replay.log.bots[1].id), replay.log.seed);
  const same = JSON.stringify(again) === JSON.stringify(replay.log);
  $('replay-meta').innerHTML = same
    ? `✓ deterministic — re-running seed <b>${esc(replay.log.seed)}</b> reproduced hash <b>${again.hash}</b> byte-for-byte`
    : `⚠ re-run hash ${again.hash} differs (imported/custom-bot log)`;
});

// ---------- Leaderboard ----------
function renderBoard() {
  const { rows, matrix, duels } = roundRobin(bots);
  const head = rows.map((r) => `<th>${esc(findBot(r.botId).name)} v${findBot(r.botId).version}</th>`).join('');
  const matrixRows = rows.map((r) => `<tr><td><span class="dot" style="background:${findBot(r.botId).color}"></span>${esc(displayName(findBot(r.botId)))}</td>${
    rows.map((c) => {
      if (c.botId === r.botId) return '<td>·</td>';
      const m = matrix[`${r.botId}>${c.botId}`];
      return `<td>${m.wins}W ${m.draws}D ${m.losses}L</td>`;
    }).join('')}</tr>`).join('');
  $('board-stage').innerHTML = `
    <table><thead><tr><th># bot</th><th>played</th><th>W</th><th>D</th><th>L</th><th>league pts</th><th>avg score / duel</th><th>total pts</th></tr></thead>
    <tbody>${rows.map((r, i) => `<tr><td>${i === 0 ? '🏆 ' : ''}<span class="dot" style="background:${findBot(r.botId).color}"></span><b>${esc(displayName(findBot(r.botId)))}</b>
      <div class="meta">${esc(findBot(r.botId).blurb || '')}</div></td>
      <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td><b>${r.points}</b></td><td>${r.avgScore}</td><td>${r.totalScore}</td></tr>`).join('')}</tbody></table>
    <p class="meta">${duels} duels total · every ordered pair on seeds 11, 22, 33 · each duel already plays both seat orders internally.</p>
    <h3>Head-to-head (row bot, as leg-1 seat 0)</h3>
    <table><thead><tr><th></th>${head}</tr></thead><tbody>${matrixRows}</tbody></table>`;
}
$('board-run').addEventListener('click', renderBoard);

// ---------- Version comparison ----------
function renderCompare() {
  const botX = findBot($('cmp-x').value), botY = findBot($('cmp-y').value);
  const opps = [$('cmp-o1'), $('cmp-o2'), $('cmp-o3')].map((el) => findBot(el.value));
  const seeds = $('cmp-seeds').value.split(',').map((s) => s.trim()).filter(Boolean);
  const cmp = compareVersions(botX, botY, opps, seeds.length ? seeds : [101, 202, 303]);
  const maxAbs = Math.max(10, ...cmp.matchups.map((m) => Math.max(m.scoreX, m.scoreY)));
  const bars = cmp.matchups.map((m) => `
    <div class="bar-row"><span>${esc(m.opponent)} · seed ${esc(m.seed)}</span>
      <span class="bar-track"><i style="--c:${botX.color};width:${(m.scoreX / maxAbs) * 100}%"></i></span><span>X ${m.scoreX} pts</span></div>
    <div class="bar-row"><span></span>
      <span class="bar-track"><i style="--c:${botY.color};width:${(m.scoreY / maxAbs) * 100}%"></i></span>
      <span>Y ${m.scoreY} pts <b class="${m.diff >= 0 ? 'pos' : 'neg'}">(${m.diff >= 0 ? '+' : ''}${m.diff})</b></span></div>`).join('');
  const changed = cmp.changedOrders.slice(0, 40).map((c) => `<tr>
    <td>${esc(c.opponent)}</td><td>${esc(c.seed)}</td><td>${c.leg}.${c.index}</td><td>${c.size}</td><td>${c.ceiling}</td>
    <td>${c.bidX ?? 'pass'} → ${c.bidY ?? 'pass'}</td><td>${esc(c.outcomeX)} → <b>${esc(c.outcomeY)}</b></td></tr>`).join('');
  $('cmp-stage').innerHTML = `
    <div class="banner">${esc(displayName(botY))} vs ${esc(displayName(botX))} on identical tasks:
      total ${cmp.totalY} vs ${cmp.totalX} pts (<span class="${cmp.diff >= 0 ? 'pos' : 'neg'}">${cmp.diff >= 0 ? '+' : ''}${cmp.diff}</span>) ·
      duel wins ${cmp.winsY} vs ${cmp.winsX} · ${cmp.changedOrders.length} orders changed</div>
    <div class="card pad"><h3 style="margin-top:0">Same three opponents, same seeds — only the version differs</h3>
      <div class="bars">${bars}</div>
      <table><thead><tr><th>opponent</th><th>seed</th><th>X score</th><th>Y score</th><th>diff (Y−X)</th><th>opp vs X</th><th>opp vs Y</th></tr></thead>
      <tbody>${cmp.matchups.map((m) => `<tr><td>${esc(m.opponent)}</td><td>${esc(m.seed)}</td><td>${m.scoreX}</td><td>${m.scoreY}</td>
        <td class="${m.diff >= 0 ? 'pos' : 'neg'}">${m.diff >= 0 ? '+' : ''}${m.diff}</td><td>${m.oppScoreX}</td><td>${m.oppScoreY}</td></tr>`).join('')}</tbody></table></div>
    <h3>Orders where the result changed (${cmp.changedOrders.length}${cmp.changedOrders.length > 40 ? ', first 40 shown' : ''})</h3>
    <div class="scroll"><table><thead><tr><th>opponent</th><th>seed</th><th>leg.order</th><th>size</th><th>ceiling</th><th>bid X → Y</th><th>outcome X → Y</th></tr></thead>
    <tbody>${changed || '<tr><td colspan="7">No order changed — the versions bid identically here.</td></tr>'}</tbody></table></div>`;
}
$('cmp-run').addEventListener('click', renderCompare);

// ---------- Developer: custom bot + JSON ----------
$('custom-add').addEventListener('click', () => {
  try {
    const fn = new Function(`return (${$('custom-code').value})`)();
    if (typeof fn !== 'function') throw new Error('paste a function: state => bid | null');
    const name = $('custom-name').value.trim() || 'MyBot';
    const bot = { id: `custom-${bots.length}`, name, version: 'custom', color: '#f72585', blurb: 'Custom bot registered in this session.', bid: fn };
    const probe = bot.bid({ seed: 'probe', leg: 0, seat: 0, orderIndex: 0, ordersLeft: 30, size: 2, ceiling: 18, cost: 6, capacityLeft: 24, ownScore: 0, history: [] });
    bots.push(bot); fillAllSelects(); renderBoard();
    $('custom-msg').textContent = `✓ ${name} registered (probe bid: ${probe ?? 'pass'}). Pick it in Arena / Compare.`;
  } catch (err) { $('custom-msg').textContent = `⚠ ${err.message}`; }
});
$('log-export').addEventListener('click', () => {
  $('log-json').value = JSON.stringify(arena.log, null, 2);
  $('log-msg').textContent = `Exported ${arena.log.bots.map((b) => b.name).join(' vs ')} · seed ${arena.log.seed} · hash ${arena.log.hash}`;
});
$('log-download').addEventListener('click', () => {
  if (!$('log-json').value) $('log-export').click();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([$('log-json').value], { type: 'application/json' }));
  a.download = `botarena-duel-${arena.log.seed}-${arena.log.hash}.json`;
  a.click(); URL.revokeObjectURL(a.href);
});
$('log-import').addEventListener('click', () => {
  try {
    const log = JSON.parse($('log-json').value);
    const { ok, errors } = validateLog(log);
    if (!ok) { $('log-msg').textContent = `⚠ invalid log: ${errors.join('; ')}`; return; }
    $('log-msg').textContent = `✓ log valid, hash verified (${log.hash}). Opening in Replay…`;
    replayLoad(log, 0); showTab('replay');
  } catch (err) { $('log-msg').textContent = `⚠ not JSON: ${err.message}`; }
});

// ---------- tabs + boot / screenshot presets ----------
function showTab(name) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('on', s.id === `tab-${name}`));
}
$('tabs').addEventListener('click', (e) => { if (e.target.dataset.tab) showTab(e.target.dataset.tab); });

fillAllSelects();
arenaNew(0);
replayLoad(runDuel(findBot('taktik-v2'), findBot('wall'), 'arena-42'), 0);
renderBoard();
renderCompare();

const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'arena') { arena.pos = 17; arenaRender(); }
else if (shot === 'replay') { showTab('replay'); replay.pos = 38; $('replay-slider').value = 38; replayRender(); }
else if (shot === 'leaderboard') showTab('leaderboard');
else if (shot === 'compare') showTab('compare');
else if (shot === 'developer') showTab('developer');
