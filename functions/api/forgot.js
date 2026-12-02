// POST /api/forgot  { email }  -> emails a one-time password reset link (valid 1 hour) if the account exists.
// Always answers the same way, so it can't be used to find out who has an account.
// Needs the RESEND_API_KEY secret (and optionally MAIL_FROM). Without the key it answers the same but sends nothing.
import { json, readBody, cleanEmail, validEmail, sha256, tooMany, noteAttempt, clientIp } from './_auth.js';

const OK = { ok: true, message: 'If that email has an account, we have sent a link to reset the password. It works for one hour.' };
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');

export async function onRequestPost({ request, env }) {
  const db = env.DB; if (!db) return json({ error: 'Accounts are not set up yet.' }, 503);
  const body = await readBody(request); if (!body) return json({ error: 'Bad request.' }, 400);
  const email = cleanEmail(body.email), ip = clientIp(request);
  if (!validEmail(email)) return json({ error: 'Enter a valid email address.' }, 400);
  if (await tooMany(db, 'fp|' + ip, 6, 3600) || await tooMany(db, 'fe|' + email, 3, 3600)) return json({ error: 'Too many requests. Try again in an hour.' }, 429);
  await noteAttempt(db, 'fp|' + ip); await noteAttempt(db, 'fe|' + email);
  const u = await db.prepare('SELECT id, name FROM users WHERE email = ?').bind(email).first();
  if (!u) return json(OK);
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const now = Math.floor(Date.now() / 1000);
  await db.prepare('DELETE FROM password_resets WHERE user_id = ? OR expires_at < ?').bind(u.id, now).run();
  await db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').bind(await sha256(token), u.id, now + 3600, new Date().toISOString()).run();
  const link = new URL(request.url).origin + '/welcome?reset=' + token;
  if (env.RESEND_API_KEY) {
    const name = String(u.name || '').replace(/[<>&"]/g, '');
    const text = `Hi ${name},\n\nSomeone asked to reset the password for your IQVerdict account. Open this link to choose a new one (it works for one hour):\n\n${link}\n\nIf this wasn't you, ignore this email and your password stays the same.\n\nIQVerdict`;
    const html = `<!doctype html><html><body style="margin:0;padding:0;background:#ffffff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff"><tr><td align="center" style="padding:24px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;font-family:Arial,Helvetica,sans-serif;color:#111111"><tr><td style="font-size:22px;font-weight:bold;padding-bottom:12px">IQ<span style="color:#1fa653">V</span>erdict</td></tr><tr><td style="font-size:16px;line-height:24px;padding-bottom:12px">Hi ${name},</td></tr><tr><td style="font-size:16px;line-height:24px;padding-bottom:20px">Someone asked to reset the password for your IQVerdict account. Tap the button to choose a new one. It works for one hour.</td></tr><tr><td align="left" style="padding-bottom:20px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="#111111" style="border-radius:8px"><a href="${link}" target="_blank" style="display:inline-block;padding:16px 28px;font-family:Arial,Helvetica,sans-serif;font-size:17px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:8px">Reset password</a></td></tr></table></td></tr><tr><td style="font-size:14px;line-height:21px;color:#555555;padding-bottom:12px">Button not working? Copy this link into your browser:<br><a href="${link}" target="_blank" style="color:#1a56db;word-break:break-all">${link}</a></td></tr><tr><td style="font-size:13px;line-height:20px;color:#777777">If this wasn't you, ignore this email and your password stays the same.</td></tr></table></td></tr></table></body></html>`;
    try {
      await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.MAIL_FROM || 'IQVerdict <noreply@iqverdict.com>', to: [email], reply_to: 'IQVerdict@gmail.com', subject: 'Reset your IQVerdict password', html, text }) });
    } catch (e) { /* same answer either way */ }
  }
  return json(OK);
}
