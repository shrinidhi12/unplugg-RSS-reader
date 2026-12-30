// The optional daily email: the same brief the app shows, made with the same rules.
import { get } from './net.js';
import { parseFeed } from './feed.js';
import { buildBrief, clean, minutes } from '../public/brief.js';
import { domain, limit } from './mail.js';
export const HOME = process.env.URL || 'https://unplugg-feeds.netlify.app';
const SOCIAL = /(^|\.)(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|facebook\.com|threads\.(net|com)|x\.com|twitter\.com|t\.co|reddit\.com|linkedin\.com|pinterest\.com|bsky\.app|twitch\.tv)$/i;
const x = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const goodZone = z => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return typeof z === 'string' && z.length < 60; } catch { return false; } };
export function local(zone, now = Date.now()) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(i => [i.type, i.value])); return { day: `${p.year}-${p.month}-${p.day}`, hour: +p.hour }; }
// Due from the chosen hour on. A run that was missed is made up for within five hours, then left for the next day.
export const due = (s, now = Date.now()) => { const l = local(s.zone, now); return !!s.on && s.day !== l.day && l.hour >= s.hour && l.hour < s.hour + 5; };
export async function makeDigest(s, now = Date.now(), fetchFeed = get) {
  const posts = [], list = [...s.sources]; let i = 0;
  await Promise.all(Array.from({ length: 10 }, async () => { while (i < list.length) { const f = list[i++]; try { const r = await fetchFeed(f.url), p = parseFeed(r.text, r.url); (p?.items || []).forEach((it, rank) => { if (it.date) posts.push({ ...it, body: undefined, title: clean(it.title, f.name), rank, source: f.name, feed: f.url, via: f.via }); }); } catch {} } }));
  return buildBrief({ posts: posts.sort((a, b) => b.date - a.date), sources: s.sources, size: s.size, now, last: s.last || 0, words: s.words, shown: s.shown || {} });
}
const place = u => { try { const h = new URL(u).hostname; return SOCIAL.test(h) ? '' : u; } catch { return ''; } };
const shell = (inner, foot) => `<!doctype html><html lang="en"><body style="margin:0;background:#f2ecdd;color:#14142b;font:17px/1.5 Arial,Helvetica,sans-serif"><div style="max-width:600px;margin:0 auto;padding:28px 18px">${inner}<p style="margin-top:32px;padding-top:14px;border-top:2px solid #14142b;font-size:14px">${foot}</p></div></body></html>`;
const button = (href, t) => `<a href="${x(href)}" style="display:inline-block;background:#2536c9;color:#fff;font-weight:bold;padding:12px 20px;text-decoration:none">${x(t)}</a>`;
export function digestMail(s, key, items, now = Date.now()) {
  const day = new Intl.DateTimeFormat('en-US', { timeZone: s.zone, weekday: 'long', month: 'long', day: 'numeric' }).format(now), stop = `${key}.${s.stop}`, page = `${HOME}/#email-stop=${stop}`;
  const n = `${items.length} ${items.length === 1 ? 'story' : 'stories'}, about ${minutes(items)} ${minutes(items) === 1 ? 'minute' : 'minutes'} to skim.`;
  const html = items.map(i => { const u = i.via === 'mastodon' || i.via === 'bluesky' ? '' : place(i.link); return `<div style="padding:16px 0;border-top:1px solid #cfc7b2"><div style="font-size:14px;color:#55556b">${x(i.why)}. ${x(i.source)}</div><div style="font-size:19px;font-weight:bold;margin:4px 0">${u ? `<a href="${x(u)}" style="color:#2536c9">${x(i.title)}</a>` : x(i.title)}</div>${i.summary ? `<div>${x(i.summary)}</div>` : ''}</div>`; }).join('');
  return { to: s.email, subject: `Your brief for ${day}`, key: `digest-${key.slice(0, 24)}-${local(s.zone, now).day}`,
    html: shell(`<h1 style="font-size:28px;margin:0 0 4px">Your daily brief</h1><p style="margin:0 0 18px">${x(day)}. ${n}</p>${html}<h2 style="font-size:24px;color:#2536c9">The end.</h2><p>That's everything for today. Go enjoy it.</p>`, `You asked for this email at <a href="${HOME}" style="color:#2536c9">Unplugg Feeds</a>. <a href="${x(page)}" style="color:#2536c9">Stop these emails</a>`),
    text: `Your daily brief\n${day}. ${n}\n\n${items.map(i => `${i.title}\n${i.source}\n${i.summary || ''}\n${i.via === 'mastodon' || i.via === 'bluesky' ? '' : place(i.link)}`).join('\n\n')}\n\nThe end.\n\nStop these emails: ${page}`,
    headers: { 'List-Unsubscribe': `<${HOME}/api/digest?go=stop&k=${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
}
export function confirmMail(s, key) {
  const u = `${HOME}/#email-confirm=${key}.${s.confirm}`;
  return { to: s.email, subject: 'Confirm your daily brief', key: `confirm-${s.confirm}`, html: shell(`<h1 style="font-size:28px">One click to confirm</h1><p>Someone, hopefully you, asked for a daily brief at this address. Nothing is sent until you confirm.</p><p>${button(u, 'Confirm my daily brief')}</p>`, "If this wasn't you, ignore this email. The request is deleted after two days."), text: `Someone, hopefully you, asked for a daily brief at this address. Confirm here:\n${u}\n\nIf this wasn't you, ignore this email. The request is deleted after two days.` };
}
export const room = () => limit('DIGEST_MAX', 40);
