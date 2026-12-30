import { readFiles, namesFromText } from './import.js';
import { match } from './match.js';
import { namesFromImages } from './ocr.js';
import { buildBrief, clean, editionKey, hidden, minutes, shortlist, trimAdvice } from './brief.js';
import { makeSync, newSecret, readSecret } from './sync.js';
import { qrcode } from './qrcode.js';
import { db, isHttp, pack, unpack, tidy, VIA } from './store.js';
import { isPlatform, kind, playAudio, siteName } from './media.js';
import starter from './starter.js';
import { ask, closeBox, isMail, newToken, openBox, readBox, toPost } from './letters.js';
import { openIntro } from './intro.js';
import { PUBS, writerFeed, newsletterFeed } from './follow.js';

// The phone apps carry their own copy of these pages and ask the website for feeds.
const HOME = 'https://unplugg-feeds.netlify.app', SITE = globalThis.Capacitor?.isNativePlatform?.() ? HOME : '';
const $ = s => document.querySelector(s);
const el = (t, props = {}, ...kids) => { const e = Object.assign(document.createElement(t), props); e.append(...kids.filter(k => k != null)); return e; };
const many = (n, s, p = s + 's') => `${n.toLocaleString()} ${n === 1 ? s : p}`;
const DAY = 864e5;
const ago = t => { if (!t) return 'no dates given'; const d = Math.floor((Date.now() - t) / DAY); return d < 1 ? 'posted today' : d < 60 ? `last post ${many(d, 'day')} ago` : `last post ${new Date(t).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`; };
const when = t => !t ? 'recently' : Date.now() - t < DAY ? new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : new Date(t).toLocaleDateString(undefined, Date.now() - t < 6 * DAY ? { weekday: 'long' } : { month: 'long', day: 'numeric' });
async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await fn(list[i++]); })); }
const call = async (path, body) => {
  const asked = JSON.stringify([...new URLSearchParams(path.split('?')[1] || '')].map(([, v]) => v).sort());
  for (let tries = 0, fresh = ''; ; tries++) {
    const r = await fetch(SITE + '/api/' + path + fresh, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
    if (r.status === 429 && tries < 4) { await new Promise(z => setTimeout(z, 20000)); continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || 'Something went wrong');
    // A cache once answered with another source's stories. Never show those: ask again, past the cache.
    if (JSON.stringify(j.asked) !== asked) { if (fresh) throw new Error('The answer was for another source'); fresh = '&fresh=' + Date.now(); continue; }
    return j;
  }
};
const find = m => {
  const q = new URLSearchParams();
  for (const [k, key, n] of [['site', 'sites', 3], ['feed', 'feeds', 3], ['bluesky', 'bluesky', 1], ['mastodon', 'mastodon', 1]]) for (const v of (m[key] || []).slice(0, n)) q.append(k, v);
  return [...q].length ? call('find?' + q).then(r => r.feeds) : [];
};
const lookAt = a => { a = a.trim(); return find({ sites: [/^https?:\/\//i.test(a) ? a : 'https://' + a] }); };

// --- Screens
const SCREENS = ['welcome', 'new', 'begin', 'pick', 'follow', 'trim', 'export', 'work', 'brief', 'off', 'all', 'saved', 'sources', 'privacy'];
const open = { new: openIntro, brief: openBrief, all: openAll, saved: openSaved, sources: openSources, pick: countPicks, follow: openFollow, trim: openTrim };
function go(name) { if (location.hash === '#' + name) route(); else location.hash = name; }
function route() {
  const h = location.hash.slice(1);
  if (/^feed=/.test(h)) return openShared(h.slice(5));
  if (/^sync=/.test(h)) return openInvite(h);
  if (/^email-(confirm|stop)=/.test(h)) return openEmailLink(h);
  let s = SCREENS.includes(h) ? h : db.sources.length ? 'brief' : 'welcome';
  if (!db.sources.length && ['brief', 'all', 'off'].includes(s)) s = 'welcome';
  if (s === 'work' && !busy && !found.length) s = 'welcome';
  for (const id of SCREENS) $('#' + id).hidden = id !== s;
  $('nav').hidden = !db.sources.length || s === 'off';
  for (const a of document.querySelectorAll('nav a')) a.toggleAttribute('aria-current', a.hash === '#' + s);
  scrollTo(0, 0); open[s]?.();
}
addEventListener('hashchange', route);

// --- Choosing sources
let found = [], noFeed = [], unknown = [], busy = false;
const groups = starter.reduce((g, m) => g.set(m.group, [...(g.get(m.group) || []), m]), new Map());
for (const [name, list] of groups) $('#picks').append(el('h2', { textContent: name }), el('div', { className: 'chips' }, ...list.map(m => el('label', {}, el('input', { type: 'checkbox', value: m.id }), m.name))));
const picks = () => { const ids = new Set([...document.querySelectorAll('#picks :checked')].map(c => c.value)); return starter.filter(m => ids.has(m.id)); };
function countPicks() { const n = picks().length + namesFromText($('#names').value).length; $('#pick-count').textContent = n ? `${n} chosen` : ''; $('#go').disabled = !n; }
$('#picks').onchange = $('#names').oninput = countPicks;
$('#start').onsubmit = e => {
  e.preventDefault();
  const picked = picks().map(m => ({ ...m, label: m.name, net: 'any', person: false, sites: m.sites || [] }));
  const names = namesFromText($('#names').value).filter(h => !picked.some(m => m.handle === h));
  run(() => names.map(handle => ({ net: 'any', handle })), picked);
};
$('#shots').onchange = async e => {
  const files = [...e.target.files], tell = t => { $('#shot-status').textContent = t; }; e.target.value = '';
  if (!files.length) return;
  $('#go').disabled = $('#shots').disabled = true;
  try {
    const names = await namesFromImages(files, tell);
    if (names.length) $('#names').value = [...new Set([...namesFromText($('#names').value), ...names])].join(', ');
    tell(names.length ? `Read ${many(names.length, 'name')} from ${many(files.length, 'screenshot')}. Fix any that look wrong, or add more.` : 'No account names could be read. Use a screenshot of the Following list itself.');
  } catch (x) { tell('Could not read that image: ' + x.message + '.'); } finally { $('#shots').disabled = false; countPicks(); }
};
$('.to-names').onclick = () => { $('#more').open = true; };
const drop = $('#drop');
for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); });
for (const t of ['dragleave', 'drop']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); });
drop.addEventListener('drop', e => take([...e.dataTransfer.files]));
$('#file').onchange = e => { const f = [...e.target.files]; e.target.value = ''; take(f); };
async function take(files) {
  if (!files.length) return;
  if (/\.(opml|xml)$/i.test(files[0].name)) {
    const doc = new DOMParser().parseFromString(await files[0].text(), 'text/xml');
    const list = tidy([...doc.querySelectorAll('outline[xmlUrl]')].map(o => ({ url: o.getAttribute('xmlUrl'), name: o.getAttribute('title') || o.getAttribute('text'), site: o.getAttribute('htmlUrl') })));
    if (list.length) { db.addSources(list); go('brief'); } else fail('There are no feeds in that OPML file.');
    return;
  }
  run(() => readFiles(files));
}
const say = t => { $('#status').textContent = t; };
const progress = (v, max) => { const b = $('#bar'); b.hidden = v === null; if (v !== null) { b.max = max || 1; b.value = v; } };
function fail(t) { found = found.length ? found : [{}]; go('work'); $('#work-title').textContent = 'That did not work'; $('#results').hidden = true; progress(null); say(t); found = []; }

