<div align="center">

<img src="icons/icon.svg" width="88" alt="Dayline icon">

# Dayline

**Plan your day as a visual timeline, with a timer for every block.**

Free, works offline, installs to your home screen, and needs no account.

[**Open Dayline →**](https://avishjain1.github.io/day-planner/)

<img src="docs/screenshots/day-light.png" width="720" alt="Dayline day view with coloured blocks on a timeline">

</div>

## Why

Paid planners lock the useful parts (repeating blocks, templates, calendar import, stats) behind a subscription. Dayline does all of it for free, keeps your data on your own device, and runs without a server.

## Features

**Plan**
- Your day as a vertical timeline of coloured blocks, each with an icon, start time and length
- Drag a block to move it, drag its bottom edge to resize it, tap the circle to tick it off
- Tap an empty spot on the timeline to add a block right there
- Overlapping blocks sit side by side, so nothing hides
- Subtasks and notes inside every block

**Inbox**
- Jot tasks down without a time (type `Email coach 15m` and the length is picked up)
- Drag them onto the timeline when you're ready, or send one to the next free slot in one tap
- Drag a block onto the inbox to unschedule it
- Unfinished blocks move to the inbox the next day (or stay at the same time, or stay put: your choice)

**Repeat and reuse**
- Repeating blocks: every day, weekdays, or chosen days of the week, with an optional end date
- Moving or deleting one day of a repeating block leaves the rest of the series alone
- Day templates: save a day you like and lay it down again in one tap
- Three starter templates: Study day, Deep work day and Easy weekend

**Stay on track**
- A live "now" line, and a card that counts down the current block and shows what's next
- A full-screen focus timer that counts down to the end of the block, with subtasks to tick as you go
- Free focus sessions in 25/5 or 50/10 intervals when you're not in a block
- Reminders before a block starts and when it ends
- The screen stays awake while the focus timer runs

**See it**
- Day, week and month views
- Stats: planned against done for 7, 14 or 30 days, focus time, streaks, and where your time went

**Your data**
- Everything is stored on your device; nothing is sent anywhere
- Back up and restore everything as one file
- Export to `.ics` for Google Calendar, Apple Calendar or Outlook, and import `.ics` files (repeats included)
- Undo and redo for every change

**Feels like an app**
- Installable (PWA) and fully offline after the first visit
- Light and dark themes that follow your system, or pick one
- Phone-first layout with a bottom tab bar; a side inbox on wide screens
- Keyboard shortcuts on desktop (press `?` to see them)

## Screenshots

<!-- SCREENSHOTS -->

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `N` | New block |
| `I` | Add to the inbox |
| `T` | Go to today |
| `←` `→` | Previous or next day, week or month |
| `D` `W` `M` | Day, week or month view |
| `F` | Focus timer |
| `Ctrl Z` / `Ctrl Shift Z` | Undo / redo |
| `Enter`, `Space`, `↑` `↓` | Open, tick, or move a selected block by 15 minutes |

## How it's built

Plain HTML, CSS and JavaScript modules. No framework, no build step and no dependencies, so the whole app is a few small files that GitHub Pages serves as they are.

```
index.html            app shell and icon sprite
css/app.css           all styles, light and dark themes
js/model.js           blocks, repeats, rollover, templates, stats (pure logic, tested)
js/ics.js             calendar file import and export (tested)
js/util.js            dates, times and timeline layout (tested)
js/store.js           saving to localStorage, undo and redo
js/dayview.js         the timeline: drag, resize, now line, inbox dragging
js/views.js           week, month, inbox, stats, templates, settings
js/editor.js          the block editor
js/focus.js           the focus timer
js/notify.js          reminders
js/onboarding.js      the welcome tour
sw.js                 offline cache
tests/                Node tests for the logic
```

A few decisions worth noting:

- **Repeating blocks are stored once.** Each day's copy is worked out when it's shown, and a day that's moved or deleted is recorded as an exception. Moving one day "detaches" it into its own block.
- **Times are minutes from midnight** in local time, which keeps drag maths, overlap layout and calendar export simple.
- **Undo works on snapshots.** Every change saves a copy of the previous state, so undo covers everything without per-action code.

## Run it locally

```bash
git clone https://github.com/AvishJain1/day-planner.git
cd day-planner
python3 -m http.server 8080   # then open http://localhost:8080
npm test                      # runs the logic tests (Node 20+)
```

## Limits

- Reminders fire while Dayline is open or installed and running in the background. There is no server, so a fully closed app can't send them.
- Your data lives in this browser on this device. Use **Settings → Back up** to move it to another device.
