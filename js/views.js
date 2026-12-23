// Week, month, inbox, stats, templates and settings screens.

import {
  blocksForDay, colorHex, dayTotals, inboxBlocks, focusMinutes, streak, STARTER_TEMPLATES,
  templateFromDay, applyTemplate,
} from './model.js';
import { getState, update, replaceState } from './store.js';
import {
  addDays, startOfWeek, todayKey, fromKey, dayName, monthName, fmtTime, fmtDuration,
  escapeHtml, toKey, prettyDate, diffDays,
} from './util.js';
import { icon, toast, sheet, confirmSheet, download, pickFile } from './ui.js';
import { exportIcs, importIcs } from './ics.js';
import { undoToast, go } from './app-shared.js';
import { scheduleNext, wireInboxDrag } from './dayview.js';
import { requestNotifications } from './notify.js';

/* ---------------- Week ---------------- */

export function renderWeek(root, key, handlers) {
  const state = getState();
  const s = state.settings;
  const first = startOfWeek(key, s.weekStartsOn);
  const days = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const px = 0.62;
  let startM = s.dayStart;
  let endM = s.dayEnd;
  for (const d of days) {
    for (const b of blocksForDay(state, d)) {
      startM = Math.min(startM, Math.floor(b.start / 60) * 60);
      endM = Math.max(endM, Math.ceil((b.start + b.duration) / 60) * 60);
    }
  }
  endM = Math.min(endM, 1440);
  const height = (endM - startM) * px;
  const today = todayKey();
  const lastDay = fromKey(days[6]);
  const firstDay = fromKey(first);

  const hourLabels = [];
  const hourLines = [];
  for (let m = startM; m <= endM; m += 60) {
    hourLabels.push(`<span style="top:${(m - startM) * px}px">${fmtTime(m, s.hour12).replace(':00', s.hour12 ? '' : '')}</span>`);
    hourLines.push(`<div class="hline" style="top:${(m - startM) * px}px"></div>`);
  }

  const heads = days.map((d) => {
    const t = dayTotals(state, d);
    const pct = t.planned ? (t.done / t.planned) * 100 : 0;
    return `<a class="week-col-head ${d === today ? 'today' : ''}" href="#/day/${d}">
      <div class="wd">${dayName(d, true)}</div><div class="dn">${fromKey(d).getDate()}</div>
      <div class="wk-bar"><i style="width:${pct}%"></i></div></a>`;
  }).join('');

  const cols = days.map((d) => {
    const blocks = blocksForDay(state, d).map((b) => `
      <div class="wblock ${b.done ? 'done' : ''}" data-id="${b.id}" data-date="${d}"
        style="--c:${colorHex(b.color)};top:${(b.start - startM) * px}px;height:${Math.max(b.duration * px - 2, 16)}px"
        title="${escapeHtml(b.title)}, ${fmtTime(b.start, s.hour12)}">
        <b>${b.icon} ${escapeHtml(b.title)}</b>${b.duration * px > 30 ? `<span>${fmtTime(b.start, s.hour12)}</span>` : ''}
      </div>`).join('');
    return `<div class="week-col ${d === today ? 'today' : ''}" data-day="${d}" style="height:${height}px">${hourLines.join('')}${blocks}</div>`;
  }).join('');

  const totals = days.reduce((acc, d) => {
    const t = dayTotals(state, d);
    acc.planned += t.planned; acc.done += t.done; acc.count += t.count;
    return acc;
  }, { planned: 0, done: 0, count: 0 });

  root.innerHTML = `
    <div class="day-head">
      <h2><small>Week</small>${firstDay.getDate()} ${monthName(firstDay.getMonth(), true)} – ${lastDay.getDate()} ${monthName(lastDay.getMonth(), true)}</h2>
      <div class="day-meta"><span><b>${totals.count}</b> blocks</span><span><b>${fmtDuration(totals.planned)}</b> planned</span><span><b>${fmtDuration(totals.done)}</b> done</span></div>
    </div>
    <div class="week-grid">
      <div class="week-col-head" style="border-left:0"></div>${heads}
      <div class="week-hours" style="height:${height}px">${hourLabels.join('')}</div>${cols}
    </div>
    <p class="hint">Tap a day's name to open it, a block to edit it, or an empty spot to add one.</p>`;

  root.querySelector('.week-grid').addEventListener('click', (e) => {
    const wb = e.target.closest('.wblock');
    if (wb) { handlers.openBlock(wb.dataset.id, wb.dataset.date); return; }
    const col = e.target.closest('.week-col');
    if (col) {
      const r = col.getBoundingClientRect();
      const m = Math.floor((startM + (e.clientY - r.top) / px) / 30) * 30;
      handlers.newBlock({ date: col.dataset.day, start: Math.min(Math.max(m, 0), 1410) });
    }
  });
}

