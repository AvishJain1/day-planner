import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyState, makeBlock, blocksForDay, occursOn, setDone, moveOccurrence, rollover,
  inboxBlocks, applyTemplate, templateFromDay, dayTotals, streak, STARTER_TEMPLATES,
  deleteOccurrence, unschedule, migrate,
} from '../js/model.js';
import { layoutColumns, nextFreeSlot, fmtTime, fmtDuration, startOfWeek, addDays } from '../js/util.js';
import { exportIcs, importIcs } from '../js/ics.js';

test('one-off blocks appear only on their day', () => {
  const s = emptyState();
  s.blocks.push(makeBlock({ title: 'Maths', date: '2026-12-24', start: 510, duration: 90 }));
  assert.equal(blocksForDay(s, '2026-12-24').length, 1);
  assert.equal(blocksForDay(s, '2026-12-25').length, 0);
});

test('repeats: daily, weekdays, weekly, until and skips', () => {
  const daily = makeBlock({ date: '2026-12-24', start: 0, repeat: { freq: 'daily', days: [] } });
  assert.ok(occursOn(daily, '2026-12-31'));
  assert.ok(!occursOn(daily, '2026-12-23'), 'not before its first day');

  const wk = makeBlock({ date: '2026-12-21', start: 0, repeat: { freq: 'weekdays', days: [] } });
  assert.ok(occursOn(wk, '2026-12-25')); // Friday
  assert.ok(!occursOn(wk, '2026-12-26')); // Saturday

  const weekly = makeBlock({ date: '2026-12-21', start: 0, repeat: { freq: 'weekly', days: [1, 3] } });
  assert.ok(occursOn(weekly, '2026-12-23')); // Wednesday
  assert.ok(!occursOn(weekly, '2026-12-24'));

  const until = makeBlock({ date: '2026-12-24', start: 0, repeat: { freq: 'daily', days: [], until: '2026-12-26' } });
  assert.ok(occursOn(until, '2026-12-26'));
  assert.ok(!occursOn(until, '2026-12-27'));

  daily.skipDates = ['2026-12-28'];
  assert.ok(!occursOn(daily, '2026-12-28'));
});

test('done state is per day for repeating blocks', () => {
  const s = emptyState();
  const b = makeBlock({ date: '2026-12-24', start: 60, repeat: { freq: 'daily', days: [] } });
  s.blocks.push(b);
  setDone(s, b.id, '2026-12-25', true);
  assert.equal(blocksForDay(s, '2026-12-25')[0].done, true);
  assert.equal(blocksForDay(s, '2026-12-26')[0].done, false);
});

test('moving one occurrence of a series detaches it', () => {
  const s = emptyState();
  const b = makeBlock({ title: 'Run', date: '2026-12-24', start: 420, duration: 30, repeat: { freq: 'daily', days: [] } });
  s.blocks.push(b);
  const newId = moveOccurrence(s, b.id, '2026-12-26', '2026-12-26', 480);
  assert.notEqual(newId, b.id);
  const day = blocksForDay(s, '2026-12-26');
  assert.equal(day.length, 1);
  assert.equal(day[0].start, 480);
  assert.equal(blocksForDay(s, '2026-12-27')[0].start, 420);
});

test('rollover moves unfinished past blocks to the inbox', () => {
  const s = emptyState();
  s.blocks.push(makeBlock({ title: 'Unfinished', date: '2026-12-23', start: 600 }));
  s.blocks.push(makeBlock({ title: 'Done', date: '2026-12-23', start: 700, done: true }));
  s.blocks.push(makeBlock({ title: 'Today', date: '2026-12-24', start: 600 }));
  assert.equal(rollover(s, '2026-12-24'), 1);
  const inbox = inboxBlocks(s);
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].rolledFrom, '2026-12-23');

  const s2 = emptyState();
  s2.settings.rollover = 'today';
  s2.blocks.push(makeBlock({ date: '2026-12-23', start: 600 }));
  rollover(s2, '2026-12-24');
  assert.equal(blocksForDay(s2, '2026-12-24').length, 1);
});

test('templates round-trip and the study day has 15 blocks', () => {
  const s = emptyState();
  const study = STARTER_TEMPLATES.find((t) => t.name === 'Study day');
  assert.equal(applyTemplate(s, study, '2026-12-24'), 15);
  const t = templateFromDay(s, '2026-12-24', 'Copy');
  applyTemplate(s, t, '2026-12-25');
  assert.equal(blocksForDay(s, '2026-12-25').length, 15);
  applyTemplate(s, t, '2026-12-25', { replace: true });
  assert.equal(blocksForDay(s, '2026-12-25').length, 15);
});

