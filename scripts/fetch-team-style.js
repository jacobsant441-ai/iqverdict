// Team attack / defence profile for every football club in the Premier League, La Liga and Champions League, from ESPN match summaries.
// Per game this season: shots, shots on target, blocked, corners, crosses, long balls, passes, possession, and the same against (what the club allows),
// plus goalkeeper saves, tackles, interceptions, clearances and a plain-language attack / defence style.
// ESPN has no key passes, big chances, xG or pitch-zone data, so "chances created" is shown as shots and shots on target.
// Usage: node scripts/fetch-team-style.js     Writes public/data/tstyle.json (one row per club) and tmatch.json (per-match cache).
const fs = require('fs');
const path = require('path');
const DATA = path.join(__dirname, '..', 'public', 'data');
const SB = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
const SUM = 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=';
const SOC_CODE = { BHA: 'BRI', CHE: 'CFC', LIV: 'LFC', MNC: 'MCI', MAN: 'MUN', CEL: 'RCC', RAY: 'RVC', BET: 'RBB', VAL: 'VCF' };
const LEAGUES = [['eng.1', 'Premier League'], ['esp.1', 'La Liga'], ['uefa.champions', 'Champions League']];
const KEYS = ['totalShots', 'shotsOnTarget', 'blockedShots', 'wonCorners', 'totalCrosses', 'accurateCrosses', 'totalLongBalls', 'totalPasses', 'accuratePasses', 'possessionPct', 'foulsCommitted', 'offsides', 'saves', 'totalTackles', 'interceptions', 'totalClearance'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': 'IQVerdict/1.0' } }); if (r.status === 404) return null; if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } catch (e) { if (i === tries - 1) return null; await sleep(600 * 2 ** i); }
  }
}
async function pool(items, n, fn) { let k = 0; await Promise.all(Array.from({ length: n }, async () => { while (k < items.length) { const i = k++; await fn(items[i]); } })); }
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch (e) { return d; } };
const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

