// Dayline: app shell, routing and keyboard shortcuts.

import { getState, update, subscribe, undo, redo } from './store.js';
import { rollover, makeBlock, inboxBlocks } from './model.js';
import { todayKey, addDays, fromKey, toKey, monthName, prettyDate, dayName } from './util.js';
import { $, $$, toast, isSheetOpen, closeSheet } from './ui.js';
import { route, go } from './app-shared.js';
import { renderDay, tickDay, leaveDay, defaultStart } from './dayview.js';
import {
  renderWeek, renderMonth, renderStats, renderTemplates, renderSettings, inboxMarkup, wireInbox,
  pickTemplateSheet, shortcutsSheet,
} from './views.js';
import { openEditor } from './editor.js';
import { openFocus, resumeFocusIfRunning, isFocusOpen } from './focus.js';
import { scheduleReminders } from './notify.js';
import { showOnboarding } from './onboarding.js';

const viewEl = $('#view');
const paneEl = $('#inbox-pane');
const DATE_VIEWS = ['day', 'week', 'month'];

const handlers = {
  openBlock: (id, date) => openEditor({ id, occDate: date }, { onFocus: (bid, d) => openFocus(bid, d) }),
  newBlock: (opts) => openEditor(opts, { onFocus: (bid, d) => openFocus(bid, d) }),
  focus: (id, date) => openFocus(id, date),
  pickTemplate: (date) => pickTemplateSheet(date),
  rerender: () => render(),
  addInbox: (title, duration) => {
    update((st) => { st.blocks.push(makeBlock({ title, duration, color: pickColor(st) })); }, 'Add to inbox');
    toast(`Added “${title}” to the inbox`, { timeout: 2000 });
  },
  applyTheme: () => applyTheme(),
  showOnboarding: () => showOnboarding({ onDone: render }),
};

function pickColor(st) {
  const ids = ['tangerine', 'sky', 'moss', 'iris', 'berry', 'teal', 'sun'];
  return ids[st.blocks.length % ids.length];
}

/* ---------------- Routing ---------------- */

function parseHash() {
  const [, view = 'day', date] = location.hash.replace(/^#\/?/, '#/').split('/');
  route.view = ['day', 'week', 'month', 'inbox', 'stats', 'templates', 'settings'].includes(view) ? view : 'day';
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) route.date = date;
  if (!route.date) route.date = todayKey();
}

function render() {
  parseHash();
  const { view, date } = route;
  if (view !== 'day') leaveDay();
  if (view === 'day') renderDay(viewEl, date, handlers);
  else if (view === 'week') renderWeek(viewEl, date, handlers);
  else if (view === 'month') renderMonth(viewEl, date);
  else if (view === 'inbox') renderInboxPage();
  else if (view === 'stats') renderStats(viewEl);
  else if (view === 'templates') renderTemplates(viewEl, date);
  else if (view === 'settings') renderSettings(viewEl, handlers);

  // Header
  $('#datenav').style.visibility = DATE_VIEWS.includes(view) ? 'visible' : 'hidden';
  $('#date-title').textContent = headerTitle(view, date);
  $$('[data-view]').forEach((a) => a.classList.toggle('active', a.dataset.view === view));
  $$('.top-actions a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#/${view}`));
  $('#today-btn').hidden = date === todayKey() && view === 'day';
  $$('a[data-view]').forEach((a) => {
    const v = a.dataset.view;
    a.href = DATE_VIEWS.includes(v) ? `#/${v}/${date}` : `#/${v}`;
  });

  // Side inbox on wide screens, next to the day and week.
  const showPane = view === 'day' || view === 'week';
  paneEl.hidden = !showPane;
  if (showPane) {
    paneEl.innerHTML = inboxMarkup(date);
    wireInbox(paneEl, () => route.date, handlers);
  }
  const n = inboxBlocks(getState()).length;
  const badge = $('#inbox-badge');
  badge.hidden = !n;
  badge.textContent = n > 99 ? '99+' : String(n);
  $('#fab').hidden = ['settings', 'stats', 'templates'].includes(view);
}

function renderInboxPage() {
  viewEl.innerHTML = `<div class="page">${inboxMarkup(todayKey())}</div>`;
  const page = viewEl.firstElementChild;
  wireInbox(page, () => todayKey(), handlers);
}

function headerTitle(view, date) {
  const d = fromKey(date);
  if (view === 'month') return `${monthName(d.getMonth())} ${d.getFullYear()}`;
  if (view === 'week') return `Week of ${d.getDate()} ${monthName(d.getMonth(), true)}`;
  const p = prettyDate(date);
  return ['Today', 'Tomorrow', 'Yesterday'].includes(p) ? `${p}, ${d.getDate()} ${monthName(d.getMonth(), true)}` : `${dayName(date, true)} ${d.getDate()} ${monthName(d.getMonth(), true)}`;
}

function shift(dir) {
  const { view, date } = route;
  let next = date;
  if (view === 'day') next = addDays(date, dir);
  if (view === 'week') next = addDays(date, 7 * dir);
  if (view === 'month') {
    const d = fromKey(date);
    next = toKey(new Date(d.getFullYear(), d.getMonth() + dir, 1));
  }
  go(view, next);
}

/* ---------------- Theme ---------------- */

const darkMq = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = getState().settings.theme;
  const dark = t === 'dark' || (t === 'system' && darkMq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $$('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#15130F' : '#F6F1E7'));
}
darkMq.addEventListener('change', applyTheme);

