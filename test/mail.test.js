import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { memory, webhook } from './fake.js';
import { readLetter, sender } from '../lib/letter.js';
import { digestMail, due, local } from '../lib/digest.js';
import { handle as mail } from '../netlify/functions/mail.mjs';
import { handle as mailIn } from '../netlify/functions/mail-in.mjs';
import { handle as digest } from '../netlify/functions/digest.mjs';
import { run } from '../netlify/functions/digest-run.mjs';
import { newPair, openLetter } from '../public/seal.js';
import { newToken, toPost } from '../public/letters.js';
import { merge } from '../public/merge.js';
import { buildBrief } from '../public/brief.js';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { tidy } = await import('../public/store.js');
const KEYS = { RESEND_API_KEY: 'k', RESEND_WEBHOOK_SECRET: 'whsec_c2VjcmV0', MAIL_DOMAIN: 'mail.test' };
before(() => Object.assign(process.env, KEYS)); after(() => { for (const k in KEYS) delete process.env[k]; });
const req = (path, method = 'GET', token, body) => new Request('https://x.test/api/' + path, { method, headers: token ? { authorization: 'Bearer ' + token } : {}, body: body && JSON.stringify(body) });
const call = async (fn, ...a) => { const r = await fn(...a); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const HTML = '<html><head><style>x{}</style></head><body><div style="display:none">Preheader secret</div><table><tr><td>Hello reader.</td><td><p>Second\u200b part &amp; more.</p></td></tr></table><img src="https://t.test/p.gif"><a href="https://a.test/story">Read the story</a><a href="javascript:alert(1)">Bad</a></body></html>';

test('A letter becomes plain text and safe links, without hidden text or pictures', () => {
  const l = readLetter({ from: '"Moon News" <Hi@Moon.test>', subject: 'Issue 4', html: HTML, created_at: '2026-12-01T10:00:00Z' });
  assert.deepEqual(l.from, { name: 'Moon News', address: 'hi@moon.test' }); assert.deepEqual(l.body.slice(0, 2), ['Hello reader.', 'Second part & more.']); assert.ok(!JSON.stringify(l).includes('secret') && !JSON.stringify(l).includes('p.gif'));
  assert.deepEqual(l.links, [{ text: 'Read the story', url: 'https://a.test/story' }]); assert.equal(l.confirm, undefined);
  assert.equal(readLetter({ from: 'a@b.test', subject: 'Please confirm your subscription', html: '<p>Hi</p><a href="https://b.test/c?t=1">Yes, confirm</a><a href="https://b.test/x">Home</a>' }).confirm, 'https://b.test/c?t=1');
  assert.deepEqual(readLetter({ from: 'a@b.test', subject: 'T', text: 'One\n\nTwo https://b.test/z' }).body, ['One', 'Two https://b.test/z']); assert.equal(sender('nobody'), null);
});
test('A private address: only signed mail gets in, only its reader can open it', async () => {
  const store = memory(), pair = await newPair(), token = newToken(), box = await call(mail, req('mail', 'POST', token, { pub: pair.pub }), store); assert.match(box.address, /^[a-z0-9]{12}@mail\.test$/);
  const data = { email_id: 'e1', to: ['Someone <' + box.address.toUpperCase() + '>'], created_at: new Date().toISOString() }; let fetched = 0; const get = async () => { fetched++; return { from: 'Moon <hi@moon.test>', subject: 'Issue 4', html: HTML }; };
  assert.equal((await call(mailIn, webhook(data, { alter: ' ' }), store, get)).status, 401); assert.equal((await call(mailIn, webhook(data, { secret: 'whsec_AAAA' }), store, get)).status, 401); assert.equal((await call(mailIn, webhook(data, { at: Date.now() - 6e5 }), store, get)).status, 401); assert.equal(fetched, 0);
  await call(mailIn, webhook(data), store, get); await call(mailIn, webhook(data), store, get); await call(mailIn, webhook({ ...data, email_id: 'e2', to: ['aaaaaaaaaaaa@mail.test'] }), store, get); assert.equal(fetched, 1);
  assert.ok(![...store.m.values()].some(v => /Hello|moon/i.test(v))); assert.equal((await call(mail, req('mail?box=' + box.id, 'GET', newToken()), store)).status, 404);
  const { letters } = await call(mail, req('mail?box=' + box.id, 'GET', token), store); assert.equal(letters.length, 1); const l = await openLetter(pair.priv, letters[0].data); assert.equal(l.title, 'Issue 4'); await assert.rejects(newPair().then(p => openLetter(p.priv, letters[0].data)));
  const p = toPost({ ...l, id: letters[0].id }, 0), sources = tidy([{ url: p.feed, name: 'Moon', via: 'email' }, { url: 'mail:nonsense' }]); assert.equal(sources.length, 1); assert.equal(buildBrief({ posts: [p], sources }).length, 1);
  await call(mail, req('mail?box=' + box.id, 'DELETE', token), store); assert.equal(store.m.size, 0); assert.ok((await call(mail, req('mail?box=' + box.id, 'GET', token), store)).gone);
  delete process.env.RESEND_API_KEY; assert.equal((await call(mail, req('mail'), store)).on, false); assert.equal((await call(mail, req('mail', 'POST', token, { pub: pair.pub }), store)).status, 404); process.env.RESEND_API_KEY = 'k';
});
test('Two devices that each made an address agree on one', () => {
  const D = mailbox => ({ sources: [], saved: [], settings: {}, shown: {}, places: {}, stats: {}, edition: null, mailbox }), a = D({ id: 'a', seen: ['x'] }), b = D({ id: 'b', seen: [] });
  assert.equal(merge(null, a, b).mailbox.id, 'a'); assert.equal(merge(null, b, a).mailbox.id, 'a'); assert.deepEqual(merge(null, a, D({ id: 'a', seen: ['y'] })).mailbox.seen, ['x', 'y']); assert.equal(merge(a, a, D(null)).mailbox, null);
});
test('The daily email waits for a confirmation, goes once a day, and stops from any email', async () => {
  const store = memory(), out = [], send = async m => { out.push(m); }, token = newToken(), sources = [{ url: 'https://a.test/f', name: 'A <b>' }, { url: 'mail:x@y.test' }, { url: 'javascript:1' }], ask = (m, b, t = token) => call(digest, req('digest', m, t, b), store, send), sub = { sources, hour: 7, zone: 'America/New_York', size: 10, words: [] };
  assert.ok((await ask('POST', { ...sub })).none); assert.equal((await ask('POST', { ...sub, email: 'nope', create: true })).status, 400);
  assert.equal((await ask('POST', { ...sub, email: 'Me@Mail.test', create: true })).on, false); assert.equal(out.length, 1); assert.equal((await ask('POST', { ...sub, email: 'me@mail.test', create: true }, newToken())).status, 429);
  const at = Date.parse('2026-12-30T12:05:00Z'), items = [{ title: 'Big <script>', link: 'https://a.test/1', summary: 'S', source: 'A', feed: 'https://a.test/f', why: 'Top post' }, { title: 'Clip', link: 'https://www.tiktok.com/x', summary: '', source: 'A', feed: 'https://a.test/f', why: 'Top post' }], go = now => run(store, { send, make: async s => { assert.equal(s.sources.length, 1); return items; }, now });
  assert.equal(await go(at), 0); const k = /#email-confirm=([\w.-]+)/.exec(out[0].text)[1];
  assert.equal((await digest(req('digest?go=confirm&k=' + k), store, send)).status, 303); assert.equal((await ask('GET')).on, false); // a scanner opening the link changes nothing
  assert.equal((await call(digest, req('digest?go=confirm&k=' + k.slice(0, -1) + '!', 'POST'), store, send)).status, 410); assert.ok((await call(digest, req('digest?go=confirm&k=' + k, 'POST'), store, send)).on);
  await ask('POST', { ...sub }); assert.equal((await ask('GET')).on, true);
  assert.equal(await go(at - 36e5), 0); assert.equal(await go(at), 1); assert.equal(await go(at + 36e5), 0); assert.equal(await go(at + 864e5), 1);
  const m = out.at(-1); assert.ok(m.html.includes('Big &lt;script&gt;') && !/<script|tiktok/.test(m.html)); const stop = /<(.+)>/.exec(m.headers['List-Unsubscribe'])[1];
  assert.ok((await call(digest, new Request(stop, { method: 'POST' }), store, send)).stopped); assert.equal(await go(at + 2 * 864e5), 0); assert.ok((await ask('GET')).none); assert.ok(![...store.m].some(([k, v]) => (k + v).includes('mail.test')));
});
test('Local time decides when the email is due', () => {
  const s = { on: true, hour: 23, zone: 'America/New_York' }; assert.deepEqual(local(s.zone, Date.parse('2026-12-31T04:30:00Z')), { day: '2026-12-30', hour: 23 }); assert.ok(due(s, Date.parse('2026-12-31T04:30:00Z'))); assert.ok(!due({ ...s, day: '2026-12-30' }, Date.parse('2026-12-31T04:30:00Z'))); assert.ok(!due({ ...s, hour: 7 }, Date.parse('2026-12-31T04:30:00Z')));
});
