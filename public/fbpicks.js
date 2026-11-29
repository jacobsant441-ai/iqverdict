// IQVerdict football "Players to back": percentage-based player picks for a football game page. No bookmaker odds.
// For each outfield player of the two clubs, how often he has cleared a mark (anytime goal, 2+ shots, 1+ on target, assist, card...)
// in his last 10 games, this season, and at home / away, blended into one chance. Data: socp (ESPN game logs, 3 seasons).
(function () {
  const SSX = window.SSX, SSG = window.SSG; if (!SSX || !SSG) return;
  const { el, rows, openAthlete } = SSX;

  // [tab, label, value fn, chance needed to be listed]. Lines of the same kind are tried high to low; the highest one that clears its floor is shown.
  const V = (v, k) => (typeof v[k] === 'number' ? v[k] : 0);
  const TABS = [
    ['goal', 'Scorer', [['Anytime scorer', (v) => V(v, 'totalGoals') >= 1, 38]]],
    ['shots', 'Shots', [['3+ shots', (v) => V(v, 'totalShots') >= 3, 55], ['2+ shots', (v) => V(v, 'totalShots') >= 2, 68], ['1+ shot', (v) => V(v, 'totalShots') >= 1, 85]]],
    ['sot', 'On target', [['2+ on target', (v) => V(v, 'shotsOnTarget') >= 2, 45], ['1+ on target', (v) => V(v, 'shotsOnTarget') >= 1, 68]]],
    ['ast', 'Assist', [['Goal or assist', (v) => V(v, 'totalGoals') + V(v, 'goalAssists') >= 1, 55], ['Assist', (v) => V(v, 'goalAssists') >= 1, 30]]],
    ['card', 'Card', [['To be carded', (v) => V(v, 'yellowCards') + V(v, 'redCards') >= 1, 33]]],
    ['foul', 'Fouls', [['2+ fouls committed', (v) => V(v, 'foulsCommitted') >= 2, 50], ['2+ fouls won', (v) => V(v, 'foulsSuffered') >= 2, 55]]],
  ];

  let cache = { gen: -1, m: null };
  function players() { // parsed once per data version: {r, gs:[{date,season,team,opp,ha,v}]} newest first
    if (cache.gen === SSX.dataGen && cache.m) return cache.m;
    const m = rows('socp').filter((r) => r.pos !== 'G' && !r.status).map((r) => {
      const cols = String(r.cols || '').split(',');
      const gs = String(r.g || '').split(';').filter(Boolean).map((s) => {
        const a = s.split(','), o = { date: a[0], season: a[1], team: a[2], opp: a[3], ha: a[4], v: {} };
        cols.forEach((c, i) => { const x = a[7 + i]; if (x != null && x !== '' && x !== '-' && Number.isFinite(+x)) o.v[c] = +x; });
        return o;
      });
      return { r, gs };
    });
    cache = { gen: SSX.dataGen, m };
    return m;
  }

  const rate = (gs, fn) => ({ n: gs.length, k: gs.filter((g) => fn(g.v)).length });
  const pct = (x) => (x.n ? (100 * x.k) / x.n : null);

  // The player's best line in one tab, or null.
  function pick(p, tab, venue, opp) {
    const gs = p.gs; if (gs.length < 8) return null;
    const cur = gs.reduce((m, g) => (g.season > m ? g.season : m), '');
    const last10 = gs.slice(0, 10), season = gs.filter((g) => g.season === cur), ven = gs.slice(0, 40).filter((g) => g.ha === venue);
    const vs = gs.filter((g) => g.opp === opp);
    if (new Date(gs[0].date) < new Date(Date.now() - 120 * 86400000)) return null; // no recent games on file (left the club, long injury)
    for (const [label, fn, floor] of tab) {
      const a = rate(last10, fn), b = rate(season, fn), c = rate(ven.slice(0, 10), fn), d = rate(vs, fn);
      if (a.n < 8 || b.n < 5) continue;
      const parts = [[pct(a), 0.45], [pct(b), 0.35], [c.n >= 4 ? pct(c) : null, 0.2]].filter(([x]) => x != null);
      const w = parts.reduce((t, [, y]) => t + y, 0), chance = parts.reduce((t, [x, y]) => t + x * y, 0) / w;
      if (chance < floor || a.k < Math.ceil(a.n * 0.3)) continue;
      return { label, chance, a, b, c, d, score: chance * (a.n / (a.n + 3)) };
    }
    return null;
  }

  // Game tab: last five games with a switch between the two clubs. cards = the per-club "last five" cards built in page.html.
  SSG.fbL5 = function (cards) {
    if (!cards.length) return null;
    const w = el('div', null, 'card'), tog = el('div', null, 'nblut'), bx = el('div'); w.append(el('h2', 'Last five games'), tog, bx);
    const sw = (i) => { bx.replaceChildren(cards[i].querySelector('table').cloneNode(true)); tog.querySelectorAll('button').forEach((b, j) => b.classList.toggle('on', j === i)); };
    cards.forEach((c, i) => { const b = el('button', c.querySelector('h2').textContent.split(':')[0]); b.type = 'button'; b.addEventListener('click', (e) => { e.stopPropagation(); sw(i); }); tog.append(b); });
    sw(0); return w;
  };

  // Lineup adjusted for the injury report. A starter who is OUT or suspended is swapped for the next regular at his position
  // (most starts in the club's last five games); with nobody suitable the slot stays "Pending". DOUBT keeps the player, with a fallback named.
  const GRP = (p) => (p === 'G' ? 'G' : /^(CD|SW|LB|RB|LWB|RWB)/.test(p) ? 'D' : /^(F|CF|LF|RF|LW|RW|ST)/.test(p) ? 'F' : 'M');
  const SOCG = { G: 'G', D: 'D', M: 'M', F: 'F' };
  SSG.fbAdjust = function (xi, inj, code) {
    const flag = (id) => { const q = (inj || []).find((z) => String(z[0]) === String(id)); return q ? (q[2] === 'Suspended' ? 'SUSP' : /doubt/i.test(q[3]) ? 'DOUBT' : 'OUT') : ''; };
    const soc = {}; rows('socp').forEach((r) => { soc[String(r.pid)] = r; });
    const inXI = new Set(xi.players.map((p) => String(p[0])));
    let pool = (xi.cands || []).map(([id, nm, pos, j, st, n]) => ({ id: String(id), nm, j, st, n, g: soc[String(id)] ? soc[String(id)].pos : GRP(pos) }));
    if (!pool.length) pool = rows('socp').filter((r) => r.team === code).map((r) => ({ id: String(r.pid), nm: r.player, j: r.jersey, st: 0, n: +r.n || 0, g: r.pos })).sort((a, b) => b.n - a.n).slice(0, 40);
    const used = new Set(), notes = [];
    const next = (g, skip) => pool.find((c) => c.g === g && !inXI.has(c.id) && !used.has(c.id) && !flag(c.id) && c.id !== skip);
    const short = (n) => String(n).split(' ').slice(-1)[0];
    const players = xi.players.map((p) => {
      const f = flag(p[0]); if (!f) return p;
      const g = GRP(p[2]), c = next(g, p[0]);
      if (f === 'DOUBT') { if (c) notes.push(p[1] + ' is doubtful and is kept in. If he is ruled out, ' + c.nm + (c.st ? ' is next in line (started ' + c.st + ' of the last 5)' : ' is next in line') + '.'); return p; }
      if (!c) { notes.push(p[1] + ' (' + (f === 'SUSP' ? 'suspended' : 'out') + ') leaves a gap that is pending: no regular squad player is left at this position.'); return ['', 'Pending', p[2], '', p[4], 0, 0, 'pend']; }
      used.add(c.id);
      notes.push(p[1] + ' (' + (f === 'SUSP' ? 'suspended' : 'out') + ') is replaced by ' + c.nm + ', the next regular at ' + ({ G: 'goalkeeper', D: 'defence', M: 'midfield', F: 'attack' }[g]) + (c.st ? ' (started ' + c.st + ' of the last 5)' : ' (' + c.n + ' appearances)') + '.');
      return [c.id, c.nm, p[2], c.j || '', p[4], c.st || 0, 0, 'rep'];
    });
    return { xi: { ...xi, players }, notes };
  };

  // Team stats and style: per-game attack, what each side allows, possession, goalkeeper and style words (tstyle.json, fetch-team-style.js).
  SSG.fbStyle = function (x, HC, AC) {
    if (dash.data('tstyle').status !== 'ok') return null;
    const all = rows('tstyle'), find = (c, n) => all.find((r) => r.code === c) || all.find((r) => n && (r.name === n || r.name.includes(n) || n.includes(r.name)));
    const H = find(HC, x.home), A = find(AC, x.away); if (!H || !A) return null;
    const card = el('div', null, 'card fbst'); card.append(el('h2', 'Team stats and style'));
    card.append(el('p', 'Per game over each club\'s last ' + Math.min(H.n, A.n) + '+ matches (league and Champions League), from ESPN. ESPN does not publish key passes, big chances or xG, so chances created are shown as shots and shots on target. "Allows" is what the opponent managed against them.', 'muted'));
    const t = document.createElement('table'), hr = document.createElement('tr');
    ['', HC, AC].forEach((c, i) => hr.append(el('th', c, i ? 'n' : ''))); t.append(hr);
    const sec = (h) => { const tr = document.createElement('tr'), th = el('th', h); th.colSpan = 3; th.className = 'fbsec'; tr.append(th); t.append(tr); };
    const row = (l, k, u) => { const tr = document.createElement('tr'); tr.append(el('td', l)); [H, A].forEach((r) => tr.append(el('td', (r[k] == null ? '–' : r[k]) + (u || ''), 'n'))); t.append(tr); };
    sec('Attack (per game)'); row('Goals scored', 'gf'); row('Shots', 'shots'); row('Shots on target', 'sot'); row('Corners won', 'corners'); row('Crosses', 'cross');
    sec('Defence (allowed per game)'); row('Goals conceded', 'ga'); row('Shots allowed', 'shots_a'); row('On target allowed', 'sot_a'); row('Corners allowed', 'corners_a'); row('Crosses allowed', 'cross_a');
    sec('Control of the ball'); row('Possession', 'poss', '%'); row('Passes', 'passes'); row('Pass accuracy', 'passPct', '%'); row('Long balls (share of passes)', 'longPct', '%');
    sec('Goalkeeper and defending'); row('Saves', 'saves'); row('Saves (share of shots on target faced)', 'savePct', '%'); row('Tackles', 'tackles'); row('Interceptions', 'ints'); row('Clearances', 'clears');
    card.append(t);
    const dl = el('dl', null, 'kv');
    [[H, HC], [A, AC]].forEach(([r, c]) => dl.append(el('dt', c + ' attack'), el('dd', r.att + '. Tempo: ' + r.tempo.toLowerCase() + '.'), el('dt', c + ' defence'), el('dd', r.def + '.')));
    const hold = H.poss >= A.poss + 6 ? HC + ' should control the ball' : A.poss >= H.poss + 6 ? AC + ' should control the ball' : 'Neither side should dominate the ball';
    const eh = (H.shots + A.shots_a) / 2, ea = (A.shots + H.shots_a) / 2, sh = (H.sot + A.sot_a) / 2, sa = (A.sot + H.sot_a) / 2;
    dl.append(el('dt', 'This game'), el('dd', hold + ' (' + H.poss + '% to ' + A.poss + '% on recent form). Expected shots: ' + HC + ' ' + (Math.round(eh * 10) / 10) + ', ' + AC + ' ' + (Math.round(ea * 10) / 10) + '; on target ' + (Math.round(sh * 10) / 10) + ' and ' + (Math.round(sa * 10) / 10) + '. Each figure averages what that club makes with what the other allows.'));
    card.append(dl);
    return card;
  };

  // One call from the football game page: last five games + team stats + players to back, placed into the right tabs.
  SSG.fbExtras = function (x, HC, AC, l5cards, panels, put) {
    const w = SSG.fbL5(l5cards); if (w) put('pick', w);
    const st = SSG.fbStyle(x, HC, AC); if (st) { const g = panels.goals || (panels.goals = el('div', null, 'nflpanel')); g.prepend(st); }
    const pk = SSG.fbPicks(x, HC, AC); if (pk) put('goals', pk);
  };

  SSG.fbPicks = function (x, HC, AC) {
    if (!x || dash.data('socp').status !== 'ok') return null;
    const sides = [[HC, 'H', AC], [AC, 'A', HC]];
    const list = players();
    const byTab = {};
    TABS.forEach(([key, , lines]) => {
      byTab[key] = [];
      sides.forEach(([code, venue, opp]) => list.filter((p) => p.r.team === code).forEach((p) => {
        const q = pick(p, lines, venue, opp); if (q) byTab[key].push({ p, venue, opp, ...q });
      }));
      byTab[key].sort((a, b) => b.score - a.score); byTab[key] = byTab[key].slice(0, 8);
    });
    const card = el('div', null, 'card fbpk'); card.append(el('h2', 'Players to back'));
    card.append(el('p', 'Chances worked out from how often each player has done it, not from bookmaker prices. Blend of his last 10 games (45%), this season (35%) and home or away form (20%). Rates are per appearance, so a player who often comes off the bench is rated on his short games too.', 'muted'));
    const bar = el('div', null, 'chips'), body = el('div'); let cur = TABS.find(([k]) => byTab[k].length) ? TABS.find(([k]) => byTab[k].length)[0] : 'goal';
    const draw = () => {
      bar.replaceChildren(...TABS.map(([k, l]) => { const b = el('button', l + ' (' + byTab[k].length + ')', k === cur ? 'on' : ''); b.type = 'button'; b.addEventListener('click', () => { cur = k; draw(); }); return b; }));
      const items = byTab[cur];
      if (!items.length) { body.replaceChildren(el('p', 'No player clears the bar for this market in this game.', 'plnone')); return; }
      body.replaceChildren(...items.map((e) => {
        const b = el('button', null, 'bbr'); b.type = 'button';
        const l = el('div', null, 'l'), r = el('div', null, 'r');
        const home = e.venue === 'H' ? 'home' : 'away';
        const bits = ['Last 10: ' + e.a.k + '/' + e.a.n, 'season: ' + e.b.k + '/' + e.b.n];
        if (e.c.n >= 4) bits.push(home + ': ' + e.c.k + '/' + e.c.n);
        if (e.d.n >= 2) bits.push('vs ' + e.opp + ': ' + e.d.k + '/' + e.d.n);
        l.append(el('b', e.p.r.player + ' · ' + e.label), el('span', bits.join(' · ')));
        r.append(el('b', Math.round(e.chance) + '%', 'c ' + (e.chance >= 70 ? 'hi' : e.chance >= 50 ? 'mid' : 'lo')), el('span', e.p.r.team + ' · ' + (e.p.r.pos || '')));
        b.append(l, r); b.addEventListener('click', () => openAthlete('fb', e.p.r.pid));
        return b;
      }));
    };
    draw(); card.append(bar, body);
    return card;
  };

  // Game tab row watchdog. page.html docks the row beside the back arrow ("stuck") only while the page scrolls, so the state could go stale
  // after the app resumes, the phone turns, a tab is tapped without scrolling, or iOS momentum ends: the row then stayed stuck halfway down.
  // Re-check the same condition on those events (and a beat later) and fix only what is wrong.
  (function () {
    let raf = 0;
    const fix = () => {
      raf = 0;
      [['gamepage', 'backbtn'], ['nflgame', 'nflback'], ['fbgame', 'fbback']].forEach(([g, b]) => {
        const pg = document.getElementById(g), bk = document.getElementById(b); if (!pg || !bk || pg.hidden || !pg.offsetParent) return;
        const t = pg.querySelector('.nfltabs'); if (!t) return;
        const st = parseFloat(t.style.getPropertyValue('--bt')); if (!Number.isFinite(st)) return;
        const tr = t.getBoundingClientRect(), br = bk.getBoundingClientRect();
        const stuck = tr.top <= st + 1 && Math.abs(br.top - st) < 6;
        if (stuck !== t.classList.contains('stuck')) { t.classList.toggle('stuck', stuck); t.style.setProperty('--pl', stuck ? Math.max(0, Math.round(br.right - tr.left + 8)) + 'px' : '0px'); }
        else if (stuck) { const pl = Math.max(0, Math.round(br.right - tr.left + 8)); if (pl && t.style.getPropertyValue('--pl') !== pl + 'px' && Math.abs(parseFloat(t.style.getPropertyValue('--pl')) - pl) > 2) t.style.setProperty('--pl', pl + 'px'); }
      });
    };
    const later = () => { if (!raf) raf = requestAnimationFrame(fix); [80, 300, 700].forEach((ms) => setTimeout(fix, ms)); };
    ['pageshow', 'resize', 'orientationchange', 'visibilitychange', 'touchend', 'click', 'scrollend'].forEach((ev) => window.addEventListener(ev, later, { passive: true }));
    document.addEventListener('visibilitychange', later);
  })();
})();
