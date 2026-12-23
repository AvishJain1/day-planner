// The day timeline: blocks you can drag, resize, tick off and open.

import {
  blocksForDay, colorHex, dayTotals, moveOccurrence, setDone, unschedule, findBlock,
  inboxBlocks, STARTER_TEMPLATES,
} from './model.js';
import { getState, update } from './store.js';
import {
  fmtTime, fmtDuration, fmtClock, layoutColumns, snap, clamp, minutesNow, todayKey,
  escapeHtml, dayName, fromKey, monthName, prettyDate, nextFreeSlot,
} from './util.js';
import { icon, $$, toast, haptic, isSheetOpen } from './ui.js';
import { undoToast } from './app-shared.js';

let ctx = null; // {root, key, px, dayStart, dayEnd, handlers}
let scrolledFor = null;

export function renderDay(root, key, handlers) {
  const state = getState();
  const s = state.settings;
  const px = s.pxPerMin;
  const blocks = blocksForDay(state, key);
  let dayStart = s.dayStart;
  let dayEnd = s.dayEnd;
  for (const b of blocks) {
    dayStart = Math.min(dayStart, Math.floor(b.start / 60) * 60);
    dayEnd = Math.max(dayEnd, Math.ceil((b.start + b.duration) / 60) * 60);
  }
  dayEnd = Math.min(dayEnd, 1440);
  ctx = { root, key, px, dayStart, dayEnd, handlers };

  const totals = dayTotals(state, key);
  const pct = totals.planned ? Math.round((totals.done / totals.planned) * 100) : 0;
  const d = fromKey(key);
  const isToday = key === todayKey();
  const kicker = prettyDate(key);

  const hours = [];
  for (let m = dayStart; m <= dayEnd; m += 30) {
    const top = (m - dayStart) * px;
    if (m % 60 === 0) hours.push(`<div class="hour" style="top:${top}px"><span>${fmtTime(m, s.hour12).replace(':00', s.hour12 ? '' : ':00')}</span></div>`);
    else if (px >= 1) hours.push(`<div class="hour half" style="top:${top}px"></div>`);
  }

  const cols = layoutColumns(blocks);
  const blockHtml = blocks.map((b) => blockMarkup(b, cols.get(b.id), ctx, s.hour12)).join('');

  root.innerHTML = `
    <div class="day-head">
      <h2><small>${escapeHtml(kicker === 'Today' || kicker === 'Tomorrow' || kicker === 'Yesterday' ? kicker : dayName(key))}</small>
        ${escapeHtml(dayName(key))} ${d.getDate()} ${escapeHtml(monthName(d.getMonth()))}</h2>
      <div class="day-meta">
        <span><b>${totals.count}</b> blocks</span>
        <span><b>${fmtDuration(totals.planned)}</b> planned</span>
        <span><b>${fmtDuration(totals.done)}</b> done</span>
        <span class="progress-mini" title="${pct}% done"><i style="width:${pct}%"></i></span>
      </div>
    </div>
    ${isToday ? '<div data-now-slot></div>' : ''}
    <div class="timeline-wrap">
      <div class="timeline" data-timeline style="height:${(dayEnd - dayStart) * px}px">
        ${hours.join('')}
        ${blockHtml}
        ${isToday ? '<div class="now-line" data-now-line><span></span></div>' : ''}
        ${blocks.length ? '' : emptyMarkup(state)}
      </div>
    </div>`;

  wireTimeline(root.querySelector('[data-timeline]'));
  tickDay();
  if (isToday && scrolledFor !== key) { scrolledFor = key; requestAnimationFrame(scrollToNow); }
  if (!isToday) scrolledFor = null;
}

function blockMarkup(b, pos = { col: 0, cols: 1 }, c, hour12) {
  const top = (b.start - c.dayStart) * c.px;
  const height = Math.max(b.duration * c.px, 24);
  const tiny = height < 46;
  const width = 100 / pos.cols;
  const left = `calc(${pos.col * width}% + ${pos.col ? 4 : 8}px)`;
  const right = pos.cols > 1 ? `calc(${100 - (pos.col + 1) * width}% + 4px)` : '8px';
  const subDone = b.subtasks.filter((x) => x.done).length;
  return `
    <div class="block ${b.done ? 'done' : ''} ${tiny ? 'tiny' : ''}" data-id="${b.id}" data-date="${b.occDate}"
      style="--c:${colorHex(b.color)};top:${top}px;height:${height}px;left:${left};right:${right}"
      tabindex="0" role="button" aria-label="${escapeHtml(b.title)}, ${fmtTime(b.start, hour12)} for ${fmtDuration(b.duration)}">
      <div class="b-icon">${b.icon}</div>
      <div class="b-text">
        <div class="b-title">${escapeHtml(b.title)}</div>
        <div class="b-sub"><span>${fmtTime(b.start, hour12)} – ${fmtTime(b.start + b.duration, hour12)}</span>
          <span>· ${fmtDuration(b.duration)}</span>
          ${b.isRepeat ? icon('repeat') : ''}
          ${b.subtasks.length ? `<span>· ${subDone}/${b.subtasks.length}</span>` : ''}
          ${b.notes ? '<span>· 📝</span>' : ''}</div>
      </div>
      <button class="b-check" data-check aria-label="${b.done ? 'Mark not done' : 'Mark done'}">${icon('check')}</button>
      <div class="b-resize" data-resize aria-hidden="true"></div>
    </div>`;
}

