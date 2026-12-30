// Newsletters that only come by email. The keys are made here, so only this person's devices can open their letters.
import { newPair, openLetter, b64 } from './seal.js';
export const newToken = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export const isMail = u => /^mail:/.test(u);
export async function ask(site, path, method = 'GET', token, body) {
  const r = await fetch(site + '/api/' + path, { method, cache: 'no-store', headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Email is not answering right now'); return j;
}
export async function openBox(site) { const pair = await newPair(), token = newToken(), r = await ask(site, 'mail', 'POST', token, { pub: pair.pub }); return { id: r.id, address: r.address, token, priv: pair.priv, seen: [] }; }
const cache = new Map();
export async function readBox(site, box) {
  const r = await ask(site, 'mail?box=' + box.id, 'GET', box.token); if (r.gone) return null;
  const out = await Promise.all(r.letters.map(async l => { if (!cache.has(l.id)) try { cache.set(l.id, await openLetter(box.priv, l.data)); } catch { return null; } return { ...cache.get(l.id), id: l.id }; }));
  return out.filter(Boolean).sort((a, b) => b.date - a.date);
}
export const closeBox = (site, box) => ask(site, 'mail?box=' + box.id, 'DELETE', box.token);
// A letter looks like any other post to the rest of the app.
export const toPost = (l, rank) => { const t = l.body.filter(p => p !== l.title && !/view (this |it )?(email )?(in|on) (your |the )?(browser|web)/i.test(p)); return { title: l.title, link: 'mail:' + l.id, date: l.date, summary: t.join(' ').slice(0, 280), body: t, links: l.links, source: l.from.name, feed: 'mail:' + l.from.address, via: 'email', rank }; };
