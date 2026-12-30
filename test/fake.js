// Stand-ins for Netlify's storage and a signed Resend webhook, for tests and local preview.
import { createHmac } from 'node:crypto';
export function memory() {
  const m = new Map();
  return { m, get: async (k, o) => { const v = m.get(k); return v === undefined ? null : o?.type === 'json' ? JSON.parse(v) : v; }, set: async (k, v) => { m.set(k, String(v)); return { modified: true }; }, setJSON: async (k, v) => { m.set(k, JSON.stringify(v)); return { modified: true }; }, delete: async k => { m.delete(k); }, list: async ({ prefix }) => ({ blobs: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })) }) };
}
export function webhook(data, { secret = process.env.RESEND_WEBHOOK_SECRET, at = Date.now(), alter = '' } = {}) {
  const raw = JSON.stringify({ type: 'email.received', data }), t = String(Math.floor(at / 1000)), sig = createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`msg_1.${t}.${raw}`).digest('base64');
  return new Request('https://x.test/api/mail-in', { method: 'POST', headers: { 'svix-id': 'msg_1', 'svix-timestamp': t, 'svix-signature': 'v1,' + sig }, body: raw + alter });
}
