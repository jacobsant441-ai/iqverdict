// Late lineup alert: compares the lineups the site had (git HEAD) with the ones just fetched, and for NBA games
// that tip off within the next 90 minutes lists what changed (a starter in or out, an injury tag, newly Out,
// or the lineup becoming Confirmed). Writes the message to the file given as the first argument (nothing is
// written when there is no change), so the workflow can post it where the owner gets notified.
// Usage: node scripts/lineup-alert.js alert.txt
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const DATA = path.join(__dirname, '..', 'public', 'data');
const WINDOW_MIN = 90;
const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));

// Tip-off as a UTC time from games.json's Sydney "Thu 3 Dec" + "10:00 AM".
const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
function tipUtc(date, time, now) {
  const d = /(\d+)\s+([A-Za-z]{3})/.exec(date || ''), t = /(\d+):(\d+)\s*(AM|PM)/i.exec(time || '');
  if (!d || !t) return null;
  let h = Number(t[1]) % 12; if (/pm/i.test(t[3])) h += 12;
  for (const y of [now.getUTCFullYear() - 1, now.getUTCFullYear(), now.getUTCFullYear() + 1]) {
    const naive = Date.UTC(y, MON[d[2]], Number(d[1]), h, Number(t[2]));
    for (const off of [11, 10]) { // AEDT or AEST: keep the one Sydney really uses on that day
      const utc = naive - off * 3600000;
      const part = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', timeZoneName: 'shortOffset' }).formatToParts(new Date(utc)).find((p) => p.type === 'timeZoneName');
      if (part && part.value === 'GMT+' + off && Math.abs(utc - now.getTime()) < 40 * 86400000) return utc;
    }
  }
  return null;
}

const names = (s) => String(s || '').split('·').map((x) => x.trim()).filter(Boolean);
const bare = (n) => n.replace(/\s*\([^)]*\)\s*$/, '');

function diff(o, n) {
  const out = [];
  const oa = new Set(names(o.starters).map(bare)), na = new Set(names(n.starters).map(bare));
  const gone = [...oa].filter((x) => !na.has(x)), came = [...na].filter((x) => !oa.has(x));
  if (gone.length || came.length) out.push('starters: ' + gone.map((x) => x + ' out').concat(came.map((x) => x + ' in')).join(', '));
  const tag = (s) => Object.fromEntries(names(s).map((x) => [bare(x), (/\(([^)]*)\)\s*$/.exec(x) || [0, ''])[1]]));
  const ot = tag(o.starters), nt = tag(n.starters);
  Object.keys(nt).forEach((k) => { if (k in ot && ot[k] !== nt[k]) out.push(k + ' tag ' + (ot[k] || 'none') + ' -> ' + (nt[k] || 'none')); });
  if (String(o.out || '') !== String(n.out || '')) out.push('out list: ' + (o.out || 'none') + ' -> ' + (n.out || 'none'));
  if (o.status !== n.status) out.push('status ' + o.status + ' -> ' + n.status);
  return out;
}

(function main() {
  const file = process.argv[2];
  if (!file) { console.error('usage: lineup-alert.js <output file>'); process.exit(1); }
  const now = new Date();
  let oldRows = [];
  try { oldRows = JSON.parse(cp.execSync('git show HEAD:public/data/lineups.json', { maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] }).toString()); } catch (e) { return; }
  const newRows = read('lineups.json'), games = read('games.json'), sched = (() => { try { return read('schedule.json'); } catch (e) { return []; } })();
  const oldBy = new Map(oldRows.map((r) => [r.key, r]));
  const tip = new Map();
  games.forEach((g) => { const t = tipUtc(g.date, g.time, now); if (t) tip.set(g.id, { t, name: g.matchup }); });
  sched.filter((s) => s.sport === 'nba' && s.iso).forEach((s) => { if (!tip.has(s.id)) tip.set(s.id, { t: Date.parse(s.iso), name: s.away_name + ' @ ' + s.home_name }); });
  const lines = [];
  const seen = new Set();
  for (const n of newRows) {
    const o = oldBy.get(n.key), g = tip.get(n.game);
    if (!o || !g) continue; // a brand new row is not a change to a lineup already shown
    const mins = Math.round((g.t - now.getTime()) / 60000);
    if (mins < -5 || mins > WINDOW_MIN) continue;
    const d = diff(o, n);
    if (!d.length) continue;
    if (!seen.has(n.game)) { seen.add(n.game); lines.push('**' + g.name + '** (tip-off ' + (mins >= 0 ? 'in ' + mins + ' min' : Math.abs(mins) + ' min ago') + ')'); }
    lines.push('- ' + n.team + ': ' + d.join('; '));
  }
  if (!lines.length) { console.log('No late lineup changes'); return; }
  fs.writeFileSync(file, lines.join('\n') + '\n');
  console.log(lines.join('\n'));
})();
