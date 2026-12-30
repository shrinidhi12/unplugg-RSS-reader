// A private address for newsletters that only exist as email. The reader's app makes the keys, and asks here for its letters.
import { getStore } from '@netlify/blobs';
import { randomInt } from 'node:crypto';
import { bearer, domain, guarded, json, keysOf, limit, mailOn, same, sha } from '../../lib/mail.js';
import { readPub } from '../../public/seal.js';
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789', newId = () => Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
export const handle = async (req, store) => {
  const reply = (b, s) => json(req, b, s), token = bearer(req), id = new URL(req.url).searchParams.get('box') || '';
  if (req.method === 'GET' && !id) return reply({ on: mailOn(), domain: domain() });
  if (!mailOn()) return reply({ error: 'Email is not set up on this site' }, 404);
  if (!token) return reply({ error: 'Missing key' }, 401);
  if (req.method === 'POST') {
    const { pub } = await req.json().catch(() => ({}));
    try { if (!/^[\w-]{87}$/.test(pub)) throw 0; await readPub(pub); } catch { return reply({ error: 'Damaged key' }, 400); }
    if ((await keysOf(store, 'box/')).length >= limit('MAIL_BOXES', 50)) return reply({ error: 'All newsletter addresses are taken for now' }, 409);
    const box = newId(); await store.setJSON('box/' + box, { hash: sha(token), pub, seen: Date.now() }, { onlyIfNew: true });
    return reply({ id: box, address: `${box}@${domain()}` });
  }
  if (!/^[a-z0-9]{12}$/.test(id)) return reply({ error: 'Not found' }, 404);
  const box = await store.get('box/' + id, { type: 'json' });
  if (!box) return reply({ gone: true });
  if (!same(box.hash, sha(token))) return reply({ error: 'Not found' }, 404);
  const keys = (await keysOf(store, `letter/${id}/`)).sort().reverse();
  if (req.method === 'DELETE') { await store.delete('box/' + id); await Promise.all(keys.map(k => store.delete(k))); return reply({ gone: true }); }
  if (req.method === 'GET') {
    if (Date.now() - box.seen > 864e5) await store.setJSON('box/' + id, { ...box, seen: Date.now() });
    return reply({ letters: (await Promise.all(keys.slice(0, 60).map(async k => ({ id: k.split('/')[2], data: await store.get(k) })))).filter(l => l.data) });
  }
  return reply({ error: 'Not found' }, 404);
};
export default guarded('mail', req => handle(req, getStore({ name: 'mail', consistency: 'strong' })));
export const config = { path: '/api/mail', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
