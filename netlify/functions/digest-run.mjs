import { getStore } from '@netlify/blobs';
import { bearer, deliver, keysOf, mailOn, runPass, same } from '../../lib/mail.js';
import { digestMail, due, local, makeDigest } from '../../lib/digest.js';
export async function run(store, { send = deliver, make = makeDigest, now = Date.now() } = {}) {
  let sent = 0;
  for (const k of await keysOf(store, 'asked/')) if (now - (+(await store.get(k)) || 0) > 36e5) await store.delete(k);
  for (const k of await keysOf(store, 'sub/')) {
    const s = await store.get(k, { type: 'json' }); if (!s) continue;
    if (!s.on) { if (now - s.at > 2 * 864e5) await store.delete(k); continue; }
    if (!due(s, now)) continue;
    try {
      const items = await make(s, now); if (items.length) { await send(digestMail(s, k.slice(4), items, now)); sent++; }
      const again = await store.get(k, { type: 'json' }); if (!again) continue; // stopped while this ran
      await store.setJSON(k, { ...again, day: local(s.zone, now).day, ...(items.length ? { last: now, shown: Object.fromEntries(again.sources.map(x => [x.url, items.some(i => i.feed === x.url) ? now : (again.shown || {})[x.url]]).filter(([, t]) => t)) } : {}) });
    } catch (e) { console.error('digest not sent:', e.message); }
  }
  return sent;
}
export default async req => { if (mailOn() && same(bearer(req) || '', runPass())) await run(getStore({ name: 'digest', consistency: 'strong' })); };
export const config = { path: '/api/digest-run', background: true };
