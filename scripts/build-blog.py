#!/usr/bin/env python3
"""Builds the public blog: content/blog/*.md  ->  public/blog/<slug>.html and public/blog/index.html.
A post is a markdown-like text file with a small header (title, date, description) and then paragraphs.
Supported: paragraphs, '## ' headings, '- ' bullet lists. Posts with 'draft: true' in the header are skipped.
Run: python3 scripts/build-blog.py   (then the site build copies public/blog)."""
import html, os, re, sys, urllib.parse, datetime as dt
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC, OUT = os.path.join(ROOT, 'content', 'blog'), os.path.join(ROOT, 'public', 'blog')
SITE = 'https://iqverdict.com'
CSS = '''<style>
:root{--bg:#000;--fg:#f4f5f7;--mut:#8b9098;--line:#23262c;--card:#111317;--green:#2fd16b;color-scheme:dark}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--fg);font:18px/1.65 Barlow,system-ui,sans-serif;-webkit-text-size-adjust:100%;scroll-behavior:smooth}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px;border-bottom:1px solid var(--line);position:sticky;top:0;background:rgba(0,0,0,.92);backdrop-filter:blur(8px);z-index:10}
.logo{font:700 28px "Barlow Condensed",sans-serif;letter-spacing:.02em;color:var(--fg);text-decoration:none}.logo b{color:var(--green)}
.top nav a{color:var(--mut);text-decoration:none;font-size:15px;margin-left:16px}.top nav a.cta{color:#000;background:var(--fg);padding:8px 14px;border-radius:8px;font-weight:600}
.hero{padding:56px 20px 34px;text-align:center;background:radial-gradient(700px 260px at 50% 0,#10241a 0,#000 75%);border-bottom:1px solid var(--line)}
.hero .eb{font:600 15px "Barlow Condensed",sans-serif;letter-spacing:.18em;text-transform:uppercase;color:var(--green);margin:0 0 10px}
.hero h1{font:700 56px/1 "Barlow Condensed",sans-serif;text-transform:uppercase;letter-spacing:.015em;margin:0 0 12px}
.hero p{color:var(--mut);max-width:520px;margin:0 auto;font-size:18px}
.wrap{max-width:960px;margin:0 auto;padding:30px 20px 10px}
.chip{display:inline-block;font:600 13px "Barlow Condensed",sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#000;background:var(--green);padding:3px 10px;border-radius:99px}
.feat{display:grid;grid-template-columns:1.15fr 1fr;gap:26px;align-items:center;text-decoration:none;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.feat img{display:block;width:100%;height:100%;object-fit:cover}
.feat .tx{padding:22px 24px 22px 0}
.feat h2{font:700 36px/1.05 "Barlow Condensed",sans-serif;text-transform:uppercase;letter-spacing:.02em;margin:10px 0 8px;color:var(--fg)}
.feat p{color:var(--mut);margin:0 0 14px;font-size:17px}.read{color:var(--green);font-weight:600;font-size:16px}
.meta{color:var(--mut);font-size:14px}
.sec{font:700 24px "Barlow Condensed",sans-serif;text-transform:uppercase;letter-spacing:.06em;margin:38px 0 14px;color:var(--fg)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:18px}
.card{display:block;text-decoration:none;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.card img{display:block;width:100%;aspect-ratio:1200/630;object-fit:cover}.card .tx{padding:14px 16px 16px}
.card h3{font:700 24px/1.1 "Barlow Condensed",sans-serif;text-transform:uppercase;letter-spacing:.02em;margin:8px 0 6px}
.card p{margin:0;color:var(--mut);font-size:15px;line-height:1.45}
.soon{border-style:dashed;background:transparent}.soon .ph{aspect-ratio:1200/630;display:flex;align-items:center;justify-content:center;color:#3a3e46;font:700 40px "Barlow Condensed",sans-serif;letter-spacing:.08em;text-transform:uppercase;border-bottom:1px dashed var(--line)}
.join{margin:42px 0 0;padding:26px;border:1px solid var(--line);border-radius:16px;background:linear-gradient(135deg,#0f1f17,#111317);text-align:center}
.join h2{font:700 32px "Barlow Condensed",sans-serif;text-transform:uppercase;letter-spacing:.03em;margin:0 0 6px}.join p{color:var(--mut);margin:0 0 14px;font-size:16px}
.join form{display:flex;gap:8px;max-width:440px;margin:0 auto;flex-wrap:wrap}
.join input[type=email]{flex:1 1 220px;font:inherit;font-size:16px;color:var(--fg);background:#0b0c0e;border:1px solid var(--line);border-radius:8px;padding:12px}
.join button{font:inherit;font-weight:700;color:#000;background:var(--fg);border:0;border-radius:8px;padding:12px 18px;cursor:pointer}
.join .chk{flex:1 1 100%;display:flex;gap:8px;text-align:left;color:var(--mut);font-size:13px;align-items:flex-start}.join .chk input{width:20px;height:20px;accent-color:var(--green);flex:none;margin:1px 0 0}
.join .msg{flex:1 1 100%;min-height:20px;font-size:14px;margin:0}.join .msg.ok{color:var(--green)}.join .msg.err{color:#ff5a5f}
article{max-width:700px;margin:0 auto;padding:28px 20px 10px}
article h1{font:700 48px/1.03 "Barlow Condensed",sans-serif;text-transform:uppercase;letter-spacing:.015em;margin:12px 0 8px}
article .meta{margin:0 0 20px}
.cover{display:block;width:100%;border-radius:14px;border:1px solid var(--line);margin:0 0 24px}
.toc{border:1px solid var(--line);border-radius:12px;background:var(--card);padding:14px 18px;margin:0 0 26px}
.toc b{font:700 16px "Barlow Condensed",sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--mut)}.toc ol{margin:8px 0 0;padding-left:20px}.toc li{margin:3px 0}.toc a{color:var(--fg);text-decoration:none;font-size:16px}.toc a:hover{color:var(--green)}
article h2{font:700 28px/1.15 "Barlow Condensed",sans-serif;text-transform:uppercase;letter-spacing:.03em;margin:34px 0 6px;scroll-margin-top:80px}
article p{margin:0 0 16px;color:#d7dae0}article ul{margin:0 0 16px;padding-left:22px;color:#d7dae0}article li{margin:4px 0}
article a{color:var(--green)}
.callout{margin:22px 0;padding:14px 18px;border-left:4px solid var(--green);background:var(--card);border-radius:0 12px 12px 0;color:#e6e8ec}
figure{margin:24px 0;text-align:center}figure .ph{display:inline-block;width:260px;max-width:70%;border:8px solid #23262c;border-radius:34px;overflow:hidden;background:#000}figure .ph img{display:block;width:100%}figcaption{color:var(--mut);font-size:14px;margin-top:10px}
.share{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:30px 0 0;padding-top:18px;border-top:1px solid var(--line);color:var(--mut);font-size:15px}
.share a,.share button{font:inherit;font-size:14px;color:var(--fg);text-decoration:none;background:var(--card);border:1px solid var(--line);border-radius:99px;padding:6px 14px;cursor:pointer}
footer{max-width:960px;margin:0 auto;padding:30px 20px 50px;color:var(--mut);font-size:13px;line-height:1.5}
@media(max-width:700px){.hero h1{font-size:42px}.feat{grid-template-columns:1fr}.feat .tx{padding:0 18px 20px}article h1{font-size:38px}}
</style>'''
FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Barlow:wght@400;600&display=swap">'
NAV = '<header class="top"><a class="logo" href="/">IQ<b>V</b>erdict</a><nav><a href="/blog/">Blog</a><a class="cta" href="/join">Join the waitlist</a></nav></header>'
FOOT = '<footer>IQVerdict shows sports statistics and bookmaker prices as research tools. It is not betting advice and we do not give tips. 18+ only. If gambling is a problem, call Gambling Help Online on 1800 858 858.<br>&copy; 2026 IQVerdict</footer>'
def head(title, desc, url, typ='article', image='/img/og.jpg'):
    t, d = html.escape(title), html.escape(desc)
    return f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>{t} | IQVerdict</title><meta name="description" content="{d}"><link rel="canonical" href="{SITE}{url}"><meta property="og:type" content="{typ}"><meta property="og:site_name" content="IQVerdict"><meta property="og:title" content="{t}"><meta property="og:description" content="{d}"><meta property="og:url" content="{SITE}{url}"><meta property="og:image" content="{SITE}{image}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="{SITE}{image}"><link rel="icon" type="image/png" sizes="48x48" href="/icons/favicon-48.png"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">{FONT}{CSS}</head><body>{NAV}'
