import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { blueskyHandle, parseText, readFiles, namesFromText } from '../public/import.js';
import { parseFeed } from '../lib/feed.js';
import http from 'node:http';
import { privateIp, get } from '../lib/net.js';
import { feedLinks, rank } from '../lib/find.js';
import { readMatches, orderSites, buildQuery } from '../public/match.js';
import { groupStories, buildBrief, editionKey } from '../public/brief.js';
import { readArticle } from '../lib/article.js';
import api from '../netlify/functions/api.mjs';

const ig = JSON.stringify({ relationships_following: [
  { title: '', string_list_data: [{ href: 'https://www.instagram.com/nasa', value: 'nasa', timestamp: 1 }] },
  { title: 'natgeo', string_list_data: [{ href: 'https://www.instagram.com/_u/natgeo', timestamp: 1 }] }] });
const tt = JSON.stringify({ 'Your Activity': { Follower: { FansList: [{ UserName: 'a_fan' }] }, Following: { Following: [{ Date: '2026-01-01', UserName: 'washingtonpost' }] } } });
test('Instagram JSON, old and new layouts', () => assert.deepEqual(parseText('following.json', ig).map(a => a.handle), ['nasa', 'natgeo']));
test('TikTok JSON, following only and never followers', () => assert.deepEqual(parseText('user_data_tiktok.json', tt), [{ net: 'tiktok', handle: 'washingtonpost' }]));
test('Instagram HTML', () => {
  const h = '<a href="https://www.instagram.com/_u/nasa">nasa</a>';
  assert.equal(parseText('x/following.html', h).length, 1);
  assert.equal(parseText('x/followers_1.html', h).length, 0);
});
test('ZIP export', async () => {
  const d = mkdtempSync('/tmp/fs-'); mkdirSync(d + '/connections/followers_and_following', { recursive: true });
  writeFileSync(d + '/connections/followers_and_following/following.json', ig + ' '.repeat(5000));
  writeFileSync(d + '/connections/followers_and_following/followers_1.json', '[]');
  execFileSync('python3', ['-m', 'zipfile', '-c', d + '/e.zip', d + '/connections'], { cwd: d });
  const r = await readFiles([new File([readFileSync(d + '/e.zip')], 'e.zip')]);
  assert.deepEqual(r.map(a => a.handle), ['nasa', 'natgeo']);
});
test('RSS and Atom', () => {
  const r = parseFeed('<?xml version="1.0"?><rss><channel><title>A &amp; B</title><item><title><![CDATA[Hi <b>there</b>]]></title><link>https://x.org/1</link><pubDate>Mon, 05 Jan 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;Tom &amp;amp; Jo&lt;/p&gt;</description></item><item><title>bad</title><link>javascript:alert(1)</link></item></channel></rss>', 'https://x.org');
  assert.equal(r.title, 'A & B'); assert.equal(r.items.length, 1); assert.equal(r.items[0].title, 'Hi there'); assert.equal(r.items[0].summary, 'Tom & Jo');
  const a = parseFeed('<feed xmlns="x"><title>T</title><entry><title>E</title><link rel="self" href="/no"/><link rel="alternate" href="/yes"/><published>2026-01-02T00:00:00Z</published></entry></feed>', 'https://y.org/f');
  assert.equal(a.items[0].link, 'https://y.org/yes');
  assert.equal(parseFeed('<html></html>', 'https://y.org'), null);
});
test('Feed links skip comment feeds', () => assert.deepEqual(feedLinks('<link rel="alternate" type="application/rss+xml" href="/feed"><link rel="alternate" type="application/rss+xml" href="/comments/feed">', 'https://z.org'), ['https://z.org/feed']));
test('Private addresses are refused', async () => {
  for (const i of ['127.0.0.1', '10.1.1.1', '192.168.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1', '2002:7f00:1::', '192.0.0.1']) assert.ok(privateIp(i), i);
  assert.ok(!privateIp('8.8.8.8')); assert.ok(!privateIp('192.0.66.2')); assert.ok(privateIp('192.0.2.1'));
  await assert.rejects(get('http://127.0.0.1:4321/')); await assert.rejects(get('http://localhost/')); await assert.rejects(get('file:///etc/passwd'));
});
test('Wikidata answer: best item wins, people are marked', () => {
  const w = 'http://www.wikidata.org/entity/', p = 'http://www.wikidata.org/prop/direct/';
  const b = (h, i, n, l, pr, v) => ({ h: { value: h }, i: { value: w + i }, n: { value: n }, l: { value: l }, p: { value: p + pr }, v: { value: v } });
  const r = readMatches('instagram', { results: { bindings: [b('nasa', 'Q1', '3', 'Minor', 'P31', w + 'Q43229'), b('nasa', 'Q2', '200', 'NASA', 'P856', 'https://www.nasa.gov'), b('x', 'Q3', '5', 'X', 'P31', w + 'Q5')] } });
  assert.equal(r[0].name, 'NASA'); assert.ok(r[1].person);
  assert.match(buildQuery('tiktok', ['a']), /P7085/);
});
test('A fresh Bluesky feed beats a stale website feed', () => assert.equal(rank([{ url: 'a', via: 'website', latest: 1 }, { url: 'b', via: 'bluesky', latest: Date.now() }])[0].url, 'b'));
test('Main site comes before archive and regional pages', () => assert.equal(orderSites(['http://proquest.umi.com/x?a=1', 'https://natgeo.co.id', 'https://natgeo.com'], 'natgeo')[0], 'https://natgeo.com'));
test('Names that resolve to this machine are refused at connect time', async () => {
  const s = http.createServer((q, r) => r.end('secret')).listen(80, '127.0.0.1'); await new Promise(r => s.on('listening', r).on('error', r));
  await assert.rejects(get('http://localtest.example.com.localhost/')); await assert.rejects(get('http://[::1]/')); await assert.rejects(get('http://2130706433/')); s.close();
});
test('API answers', async () => {
  const a = p => api(new Request('https://x.test' + p));
  assert.equal((await a('/api/nope')).status, 404);
  const bad = await a('/api/posts?url=nonsense'); assert.equal(bad.status, 200); assert.match(bad.headers.get('netlify-vary'), /^query/);
  const j = await bad.json(); assert.ok(j.error); assert.deepEqual(j.asked, ['nonsense']);
  assert.match((await (await a('/api/posts?url=http://169.254.169.254/latest/')).json()).error, /not allowed/);
  assert.equal((await api(new Request('https://x.test/api/guess', { method: 'POST', body: '{}' }))).status, 415);
});
test('Names from typing and from a pasted or photographed list', () => {
  assert.deepEqual(namesFromText('@NASA, https://www.instagram.com/npr/ met.museum'), ['nasa', 'npr', 'met.museum']);
  assert.deepEqual(namesFromText('nasa\nNASA\nFollowing\nnatgeo Following\nNational Geographic\n(O) jane_doe [Following]\nJane Doe\nRemove\n9:41'), ['nasa', 'natgeo', 'jane_doe']);
});
const H = 36e5, NOW = Date.UTC(2026, 11, 30, 15);
const post = (feed, title, h, rank = 0) => ({ feed, source: feed, title, summary: '', link: `https://${feed}/${title}`.replace(/ /g, '-'), date: NOW - h * H, rank });
test('The same story in several sources is grouped, unrelated ones are not', () => {
  const g = groupStories([post('a', 'Senate passes federal housing bill after long debate', 1), post('b', 'Federal housing bill passes Senate', 2), post('c', 'Museum opens new dinosaur hall', 2), post('a', 'Senate housing bill explained', 3), post('d', 'Storm closes mountain roads', 3), post('e', 'Lakers beat Celtics', 4)]);
  assert.deepEqual(g.filter(x => x.length > 1).map(x => x.map(p => p.feed)), [['a', 'b']]);
});
test('Brief: size limit, shared story first, must-read next, mutes and words respected', () => {
  const src = u => ({ url: u, name: u }), sources = [src('a'), src('b'), { ...src('c'), pin: true }, { ...src('d'), mute: NOW + H }, src('e')];
  const posts = [post('a', 'Senate passes federal housing bill', 1), post('b', 'Federal housing bill passes Senate', 2), post('c', 'Dinosaur hall opens', 3), post('d', 'Muted thing', 1), post('e', 'Celebrity gossip roundup', 1), post('e', 'Lakers beat Celtics', 5, 1), ...Array.from({ length: 30 }, (_, i) => post('a', `Alpha${i} bravo${i} charlie${i}`, 5, i + 1))];
  const b = buildBrief({ posts, sources, size: 5, now: NOW, words: ['gossip'] });
  assert.equal(b.length, 4); assert.equal(b[0].why, '2 of your sources have this'); assert.equal(b[0].also.length, 1); assert.equal(b[1].feed, 'c');
  assert.ok(!b.some(p => p.feed === 'd' || /gossip/.test(p.title))); assert.equal(new Set(b.map(p => p.link)).size, b.length); assert.ok(b.filter(p => p.feed === 'a').length <= 2);
  assert.deepEqual(buildBrief({ posts: [], sources, now: NOW }), []);
});
test('The day turns over at 4 in the morning', () => { assert.equal(editionKey(new Date(2026, 11, 31, 2)), '2026-12-30'); assert.equal(editionKey(new Date(2026, 11, 31, 5)), '2026-12-31'); });
test('Full text becomes plain paragraphs', () => {
  const long = 'word '.repeat(80), f = parseFeed(`<rss><channel><title>T</title><item><title>A</title><link>https://x.org/1</link><content:encoded><![CDATA[<p>${long}</p><script>bad()</script><p>${long}<b>end</b></p>]]></content:encoded></item></channel></rss>`, 'https://x.org');
  assert.equal(f.items[0].body.length, 2); assert.ok(!f.items[0].body.join().includes('bad'));
});
test('Podcast audio and pictures are found, video posts are left out', () => {
  const f = parseFeed('<rss><channel><title>P</title><item><title>Ep</title><enclosure url="https://cdn.org/a.mp3?x=1&amp;y=2" type="audio/mpeg" length="1"/><itunes:image href="https://cdn.org/a.jpg"/><pubDate>Mon, 05 Jan 2026 10:00:00 GMT</pubDate></item><item><title>V</title><link>https://x.org/v</link><enclosure url="javascript:alert(1)" type="video/mp4"/></item></channel></rss>', 'https://x.org');
  assert.equal(f.items[0].audio, 'https://cdn.org/a.mp3?x=1&y=2'); assert.equal(f.items[0].link, f.items[0].audio); assert.equal(f.items[0].image, 'https://cdn.org/a.jpg'); assert.equal(f.items.length, 1);
});
test('Articles become plain text, and paid ones are left alone', () => {
  const p = '<p>' + 'This sentence is part of a real article, with commas, and enough length. '.repeat(4) + '</p>';
  const r = readArticle(`<html><head><title>T</title></head><body><nav>Menu</nav><article><h1>T</h1>${p}${p.replace('real', 'long')}${p.replace('real', 'good')}<script>bad()</script></article></body></html>`, 'https://x.org');
  assert.equal(r.body.length, 3); assert.ok(!r.body.join().includes('bad()'));
  assert.deepEqual(readArticle('<script type="application/ld+json">{"isAccessibleForFree": false}</script>', 'https://x.org'), { paid: true });
});
test('Platform links are recognized and publishers are not', async () => {
  globalThis.document = { querySelector: () => ({}) }; const m = await import('../public/media.js');
  for (const u of ['https://www.youtube.com/watch?v=abcdefghijk', 'https://youtu.be/abcdefghijk', 'https://www.instagram.com/x', 'https://vm.tiktok.com/x', 'https://x.com/a']) assert.ok(m.isPlatform(u), u);
  for (const u of ['https://www.nasa.gov/a', 'https://netflix.com', 'https://notyoutube.com']) assert.ok(!m.isPlatform(u), u);
});

