// Pure data logic: blocks, repeats, templates, rollover. No DOM here, so it is
// covered by the tests in /tests.

import { uid, addDays, weekday, diffDays, todayKey } from './util.js';

export const COLORS = [
  { id: 'tangerine', name: 'Tangerine', hex: '#F26B3A' },
  { id: 'sun', name: 'Sun', hex: '#E9A23B' },
  { id: 'moss', name: 'Moss', hex: '#4E9A62' },
  { id: 'teal', name: 'Teal', hex: '#2A9D9A' },
  { id: 'sky', name: 'Sky', hex: '#3B82D6' },
  { id: 'iris', name: 'Iris', hex: '#6B5BD2' },
  { id: 'berry', name: 'Berry', hex: '#C2457A' },
  { id: 'slate', name: 'Slate', hex: '#5F6B7A' },
];

export const ICONS = [
  '📚', '🧪', '🧮', '⚛️', '✏️', '💻', '🎧', '🥁', '🎸', '🏃', '🏸', '⚽',
  '🧘', '🍳', '🍽️', '☕', '🛏️', '🚿', '🚌', '🧹', '🛒', '💬', '📞', '📝',
  '🎯', '🧠', '🌱', '🎨', '📷', '🎮', '📺', '🐶', '💊', '💡', '⏸️', '⭐',
];

export function colorHex(id) {
  return (COLORS.find((c) => c.id === id) || COLORS[0]).hex;
}

export function emptyState() {
  return {
    version: 1,
    blocks: [],
    templates: [],
    focusLog: [], // {date, minutes, blockId?}
    settings: {
      theme: 'system',
      hour12: false,
      dayStart: 6 * 60,
      dayEnd: 24 * 60,
      remindBefore: 5,
      notifyEnd: true,
      notifications: false,
      rollover: 'inbox', // 'inbox' | 'today' | 'off'
      weekStartsOn: 1,
      pxPerMin: 1.3,
      onboarded: false,
    },
    lastRollover: null,
  };
}

export function makeBlock(fields = {}) {
  return {
    id: uid(),
    title: 'New block',
    icon: '🎯',
    color: 'tangerine',
    date: null, // 'YYYY-MM-DD' or null for the inbox
    start: null, // minutes from midnight
    duration: 30,
    done: false,
    notes: '',
    subtasks: [],
    repeat: null, // {freq:'daily'|'weekdays'|'weekly', days:[0..6], until:null}
    doneDates: [], // repeating blocks: dates marked done
    skipDates: [], // repeating blocks: dates removed
    createdAt: Date.now(),
    ...fields,
  };
}

/** Does a repeating block occur on `key`? */
export function occursOn(block, key) {
  const r = block.repeat;
  if (!r) return block.date === key;
  if (!block.date || diffDays(key, block.date) < 0) return false;
  if (r.until && diffDays(key, r.until) > 0) return false;
  if (block.skipDates?.includes(key)) return false;
  const wd = weekday(key);
  if (r.freq === 'daily') return true;
  if (r.freq === 'weekdays') return wd >= 1 && wd <= 5;
  if (r.freq === 'weekly') return (r.days?.length ? r.days : [weekday(block.date)]).includes(wd);
  return false;
}

/**
 * Everything scheduled on a day, as occurrence objects:
 * {...block, occDate, isRepeat, done}
 */
export function blocksForDay(state, key) {
  const out = [];
  for (const b of state.blocks) {
    if (b.start == null) continue;
    if (!occursOn(b, key)) continue;
    const isRepeat = !!b.repeat;
    out.push({
      ...b,
      occDate: key,
      isRepeat,
      done: isRepeat ? (b.doneDates || []).includes(key) : b.done,
    });
  }
  return out.sort((a, b) => a.start - b.start);
}

export function inboxBlocks(state) {
  return state.blocks
    .filter((b) => b.start == null || b.date == null)
    .sort((a, b) => (a.rolledFrom ? 0 : 1) - (b.rolledFrom ? 0 : 1) || a.createdAt - b.createdAt);
}