(async () => {
  const cache = read('tmatch.json', {});
  const now = new Date(), start = new Date(now.getFullYear() - (now.getMonth() < 6 ? 1 : 0), 6, 20); // season starts ~20 July
  const todo = [], seen = new Set();
  // ESPN's soccer scoreboard only answers one day at a time. Re-read from 3 days before the newest saved match, or from the season start.
  const dates = Object.values(cache).map((m) => m.date).sort(); const from = dates.length ? new Date(Math.max(start, new Date(dates[dates.length - 1]).getTime() - 3 * 86400000)) : start;
  const days = []; for (let d = new Date(from); d <= now; d = new Date(d.getTime() + 86400000)) days.push(ymd(d));
  const jobs = days.flatMap((d) => LEAGUES.map(([slug, comp]) => ({ d, slug, comp })));
  await pool(jobs, 6, async ({ d, slug, comp }) => {
    const j = await getJson(`${SB}${slug}/scoreboard?dates=${d}`);
    for (const e of (j && j.events) || []) { const c = e.competitions && e.competitions[0]; if (c && c.status && c.status.type && c.status.type.completed && !cache[e.id] && !seen.has(e.id)) { seen.add(e.id); todo.push({ id: e.id, comp, date: e.date }); } }
  });
  console.log(`team style: ${todo.length} new matches to read`);
  await pool(todo, 4, async (m) => {
    const s = await getJson(SUM + m.id); if (!s || !s.boxscore || !s.boxscore.teams || s.boxscore.teams.length < 2) return;
    const hdr = ((s.header && s.header.competitions && s.header.competitions[0]) || {}).competitors || [];
    const side = s.boxscore.teams.map((t) => { const st = Object.fromEntries((t.statistics || []).map((q) => [q.name, num(q.displayValue)])); const h = hdr.find((x) => x.team && x.team.id === t.team.id); const ab = t.team.abbreviation; return { code: SOC_CODE[ab] || ab, name: t.team.displayName, goals: h ? num(h.score) : 0, st: Object.fromEntries(KEYS.map((k) => [k, st[k] || 0])) }; });
    cache[m.id] = { date: m.date, comp: m.comp, t: side };
  });
  fs.writeFileSync(path.join(DATA, 'tmatch.json'), JSON.stringify(cache));

  // aggregate per club (latest 12 matches, any of the three competitions)
  const by = {};
  Object.values(cache).sort((a, b) => (a.date < b.date ? 1 : -1)).forEach((m) => {
    m.t.forEach((me, i) => { const op = m.t[1 - i]; const r = (by[me.code] = by[me.code] || { code: me.code, name: me.name, g: [] }); if (r.g.length < 12) r.g.push({ me, op, comp: m.comp }); });
  });
  const avg = (r, f) => { const v = r.g.map(f); return v.reduce((a, b) => a + b, 0) / (v.length || 1); };
  const r1 = (x) => Math.round(x * 10) / 10, r0 = Math.round;
  const rows = Object.values(by).filter((r) => r.g.length >= 3).map((r) => {
    const f = (k) => avg(r, (x) => x.me.st[k]), a = (k) => avg(r, (x) => x.op.st[k]);
    const passes = f('totalPasses'), long = f('totalLongBalls');
    return { code: r.code, name: r.name, n: r.g.length, comps: [...new Set(r.g.map((x) => x.comp))].join(', '),
      gf: r1(avg(r, (x) => x.me.goals)), ga: r1(avg(r, (x) => x.op.goals)),
      shots: r1(f('totalShots')), sot: r1(f('shotsOnTarget')), blk: r1(f('blockedShots')), corners: r1(f('wonCorners')), cross: r1(f('totalCrosses')),
      poss: r0(f('possessionPct')), passes: r0(passes), passPct: r0((100 * f('accuratePasses')) / (passes || 1)), longPct: r0((100 * long) / (passes || 1)),
      shots_a: r1(a('totalShots')), sot_a: r1(a('shotsOnTarget')), corners_a: r1(a('wonCorners')), cross_a: r1(a('totalCrosses')), poss_a: r0(a('possessionPct')),
      saves: r1(f('saves')), savePct: r0((100 * f('saves')) / (a('shotsOnTarget') || 1)), tackles: r1(f('totalTackles')), ints: r1(f('interceptions')), clears: r1(f('totalClearance')), fouls: r1(f('foulsCommitted')) };
  });
  // league averages decide the style words
  const m = (k) => rows.reduce((t, x) => t + x[k], 0) / (rows.length || 1);
  const AV = { passes: m('passes'), longPct: m('longPct'), cross: m('cross'), tackles: m('tackles'), ints: m('ints'), clears: m('clears'), shots_a: m('shots_a'), gf: m('gf') };
  rows.forEach((x) => {
    const bits = [];
    if (x.poss >= 56 && x.passes >= AV.passes) bits.push('Patient, possession-based: keeps the ball and builds slowly');
    else if (x.poss <= 46 && x.gf >= AV.gf) bits.push('Counter-attacking: sits off the ball and hits quickly when it wins it');
    else if (x.longPct >= AV.longPct * 1.2) bits.push('Direct: plays long balls and goes forward early');
    else bits.push('Balanced: mixes build-up with direct play');
    if (x.cross >= AV.cross * 1.2) bits.push('plays wide a lot (crosses)');
    x.att = bits.join(', ');
    const d = [];
    if (x.poss <= 45 && x.clears >= AV.clears) d.push('Low block: defends deep and clears its lines');
    else if (x.tackles + x.ints >= AV.tackles + AV.ints) d.push('Active: wins the ball back with tackles and interceptions');
    else d.push('Mid block: holds shape and lets the opponent come');
    if (x.shots_a >= AV.shots_a * 1.15) d.push('gives up plenty of shots'); else if (x.shots_a <= AV.shots_a * 0.85) d.push('keeps shots against low');
    x.def = d.join(', ');
    x.tempo = x.passes >= AV.passes * 1.1 && x.longPct < AV.longPct ? 'Slow and patient' : x.longPct >= AV.longPct * 1.2 ? 'Fast and direct' : 'Medium';
  });
  fs.writeFileSync(path.join(DATA, 'tstyle.json'), JSON.stringify(rows));
  const man = read('manifest.json', {}); man.tstyle = { title: 'Football team style', description: 'Per-game shots, shots on target, possession, passing, saves and a style read for each football club (ESPN match stats).', updated: { at: new Date().toISOString(), by: 'Claude' } };
  fs.writeFileSync(path.join(DATA, 'manifest.json'), JSON.stringify(man));
  console.log(`team style: ${rows.length} clubs from ${Object.keys(cache).length} matches`);
})().catch((e) => { console.error(e); process.exit(1); });
