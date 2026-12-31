// Reads Instagram, TikTok and X data exports, and asks Bluesky for its public follow list. Runs in the browser, so the export never leaves it.
// Works out only who you follow. Everything else in the export is ignored.
const RESERVED = new Set(['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'tv', 'direct', 'about', 'legal']);

export function cleanHandle(s, net) {
  if (typeof s !== 'string') return null;
  const h = s.trim().replace(/^@/, '').toLowerCase();
  const ok = net === 'instagram' ? /^[a-z0-9._]{1,30}$/ : /^[\p{L}\p{N}._]{1,30}$/u;
  return ok.test(h) && !RESERVED.has(h) ? h : null;
}
const fromInstagramUrl = u => cleanHandle(/instagram\.com\/(?:_u\/)?([^/?#"]+)/i.exec(u || '')?.[1], 'instagram');

export function parseJson(data) {
  const out = [];
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 8) return;
    if (Array.isArray(node)) { for (const n of node) walk(n, depth + 1); return; }
    for (const [key, val] of Object.entries(node)) {
      if (key === 'relationships_following' && Array.isArray(val)) {
        for (const it of val) {
          const d = it?.string_list_data?.[0] || {};
          const h = cleanHandle(d.value, 'instagram') || fromInstagramUrl(d.href) || cleanHandle(it?.title, 'instagram');
          if (h) out.push({ net: 'instagram', handle: h });
        }
      } else if (/^following( ?list)?$/i.test(key) && Array.isArray(val)) {
        for (const it of val) {
          const h = cleanHandle(it?.UserName ?? it?.Username ?? it?.userName ?? it?.username, 'tiktok');
          if (h) out.push({ net: 'tiktok', handle: h });
        }
      } else walk(val, depth + 1);
    }
  };
  walk(data, 0);
  return out;
}

export function parseText(name, text) {
  const base = name.split('/').pop().toLowerCase();
  if (base.endsWith('.json')) {
    try { return parseJson(JSON.parse(text)); } catch { return []; }
  }
  // X lists the accounts you follow by number only. Wikidata knows the numbers of well-known accounts.
  if (/^following(-part\d+)?\.js$/.test(base)) {
    try { return JSON.parse(text.slice(text.indexOf('['))).map(e => String(e?.following?.accountId || '')).filter(id => /^\d{1,20}$/.test(id)).map(handle => ({ net: 'x', handle })); } catch { return []; }
  }
  // Only files named "following": the followers file has the same layout.
  if (!/^following(?!_hashtag)/.test(base)) return [];
  if (/\.html?$/.test(base)) {
    return [...text.matchAll(/href="(https?:\/\/(?:www\.)?instagram\.com\/[^"]+)"/gi)]
      .map(m => fromInstagramUrl(m[1])).filter(Boolean).map(handle => ({ net: 'instagram', handle }));
  }
  if (base.endsWith('.txt')) {
    return [...text.matchAll(/^\s*user ?name:\s*(\S+)/gim)]
      .map(m => cleanHandle(m[1], 'tiktok')).filter(Boolean).map(handle => ({ net: 'tiktok', handle }));
  }
  return [];
}

const wanted = n => {
  const b = n.split('/').pop().toLowerCase();
  return /^following(?!_hashtag).*\.(json|html?|txt)$/.test(b) || /^following(-part\d+)?\.js$/.test(b) || /^user_data.*\.json$/.test(b) || /tiktok.*\.json$/.test(b);
};

// Small ZIP reader. Opens only the files that can hold a follow list.
export async function readZip(blob) {
  const view = async (a, b) => new DataView(await blob.slice(a, b).arrayBuffer());
  const tailStart = Math.max(0, blob.size - 65557);
  const tail = await view(tailStart, blob.size);
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('That ZIP looks incomplete. Try downloading it again');
  let size = tail.getUint32(e + 12, true), start = tail.getUint32(e + 16, true);
  if (start === 0xffffffff || size === 0xffffffff || tail.getUint16(e + 10, true) === 0xffff) { // a very large ZIP keeps the real numbers elsewhere
    const bad = () => new Error('That ZIP looks incomplete. Try downloading it again');
    if (e < 20 || tail.getUint32(e - 20, true) !== 0x07064b50) throw bad();
    const at = Number(tail.getBigUint64(e - 12, true)), big = await view(at, at + 56);
    if (big.byteLength < 56 || big.getUint32(0, true) !== 0x06064b50) throw bad();
    size = Number(big.getBigUint64(40, true)); start = Number(big.getBigUint64(48, true));
  }
  const dir = await view(start, start + size), dec = new TextDecoder();
  const files = [];
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
    const nl = dir.getUint16(p + 28, true), xl = dir.getUint16(p + 30, true), cl = dir.getUint16(p + 32, true);
    const name = dec.decode(new Uint8Array(dir.buffer, p + 46, nl));
    if (wanted(name)) {
      const f = { name, method: dir.getUint16(p + 10, true), csize: dir.getUint32(p + 20, true), off: dir.getUint32(p + 42, true) };
      for (let x = p + 46 + nl, end = x + xl; x + 4 <= end; x += 4 + dir.getUint16(x + 2, true)) if (dir.getUint16(x, true) === 1) {
        let v = x + 4; const next = () => { const n = Number(dir.getBigUint64(v, true)); v += 8; return n; };
        if (dir.getUint32(p + 24, true) === 0xffffffff) next();
        if (f.csize === 0xffffffff) f.csize = next();
        if (f.off === 0xffffffff) f.off = next();
      }
      files.push(f);
    }
    p += 46 + nl + xl + cl;
  }
  const out = [];
  for (const f of files) {
    const h = await view(f.off, f.off + 30);
    const at = f.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    const body = blob.slice(at, at + f.csize);
    const text = f.method === 0 ? await body.text()
      : await new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    out.push({ name: f.name, text });
  }
  return out;
}

export async function readFiles(files) {
  const found = new Map();
  for (const f of files) {
    const parts = /\.zip$/i.test(f.name) ? await readZip(f) : [{ name: f.name, text: await f.text() }];
    for (const p of parts) for (const a of parseText(p.name, p.text)) found.set(a.net + ':' + a.handle, a);
  }
  return [...found.values()];
}

// Bluesky follows are public, so a handle is enough. The browser asks Bluesky directly.
export function blueskyHandle(t) {
  const h = t.trim().toLowerCase().replace(/^https?:\/\/bsky\.app\/profile\//, '').replace(/^@/, '').replace(/[/?#].*$/, '');
  return /^[a-z0-9-]+$/.test(h) ? h + '.bsky.social' : /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) ? h : null;
}
export async function blueskyFollows(actor, tell = () => {}) {
  const out = new Map(); let cursor = '';
  for (let page = 0; page < 100; page++) {
    const r = await fetch('https://public.api.bsky.app/xrpc/app.bsky.graph.getFollows?' + new URLSearchParams({ actor, limit: 100, ...(cursor && { cursor }) }));
    if (r.status === 400) throw new Error("We couldn't find that name on Bluesky. Check the spelling");
    if (!r.ok) throw new Error("Bluesky isn't answering right now. Try again in a bit");
    const j = await r.json();
    for (const f of j.follows || []) if (f.handle && f.handle !== 'handle.invalid') out.set(f.handle.toLowerCase(), { net: 'bluesky', handle: f.handle.toLowerCase(), name: f.displayName?.trim() || f.handle });
    tell(out.size); cursor = j.cursor; if (!cursor) break;
  }
  return [...out.values()];
}

// Account names from typed words, a pasted Following list, or text read from a screenshot.
// Lists show a name, then a display name, then a button. Names are always lowercase single words.
const UI = /\b(following|followers?|follow back|follow|friends?|remove|message|requested|verified|search|sort(ed)? by.*|see all|suggested.*|default|people|categories)\b/gi;
export function namesFromText(text, isList = false) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const out = new Set(), add = t => { const h = cleanHandle(t, 'instagram'); if (h && h.length > 1 && /[a-z]/.test(h)) out.add(h); };
  if (!isList && (lines.length < 4 || !lines.some(l => /\S\s+\S/.test(l) || l.search(UI) >= 0))) {
    for (const w of text.split(/[\s,;]+/)) add(w.replace(/^https?:\/\/(www\.)?(instagram|tiktok)\.com\/@?/i, '').replace(/[/?].*$/, ''));
  } else for (const l of lines) {
    const words = l.replace(UI, ' ').split(/\s+/).filter(w => (w.match(/[\p{L}\p{N}]/gu) || []).length > 1);
    const w = words.length === 1 ? words[0].replace(/^[^a-z0-9_.@]+|[^a-z0-9_]+$/gi, '') : '';
    if (/^@?[a-z0-9._]{2,30}$/.test(w)) add(w);
  }
  return [...out];
}
