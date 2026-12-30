// Local preview: node dev.js, then open http://localhost:4321. Netlify does not use this file.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import api, { config } from './netlify/functions/api.mjs';
import { handle } from './netlify/functions/sync.mjs';
const kept = new Map(); let tag = 0; // sync copies, in memory only
const store = { getWithMetadata: async k => kept.get(k) || null, set: async (k, data, o = {}) => { const c = kept.get(k); if ((o.onlyIfNew && c) || (o.onlyIfMatch && c?.etag !== o.onlyIfMatch)) return { modified: false }; kept.set(k, { data, etag: String(++tag), metadata: o.metadata || {} }); return { modified: true, etag: String(tag) }; } };
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', gz: 'application/gzip', webmanifest: 'application/manifest+json', woff2: 'font/woff2', png: 'image/png' };
const csp = /Content-Security-Policy = "(.*)"/.exec(await readFile(new URL('netlify.toml', import.meta.url), 'utf8'))[1];
http.createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (config.path.includes(path) || path === '/api/sync') {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await (path === '/api/sync' ? r => handle(r, store) : api)(new Request('http://localhost:4321' + req.url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    return res.writeHead(r.status, Object.fromEntries(r.headers)).end(await r.text());
  }
  const f = path === '/' ? '/index.html' : path;
  if (!/^\/(ocr\/|fonts\/)?[\w-]+(\.[\w-]+)+$/.test(f)) return res.writeHead(404).end();
  try { res.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] + '; charset=utf-8', 'content-security-policy': csp }).end(await readFile(new URL('public' + f, import.meta.url))); } catch { res.writeHead(404).end(); }
}).listen(4321, '127.0.0.1', () => console.log('http://localhost:4321'));
