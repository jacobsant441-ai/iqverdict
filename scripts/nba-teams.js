// NBA team profiles for the Hub's Team comparison: per-game averages for offence (what a team does) and defence
// (what it allows), for the whole season and the last 5 games, each with its league rank (1 = best of 30).
// Built only from public/data/boxes.json (the team box scores fetch-boxes.js collects), so it needs no extra feed.
// Usage: node scripts/nba-teams.js   ->   writes public/data/nbateams.json: [{team, s:{...}, l5:{...}}]
const fs = require('fs');
const path = require('path');
const DATA = path.join(__dirname, '..', 'public', 'data');
const boxes = JSON.parse(fs.readFileSync(path.join(DATA, 'boxes.json'), 'utf8'));

const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const dkey = (d) => { const m = /(\d+)\s+([A-Z][a-z]{2})/.exec(d || ''); return m ? (MON[m[2]] >= 8 ? MON[m[2]] : MON[m[2]] + 12) * 100 + Number(m[1]) : 0; };
const ordered = boxes.map((b, i) => ({ b, i })).filter(({ b }) => b.status === 'Final' && b.away_team && b.home_team).sort((x, y) => dkey(x.b.date) - dkey(y.b.date) || x.i - y.i).map((x) => x.b);

const r1 = (v) => Math.round(v * 10) / 10;
const per = {}; // team -> games oldest first: {me, op, pts, opts}
ordered.forEach((b) => {
  [[b.away, b.away_team, b.home_team, b.away_pts, b.home_pts], [b.home, b.home_team, b.away_team, b.home_pts, b.away_pts]].forEach(([t, me, op, pts, opts]) => { (per[t] = per[t] || []).push({ me, op, pts: Number(pts), opts: Number(opts) }); });
});

// every stat: [key, label, getter over window sums, lowIsGood]. Sums are per window; "n" is games in the window.
const S = (l, k) => l.reduce((t, g) => t + (Number(g.me[k]) || 0), 0), O = (l, k) => l.reduce((t, g) => t + (Number(g.op[k]) || 0), 0);
const pct = (a, b) => (b ? (100 * a) / b : null);
const METRICS = [
  // offence
  ['pts', (l, n) => l.reduce((t, g) => t + g.pts, 0) / n, false],
  ['fg_pct', (l) => pct(S(l, 'fgm'), S(l, 'fga')), false], ['tp_pct', (l) => pct(S(l, 'tpm'), S(l, 'tpa')), false], ['tpm', (l, n) => S(l, 'tpm') / n, false], ['tpa', (l, n) => S(l, 'tpa') / n, false],
  ['ft_pct', (l) => pct(S(l, 'ftm'), S(l, 'fta')), false], ['fta', (l, n) => S(l, 'fta') / n, false],
  ['reb', (l, n) => (S(l, 'orb') + S(l, 'drb')) / n, false], ['orb', (l, n) => S(l, 'orb') / n, false], ['ast', (l, n) => S(l, 'ast') / n, false], ['tov', (l, n) => S(l, 'tov') / n, true],
  ['stl', (l, n) => S(l, 'stl') / n, false], ['blk', (l, n) => S(l, 'blk') / n, false],
  ['paint', (l, n) => S(l, 'paint') / n, false], ['fb', (l, n) => S(l, 'fb') / n, false], ['sc', (l, n) => S(l, 'sc') / n, false], ['pot', (l, n) => S(l, 'pot') / n, false], ['bench', (l, n) => S(l, 'bench') / n, false],
  ['pace', (l, n) => S(l, 'poss') / n, false], ['ortg', (l) => pct(l.reduce((t, g) => t + g.pts, 0), S(l, 'poss')) , false],
  // defence: what the other side did against them
  ['o_pts', (l, n) => l.reduce((t, g) => t + g.opts, 0) / n, true], ['o_fg_pct', (l) => pct(O(l, 'fgm'), O(l, 'fga')), true], ['o_tp_pct', (l) => pct(O(l, 'tpm'), O(l, 'tpa')), true], ['o_tpm', (l, n) => O(l, 'tpm') / n, true],
  ['o_reb', (l, n) => (O(l, 'orb') + O(l, 'drb')) / n, true], ['o_ast', (l, n) => O(l, 'ast') / n, true], ['forced_tov', (l, n) => O(l, 'tov') / n, false],
  ['o_paint', (l, n) => O(l, 'paint') / n, true], ['o_fb', (l, n) => O(l, 'fb') / n, true], ['o_sc', (l, n) => O(l, 'sc') / n, true], ['o_pot', (l, n) => O(l, 'pot') / n, true], ['o_bench', (l, n) => O(l, 'bench') / n, true],
  ['drtg', (l) => pct(l.reduce((t, g) => t + g.opts, 0), S(l, 'poss')), true],
];
const win = (games) => { const n = games.length, o = { n, wins: games.filter((g) => g.pts > g.opts).length }; if (!n) return o; METRICS.forEach(([k, f]) => { const v = f(games, n); o[k] = v == null ? null : r1(v); }); o.net = o.ortg != null && o.drtg != null ? r1(o.ortg - o.drtg) : null; return o; };

const teams = Object.keys(per);
const out = teams.map((t) => ({ team: t, s: win(per[t]), l5: win(per[t].slice(-5)) }));
// league ranks (1 = best of 30): low-is-good stats rank ascending
[['s'], ['l5']].forEach(([w]) => {
  [...METRICS, ['net', null, false]].forEach(([k, , low]) => {
    const l = out.filter((x) => x[w][k] != null).sort((a, b) => (low ? a[w][k] - b[w][k] : b[w][k] - a[w][k]));
    l.forEach((x, i) => { x[w][k + '_rk'] = i + 1; });
  });
});
fs.writeFileSync(path.join(DATA, 'nbateams.json'), JSON.stringify(out));
console.log(`NBA teams: ${out.length} teams from ${ordered.length} box scores (${out.map((x) => x.s.n).sort((a, b) => a - b)[0]}-${out.map((x) => x.s.n).sort((a, b) => b - a)[0]} games each)`);
