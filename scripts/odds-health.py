#!/usr/bin/env python3
"""Odds job health check. Run daily by .github/workflows/odds-health.yml (or by hand).

Checks, then exits 1 (so GitHub emails Jacob) if something is wrong:
  - the newest price in the odds-data branch (odds.json "fetched") is not older than MAX_AGE_H hours
  - Odds API credits remaining are above MIN_CREDITS
  - credits used since the last check are not above MAX_DAILY
Appends one row a day to monitor/odds-usage.csv so the credit trend is kept (the free /v4/sports call costs no credits).
Needs ODDS_API_KEY in the environment and `git fetch origin odds-data` done first (the workflow does it).
"""
import csv, datetime as dt, json, os, subprocess, sys, urllib.request

MAX_AGE_H, MIN_CREDITS, MAX_DAILY = 14, 2000, 900
CSV = os.path.join(os.path.dirname(__file__), '..', 'monitor', 'odds-usage.csv')
now = dt.datetime.now(dt.timezone.utc)
problems, lines = [], []

# 1) newest fetched price on the odds-data branch
try:
    raw = subprocess.run(['git', 'show', 'FETCH_HEAD:odds.json'], capture_output=True, text=True, check=True).stdout
    fetched = max(dt.datetime.fromisoformat(r['fetched'].replace('Z', '+00:00')) for r in json.loads(raw) if r.get('fetched'))
    age_h = (now - fetched).total_seconds() / 3600
    lines.append(f"Newest prices fetched: {fetched:%Y-%m-%d %H:%M} UTC ({age_h:.1f} h ago)")
    if age_h > MAX_AGE_H: problems.append(f"Prices are {age_h:.1f} hours old (limit {MAX_AGE_H}). The odds job may have missed its runs.")
except Exception as e:
    age_h = None; problems.append(f"Could not read odds.json from the odds-data branch: {e}")

# 2) credits (free call)
remaining = used = None
try:
    req = urllib.request.Request('https://api.the-odds-api.com/v4/sports/?apiKey=' + os.environ['ODDS_API_KEY'], headers={'User-Agent': 'iqverdict-health/1.0'})
    with urllib.request.urlopen(req, timeout=30) as r:
        remaining, used = int(r.headers['x-requests-remaining']), int(r.headers['x-requests-used'])
    lines.append(f"Credits: {remaining} remaining, {used} used this period (plan {remaining + used})")
    if remaining < MIN_CREDITS: problems.append(f"Only {remaining} Odds API credits left (alert below {MIN_CREDITS}).")
except Exception as e:
    problems.append(f"Could not read Odds API credits: {type(e).__name__}")

# 3) daily trend
rows = []
if os.path.exists(CSV):
    with open(CSV) as f: rows = list(csv.DictReader(f))
delta = None
if rows and used is not None:
    try:
        prev_used = int(rows[-1]['used'])
        delta = used - prev_used if used >= prev_used else used  # a drop means the period reset
        lines.append(f"Used since last check ({rows[-1]['date']}): {delta} credits" + ("  (period reset)" if used < prev_used else ''))
        if delta > MAX_DAILY: problems.append(f"{delta} credits used since the last check (alert above {MAX_DAILY} a day).")
    except Exception: pass
if used is not None:
    os.makedirs(os.path.dirname(CSV), exist_ok=True)
    new = not os.path.exists(CSV)
    with open(CSV, 'a', newline='') as f:
        w = csv.writer(f)
        if new: w.writerow(['date', 'time_utc', 'remaining', 'used', 'used_since_last', 'prices_age_h'])
        w.writerow([now.strftime('%Y-%m-%d'), now.strftime('%H:%M'), remaining, used, '' if delta is None else delta, '' if age_h is None else f'{age_h:.1f}'])
    if len(rows) >= 1:
        lines.append('Last days: ' + ', '.join(f"{r['date']} {r['remaining']}" for r in (rows + [{'date': now.strftime('%Y-%m-%d'), 'remaining': remaining}])[-4:]))

print('\n'.join(lines))
if problems:
    print('\nPROBLEMS:'); print('\n'.join('- ' + p for p in problems)); sys.exit(1)
print('\nAll good.')
