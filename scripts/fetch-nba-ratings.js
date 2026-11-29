// NBA offensive and defensive ratings per 100 possessions for every team, from ESPN's full-season team totals.
// possessions = FGA + 0.44 x FTA - offensive rebounds + turnovers (per game);  ORtg = points / possessions x 100;
// DRtg = points allowed / the team's own possessions x 100 (ESPN gives no opponent box totals, so the two sides' possessions are taken as equal).
// Writes public/data/nbarate.json (one row per team) and rewrites off_rank / def_rank on every row of teams.json so the game pages show these ranks.
// Usage: node scripts/fetch-nba-ratings.js    (runs in the cloud results job)
const fs = require('fs');
const path = require('path');
const DATA = path.join(__dirname, '..', 'public', 'data');
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/';
const CODE = { GS: 'GSW', NO: 'NOP', NY: 'NYK', SA: 'SAS', UTAH: 'UTA', WSH: 'WAS' };
const code = (a) => CODE[a] || a;
async function getJson(url) { for (let i = 0; i < 3; i++) { try { const r = await fetch(url, { headers: { 'User-Agent': 'IQVerdict/1.0' } }); if (r.ok) return await r.json(); } catch (e) { /* retry */ } await new Promise((res) => setTimeout(res, 1000 * (i + 1))); } return null; }

(async () => {
  const st = await getJson('https://site.api.espn.com/apis/v2/sports/basketball/nba/standings');
  const against = {};
  for (const g of (st && st.children) || []) for (const e of g.standings.entries) { const s = Object.fromEntries(e.stats.map((q) => [q.name, q.value])); against[code(e.team.abbreviation)] = s.avgPointsAgainst; }
  const rows = [];
  for (let id = 1; id <= 30; id++) {
    const d = await getJson(`${SITE}teams/${id}/statistics`); if (!d || !d.results) continue;
    const s = Object.fromEntries(d.results.stats.categories.flatMap((c) => c.stats.map((x) => [x.name, x.value])));
    const t = code(d.team.abbreviation), poss = s.avgFieldGoalsAttempted + 0.44 * s.avgFreeThrowsAttempted - s.avgOffensiveRebounds + s.avgTurnovers;
    if (!(poss > 0) || !against[t]) continue;
    rows.push({ team: t, gp: s.gamesPlayed, pace: Math.round(poss * 10) / 10, ortg: Math.round((s.avgPoints / poss) * 1000) / 10, drtg: Math.round((against[t] / poss) * 1000) / 10 });
  }
  // Last five games: real possessions for both sides from each game's team box score (regular season and playoffs, newest five completed games).
  const evs = {}, perTeam = {};
  for (let id = 1; id <= 30; id++) {
    const d = await getJson(`${SITE}teams/${id}/schedule`); if (!d || !d.events) continue;
    const ab = code(d.team && d.team.abbreviation); const done = d.events.filter((e) => e.competitions && e.competitions[0].status.type.completed).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5);
    perTeam[ab] = done.map((e) => e.id); done.forEach((e) => { evs[e.id] = null; });
  }
  const num = (v, i) => Number(String(v).split('-')[i]);
  await Promise.all(Array.from({ length: 4 }, async (_, w) => { const ids = Object.keys(evs); for (let i = w; i < ids.length; i += 4) {
    const j = await getJson(`${SITE}summary?event=${ids[i]}`); const T = j && j.boxscore && j.boxscore.teams; if (!T || T.length < 2) continue;
    const side = T.map((t) => { const q = Object.fromEntries(t.statistics.map((x) => [x.name, x.displayValue])); const h = ((j.header.competitions[0].competitors) || []).find((c) => c.team.id === t.team.id);
      return { ab: code(t.team.abbreviation), pts: Number(h && h.score), poss: num(q['fieldGoalsMade-fieldGoalsAttempted'], 1) + 0.44 * num(q['freeThrowsMade-freeThrowsAttempted'], 1) - Number(q.offensiveRebounds) + Number(q.turnovers) }; });
    if (side.every((x) => x.pts > 0 && x.poss > 0)) evs[ids[i]] = side; } }));
  rows.forEach((r) => { let pf = 0, pa = 0, po = 0, n = 0; (perTeam[r.team] || []).forEach((id) => { const e = evs[id]; if (!e) return; const me = e.find((x) => x.ab === r.team), op = e.find((x) => x !== me); if (!me || !op) return; pf += me.pts; pa += op.pts; po += (me.poss + op.poss) / 2; n++; });
    if (n >= 3) { r.n5 = n; r.ortg5 = Math.round((pf / po) * 1000) / 10; r.drtg5 = Math.round((pa / po) * 1000) / 10; } });
  const ok5 = rows.filter((r) => r.ortg5 != null);
  ok5.slice().sort((a, b) => b.ortg5 - a.ortg5).forEach((r, i) => { r.off5 = i + 1; }); ok5.slice().sort((a, b) => a.drtg5 - b.drtg5).forEach((r, i) => { r.def5 = i + 1; });
  if (rows.length < 28) { console.log('nba ratings: only ' + rows.length + ' teams found; files left as they were'); return; }
  rows.sort((a, b) => b.ortg - a.ortg).forEach((r, i) => { r.off_rank = i + 1; });
  rows.slice().sort((a, b) => a.drtg - b.drtg).forEach((r, i) => { r.def_rank = i + 1; });
  fs.writeFileSync(path.join(DATA, 'nbarate.json'), JSON.stringify(rows));
  const tp = path.join(DATA, 'teams.json'), teams = JSON.parse(fs.readFileSync(tp, 'utf8')), by = Object.fromEntries(rows.map((r) => [r.team, r]));
  teams.forEach((t) => { const r = by[t.team]; if (r) { t.off_rank = r.off_rank; t.def_rank = r.def_rank; t.ortg = r.ortg; t.drtg = r.drtg; t.off5 = r.off5; t.def5 = r.def5; t.ortg5 = r.ortg5; t.drtg5 = r.drtg5; } });
  fs.writeFileSync(tp, JSON.stringify(teams));
  const man = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8')); man.nbarate = { title: 'NBA ratings', description: 'Offensive and defensive rating per 100 possessions for each NBA team (ESPN season totals).', updated: { at: new Date().toISOString(), by: 'Claude' } };
  fs.writeFileSync(path.join(DATA, 'manifest.json'), JSON.stringify(man));
  console.log('nba ratings: ' + rows.length + ' teams. MIA off ' + (by.MIA && by.MIA.off_rank) + ' def ' + (by.MIA && by.MIA.def_rank));
})().catch((e) => { console.error(e); process.exit(1); });
