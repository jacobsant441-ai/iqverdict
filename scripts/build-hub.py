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
    k = (r["sp"], r["pid"], r["stat"], r["game"], r["day"])
    cur = best.get(k)
    if cur is None or (r.get("main") and not cur.get("main")) or (r.get("main") == cur.get("main") and (r.get("chance") or 0) > (cur.get("chance") or 0)):
        best[k] = r
# The pick book only holds players the picks model liked. Bookmakers price more players than that, so add every priced
# player from props.json (the raw odds) that the pick book does not already have, matched to a player id by name + team.
import re
def norm(n): return re.sub(r"[^a-z]", "", re.sub(r"\b(jr|sr|ii|iii|iv)\b\.?", "", n.lower()))
ids = {}
for sp, f, rows_ in (("nba", "pgl.json", None), ("nfl", "nflp.json", None)):
    try:
        for r in json.load(open(D / f)): ids[(sp, norm(r["player"]), r["team"])] = (r["pid"], r["team"])
    except Exception as e: print("no", f, e)
try: raw = json.load(open(D / "props.json"))
except Exception as e: raw = []; print("no props.json", e)
pick = {}
for r in raw:
    if r.get("sp") not in ("nba", "nfl") or not r.get("over") or ts(r["kick"]) < now: continue
    g = r["game"].split("-")
    hit = next(((ids[(r["sp"], norm(r["player"]), t)], t) for t in g if (r["sp"], norm(r["player"]), t) in ids), None)
    if not hit: continue
    (pid, team), t = hit
    k = (r["sp"], pid, r["stat"], r["game"], r["day"])
    if k in best: continue
    score = (0 if r.get("main") else 1, abs(r["over"] - 1.9))
    if k not in pick or score < pick[k][0]:
        opp = g[0] if t == g[1] else g[1]
        pick[k] = (score, {"sp": r["sp"], "pid": pid, "player": r["player"], "team": team, "opp": opp, "game": r["game"], "day": r["day"], "kick": r["kick"], "stat": r["stat"], "line": r["line"], "side": "over", "price": r["over"], "book": r["over_book"]})
for k, (_, row) in pick.items(): best[k] = row
print(len(pick), "extra priced players added")
keep = ["sp","pid","player","team","opp","game","day","kick","stat","line","side","price","book","chance","hit","avg","l5","proj","edge"]
out = [{k: r.get(k) for k in keep} for r in best.values()]
json.dump(out, open(D / "hubprops.json", "w"), separators=(",", ":"))
print(len(out), "rows")