// Tapping goes straight to the brief. An export can hold hundreds of accounts, so it gets a review first.
async function run(getAccounts, picked) {
  if (busy) return;
  busy = true; found = []; noFeed = []; unknown = [];
  $('#work-title').textContent = 'Finding your sources'; $('#results').hidden = true; progress(0, 1); say(picked ? '' : 'Reading your file.'); go('work');
  try {
    const accounts = await getAccounts();
    if (!accounts.length && !picked?.length) return fail('There is no list of followed accounts in that file. For Instagram, the export must include "Followers and following". For TikTok, choose all data.');
    const matches = [...(picked || [])]; let done = 0;
    if (accounts.length) say(`Checking which of ${many(accounts.length, 'account')} are organizations or public figures.`);
    for (const net of ['any', 'instagram', 'tiktok']) {
      const hs = accounts.filter(a => a.net === net).map(a => a.handle);
      for (let i = 0; i < hs.length; i += 100) { const part = hs.slice(i, i + 100); matches.push(...await match(net, part)); progress(done += part.length, accounts.length); }
    }
    const known = new Set(matches.map(m => m.net + ':' + m.handle));
    unknown = accounts.filter(a => !known.has(a.net + ':' + a.handle));
    const orgs = new Map(); // the same organization on both networks is one entry
    for (const m of matches) { const o = orgs.get(m.id); if (o) { o.accounts.push(m); o.likely = o.likely && m.likely; } else orgs.set(m.id, { ...m, accounts: [m] }); }
    // Feeds already checked for the ready-made list help imported accounts too. Some leagues have no feed, so a newsroom covers them.
    if (!picked) for (const m of orgs.values()) { const s = starter.find(x => x.id === m.id || x.for === m.id); if (s) { m.feeds = [...(s.feeds || []), ...(m.feeds || [])]; if (s.for === m.id) m.name = s.name; } }
    const list = [...orgs.values()].sort((a, b) => a.person - b.person || b.size - a.size);
    done = 0; progress(0, list.length);
    await pool(list, 8, async m => {
      let feeds = []; try { feeds = await find(m); } catch {}
      if (feeds.length) found.push({ ...m, feeds, pick: 0, on: !m.likely && (!feeds[0].latest || Date.now() - feeds[0].latest < 365 * DAY) }); else noFeed.push(m);
      say(`Found ${m.name}. ${++done} of ${list.length}.`); progress(done, list.length);
    });
    if (picked) {
      const missing = [...noFeed.map(m => m.name), ...unknown.map(a => '@' + a.handle)];
      if (!found.length) return fail(`No feeds turned up for ${missing.join(', ')}. Go back and try a few others.`);
      db.set('missing', missing); db.addSources(chosen()); return location.hash === '#work' && go('brief');
    }
    $('#work-title').textContent = 'Choose what to keep'; progress(null);
    say(`You follow ${many(accounts.length, 'account')}. ${many(list.length, 'is an organization or public figure', 'are organizations or public figures')}, and ${found.length} of those ${found.length === 1 ? 'has' : 'have'} a working feed.`);
    $('#results').hidden = false; review();
  } catch (e) { fail('Something went wrong: ' + e.message + '. Please try again.'); }
  finally { busy = false; }
}
const accountText = m => (m.accounts || [m]).map(a => `@${a.handle}` + (a.net === 'any' ? '' : ` on ${a.net === 'tiktok' ? 'TikTok' : 'Instagram'}`)).join(', ');
function row(m) {
  const box = el('input', { type: 'checkbox', checked: m.on, ariaLabel: 'Keep ' + m.name, onchange: () => { m.on = box.checked; countKeep(); } }), info = el('div', { className: 'meta' });
  const describe = () => { const f = m.feeds[m.pick]; info.textContent = `${m.likely ? 'Likely match by name, please check. ' : ''}${accountText(m)}. ${VIA[f.via]}, ${ago(f.latest)}.`; };
  describe();
  const body = el('div', {}, el('b', { textContent: m.name }), info);
  if (m.feeds.length > 1) {
    const s = el('select', { ariaLabel: 'Feed for ' + m.name, onchange: () => { m.pick = +s.value; describe(); } }, ...m.feeds.map((f, i) => el('option', { value: i, textContent: `${VIA[f.via]}: ${f.title || f.url}` })));
    s.value = m.pick; body.append(s);
  }
  return el('div', { className: 'row' }, box, body);
}
function countKeep() { const n = found.filter(m => m.on).length; $('#save').textContent = `Make my brief from ${many(n, 'source')}`; $('#save').disabled = !n; }
function addressRow(m, label, list) {
  const input = el('input', { type: 'text', required: true, placeholder: 'Website address', ariaLabel: 'Website for ' + label }), msg = el('span', { className: 'meta' }), btn = el('button', { textContent: 'Find feed' });
  return el('li', {}, el('span', { textContent: label }), el('form', { onsubmit: async e => {
    e.preventDefault(); btn.disabled = true; msg.textContent = 'Looking.';
    try {
      const feeds = await lookAt(input.value);
      if (!feeds.length) { msg.textContent = 'No feed found there.'; return; }
      list.splice(list.indexOf(m), 1); found.push({ ...m, name: m.name || feeds[0].title || m.handle, feeds, pick: 0, on: true }); review();
    } catch (x) { msg.textContent = x.message; } finally { btn.disabled = false; }
  } }, input, btn, msg));
}
function review() {
  const by = (a, b) => (b.size || 0) - (a.size || 0), orgs = found.filter(m => !m.person).sort(by), people = found.filter(m => m.person).sort(by);
  $('#found').replaceChildren(...orgs.map(row), ...(people.length ? [el('h2', { textContent: 'Public figures' }), ...people.map(row)] : []));
  $('#nofeed-box').hidden = !noFeed.length; $('#nofeed-box summary').textContent = `${many(noFeed.length, 'organization')} without a feed`; $('#nofeed').replaceChildren(...noFeed.map(m => addressRow(m, m.name, noFeed)));
  $('#unknown-box').hidden = !unknown.length; $('#unknown-box summary').textContent = many(unknown.length, 'other account'); $('#unknown').replaceChildren(...unknown.map(m => addressRow(m, '@' + m.handle, unknown)));
  countKeep();
}
$('#guess').onclick = async e => {
  const b = e.target, todo = [...unknown]; b.disabled = true; let n = 0, hit = 0;
  await pool(todo, 5, async a => {
    try { const r = await call('guess', a); if (r.feeds.length) { hit++; unknown.splice(unknown.indexOf(a), 1); found.push({ ...a, name: r.feeds[0].title || a.handle, sites: [r.site], feeds: r.feeds, pick: 0, on: true }); } } catch {}
    b.textContent = `Checked ${++n} of ${todo.length}`;
  });
  review(); b.disabled = false; b.textContent = `Found ${hit}. Look again`;
};
const chosen = () => found.filter(m => m.on !== false || m.label).map(m => ({ url: m.feeds[m.pick].url, name: m.label || m.name, site: m.sites?.[0] || '', via: m.feeds[m.pick].via }));
$('#save').onclick = () => { db.set('missing', []); db.addSources(chosen()); go('brief'); };