export function findBlock(state, id) {
  return state.blocks.find((b) => b.id === id) || null;
}

export function setDone(state, id, key, done) {
  const b = findBlock(state, id);
  if (!b) return;
  if (b.repeat) {
    const set = new Set(b.doneDates || []);
    if (done) set.add(key); else set.delete(key);
    b.doneDates = [...set].sort();
  } else {
    b.done = done;
    b.doneAt = done ? Date.now() : null;
  }
}

/**
 * Move one occurrence of a block. For a repeating block this detaches the
 * occurrence into its own one-off block, so the rest of the series stays put.
 * Returns the id of the block that now holds the occurrence.
 */
export function moveOccurrence(state, id, fromKey, toKey, start, duration) {
  const b = findBlock(state, id);
  if (!b) return null;
  if (!b.repeat) {
    b.date = toKey;
    b.start = start;
    if (duration != null) b.duration = duration;
    delete b.rolledFrom;
    return b.id;
  }
  const wasDone = (b.doneDates || []).includes(fromKey);
  b.skipDates = [...new Set([...(b.skipDates || []), fromKey])];
  b.doneDates = (b.doneDates || []).filter((d) => d !== fromKey);
  const copy = makeBlock({
    title: b.title, icon: b.icon, color: b.color, notes: b.notes,
    subtasks: b.subtasks.map((s) => ({ ...s, id: uid() })),
    date: toKey, start, duration: duration ?? b.duration, done: wasDone,
    seriesId: b.id,
  });
  state.blocks.push(copy);
  return copy.id;
}

/** Remove one occurrence, or the whole block when it doesn't repeat. */
export function deleteOccurrence(state, id, key, wholeSeries = false) {
  const b = findBlock(state, id);
  if (!b) return;
  if (b.repeat && !wholeSeries) {
    b.skipDates = [...new Set([...(b.skipDates || []), key])];
  } else {
    state.blocks = state.blocks.filter((x) => x.id !== id);
  }
}

export function unschedule(state, id, key) {
  const b = findBlock(state, id);
  if (!b) return;
  if (b.repeat) {
    b.skipDates = [...new Set([...(b.skipDates || []), key])];
    state.blocks.push(makeBlock({
      title: b.title, icon: b.icon, color: b.color, notes: b.notes,
      subtasks: b.subtasks.map((s) => ({ ...s, id: uid() })), duration: b.duration,
    }));
    return;
  }
  b.date = null;
  b.start = null;
  b.done = false;
}

/**
 * Unfinished one-off blocks from earlier days go to the inbox (or onto today
 * at the same time). Returns how many moved.
 */
export function rollover(state, today = todayKey()) {
  const mode = state.settings.rollover;
  if (mode === 'off') { state.lastRollover = today; return 0; }
  let moved = 0;
  for (const b of state.blocks) {
    if (b.repeat || b.done || !b.date || b.start == null) continue;
    if (diffDays(b.date, today) >= 0) continue;
    // Only carry over blocks from the last 14 days, so old history stays put.
    if (diffDays(today, b.date) > 14) continue;
    b.rolledFrom = b.date;
    if (mode === 'today') {
      b.date = today;
    } else {
      b.date = null;
      b.start = null;
    }
    moved++;
  }
  state.lastRollover = today;
  return moved;
}

export function templateFromDay(state, key, name) {
  const blocks = blocksForDay(state, key).map((b) => ({
    title: b.title, icon: b.icon, color: b.color, start: b.start, duration: b.duration,
    subtasks: b.subtasks.map((s) => s.text),
  }));
  return { id: uid(), name, blocks };
}

export function applyTemplate(state, template, key, { replace = false } = {}) {
  if (replace) {
    for (const b of blocksForDay(state, key)) deleteOccurrence(state, b.id, key);
  }
  for (const t of template.blocks) {
    state.blocks.push(makeBlock({
      title: t.title, icon: t.icon, color: t.color, start: t.start, duration: t.duration,
      date: key, subtasks: (t.subtasks || []).map((text) => ({ id: uid(), text, done: false })),
    }));
  }
  return template.blocks.length;
}

