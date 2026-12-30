// The short, hands-on introduction for people new to RSS: scroll a feed that never ends, then build one that does.
const $ = s => document.querySelector(s), el = (t, props = {}, ...kids) => { const e = Object.assign(document.createElement(t), props); e.append(...kids); return e; };
const FEED = ['Suggested for you', 'Ad', 'Someone you follow', 'Suggested for you', 'Because you paused on this', 'Ad', 'Popular near you'], SHAPES = ['sun', 'wave', 'blocks', 'dots'];
const PICKS = [['Local news', 'City council votes on the new bus lanes'], ['A favorite writer', 'What I learned from a year of long walks'], ['A science magazine', 'A comet visible this week, and where to look'], ['A podcast', 'Episode 12: The history of the pencil'], ['A museum', 'Free Friday nights return in January']];
let made = 0, seen = 0, mine = 0, step = 1;
const box = $('#endless'), brief = $('#mini-list');
function more() { for (let i = 0; i < 6; i++) { const kind = FEED[made % FEED.length], card = el('div', { className: 'fake' + (kind === 'Ad' ? ' ad' : '') }, el('small', { textContent: kind }), el('div', { className: 'art ' + SHAPES[made % 4] }), el('i'), el('i', { className: 's' })); card.dataset.mine = kind === 'Someone you follow' ? 1 : ''; box.append(card); watch.observe(card); made++; } }
const watch = new IntersectionObserver(list => {
  for (const e of list) if (e.isIntersecting) { watch.unobserve(e.target); seen++; if (e.target.dataset.mine) mine++; }
  $('#endless-count').textContent = seen < 4 ? 'Scroll down. Try to reach the end.' : `${seen} posts so far. ${mine === 1 ? '1 was' : mine + ' were'} from someone you follow.` + (seen >= 12 ? ' There is no end.' : '');
}, { root: box, threshold: 0.4 });
box.addEventListener('scroll', () => { if (box.scrollHeight - box.scrollTop - box.clientHeight < 700) more(); }, { passive: true });
const chosen = new Set();
function draw(added) {
  brief.replaceChildren(...PICKS.filter(([n]) => chosen.has(n)).map(([n, t]) => el('li', { className: n === added ? 'in' : '' }, el('small', { textContent: n }), el('b', { textContent: t }))));
  $('#mini-empty').hidden = chosen.size > 0; $('#mini-end').hidden = !chosen.size;
  $('#mini-count').textContent = chosen.size ? `${chosen.size} ${chosen.size === 1 ? 'story' : 'stories'}, then you're done.` : 'Tap a source to follow it.';
}
$('#mini-picks').append(...PICKS.map(([n]) => el('label', {}, el('input', { type: 'checkbox', onchange: e => { e.target.checked ? chosen.add(n) : chosen.delete(n); draw(e.target.checked ? n : ''); } }), n)));
function go(n, focus = true) {
  step = n; for (const s of document.querySelectorAll('#new [data-step]')) s.hidden = +s.dataset.step !== n;
  $('#intro-at').textContent = `${n} of 3`; $('#intro-bar').value = n; $('#intro-next').hidden = n === 3; $('#intro-skip').hidden = n === 3; $('#intro-next').textContent = n === 1 ? "Now try one that ends" : 'So what is RSS?';
  if (focus) { scrollTo(0, 0); $(`#new [data-step="${n}"] h1`).focus({ preventScroll: true }); }
}
$('#intro-next').onclick = () => go(step + 1); $('#intro-skip').onclick = () => go(3);
$('#intro-back').onclick = () => { if (step > 1) go(step - 1); else location.hash = 'welcome'; };
export function openIntro() { box.replaceChildren(); made = seen = mine = 0; box.scrollTop = 0; more(); chosen.clear(); for (const c of document.querySelectorAll('#mini-picks input')) c.checked = false; draw(); go(1, false); }