/* ---------------- Month ---------------- */

export function renderMonth(root, key) {
  const state = getState();
  const s = state.settings;
  const d = fromKey(key);
  const first = toKey(new Date(d.getFullYear(), d.getMonth(), 1));
  const gridStart = startOfWeek(first, s.weekStartsOn);
  const today = todayKey();
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const k = addDays(gridStart, i);
    const kd = fromKey(k);
    if (i >= 35 && kd.getMonth() !== d.getMonth()) break;
    const blocks = blocksForDay(state, k);
    const t = dayTotals(state, k);
    const pct = t.planned ? (t.done / t.planned) * 100 : 0;
    cells.push(`
      <a class="mcell ${kd.getMonth() !== d.getMonth() ? 'other' : ''} ${k === today ? 'today' : ''}" href="#/day/${k}">
        <span class="mn">${kd.getDate()}</span>
        <span class="dots">${blocks.slice(0, 10).map((b) => `<i style="background:${colorHex(b.color)}"></i>`).join('')}</span>
        ${t.planned ? `<span class="mfoot">${fmtDuration(t.planned)} planned</span><span class="mbar"><i style="width:${pct}%"></i></span>` : ''}
      </a>`);
  }
  const wdNames = Array.from({ length: 7 }, (_, i) => dayName(addDays(gridStart, i), true));
  root.innerHTML = `
    <div class="day-head"><h2><small>Month</small>${monthName(d.getMonth())} ${d.getFullYear()}</h2></div>
    <div class="month-grid">${wdNames.map((n) => `<div class="month-wd">${n}</div>`).join('')}${cells.join('')}</div>`;
}

/* ---------------- Inbox ---------------- */

export function inboxMarkup(dayKey) {
  const list = inboxBlocks(getState());
  const items = list.map((b) => `
    <div class="inbox-item" data-id="${b.id}" style="--c:${colorHex(b.color)}" tabindex="0">
      <div class="b-icon">${b.icon}</div>
      <div class="grow">
        <div class="it-title">${escapeHtml(b.title)}</div>
        <div class="it-sub">${fmtDuration(b.duration)}${b.rolledFrom ? ` · <span class="tag">from ${escapeHtml(prettyDate(b.rolledFrom).toLowerCase())}</span>` : ''}${b.subtasks.length ? ` · ${b.subtasks.length} subtasks` : ''}</div>
      </div>
      <button class="btn small" data-plan="${b.id}" title="Put it in the next free slot">${diffDays(dayKey, todayKey()) === 0 ? 'Today' : 'Plan'}</button>
    </div>`).join('');
  return `
    <div class="pane-head"><h3>Inbox</h3><span class="tag">${list.length}</span></div>
    <form class="quick-add" data-quick>
      <input type="text" name="t" placeholder="Add a task, e.g. Email coach 15m" aria-label="Add a task to the inbox" maxlength="120">
      <button class="btn primary small" aria-label="Add">${icon('plus')}</button>
    </form>
    <div class="inbox-list">${items || '<p class="hint" style="margin:4px 2px">Nothing waiting. Tasks without a time land here, and unfinished blocks come here the next day.</p>'}</div>
    ${list.length ? `<p class="hint">${matchMedia('(pointer:fine)').matches ? 'Drag a task onto the timeline to give it a time, or drag a block here to unschedule it.' : 'Press and hold a task, then drag it onto the timeline.'}</p>` : ''}`;
}

/** Parse "Call Sam 20m" or "Read 1h" into a title and minutes. */
export function parseQuick(text) {
  const m = /^(.*?)(?:\s+(\d+(?:\.\d+)?)\s*(m|min|mins|h|hr|hrs))?\s*$/i.exec(text.trim());
  const title = (m?.[1] || text).trim();
  let duration = 30;
  if (m?.[2]) duration = Math.round(Number(m[2]) * (/^h/i.test(m[3]) ? 60 : 1));
  return { title, duration: Math.min(Math.max(duration, 5), 720) };
}

