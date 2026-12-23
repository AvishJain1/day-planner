// Small, dependency-free helpers shared by the app and the tests.

export const MIN_PER_DAY = 1440;

export function uid() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

export function pad(n) {
  return String(n).padStart(2, '0');
}

/** Date -> 'YYYY-MM-DD' in local time. */
export function toKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 'YYYY-MM-DD' -> Date at local midnight. */
export function fromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayKey(now = new Date()) {
  return toKey(now);
}

export function addDays(key, n) {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export function diffDays(a, b) {
  return Math.round((fromKey(a) - fromKey(b)) / 86400000);
}

export function weekday(key) {
  return fromKey(key).getDay(); // 0 = Sunday
}

export function startOfWeek(key, weekStartsOn = 1) {
  const wd = weekday(key);
  const back = (wd - weekStartsOn + 7) % 7;
  return addDays(key, -back);
}

export function minutesNow(now = new Date()) {
  return now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
}

export function snap(minutes, step = 5) {
  return Math.round(minutes / step) * step;
}

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/** 510 -> '8:30' (24h) or '8:30 AM' (12h). */
export function fmtTime(min, hour12 = false) {
  min = ((Math.round(min) % MIN_PER_DAY) + MIN_PER_DAY) % MIN_PER_DAY;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!hour12) return `${pad(h)}:${pad(m)}`;
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${suffix}`;
}

/** 95 -> '1h 35m', 45 -> '45m'. */
export function fmtDuration(min) {
  min = Math.max(0, Math.round(min));
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m}m`;
  if (!m) return `${h}h`;
  return `${h}h ${m}m`;
}

/** Seconds -> 'mm:ss' or 'h:mm:ss'. */
export function fmtClock(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** 'HH:MM' -> minutes. */
export function parseTime(str) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(str).trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  return h * 60 + mm;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

export function dayName(key, short = false) {
  const n = DAY_NAMES[weekday(key)];
  return short ? n.slice(0, 3) : n;
}

export function monthName(index, short = false) {
  const n = MONTHS[index];
  return short ? n.slice(0, 3) : n;
}

export function prettyDate(key, today = todayKey()) {
  const diff = diffDays(key, today);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  const d = fromKey(key);
  return `${dayName(key, true)} ${d.getDate()} ${monthName(d.getMonth(), true)}`;
}

/**
 * Lay out overlapping blocks side by side.
 * Takes [{id,start,duration}] and returns Map id -> {col, cols}.
 */
export function layoutColumns(blocks) {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.duration - a.duration);
  const result = new Map();
  let cluster = [];
  let clusterEnd = -1;

  const flush = () => {
    const colEnds = [];
    const assigned = [];
    for (const b of cluster) {
      let col = colEnds.findIndex((end) => end <= b.start);
      if (col === -1) { col = colEnds.length; colEnds.push(0); }
      colEnds[col] = b.start + b.duration;
      assigned.push([b.id, col]);
    }
    for (const [id, col] of assigned) result.set(id, { col, cols: colEnds.length });
    cluster = [];
    clusterEnd = -1;
  };

  for (const b of sorted) {
    if (cluster.length && b.start >= clusterEnd) flush();
    cluster.push(b);
    clusterEnd = Math.max(clusterEnd, b.start + b.duration);
  }
  if (cluster.length) flush();
  return result;
}

/** Find the first free slot of `duration` minutes at or after `from`. */
export function nextFreeSlot(blocks, duration, from, dayEnd = MIN_PER_DAY) {
  const busy = blocks
    .map((b) => [b.start, b.start + b.duration])
    .sort((a, b) => a[0] - b[0]);
  let t = from;
  for (const [s, e] of busy) {
    if (e <= t) continue;
    if (s >= t + duration) break;
    t = Math.max(t, e);
  }
  return t + duration <= dayEnd ? t : null;
}