test('audio files on plain http are asked for over https', () => {
  const { items } = parseFeed('<rss><channel><title>B</title><item><title>E</title><enclosure url="http://a.test/e.mp3" type="audio/mpeg"/></item></channel></rss>', 'https://a.test/rss');
  assert.equal(items[0].audio, 'https://a.test/e.mp3');
});

test('Posts that are only a video are left out', () => {
  const it = l => `<item><title>T</title><link>${l}</link></item>`;
  const f = parseFeed(`<rss><channel><title>S</title>${['https://www.youtube.com/watch?v=abcdefghijk', 'https://www.bbc.co.uk/news/videos/c1', 'https://a.org/video/x', 'https://a.org/news/video-games-are-back', 'https://a.org/story'].map(it).join('')}</channel></rss>`, 'https://a.org/rss');
  assert.deepEqual(f.items.map(i => i.link), ['https://a.org/news/video-games-are-back', 'https://a.org/story']);
});

test('Writers, beats and newsletters turn into feed addresses', async () => {
  const { PUBS, writerFeed, newsletterFeed } = await import('../public/follow.js'), nyt = PUBS[0];
  const mh = 'https://www.nytimes.com/svc/collections/v1/publish/www.nytimes.com/by/maggie-haberman/rss.xml';
  assert.equal(writerFeed(nyt, 'Maggie Haberman').url, mh); assert.equal(writerFeed(PUBS[1], 'https://www.nytimes.com/by/maggie-haberman').url, mh);
  assert.equal(writerFeed(PUBS[1], 'George Monbiot').url, 'https://www.theguardian.com/profile/georgemonbiot/rss'); assert.equal(writerFeed(nyt, 'https://evil.test/x'), null);
  assert.ok(nyt.beats.some(b => b.url.endsWith('/Technology.xml')));
  for (const [a, b] of [['noahpinion', 'https://noahpinion.substack.com/feed'], ['@noahpinion', 'https://noahpinion.substack.com/feed'], ['https://substack.com/@noahpinion?x=1', 'https://noahpinion.substack.com/feed'], ['https://www.platformer.news/p/abc', 'https://www.platformer.news/feed'], ['Heather Cox Richardson', 'https://heathercoxrichardson.substack.com/feed']]) assert.equal(newsletterFeed(a), b);
});
test('A paper and its beats count as one source, and an article shows once under the narrower one', () => {
  const now = Date.now(), P = (feed, link, title, rank = 0) => ({ feed, link, title, rank, summary: '', date: now - 1e6, source: feed });
  const posts = [P('nyt', 'https://www.nytimes.com/a?partner=rss', 'Chip export rules tighten worldwide'), P('nyt', 'https://www.nytimes.com/b', 'Senate passes budget agreement tonight', 1), P('tech', 'https://www.nytimes.com/a', 'Chip export rules tighten worldwide'), P('tech2', 'https://www.nytimes.com/c', 'Chip export rules tighten worldwide analysis')];
  const b = buildBrief({ posts, sources: ['nyt', 'tech', 'tech2'].map(url => ({ url })), now });
  assert.ok(!b.some(p => /of your sources/.test(p.why))); assert.equal(b.filter(p => /\/a/.test(p.link)).length, 1); assert.equal(b.find(p => /\/a/.test(p.link)).feed, 'tech');
});

