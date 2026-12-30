import { findFeeds, guessSite } from '../../lib/find.js';
import { get } from '../../lib/net.js';
import { parseFeed } from '../../lib/feed.js';
import { readArticle } from '../../lib/article.js';
import { cors } from '../../lib/cors.js';

// Answers are the same for everyone, so Netlify's cache can serve them again without running this code.
// A site that fails is reported with status 200 and an error field: on a 5xx, Netlify's cache was seen answering with
// another address's stories. Each answer also says what was asked, and the page checks it.
const send = asked => (body, seconds, status = 200) => new Response(JSON.stringify({ ...body, asked }), { status, headers: {
  'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store',
  ...(seconds ? { 'cache-control': 'public, max-age=0, must-revalidate', 'netlify-cdn-cache-control': `public, durable, max-age=${seconds}` } : {}), 'netlify-vary': 'query,header=origin',
} });

const answer = async req => {
  const url = new URL(req.url), q = url.searchParams, reply = send([...q].filter(([k]) => k !== 'fresh').map(([, v]) => v).sort());
  try {
    if (req.method === 'GET' && url.pathname === '/api/posts') {
      const r = await get(q.get('url') || ''), f = parseFeed(r.text, r.url);
      return f ? reply({ title: f.title, items: f.items }, 900) : reply({ error: 'This address no longer returns a feed' }, 60);
    }
    if (req.method === 'GET' && url.pathname === '/api/find') {
      const list = (k, n) => q.getAll(k).slice(0, n).map(v => v.slice(0, 500));
      const feeds = await findFeeds({ sites: list('site', 3), feeds: list('feed', 3), bluesky: list('bluesky', 1), mastodon: list('mastodon', 1) });
      return reply({ feeds }, feeds.length ? 86400 : 600);
    }
    // One reader opened one story. Not kept in the shared cache.
    if (req.method === 'GET' && url.pathname === '/api/read') { const r = await get(q.get('url') || ''); return reply(readArticle(r.text, r.url)); }
    if (req.method === 'POST' && url.pathname === '/api/guess') {
      if (!/^application\/json/.test(req.headers.get('content-type') || '')) return reply({ error: 'Expected JSON' }, 0, 415);
      const b = await req.json(), handle = String(b.handle || '').toLowerCase();
      if (!/^[a-z0-9._]{2,30}$/.test(handle)) return reply({ site: null, feeds: [] });
      const site = await guessSite(b.net === 'tiktok' ? 'tiktok' : 'instagram', handle);
      return reply({ site, feeds: site ? await findFeeds({ sites: [site] }) : [] });
    }
    return reply({ error: 'Not found' }, 0, 404);
  } catch (e) { return reply({ error: e.code === 'ERR_INVALID_URL' ? 'That is not a web address' : e.message }, 0); }
};
export default async req => {
  const extra = cors(req); if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: extra });
  const r = await answer(req); for (const [k, v] of Object.entries(extra)) r.headers.set(k, v); return r;
};
export const config = {
  path: ['/api/posts', '/api/find', '/api/guess', '/api/read'],
  rateLimit: { windowLimit: 400, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
