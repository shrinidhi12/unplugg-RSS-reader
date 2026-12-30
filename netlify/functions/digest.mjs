// Turns the optional daily email on and off. Nothing is sent until the address is confirmed.
import { getStore } from '@netlify/blobs';
import { bearer, code, deliver, guarded, json, keysOf, mailOn, same, sha } from '../../lib/mail.js';
import { confirmMail, goodZone, room } from '../../lib/digest.js';
const text = (v, n) => String(v ?? '').slice(0, n), web = u => { try { return /^https?:$/.test(new URL(u).protocol) && u.length < 2000; } catch { return false; } };
export const handle = async (req, store, send = deliver) => {
  const reply = (b, s) => json(req, b, s), q = new URL(req.url).searchParams;
  if (!mailOn()) return reply({ error: 'Email is not set up on this site' }, 404);
  // Links in the emails. A plain visit changes nothing, because mail scanners open every link.
  if (q.has('go')) {
    const [key, given] = text(q.get('k'), 200).split('.'), s = /^[0-9a-f]{64}$/.test(key) && await store.get('sub/' + key, { type: 'json' });
    if (req.method !== 'POST') return new Response(null, { status: 303, headers: { location: `/#email-${q.get('go') === 'stop' ? 'stop' : 'confirm'}=${encodeURIComponent(text(q.get('k'), 200))}` } });
    if (q.get('go') === 'stop') { if (s && same(given, s.stop)) await store.delete('sub/' + key); return reply({ stopped: true }); }
    if (!s || !(s.on || same(given, s.confirm)) || (s.on && !same(given, s.was))) return reply({ error: 'This link has expired. Ask for a new one under Sources.' }, 410);
    if (!s.on) await store.setJSON('sub/' + key, { ...s, on: true, confirm: '', was: given });
    return reply({ on: true, hour: s.hour });
  }
  const token = bearer(req); if (!token) return reply({ error: 'Missing key' }, 401);
  const key = sha(token), old = await store.get('sub/' + key, { type: 'json' }), view = s => ({ on: s.on, email: s.email, hour: s.hour });
  if (req.method === 'GET') return reply(old ? view(old) : { none: true });
  if (req.method === 'DELETE') { await store.delete('sub/' + key); return reply({ none: true }); }
  if (req.method !== 'POST') return reply({ error: 'Not found' }, 404);
  const b = await req.json().catch(() => ({})), email = text(b.email, 254).trim().toLowerCase();
  if (!old && !b.create) return reply({ none: true }); // stopped from an email since the app last looked
  if (email && !/^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/.test(email)) return reply({ error: "That doesn't look like an email address" }, 400);
  if (!old && !email) return reply({ error: 'Add your email address' }, 400);
  const sources = (Array.isArray(b.sources) ? b.sources : []).filter(s => s && web(s.url)).slice(0, 200).map(s => ({ url: s.url, name: text(s.name, 200), via: text(s.via, 20), pin: !!s.pin, mute: +s.mute || 0 }));
  if (!sources.length) return reply({ error: 'Add some sources first' }, 400);
  const s = { ...(old || { stop: code(), at: Date.now(), on: false }), email: email || old.email, hour: Math.min(23, Math.max(0, Math.round(+b.hour) || 0)), zone: goodZone(b.zone) ? b.zone : 'America/New_York', sources, size: [5, 10, 20].includes(b.size) ? b.size : 10, words: (Array.isArray(b.words) ? b.words : []).slice(0, 50).map(w => text(w, 60)).filter(Boolean) };
  if (!old || email && (email !== old.email || (b.create && !old.on))) {
    if (!old && (await keysOf(store, 'sub/')).length >= room()) return reply({ error: 'The daily email is full for now' }, 409);
    // One confirmation an hour for each address, so nobody can use this to flood someone.
    const mark = 'asked/' + sha(email), last = +(await store.get(mark)) || 0; if (Date.now() - last < 36e5) return reply({ error: 'A confirmation went to that address in the last hour. Check spam too' }, 429);
    Object.assign(s, { on: false, confirm: code(), was: '', at: Date.now() });
    await store.set(mark, String(Date.now())); await store.setJSON('sub/' + key, s); await send(confirmMail(s, key)); return reply(view(s));
  }
  await store.setJSON('sub/' + key, s); return reply(view(s));
};
export default guarded('digest', req => handle(req, getStore({ name: 'digest', consistency: 'strong' })));
export const config = { path: '/api/digest', rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
