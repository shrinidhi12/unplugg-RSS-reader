// Optional sync with no account. A random secret in a private link connects someone's devices. Everything is encrypted
// here before it is sent, so the server holds a copy it cannot read.
import { merge, canon } from './merge.js';
const enc = new TextEncoder(), dec = new TextDecoder();
export const b64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const newSecret = () => b64(crypto.getRandomValues(new Uint8Array(16)));
export const readSecret = t => /(?:^|#sync=)([\w-]{22})$/.exec(String(t).trim())?.[1] || null;
export async function keys(secret) {
  const raw = await crypto.subtle.importKey('raw', unb64(secret), 'HKDF', false, ['deriveBits', 'deriveKey']), how = info => ({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('unplugg-feeds'), info: enc.encode(info) });
  return { token: b64(new Uint8Array(await crypto.subtle.deriveBits(how('find'), raw, 256))), lock: await crypto.subtle.deriveKey(how('lock'), raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) };
}
const squeeze = async (bytes, S) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new S('deflate-raw'))).arrayBuffer());
export async function seal(lock, doc) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock, await squeeze(enc.encode(JSON.stringify(doc)), CompressionStream)));
  const all = new Uint8Array(12 + body.length); all.set(iv); all.set(body, 12); return b64(all);
}
export async function open(lock, text) { const a = unb64(text); return JSON.parse(dec.decode(await squeeze(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: a.slice(0, 12) }, lock, a.slice(12))), DecompressionStream))); }

const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
// snapshot() gives this device's state, apply(doc) puts a merged one in place.
export function makeSync({ base: site = '', snapshot, apply, onstate = () => {} }) {
  let running = null, again = false, timer, state = { at: get('syncAt', 0), error: '' };
  const tell = s => { state = { ...state, ...s }; onstate(state); };
  const ask = async (token, method, body) => {
    const r = await fetch(site + '/api/sync', { method, headers: { authorization: 'Bearer ' + token, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), cache: 'no-store' });
    const j = await r.json().catch(() => ({})); if (!r.ok && r.status !== 409) throw new Error(j.error || 'Sync is not answering right now'); return j;
  };
  async function once() {
    const secret = get('sync', null); if (!secret) return;
    const k = await keys(secret);
    for (let tries = 0; tries < 5; tries++) {
      const r = await ask(k.token, 'GET'); if (get('sync', null) !== secret) return;
      if (r.gone) { stop(); tell({ error: 'The synced copy was deleted, so this device stopped syncing. Your sources are still here.' }); return; }
      const theirs = r.data ? await open(k.lock, r.data) : null, mine = snapshot(), doc = theirs ? merge(get('syncBase', null), mine, theirs) : mine;
      if (theirs && canon(doc) !== canon(mine)) apply(doc);
      if (!theirs || canon(doc) !== canon(theirs)) {
        let text = await seal(k.lock, doc); if (text.length > 1.4e6) text = await seal(k.lock, { ...doc, saved: doc.saved.map(({ body, ...s }) => s) }); // full stories can be fetched again
        const w = await ask(k.token, 'PUT', { data: text, tag: r.tag }); if (w.conflict) continue;
      }
      put('syncBase', doc); put('syncAt', Date.now()); return tell({ at: Date.now(), error: '' });
    }
    throw new Error('Your other device is saving at the same moment. Trying again soon');
  }
  function now() {
    if (!get('sync', null)) return Promise.resolve();
    if (running) { again = true; return running; }
    return running = once().catch(e => tell({ error: e.name === 'OperationError' ? 'The synced copy could not be opened with this link.' : e instanceof TypeError ? 'No connection. Changes will sync later.' : e.message + '.' })).finally(() => { running = null; if (again) { again = false; later(); } });
  }
  const later = () => { clearTimeout(timer); if (get('sync', null)) timer = setTimeout(now, 2000); };
  const stop = () => { clearTimeout(timer); for (const k of ['sync', 'syncBase', 'syncAt']) localStorage.removeItem(k); tell({ at: 0, error: '' }); };
  return { now, later, stop, on: () => !!get('sync', null), secret: () => get('sync', null), state: () => state,
    start(secret) { stop(); put('sync', secret); return now(); },
    async erase() { const s = get('sync', null); if (s) { await ask((await keys(s)).token, 'DELETE'); stop(); } } };
}