export function wireInbox(container, getDayKey, handlers) {
  if (container.dataset.wired) return;
  container.dataset.wired = '1';
  container.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-quick]');
    if (!form) return;
    e.preventDefault();
    const text = form.elements.t.value.trim();
    if (!text) return;
    const { title, duration } = parseQuick(text);
    handlers.addInbox(title, duration);
    form.elements.t.value = '';
    requestAnimationFrame(() => container.querySelector('[data-quick] input')?.focus());
  });
  container.addEventListener('click', (e) => {
    const plan = e.target.closest('[data-plan]');
    if (plan) { scheduleNext(plan.dataset.plan, getDayKey()); return; }
    const item = e.target.closest('.inbox-item');
    if (item) handlers.openBlock(item.dataset.id);
  });
  container.addEventListener('keydown', (e) => {
    const item = e.target.closest('.inbox-item');
    if (item && e.key === 'Enter') handlers.openBlock(item.dataset.id);
  });
  wireInboxDrag(container, getDayKey);
}

/* ---------------- Stats ---------------- */

let statsRange = 7;

export function renderStats(root) {
  const state = getState();
  const today = todayKey();
  const days = Array.from({ length: statsRange }, (_, i) => addDays(today, i - statsRange + 1));
  const rows = days.map((d) => ({ d, ...dayTotals(state, d), focus: focusMinutes(state, d) }));
  const planned = rows.reduce((s, r) => s + r.planned, 0);
  const done = rows.reduce((s, r) => s + r.done, 0);
  const focus = rows.reduce((s, r) => s + r.focus, 0);
  const blocksDone = rows.reduce((s, r) => s + r.doneCount, 0);
  const rate = planned ? Math.round((done / planned) * 100) : 0;

  // Bar chart: planned (back) vs done (front).
  const W = 720; const H = 220; const padL = 34; const padB = 26; const padT = 10;
  const max = Math.max(60, ...rows.map((r) => r.planned));
  const maxH = Math.ceil(max / 60);
  const bw = (W - padL) / rows.length;
  const y = (min) => H - padB - (min / (maxH * 60)) * (H - padB - padT);
  const grid = [];
  const step = maxH > 8 ? 2 : 1;
  for (let hh = 0; hh <= maxH; hh += step) {
    grid.push(`<line x1="${padL}" x2="${W}" y1="${y(hh * 60)}" y2="${y(hh * 60)}" stroke="var(--line)"/>
      <text x="${padL - 8}" y="${y(hh * 60) + 4}" text-anchor="end">${hh}h</text>`);
  }
  const bars = rows.map((r, i) => {
    const x = padL + i * bw + bw * 0.18;
    const w = bw * 0.64;
    const label = statsRange <= 7 ? dayName(r.d, true) : (fromKey(r.d).getDate() % 5 === 1 || statsRange <= 14 ? fromKey(r.d).getDate() : '');
    return `<rect class="planned" x="${x}" y="${y(r.planned)}" width="${w}" height="${H - padB - y(r.planned)}" rx="${Math.min(6, w / 3)}"><title>${prettyDate(r.d)}: ${fmtDuration(r.planned)} planned, ${fmtDuration(r.done)} done</title></rect>
      <rect class="done" x="${x + w * 0.18}" y="${y(r.done)}" width="${w * 0.64}" height="${H - padB - y(r.done)}" rx="${Math.min(5, w / 4)}"/>
      <text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${label}</text>`;
  }).join('');

  // Where the time went, by icon + title.
  const byKind = new Map();
  for (const d of days) {
    for (const b of blocksForDay(state, d)) {
      const k = `${b.icon} ${b.title}`;
      const cur = byKind.get(k) || { label: b.title, icon: b.icon, color: b.color, planned: 0, done: 0 };
      cur.planned += b.duration;
      if (b.done) cur.done += b.duration;
      byKind.set(k, cur);
    }
  }
  const kinds = [...byKind.values()].sort((a, b) => b.done - a.done || b.planned - a.planned).slice(0, 8);
  const kmax = Math.max(1, ...kinds.map((k) => k.planned));

  root.innerHTML = `
    <div class="page">
      <h2>Planned against done</h2>
      <div class="seg" role="tablist">
        ${[7, 14, 30].map((n) => `<button data-range="${n}" class="${statsRange === n ? 'on' : ''}">${n} days</button>`).join('')}
      </div>
      <div class="cards" style="margin-top:14px">
        <div class="card stat"><div class="k">Done</div><div class="v">${rate}%</div><div class="s">${fmtDuration(done)} of ${fmtDuration(planned)}</div></div>
        <div class="card stat"><div class="k">Blocks finished</div><div class="v">${blocksDone}</div><div class="s">in the last ${statsRange} days</div></div>
        <div class="card stat"><div class="k">Focus time</div><div class="v">${fmtDuration(focus)}</div><div class="s">with the timer running</div></div>
        <div class="card stat"><div class="k">Streak</div><div class="v">${streak(state)} ${streak(state) === 1 ? 'day' : 'days'}</div><div class="s">with something finished</div></div>
      </div>
      <h3>Each day</h3>
      <div class="card">
        <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Planned and done minutes per day">${grid.join('')}${bars}</svg>
        <div class="legend"><span><i style="background:var(--line-strong)"></i>Planned</span><span><i style="background:var(--good)"></i>Done</span></div>
      </div>
      <h3>Where the time went</h3>
      <div class="card breakdown">
        ${kinds.length ? kinds.map((k) => `
          <div class="brow"><span>${k.icon}</span>
            <div><div style="font-size:13px;margin-bottom:3px">${escapeHtml(k.label)}</div>
              <div class="bar"><i style="width:${(k.done / kmax) * 100}%;background:${colorHex(k.color)}"></i></div></div>
            <span class="num">${fmtDuration(k.done)} / ${fmtDuration(k.planned)}</span></div>`).join('')
    : '<p class="hint" style="margin:0">Plan a few days and tick blocks off to see your patterns here.</p>'}
      </div>
    </div>`;
  root.querySelector('.seg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-range]');
    if (!b) return;
    statsRange = Number(b.dataset.range);
    renderStats(root);
  });
}

