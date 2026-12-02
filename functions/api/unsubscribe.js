// GET /api/unsubscribe?t=TOKEN  -> removes that address from the waitlist and shows a plain confirmation page.
const page = (msg) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>IQVerdict</title></head><body style="margin:0;background:#000;color:#f4f5f7;font-family:Arial,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center;padding:24px"><div><div style="font-size:30px;font-weight:bold;margin-bottom:16px">IQ<span style="color:#2fd16b">V</span>erdict</div><p style="color:#9aa0a8;max-width:360px;margin:0 auto 20px">${msg}</p><a href="/" style="color:#f4f5f7">Go to IQVerdict</a></div></body></html>`, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function onRequestGet({ request, env }) {
  const db = env.DB; if (!db) return page('Something went wrong. Please try again later.');
  const t = new URL(request.url).searchParams.get('t') || '';
  if (!/^[a-f0-9]{48}$/.test(t)) return page('That link is not valid.');
  await db.prepare('DELETE FROM waitlist WHERE token = ?').bind(t).run();
  return page('You have been removed from the IQVerdict waitlist. We will not email you again.');
}
