// Fetches public web pages only. Refuses private addresses (checked on the address actually connected to,
// and again on every redirect) and limits time and size.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import zlib from 'node:zlib';
import { isIP } from 'node:net';
const UA = 'FeedSwitcher/0.2 (RSS feed finder)';
const PROXIED = !!process.env.FEED_SWITCHER_PROXY; // local development behind a proxy only

export function privateIp(ip) {
  const a = ip.toLowerCase();
  if (a.includes(':')) {
    const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
    // 2002: and 64:ff9b: can carry a private IPv4 address inside, so they are refused too.
    return v4 ? privateIp(v4[1]) : !/^[23]/.test(a) || a.startsWith('2002:') || a.startsWith('2001:0:') || a.startsWith('2001::');
  }
  const [x, y] = a.split('.').map(Number);
  return x === 0 || x === 10 || x === 127 || x >= 224 || (x === 100 && y >= 64 && y < 128) || (x === 169 && y === 254) || (x === 172 && y >= 16 && y < 32) || (x === 192 && y === 168) || /^192\.0\.[02]\./.test(a) || (x === 198 && (y === 18 || y === 19));
}
const refuse = () => Object.assign(new Error('Address not allowed'), { code: 'EREFUSED_ADDRESS' });
function lookup(host, opts, cb) {
  dns.lookup(host, { ...opts, all: true }, (e, list) => {
    if (e) return cb(new Error('Site not found'));
    if (!list.length || list.some(i => privateIp(i.address))) return cb(refuse());
    opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
  });
}
export function checkUrl(u) {
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) throw refuse();
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) ? privateIp(host) : (!host.includes('.') || /\.(local|internal|localhost|lan|home|arpa)$/i.test(host))) throw refuse();
}
const once = (u, signal, max) => new Promise((ok, no) => {
  const mod = u.protocol === 'https:' ? https : http;
  const req = mod.request(u, {
    signal, ...(PROXIED ? {} : { lookup, agent: false }),
    headers: { 'user-agent': UA, 'accept-encoding': 'gzip, br, deflate', accept: 'application/rss+xml, application/atom+xml, application/xml, text/html;q=0.9, */*;q=0.5' },
  }, res => {
    const { statusCode: status, headers } = res;
    if (status < 200 || status >= 300) { res.destroy(); return ok({ status, headers }); }
    const enc = headers['content-encoding'];
    const unzip = enc === 'gzip' || enc === 'x-gzip' ? zlib.createGunzip() : enc === 'br' ? zlib.createBrotliDecompress() : enc === 'deflate' ? zlib.createInflate() : null;
    const body = unzip ? res.pipe(unzip) : res;
    const chunks = []; let n = 0;
    const done = () => ok({ status, headers, buf: Buffer.concat(chunks) });
    res.on('error', no); body.on('error', no); body.on('end', done);
    body.on('data', c => { chunks.push(c); n += c.length; if (n > max) { done(); res.destroy(); } });
  });
  req.on('error', no); req.end();
});
export async function get(url, { ms = 10000, max = 4e6 } = {}) {
  let u = new URL(url);
  const signal = AbortSignal.timeout(ms);
  try {
    for (let hop = 0; hop < 6; hop++) {
      checkUrl(u);
      const r = await once(u, signal, max);
      if (r.status >= 300 && r.status < 400 && r.headers.location) { u = new URL(r.headers.location, u); continue; }
      if (!r.buf) throw new Error('The site answered with error ' + r.status);
      const cs = /charset=["']?([\w-]+)/i.exec(r.headers['content-type'] || '')?.[1] || /^\s*<\?xml[^>]*encoding=["']([\w-]+)/i.exec(r.buf.subarray(0, 200).toString('latin1'))?.[1] || 'utf-8';
      let text; try { text = new TextDecoder(cs).decode(r.buf); } catch { text = r.buf.toString('utf8'); }
      return { url: u.href, text };
    }
  } catch (e) { throw signal.aborted ? new Error('The site took too long to answer') : e; }
  throw new Error('Too many redirects');
}
