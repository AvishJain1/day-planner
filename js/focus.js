// Full-screen focus timer, for a block or on its own (25/5 style intervals).

import { findBlock, blocksForDay, colorHex, setDone } from './model.js';
import { getState, update } from './store.js';
import { fmtClock, minutesNow, todayKey, escapeHtml, fmtTime } from './util.js';
import { icon, toast, haptic } from './ui.js';
import { chime } from './notify.js';

const KEY = 'dayline.focus';
const CIRC = 2 * Math.PI * 140;
let timer = null;
let wakeLock = null;
let t = null; // {blockId, date, total, endAt, pausedLeft, mode, phase, loggedSec, lastTick}

const MODES = {
  block: { label: 'Block' },
  pomodoro: { label: '25 / 5', work: 25, rest: 5 },
  long: { label: '50 / 10', work: 50, rest: 10 },
};

export function resumeFocusIfRunning() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && (saved.pausedLeft || saved.endAt > Date.now())) {
      t = saved;
      mount();
    } else localStorage.removeItem(KEY);
  } catch { localStorage.removeItem(KEY); }
}

export function openFocus(blockId = null, date = todayKey()) {
  const state = getState();
  let b = blockId ? findBlock(state, blockId) : null;
  if (!b) {
    const now = minutesNow();
    b = blocksForDay(state, todayKey()).find((x) => !x.done && x.start <= now && now < x.start + x.duration) || null;
    if (b) date = todayKey();
  }
  let total;
  let mode = 'block';
  if (b) {
    const occ = blocksForDay(state, date).find((x) => x.id === b.id) || b;
    const now = minutesNow();
    const isCurrent = date === todayKey() && occ.start <= now && now < occ.start + occ.duration;
    total = Math.round((isCurrent ? occ.start + occ.duration - now : occ.duration) * 60);
  } else {
    mode = 'pomodoro';
    total = MODES.pomodoro.work * 60;
  }
  t = {
    blockId: b?.id || null, date, total, endAt: Date.now() + total * 1000, pausedLeft: null,
    mode, phase: 'work', loggedSec: 0, lastTick: Date.now(),
  };
  save();
  mount();
}

function save() {
  if (t) localStorage.setItem(KEY, JSON.stringify(t));
  else localStorage.removeItem(KEY);
}

function left() {
  if (!t) return 0;
  return t.pausedLeft != null ? t.pausedLeft : Math.max(0, (t.endAt - Date.now()) / 1000);
}

function mount() {
  const root = document.getElementById('focus-root');
  const state = getState();
  const b = t.blockId ? findBlock(state, t.blockId) : null;
  const color = b ? colorHex(b.color) : '#F26B3A';
  const subs = b?.subtasks || [];
  root.innerHTML = `
    <div class="focus" style="--c:${color}" role="dialog" aria-label="Focus timer">
      <button class="icon-btn close" data-f="close" aria-label="Close focus timer">${icon('close')}</button>
      <div class="focus-kicker" data-kicker></div>
      <h2 class="focus-title">${b ? `${b.icon} ${escapeHtml(b.title)}` : 'Focus session'}</h2>
      ${b ? '' : `<div class="focus-modes">${['pomodoro', 'long'].map((m) => `<button class="chip ${t.mode === m ? 'on' : ''}" data-mode="${m}">${MODES[m].label}</button>`).join('')}</div>`}
      <div class="focus-ring">
        <svg viewBox="0 0 300 300"><circle class="track" cx="150" cy="150" r="140" fill="none" stroke-width="10"/>
          <circle class="bar" data-bar cx="150" cy="150" r="140" fill="none" stroke-width="10" stroke-dasharray="${CIRC}" stroke-dashoffset="0"/></svg>
        <div class="focus-time"><b data-clock>00:00</b><span data-ends></span></div>
      </div>
      <div class="focus-controls">
        <button class="btn" data-f="minus">−5 min</button>
        <button class="round" data-f="toggle" aria-label="Pause or resume">${icon('pause')}</button>
        <button class="btn" data-f="plus">+5 min</button>
      </div>
      ${b ? `<button class="btn" data-f="complete">${icon('check')}Finish and tick off</button>` : ''}
      ${subs.length ? `<div class="focus-subs">${subs.map((st) => `
        <div class="subtask ${st.done ? 'done' : ''}"><button class="tick ${st.done ? 'on' : ''}" data-sub="${st.id}" aria-label="Toggle">${icon('check')}</button><span>${escapeHtml(st.text)}</span></div>`).join('')}</div>` : ''}
    </div>`;
  const el = root.firstElementChild;
  el.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  clearInterval(timer);
  timer = setInterval(tick, 250);
  tick();
  requestWake();
}

