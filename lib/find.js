// Finds a working feed for an organization, given its website and other public accounts.
import { get } from './net.js';
import { parseFeed, attrs } from './feed.js';
const DAY = 864e5;

export function feedLinks(html, base) {
  const out = [];
  for (const m of html.matchAll(/<link\s([^>]*)>/gi)) {
    const a = attrs(m[1]);
    if (!/alternate/i.test(a.rel || '') || !/(rss|atom)\+xml/i.test(a.type || '') || !a.href) continue;
    if (/comments/i.test(a.href + ' ' + (a.title || ''))) continue;
    try { out.push(new URL(a.href, base).href); } catch {}
  }
  // Many large sites only link to a page or file with "rss" in its address.
  for (const m of html.matchAll(/<a\s([^>]*)>/gi)) {
    const h = attrs(m[1]).href || '';
    if (/(\.rss|\/rss|\/feed|feed\.xml|rss\.xml|atom\.xml)\/?($|\?)/i.test(h)) try { out.push(new URL(h, base).href); } catch {}
  }
  return [...new Set(out)].slice(0, 6);
}
async function tryFeed(url, via) {
  try {
    const r = await get(url, { ms: 7000 }), f = parseFeed(r.text, r.url);
    return f && f.items.length ? { url: r.url, title: f.title, latest: f.latest, via, sample: f.items.slice(0, 2).map(i => i.title) } : null;
  } catch { return null; }
}
const PATHS = ['/feed/', '/rss.xml', '/rss', '/feed.xml', '/atom.xml', '/news/feed/', '/blog/feed/', '/news/rss.xml', '/index.xml'];
async function siteFeeds(site) {
  let page;
  try { page = await get(site, { ms: 7000 }); } catch { return []; }
  const direct = parseFeed(page.text, page.url);
  if (direct?.items.length) return [{ url: page.url, title: direct.title, latest: direct.latest, via: 'website', sample: direct.items.slice(0, 2).map(i => i.title) }];
  let found = (await Promise.all(feedLinks(page.text, page.url).map(u => tryFeed(u, 'website')))).filter(Boolean);
  if (!found.length) found = (await Promise.all(PATHS.map(p => tryFeed(new URL(p, page.url).href, 'website')))).filter(Boolean);
  return found;
}
export function rank(list) {
  const seen = new Set(), order = { website: 0, listed: 1, bluesky: 2, mastodon: 3 };
  const fresh = f => f.latest && Date.now() - f.latest < 45 * DAY ? 0 : 1;
  return list.filter(f => f && !seen.has(f.url) && seen.add(f.url)).sort((a, b) => fresh(a) - fresh(b) || order[a.via] - order[b.via]);
}
export async function findFeeds(m) {
  const jobs = [
    ...(m.feeds || []).slice(0, 3).map(u => tryFeed(u, 'listed')),
    ...(m.sites || []).slice(0, 3).map(siteFeeds),
    ...(m.bluesky || []).slice(0, 1).filter(h => /^[\w.-]+$/.test(h)).map(h => tryFeed(`https://bsky.app/profile/${h}/rss`, 'bluesky')),
    ...(m.mastodon || []).slice(0, 1).map(a => /^@?([\w.]+)@([\w.-]+)$/.exec(a)).filter(Boolean).map(x => tryFeed(`https://${x[2]}/@${x[1]}.rss`, 'mastodon')),
  ];
  return rank((await Promise.all(jobs)).flat());
}
// For accounts Wikidata does not know: try <handle>.com and friends, and accept a site only if it links back to the account.
export async function guessSite(net, handle) {
  const names = [...new Set([handle.replace(/[._]/g, ''), handle.replace(/[._]/g, '-')])].filter(n => /^[a-z0-9][a-z0-9-]+[a-z0-9]$/.test(n));
  const back = new RegExp((net === 'instagram' ? 'instagram\\.com/' : 'tiktok\\.com/@') + handle.replace(/\./g, '\\.') + '(?![\\w.])', 'i');
  const urls = names.flatMap(n => ['com', 'org'].map(t => `https://${n}.${t}/`));
  const hits = await Promise.all(urls.map(async u => { try { const r = await get(u, { ms: 8000 }); return back.test(r.text) ? r.url : null; } catch { return null; } }));
  return hits.find(Boolean) || null;
}
