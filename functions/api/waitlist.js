// POST /api/waitlist  { email, over18 }  -> adds the address to the launch waitlist and emails a confirmation with an unsubscribe link.
// Needs RESEND_API_KEY for the confirmation email (without it the address is still saved).
import { json, readBody, cleanEmail, validEmail, tooMany, noteAttempt, clientIp } from './_auth.js';

const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
const OK = { ok: true, message: 'You are on the list. We have sent you a confirmation email.' };

export async function onRequestPost({ request, env }) {
  const db = env.DB; if (!db) return json({ error: 'The waitlist is not set up yet.' }, 503);
  const body = await readBody(request); if (!body) return json({ error: 'Bad request.' }, 400);
  const email = cleanEmail(body.email), ip = clientIp(request);
  if (!validEmail(email)) return json({ error: 'Enter a valid email address.' }, 400);
  if (body.over18 !== true) return json({ error: 'Please confirm you are 18 or over.' }, 400);
  if (await tooMany(db, 'wl|' + ip, 6, 3600)) return json({ error: 'Too many tries. Try again in an hour.' }, 429);
  await noteAttempt(db, 'wl|' + ip);
  const have = await db.prepare('SELECT token FROM waitlist WHERE email = ?').bind(email).first();
  if (have) return json(OK); // already on the list: same answer, no second email
  const token = hex(crypto.getRandomValues(new Uint8Array(24)));
  await db.prepare('INSERT INTO waitlist (email, token, created_at) VALUES (?, ?, ?)').bind(email, token, new Date().toISOString()).run();
  if (env.RESEND_API_KEY) {
    const origin = new URL(request.url).origin, unsub = origin + '/api/unsubscribe?t=' + token;
    const text = `You are on the IQVerdict waitlist.\n\nWe will email you once when IQVerdict opens, with your invite. We will not share your email or send anything else.\n\nIQVerdict shows sports statistics and bookmaker prices as research tools. It is not betting advice. 18+ only. Gambling Help Online: 1800 858 858.\n\nChanged your mind? Remove yourself here: ${unsub}`;
    const html = `<!doctype html><html><body style="margin:0;background:#ffffff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:24px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;font-family:Arial,Helvetica,sans-serif;color:#111111"><tr><td style="font-size:22px;font-weight:bold;padding-bottom:12px">IQ<span style="color:#1fa653">V</span>erdict</td></tr><tr><td style="font-size:16px;line-height:24px;padding-bottom:12px">You are on the IQVerdict waitlist.</td></tr><tr><td style="font-size:16px;line-height:24px;padding-bottom:16px">We will email you once when IQVerdict opens, with your invite. We will not share your email or send anything else.</td></tr><tr><td style="font-size:13px;line-height:20px;color:#666666;padding-bottom:12px">IQVerdict shows sports statistics and bookmaker prices as research tools. It is not betting advice. 18+ only. Gambling Help Online: 1800 858 858.</td></tr><tr><td style="font-size:13px;line-height:20px;color:#666666">Changed your mind? <a href="${unsub}" style="color:#1a56db">Remove me from the list</a>.</td></tr></table></td></tr></table></body></html>`;
    try {
      await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.MAIL_FROM || 'IQVerdict <noreply@iqverdict.com>', to: [email], reply_to: 'IQVerdict@gmail.com', subject: 'You are on the IQVerdict waitlist', html, text }) });
    } catch (e) { /* saved either way */ }
  }
  return json(OK);
}
