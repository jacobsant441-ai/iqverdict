#!/usr/bin/env python3
"""Builds public/data/hubprops.json for the Hub page: one small row per player + stat for games from the last 48 hours and later, so a finished game keeps the line it was set at, (the full propbook.json is far too big for a phone)."""
import json, sys, time
from pathlib import Path
D = Path(__file__).resolve().parent.parent / "public" / "data"
rows = json.load(open(D / "propbook.json"))
now = time.time() - 48 * 3600
import datetime as dt
def ts(k):
    return dt.datetime.strptime(k, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc).timestamp()
best = {}
for r in rows:
    if r.get("sp") not in ("nba", "nfl") or ts(r["kick"]) < now: continue
    k = (r["sp"], r["pid"], r["stat"])
    cur = best.get(k)
    if cur is None or (r.get("main") and not cur.get("main")) or (r.get("main") == cur.get("main") and (r.get("chance") or 0) > (cur.get("chance") or 0)):
        best[k] = r
keep = ["sp","pid","player","team","opp","game","day","kick","stat","line","side","price","book","chance","hit","avg","l5","proj","edge"]
out = [{k: r.get(k) for k in keep} for r in best.values()]
json.dump(out, open(D / "hubprops.json", "w"), separators=(",", ":"))
print(len(out), "rows")