test('A slow newsletter shows once when added, and is not missed after days away', () => {
  const now = Date.now(), D = 864e5, p = (feed, days, n) => ({ feed, link: `https://${feed}.test/${n}`, title: `${feed} ${n}`, summary: '', rank: 0, date: now - days * D, source: feed });
  const sources = [{ url: 'news' }, { url: 'slow' }], posts = [p('news', 0.1, 1), p('slow', 12, 1)], has = o => buildBrief({ posts, sources, now, ...o }).some(x => x.feed === 'slow');
  assert.ok(has({})); assert.ok(!has({ shown: { slow: 1 }, last: now - D, size: 1 })); assert.ok(!has({ shown: { slow: 1, news: 1 }, last: now - D })); assert.ok(has({ shown: { slow: 1 }, last: now - 13 * D })); assert.ok(!has({ shown: { slow: now - 5 * D } }));
});

test('Two devices merge: additions combine, removals stick, a finished brief stays finished', async () => {
  const { merge } = await import('../public/merge.js'), S = (...u) => u.map(url => ({ url })), D = (sources, x = {}) => ({ sources, saved: [], settings: { size: 10 }, shown: {}, places: {}, stats: {}, edition: null, ...x });
  const urls = d => d.sources.map(s => s.url).join();
  assert.equal(urls(merge(null, D(S('a', 'b')), D(S('b', 'c')))), 'a,b,c');
  assert.equal(urls(merge(D(S('a', 'b')), D(S('a', 'b', 'x')), D(S('b')))), 'b,x'); assert.equal(urls(merge(D(S('a', 'b')), D(S('b')), D(S('a', 'b', 'y')))), 'b,y');
  assert.equal(merge(D([]), D([], { settings: { size: 10 } }), D([], { settings: { size: 5 } })).settings.size, 5);
  assert.ok(merge(D([], { edition: { key: 'k', at: 1 } }), D([], { edition: { key: 'k', at: 2 } }), D([], { edition: { key: 'k', at: 1, done: true } })).edition.done);
  assert.deepEqual(merge(D([]), D([], { stats: { a: [3, 1] } }), D([], { stats: { a: [2, 2] } })).stats.a, [3, 2]);
});
test('Sync: only the link opens the copy, stale writes are refused, deletion is remembered', async () => {
  const { keys, seal, open, newSecret, readSecret } = await import('../public/sync.js'), { handle } = await import('../netlify/functions/sync.mjs');
  const s = newSecret(), k = await keys(s), doc = { sources: [{ url: 'https://a.test/ünï' }] }; assert.equal(readSecret('https://x.test/#sync=' + s), s); assert.equal(readSecret('https://x.test/'), null);
  const text = await seal(k.lock, doc); assert.deepEqual(await open(k.lock, text), doc); assert.ok(!text.includes('a.test')); await assert.rejects(open((await keys(newSecret())).lock, text));
  const m = new Map(); let n = 0; const store = { getWithMetadata: async key => m.get(key) || null, set: async (key, data, o = {}) => { const c = m.get(key); if (o.onlyIfNew && c || o.onlyIfMatch && c?.etag !== o.onlyIfMatch) return { modified: false }; m.set(key, { data, etag: 't' + ++n, metadata: o.metadata || {} }); return { modified: true, etag: 't' + n }; } };
  const ask = async (method, body, token = k.token, h = {}) => { const r = await handle(new Request('https://x.test/api/sync', { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...h }, body: body && JSON.stringify(body) }), store); return { status: r.status, cors: r.headers.get('access-control-allow-origin'), ...(await r.json()) }; };
  assert.equal((await ask('GET', null, '')).status, 401); assert.ok((await ask('GET')).none); const { tag } = await ask('PUT', { data: text }); assert.ok(tag); assert.equal((await ask('PUT', { data: text })).status, 409);
  assert.ok((await ask('PUT', { data: text, tag })).tag); assert.equal((await ask('PUT', { data: text, tag })).status, 409); assert.equal((await ask('GET')).data, text); assert.ok(![...m.keys()].some(x => x.includes(k.token)));
  await ask('DELETE'); assert.ok((await ask('GET')).gone);
  assert.equal((await ask('GET', null, k.token, { origin: 'https://evil.test' })).cors, null); assert.equal((await ask('GET', null, k.token, { origin: 'capacitor://localhost' })).cors, 'capacitor://localhost');
});
test('Trimming points at quiet, unopened and very busy sources, never at must-reads', async () => {
  const { trimAdvice, shortlist } = await import('../public/brief.js'), now = Date.now(), D = 864e5, p = (feed, days, n) => ({ feed, link: `https://${feed}.test/${n}`, title: `${feed} subject ${n} ${feed}${n}`, summary: '', date: now - days * D });
  const posts = [p('old', 200, 1), ...Array.from({ length: 50 }, (_, i) => p('loud', i / 25, i)), ...Array.from({ length: 50 }, (_, i) => p('must', i / 25, i)), p('good', 1, 1), p('skip', 1, 1)];
  const a = trimAdvice({ posts, now, sources: ['old', 'loud', 'good', 'skip', 'dead'].map(url => ({ url })).concat({ url: 'must', pin: true }), errors: { dead: 'x' }, stats: { skip: [6, 0], good: [6, 4] } }), g = Object.fromEntries(a.map(x => [x.source.url, x.group]));
  assert.deepEqual(g, { old: 'quiet', loud: 'loud', good: 'keep', skip: 'unopened', dead: 'quiet', must: 'keep' }); const out = shortlist(a, 2); assert.ok(!out.has('must') && !out.has('good') && out.size === 4);
});

