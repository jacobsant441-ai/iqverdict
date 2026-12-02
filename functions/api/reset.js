// POST /api/reset  { token, password }  -> sets a new password from an emailed link, signs the person in, and signs out every other device.
import { json, readBody, hashPassword, newSalt, startSession, sha256, tooMany, noteAttempt, clientIp } from './_auth.js';

export async function onRequestPost({ request, env }) {
  const db = env.DB; if (!db) return json({ error: 'Accounts are not set up yet.' }, 503);
  const body = await readBody(request); if (!body) return json({ error: 'Bad request.' }, 400);
  const token = String(body.token || ''), password = String(body.password || ''), ip = clientIp(request);
  if (await tooMany(db, 'rs|' + ip, 10, 900)) return json({ error: 'Too many tries. Wait 15 minutes and try again.' }, 429);
  if (!/^[a-f0-9]{64}$/.test(token)) { await noteAttempt(db, 'rs|' + ip); return json({ error: 'This reset link is not valid. Ask for a new one.' }, 400); }
  if (password.length < 10 || password.length > 100) return json({ error: 'Use a password of 10 to 100 characters.' }, 400);
  const th = await sha256(token), now = Math.floor(Date.now() / 1000);
  const row = await db.prepare('SELECT user_id, expires_at FROM password_resets WHERE token_hash = ?').bind(th).first();
  if (!row || row.expires_at < now) { await noteAttempt(db, 'rs|' + ip); return json({ error: 'This reset link has expired or was already used. Ask for a new one.' }, 400); }
  const del = await db.prepare('DELETE FROM password_resets WHERE token_hash = ?').bind(th).run(); // single use
  if (!del.meta || !del.meta.changes) return json({ error: 'This reset link was already used. Ask for a new one.' }, 400);
  const salt = newSalt(), iter = 100000, hash = await hashPassword(password, salt, iter);
  await db.prepare('UPDATE users SET pass_hash = ?, salt = ?, iter = ? WHERE id = ?').bind(hash, salt, iter, row.user_id).run();
  await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.user_id).run();
  await db.prepare('DELETE FROM password_resets WHERE user_id = ?').bind(row.user_id).run();
  const u = await db.prepare('SELECT name FROM users WHERE id = ?').bind(row.user_id).first();
  return json({ ok: true, user: { name: u ? u.name : '' } }, 200, { 'Set-Cookie': await startSession(db, row.user_id) });
}
