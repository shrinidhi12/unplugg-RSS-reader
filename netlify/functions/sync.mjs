// Keeps one encrypted copy of someone's list so their devices can share it. There are no accounts: the page makes a
// random secret and derives two keys from it. One is sent here to find the copy. The other locks the copy and never leaves the device.
import { getStore } from '@netlify/blobs';
import { createHash } from 'node:crypto';
import { cors } from '../../lib/cors.js';
const MAX = 1.5e6;
export const handle = async (req, store) => {
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cors(req) } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  const token = /^Bearer ([\w-]{43})$/.exec(req.headers.get('authorization') || '')?.[1];
  if (!token) return json({ error: 'Missing or damaged sync key' }, 401);
  const key = createHash('sha256').update(token).digest('hex'); // the stored name does not reveal the token
  if (req.method === 'GET') {
    const r = await store.getWithMetadata(key, { consistency: 'strong' });
    return json(!r ? { none: true } : r.metadata?.gone ? { gone: true } : { data: r.data, tag: r.etag });
  }
  if (req.method === 'PUT') {
    const { data, tag } = await req.json().catch(() => ({}));
    if (typeof data !== 'string' || !/^[\w-]{20,}$/.test(data)) return json({ error: 'Nothing to save' }, 400);
    if (data.length > MAX) return json({ error: 'Too much to sync' }, 413);
    // Saved only if nothing changed since this device last looked. Otherwise the page merges and tries again.
    const r = await store.set(key, data, tag ? { onlyIfMatch: String(tag) } : { onlyIfNew: true });
    return r.modified ? json({ tag: r.etag }) : json({ conflict: true }, 409);
  }
  if (req.method === 'DELETE') { await store.set(key, '-', { metadata: { gone: true } }); return json({ gone: true }); }
  return json({ error: 'Not found' }, 404);
};
export default async req => {
  try { return await handle(req, getStore({ name: 'sync', consistency: 'strong' })); }
  catch (e) { console.error('sync failed:', e.message); return new Response(JSON.stringify({ error: 'Sync is not answering right now' }), { status: 503, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors(req) } }); }
};
export const config = { path: '/api/sync', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
