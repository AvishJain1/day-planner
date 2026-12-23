// The block editor: create or edit a block in a sheet.

import { COLORS, ICONS, colorHex, makeBlock, findBlock, deleteOccurrence, setDone } from './model.js';
import { update, getState } from './store.js';
import { sheet, icon, toast, confirmSheet, $, $$ } from './ui.js';
import { escapeHtml, fmtTime, parseTime, uid, todayKey } from './util.js';
import { undoToast } from './app-shared.js';

const DURATIONS = [15, 30, 45, 60, 90, 120];
const WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/**
 * opts: {id, occDate} to edit, or {date, start, inbox} to create.
 * onFocus(id, occDate) opens the focus timer.
 */
export function openEditor(opts = {}, { onFocus } = {}) {
  const state = getState();
  const existing = opts.id ? findBlock(state, opts.id) : null;
  const isNew = !existing;
  const occDate = opts.occDate || existing?.date || opts.date || todayKey();
  const draft = existing
    ? JSON.parse(JSON.stringify(existing))
    : makeBlock({
      title: '',
      date: opts.inbox ? null : (opts.date || todayKey()),
      start: opts.inbox ? null : (opts.start ?? null),
      duration: opts.duration || 30,
      icon: opts.icon || '🎯',
      color: opts.color || COLORS[(state.blocks.length) % COLORS.length].id,
    });
  if (!isNew && draft.repeat) draft.doneHere = (draft.doneDates || []).includes(occDate);
  const scheduled = () => draft.date && draft.start != null;
  const hour12 = state.settings.hour12;

  const body = `
    <div class="title-row">
      <button class="icon-pick" type="button" data-icon-toggle aria-label="Choose an icon" style="--c:${colorHex(draft.color)}">${draft.icon}</button>
      <input class="title-input" type="text" data-title placeholder="What's the plan?" value="${escapeHtml(draft.title)}" ${isNew ? 'autofocus' : ''} maxlength="120" aria-label="Title">
    </div>
    <div class="emoji-grid" data-emoji hidden>
      ${ICONS.map((e) => `<button type="button" data-e="${e}" class="${e === draft.icon ? 'on' : ''}">${e}</button>`).join('')}
    </div>
    <div class="field">
      <span class="lbl">Colour</span>
      <div class="swatches">
        ${COLORS.map((c) => `<button type="button" class="swatch ${c.id === draft.color ? 'on' : ''}" data-color="${c.id}" style="background:${c.hex}" aria-label="${c.name}"></button>`).join('')}
      </div>
    </div>
    <div class="field">
      <span class="lbl">When</span>
      <div class="chips" data-when>
        <button type="button" class="chip ${scheduled() ? 'on' : ''}" data-mode="scheduled">On the timeline</button>
        <button type="button" class="chip ${scheduled() ? '' : 'on'}" data-mode="inbox">Inbox, no time yet</button>
      </div>
    </div>
    <div data-sched ${scheduled() ? '' : 'hidden'}>
      <div class="row2">
        <div class="field"><label for="ed-date">${draft.repeat ? 'Starts' : 'Day'}</label>
          <input id="ed-date" type="date" data-date value="${draft.date || occDate}"></div>
        <div class="field"><label for="ed-time">Start</label>
          <input id="ed-time" type="time" step="300" data-start value="${draft.start != null ? fmtTime(draft.start) : '09:00'}"></div>
      </div>
    </div>
    <div class="field">
      <span class="lbl">Length</span>
      <div class="chips" data-durs>
        ${DURATIONS.map((d) => `<button type="button" class="chip ${d === draft.duration ? 'on' : ''}" data-dur="${d}">${d < 60 ? d + 'm' : (d / 60) + 'h'}</button>`).join('')}
        <input type="number" min="5" max="1435" step="5" data-dur-custom value="${draft.duration}" aria-label="Minutes" style="width:84px">
      </div>
      <div class="hint" data-endhint style="margin:2px"></div>
    </div>
    <div class="field" data-repeat-field ${scheduled() ? '' : 'hidden'}>
      <span class="lbl">${icon('repeat')} Repeat</span>
      <div class="chips" data-repeat>
        ${[['none', 'Never'], ['daily', 'Every day'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly']]
    .map(([k, l]) => `<button type="button" class="chip ${(draft.repeat?.freq || 'none') === k ? 'on' : ''}" data-freq="${k}">${l}</button>`).join('')}
      </div>
      <div class="weekday-pick" data-wd ${draft.repeat?.freq === 'weekly' ? '' : 'hidden'}>
        ${WD.map((l, i) => `<button type="button" data-d="${i}" class="${(draft.repeat?.days || []).includes(i) ? 'on' : ''}" aria-label="Day ${i}">${l}</button>`).join('')}
      </div>
      <div class="field" data-until ${draft.repeat ? '' : 'hidden'}>
        <label for="ed-until">Until (optional)</label>
        <input id="ed-until" type="date" data-until-input value="${draft.repeat?.until || ''}">
      </div>
    </div>
    <div class="field">
      <span class="lbl">Subtasks</span>
      <div class="subtasks" data-subs></div>
      <div class="quick-add" style="margin:0">
        <input type="text" data-new-sub placeholder="Add a subtask and press Enter" aria-label="New subtask">
      </div>
    </div>
    <div class="field">
      <label for="ed-notes">Notes</label>
      <textarea id="ed-notes" data-notes placeholder="Links, details, anything useful">${escapeHtml(draft.notes)}</textarea>
    </div>`;

  const foot = `
    ${isNew ? '' : `<button class="btn ghost danger" data-del>${icon('trash')}Delete</button>`}
    <span class="spacer"></span>
    ${!isNew && scheduled() ? `<button class="btn" data-focus>${icon('timer')}Focus</button>` : ''}
    <button class="btn primary" data-save>${isNew ? 'Add block' : 'Save'}</button>`;

  const s = sheet({ title: isNew ? 'New block' : 'Edit block', body, foot });
  const el = s.el;

  const renderSubs = () => {
    $('[data-subs]', el).innerHTML = draft.subtasks.map((st) => `
      <div class="subtask ${st.done ? 'done' : ''}" data-sid="${st.id}">
        <button type="button" class="tick ${st.done ? 'on' : ''}" data-tick aria-label="Toggle">${icon('check')}</button>
        <input type="text" value="${escapeHtml(st.text)}" data-sub-text aria-label="Subtask">
        <button type="button" class="icon-btn" data-sub-del aria-label="Remove">${icon('close')}</button>
      </div>`).join('');
  };
  const endHint = () => {
    const hint = $('[data-endhint]', el);
    if (scheduled()) {
      hint.textContent = `Ends at ${fmtTime(draft.start + draft.duration, hour12)}`;
    } else hint.textContent = '';
  };
  renderSubs();
  endHint();

  el.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.matches('[data-icon-toggle]')) {
      const grid = $('[data-emoji]', el);
      grid.hidden = !grid.hidden;
    } else if (t.dataset.e) {
      draft.icon = t.dataset.e;
      $('[data-icon-toggle]', el).textContent = draft.icon;
      $$('[data-e]', el).forEach((b) => b.classList.toggle('on', b === t));
      $('[data-emoji]', el).hidden = true;
    } else if (t.dataset.color) {
      draft.color = t.dataset.color;
      $$('[data-color]', el).forEach((b) => b.classList.toggle('on', b === t));
      $('[data-icon-toggle]', el).style.setProperty('--c', colorHex(draft.color));
    } else if (t.dataset.mode) {
      const sched = t.dataset.mode === 'scheduled';
      $$('[data-mode]', el).forEach((b) => b.classList.toggle('on', b === t));
      $('[data-sched]', el).hidden = !sched;
      $('[data-repeat-field]', el).hidden = !sched;
      if (sched) {
        draft.date = $('[data-date]', el).value || occDate;
        draft.start = parseTime($('[data-start]', el).value) ?? 540;
      } else {
        draft.date = null; draft.start = null; draft.repeat = null;
      }
      endHint();
    } else if (t.dataset.dur) {
      draft.duration = Number(t.dataset.dur);
      $('[data-dur-custom]', el).value = draft.duration;
      $$('[data-dur]', el).forEach((b) => b.classList.toggle('on', b === t));
      endHint();
    } else if (t.dataset.freq) {
      const f = t.dataset.freq;
      $$('[data-freq]', el).forEach((b) => b.classList.toggle('on', b === t));
      if (f === 'none') draft.repeat = null;
      else {
        const days = draft.repeat?.days?.length ? draft.repeat.days : [new Date(`${draft.date}T00:00`).getDay()];
        draft.repeat = { freq: f, days: f === 'weekly' ? days : [], until: draft.repeat?.until || null };
      }
      $('[data-wd]', el).hidden = f !== 'weekly';
      $('[data-until]', el).hidden = f === 'none';
      $$('[data-d]', el).forEach((b) => b.classList.toggle('on', (draft.repeat?.days || []).includes(Number(b.dataset.d))));
    } else if (t.dataset.d != null) {
      const d = Number(t.dataset.d);
      const set = new Set(draft.repeat.days);
      if (set.has(d) && set.size > 1) set.delete(d); else set.add(d);
      draft.repeat.days = [...set].sort();
      t.classList.toggle('on', set.has(d));
    } else if (t.matches('[data-tick]')) {
      const st = draft.subtasks.find((x) => x.id === t.closest('[data-sid]').dataset.sid);
      st.done = !st.done;
      renderSubs();
    } else if (t.matches('[data-sub-del]')) {
      draft.subtasks = draft.subtasks.filter((x) => x.id !== t.closest('[data-sid]').dataset.sid);
      renderSubs();
    } else if (t.matches('[data-save]')) {
      save();
    } else if (t.matches('[data-del]')) {
      remove();
    } else if (t.matches('[data-focus]')) {
      save(true);
      onFocus?.(draft.id, occDate);
    }
  });

  el.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-title]')) draft.title = t.value;
    if (t.matches('[data-notes]')) draft.notes = t.value;
    if (t.matches('[data-date]')) { draft.date = t.value; }
    if (t.matches('[data-start]')) { const v = parseTime(t.value); if (v != null) draft.start = v; endHint(); }
    if (t.matches('[data-until-input]') && draft.repeat) draft.repeat.until = t.value || null;
    if (t.matches('[data-dur-custom]')) {
      const v = Math.round(Number(t.value));
      if (v >= 5 && v <= 1435) {
        draft.duration = v;
        $$('[data-dur]', el).forEach((b) => b.classList.toggle('on', Number(b.dataset.dur) === v));
        endHint();
      }
    }
    if (t.matches('[data-sub-text]')) {
      const st = draft.subtasks.find((x) => x.id === t.closest('[data-sid]').dataset.sid);
      st.text = t.value;
    }
  });

  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('[data-new-sub]')) {
      e.preventDefault();
      const text = e.target.value.trim();
      if (!text) return;
      draft.subtasks.push({ id: uid(), text, done: false });
      e.target.value = '';
      renderSubs();
    } else if (e.key === 'Enter' && e.target.matches('[data-title]')) {
      e.preventDefault();
      save();
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      save();
    }
  });

  function save(silent = false) {
    draft.title = draft.title.trim() || 'Untitled';
    if (draft.start != null && draft.start + draft.duration > 1440) draft.duration = 1440 - draft.start;
    const doneHere = draft.doneHere;
    delete draft.doneHere;
    update((st) => {
      if (isNew) {
        st.blocks.push(draft);
      } else {
        const i = st.blocks.findIndex((b) => b.id === draft.id);
        if (i >= 0) st.blocks[i] = draft;
        if (draft.repeat && doneHere != null) setDone(st, draft.id, occDate, doneHere);
      }
      if (draft.date && draft.start != null) delete draft.rolledFrom;
    }, isNew ? 'Add block' : 'Edit block');
    s.close();
    if (!silent && isNew) toast(draft.start == null ? 'Added to the inbox' : `Added at ${fmtTime(draft.start, hour12)}`);
  }

  async function remove() {
    let whole = true;
    if (existing.repeat) {
      const ans = await confirmSheet({
        title: 'Delete a repeating block',
        message: `“${existing.title}” repeats. Delete just this day, or every day it repeats?`,
        confirm: 'Every day', alt: 'Just this day', danger: true,
      });
      if (!ans) return;
      whole = ans === 'ok';
    } else {
      s.close();
    }
    update((st) => deleteOccurrence(st, existing.id, occDate, whole), 'Delete block');
    undoToast(`Deleted “${existing.title}”`);
  }

  return s;
}