function emptyMarkup(state) {
  const hasTemplates = state.templates.length || STARTER_TEMPLATES.length;
  return `
    <div class="empty-day">
      <h3>A blank day</h3>
      <div>Tap anywhere on the timeline to add a block, or start from a template.</div>
      <div class="row">
        <button class="btn primary" data-empty-add>${icon('plus')}Add a block</button>
        ${hasTemplates ? `<button class="btn" data-empty-tpl>${icon('layers')}Use a template</button>` : ''}
      </div>
    </div>`;
}

export function leaveDay() {
  scrolledFor = null;
  ctx = null;
}

/** Called every second: moves the now line and refreshes the now card. */
export function tickDay() {
  if (!ctx || !ctx.root.isConnected) return;
  const { root, key, px, dayStart, dayEnd } = ctx;
  if (key !== todayKey()) return;
  const state = getState();
  const now = minutesNow();
  const line = root.querySelector('[data-now-line]');
  if (line) {
    const inRange = now >= dayStart && now <= dayEnd;
    line.hidden = !inRange;
    line.style.top = `${(now - dayStart) * px}px`;
    line.querySelector('span').textContent = fmtTime(now, state.settings.hour12);
  }
  const blocks = blocksForDay(state, key);
  const current = blocks.find((b) => !b.done && b.start <= now && now < b.start + b.duration);
  const next = blocks.find((b) => !b.done && b.start > now);
  $$('.block.current', root).forEach((el) => el.classList.remove('current'));
  if (current) root.querySelector(`.block[data-id="${current.id}"]`)?.classList.add('current');

  const slot = root.querySelector('[data-now-slot]');
  if (!slot) return;
  const sig = `${current?.id}|${next?.id}|${current?.title}|${next?.title}`;
  if (slot.dataset.sig !== sig) {
    slot.dataset.sig = sig;
    slot.innerHTML = nowCardMarkup(current, next, state.settings.hour12);
  }
  const count = slot.querySelector('[data-countdown]');
  if (current && count) {
    const left = (current.start + current.duration - now) * 60;
    count.textContent = `${fmtClock(left)} left`;
    const frac = 1 - left / (current.duration * 60);
    const bar = slot.querySelector('.bar');
    if (bar) bar.style.strokeDashoffset = String(163.36 * (1 - clamp(frac, 0, 1)));
  } else if (!current && next && count) {
    count.textContent = `starts in ${fmtClock((next.start - now) * 60)}`;
  }
}

function nowCardMarkup(current, next, hour12) {
  if (!current && !next) return '';
  const b = current || next;
  return `
    <div class="now-card" style="--block:${colorHex(b.color)}">
      <div class="now-ring">
        <svg viewBox="0 0 62 62"><circle class="track" cx="31" cy="31" r="26" fill="none" stroke-width="6"/>
          <circle class="bar" cx="31" cy="31" r="26" fill="none" stroke-width="6" stroke-dasharray="163.36" stroke-dashoffset="${current ? 163.36 : 163.36}"/></svg>
        <span>${b.icon}</span>
      </div>
      <div>
        <div class="now-label">${current ? 'Now' : 'Up next'}</div>
        <div class="now-title">${escapeHtml(b.title)}</div>
        <div class="now-count" data-countdown></div>
        ${current && next ? `<div class="now-next">Then ${escapeHtml(next.title)} at ${fmtTime(next.start, hour12)}</div>` : ''}
        ${current && !next ? '<div class="now-next">Last block of the day</div>' : ''}
      </div>
      <div class="now-actions">
        ${current ? `<button class="btn" data-now-done="${current.id}">${icon('check')}Done</button>` : ''}
        <button class="btn primary" data-now-focus="${b.id}">${icon('play')}Focus</button>
      </div>
    </div>`;
}

