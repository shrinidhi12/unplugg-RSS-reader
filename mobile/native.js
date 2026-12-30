// What the phone apps add to the web page: a daily reminder, the share sheet, and a second copy of the list,
// because a phone may clear a web view's storage when space runs low. Starts the page once that is in place.
import { Capacitor } from '@capacitor/core';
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
  async remind(time) {
    const [hour, minute] = time.split(':').map(Number), ok = await LocalNotifications.requestPermissions();
    if (ok.display !== 'granted') return "Notifications are off for this app. Turn them on in your phone's settings.";
    await LocalNotifications.cancel({ notifications: [{ id: ID }] }).catch(() => {});
    await LocalNotifications.schedule({ notifications: [{ id: ID, title: 'Your brief is ready', body: 'A few minutes, then you are done for the day.', schedule: { on: { hour, minute }, repeats: true } }] });
    return 'Done. One reminder a day, and nothing else.';
  },
  async forget() { await LocalNotifications.cancel({ notifications: [{ id: ID }] }).catch(() => {}); await Preferences.remove({ key: 'copy' }); },
  async share(name, text) { const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 }); await Share.share({ title: name, files: [uri] }).catch(() => {}); },
};
await import('./app.js');
