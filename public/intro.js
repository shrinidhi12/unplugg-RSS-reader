// The introduction for people new to RSS: a feed that never ends next to one that does, with a live count of what each shows.
const $ = s => document.querySelector(s), el = (t, props = {}, ...kids) => { const e = Object.assign(document.createElement(t), props); e.append(...kids); return e; };
// A pretend photo feed. The accounts are invented, and the pictures are drawn here.
const svg = (box, inner) => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="${box}" aria-hidden="true">${inner}</svg>`; return t.content.firstChild; };
const SCENES = [
  '<rect width="100" height="100" fill="#ff9a5a"/><rect width="100" height="34" fill="#f2578c"/><circle cx="50" cy="56" r="17" fill="#ffe28a"/><rect y="60" width="100" height="40" fill="#24517e"/><path d="M34 68h32M40 76h20M45 84h10" stroke="#ffe28a" stroke-width="3"/><path d="M0 60 18 44 34 60zM70 60 86 40l14 20z" fill="#5b2a63"/>',
  '<rect width="100" height="100" fill="#c98f62"/><path d="M0 22h100M0 52h100M0 82h100" stroke="#b27a50" stroke-width="2"/><circle cx="50" cy="52" r="36" fill="#fff"/><circle cx="50" cy="52" r="26" fill="#7a4526"/><path d="M50 70C30 56 36 40 50 48c14-8 20 8 0 22z" fill="#f3dcc0"/>',
  '<rect width="100" height="100" fill="#ffe7ee"/><rect x="18" y="26" width="64" height="58" rx="5" fill="#fff"/><rect x="38" y="36" width="24" height="38" rx="5" fill="#7c4dff"/><rect x="43" y="28" width="14" height="9" fill="#2b1a4d"/><circle cx="78" cy="28" r="15" fill="#ff2f6d"/><text x="78" y="32" font-size="11" font-weight="700" text-anchor="middle" fill="#fff" font-family="sans-serif">50%</text>',
  '<rect width="100" height="100" fill="#bfe3f5"/><path d="M0 74 26 34 44 60 62 26l38 48v26H0z" fill="#5d7f93"/><path d="m26 34 8 12-7-2-7 5zM62 26l10 15-9-3-9 5z" fill="#fff"/><path d="M0 74h100v26H0z" fill="#3f7f5a"/><circle cx="82" cy="18" r="8" fill="#ffd95e"/>',
  '<rect width="100" height="100" fill="#ffd36b"/><path d="M28 38 22 14l20 14zM72 38l6-24-20 14z" fill="#8a5a34"/><circle cx="50" cy="54" r="30" fill="#a9713f"/><ellipse cx="50" cy="66" rx="15" ry="12" fill="#f4dfc2"/><circle cx="39" cy="48" r="4" fill="#23150b"/><circle cx="61" cy="48" r="4" fill="#23150b"/><ellipse cx="50" cy="60" rx="5" ry="4" fill="#23150b"/><path d="M50 64v6m-6 2q6 5 12 0" stroke="#23150b" stroke-width="2" fill="none"/>',
  '<rect width="100" height="100" fill="#1d1238"/><path d="M20 0 6 100h30zM80 0 64 100h32z" fill="#7a2bd6" opacity=".6"/><path d="M50 0 36 100h28z" fill="#ff3d8b" opacity=".6"/><path d="M0 100V84q8-12 16 0 8-14 17 0 8-12 17 0 8-14 17 0 8-12 17 0 8-14 16 0v16z" fill="#07040f"/>',
];
const FEED = [['sunset.daily', 'Suggested for you', 0, '48,201', 'you need to see this one'], ['glowserum.co', 'Sponsored', 2, '1,934', 'Your skin called. Last day for 50% off'], ['maya_r', '', 1, '37', 'finally tried the new place on our street'], ['fluffiestpups', 'Suggested for you', 4, '212,540', 'wait for it...'], ['peak.chasers', 'Because you watched a video', 3, '96,018', 'would you hike this?'], ['nightout.deals', 'Sponsored', 5, '3,310', 'Tickets are almost gone'], ['viral.clips.hq', 'Popular near you', 5, '1,108,225', 'part 1 of 14']];
const HEART = '<path d="M12 20S3.5 14.8 3.5 9A4.4 4.4 0 0 1 12 7.2 4.4 4.4 0 0 1 20.5 9C20.5 14.8 12 20 12 20z"/>', ICONS = [HEART, '<path d="M20 12a8 8 0 1 0-3.3 6.5L20.5 19.5 19.5 16A8 8 0 0 0 20 12z"/>', '<path d="M21 4 3 10l7.5 3.5L14 21z M21 4 10.5 13.5"/>', '<path d="M6 4h12v16l-6-5-6 5z"/>'], TABS = ['<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>', '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>', '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>', '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m10 9 5 3-5 3z"/>', '<circle cx="12" cy="9" r="4"/><path d="M5 20q7-9 14 0"/>'];
const face = n => el('span', { className: 'face' }, svg('0 0 100 100', SCENES[n]));
const PICKS = [['Local news', 'City council votes on the new bus lanes', 'Two routes would run every ten minutes from spring.'], ['A favorite writer', 'What I learned from a year of long walks', 'Mostly that the phone can stay at home.'], ['A science magazine', 'A comet visible this week', 'Look west just after sunset, no telescope needed.'], ['A podcast', 'Episode 12: The history of the pencil', '34 minutes.'], ['A museum', 'Free Friday nights return in January', 'Doors stay open until nine.']];
let made = 0, seen = 0, ads = 0, others = 0;
const box = $('#endless'), brief = $('#mini-list');
function stories() { return el('div', { className: 'stories' }, ...['maya_r', 'nightout', 'peak', 'pups', 'glow'].map((n, i) => el('span', {}, face([1, 5, 3, 4, 2][i]), el('small', { textContent: n })))); }
function more() {
  for (let i = 0; i < 6; i++) {
    const [name, why, scene, likes, words] = FEED[made % FEED.length], like = el('button', { type: 'button', className: 'heart', ariaLabel: `Like ${name}'s post`, onclick: () => like.classList.toggle('on') }, svg('0 0 24 24', HEART));
    const card = el('div', { className: 'post' }, el('div', { className: 'who' }, face(scene), el('div', {}, el('b', { textContent: name }), el('small', { textContent: why || 'You follow this account' })), why ? el('span', { className: 'follow', textContent: why === 'Sponsored' ? 'Shop' : 'Follow' }) : ''),
      el('div', { className: 'photo' }, svg('0 0 100 100', SCENES[scene])), el('div', { className: 'icons' }, like, ...ICONS.slice(1).map(p => svg('0 0 24 24', p))), el('p', {}, el('b', { textContent: likes + ' likes' })), el('p', {}, el('b', { textContent: name + ' ' }), words));
    card.dataset.why = why; box.append(card); watch.observe(card); made++;
  }
}
const put = (id, v) => { $(id).textContent = v; };
const watch = new IntersectionObserver(list => {
  for (const e of list) if (e.isIntersecting) { watch.unobserve(e.target); seen++; const why = e.target.dataset.why; if (why === 'Sponsored') ads++; if (why) others++; }
  put('#t-seen', seen); put('#t-ads', ads); put('#t-other', others); put('#t-end', seen < 6 ? 'Keep going' : seen < 12 ? 'Not yet' : 'Never');
}, { root: box, threshold: 0.35 });
box.addEventListener('scroll', () => { if (box.scrollHeight - box.scrollTop - box.clientHeight < 1200) more(); }, { passive: true });
$('#fake-tabs').append(...TABS.map(t => svg('0 0 24 24', t)));
const chosen = new Set();
function draw(added) {
  brief.replaceChildren(...PICKS.filter(([n]) => chosen.has(n)).map(([n, t, line]) => el('li', { className: n === added ? 'in' : '' }, el('small', { textContent: n }), el('b', { textContent: t }), el('span', { textContent: line }))));
  $('#mini-empty').hidden = chosen.size > 0; $('#mini-end').hidden = !chosen.size; put('#t-mine', chosen.size);
}
function toggle(e) {
  if (e.target.checked) chosen.add(e.target.value); else chosen.delete(e.target.value);
  draw(e.target.checked ? e.target.value : '');
  const f = $('#finite'), added = f.querySelector('.in'); if (added) f.scrollTop = Math.max(0, added.offsetTop - f.offsetTop - 60);
}
$('#mini-picks').append(...PICKS.map(([n]) => el('label', {}, el('input', { type: 'checkbox', value: n, onchange: toggle }), n)));
export function openIntro() {
  box.replaceChildren(stories()); made = seen = ads = others = 0; more(); chosen.clear();
  for (const [i, c] of [...document.querySelectorAll('#mini-picks input')].entries()) { c.checked = i < 3; if (c.checked) chosen.add(c.value); }
  draw(); box.scrollTop = 0; $('#finite').scrollTop = 0;
}
