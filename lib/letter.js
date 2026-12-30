// Turns a newsletter email into plain paragraphs and links. Pictures are dropped, and hidden tracking pixels with them.
import { parseHTML } from 'linkedom';
import { paragraphs, isVideo } from './feed.js';
const tidyText = s => String(s || '').replace(/[\u00ad\u034f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g, '').replace(/\s+/g, ' ').trim();
const CONFIRM = /\b(confirm|verify|activate|opt[- ]?in|complete (your )?(sign|subscription))/i;
export function sender(from) {
  const m = /^\s*(?:"?([^"<]*)"?\s*)?<?([^\s<>"]+@[^\s<>"]+)>?\s*$/.exec(String(from || '')); if (!m) return null;
  const address = m[2].toLowerCase().slice(0, 200); return { address, name: tidyText(m[1]).slice(0, 120) || address.split('@')[1] };
}
export function readLetter(mail) {
  const who = sender(mail.from); if (!who) return null;
  let body = [], links = [];
  if (mail.html) {
    const { document } = parseHTML(/<body/i.test(mail.html) ? mail.html : `<html><body>${mail.html}</body></html>`);
    for (const n of document.querySelectorAll('script,style,head,title,template,[hidden]')) n.remove();
    for (const n of document.querySelectorAll('[style]')) if (/display\s*:\s*none|max-height\s*:\s*0(px)?\s*(;|$)|font-size\s*:\s*0(px)?\s*(;|$)/i.test(n.getAttribute('style'))) n.remove();
    const seen = new Set();
    for (const a of document.querySelectorAll('a[href]')) {
      let url; try { url = new URL(a.getAttribute('href').trim()); } catch { continue; }
      const text = tidyText(a.textContent).slice(0, 120); if (!/^https?:$/.test(url.protocol) || !text || seen.has(url.href) || url.href.length > 3000 || isVideo(url.href)) continue;
      seen.add(url.href); links.push({ text, url: url.href });
    }
    body = paragraphs((document.body?.innerHTML || '').replace(/<\/(td|th|section|article|center|pre)>/gi, '</p>'));
  }
  if (!body.length && mail.text) {
    body = String(mail.text).split(/\n\s*\n/);
    if (!links.length) links = [...new Set(String(mail.text).match(/https?:\/\/[^\s<>")\]]+/g) || [])].map(url => ({ text: url.slice(0, 120), url }));
  }
  body = body.map(tidyText).filter((t, i, all) => t && t !== all[i - 1]);
  let len = 0; body = body.filter(t => (len += t.length) < 60000);
  const title = tidyText(mail.subject).slice(0, 300) || 'No subject';
  // A sign-up needs one click before the first issue arrives, so that link gets its own button.
  const asks = CONFIRM.test(title) || (len < 2500 && CONFIRM.test(body.join(' '))), confirm = asks ? links.find(l => CONFIRM.test(l.text)) || (/confirm|verify|activate/i.test(title) ? links.find(l => /confirm|verify|activate|token|opt-?in/i.test(l.url)) : null) : null;
  return { from: who, title, date: Math.min(Date.parse(mail.created_at) || Date.now(), Date.now()), body, links: links.slice(0, 60), ...(confirm ? { confirm: confirm.url } : {}) };
}
