// Dark mode. Runs before the page is drawn, so a dark page never flashes white. The choice stays on this device.
(() => {
  const device = matchMedia('(prefers-color-scheme: dark)'), root = document.documentElement;
  const choice = () => { try { return localStorage.getItem('theme') || 'light'; } catch { return 'light'; } };
  const isDark = () => choice() === 'dark' || choice() === 'auto' && device.matches;
  const draw = () => {
    const dark = isDark(); root.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#14151f' : '#f2ecdd');
    for (const b of document.querySelectorAll('.theme')) b.textContent = dark ? 'Light mode' : 'Dark mode';
    const s = document.querySelector('#theme'); if (s) s.value = choice();
    globalThis.Shell?.theme?.(dark);
  };
  const pick = v => { try { localStorage.setItem('theme', v); } catch {} draw(); };
  device.addEventListener('change', draw); addEventListener('storage', e => { if (e.key === 'theme') draw(); });
  document.addEventListener('DOMContentLoaded', () => {
    for (const b of document.querySelectorAll('.theme')) b.addEventListener('click', () => pick(isDark() ? 'light' : 'dark'));
    document.querySelector('#theme').addEventListener('change', e => pick(e.target.value)); draw();
  });
  globalThis.drawTheme = draw; draw();
})();