/* ---------------- Templates ---------------- */

function tplStrip(t) {
  const total = t.blocks.reduce((s, b) => s + b.duration, 0) || 1;
  return `<div class="tpl-strip">${t.blocks.map((b) => `<i style="width:${(b.duration / total) * 100}%;background:${colorHex(b.color)}"></i>`).join('')}</div>`;
}

function tplDesc(t, hour12) {
  if (!t.blocks.length) return 'Empty';
  const first = Math.min(...t.blocks.map((b) => b.start));
  const last = Math.max(...t.blocks.map((b) => b.start + b.duration));
  return `${t.blocks.length} blocks · ${fmtTime(first, hour12)} to ${fmtTime(last, hour12)}`;
}

export function allTemplates() {
  return [...getState().templates, ...STARTER_TEMPLATES];
}

export function renderTemplates(root, dayKey) {
  const state = getState();
  const h12 = state.settings.hour12;
  const mine = state.templates;
  const row = (t) => `
    <div class="list-row">
      <div class="grow"><div class="t">${escapeHtml(t.name)} ${t.starter ? '<span class="tag">starter</span>' : ''}</div>
        <div class="d">${tplDesc(t, h12)}</div>${tplStrip(t)}</div>
      <button class="btn small" data-apply="${t.id}">Apply</button>
      ${t.starter ? '' : `<button class="icon-btn" data-del-tpl="${t.id}" aria-label="Delete template">${icon('trash')}</button>`}
    </div>`;
  root.innerHTML = `
    <div class="page">
      <h2>Templates</h2>
      <p style="color:var(--ink-2);margin-top:-6px">Save a day you like and lay it down again in one tap. Applying adds the template's blocks to ${escapeHtml(prettyDate(dayKey).toLowerCase())}.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn primary" data-save-tpl>${icon('plus')}Save ${escapeHtml(prettyDate(dayKey).toLowerCase())} as a template</button>
      </div>
      <h3>Yours</h3>
      <div class="list">${mine.length ? mine.map(row).join('') : '<div class="list-row"><span class="d">No templates yet. Plan a day, then save it here.</span></div>'}</div>
      <h3>Starters</h3>
      <div class="list">${STARTER_TEMPLATES.map(row).join('')}</div>
    </div>`;

  root.querySelector('.page').addEventListener('click', async (e) => {
    const apply = e.target.closest('[data-apply]');
    if (apply) { await applyTemplateFlow(apply.dataset.apply, dayKey); return; }
    const del = e.target.closest('[data-del-tpl]');
    if (del) {
      const t = state.templates.find((x) => x.id === del.dataset.delTpl);
      update((st) => { st.templates = st.templates.filter((x) => x.id !== t.id); }, 'Delete template');
      undoToast(`Deleted “${t.name}”`);
      return;
    }
    if (e.target.closest('[data-save-tpl]')) saveTemplateFlow(dayKey);
  });
}