test('day totals and streak', () => {
  const s = emptyState();
  const a = makeBlock({ date: '2026-12-23', start: 60, duration: 60, done: true });
  const b = makeBlock({ date: '2026-12-24', start: 60, duration: 30, done: true });
  const c = makeBlock({ date: '2026-12-24', start: 120, duration: 30 });
  s.blocks.push(a, b, c);
  assert.deepEqual(dayTotals(s, '2026-12-24'), { planned: 60, done: 30, count: 2, doneCount: 1 });
  assert.equal(streak(s, '2026-12-24'), 2);
  assert.equal(streak(s, '2026-12-25'), 2, 'today not started yet keeps the streak');
});

test('delete and unschedule', () => {
  const s = emptyState();
  const series = makeBlock({ date: '2026-12-24', start: 60, repeat: { freq: 'daily', days: [] } });
  const one = makeBlock({ date: '2026-12-24', start: 200 });
  s.blocks.push(series, one);
  deleteOccurrence(s, series.id, '2026-12-25');
  assert.equal(blocksForDay(s, '2026-12-25').length, 0);
  assert.equal(blocksForDay(s, '2026-12-26').length, 1);
  unschedule(s, one.id, '2026-12-24');
  assert.equal(inboxBlocks(s).length, 1);
});

test('layout puts overlapping blocks in columns', () => {
  const m = layoutColumns([
    { id: 'a', start: 0, duration: 60 },
    { id: 'b', start: 30, duration: 60 },
    { id: 'c', start: 120, duration: 30 },
  ]);
  assert.deepEqual(m.get('a'), { col: 0, cols: 2 });
  assert.deepEqual(m.get('b'), { col: 1, cols: 2 });
  assert.deepEqual(m.get('c'), { col: 0, cols: 1 });
});

test('next free slot skips busy time', () => {
  const busy = [{ start: 480, duration: 60 }, { start: 560, duration: 30 }];
  assert.equal(nextFreeSlot(busy, 30, 480), 590);
  assert.equal(nextFreeSlot(busy, 20, 480), 540);
  assert.equal(nextFreeSlot(busy, 60, 1400), null);
});

test('formatting helpers', () => {
  assert.equal(fmtTime(510), '08:30');
  assert.equal(fmtTime(780, true), '1:00 PM');
  assert.equal(fmtTime(0, true), '12:00 AM');
  assert.equal(fmtDuration(95), '1h 35m');
  assert.equal(startOfWeek('2026-12-24'), '2026-12-21');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('ics export then import keeps blocks and repeats', () => {
  const blocks = [
    makeBlock({ title: 'Physics, waves', icon: '⚛️', date: '2026-12-24', start: 630, duration: 60, notes: 'Ch 3; problems' }),
    makeBlock({ title: 'Gym', icon: '🏃', date: '2026-12-21', start: 1080, duration: 45, repeat: { freq: 'weekly', days: [1, 3, 5] } }),
    makeBlock({ title: 'Inbox only' }),
  ];
  const text = exportIcs(blocks);
  assert.match(text, /BEGIN:VCALENDAR/);
  assert.match(text, /RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR/);
  const { blocks: back } = importIcs(text);
  assert.equal(back.length, 2);
  assert.equal(back[0].title, 'Physics, waves');
  assert.equal(back[0].icon, '⚛️');
  assert.equal(back[0].start, 630);
  assert.equal(back[0].duration, 60);
  assert.equal(back[0].notes, 'Ch 3; problems');
  assert.deepEqual(back[1].repeat.days, [1, 3, 5]);
});

test('ics import handles folding, DURATION and all-day events', () => {
  const text = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART;TZID=Asia/Kolkata:20261224T090000',
    'DURATION:PT1H30M',
    'SUMMARY:A very long title that has been folded across two lines by the cal',
    ' endar app',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART;VALUE=DATE:20261225',
    'SUMMARY:Holiday',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const { blocks } = importIcs(text);
  assert.equal(blocks[0].duration, 90);
  assert.equal(blocks[0].start, 540);
  assert.ok(blocks[0].title.endsWith('calendar app'));
  assert.equal(blocks[1].start, null, 'all-day goes to the inbox');
});

test('migrate fills in missing fields', () => {
  const s = migrate({ blocks: [{ title: 'Old' }], settings: { theme: 'dark' } });
  assert.equal(s.settings.theme, 'dark');
  assert.equal(s.settings.rollover, 'inbox');
  assert.deepEqual(s.blocks[0].subtasks, []);
});