export function scrollToNow() {
  if (!ctx) return;
  const now = minutesNow();
  const y = (Math.max(now - 60, ctx.dayStart) - ctx.dayStart) * ctx.px;
  const tl = ctx.root.querySelector('[data-timeline]');
  if (!tl) return;
  const top = tl.getBoundingClientRect().top + window.scrollY + y - 140;
  window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

/* ---------------- Pointer interactions ---------------- */

let drag = null;

function minutesAt(timeline, clientY) {
  const rect = timeline.getBoundingClientRect();
  return ctx.dayStart + (clientY - rect.top) / ctx.px;
}

function wireTimeline(tl) {
  const root = ctx.root;
  if (!root.dataset.dayWired) {
    root.dataset.dayWired = '1';
    root.addEventListener('click', onRootClick);
  }

  tl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const blockEl = e.target.closest('.block');
    if (!blockEl || e.target.closest('[data-check]')) return;
    const b = findBlock(getState(), blockEl.dataset.id);
    if (!b) return;
    const occ = blocksForDay(getState(), blockEl.dataset.date).find((x) => x.id === b.id);
    const resizing = !!e.target.closest('[data-resize]');
    drag = {
      kind: resizing ? 'resize' : 'move',
      el: blockEl, id: b.id, date: blockEl.dataset.date,
      startY: e.clientY, startX: e.clientX, pointerId: e.pointerId,
      origStart: occ.start, origDur: occ.duration,
      newStart: occ.start, newDur: occ.duration,
      active: false, touch: e.pointerType !== 'mouse', moved: false, timeline: tl,
    };
    if (resizing) {
      e.preventDefault();
      beginDrag();
    } else if (drag.touch) {
      drag.timer = setTimeout(() => { if (drag && !drag.moved) beginDrag(); }, 320);
    }
  });
}

function beginDrag() {
  if (!drag) return;
  drag.active = true;
  drag.el.classList.add('dragging');
  try { drag.el.setPointerCapture(drag.pointerId); } catch { /* pointer already gone */ }
  haptic(10);
  const label = document.createElement('div');
  label.className = 'drag-time';
  drag.timeline.append(label);
  drag.label = label;
  updateDragLabel();
}

function updateDragLabel() {
  if (!drag?.label) return;
  const h12 = getState().settings.hour12;
  drag.label.style.top = `${(drag.newStart - ctx.dayStart) * ctx.px - 8}px`;
  drag.label.textContent = drag.kind === 'resize'
    ? fmtTime(drag.newStart + drag.newDur, h12)
    : fmtTime(drag.newStart, h12);
  if (drag.kind === 'resize') drag.label.style.top = `${(drag.newStart + drag.newDur - ctx.dayStart) * ctx.px - 8}px`;
}

window.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const dy = e.clientY - drag.startY;
  const dx = e.clientX - drag.startX;
  if (!drag.active) {
    if (Math.abs(dy) > 6 || Math.abs(dx) > 6) {
      drag.moved = true;
      if (drag.touch) { clearTimeout(drag.timer); drag = null; return; }
      beginDrag();
    } else return;
  }
  e.preventDefault();
  const scrollDelta = window.scrollY - (drag.scroll0 ??= window.scrollY);
  const deltaMin = (dy + scrollDelta) / ctx.px;
  if (drag.kind === 'move') {
    drag.newStart = clamp(snap(drag.origStart + deltaMin, 5), 0, 1440 - drag.origDur);
    drag.el.style.top = `${(drag.newStart - ctx.dayStart) * ctx.px}px`;
    const pane = document.getElementById('inbox-pane');
    const overInbox = pane && pane.offsetParent && pointIn(pane, e.clientX, e.clientY);
    pane?.classList.toggle('drop-target', !!overInbox);
    drag.overInbox = !!overInbox;
    drag.el.classList.toggle('ghosted', !!overInbox);
  } else {
    drag.newDur = clamp(snap(drag.origDur + deltaMin, 5), 5, 1440 - drag.origStart);
    drag.el.style.height = `${Math.max(drag.newDur * ctx.px, 24)}px`;
  }
  updateDragLabel();
  autoScroll(e.clientY);
}, { passive: false });

// While dragging on a touch screen, stop the page from scrolling.
window.addEventListener('touchmove', (e) => { if (drag?.active) e.preventDefault(); }, { passive: false });

window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', (e) => { if (drag && !drag.active) { clearTimeout(drag.timer); drag = null; } else endPointer(e); });