export async function applyTemplateFlow(id, dayKey) {
  const t = allTemplates().find((x) => x.id === id);
  if (!t) return;
  const existing = blocksForDay(getState(), dayKey).length;
  let replace = false;
  if (existing) {
    const ans = await confirmSheet({
      title: `Apply “${t.name}”`,
      message: `${prettyDate(dayKey)} already has ${existing} ${existing === 1 ? 'block' : 'blocks'}. Add the template alongside them, or replace them?`,
      confirm: 'Replace', alt: 'Add alongside',
    });
    if (!ans) return;
    replace = ans === 'ok';
  }
  update((st) => applyTemplate(st, t, dayKey, { replace }), 'Apply template');
  go('day', dayKey);
  undoToast(`Applied “${t.name}”`);
}

export function pickTemplateSheet(dayKey) {
  const h12 = getState().settings.hour12;
  const list = allTemplates();
  const s = sheet({
    title: 'Start from a template',
    body: `<div class="list">${list.map((t) => `
      <button class="list-row" data-pick="${t.id}" style="border-left:0;border-right:0;border-bottom:0;background:none;text-align:left;width:100%">
        <div class="grow"><div class="t">${escapeHtml(t.name)}</div><div class="d">${tplDesc(t, h12)}</div>${tplStrip(t)}</div>
        ${icon('right')}</button>`).join('')}</div>`,
  });
  s.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    s.close();
    applyTemplateFlow(b.dataset.pick, dayKey);
  });
}

function saveTemplateFlow(dayKey) {
  const count = blocksForDay(getState(), dayKey).length;
  if (!count) { toast(`${prettyDate(dayKey)} has no blocks to save yet`); return; }
  const s = sheet({
    title: 'Save as a template',
    body: `<div class="field"><label for="tpl-name">Name</label>
      <input id="tpl-name" type="text" value="${escapeHtml(dayName(dayKey))} plan" autofocus maxlength="60"></div>
      <p class="hint" style="margin:0">Saves the ${count} blocks on ${escapeHtml(prettyDate(dayKey).toLowerCase())}, with their times and subtasks.</p>`,
    foot: '<span class="spacer"></span><button class="btn primary" data-ok>Save template</button>',
  });
  const commit = () => {
    const name = s.el.querySelector('#tpl-name').value.trim() || 'My day';
    update((st) => { st.templates.unshift(templateFromDay(st, dayKey, name)); }, 'Save template');
    s.close();
    toast(`Saved “${name}”`);
  };
  s.el.querySelector('[data-ok]').addEventListener('click', commit);
  s.el.querySelector('#tpl-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') commit(); });
}

/* ---------------- Settings ---------------- */

