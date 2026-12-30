// Everything a visitor has lives in this browser's storage.
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
export const isHttp = u => { try { return /^https?:$/.test(new URL(u).protocol); } catch { return false; } };
export const VIA = { listed: 'Website', website: 'Website', bluesky: 'Bluesky', mastodon: 'Mastodon', email: 'Email' };
const isSource = u => isHttp(u) || /^mail:[^\s@]+@[^\s@]+$/.test(u);
const VIDEO = /^https?:\/\/([\w-]+\.)*(youtube\.com|youtu\.be)\//i; // the app carries no video
export const tidy = list => {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter(s => s && isSource(s.url) && !VIDEO.test(s.url) && !seen.has(s.url) && seen.add(s.url)).slice(0, 2000)
    .map(s => ({ url: s.url, name: String(s.name || s.url).slice(0, 200), site: isHttp(s.site) ? s.site : '', via: VIA[s.via] ? s.via : 'website', pin: !!s.pin, mute: +s.mute || 0 }));
};
export const db = {
  sources: tidy(read('sources', [])), settings: { size: 10, words: [], ...read('settings', {}) },
  saved: read('saved', []), edition: read('edition', null), shown: read('shown', {}), missing: read('missing', []), stats: read('stats', {}), mailbox: read('mailbox', null), digest: read('digest', null), changed: () => {},
  setSources(list) { this.sources = tidy(list); write('sources', this.sources); this.changed(); },
  addSources(list) { this.setSources([...this.sources, ...list]); if (this.edition && !this.edition.done) this.set('edition', null); },
  set(k, v) { this[k] = v; write(k, v); this.changed(); },
  // Counts how often a source was shown in a brief and opened. Used only for trimming, on this person's own devices.
  count(feed, what) { const s = this.stats[feed] || [0, 0]; this.set('stats', { ...this.stats, [feed]: what === 'open' ? [s[0], s[1] + 1] : [s[0] + 1, s[1]] }); },
  snapshot() { return { sources: this.sources, saved: this.saved, settings: this.settings, shown: this.shown, places: read('places', {}), stats: this.stats, edition: this.edition, mailbox: this.mailbox, digest: this.digest }; },
  replace(doc) { const c = this.changed; this.changed = () => {}; try { this.setSources(doc.sources); for (const k of ['saved', 'settings', 'shown', 'edition', 'stats', 'mailbox', 'digest']) if (k in doc) this.set(k, doc[k]); write('places', doc.places || {}); } finally { this.changed = c; } },
};
// Once, for lists made before video was removed: say which sources went, and make today's brief again.
if (read('v', 1) < 2) {
  const old = read('sources', []), gone = Array.isArray(old) ? old.filter(s => s && VIDEO.test(s.url)).map(s => String(s.name).slice(0, 200)) : [];
  if (gone.length) { db.setSources(db.sources); db.set('missing', [...new Set([...db.missing, ...gone])]); }
  if (db.edition) db.set('edition', null);
  write('v', 2);
}
const squeeze = async (data, S) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new S('deflate-raw'))).arrayBuffer());
export const pack = async list => { let b = ''; for (const c of await squeeze(JSON.stringify(list.filter(s => isHttp(s.url)).map(s => [s.url, s.name, s.site, s.via, s.pin ? 1 : 0])), CompressionStream)) b += String.fromCharCode(c); return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unpack = async t => tidy(JSON.parse(new TextDecoder().decode(await squeeze(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), DecompressionStream))).map(([url, name, site, via, pin]) => ({ url, name, site, via, pin })));
