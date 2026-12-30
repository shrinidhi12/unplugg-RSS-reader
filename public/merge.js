// Merges what two devices did since they last agreed (base). A removal on one device removes it everywhere,
// and nothing is lost when both devices changed different things.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pick = (b, l, r, both) => same(l, r) ? l : same(l, b) ? r : same(r, b) ? l : both(l, r);
export function mergeList(base, local, remote, id, cap) {
  const m = x => new Map((x || []).map(i => [i[id], i])), B = m(base), L = m(local), R = m(remote), out = [];
  // This device's order first, then anything new from the other one.
  for (const k of new Set([...L.keys(), ...R.keys()])) { const v = pick(B.get(k), L.get(k), R.get(k), (l, r) => l || r); if (v) out.push(v); }
  return out.slice(0, cap);
}
export const mergeMap = (base = {}, local = {}, remote = {}, both) => Object.fromEntries([...new Set([...Object.keys(local), ...Object.keys(remote)])].map(k => [k, pick(base[k], local[k], remote[k], (l, r) => l === undefined ? r : r === undefined ? l : both(l, r))]).filter(([, v]) => v !== undefined));
const max = (a, b) => Math.max(a, b);
// Two devices that each made one agree on the same one, whichever does the merging.
const oneOf = (b, l, r, id, join = x => x) => pick(b ?? null, l ?? null, r ?? null, (x, y) => !x ? y : !y ? x : x[id] === y[id] ? join(x, y) : x[id] < y[id] ? x : y);
export function merge(base, local, remote) {
  const b = base || {}, l = local, r = remote;
  return {
    sources: mergeList(b.sources, l.sources, r.sources, 'url', 2000), saved: mergeList(b.saved, l.saved, r.saved, 'link', 200),
    settings: mergeMap(b.settings, l.settings, r.settings, x => x), shown: mergeMap(b.shown, l.shown, r.shown, max), places: mergeMap(b.places, l.places, r.places, max),
    stats: mergeMap(b.stats, l.stats, r.stats, (x, y) => [max(x[0], y[0]), max(x[1], y[1])]),
    mailbox: oneOf(b.mailbox, l.mailbox, r.mailbox, 'id', (x, y) => ({ ...x, seen: [...new Set([...x.seen, ...y.seen])].sort() })), digest: oneOf(b.digest, l.digest, r.digest, 'token'),
    // One brief a day on every device: a finished one stays finished, otherwise the newer day wins, then the one made first.
    edition: pick(b.edition ?? null, l.edition ?? null, r.edition ?? null, (x, y) => !x ? y : !y ? x : x.key !== y.key ? (x.at > y.at ? x : y) : x.done ? x : y.done ? y : x.at <= y.at ? x : y),
  };
}
// The same content reads the same whatever order it is in, so devices don't keep rewriting each other.
export const canon = d => JSON.stringify({ ...d, sources: [...(d.sources || [])].sort((a, b) => a.url < b.url ? -1 : 1), saved: (d.saved || []).map(s => s.link).sort() }, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
