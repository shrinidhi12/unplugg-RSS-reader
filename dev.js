// Local preview: node dev.js, then open http://localhost:4321. Netlify does not use this file.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import api, { config } from './netlify/functions/api.mjs';
import { handle } from './netlify/functions/sync.mjs';
import { handle as mail } from './netlify/functions/mail.mjs';
import { handle as mailIn } from './netlify/functions/mail-in.mjs';
import { handle as digest } from './netlify/functions/digest.mjs';
import { run } from './netlify/functions/digest-run.mjs';
import { memory, webhook } from './test/fake.js';
// Try the email features without a mail service: FAKE_MAIL=1 node dev.js. Post a letter as JSON to /dev/letter, and read what would be sent at /dev/sent.
const fake = !!process.env.FAKE_MAIL, sent = [], letters = new Map(), boxes = memory(), subs = memory(), send = async m => { sent.push(m); };
if (fake) Object.assign(process.env, { RESEND_API_KEY: 'dev', RESEND_WEBHOOK_SECRET: 'whsec_ZGV2', MAIL_DOMAIN: 'mail.test' });
const routes = { '/api/mail': r => mail(r, boxes), '/api/digest': r => digest(r, subs, send), ...(fake ? {
  '/dev/letter': async r => { const m = await r.json(), id = 'e' + letters.size; letters.set(id, m); return mailIn(webhook({ email_id: id, to: [m.to], created_at: new Date().toISOString() }), boxes, async i => letters.get(i)); },
  '/dev/run': async () => Response.json({ sent: await run(subs, { send, now: Date.now() + (+process.env.LATER || 0) }) }), '/dev/sent': async () => Response.json(sent) } : {}) };
const kept = new Map(); let tag = 0; // sync copies, in memory only
const store = { getWithMetadata: async k => kept.get(k) || null, set: async (k, data, o = {}) => { const c = kept.get(k); if ((o.onlyIfNew && c) || (o.onlyIfMatch && c?.etag !== o.onlyIfMatch)) return { modified: false }; kept.set(k, { data, etag: String(++tag), metadata: o.metadata || {} }); return { modified: true, etag: String(tag) }; } };
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', gz: 'application/gzip', webmanifest: 'application/manifest+json', woff2: 'font/woff2', png: 'image/png' };
const csp = /Content-Security-Policy = "(.*)"/.exec(await readFile(new URL('netlify.toml', import.meta.url), 'utf8'))[1];
http.createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (config.path.includes(path) || path === '/api/sync' || routes[path]) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await (routes[path] || (path === '/api/sync' ? r => handle(r, store) : api))(new Request('http://localhost:4321' + req.url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    return res.writeHead(r.status, Object.fromEntries(r.headers)).end(await r.text());
  }
  const f = path === '/' ? '/index.html' : path;
  if (!/^\/(ocr\/|fonts\/)?[\w-]+(\.[\w-]+)+$/.test(f)) return res.writeHead(404).end();
  try { res.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] + '; charset=utf-8', 'content-security-policy': csp }).end(await readFile(new URL('public' + f, import.meta.url))); } catch { res.writeHead(404).end(); }
}).listen(4321, '127.0.0.1', () => console.log('http://localhost:4321'));