/** Day stats: minutes planned, minutes done, block counts. */
export function dayTotals(state, key) {
  const list = blocksForDay(state, key);
  let planned = 0; let done = 0; let doneCount = 0;
  for (const b of list) {
    planned += b.duration;
    if (b.done) { done += b.duration; doneCount++; }
  }
  return { planned, done, count: list.length, doneCount };
}

export function focusMinutes(state, key) {
  return state.focusLog.filter((f) => f.date === key).reduce((s, f) => s + f.minutes, 0);
}

/** Consecutive days, ending today or yesterday, with at least one finished block. */
export function streak(state, today = todayKey()) {
  let n = 0;
  let key = today;
  if (!dayTotals(state, key).doneCount) key = addDays(key, -1);
  while (dayTotals(state, key).doneCount > 0) {
    n++;
    key = addDays(key, -1);
    if (n > 3650) break;
  }
  return n;
}

export const STARTER_TEMPLATES = [
  {
    name: 'Study day',
    blocks: [
      ['Session 1', '🧮', 'tangerine', 510, 90], ['Break', '☕', 'slate', 600, 30],
      ['Session 2', '⚛️', 'sky', 630, 60], ['Break', '☕', 'slate', 690, 15],
      ['Session 3', '🧪', 'moss', 705, 75], ['Lunch', '🍽️', 'sun', 780, 30],
      ['Session 4', '🧮', 'tangerine', 810, 90], ['Break', '☕', 'slate', 900, 30],
      ['Session 5', '⚛️', 'sky', 930, 90], ['Break', '☕', 'slate', 1020, 30],
      ['Session 6', '🧪', 'moss', 1050, 90], ['Break', '☕', 'slate', 1140, 15],
      ['Session 7', '📚', 'iris', 1155, 90], ['Dinner', '🍽️', 'sun', 1245, 30],
      ['Session 8', '✏️', 'berry', 1275, 105],
    ],
  },
  {
    name: 'Deep work day',
    blocks: [
      ['Morning routine', '🧘', 'teal', 420, 45], ['Deep work', '🧠', 'iris', 480, 120],
      ['Walk', '🏃', 'moss', 600, 20], ['Deep work', '🧠', 'iris', 630, 90],
      ['Lunch', '🍽️', 'sun', 750, 45], ['Messages and admin', '💬', 'slate', 810, 45],
      ['Shallow work', '💻', 'sky', 870, 90], ['Exercise', '🏃', 'moss', 1080, 60],
      ['Read', '📚', 'berry', 1290, 30],
    ],
  },
  {
    name: 'Easy weekend',
    blocks: [
      ['Slow breakfast', '🍳', 'sun', 570, 45], ['Chores', '🧹', 'slate', 630, 60],
      ['Hobby time', '🎨', 'berry', 720, 120], ['Lunch', '🍽️', 'sun', 840, 45],
      ['Outside', '🌱', 'moss', 960, 120], ['Film night', '📺', 'iris', 1200, 120],
    ],
  },
].map((t) => ({
  id: `starter-${t.name.toLowerCase().replace(/\s+/g, '-')}`,
  name: t.name,
  starter: true,
  blocks: t.blocks.map(([title, icon, color, start, duration]) => ({ title, icon, color, start, duration })),
}));

/** Make sure loaded data has every field the current version expects. */
export function migrate(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  const state = { ...base, ...raw, settings: { ...base.settings, ...(raw.settings || {}) } };
  state.blocks = (raw.blocks || []).map((b) => makeBlock(b));
  state.templates = Array.isArray(raw.templates) ? raw.templates : [];
  state.focusLog = Array.isArray(raw.focusLog) ? raw.focusLog : [];
  return state;
}
