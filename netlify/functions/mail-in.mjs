// Resend calls this when an email arrives. The letter is locked with the reader's key before it is stored, so we can't read it back.
import { getStore } from '@netlify/blobs';
import { domain, guarded, json, keysOf, mailOn, received, sha, signed } from '../../lib/mail.js';
import { readLetter } from '../../lib/letter.js';
import { sealFor } from '../../public/seal.js';
const DAY = 864e5;
export const handle = async (req, store, fetchMail = received) => {
  if (req.method !== 'POST' || !mailOn()) return json(req, { error: 'Not found' }, 404);
  const raw = await req.text(); if (!signed(req.headers, raw)) return json(req, { error: 'Not signed' }, 401);
  const { type, data: d = {} } = JSON.parse(raw); if (type !== 'email.received' || !d.email_id) return json(req, { ok: true });
  const ends = '@' + domain(), ids = [...new Set([d.received_for, d.to, d.cc, d.bcc].flat().filter(Boolean).map(a => (/<([^>]+)>/.exec(a)?.[1] || a).trim().toLowerCase()).filter(a => a.endsWith(ends)).map(a => a.slice(0, -ends.length)))].filter(i => /^[a-z0-9]{12}$/.test(i)).slice(0, 5);
  let letter;
  for (const id of ids) {
    const box = await store.get('box/' + id, { type: 'json' }); if (!box || Date.now() - box.seen > 180 * DAY) continue;
    const at = Date.parse(d.created_at) || Date.now(), key = `letter/${id}/${String(at).padStart(14, '0')}-${sha(d.email_id).slice(0, 16)}`; // the same email twice gets the same name
    const have = (await keysOf(store, `letter/${id}/`)).sort(); if (have.includes(key)) continue;
    if (have.filter(k => +k.split('/')[2].slice(0, 14) > Date.now() - DAY).length >= 40) continue; // someone is flooding this address
    letter ??= readLetter({ created_at: d.created_at, ...await fetchMail(d.email_id) }); if (!letter) break;
    await store.set(key, await sealFor(box.pub, letter));
    await Promise.all(have.filter((k, i) => i < have.length - 99 || +k.split('/')[2].slice(0, 14) < Date.now() - 60 * DAY).map(k => store.delete(k)));
  }
  return json(req, { ok: true });
};
export default guarded('mail-in', req => handle(req, getStore({ name: 'mail', consistency: 'strong' })));
export const config = { path: '/api/mail-in' };