/* ---------------- Wiring ---------------- */

window.addEventListener('hashchange', () => { closeSheet(); render(); window.scrollTo(0, 0); });

$('#datenav').addEventListener('click', (e) => {
  const b = e.target.closest('[data-nav]');
  if (b) shift(Number(b.dataset.nav));
});
$('#today-btn').addEventListener('click', () => go(DATE_VIEWS.includes(route.view) ? route.view : 'day', todayKey()));
$('#date-title').addEventListener('click', () => {
  const p = $('#date-picker');
  p.value = route.date;
  if (p.showPicker) { try { p.showPicker(); return; } catch { /* fall through */ } }
  p.click();
});
$('#date-picker').addEventListener('change', (e) => { if (e.target.value) go(DATE_VIEWS.includes(route.view) ? route.view : 'day', e.target.value); });
$('#fab').addEventListener('click', () => {
  if (route.view === 'inbox') handlers.newBlock({ inbox: true });
  else handlers.newBlock({ date: route.date, start: defaultStart(getState(), route.date) });
});
$('#focus-btn').addEventListener('click', () => openFocus());

document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || isFocusOpen()) return;
  const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z' && !typing) {
    e.preventDefault();
    const label = e.shiftKey ? redo() : undo();
    if (label) toast(`${e.shiftKey ? 'Redid' : 'Undid'}: ${label.toLowerCase()}`, { timeout: 1800 });
    return;
  }
  if (typing || mod || e.altKey || isSheetOpen()) return;
  const k = e.key;
  if (k === 'n') { e.preventDefault(); $('#fab').click(); }
  else if (k === 'i') { e.preventDefault(); handlers.newBlock({ inbox: true }); }
  else if (k === 't') go(DATE_VIEWS.includes(route.view) ? route.view : 'day', todayKey());
  else if (k === 'ArrowLeft' && !document.activeElement?.closest('.block')) shift(-1);
  else if (k === 'ArrowRight' && !document.activeElement?.closest('.block')) shift(1);
  else if (k === 'd') go('day', route.date);
  else if (k === 'w') go('week', route.date);
  else if (k === 'm') go('month', route.date);
  else if (k === 'f') openFocus();
  else if (k === '?') shortcutsSheet();
});

let lastDay = todayKey();
function everySecond() {
  tickDay();
  const t = todayKey();
  if (t !== lastDay) {
    // Midnight passed: carry unfinished blocks over and move "today" along.
    const wasViewingToday = route.date === lastDay;
    lastDay = t;
    doRollover();
    if (wasViewingToday) go(route.view, t);
    scheduleReminders(getState());
  }
}

function doRollover() {
  const st = getState();
  if (st.lastRollover === todayKey()) return;
  let moved = 0;
  update((s) => { moved = rollover(s); });
  if (moved) {
    toast(`${moved} unfinished ${moved === 1 ? 'block' : 'blocks'} moved ${st.settings.rollover === 'today' ? 'to today' : 'to your inbox'}`, { timeout: 5000 });
  }
}

subscribe((state) => {
  render();
  scheduleReminders(state);
});

/* ---------------- Start ---------------- */

applyTheme();
doRollover();
render();
scheduleReminders(getState());
setInterval(everySecond, 1000);
resumeFocusIfRunning();
if (!getState().settings.onboarded) showOnboarding({ onDone: render });

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Offline mode unavailable', err));
  });
}

window.addEventListener('dayline:save-error', () => toast('Could not save. Your browser storage may be full.'));