def slugify(t): return re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')
def inline(s):
    s = html.escape(s, quote=False)
    s = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', s)
    return re.sub(r'(iqverdict\.com/[a-z/-]+)', lambda m: f'<a href="https://{m.group(1)}">{m.group(1)}</a>', s)
def body(md):
    out, items, heads = [], [], []
    def flush():
        if items: out.append('<ul>' + ''.join(f'<li>{inline(i)}</li>' for i in items) + '</ul>'); items.clear()
    for blk in re.split(r'\n\s*\n', md.strip()):
        blk = blk.strip(); lines = blk.split('\n')
        if all(l.startswith('- ') for l in lines): items.extend(l[2:] for l in lines); continue
        flush()
        m = re.match(r'!\[(.*?)\]\((.*?)\)$', blk)
        if m: out.append(f'<figure><div class="ph"><img src="/blog/{html.escape(m.group(2))}" alt="{html.escape(m.group(1))}" loading="lazy"></div><figcaption>{html.escape(m.group(1))}</figcaption></figure>'); continue
        if blk.startswith('> '): out.append(f'<div class="callout">{inline(" ".join(l[2:].strip() for l in lines))}</div>'); continue
        if blk.startswith('## '):
            h = blk[3:].strip(); heads.append((slugify(h), h)); out.append(f'<h2 id="{slugify(h)}">{inline(h)}</h2>'); continue
        out.append(f'<p>{inline(" ".join(l.strip() for l in lines))}</p>')
    flush(); return '\n'.join(out), heads
