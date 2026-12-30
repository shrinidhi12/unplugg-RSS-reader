// Plays podcasts inside the app, and knows which sites the app never sends people to.
const PLATFORMS = /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|instagram\.com|tiktok\.com|facebook\.com|fb\.watch|fb\.com|threads\.(net|com)|x\.com|twitter\.com|t\.co|reddit\.com|redd\.it|snapchat\.com|linkedin\.com|lnkd\.in|pinterest\.com|pin\.it|bsky\.app|twitch\.tv)$/i;
const host = u => { try { return new URL(u).hostname; } catch { return ''; } };
export const isPlatform = (u, via) => PLATFORMS.test(host(u)) || via === 'mastodon' || via === 'bluesky';
export const siteName = u => host(u).replace(/^www\./, '');
export const kind = p => p.audio ? 'audio' : 'text';

// One audio bar that keeps playing while people read.
const $ = s => document.querySelector(s), au = $('#au'), places = () => { try { return JSON.parse(localStorage.getItem('places')) || {}; } catch { return {}; } };
let now = null, last = 0;
const keep = t => { if (!now) return; const all = places(); delete all[now.audio]; if (t) all[now.audio] = Math.floor(t); try { localStorage.setItem('places', JSON.stringify(Object.fromEntries(Object.entries(all).slice(-60)))); } catch {} };
export function playAudio(p) {
  if (now?.audio === p.audio) { au.play().catch(() => {}); return; }
  keep(au.currentTime); now = p; $('#audio').hidden = false; $('#au-title').textContent = `${p.title}, ${p.source}`; $('#au-note').textContent = '';
  au.src = p.audio; const at = places()[p.audio]; if (at) au.addEventListener('loadedmetadata', () => { au.currentTime = at; }, { once: true });
  au.playbackRate = +$('#au-speed').value; au.play().catch(() => {});
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: p.title, artist: p.source, artwork: p.image ? [{ src: p.image }] : [] });
    navigator.mediaSession.setActionHandler('seekbackward', () => { au.currentTime -= 15; }); navigator.mediaSession.setActionHandler('seekforward', () => { au.currentTime += 30; });
  }
}
au.ontimeupdate = () => { if (Math.abs(au.currentTime - last) > 5) { last = au.currentTime; keep(last); } };
au.onended = () => { keep(0); $('#au-note').textContent = "That's the end of the episode."; };
au.onerror = () => { if (now) $('#au-note').textContent = 'This audio could not be played.'; };
$('#au-back').onclick = () => { au.currentTime -= 15; }; $('#au-fwd').onclick = () => { au.currentTime += 30; };
$('#au-speed').onchange = e => { au.playbackRate = +e.target.value; };
$('#au-close').onclick = () => { keep(au.currentTime); now = null; au.pause(); au.removeAttribute('src'); au.load(); $('#audio').hidden = true; };
