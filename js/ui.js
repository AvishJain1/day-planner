// Shared UI bits: toasts, sheets (dialogs), confirm, file download/upload.

import { escapeHtml } from './util.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function icon(name, cls = '') {
  return `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

export function h(strings, ...values) {
  return strings.reduce((out, s, i) => {
    let v = values[i - 1];
    if (v && v.__raw) v = v.html;
    else if (Array.isArray(v)) v = v.map((x) => (x && x.__raw ? x.html : escapeHtml(x))).join('');
    else v = escapeHtml(v);
    return out + v + s;
  });
}

/** Mark a string as already-safe HTML for h``. */
export function raw(html) {
  return { __raw: true, html };
}

export function toast(message, { action, onAction, timeout = 4200 } = {}) {
  const root = $('#toast-root');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${escapeHtml(message)}</span>${action ? `<button type="button">${escapeHtml(action)}</button>` : ''}`;
  root.append(el);
  while (root.children.length > 3) root.firstElementChild.remove();
  const close = () => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  };
  if (action) {
    el.querySelector('button').addEventListener('click', () => { onAction?.(); close(); });
  }
  setTimeout(close, timeout);
  return close;
}

let openSheet = null;

/**
 * Open a dialog. `render(body)` fills it; returns {close, el}.
 * On phones it slides up from the bottom.
 */
export function sheet({ title, body, foot = '', onClose, className = '' }) {
  closeSheet();
  const root = $('#sheet-root');
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const el = document.createElement('div');
  el.className = `sheet ${className}`;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', title);
  el.innerHTML = `
    <div class="sheet-head"><h3>${escapeHtml(title)}</h3>
      <button class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>
    <div class="sheet-body">${body}</div>
    ${foot ? `<div class="sheet-foot">${foot}</div>` : ''}`;
  root.append(scrim, el);
  const lastFocus = document.activeElement;

  const close = () => {
    if (!el.isConnected) return;
    scrim.remove();
    el.remove();
    document.removeEventListener('keydown', onKey, true);
    openSheet = null;
    onClose?.();
    lastFocus?.focus?.();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Tab') {
      const focusables = $$('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])', el)
        .filter((x) => !x.disabled && x.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener('keydown', onKey, true);
  scrim.addEventListener('click', close);
  el.querySelector('[data-close]').addEventListener('click', close);
  openSheet = { close, el };
  requestAnimationFrame(() => {
    const first = el.querySelector('[autofocus]') || el.querySelector('.sheet-body input, .sheet-body button');
    first?.focus({ preventScroll: true });
  });
  return openSheet;
}

export function closeSheet() {
  openSheet?.close();
}

export function isSheetOpen() {
  return !!openSheet;
}

export function confirmSheet({ title, message, confirm = 'Confirm', danger = false, alt }) {
  return new Promise((resolve) => {
    let answered = false;
    const s = sheet({
      title,
      body: `<p style="margin:0;color:var(--ink-2)">${escapeHtml(message)}</p>`,
      foot: `<span class="spacer"></span>
        <button class="btn ghost" data-a="cancel">Cancel</button>
        ${alt ? `<button class="btn" data-a="alt">${escapeHtml(alt)}</button>` : ''}
        <button class="btn ${danger ? 'danger' : 'primary'}" data-a="ok">${escapeHtml(confirm)}</button>`,
      onClose: () => { if (!answered) resolve(null); },
    });
    s.el.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      answered = true;
      s.close();
      resolve(a === 'cancel' ? null : a);
    });
  });
}

export function download(filename, text, type = 'text/plain') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function pickFile(accept) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      resolve(file ? await file.text() : null);
    });
    input.click();
  });
}

export function haptic(ms = 8) {
  if (navigator.vibrate) navigator.vibrate(ms);
}
