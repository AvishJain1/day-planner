// A short welcome tour for first-time users.

import { update } from './store.js';
import { requestNotifications } from './notify.js';
import { applyTemplate, STARTER_TEMPLATES } from './model.js';
import { todayKey } from './util.js';
import { toast } from './ui.js';

const art = {
  timeline: `<svg viewBox="0 0 340 200" class="onboard-art" aria-hidden="true">
    <rect x="0" y="0" width="340" height="200" rx="22" fill="var(--surface)" stroke="var(--line)"/>
    <g font-family="ui-monospace,monospace" font-size="10" fill="var(--ink-3)">
      <text x="16" y="40">08:00</text><text x="16" y="88">09:00</text><text x="16" y="136">10:00</text><text x="16" y="184">11:00</text></g>
    <path d="M62 20v170" stroke="var(--line)"/>
    <rect x="72" y="28" width="250" height="40" rx="10" fill="#F26B3A" opacity=".18"/><rect x="78" y="34" width="28" height="28" rx="8" fill="#F26B3A"/>
    <rect x="114" y="38" width="110" height="9" rx="4" fill="var(--ink)"/><rect x="114" y="52" width="70" height="7" rx="3" fill="var(--ink-3)"/>
    <rect x="72" y="76" width="250" height="60" rx="10" fill="#3B82D6" opacity=".18"/><rect x="78" y="82" width="28" height="28" rx="8" fill="#3B82D6"/>
    <rect x="114" y="86" width="130" height="9" rx="4" fill="var(--ink)"/><rect x="114" y="100" width="80" height="7" rx="3" fill="var(--ink-3)"/>
    <rect x="72" y="144" width="250" height="34" rx="10" fill="#4E9A62" opacity=".18"/><rect x="78" y="149" width="24" height="24" rx="7" fill="#4E9A62"/>
    <rect x="110" y="156" width="90" height="9" rx="4" fill="var(--ink)"/>
    <path d="M56 112h270" stroke="#F26B3A" stroke-width="2.5"/><circle cx="60" cy="112" r="6" fill="#F26B3A"/></svg>`,
  inbox: `<svg viewBox="0 0 340 200" class="onboard-art" aria-hidden="true">
    <rect x="0" y="0" width="150" height="200" rx="20" fill="var(--surface)" stroke="var(--line)"/>
    <text x="16" y="30" font-size="14" font-weight="700" fill="var(--ink)">Inbox</text>
    ${[50, 92, 134].map((y, i) => `<rect x="12" y="${y}" width="126" height="34" rx="9" fill="var(--surface-2)" stroke="var(--line)"/><rect x="18" y="${y + 6}" width="22" height="22" rx="6" fill="${['#6B5BD2', '#C2457A', '#E9A23B'][i]}"/><rect x="46" y="${y + 12}" width="${70 - i * 10}" height="8" rx="4" fill="var(--ink-2)"/>`).join('')}
    <rect x="190" y="0" width="150" height="200" rx="20" fill="var(--surface)" stroke="var(--line)"/>
    <rect x="200" y="70" width="130" height="50" rx="10" fill="var(--accent-soft)" stroke="#F26B3A" stroke-dasharray="5 4" stroke-width="2"/>
    <path d="M150 67 C 175 67, 170 95, 196 95" fill="none" stroke="#F26B3A" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M190 90l7 5-7 5" fill="none" stroke="#F26B3A" stroke-width="2.5" stroke-linecap="round"/></svg>`,
  focus: `<svg viewBox="0 0 340 200" class="onboard-art" aria-hidden="true">
    <rect x="0" y="0" width="340" height="200" rx="22" fill="#15130F"/>
    <circle cx="170" cy="100" r="70" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="9"/>
    <circle cx="170" cy="100" r="70" fill="none" stroke="#F26B3A" stroke-width="9" stroke-linecap="round" stroke-dasharray="440" stroke-dashoffset="130" transform="rotate(-90 170 100)"/>
    <text x="170" y="110" text-anchor="middle" font-family="ui-monospace,monospace" font-size="30" font-weight="700" fill="#F7F1E8">24:13</text></svg>`,
};

const slides = [
  { art: 'timeline', title: 'See your whole day at once', text: 'Every plan is a coloured block on a timeline. Drag one to move it, drag its bottom edge to make it longer, and tap the circle when it is done.' },
  { art: 'inbox', title: 'Not sure when? Drop it in the inbox', text: 'Jot tasks down without a time. Drag them onto the day when you are ready. Anything you do not finish moves back to the inbox the next day.' },
  { art: 'focus', title: 'A timer for every block', text: 'Start focus on the block you are in and Dayline counts down to its end. Turn on reminders to hear before each block starts.' },
];

export function showOnboarding({ onDone } = {}) {
  let i = 0;
  const el = document.createElement('div');
  el.className = 'onboard';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Welcome to Dayline');
  document.body.append(el);

  const finish = () => {
    update((st) => { st.settings.onboarded = true; });
    el.remove();
    onDone?.();
  };

  const render = () => {
    const last = i === slides.length;
    if (last) {
      el.innerHTML = `
        <div class="ob-slide">
          <img src="icons/icon.svg" alt="" width="84" height="84" style="margin-bottom:22px">
          <h2>How do you want to start?</h2>
          <p>You can change everything later. Templates live under the stacked squares at the top.</p>
          <div class="actions" style="flex-direction:column;align-items:stretch;width:min(340px,100%)">
            <button class="btn primary" data-start="study">Lay out a study day for today</button>
            <button class="btn" data-start="deep">Lay out a deep work day</button>
            <button class="btn" data-start="blank">Start with a blank day</button>
            ${'Notification' in window && Notification.permission === 'default' ? '<button class="btn ghost" data-start="notify">Turn on reminders first</button>' : ''}
          </div>
        </div>`;
      return;
    }
    const s = slides[i];
    el.innerHTML = `
      <button class="btn ghost skip" data-skip>Skip</button>
      <div class="ob-slide">
        ${art[s.art]}
        <h2>${s.title}</h2>
        <p>${s.text}</p>
      </div>
      <div class="dots">${slides.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('')}<i class=""></i></div>
      <div class="actions">
        ${i ? '<button class="btn" data-back>Back</button>' : ''}
        <button class="btn primary" data-next autofocus>Next</button>
      </div>`;
    el.querySelector('[data-next]')?.focus();
  };

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.matches('[data-next]')) { i++; render(); }
    else if (b.matches('[data-back]')) { i--; render(); }
    else if (b.matches('[data-skip]')) { i = slides.length; render(); }
    else if (b.dataset.start === 'notify') {
      const ok = await requestNotifications();
      update((st) => { st.settings.notifications = ok; });
      toast(ok ? 'Reminders are on' : 'Reminders are off. You can turn them on in Settings.');
      b.remove();
    } else if (b.dataset.start) {
      const name = { study: 'Study day', deep: 'Deep work day' }[b.dataset.start];
      if (name) {
        const tpl = STARTER_TEMPLATES.find((t) => t.name === name);
        update((st) => applyTemplate(st, tpl, todayKey()), 'Apply template');
      }
      finish();
    }
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' && i < slides.length) { i++; render(); }
    if (e.key === 'ArrowLeft' && i > 0) { i--; render(); }
  });
  render();
}
