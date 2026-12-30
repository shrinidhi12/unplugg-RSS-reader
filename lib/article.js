// Pulls the text of a public article out of its page, as plain paragraphs. Pages marked as paid are left alone.
import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';
export function readArticle(html, url) {
  if (/"isAccessibleForFree"\s*:\s*"?false/i.test(html)) return { paid: true };
  const { document } = parseHTML(html);
  const a = new Readability(document, { charThreshold: 400 }).parse();
  if (!a) return { body: [] };
  const body = [];
  for (const n of parseHTML(`<html><body>${a.content}</body></html>`).document.querySelectorAll('p,h2,h3,li,blockquote,pre')) {
    if (n.querySelector('p') || n.closest('figure')) continue;
    const t = n.textContent.replace(/\s+/g, ' ').trim(); if (t && t !== body.at(-1)) body.push(t);
  }
  let len = 0; const kept = body.filter(t => (len += t.length) < 60000);
  return len < 400 ? { body: [] } : { body: kept, by: (a.byline || '').replace(/\s+/g, ' ').trim().slice(0, 120) };
}