def parse(path):
    txt = open(path, encoding='utf-8').read()
    m = re.match(r'---\n(.*?)\n---\n(.*)', txt, re.S)
    if not m: raise SystemExit('missing header in ' + path)
    meta = dict(re.findall(r'^(\w+):\s*(.*)$', m.group(1), re.M)); meta['body'] = m.group(2); meta['slug'] = re.sub(r'\.md$', '', os.path.basename(path))
    meta['mins'] = max(1, round(len(re.findall(r'\w+', m.group(2))) / 220)); meta.setdefault('category', 'Guide'); return meta
posts = [parse(os.path.join(SRC, f)) for f in sorted(os.listdir(SRC)) if f.endswith('.md')]
posts = [p for p in posts if p.get('draft', '').lower() != 'true']
posts.sort(key=lambda p: p['date'], reverse=True)
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):
    if f.endswith('.html'): os.remove(os.path.join(OUT, f))
def pretty(d): return dt.date.fromisoformat(d).strftime('%-d %B %Y')
def cover(p): return f"/blog/img/{p['slug']}.jpg" if os.path.exists(os.path.join(OUT, 'img', p['slug'] + '.jpg')) else '/img/og.jpg'
JOIN = '''<div class="join"><h2>Be first in</h2><p>IQVerdict opens soon. Join the waitlist and get your invite before everyone else.</p><form id="wf" novalidate><input id="we" type="email" placeholder="you@example.com" autocomplete="email" autocapitalize="none"><button type="submit">Join</button><label class="chk"><input id="w18" type="checkbox"><span>I am 18 or over and happy to get one email when IQVerdict opens.</span></label><p class="msg" id="wm" role="status"></p></form></div>
<script>(function(){var f=document.getElementById('wf');if(!f)return;f.onsubmit=function(e){e.preventDefault();var m=document.getElementById('wm');m.className='msg';m.textContent='';if(!document.getElementById('w18').checked){m.className='msg err';m.textContent='Please confirm you are 18 or over.';return;}fetch('/api/waitlist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:document.getElementById('we').value,over18:true})}).then(function(r){return r.json().then(function(j){return{ok:r.ok,j:j};});}).then(function(x){m.className='msg '+(x.ok?'ok':'err');m.textContent=x.ok?(x.j.message||'You are on the list.'):(x.j.error||'Something went wrong.');if(x.ok)f.reset();}).catch(function(){m.className='msg err';m.textContent='Could not reach the site. Try again.';});};})();</script>'''
for p in posts:
    content, heads = body(p['body'])
    toc = '<nav class="toc"><b>In this post</b><ol>' + ''.join(f'<li><a href="#{i}">{html.escape(t)}</a></li>' for i, t in heads) + '</ol></nav>' if len(heads) >= 3 else ''
    url = f"{SITE}/blog/{p['slug']}"; ttl = urllib.parse.quote(p['title'])
    share = f'<div class="share">Share: <a href="https://x.com/intent/post?text={ttl}&url={url}" target="_blank" rel="noopener">X</a><a href="https://www.facebook.com/sharer/sharer.php?u={url}" target="_blank" rel="noopener">Facebook</a><button type="button" onclick="navigator.clipboard.writeText(\'{url}\');this.textContent=\'Copied\'">Copy link</button></div>'
    more = [q for q in posts if q is not p][:3]
    morehtml = ('<h3 class="sec">More from the blog</h3><div class="grid">' + ''.join(f'<a class="card" href="/blog/{q["slug"]}"><img src="{cover(q)}" alt="" loading="lazy"><div class="tx"><span class="chip">{html.escape(q["category"])}</span><h3>{html.escape(q["title"])}</h3><p>{html.escape(q["description"])}</p></div></a>' for q in more) + '</div>') if more else ''
    page = head(p['title'], p['description'], f"/blog/{p['slug']}", image=cover(p)) + f"<article><span class=\"chip\">{html.escape(p['category'])}</span><h1>{html.escape(p['title'])}</h1><p class=\"meta\">{pretty(p['date'])} &middot; {p['mins']} min read</p><img class=\"cover\" src=\"{cover(p)}\" alt=\"\">{toc}{content}{share}{JOIN}{morehtml}</article>{FOOT}</body></html>"
    open(os.path.join(OUT, p['slug'] + '.html'), 'w', encoding='utf-8').write(page)
