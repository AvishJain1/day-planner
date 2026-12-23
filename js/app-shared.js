// Small cross-module helpers that need the store and the toast.

import { undo } from './store.js';
import { toast } from './ui.js';

export function undoToast(message) {
  toast(message, {
    action: 'Undo',
    onAction: () => {
      const label = undo();
      if (label) toast(`Undid: ${label.toLowerCase()}`, { timeout: 2200 });
    },
  });
}

/** Simple router state shared between modules. */
export const route = { view: 'day', date: null };

export function go(view, date) {
  const hash = date ? `#/${view}/${date}` : `#/${view}`;
  if (location.hash !== hash) location.hash = hash;
}