// --- Posts
let posts = null, postsFor = '', errors = {}, loading = null;
function getPosts(tell) {
  const key = db.sources.map(s => s.url).join();
  if (posts && postsFor === key) return Promise.resolve(posts);
  if (loading?.key === key) return loading.p;
  const p = (async () => {
    const items = [], bad = {}; let n = 0; const letters = db.mailbox ? await checkMail().catch(e => { for (const s of db.sources) if (isMail(s.url)) bad[s.url] = e.message; return []; }) : [];
    letters.filter(l => !l.confirm).forEach((l, i) => items.push(toPost(l, i)));
    const list = db.sources.filter(s => !isMail(s.url)); for (const i of items) i.source = db.sources.find(s => s.url === i.feed)?.name || i.source;
    await pool(list, 12, async s => {
      try { (await call('posts?url=' + encodeURIComponent(s.url))).items.forEach((it, rank) => { if (it.date) items.push({ ...it, title: clean(it.title, s.name), rank, source: s.name, feed: s.url, via: s.via }); }); }
      catch (e) { bad[s.url] = e.message; }
      tell(`Reading ${++n} of ${many(list.length, 'source')}.`);
    });
    const mine = new Set(db.sources.map(s => s.url)); posts = items.filter(i => mine.has(i.feed)).sort((a, b) => b.date - a.date); postsFor = db.sources.map(s => s.url).join(); errors = bad; return posts;
  })().finally(() => { loading = null; });
  loading = { key, p }; return p;
}
const seen = new Set();
const isSaved = p => db.saved.some(s => s.link === p.link);
function toggleSave(p) { db.set('saved', isSaved(p) ? db.saved.filter(s => s.link !== p.link) : [{ ...p, why: undefined, also: undefined }, ...db.saved].slice(0, 200)); }
function article(p, why) {
  const a = el('article', { className: seen.has(p.link) ? 'seen' : '' }), mark = () => { seen.add(p.link); a.className = 'seen'; };
  const type = kind(p), changed = () => { save.textContent = isSaved(p) ? 'Saved' : 'Save'; };
  const head = el('button', { textContent: p.title, onclick: () => { mark(); openStory(p, changed); } });
  const save = el('button', { className: 'link', textContent: isSaved(p) ? 'Saved' : 'Save', onclick: () => { toggleSave(p); save.textContent = isSaved(p) ? 'Saved' : 'Save'; } });
  a.append(el('div', { className: 'meta' }, why ? el('span', { className: 'why', textContent: why + '. ' }) : null, `${p.source}, ${when(p.date)}`), el('h3', {}, head));
  if (p.summary) a.append(el('p', { textContent: p.summary.length >= 278 ? p.summary.replace(/\s+\S*$/, '') + '…' : p.summary }));
  if (p.also?.length) { const line = el('p', { className: 'meta' }, 'Also in '); p.also.forEach((x, i) => line.append(i ? ', ' : '', el('button', { className: 'link in', textContent: x.source, title: x.title, onclick: () => openStory(x) }))); a.append(line); }
  if (type === 'audio') a.append(el('button', { className: 'link', textContent: 'Listen', onclick: () => { mark(); if (p.feed) db.count(p.feed, 'open'); playAudio(p); } }));
  a.append(save); return a;
}
// Every story opens here. Links lead only to publishers' own sites, never to a social platform.
let opened = 0; const articles = new Map();
const show = (s, on) => { $(s).hidden = !on; };
async function openStory(p, after) {
  if (p.feed) db.count(p.feed, 'open');
  const d = $('#reader'), s = $('#r-save'), type = kind(p), platform = isPlatform(p.link, p.via), mine = ++opened;
  const note = t => { $('#r-note').textContent = t; show('#r-note', t); }, fill = b => $('#r-body').replaceChildren(...b.map(t => el('p', { textContent: t })));
  note('');
  $('#r-meta').textContent = `${p.source}, ${when(p.date)}`; $('#r-title').textContent = p.title;
  const label = () => { s.textContent = isSaved(p) ? 'Saved' : 'Save'; }; label(); s.onclick = () => { toggleSave(p); label(); after?.(); };
  const mail = isMail(p.link); show('#r-links', mail && p.links?.length); $('#r-links').open = false; $('#r-links ul').replaceChildren(...(mail ? p.links || [] : []).filter(l => isHttp(l.url) && !isPlatform(l.url)).map(l => el('li', {}, el('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', textContent: l.text }))));
  show('#r-link', !platform && !mail && p.link !== p.audio); $('#r-link').href = platform ? '#' : p.link; $('#r-link').textContent = `Open on ${siteName(p.link)}`;
  show('#r-listen', type === 'audio'); $('#r-listen').onclick = () => { d.close(); playAudio(p); };
  const img = $('#r-img'); show('#r-img', p.image); img.onerror = () => { img.hidden = true; }; if (p.image) img.src = p.image; else img.removeAttribute('src');
  fill(p.body || (p.summary ? [p.summary] : []));
  d.onclose = () => { if (d.open) return; opened++; }; // ignore a late event from the story before
  if (!d.open) d.showModal(); d.scrollTop = 0;
  if (type !== 'text' || platform || mail || (p.body || []).join(' ').length > 1800) return;
  // The feed holds only an excerpt, so fetch the story from the publisher's page.
  if (!p.body) note('Getting the full story.');
  let r; try { r = articles.get(p.link) || await call('read?url=' + encodeURIComponent(p.link)); articles.set(p.link, r); } catch { r = {}; }
  if (mine !== opened) return;
  if ((r.body || []).join(' ').length > (p.body || []).join(' ').length) { fill(r.body); note(''); if (r.by) $('#r-meta').textContent += `. ${/^by /i.test(r.by) ? r.by : 'By ' + r.by}`; }
  else note(p.body ? '' : r.paid ? `${p.source} asks for a subscription to read this one.` : `${p.source} doesn't let other apps show the full story. This is the summary it shares.`);
}
$('#r-close').onclick = () => $('#reader').close();

