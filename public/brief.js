// Builds the daily brief with fixed rules and no AI, so anyone can see why a story is there.
const H = 36e5, DAY = 24 * H;
const STOP = new Set('the and for with that this from are was were has have had its his her their they you your our who what when where why how new says said say will can could would should into over after before about more than not but all out off now one two first year years day days week today live video watch just here there been being also amid may get gets make makes top best news update full'.split(' '));
export const keyWords = t => new Set((t.toLowerCase().match(/[\p{L}\p{N}’']+/gu) || []).map(w => w.replace(/[’']s$/, '').replace(/[’']/g, '')).filter(w => w.length > 2 && !STOP.has(w)));

// Someone can follow a paper, its beats and its writers at once. That is one publisher, and one story, not several.
const publisher = p => { if (['bluesky', 'mastodon', 'email'].includes(p.via)) return p.feed; try { return new URL(p.link).hostname.replace(/^www\./, ''); } catch { return p.feed; } };
export const canonical = u => { try { const x = new URL(u); x.hash = ''; for (const k of [...x.searchParams.keys()]) if (/^(utm_|at_|mc_|partner$|emc$|rss$|smid$|cmpid$|ref$|traffic_source$)/i.test(k)) x.searchParams.delete(k); return x.href; } catch { return u; } };
// Keeps each article once, under the most specific source: the one that posts least.
export function once(posts, count) {
  const best = new Map();
  for (const p of posts) { const k = canonical(p.link), o = best.get(k); if (!o || (o.feed !== p.feed && (count.get(p.feed) || 0) < (count.get(o.feed) || 0))) best.set(k, p); }
  const keep = new Set(best.values()); return posts.filter(p => keep.has(p));
}
// Puts posts about the same story together when they come from different sources.
export function groupStories(items) {
  const list = items.slice(0, 700).map(it => ({ it, pub: publisher(it), w: keyWords(it.title) })), df = new Map();
  for (const { w } of list) for (const x of w) df.set(x, (df.get(x) || 0) + 1);
  const idf = x => Math.log(1 + list.length / df.get(x)), size = w => Math.sqrt([...w].reduce((s, x) => s + idf(x) ** 2, 0)) || 1;
  for (const l of list) l.n = size(l.w);
  const groups = [];
  for (const l of list) {
    let best = null, top = 0.4;
    for (const g of groups) {
      if (g.feeds.has(l.pub) || Math.abs(g.lead.it.date - l.it.date) > 2 * DAY) continue;
      let dot = 0, shared = 0;
      for (const x of l.w) if (g.lead.w.has(x)) { dot += idf(x) ** 2; shared++; }
      const sim = dot / (l.n * g.lead.n);
      if (shared >= 2 && sim > top) { top = sim; best = g; }
    }
    if (best) { best.feeds.add(l.pub); best.members.push(l.it); } else groups.push({ lead: l, feeds: new Set([l.pub]), members: [l.it] });
  }
  return groups.map(g => g.members);
}
export const clean = (t, src) => { let s = t.replace(/(\s+#[\p{L}\p{N}_]+)+\s*$/u, ''); for (const sep of [' | ', ' - ']) if (s.endsWith(sep + src)) s = s.slice(0, -(sep + src).length); return s || t; };
export const hidden = (p, words) => words.some(w => (p.title + ' ' + p.summary).toLowerCase().includes(w));

export function buildBrief({ posts, sources, size = 10, now = Date.now(), last = 0, words = [], shown = {} }) {
  const bySource = new Map(sources.map(s => [s.url, s]));
  const all = posts.filter(p => bySource.has(p.feed) && !(bySource.get(p.feed).mute > now) && !hidden(p, words));
  const recent = new Map();
  for (const p of all) if (now - p.date < 14 * DAY) recent.set(p.feed, (recent.get(p.feed) || 0) + 1);
  const ok = once(all, recent);
  const since = now - Math.max(24 * H, Math.min(72 * H, now - last));
  const fresh = ok.filter(p => p.date >= since).sort((a, b) => a.rank - b.rank || b.date - a.date);
  const out = [], used = new Set(), per = new Map();
  const add = (p, why, also = []) => {
    if (out.length >= size || used.has(p.link)) return false;
    used.add(p.link); per.set(p.feed, (per.get(p.feed) || 0) + 1);
    out.push({ ...p, why, also: also.map(({ body, ...a }) => a) });
    return true;
  };
  // 1. Stories several of your sources are covering.
  const shared = groupStories(fresh).filter(g => g.length > 1).sort((a, b) => b.length - a.length || b[0].date - a[0].date);
  for (const g of shared.slice(0, Math.ceil(size * 0.4))) {
    const lead = g.find(p => bySource.get(p.feed).pin) || g[0], rest = g.filter(p => p !== lead);
    if (add(lead, `In ${g.length} of your sources`, rest)) for (const r of rest) used.add(r.link);
  }
  const pick = (feed, list) => list.find(p => p.feed === feed && !used.has(p.link));
  // 2. Must-reads, 3. sources that rarely post, 4. everyone else, longest-waiting first.
  const waiting = [...sources].sort((a, b) => (shown[a.url] || 0) - (shown[b.url] || 0));
  const round = (list, why, pool = fresh) => { for (const s of list) { const p = pick(s.url, pool); if (p) add(p, why); } };
  round(waiting.filter(s => s.pin), 'Must-read');
  const rare = waiting.filter(s => !per.has(s.url) && (recent.get(s.url) || 0) <= 3);
  round(rare.filter(s => !s.pin), 'Rarely posts');
  // A weekly newsletter should not be missed after a few days away, and a source just added shows its latest issue once.
  const newest = ok.filter(p => p.date < since).sort((a, b) => b.date - a.date), isNew = s => !shown[s.url];
  round(rare.filter(s => !per.has(s.url) && !isNew(s)), 'Since you last looked', newest.filter(p => p.date > Math.max(last, shown[p.feed] || 0, now - 14 * DAY)));
  round(rare.filter(s => !per.has(s.url) && isNew(s)).slice(0, 3), 'Latest from a new source', newest.filter(p => p.date > now - 45 * DAY));
  round(waiting.filter(s => !per.has(s.url)), 'Top post');
  const cap = Math.max(2, Math.ceil(size / sources.length)); // a few sources may fill the brief, many share it
  for (let n = 2; n <= Math.min(cap, 5); n++) round(waiting.filter(s => (per.get(s.url) || 0) < n), 'Top post');
  if (out.length < Math.min(5, size)) round(waiting.filter(s => !per.has(s.url)), 'From this week', ok.filter(p => now - p.date < 7 * DAY).sort((a, b) => b.date - a.date));
  return out;
}
// The day turns over at 4 in the morning, local time.
export const editionKey = (now = new Date()) => { const d = new Date(now - 4 * H); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
export const minutes = items => Math.max(1, Math.round(items.reduce((s, i) => s + (i.title + ' ' + i.summary).split(' ').length, 0) / 220));

// Help for a list that has grown too long. Looks at each source's last two weeks and says why it might go.
export function trimAdvice({ posts, sources, errors = {}, stats = {}, now = Date.now() }) {
  const recent = posts.filter(p => now - p.date < 14 * DAY), newest = new Map(), n = new Map(), echoed = new Map();
  for (const p of posts) newest.set(p.feed, Math.max(newest.get(p.feed) || 0, p.date));
  for (const p of recent) n.set(p.feed, (n.get(p.feed) || 0) + 1);
  const narrow = new Set(once(recent, n)); // the same article, already followed through a narrower source
  for (const p of recent) if (!narrow.has(p)) echoed.set(p.feed, (echoed.get(p.feed) || 0) + 1);
  for (const g of groupStories([...narrow].sort((a, b) => b.date - a.date))) if (g.length > 1) for (const p of g) echoed.set(p.feed, (echoed.get(p.feed) || 0) + 1);
  return sources.map(s => {
    const list = recent.filter(p => p.feed === s.url), span = list.length ? Math.max(1, (now - Math.min(...list.map(p => p.date))) / DAY) : 14;
    const day = list.length / span, last = newest.get(s.url), [shown, opens] = stats[s.url] || [0, 0], share = list.length >= 4 ? (echoed.get(s.url) || 0) / list.length : 0;
    let why = '', group = 'keep';
    if (errors[s.url]) [group, why] = ['quiet', 'Its feed is not answering'];
    else if (!last || now - last > 90 * DAY) [group, why] = ['quiet', last ? 'Nothing new in over three months' : 'No dated posts'];
    else if (shown >= 5 && !opens) [group, why] = ['unopened', `In your brief ${shown} times, never opened`];
    else if (share >= 0.5) [group, why] = ['echo', `${Math.round(share * 100)}% of its stories also come from your other sources`];
    else if (day >= 15) [group, why] = ['loud', `About ${Math.round(day)} posts a day`];
    if (s.pin && group !== 'quiet') [group, why] = ['keep', ''];
    // Higher is better to keep: what someone opens counts most, then must-reads, then sources that say something of their own.
    return { source: s, day, group, why, score: (s.pin ? 100 : 0) + opens * 5 - (shown >= 5 && !opens ? 20 : 0) - share * 10 - Math.min(day, 50) / 10 - (group === 'quiet' ? 60 : 0) };
  });
}
export const shortlist = (advice, keep) => new Set([...advice].sort((a, b) => b.score - a.score).slice(keep).map(a => a.source.url));