function endPointer(e) {
  if (!drag || (e && e.pointerId !== drag.pointerId)) return;
  const d = drag;
  drag = null;
  clearTimeout(d.timer);
  stopAutoScroll();
  document.getElementById('inbox-pane')?.classList.remove('drop-target');
  if (!d.active) {
    if (!d.moved && e?.type === 'pointerup' && !e.target.closest('[data-check]')) {
      ctx.handlers.openBlock(d.id, d.date);
    }
    return;
  }
  d.label?.remove();
  d.el.classList.remove('dragging');
  // Swallow the click that follows a drag.
  const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50);

  const b = findBlock(getState(), d.id);
  if (d.overInbox) {
    update((st) => unschedule(st, d.id, d.date), 'Move to inbox');
    undoToast('Moved to the inbox');
    return;
  }
  if (d.kind === 'move' && d.newStart === d.origStart) { ctx.handlers.rerender(); return; }
  if (d.kind === 'resize' && d.newDur === d.origDur) { ctx.handlers.rerender(); return; }
  update((st) => moveOccurrence(st, d.id, d.date, d.date,
    d.kind === 'move' ? d.newStart : d.origStart,
    d.kind === 'resize' ? d.newDur : d.origDur), d.kind === 'move' ? 'Move block' : 'Resize block');
  const h12 = getState().settings.hour12;
  const msg = d.kind === 'move'
    ? `Moved to ${fmtTime(d.newStart, h12)}`
    : `Now ${fmtDuration(d.newDur)}`;
  undoToast(b?.repeat ? `${msg}, this day only` : msg);
}

function pointIn(el, x, y) {
  const r = el.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

let scrollRaf = null;
let scrollSpeed = 0;
function autoScroll(y) {
  const edge = 70;
  const vh = window.innerHeight;
  scrollSpeed = y < edge + 60 ? -(edge + 60 - y) / 4 : y > vh - edge ? (y - (vh - edge)) / 4 : 0;
  if (scrollSpeed && !scrollRaf) {
    const step = () => {
      if (!scrollSpeed) { scrollRaf = null; return; }
      window.scrollBy(0, scrollSpeed);
      scrollRaf = requestAnimationFrame(step);
    };
    scrollRaf = requestAnimationFrame(step);
  }
}
function stopAutoScroll() { scrollSpeed = 0; }

function onRootClick(e) {
  if (!ctx || !ctx.root.querySelector('[data-timeline]')) return;
  const st = getState();
  const check = e.target.closest('[data-check]');
  if (check) {
    const el = check.closest('.block');
    const occ = blocksForDay(st, el.dataset.date).find((b) => b.id === el.dataset.id);
    const done = !occ.done;
    update((s) => setDone(s, occ.id, el.dataset.date, done), done ? 'Mark done' : 'Mark not done');
    if (done) { haptic(15); toast(`Nice, “${occ.title}” is done`, { timeout: 2000 }); }
    return;
  }
  if (e.target.closest('[data-now-focus]')) {
    ctx.handlers.focus(e.target.closest('[data-now-focus]').dataset.nowFocus, ctx.key);
    return;
  }
  if (e.target.closest('[data-now-done]')) {
    const id = e.target.closest('[data-now-done]').dataset.nowDone;
    update((s) => setDone(s, id, ctx.key, true), 'Mark done');
    haptic(15);
    return;
  }
  if (e.target.closest('[data-empty-add]')) {
    ctx.handlers.newBlock({ date: ctx.key, start: defaultStart(st) });
    return;
  }
  if (e.target.closest('[data-empty-tpl]')) {
    ctx.handlers.pickTemplate(ctx.key);
    return;
  }
  const tl = e.target.closest('[data-timeline]');
  if (tl && !e.target.closest('.block') && !e.target.closest('.empty-day')) {
    const m = clamp(Math.floor(minutesAt(tl, e.clientY) / 15) * 15, 0, 1425);
    ctx.handlers.newBlock({ date: ctx.key, start: m });
  }
}

export function defaultStart(state, key = ctx?.key || todayKey()) {
  const blocks = blocksForDay(state, key);
  const from = key === todayKey() ? Math.ceil(minutesNow() / 15) * 15 : state.settings.dayStart + 180;
  return nextFreeSlot(blocks, 30, from) ?? from;
}

// Keyboard on a focused block: Enter opens, Space ticks, arrows move by 15 minutes.
document.addEventListener('keydown', (e) => {
  if (isSheetOpen() || e.target.closest?.('input, textarea, select, .sheet, .focus')) return;
  const el = document.activeElement?.closest?.('.block');
  if (!el || !ctx) return;
  const st = getState();
  const occ = blocksForDay(st, el.dataset.date).find((b) => b.id === el.dataset.id);
  if (!occ) return;
  if (e.key === 'Enter') { e.preventDefault(); ctx.handlers.openBlock(occ.id, el.dataset.date); }
  if (e.key === ' ') {
    e.preventDefault();
    update((s) => setDone(s, occ.id, el.dataset.date, !occ.done), 'Toggle done');
    requestAnimationFrame(() => ctx.root.querySelector(`.block[data-id="${occ.id}"]`)?.focus());
  }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    const delta = (e.key === 'ArrowUp' ? -15 : 15);
    const start = clamp(occ.start + delta, 0, 1440 - occ.duration);
    let newId;
    update((s) => { newId = moveOccurrence(s, occ.id, el.dataset.date, el.dataset.date, start); }, 'Move block');
    requestAnimationFrame(() => ctx.root.querySelector(`.block[data-id="${newId}"]`)?.focus());
  }
});

