// Talks to Resend, which receives and sends the email. Everything here stays off until these are set where the site is hosted:
// RESEND_API_KEY, RESEND_WEBHOOK_SECRET and MAIL_DOMAIN (for example mail.example.org).
import { createHash, createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { cors } from './cors.js';
const env = k => process.env[k] || '';
export const mailOn = () => !!(env('RESEND_API_KEY') && env('RESEND_WEBHOOK_SECRET') && env('MAIL_DOMAIN')), domain = () => env('MAIL_DOMAIN').toLowerCase();
export const limit = (k, d) => +env(k) || d;
export const sha = t => createHash('sha256').update(t).digest('hex'), code = () => randomBytes(18).toString('base64url');
export const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
export const bearer = req => /^Bearer ([\w-]{43})$/.exec(req.headers.get('authorization') || '')?.[1];
export const json = (req, body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cors(req) } });
export const guarded = (name, run) => async (req, ...rest) => { try { return req.method === 'OPTIONS' ? new Response(null, { status: 204, headers: cors(req) }) : await run(req, ...rest); } catch (e) { console.error(name, 'failed:', e.message); return json(req, { error: 'Email is not answering right now' }, 503); } };
// The webhook is signed. Anything unsigned, altered or older than five minutes is refused.
export function signed(headers, raw, secret = env('RESEND_WEBHOOK_SECRET'), now = Date.now()) {
  const id = headers.get('svix-id'), at = headers.get('svix-timestamp'), sig = headers.get('svix-signature');
  if (!secret || !id || !at || !sig || !(Math.abs(now / 1000 - at) <= 300)) return false;
  const want = createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${at}.${raw}`).digest('base64');
  return sig.split(' ').some(s => s.startsWith('v1,') && same(s.slice(3), want));
}
async function resend(path, init = {}) {
  const r = await fetch('https://api.resend.com' + path, { ...init, headers: { authorization: 'Bearer ' + env('RESEND_API_KEY'), 'content-type': 'application/json', ...init.headers }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Resend answered ${r.status}`); return r.json();
}
export const received = id => resend('/emails/receiving/' + encodeURIComponent(id));
export const deliver = ({ key, ...mail }) => resend('/emails', { method: 'POST', headers: { 'idempotency-key': key }, body: JSON.stringify({ from: `Unplugg Feeds <brief@${domain()}>`, ...mail }) });
export const keysOf = async (store, prefix) => (await store.list({ prefix })).blobs.map(b => b.key);
export const runPass = () => createHmac('sha256', env('RESEND_API_KEY')).update('digest run').digest('base64url'); // only this site can start the hourly run
