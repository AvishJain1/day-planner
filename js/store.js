// Holds the app state, saves it to localStorage, and keeps an undo history.

import { migrate, emptyState } from './model.js';

const KEY = 'dayline.v1';
const MAX_UNDO = 40;

let state = load();
const undoStack = [];
const redoStack = [];
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? migrate(JSON.parse(raw)) : emptyState();
  } catch (err) {
    console.error('Could not read saved data', err);
    return emptyState();
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Could not save', err);
    window.dispatchEvent(new CustomEvent('dayline:save-error'));
  }
}

export function getState() {
  return state;
}

/**
 * Change the state. `fn` mutates the state in place. `label` names the change
 * for the Undo toast; pass null for changes that shouldn't be undoable.
 */
export function update(fn, label = null) {
  const before = JSON.stringify(state);
  const result = fn(state);
  if (label) {
    undoStack.push({ label, snapshot: before });
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    redoStack.length = 0;
  }
  save();
  emit(label);
  return result;
}

export function undo() {
  const entry = undoStack.pop();
  if (!entry) return null;
  redoStack.push({ label: entry.label, snapshot: JSON.stringify(state) });
  state = migrate(JSON.parse(entry.snapshot));
  save();
  emit(null);
  return entry.label;
}

export function redo() {
  const entry = redoStack.pop();
  if (!entry) return null;
  undoStack.push({ label: entry.label, snapshot: JSON.stringify(state) });
  state = migrate(JSON.parse(entry.snapshot));
  save();
  emit(null);
  return entry.label;
}

export function replaceState(next, label = 'Restore backup') {
  undoStack.push({ label, snapshot: JSON.stringify(state) });
  state = migrate(next);
  save();
  emit(label);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(label) {
  for (const fn of listeners) fn(state, label);
}

// Another tab changed the data: pick it up.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return;
  try {
    state = migrate(JSON.parse(e.newValue));
    emit(null);
  } catch { /* ignore a half-written value */ }
});