// --- The daily brief: made once a day, then it stays put. There is nothing to refresh.
async function openBrief() {
  const key = editionKey(), tell = t => { $('#brief-lead').textContent = t; };
  $('#brief-date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  if (db.edition?.key !== key) {
    $('#brief-list').replaceChildren(); $('#fin').hidden = true; tell('Making your brief.');
    const all = await getPosts(tell);
    if (db.edition?.key !== key) {
      const items = buildBrief({ posts: all, sources: db.sources, size: db.settings.size, last: db.edition?.at || 0, words: db.settings.words, shown: db.shown });
      if (!items.length) { tell(all.length ? 'Nothing new from your sources. Enjoy the quiet.' : 'None of your sources answered. Check your connection and reload the page.'); $('#fin').hidden = !all.length; return; }
      const shown = { ...db.shown }; for (const i of items) shown[i.feed] = Date.now(); for (const f of new Set(items.map(i => i.feed))) db.count(f, 'shown');
      try { db.set('edition', { key, at: Date.now(), items }); db.set('shown', shown); } catch { db.edition = { key, at: Date.now(), items }; }
    }
  } else if (db.edition.done && !again) return go('off');
  const items = db.edition.items;
  tell(`${many(items.length, 'story', 'stories')}, about ${many(minutes(items), 'minute')} to skim.` + (db.missing.length ? ` No feed was found for ${db.missing.join(', ')}.` : ''));
  $('#brief-list').replaceChildren(...items.map(i => article(i, i.why))); $('#fin').hidden = false;
}
let again = false;
$('#done').onclick = () => { again = false; db.set('missing', []); db.set('edition', { ...(db.edition || { key: editionKey(), at: Date.now(), items: [] }), done: true }); go('off'); };
$('#again').onclick = () => { again = true; go('brief'); };

// --- All posts
let unfolded = new Set();
async function openAll() {
  const s = $('#source'), v = s.value;
  s.replaceChildren(el('option', { value: '', textContent: 'All sources' }), ...db.sources.map(x => el('option', { value: x.url, textContent: x.name }))); s.value = db.sources.some(x => x.url === v) ? v : '';
  $('#posts').replaceChildren(); await getPosts(t => { $('#all-status').textContent = t; }); $('#all-status').textContent = ''; listAll();
}
function listAll() {
  if (!posts) return;
  const q = $('#q').value.trim().toLowerCase(), src = $('#source').value, now = Date.now(), quiet = new Set(db.sources.filter(s => s.mute > now).map(s => s.url)), out = [], count = new Map(); let day = '';
  const list = posts.filter(p => p.date > now - 7 * DAY && (src ? p.feed === src : !quiet.has(p.feed)) && !hidden(p, db.settings.words) && (!q || (p.title + ' ' + p.summary + ' ' + p.source).toLowerCase().includes(q)));
  const dayOf = p => new Date(p.date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), total = new Map();
  for (const p of list) total.set(dayOf(p) + p.feed, (total.get(dayOf(p) + p.feed) || 0) + 1);
  for (const p of list) {
    const d = dayOf(p), k = d + p.feed, n = (count.get(k) || 0) + 1; count.set(k, n);
    if (d !== day) out.push(el('h2', { className: 'day', textContent: day = d }));
    const fold = !src && !q && !unfolded.has(k);
    if (!fold || n <= 3) out.push(article(p));
    if (fold && n === 3 && total.get(k) > 3) out.push(el('button', { className: 'link', textContent: `${total.get(k) - 3} more from ${p.source}`, onclick: () => { unfolded.add(k); listAll(); } }));
  }
  out.push(el('h2', { textContent: list.length ? 'The end.' : 'Nothing here.' })); $('#posts').replaceChildren(...out);
}
$('#q').oninput = $('#source').onchange = listAll;

