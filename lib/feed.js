// Minimal RSS 2.0, RSS 1.0 and Atom parser. No dependencies.
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…' };
export const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
const raw = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>|([^<]+|<)/g, (m, c, t) => c !== undefined ? c : decode(t));
export const plain = s => decode(raw(s || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
// Full text as plain paragraphs, when a feed includes it.
export const paragraphs = s => decode(raw(s || '').replace(/<(script|style|figure|figcaption|svg|iframe|form)[\s\S]*?<\/\1>/gi, '').replace(/<\/(p|div|h[1-6]|li|blockquote|tr)>|<br\s*\/?>\s*<br\s*\/?>/gi, '\u0000').replace(/<[^>]*>/g, ' ')).split('\u0000').map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
const tag = (x, ...names) => {
  for (const n of names) {
    const m = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}\\s*>`, 'i').exec(x);
    if (m) return m[1];
  }
  return '';
};
export const attrs = s => Object.fromEntries([...s.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)].map(m => [m[1].toLowerCase(), decode(m[2] ?? m[3] ?? m[4])]));
const safe = (u, base) => { if (!u) return ''; try { const x = new URL(u.trim(), base); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };

// The app carries stories and podcasts, not video, so posts that are only a video are left out.
export const isVideo = u => /^https?:\/\/([\w-]+\.)*(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|twitch\.tv)\//i.test(u) || /^https?:\/\/[^/]+\/([^?#]*\/)?(videos?|shorts|watch)\//i.test(u);

export function parseFeed(xml, url) {
  const head = xml.slice(0, 3000);
  const atom = /<feed[\s>]/i.test(head);
  if (!atom && !/<(rss|rdf:RDF)[\s>]/i.test(head)) return null;
  const el = atom ? 'entry' : 'item';
  const blocks = [...xml.matchAll(new RegExp(`<${el}(?:\\s[^>]*)?>([\\s\\S]*?)</${el}\\s*>`, 'gi'))].map(m => m[1]);
  const first = xml.search(new RegExp(`<${el}[\\s>]`, 'i'));
  const items = blocks.slice(0, 50).map((b, n) => {
    let link = '';
    if (atom) {
      const ls = [...b.matchAll(/<link\s([^>]*)>/gi)].map(m => attrs(m[1]));
      link = (ls.find(l => (l.rel || 'alternate') === 'alternate') || ls[0])?.href || '';
    } else {
      link = plain(tag(b, 'link'));
      if (!link) { const g = plain(tag(b, 'guid')); if (/^https?:/.test(g)) link = g; }
    }
    const t = Date.parse(plain(tag(b, 'pubDate', 'published', 'dc:date', 'updated')));
    const text = plain(tag(b, 'description', 'summary', 'media:description', 'content:encoded', 'content'));
    let body = n < 25 ? paragraphs(tag(b, 'content:encoded', 'content', 'description')) : [];
    if (body.join(' ').length < 600) body = [];
    for (let i = 0, len = 0; i < body.length; i++) if ((len += body[i].length) > 15000) { body = body.slice(0, i); break; }
    const files = [...b.matchAll(/<(enclosure|media:content|media:thumbnail|itunes:image|link)\s([^>]*)>/gi)].map(m => ({ t: m[1].toLowerCase(), ...attrs(m[2]) })).filter(f => f.t !== 'link' || f.rel === 'enclosure');
    const pickFile = (re, medium) => safe(files.map(f => (re.test(f.type || '') || f.medium === medium) && (f.url || f.href)).find(Boolean) || '', url).replace(/^http:/, 'https:'); // the page may only load secure files
    const audio = pickFile(/^audio\//i, 'audio');
    const film = !audio && (files.some(f => f.t === 'enclosure' && /^video\//i.test(f.type || '')) || isVideo(safe(link, url)));
    const image = pickFile(/^image\/(jpe?g|png|webp|gif|avif)/i, 'image') || safe(files.find(f => f.t === 'media:thumbnail' || f.t === 'itunes:image')?.url || files.find(f => f.t === 'itunes:image')?.href || /<img\s[^>]*src=["']([^"']+)/i.exec(raw(tag(b, 'content:encoded', 'content', 'description')))?.[1] || '', url);
    const title = plain(tag(b, 'title')) || text.slice(0, 120) || 'Untitled post';
    return { title: title.slice(0, 300), link: safe(link, url), date: Number.isNaN(t) ? null : Math.min(t, Date.now()), summary: text === title ? '' : text.slice(0, 280), ...(body.length ? { body } : {}), ...(audio ? { audio } : {}), ...(film ? { film } : {}), ...(image ? { image } : {}) };
  }).map(i => i.link ? i : { ...i, link: i.audio || '' }).filter(i => i.link && !i.film);
  const dates = items.map(i => i.date).filter(Boolean);
  return { title: plain(tag(first < 0 ? xml : xml.slice(0, first), 'title')).slice(0, 150), items, latest: dates.length ? Math.max(...dates) : null };
}
