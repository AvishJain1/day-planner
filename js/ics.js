// Calendar files (.ics, RFC 5545): export blocks and import events.

import { pad, toKey, weekday } from './util.js';
import { makeBlock } from './model.js';

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function esc(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function unesc(text) {
  return String(text ?? '')
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

/** Lines longer than 75 octets are folded with a leading space. */
function fold(line) {
  const out = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ' ' + rest.slice(74);
  }
  out.push(rest);
  return out.join('\r\n');
}

function localStamp(key, minutes) {
  const [y, m, d] = key.split('-');
  const h = Math.floor(minutes / 60);
  const mm = minutes % 60;
  return `${y}${m}${d}T${pad(h)}${pad(mm)}00`;
}

function utcStamp(date = new Date()) {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T`
    + `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function addMinutes(key, minutes) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 0, minutes);
  return { key: toKey(dt), min: dt.getHours() * 60 + dt.getMinutes() };
}

export function exportIcs(blocks, { now = new Date() } = {}) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Dayline//Day Planner//EN',
    'CALSCALE:GREGORIAN',
  ];
  for (const b of blocks) {
    if (!b.date || b.start == null) continue;
    const end = addMinutes(b.date, b.start + b.duration);
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${b.id}@dayline`);
    lines.push(`DTSTAMP:${utcStamp(now)}`);
    lines.push(`DTSTART:${localStamp(b.date, b.start)}`);
    lines.push(`DTEND:${localStamp(end.key, end.min)}`);
    lines.push(`SUMMARY:${esc(`${b.icon ? b.icon + ' ' : ''}${b.title}`)}`);
    const notes = [b.notes, ...b.subtasks.map((s) => `${s.done ? '[x]' : '[ ]'} ${s.text}`)]
      .filter(Boolean).join('\n');
    if (notes) lines.push(`DESCRIPTION:${esc(notes)}`);
    if (b.repeat) {
      let rule = '';
      if (b.repeat.freq === 'daily') rule = 'FREQ=DAILY';
      if (b.repeat.freq === 'weekdays') rule = 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
      if (b.repeat.freq === 'weekly') {
        const days = b.repeat.days?.length ? b.repeat.days : [weekday(b.date)];
        rule = `FREQ=WEEKLY;BYDAY=${days.map((d) => DAY_CODES[d]).join(',')}`;
      }
      if (b.repeat.until) rule += `;UNTIL=${b.repeat.until.replace(/-/g, '')}T235959`;
      lines.push(`RRULE:${rule}`);
      for (const skip of b.skipDates || []) lines.push(`EXDATE:${localStamp(skip, b.start)}`);
    }
    if (!b.repeat && b.done) lines.push('STATUS:CONFIRMED');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

function unfold(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
}

/** Parse 'DTSTART;TZID=X:20261224T083000' style values into a local Date or a date key. */
function parseStamp(params, value) {
  if (/VALUE=DATE(?!-)/i.test(params) || /^\d{8}$/.test(value)) {
    const y = value.slice(0, 4); const m = value.slice(4, 6); const d = value.slice(6, 8);
    return { allDay: true, key: `${y}-${m}-${d}` };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(value);
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '00', z] = m;
  const date = z
    ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s))
    : new Date(+y, +mo - 1, +d, +h, +mi, +s);
  return { allDay: false, date };
}

function parseDuration(value) {
  const m = /^-?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value || '');
  if (!m) return null;
  const [, w = 0, d = 0, h = 0, mi = 0] = m;
  return (+w * 7 + +d) * 1440 + +h * 60 + +mi;
}

/**
 * Turn .ics text into blocks. Timed events become scheduled blocks; all-day
 * events go to the inbox. Returns {blocks, skipped}.
 */
export function importIcs(text) {
  const lines = unfold(text).split('\n');
  const events = [];
  let cur = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const head = line.slice(0, idx);
    const value = line.slice(idx + 1);
    const [name, ...params] = head.split(';');
    cur[name.toUpperCase()] = { params: params.join(';'), value };
  }

  const blocks = [];
  let skipped = 0;
  for (const ev of events) {
    const title = unesc(ev.SUMMARY?.value || 'Untitled event').trim();
    const notes = unesc(ev.DESCRIPTION?.value || '').trim();
    const start = ev.DTSTART && parseStamp(ev.DTSTART.params, ev.DTSTART.value);
    if (!start) { skipped++; continue; }
    if (start.allDay) {
      blocks.push(makeBlock({ title, notes, icon: '📌', color: 'slate', duration: 30 }));
      continue;
    }
    let duration = 60;
    if (ev.DTEND) {
      const end = parseStamp(ev.DTEND.params, ev.DTEND.value);
      if (end && !end.allDay) duration = Math.round((end.date - start.date) / 60000);
    } else if (ev.DURATION) {
      duration = parseDuration(ev.DURATION.value) ?? 60;
    }
    duration = Math.max(5, Math.min(duration, 1440 - 1));
    const key = toKey(start.date);
    const startMin = start.date.getHours() * 60 + start.date.getMinutes();
    duration = Math.min(duration, 1440 - startMin);

    let repeat = null;
    if (ev.RRULE) {
      const rule = Object.fromEntries(ev.RRULE.value.split(';').map((p) => p.split('=')));
      let until = null;
      if (rule.UNTIL) until = `${rule.UNTIL.slice(0, 4)}-${rule.UNTIL.slice(4, 6)}-${rule.UNTIL.slice(6, 8)}`;
      if (rule.FREQ === 'DAILY' && (!rule.INTERVAL || rule.INTERVAL === '1')) {
        repeat = { freq: 'daily', days: [], until };
      } else if (rule.FREQ === 'WEEKLY' && (!rule.INTERVAL || rule.INTERVAL === '1')) {
        const days = (rule.BYDAY || DAY_CODES[start.date.getDay()])
          .split(',').map((c) => DAY_CODES.indexOf(c.slice(-2))).filter((d) => d >= 0);
        const isWeekdays = days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d));
        repeat = isWeekdays ? { freq: 'weekdays', days: [], until } : { freq: 'weekly', days, until };
      }
    }
    // Strip a leading emoji off the title and use it as the icon.
    let icon = '📅';
    const em = /^(\p{Extended_Pictographic}\uFE0F?)\s+(.*)$/u.exec(title);
    let cleanTitle = title;
    if (em) { icon = em[1]; cleanTitle = em[2]; }

    blocks.push(makeBlock({
      title: cleanTitle, icon, color: 'sky', notes, date: key, start: startMin, duration, repeat,
    }));
  }
  return { blocks, skipped };
}