export function renderSettings(root, handlers) {
  const state = getState();
  const s = state.settings;
  const hourOpts = (sel, from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
    .map((hh) => `<option value="${hh * 60}" ${sel === hh * 60 ? 'selected' : ''}>${fmtTime(hh * 60 === 1440 ? 1439 : hh * 60, s.hour12).replace('23:59', '24:00')}</option>`).join('');
  const notifState = !('Notification' in window) ? 'unsupported' : Notification.permission;

  root.innerHTML = `
    <div class="page">
      <h2>Settings</h2>
      <h3>Look</h3>
      <div class="list">
        <div class="list-row"><div class="grow"><div class="t">Theme</div></div>
          <div class="seg" data-theme-seg>${[['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button data-theme="${k}" class="${s.theme === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="list-row"><div class="grow"><div class="t">12-hour clock</div><div class="d">Show 2:30 PM instead of 14:30</div></div>
          <label class="switch"><input type="checkbox" data-set="hour12" ${s.hour12 ? 'checked' : ''}><span></span></label></div>
        <div class="list-row"><div class="grow"><div class="t">Timeline size</div></div>
          <div class="seg">${[[0.9, 'Compact'], [1.3, 'Normal'], [1.8, 'Roomy']].map(([v, l]) => `<button data-px="${v}" class="${s.pxPerMin === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="list-row"><div class="grow"><div class="t">Day starts</div></div><select data-num="dayStart">${hourOpts(s.dayStart, 0, 12)}</select></div>
        <div class="list-row"><div class="grow"><div class="t">Day ends</div></div><select data-num="dayEnd">${hourOpts(s.dayEnd, 13, 24)}</select></div>
        <div class="list-row"><div class="grow"><div class="t">Week starts on</div></div>
          <select data-num="weekStartsOn"><option value="1" ${s.weekStartsOn === 1 ? 'selected' : ''}>Monday</option><option value="0" ${s.weekStartsOn === 0 ? 'selected' : ''}>Sunday</option></select></div>
      </div>
      <h3>Reminders</h3>
      <div class="list">
        <div class="list-row"><div class="grow"><div class="t">Notifications</div>
          <div class="d">${notifState === 'unsupported' ? 'This browser can\'t show notifications.' : notifState === 'denied' ? 'Blocked in your browser settings. Allow them there to get reminders.' : 'Reminders arrive while Dayline is open or installed and running.'}</div></div>
          <label class="switch"><input type="checkbox" data-notif ${s.notifications && notifState === 'granted' ? 'checked' : ''} ${notifState === 'unsupported' || notifState === 'denied' ? 'disabled' : ''}><span></span></label></div>
        <div class="list-row"><div class="grow"><div class="t">Remind me before a block</div></div>
          <select data-num="remindBefore">${[0, 1, 5, 10, 15, 30].map((m) => `<option value="${m}" ${s.remindBefore === m ? 'selected' : ''}>${m ? `${m} min before` : 'When it starts'}</option>`).join('')}</select></div>
        <div class="list-row"><div class="grow"><div class="t">Tell me when a block ends</div></div>
          <label class="switch"><input type="checkbox" data-set="notifyEnd" ${s.notifyEnd ? 'checked' : ''}><span></span></label></div>
      </div>
      <h3>Unfinished blocks</h3>
      <div class="list">
        <div class="list-row"><div class="grow"><div class="t">The next day</div><div class="d">What happens to blocks you didn't tick off</div></div>
          <select data-str="rollover">
            <option value="inbox" ${s.rollover === 'inbox' ? 'selected' : ''}>Move to the inbox</option>
            <option value="today" ${s.rollover === 'today' ? 'selected' : ''}>Same time today</option>
            <option value="off" ${s.rollover === 'off' ? 'selected' : ''}>Leave them</option>
          </select></div>
      </div>
      <h3>Your data</h3>
      <p style="color:var(--ink-2);margin-top:-4px">Everything stays on this device. Nothing is sent anywhere. Keep a backup file if you switch phones.</p>
      <div class="list">
        <div class="list-row"><div class="grow"><div class="t">Back up</div><div class="d">Save everything as one file</div></div><button class="btn small" data-act="backup">Download</button></div>
        <div class="list-row"><div class="grow"><div class="t">Restore</div><div class="d">Load a backup file (replaces what's here)</div></div><button class="btn small" data-act="restore">Choose file</button></div>
        <div class="list-row"><div class="grow"><div class="t">Export calendar</div><div class="d">An .ics file for Google Calendar, Apple Calendar or Outlook</div></div><button class="btn small" data-act="ics-out">Export</button></div>
        <div class="list-row"><div class="grow"><div class="t">Import calendar</div><div class="d">Add events from an .ics file</div></div><button class="btn small" data-act="ics-in">Import</button></div>
        <div class="list-row"><div class="grow"><div class="t">Show the welcome tour</div></div><button class="btn small" data-act="tour">Show</button></div>
        <div class="list-row"><div class="grow"><div class="t" style="color:var(--danger)">Erase everything</div><div class="d">Deletes all blocks, templates and settings on this device</div></div><button class="btn small danger" data-act="erase">Erase</button></div>
      </div>
      <p class="hint" style="margin-top:22px">Dayline · free and open source · works offline · press ? for keyboard shortcuts</p>
    </div>`;

  const page = root.querySelector('.page');
  page.addEventListener('click', async (e) => {
    const th = e.target.closest('[data-theme]');
    if (th) { update((st) => { st.settings.theme = th.dataset.theme; }); handlers.applyTheme(); renderSettings(root, handlers); return; }
    const px = e.target.closest('[data-px]');
    if (px) { update((st) => { st.settings.pxPerMin = Number(px.dataset.px); }); renderSettings(root, handlers); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'backup') {
      download(`dayline-backup-${todayKey()}.json`, JSON.stringify(getState(), null, 2), 'application/json');
    } else if (act === 'restore') {
      const text = await pickFile('.json,application/json');
      if (!text) return;
      try {
        const data = JSON.parse(text);
        if (!Array.isArray(data.blocks)) throw new Error('not a Dayline backup');
        const ok = await confirmSheet({ title: 'Restore this backup?', message: `It has ${data.blocks.length} blocks and ${(data.templates || []).length} templates, and replaces what's on this device now. You can undo right after.`, confirm: 'Restore' });
        if (!ok) return;
        replaceState(data);
        handlers.applyTheme();
        undoToast('Backup restored');
      } catch {
        toast("That file isn't a Dayline backup");
      }
    } else if (act === 'ics-out') {
      const st = getState();
      const blocks = st.blocks.filter((b) => b.date && b.start != null);
      download('dayline.ics', exportIcs(blocks), 'text/calendar');
      toast(`Exported ${blocks.length} ${blocks.length === 1 ? 'block' : 'blocks'}`);
    } else if (act === 'ics-in') {
      const text = await pickFile('.ics,text/calendar');
      if (!text) return;
      const { blocks, skipped } = importIcs(text);
      if (!blocks.length) { toast('No events found in that file'); return; }
      update((st) => { st.blocks.push(...blocks); }, 'Import calendar');
      undoToast(`Imported ${blocks.length} ${blocks.length === 1 ? 'event' : 'events'}${skipped ? `, skipped ${skipped}` : ''}`);
    } else if (act === 'tour') {
      handlers.showOnboarding();
    } else if (act === 'erase') {
      const ok = await confirmSheet({ title: 'Erase everything?', message: 'This deletes every block, template and setting on this device. Download a backup first if you might want them back.', confirm: 'Erase everything', danger: true });
      if (!ok) return;
      localStorage.removeItem('dayline.v1');
      location.hash = '#/day';
      location.reload();
    }
  });
  page.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.set) update((st) => { st.settings[t.dataset.set] = t.checked; });
    if (t.dataset.num) update((st) => { st.settings[t.dataset.num] = Number(t.value); });
    if (t.dataset.str) update((st) => { st.settings[t.dataset.str] = t.value; });
    if (t.matches('[data-notif]')) {
      if (t.checked) {
        const ok = await requestNotifications();
        update((st) => { st.settings.notifications = ok; });
        if (!ok) { t.checked = false; toast('Notifications weren\'t allowed'); } else toast('Reminders are on');
      } else update((st) => { st.settings.notifications = false; });
    }
    if (t.dataset.set === 'hour12' || t.dataset.num) renderSettings(root, handlers);
  });
}

export function shortcutsSheet() {
  const rows = [
    ['N', 'New block'], ['I', 'Add to inbox'], ['T', 'Go to today'], ['← →', 'Previous or next day'],
    ['D / W / M', 'Day, week or month'], ['F', 'Focus timer'], ['Ctrl Z', 'Undo'], ['Ctrl Shift Z', 'Redo'],
    ['Enter', 'Open a selected block'], ['Space', 'Tick a selected block'], ['↑ ↓', 'Move a selected block 15 minutes'],
  ];
  sheet({
    title: 'Keyboard shortcuts',
    body: `<div class="list">${rows.map(([k, v]) => `<div class="list-row"><div class="grow">${v}</div><kbd style="font:600 13px var(--mono);padding:3px 8px;border:1px solid var(--line-strong);border-radius:7px;background:var(--surface-2)">${k}</kbd></div>`).join('')}</div>`,
  });
}