test('X export: account numbers, following only', () => {
  const js = 'window.YTD.following.part0 = [ { "following" : { "accountId" : "11348282", "userLink" : "https://twitter.com/intent/user?user_id=11348282" } } ]';
  assert.deepEqual(parseText('data/following.js', js), [{ net: 'x', handle: '11348282' }]);
  assert.deepEqual(parseText('data/follower.js', js.replaceAll('following', 'follower')), []); assert.match(buildQuery('x', ['1']), /pq:P6552/);
});
test('Bluesky names from a handle, a short name or a link', () => {
  assert.deepEqual(['@NPR.org', 'jay', 'https://bsky.app/profile/wired.com?x=1', 'two words'].map(blueskyHandle), ['npr.org', 'jay.bsky.social', 'wired.com', null]);
});
test('A ZIP64 archive opens', async () => {
  const d = mkdtempSync('/tmp/z64-'); execFileSync('python3', ['-I', '-c', `
import zipfile, sys
zipfile.ZIP64_LIMIT = 10; zipfile.ZIP_FILECOUNT_LIMIT = 1
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('data/tweets.js', 'x' * 500)
    z.writestr('data/following.js', 'window.YTD.following.part0 = [{"following":{"accountId":"807095"}}]')
`, d + '/x.zip']);
  assert.ok(readFileSync(d + '/x.zip').includes(Buffer.from([0x50, 0x4b, 6, 6])));
  assert.deepEqual(await readFiles([new File([readFileSync(d + '/x.zip')], 'x.zip')]), [{ net: 'x', handle: '807095' }]);
});
