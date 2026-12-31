// Matches account names to organizations with Wikidata. Runs in the browser, so the names you follow go
// straight to Wikidata and never pass through this site's server.
const HANDLE_PROP = { instagram: 'P2003', tiktok: 'P7085', bluesky: 'P12361' };

export function buildQuery(net, handles, prop = HANDLE_PROP[net]) {
  const v = handles.map(h => JSON.stringify(h)).join(' ');
  // X exports hold account numbers, which Wikidata keeps next to the account name.
  const link = net === 'x' ? '?st pq:P6552 ?h ; ps:P2002 ?u . ?i p:P2002 ?st .' : `?i wdt:${prop} ?h .`;
  return `SELECT ?h ?i ?n ?l ?p ?v ${net === 'x' ? '?u ' : ''}WHERE {
  VALUES ?h { ${v} } ${link} ?i wikibase:sitelinks ?n .
  OPTIONAL { ?i rdfs:label ?l . FILTER(LANG(?l) IN ("en","mul")) }
  OPTIONAL { VALUES ?p { wdt:P856 wdt:P1019 wdt:P12361 wdt:P4033 wdt:P31 } ?i ?p ?v . }
}`;
}
export function readMatches(net, json) {
  const items = new Map();
  for (const b of json.results.bindings) {
    const k = b.h.value + '|' + b.i.value;
    const m = items.get(k) || items.set(k, { net, handle: b.h.value, id: b.i.value.split('/').pop(), name: b.h.value, size: +b.n.value, sites: [], feeds: [], bluesky: [], mastodon: [], person: false }).get(k);
    if (b.l) m.name = b.l.value;
    if (b.u) m.user = b.u.value;
    if (!b.p || !b.v) continue;
    const p = b.p.value.split('/').pop(), v = b.v.value;
    const list = { P856: 'sites', P1019: 'feeds', P12361: 'bluesky', P4033: 'mastodon' }[p];
    if (list && !m[list].includes(v)) m[list].push(v);
    if (p === 'P31' && v.endsWith('/Q5')) m.person = true;
  }
  const best = new Map();
  const score = m => (m.sites.length || m.feeds.length ? 1e6 : 0) + m.size;
  for (const m of items.values()) if (!best.has(m.handle) || score(m) > score(best.get(m.handle))) best.set(m.handle, m);
  return [...best.values()].map(m => ({ ...m, sites: orderSites(m.sites, m.handle) }));
}
async function ask(net, handles, prop) {
  for (let tries = 0; ; tries++) {
    const r = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST', body: new URLSearchParams({ query: buildQuery(net, handles, prop) }), headers: { accept: 'application/sparql-results+json' },
    });
    if (r.ok) return readMatches(net, await r.json());
    if (tries === 2 || (r.status !== 429 && r.status < 500)) throw new Error('Wikidata is swamped right now');
    await new Promise(z => setTimeout(z, Math.min(30, +r.headers.get('retry-after') || 5) * 1000));
  }
}
export async function match(net, handles) {
  if (net === 'any') { // typed, pasted or read from a screenshot: could be either app
    const a = await ask('any', handles, HANDLE_PROP.instagram), rest = handles.filter(h => !a.some(m => m.handle === h));
    return rest.length ? [...a, ...await ask('any', rest, HANDLE_PROP.tiktok)] : a;
  }
  const sure = await ask(net, handles);
  // Wikidata lists fewer TikTok names than Instagram names, and large organizations mostly use one name
  // everywhere. Such matches are marked "likely" so the person can check them.
  const rest = net === 'tiktok' ? handles.filter(h => !sure.some(m => m.handle === h)) : [];
  const likely = rest.length ? await ask(net, rest, HANDLE_PROP.instagram) : [];
  return [...sure, ...likely.filter(m => !m.person && m.size >= 10).map(m => ({ ...m, likely: true }))];
}
// Main pages on the organization's own domain first; Wikidata also lists regional editions and archive pages.
export function orderSites(sites, handle) {
  const score = u => { try { const x = new URL(u); return (x.pathname === '/' && !x.search ? 2 : 0) + (/\.(com|org|gov|int|edu)$/.test(x.hostname) ? 1 : 0) + (x.hostname.split('.').includes(handle) ? 2 : 0) + (x.protocol === 'https:' ? 0.5 : 0); } catch { return -1; } };
  return [...sites].sort((a, b) => score(b) - score(a));
}