function openSaved() { $('#saved-list').replaceChildren(...(db.saved.length ? db.saved.map(p => article(p)) : [el('p', { className: 'lead', textContent: 'Tap Save on any story to keep it here for later.' })])); }

// --- Writers, beats and newsletters
const follows = u => db.sources.some(s => s.url === u);
function addOne(url, name) { db.addSources([{ url, name, via: 'website' }]); $('nav').hidden = false; followCount(); }
function followCount() { const n = db.sources.length; $('#follow-count').textContent = n ? `You follow ${many(n, 'source')}` : ''; }
const pubNow = () => PUBS.find(p => p.id === $('#pub').value) || PUBS[0];
$('#pub').append(...PUBS.map(p => el('option', { value: p.id, textContent: p.name }))); $('#pub').onchange = openFollow;
function openFollow() {
  const p = pubNow(); $('#wr').hidden = !p.writer; $('#wr-status').textContent = p.writer ? '' : `${p.name} has no feeds for single writers.`;
  $('#beats').replaceChildren(...p.beats.map(b => el('label', {}, el('input', { type: 'checkbox', checked: follows(b.url), onchange: e => { if (e.target.checked) addOne(b.url, `${p.name}, ${b.name}`); else { db.setSources(db.sources.filter(s => s.url !== b.url)); if (db.edition && !db.edition.done) db.set('edition', null); $('nav').hidden = !db.sources.length; followCount(); } } }), b.name)));
  followCount(); showMail();
}
async function tryFollow(form, input, status, plan, none) {
  const b = form.querySelector('button'), tell = t => { status.textContent = t; }, want = plan(input.value); if (!want) return tell(none);
  if (follows(want.url)) return tell('You already follow that one.');
  b.disabled = true; tell('Looking for the feed.');
  try {
    const r = await call('posts?url=' + encodeURIComponent(want.url)); if (!r.items.length) return tell(none);
    const last = Math.max(...r.items.map(i => i.date || 0)), name = want.name(r);
    if (last && Date.now() - last > 365 * DAY) return tell(`${name} stopped posting to its feed (${ago(last)}), so it wasn't added. New issues may only go out by email.`);
    addOne(want.url, name); input.value = '';
    tell(`Added ${name}, ${ago(last || null)}. Latest: ${r.items[0].title}`);
  } catch (e) { tell(/error 404/.test(e.message) ? none : `${e.message}. Please try again later.`); } finally { b.disabled = false; }
}
$('#wr').onsubmit = e => { e.preventDefault(); const typed = $('#wr-name').value.trim(); return tryFollow(e.target, $('#wr-name'), $('#wr-status'), t => { const w = writerFeed(pubNow(), t); if (!w) return null; const who = /[/.]\w+\//.test(typed) ? /([\w-]+)\/?$/.exec(typed.replace(/[?#].*$/, ''))[1].replace(/-/g, ' ') : typed.replace(/^by\s+/i, ''); return { url: w.url, name: r => who !== typed && !who.includes(' ') && r.title ? r.title.replace(/\s*\|\s*/, ', ') : `${who.replace(/(^|\s)\p{Ll}/gu, c => c.toUpperCase())}, ${w.pub.name}` }; }, `No feed found for that writer. Check the spelling, or paste the address of their page at ${pubNow().name}.`); };
$('#nl').onsubmit = async e => {
  e.preventDefault(); const form = e.target, i = $('#nl-name'), t = i.value.trim(), tell = x => { $('#nl-status').textContent = x; }, b = form.querySelector('button');
  // Any page of a newsletter will do, a single issue included: most name their feed in the page. A bare name is tried on Substack.
  let f = null;
  if (/\.[a-z]{2,}(\/|$)/i.test(t) && !/substack\.com\/@/i.test(t)) { b.disabled = true; tell('Looking for the feed.'); try { f = (await lookAt(t))[0]; } catch {} b.disabled = false; }
  const url = f?.url || newsletterFeed(t);
  return tryFollow(form, i, $('#nl-status'), () => url && { url, name: r => r.title || f?.title || t }, 'No feed found for that newsletter. Paste the address of one of its issues on the web. Some newsletters only exist as email.' + (mailOn ? ' For those, use a private address below.' : ' Those cannot be added yet.'));
};

// --- Sources and settings
function openSources() {
  const now = Date.now(), upd = (x, c) => { db.setSources(db.sources.map(y => y.url === x.url ? { ...y, ...c } : y)); openSources(); };
  $('#subs').replaceChildren(...db.sources.map(x => el('li', {},
    el('div', {}, el('b', { textContent: x.name }), el('div', { className: 'meta', textContent: VIA[x.via] + (x.pin ? ', must-read' : '') + (x.mute > now ? `, muted until ${new Date(x.mute).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : '') + (errors[x.url] ? `. Not answering: ${errors[x.url]}` : '') })),
    el('div', {}, el('button', { className: 'link', textContent: x.pin ? 'Unpin' : 'Must-read', ariaLabel: (x.pin ? 'Unpin ' : 'Make a must-read: ') + x.name, onclick: () => upd(x, { pin: !x.pin }) }),
      el('button', { className: 'link', textContent: x.mute > now ? 'Unmute' : 'Mute a week', ariaLabel: (x.mute > now ? 'Unmute ' : 'Mute for a week: ') + x.name, onclick: () => upd(x, { mute: x.mute > now ? 0 : now + 7 * DAY }) }),
      el('button', { className: 'link', textContent: 'Remove', ariaLabel: 'Remove ' + x.name, onclick: () => { db.setSources(db.sources.filter(y => y.url !== x.url)); $('nav').hidden = !db.sources.length; openSources(); } })))));
  $('#size').value = db.settings.size; $('#words').value = db.settings.words.join(', '); showSync(); showDigest();
}
$('#add').onsubmit = async e => {
  e.preventDefault(); const i = $('#add-url'), b = e.target.querySelector('button'), tell = t => { $('#add-status').textContent = t; }; b.disabled = true; tell('Looking for a feed.');
  try { const f = (await lookAt(i.value))[0]; if (!f) return tell('No feed found at that address.'); db.addSources([{ url: f.url, name: f.title || f.url, via: f.via }]); i.value = ''; tell(`Added ${f.title || f.url}.`); $('nav').hidden = false; openSources(); }
  catch (x) { tell(x.message + '.'); } finally { b.disabled = false; }
};
const settings = c => { db.set('settings', { ...db.settings, ...c }); if (db.edition && !db.edition.done) db.set('edition', null); };
$('#size').onchange = e => settings({ size: +e.target.value });
$('#words').onchange = e => settings({ words: e.target.value.toLowerCase().split(',').map(w => w.trim()).filter(Boolean) });
const file = (name, type, text) => { if (globalThis.Shell) return Shell.share(name, text); const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
async function remind(e) {
  if (globalThis.Shell) { const b = e.target; b.textContent = await Shell.remind($('#time').value || '08:00').catch(() => 'The reminder could not be set.'); return; }
  const t = ($('#time').value || '08:00').replace(':', '') + '00', d = new Date(Date.now() + DAY), day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`, stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  file('daily-brief.ics', 'text/calendar', ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Unplugg Feeds//EN', 'BEGIN:VEVENT', `UID:${crypto.randomUUID()}`, `DTSTAMP:${stamp}`, `DTSTART:${day}T${t}`, 'DURATION:PT10M', 'RRULE:FREQ=DAILY', 'SUMMARY:Read my daily brief', `URL:${location.origin}`, `DESCRIPTION:${location.origin}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', 'DESCRIPTION:Read my daily brief', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n'));
}
$('#remind').onclick = $('#remind2').onclick = remind;
if (globalThis.Shell) { $('#remind').textContent = 'Set reminder'; $('#remind2').textContent = 'Remind me every day'; }
$('#opml').onclick = () => {
  const x = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x1f]/g, ' ');
  file('my-follows.opml', 'text/x-opml', `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n<head><title>My follows</title></head>\n<body>\n${db.sources.filter(s => isHttp(s.url)).map(s => `<outline type="rss" text="${x(s.name)}" title="${x(s.name)}" xmlUrl="${x(s.url)}"${s.site ? ` htmlUrl="${x(s.site)}"` : ''}/>`).join('\n')}\n</body>\n</opml>\n`);
};
$('#link').onclick = async e => {
  const u = (SITE || location.origin) + '/#feed=' + await pack(db.sources), b = e.target;
  try { await navigator.clipboard.writeText(u); b.textContent = 'Link copied'; setTimeout(() => { b.textContent = 'Copy link to my sources'; }, 2500); } catch { prompt('Copy this link', u); }
};
let sure = 0;
$('#wipe').onclick = async e => { if (Date.now() - sure > 5000) { sure = Date.now(); e.target.textContent = 'Tap again to delete everything'; setTimeout(() => { e.target.textContent = 'Delete everything'; }, 5000); return; } const alone = !sync.on(); await Promise.allSettled(alone ? [db.mailbox && closeBox(SITE, db.mailbox), db.digest && ask(SITE, 'digest', 'DELETE', db.digest.token)] : []); sync.stop(); await globalThis.Shell?.forget(); localStorage.clear(); location.href = '/'; };
// A copied link keeps the list after the #, so it is never sent to the server.
async function openShared(t) {
  history.replaceState(null, '', '/'); route();
  let list = []; try { list = await unpack(t); } catch {}
  const box = $('#shared'); box.hidden = false; $('#shared-add').hidden = !list.length;
  box.querySelector('p').textContent = list.length ? `This link holds ${many(list.length, 'source')}: ${list.slice(0, 6).map(s => s.name).join(', ')}${list.length > 6 ? ' and more' : ''}.` : 'This link is damaged. Ask for a new one.';
  $('#shared-add').onclick = () => { db.addSources(list); box.hidden = true; go('brief'); };
  $('#shared-no').onclick = () => { box.hidden = true; };
}
// --- Sync
const current = () => SCREENS.find(s => !$('#' + s).hidden), busyNow = () => $('#reader').open || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && document.activeElement.type !== 'checkbox';
const sync = makeSync({ base: SITE, snapshot: () => db.snapshot(), onstate: showSync, apply: doc => {
  const before = JSON.stringify([db.sources, db.edition, db.saved]); db.replace(doc);
  if (JSON.stringify([db.sources, db.edition, db.saved]) === before || busyNow()) return;
  const s = current(); if (!db.sources.length && ['brief', 'all', 'off'].includes(s) || s === 'welcome' && db.sources.length) return route();
  $('nav').hidden = !db.sources.length || s === 'off'; if (['brief', 'saved', 'sources'].includes(s)) open[s]();
} });
db.changed = () => { sync.later(); digestLater(); };
const syncLink = () => `${HOME}/#sync=${sync.secret()}`;
function showSync() {
  const on = sync.on(), s = sync.state(); $('#sync-off').hidden = on; $('#sync-on').hidden = !on;
  $('#sync-status').textContent = s.error || (on ? s.at ? `Last synced ${new Date(s.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.` : 'Syncing.' : '');
  if (on && $('#sync-qr').dataset.for !== sync.secret()) { const q = qrcode(0, 'M'); q.addData(syncLink()); q.make(); $('#sync-qr').replaceChildren(new DOMParser().parseFromString(q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }), 'image/svg+xml').documentElement); $('#sync-qr').dataset.for = sync.secret(); }
}
$('#sync-start').onclick = () => sync.start(newSecret());
$('#sync-join').onsubmit = async e => { e.preventDefault(); const s = readSecret($('#sync-code').value); if (!s) { $('#sync-status').textContent = 'That is not a sync link. Copy it from Sources on your other device.'; return; } $('#sync-code').value = ''; document.activeElement?.blur(); await sync.start(s); openSources(); };
$('#sync-link').onclick = async e => { const b = e.target; try { await navigator.clipboard.writeText(syncLink()); b.textContent = 'Link copied'; setTimeout(() => { b.textContent = 'Copy sync link'; }, 2500); } catch { prompt('Copy this link', syncLink()); } };
$('#sync-stop').onclick = () => { sync.stop(); $('#sync-status').textContent = 'This device no longer syncs. Your sources are still here.'; };
let sureSync = 0;
$('#sync-erase').onclick = async e => { const b = e.target; if (Date.now() - sureSync > 5000) { sureSync = Date.now(); b.textContent = 'Tap again to delete it'; setTimeout(() => { b.textContent = 'Delete the synced copy'; }, 5000); return; } try { await sync.erase(); $('#sync-status').textContent = 'The synced copy is deleted. Each device keeps its own list.'; } catch (x) { $('#sync-status').textContent = x.message + '. Nothing was deleted.'; } };
function openInvite(h) {
  const s = readSecret('#' + h); history.replaceState(null, '', '/'); route(); const box = $('#shared'), yes = $('#shared-add'); box.hidden = false; yes.hidden = !s; yes.textContent = 'Sync this device';
  box.querySelector('p').textContent = !s ? 'This sync link is damaged. Copy it again from your other device.' : s === sync.secret() ? 'This device already syncs with that link.' : `Sync this device with your other one?${db.sources.length ? ' The sources on both will be combined.' : ''}${sync.on() ? ' It will stop syncing with its current link.' : ''}`;
  if (s && s === sync.secret()) yes.hidden = true;
  yes.onclick = async () => { yes.disabled = true; await sync.start(s); yes.disabled = false; box.querySelector('p').textContent = sync.state().error; box.hidden = !sync.state().error; go(db.sources.length ? 'brief' : 'welcome'); };
  $('#shared-no').onclick = () => { box.hidden = true; };
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync.now(); }); addEventListener('online', () => sync.now());

// --- Trimming a long list
const TRIM = { quiet: 'Gone quiet', unopened: 'You never open these', echo: 'You hear it elsewhere', loud: 'Very busy', keep: 'Everything else' };
let dropped = null;
async function openTrim() {
  const lead = $('#trim-lead'), box = $('#trim-list'); box.replaceChildren(); $('#trim-undo').hidden = !dropped; $('#trim-quick').hidden = true;
  if (!db.sources.length) { lead.textContent = 'You have no sources yet.'; trimCount(); return; }
  const all = await getPosts(t => { lead.textContent = t; }), advice = trimAdvice({ posts: all, sources: db.sources, errors, stats: db.stats });
  if (current() !== 'trim') return;
  const week = Math.round(advice.reduce((n, a) => n + a.day, 0) * 7), n = db.sources.length;
  lead.textContent = `You follow ${many(n, 'source')}. Together they post about ${many(week, 'story', 'stories')} a week, and your brief shows up to ${db.settings.size * 7}.`;
  box.replaceChildren(...Object.entries(TRIM).flatMap(([g, title]) => { const list = advice.filter(a => a.group === g).sort((a, b) => a.score - b.score); return !list.length ? [] : [el('h2', { textContent: title }), ...list.map(a => el('label', { className: 'trim' }, el('input', { type: 'checkbox', value: a.source.url, onchange: trimCount }), el('span', {}, el('b', { textContent: a.source.name }), el('span', { className: 'meta', textContent: a.why || (a.source.pin ? 'Must-read' : a.day < 1 ? `About ${many(Math.max(1, Math.round(a.day * 7)), 'post')} a week` : `About ${many(Math.round(a.day), 'post')} a day`) }))))]; }));
  $('#trim-quick').hidden = n <= 5; for (const o of $('#trim-n').options) o.hidden = o.disabled = +o.value >= n; if ($('#trim-n').selectedOptions[0]?.disabled) $('#trim-n').value = '5';
  $('#trim-go').onclick = () => { const out = shortlist(advice, +$('#trim-n').value); for (const c of box.querySelectorAll('input')) c.checked = out.has(c.value); trimCount(); $('#trim-note').textContent = 'Untick any you want to keep.'; };
  trimCount();
}
const ticked = () => [...document.querySelectorAll('#trim-list :checked')].map(c => c.value);
function trimCount() { const n = ticked().length, b = $('#trim-drop'); b.disabled = !n; b.textContent = n ? `Drop ${many(n, 'source')}` : 'Drop none'; $('#trim-note').textContent = ''; }
$('#trim-drop').onclick = () => { const out = new Set(ticked()); dropped = db.sources; db.setSources(db.sources.filter(s => !out.has(s.url))); if (db.edition && !db.edition.done) db.set('edition', null); posts = posts?.filter(p => !out.has(p.feed)) || null; postsFor = db.sources.map(s => s.url).join(); $('nav').hidden = !db.sources.length; openTrim().then(() => { $('#trim-note').textContent = `Dropped ${many(out.size, 'source')}.`; }); };
$('#trim-undo').onclick = () => { db.setSources(dropped); if (db.edition && !db.edition.done) db.set('edition', null); dropped = null; posts = null; $('nav').hidden = false; openTrim(); };

// --- Email: a private address for newsletters, and the optional daily email. Both need a mail service, so they stay hidden without one.
let mailOn = false, mailTimer, digestTimer;
async function checkMail() {
  const box = db.mailbox, letters = await readBox(SITE, box);
  if (!letters) { db.set('mailbox', null); $('#mail-status').textContent = 'Your newsletter address was turned off.'; return []; }
  const fresh = [...new Map(letters.filter(l => !l.confirm && !box.seen.includes(l.from.address)).map(l => [l.from.address, l.from])).values()];
  if (fresh.length) { db.setSources([...db.sources, ...fresh.map(f => ({ url: 'mail:' + f.address, name: f.name, via: 'email' }))]); db.set('mailbox', { ...box, seen: [...new Set([...box.seen, ...fresh.map(f => f.address)])].sort() }); $('nav').hidden = false; }
  return letters;
}
async function showMail(look = true) {
  clearTimeout(mailTimer); $('#mail-box').hidden = !mailOn; const box = db.mailbox; $('#mail-off').hidden = !!box; $('#mail-on').hidden = !box; if (!mailOn || !box) return;
  $('#mail-address').textContent = box.address; if (!look) return;
  try {
    const letters = await checkMail(); if (!db.mailbox) return showMail(false); followCount();
    $('#mail-list').replaceChildren(...letters.slice(0, 5).map(l => el('li', {}, el('b', { textContent: l.from.name }), l.confirm ? ' asks you to confirm. ' : `: ${l.title} `, l.confirm && isHttp(l.confirm) ? el('a', { className: 'button', href: l.confirm, target: '_blank', rel: 'noopener noreferrer', textContent: 'Confirm sign-up' }) : el('button', { className: 'link', textContent: 'Read', onclick: () => openStory(toPost(l)) }))));
    $('#mail-status').textContent = letters.length ? '' : 'No mail yet. A confirmation usually arrives within a minute of signing up.';
  } catch (e) { $('#mail-status').textContent = e.message + '.'; }
  mailTimer = setTimeout(() => { if (current() === 'follow' && document.visibilityState === 'visible') showMail(); }, 20000);
}
$('#mail-start').onclick = async e => { const b = e.target; b.disabled = true; try { db.set('mailbox', await openBox(SITE)); $('#mail-status').textContent = ''; showMail(); } catch (x) { $('#mail-status').textContent = x.message + '.'; } finally { b.disabled = false; } };
$('#mail-copy').onclick = async e => { const b = e.target; try { await navigator.clipboard.writeText(db.mailbox.address); b.textContent = 'Address copied'; setTimeout(() => { b.textContent = 'Copy address'; }, 2500); } catch { prompt('Copy this address', db.mailbox.address); } };
$('#mail-check').onclick = () => { $('#mail-status').textContent = 'Checking.'; showMail(); };
let sureMail = 0;
$('#mail-stop').onclick = async e => {
  const b = e.target; if (Date.now() - sureMail > 5000) { sureMail = Date.now(); b.textContent = 'Tap again to turn it off'; setTimeout(() => { b.textContent = 'Turn off this address'; }, 5000); return; }
  try { await closeBox(SITE, db.mailbox); db.setSources(db.sources.filter(s => !isMail(s.url))); db.set('mailbox', null); if (db.edition && !db.edition.done) db.set('edition', null); showMail(false); followCount(); $('#mail-status').textContent = 'That address is off and its letters are deleted.'; } catch (x) { $('#mail-status').textContent = x.message + '. Nothing was changed.'; }
};
const hourName = h => new Date(2026, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
$('#digest-hour').append(...Array.from({ length: 24 }, (_, h) => el('option', { value: h, textContent: hourName(h) }))); $('#digest-hour').value = 7;
const digestBody = () => ({ sources: db.sources.filter(s => isHttp(s.url)).map(({ url, name, via, pin, mute }) => ({ url, name, via, pin, mute })), size: db.settings.size, words: db.settings.words, zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
function digestLater() {
  clearTimeout(digestTimer); if (!db.digest) return;
  digestTimer = setTimeout(async () => { const d = db.digest, body = digestBody(), sum = JSON.stringify(body); if (!d || !body.sources.length || localStorage.getItem('digestSent') === sum) return; try { const r = await ask(SITE, 'digest', 'POST', d.token, { ...body, hour: d.hour }); localStorage.setItem('digestSent', sum); if (r.none) db.set('digest', null); } catch {} }, 4000);
}
async function showDigest() {
  $('#digest-box').hidden = !mailOn; const d = db.digest, draw = r => { $('#digest-form').hidden = !!d; $('#digest-on').hidden = !d; if (d) $('#digest-text').textContent = r?.on === false ? `Check ${d.email} for a confirmation link. Nothing is sent until you click it.` : `Your brief goes to ${d.email} every day at ${hourName(d.hour)}.` + (db.mailbox ? ' Newsletters sent to your private address stay in the app, because we can\'t read them.' : ''); };
  draw(); if (!mailOn || !d) return;
  try { const r = await ask(SITE, 'digest', 'GET', d.token); if (r.none) { db.set('digest', null); $('#digest-status').textContent = 'The daily email is off.'; return showDigest(); } draw(r); } catch {}
}
$('#digest-form').onsubmit = async e => {
  e.preventDefault(); const b = e.target.querySelector('button'), email = $('#digest-email').value.trim(), hour = +$('#digest-hour').value, token = newToken(), tell = t => { $('#digest-status').textContent = t; }; b.disabled = true; tell('');
  try { await ask(SITE, 'digest', 'POST', token, { ...digestBody(), email, hour, create: true }); db.set('digest', { token, email, hour }); $('#digest-email').value = ''; await showDigest(); } catch (x) { tell(x.message + '.'); } finally { b.disabled = false; }
};
$('#digest-stop').onclick = async () => { try { await ask(SITE, 'digest', 'DELETE', db.digest.token); db.set('digest', null); localStorage.removeItem('digestSent'); await showDigest(); $('#digest-status').textContent = 'The daily email is off, and your address is deleted.'; } catch (x) { $('#digest-status').textContent = x.message + '. Nothing was changed.'; } };
// Links in our emails open here and wait for a tap, because mail scanners open every link by themselves.
function openEmailLink(h) {
  const [, what, k] = /^email-(confirm|stop)=(.*)$/.exec(h); history.replaceState(null, '', '/'); route(); const box = $('#shared'), yes = $('#shared-add'), say = t => { box.querySelector('p').textContent = t; }; box.hidden = yes.hidden = false; yes.disabled = false;
  say(what === 'stop' ? 'Stop the daily email? Your address and list are deleted from our server.' : 'Send your brief to this address every day?'); yes.textContent = what === 'stop' ? 'Stop the emails' : 'Yes, send it';
  yes.onclick = async () => { yes.disabled = true; try { const r = await ask(SITE, `digest?go=${what}&k=${decodeURIComponent(k)}`, 'POST'); yes.hidden = true; $('#shared-no').textContent = 'Close'; say(r.stopped ? 'Stopped. You will get no more emails.' : `Confirmed. Your brief arrives every day at ${hourName(r.hour)}.`); } catch (x) { say(x.message.replace(/\.?$/, '.')); yes.disabled = false; } };
  $('#shared-no').onclick = () => { box.hidden = true; };
}
ask(SITE, 'mail').then(r => { mailOn = !!r.on; if (current() === 'follow') showMail(); if (current() === 'sources') showDigest(); }).catch(() => {});

// Bring in the other device's changes first, so both show the same brief. Don't wait long for a slow connection.
if (sync.on()) await Promise.race([sync.now(), new Promise(r => setTimeout(r, 3000))]);
route();