function onKey(e) {
  if (!t) return;
  if (e.key === 'Escape') close();
  if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); toggle(); }
}

function onClick(e) {
  const btn = e.target.closest('button');
  if (!btn) return;
  const f = btn.dataset.f;
  if (f === 'close') close();
  else if (f === 'toggle') toggle();
  else if (f === 'plus') adjust(300);
  else if (f === 'minus') adjust(-300);
  else if (f === 'complete') complete();
  else if (btn.dataset.mode) {
    t.mode = btn.dataset.mode;
    t.phase = 'work';
    t.total = MODES[t.mode].work * 60;
    t.endAt = Date.now() + t.total * 1000;
    t.pausedLeft = null;
    save();
    mount();
  } else if (btn.dataset.sub) {
    update((st) => {
      const b = findBlock(st, t.blockId);
      const s = b?.subtasks.find((x) => x.id === btn.dataset.sub);
      if (s) s.done = !s.done;
    }, 'Tick subtask');
    btn.classList.toggle('on');
    btn.parentElement.classList.toggle('done');
  }
}

function toggle() {
  if (t.pausedLeft != null) {
    t.endAt = Date.now() + t.pausedLeft * 1000;
    t.pausedLeft = null;
    requestWake();
  } else {
    t.pausedLeft = left();
  }
  t.lastTick = Date.now();
  save();
  tick();
}

function adjust(sec) {
  const l = left();
  const next = Math.max(60, l + sec);
  t.total = Math.max(t.total + (next - l), next);
  if (t.pausedLeft != null) t.pausedLeft = next;
  else t.endAt = Date.now() + next * 1000;
  save();
  tick();
}

function tick() {
  if (!t) return;
  const root = document.getElementById('focus-root');
  const l = left();
  const running = t.pausedLeft == null;
  // Count focused time, but only for work phases.
  const now = Date.now();
  if (running && t.phase === 'work') t.loggedSec += (now - (t.lastTick || now)) / 1000;
  t.lastTick = now;

  const clock = root.querySelector('[data-clock]');
  if (!clock) return;
  clock.textContent = fmtClock(l);
  document.title = `${fmtClock(l)} · Dayline`;
  root.querySelector('[data-bar]').style.strokeDashoffset = String(CIRC * (1 - l / Math.max(1, t.total)));
  const h12 = getState().settings.hour12;
  const endMin = minutesNow() + l / 60;
  root.querySelector('[data-ends]').textContent = running ? `ends at ${fmtTime(endMin, h12)}` : 'paused';
  root.querySelector('[data-kicker]').textContent = t.mode === 'block' ? 'Focus' : (t.phase === 'work' ? 'Focus' : 'Break');
  root.querySelector('[data-f="toggle"]').innerHTML = icon(running ? 'pause' : 'play');

  if (running && l <= 0) {
    chime();
    haptic(200);
    if (t.mode === 'block') {
      logFocus();
      t.pausedLeft = 0;
      save();
      toast('Time is up. Tick it off if you finished.', { timeout: 6000 });
      root.querySelector('[data-ends]').textContent = 'time is up';
      return;
    }
    // Switch between work and break.
    const m = MODES[t.mode];
    if (t.phase === 'work') logFocus();
    t.phase = t.phase === 'work' ? 'rest' : 'work';
    t.total = (t.phase === 'work' ? m.work : m.rest) * 60;
    t.endAt = Date.now() + t.total * 1000;
    toast(t.phase === 'rest' ? `Break for ${m.rest} minutes` : 'Back to it', { timeout: 3500 });
  }
  if (Math.round(now / 1000) % 5 === 0) save();
}

function logFocus() {
  const minutes = Math.round(t.loggedSec / 60);
  t.loggedSec = 0;
  if (minutes < 1) return;
  update((st) => { st.focusLog.push({ date: todayKey(), minutes, blockId: t.blockId }); });
}

function complete() {
  logFocus();
  const id = t.blockId;
  const date = t.date;
  update((st) => setDone(st, id, date, true), 'Mark done');
  toast('Finished. Well done.', { timeout: 2500 });
  teardown();
}

function close() {
  logFocus();
  teardown();
}

function teardown() {
  clearInterval(timer);
  t = null;
  save();
  document.removeEventListener('keydown', onKey);
  document.getElementById('focus-root').innerHTML = '';
  document.title = 'Dayline · visual day planner';
  wakeLock?.release?.().catch(() => {});
  wakeLock = null;
}

async function requestWake() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* not allowed right now */ }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && t && t.pausedLeft == null) requestWake();
});

export function isFocusOpen() {
  return !!t;
}
