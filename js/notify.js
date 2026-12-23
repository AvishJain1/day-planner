// Reminders before a block starts and when it ends. They fire while the app
// is open or running in the background (there is no server to push them).

import { blocksForDay } from './model.js';
import { todayKey, addDays, fromKey, fmtTime } from './util.js';
import { toast } from './ui.js';

let timers = [];

export async function requestNotifications() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const res = await Notification.requestPermission();
  return res === 'granted';
}

export function chime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    const notes = [659.25, 880, 1318.5];
    notes.forEach((f, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const t = ac.currentTime + i * 0.16;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      o.connect(g).connect(ac.destination);
      o.start(t);
      o.stop(t + 0.65);
    });
    setTimeout(() => ac.close(), 1400);
  } catch { /* no audio */ }
}

async function show(title, body, tag) {
  toast(`${title}. ${body}`, { timeout: 6000 });
  chime();
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', renotify: true };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, opts);
    else new Notification(title, opts);
  } catch {
    try { new Notification(title, opts); } catch { /* ignore */ }
  }
}

export function scheduleReminders(state) {
  timers.forEach(clearTimeout);
  timers = [];
  const s = state.settings;
  if (!s.notifications) return;
  const now = Date.now();
  const horizon = now + 26 * 3600 * 1000;
  for (const key of [todayKey(), addDays(todayKey(), 1)]) {
    const base = fromKey(key).getTime();
    for (const b of blocksForDay(state, key)) {
      if (b.done) continue;
      const startAt = base + b.start * 60000;
      const endAt = base + (b.start + b.duration) * 60000;
      const remindAt = startAt - s.remindBefore * 60000;
      const add = (at, fn) => {
        if (at > now && at < horizon) timers.push(setTimeout(fn, at - now));
      };
      add(remindAt, () => show(
        `${b.icon} ${b.title}`,
        s.remindBefore ? `Starts in ${s.remindBefore} min, at ${fmtTime(b.start, s.hour12)}` : `Starting now, until ${fmtTime(b.start + b.duration, s.hour12)}`,
        `start-${b.id}-${key}`,
      ));
      if (s.notifyEnd) {
        add(endAt, () => show(`${b.icon} ${b.title} is over`, 'Tick it off if you finished it.', `end-${b.id}-${key}`));
      }
    }
  }
}