/* ---------------- Inbox → timeline dragging ---------------- */

let idrag = null;

export function wireInboxDrag(container, getDayKey) {
  container.addEventListener('pointerdown', (e) => {
    const item = e.target.closest('.inbox-item');
    if (!item || e.button !== 0 || e.target.closest('button')) return;
    idrag = {
      id: item.dataset.id, item, startX: e.clientX, startY: e.clientY, pointerId: e.pointerId,
      touch: e.pointerType !== 'mouse', active: false, getDayKey,
    };
    if (idrag.touch) idrag.timer = setTimeout(() => idrag && beginInboxDrag(e), 320);
  });
}

function beginInboxDrag() {
  if (!idrag) return;
  idrag.active = true;
  const ghost = idrag.item.cloneNode(true);
  ghost.classList.add('drag-ghost');
  document.body.append(ghost);
  idrag.ghost = ghost;
  haptic(10);
}

window.addEventListener('pointermove', (e) => {
  if (!idrag || e.pointerId !== idrag.pointerId) return;
  if (!idrag.active) {
    if (Math.hypot(e.clientX - idrag.startX, e.clientY - idrag.startY) > 6) {
      if (idrag.touch) { clearTimeout(idrag.timer); idrag = null; return; }
      beginInboxDrag();
    } else return;
  }
  e.preventDefault();
  idrag.ghost.style.left = `${e.clientX - 20}px`;
  idrag.ghost.style.top = `${e.clientY - 20}px`;
  const tl = ctx ? ctx.root.querySelector('[data-timeline]') : null;
  idrag.target = null;
  tl?.querySelector('.slot-hint')?.remove();
  if (tl && pointIn(tl, e.clientX, e.clientY)) {
    const b = findBlock(getState(), idrag.id);
    const start = clamp(snap(minutesAt(tl, e.clientY) - 10, 15), 0, 1440 - b.duration);
    idrag.target = { start };
    const hint = document.createElement('div');
    hint.className = 'slot-hint';
    hint.style.top = `${(start - ctx.dayStart) * ctx.px}px`;
    hint.style.height = `${Math.max(b.duration * ctx.px, 24)}px`;
    hint.textContent = fmtTime(start, getState().settings.hour12);
    tl.append(hint);
  }
  autoScroll(e.clientY);
}, { passive: false });

window.addEventListener('touchmove', (e) => { if (idrag?.active) e.preventDefault(); }, { passive: false });

const endInbox = (e) => {
  if (!idrag || e.pointerId !== idrag.pointerId) return;
  const d = idrag;
  idrag = null;
  clearTimeout(d.timer);
  stopAutoScroll();
  if (!d.active) return;
  d.ghost.remove();
  const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50);
  ctx?.root.querySelector('.slot-hint')?.remove();
  if (!d.target || !ctx) return;
  const key = ctx.key;
  update((st) => {
    const b = findBlock(st, d.id);
    b.date = key;
    b.start = d.target.start;
    delete b.rolledFrom;
  }, 'Schedule block');
  undoToast(`Planned for ${fmtTime(d.target.start, getState().settings.hour12)}`);
};
window.addEventListener('pointerup', endInbox);
window.addEventListener('pointercancel', endInbox);

/** Put an inbox block on a day at the next free slot. */
export function scheduleNext(id, key) {
  const st = getState();
  const b = findBlock(st, id);
  if (!b) return;
  const start = defaultStart(st, key);
  update((s) => {
    const x = findBlock(s, id);
    x.date = key;
    x.start = clamp(start, 0, 1440 - x.duration);
    delete x.rolledFrom;
  }, 'Schedule block');
  undoToast(`Planned for ${prettyDate(key).toLowerCase()} at ${fmtTime(start, st.settings.hour12)}`);
}

export function inboxCount() {
  return inboxBlocks(getState()).length;
}
