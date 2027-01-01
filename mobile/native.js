// What the phone apps add to the web page: a daily reminder, the share sheet, and a second copy of the list,
// because a phone may clear a web view's storage when space runs low. Starts the page once that is in place.
import { Capacitor, SystemBars } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
window.Capacitor ??= Capacitor;
try {
  if (!localStorage.getItem('sources')) { const { value } = await Preferences.get({ key: 'copy' }); for (const [k, v] of Object.entries(JSON.parse(value || '{}'))) localStorage.setItem(k, v); }
} catch {}
const keep = () => Preferences.set({ key: 'copy', value: JSON.stringify(Object.fromEntries(Object.entries(localStorage))) }).catch(() => {});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keep(); });
const ID = 1;
window.Shell = {
  // Keeps the clock and battery readable on top of the page.
  theme(dark) { SystemBars.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(() => {}); },
  async remind(time) {
    const [hour, minute] = time.split(':').map(Number), ok = await LocalNotifications.requestPermissions();
    if (ok.display !== 'granted') return "Notifications are off. You can turn them on in your phone's settings.";
    await LocalNotifications.cancel({ notifications: [{ id: ID }] }).catch(() => {});
    await LocalNotifications.schedule({ notifications: [{ id: ID, title: 'Your brief is ready', body: 'Have a quick read, then get on with your day.', schedule: { on: { hour, minute }, repeats: true } }] });
    return "Done! We'll nudge you once a day.";
  },
  async forget() { await LocalNotifications.cancel({ notifications: [{ id: ID }] }).catch(() => {}); await Preferences.remove({ key: 'copy' }); },
  async share(name, text) { const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 }); await Share.share({ title: name, files: [uri] }).catch(() => {}); },
};
window.drawTheme?.();
await import('./app.js');