SOON = [('Guide', 'What is a bookmaker line?', 'Prices, lines and what they actually mean.'), ('Guide', 'Reading court-zone maps', 'Where a defence gives up shots, and where an offence scores.'), ('Update', 'Soccer and UFC on IQVerdict', 'How the Premier League, Champions League and UFC pages work.')]
feat = posts[0] if posts else None
fhtml = f'<a class="feat" href="/blog/{feat["slug"]}"><img src="{cover(feat)}" alt=""><div class="tx"><span class="chip">{html.escape(feat["category"])}</span><h2>{html.escape(feat["title"])}</h2><p>{html.escape(feat["description"])}</p><div class="meta">{pretty(feat["date"])} &middot; {feat["mins"]} min read</div><div class="read" style="margin-top:10px">Read the guide &rarr;</div></div></a>' if feat else ''
rest = ''.join(f'<a class="card" href="/blog/{p["slug"]}"><img src="{cover(p)}" alt="" loading="lazy"><div class="tx"><span class="chip">{html.escape(p["category"])}</span><h3>{html.escape(p["title"])}</h3><p>{html.escape(p["description"])}</p></div></a>' for p in posts[1:])
soon = ''.join(f'<div class="card soon"><div class="ph">Coming soon</div><div class="tx"><span class="chip" style="background:#23262c;color:#8b9098">{c}</span><h3>{html.escape(t)}</h3><p>{html.escape(d)}</p></div></div>' for c, t, d in SOON)
idx = head('Blog', 'Guides and updates from IQVerdict: how to read the stats, and what we are building.', '/blog/', 'website') + f'<section class="hero"><p class="eb">The IQVerdict blog</p><h1>Know the numbers</h1><p>Plain-English guides to the stats behind NBA, NFL, soccer and UFC, and updates on what we are building. Research, not tips.</p></section><div class="wrap">{fhtml}' + (f'<h2 class="sec">More guides</h2><div class="grid">{rest}</div>' if rest else '') + f'<h2 class="sec">Coming up</h2><div class="grid">{soon}</div>{JOIN}</div>{FOOT}</body></html>'
open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(idx)
print(f'built {len(posts)} post(s)')
