// UFC: adds upcoming events and ALL their bouts (main card and prelims) from ESPN's free UFC scoreboard to
// public/data/ufcevents.json and ufcfights.json. It never changes a bout that is already there; it only
// adds missing events and missing bouts, and fills each new bout's age, height, reach, stance and recent
// fights from the fighter profiles (ufcp.json). Odds, strike stats and results are filled by the other
// UFC scripts (ufc-card.js, ufc-reprice.js, grade.js). No API key, no Odds API credits.
// Usage: node scripts/fetch-ufc-schedule.js [--days=45] [--dry]
const fs = require('fs');
const path = require('path');
const DATA = path.join(__dirname, '..', 'public', 'data');
const DRY = process.argv.includes('--dry');
const DAYS = Number((process.argv.find((a) => a.startsWith('--days=')) || '--days=45').split('=')[1]);
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch (e) { return d; } };
const cut = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\(c\)/g, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
const WC = { 'W Strawweight': "Women's Strawweight", 'W Flyweight': "Women's Flyweight", 'W Bantamweight': "Women's Bantamweight", 'W Featherweight': "Women's Featherweight" };
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
const lab = (iso, tz) => new Date(iso).toLocaleDateString('en-AU', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
const clock = (iso) => new Date(iso).toLocaleTimeString('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit', hour12: true }).replace(' ', ' ').toLowerCase();
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(r.status + ' ' + u); return r.json(); };

(async () => {
  const now = new Date(); const end = new Date(now.getTime() + DAYS * 86400000);
  const sb = await get(`https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard?dates=${ymd(now)}-${ymd(end)}`);
  const events = read('ufcevents.json', []), fights = read('ufcfights.json', []), ufcp = read('ufcp.json', []);
  const by = new Map(ufcp.map((r) => [cut(r.name), r]));
  let addedEv = 0, addedB = 0;
  for (const e of sb.events || []) {
    const comps = (e.competitions || []).filter((c) => (c.competitors || []).length === 2);
    if (!comps.length) continue;
    const us = new Date(e.date).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    const num = /^UFC (\d+)\b/.exec(e.name);
    const id = num ? 'ufc-' + num[1] : 'ufc-' + us;
    comps.sort((a, b) => new Date(a.date) - new Date(b.date)); // earliest first; the last is the main event
    const n = comps.length;
    let ev = events.find((x) => x.id === id);
    const venue = (e.venues && e.venues[0]) ? `${e.venues[0].fullName}, ${e.venues[0].address && e.venues[0].address.city}` : '';
    const main = (comps[n - 1].competitors.map((c) => (c.athlete.displayName || '').split(' ').slice(-1)[0])).join(' vs. ');
    const existing = fights.filter((f) => f.event_id === id);
    const names = new Set(existing.map((f) => [cut(f.a), cut(f.b)].sort().join('|')));
    let added = 0;
    comps.forEach((c, idx) => {
      const [A, B] = c.competitors.slice().sort((x, y) => Number(x.order) - Number(y.order)).map((x) => x.athlete);
      const key = [cut(A.displayName), cut(B.displayName)].sort().join('|'); if (names.has(key)) return;
      const order = n - idx; const card = order === 1 ? 'Main event' : order === 2 ? 'Co-main event' : order <= 5 ? 'Main card' : 'Prelims';
      const rec = (x) => { const r = (x.records || []).find((q) => q.type === 'total' || q.name === 'overall'); return r ? r.summary : ''; };
      const comp = c.competitors.slice().sort((x, y) => Number(x.order) - Number(y.order));
      const row = { a: A.displayName, b: B.displayName, weight: WC[c.type.abbreviation] || c.type.abbreviation, order, card, rounds: (c.format && c.format.regulation && c.format.regulation.periods) || (order === 1 ? 5 : 3), a_rec: rec(comp[0]), b_rec: rec(comp[1]), a_odds: null, b_odds: null, title: false, note: '', rec_basis: 'pro', kick: clock(c.date), event_id: id, event_name: e.name, date: lab(e.date, 'Australia/Sydney'), us_date: lab(e.date, 'America/New_York'), id: `${id}-${String(order).padStart(2, '0')}`, status: 'Scheduled', result: '' };
      [['a', A], ['b', B]].forEach(([s, ath]) => {
        const p = by.get(cut(ath.displayName)); if (!p) return;
        row[s + '_age'] = Number(p.age) || null; row[s + '_height'] = p.height || null; row[s + '_reach'] = parseFloat(p.reach) || null; row[s + '_stance'] = p.stance || null;
        try { const f = typeof p.f === 'string' ? JSON.parse(p.f) : p.f; row[s + '_hist'] = JSON.stringify((f || []).slice(0, 12).map((x) => [x[0], x[3], x[5], x[6], x[8], x[9], x[1], x[7]])); row[s + '_hist_ok'] = true; } catch (err) { /* no history */ }
      });
      fights.push(row); names.add(key); added++; addedB++;
    });
    const total = existing.length + added;
    if (!ev) { ev = { id, name: e.name, date: lab(e.date, 'Australia/Sydney'), us_date: lab(e.date, 'America/New_York'), venue, broadcast: (comps[0].broadcast) || 'TBC', main, card_status: '', times: '', src: 'ESPN scoreboard', bouts: 0 }; events.push(ev); addedEv++; }
    if (added || ev.bouts !== total) { ev.bouts = total; ev.card_status = total >= 10 ? `Full card (${total} bouts, changes possible until weigh-ins)` : `${total} bouts announced so far`; }
    console.log(`${e.name} (${id}): ${n} bouts on ESPN, ${existing.length} already on file, ${added} added`);
  }
  console.log(`events added ${addedEv}, bouts added ${addedB}${DRY ? ' (dry run, nothing written)' : ''}`);
  if (!DRY && (addedEv || addedB)) { fs.writeFileSync(path.join(DATA, 'ufcevents.json'), JSON.stringify(events)); fs.writeFileSync(path.join(DATA, 'ufcfights.json'), JSON.stringify(fights)); }
  // Fill strike stats, styles and last fights for every bout that has none yet, using ufc-card.js WITHOUT the Odds API key
  // (0 credits). ufc-card.js rewrites a whole event, so bouts that already have live prices (odds_at) are put back afterwards.
  if (!DRY) {
    const need = [...new Set(read('ufcfights.json', []).filter((f) => f.status === 'Scheduled' && f.a_style === undefined && f.a_slpm === undefined).map((f) => f.event_id))];
    for (const ev of need) {
      const before = read('ufcfights.json', []); const keep = new Map(before.filter((f) => f.odds_at).map((f) => [f.id, f]));
      const env = { ...process.env }; delete env.ODDS_API_KEY;
      const r = require('child_process').spawnSync(process.execPath, [path.join(__dirname, 'ufc-card.js'), ev], { env, encoding: 'utf8' });
      if (r.status !== 0) { console.log(`ufc-card ${ev}: failed (${(r.stderr || '').split('\n')[0]})`); continue; }
      const after = read('ufcfights.json', []).map((f) => keep.get(f.id) || f); fs.writeFileSync(path.join(DATA, 'ufcfights.json'), JSON.stringify(after));
      console.log(`stats filled for ${ev} (bouts with live prices kept as they were: ${[...keep.keys()].filter((k) => k.startsWith(ev)).length})`);
    }
  }
})().catch((e) => { console.error(e.message || e); process.exit(1); });
