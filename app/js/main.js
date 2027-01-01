// Starts the app, draws the screen, and saves after every change.
import { actions, inputs } from './actions.js';
import { loadExercises } from './exercises.js';
import { daysBetween, findEntry, findProgram, findWorkout, today } from './model.js';
import { state } from './state.js';
import * as store from './store.js';
import { doneList, page, pickerList } from './views.js';

const app = document.getElementById('app');
const $ = (selector) => app.querySelector(selector);

/* ---- Drawing: rebuild the HTML, then put scroll positions and focus back ---- */

const scrolls = {};
let drawn = null;
const KEEP = ['.sheet', '.list', '.sheet .chips', '#view > .chips'];

function selectorOf(el) {
  if (!el || !app.contains(el)) return null;
  if (el.id) return `#${el.id}`;
  if (!el.dataset.a) return null;
  return Object.entries(el.dataset)
    .map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`)
    .join('');
}

function draw() {
  const lookup = { program: findProgram, workout: findWorkout, log: findEntry }[state.view];
  if (lookup && !lookup(state.db, state.id)) {
    Object.assign(state, {
      view: state.view === 'log' ? 'calendar' : 'programs',
      id: null,
      sheet: null,
    });
  }
  if (drawn) scrolls[drawn.key] = $('#view').scrollTop;
  const sheet = state.sheet?.type;
  const kept =
    drawn?.sheet === sheet ? KEEP.map((q) => [q, $(q)?.scrollTop, $(q)?.scrollLeft]) : [];
  const infoTop = drawn?.info === state.info ? $('.pg .scr')?.scrollTop : 0;
  const focus = selectorOf(document.activeElement);

  app.innerHTML = page();

  const key = `${state.view}:${state.id}`;
  $('#view').scrollTop = scrolls[key] || 0;
  for (const [q, top, left] of kept) {
    const el = $(q);
    if (el) Object.assign(el, { scrollTop: top, scrollLeft: left });
  }
  if (infoTop) $('.pg .scr').scrollTop = infoTop;
  const panel = $(state.info ? '.pg' : '.sheet');
  const target = focus && (panel || app).querySelector(focus);
  if (target) target.focus({ preventScroll: true });
  else if (panel) {
    panel.tabIndex = -1;
    panel.style.outline = 'none';
    panel.focus({ preventScroll: true });
  }
  drawn = { key, sheet, info: state.info };
  tickRest();
}

/* ---- Saving ---- */

async function save() {
  try {
    await store.save(state.db);
  } catch (error) {
    console.error(error);
    showToast({ text: 'Your last change could not be saved. Make a backup, then reopen the app.' });
  }
}

// Where the person was, so that iOS closing the app mid-workout loses nothing.
function savePlace() {
  const { view, id, restEnds, lastBackup } = state;
  try {
    localStorage.setItem(
      'gym-log',
      JSON.stringify({ view, id, restEnds, lastBackup, at: Date.now() }),
    );
  } catch {
    // Only a convenience: the log itself is in IndexedDB.
  }
}
function restorePlace() {
  try {
    const { view, id, restEnds, lastBackup, at } =
      JSON.parse(localStorage.getItem('gym-log')) || {};
    state.lastBackup = lastBackup || null;
    const unfinished = view === 'log' && findEntry(state.db, id)?.done === false;
    if (unfinished && Date.now() - at < 6 * 3600e3) Object.assign(state, { view, id, restEnds });
  } catch {
    // Start at the calendar.
  }
}

/* ---- Messages and the rest timer ---- */

let toastTimer;
function expireToast() {
  clearTimeout(toastTimer);
  if (!state.toast || state.toast.update) return;
  toastTimer = setTimeout(() => {
    state.toast = null;
    $('.toast')?.remove();
  }, 7000);
}
function showToast(toast) {
  state.toast = toast;
  draw();
  expireToast();
}

function tickRest() {
  if (!state.restEnds) return;
  const left = Math.ceil((state.restEnds - Date.now()) / 1000);
  if (left <= 0) {
    state.restEnds = null;
    $('.rest')?.remove();
    savePlace();
  } else if ($('#rest')) {
    $('#rest').textContent = `Rest ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  }
}
setInterval(tickRest, 500);

// Keep the screen on while logging, where the phone allows it.
let wakeLock = null;
async function updateWakeLock() {
  const wanted = state.view === 'log' && findEntry(state.db, state.id)?.done === false;
  try {
    if (wanted && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock?.request('screen');
      wakeLock?.addEventListener('release', () => (wakeLock = null));
    } else if (!wanted && wakeLock) await wakeLock.release();
  } catch {
    wakeLock = null;
  }
}

/* ---- Events ---- */

async function run(action, data = {}) {
  if (action === 'update-app') return updateApp();
  const before = state.toast;
  try {
    await actions[action](data);
  } catch (error) {
    console.error(error);
    state.toast = { text: 'Something went wrong. Please try again.' };
  }
  if (state.toast === before && !before?.update) state.toast = null;
  draw();
  expireToast();
  savePlace();
  updateWakeLock();
  await save();
}

app.addEventListener('click', (event) => {
  if (event.target.classList.contains('shade')) return run('close');
  const button = event.target.closest('[data-a]');
  if (button) run(button.dataset.a, { ...button.dataset });
});

app.addEventListener('input', async (event) => {
  const el = event.target;
  const handler = inputs[el.dataset.in];
  if (!handler) return;
  const redraw = await handler(el);
  if (redraw === 'page') {
    draw();
    expireToast();
  } else if (redraw === 'list') {
    const picker = $('#picker-list');
    (picker || $('#done-list')).innerHTML = picker ? pickerList() : doneList();
    if (picker) picker.scrollTop = 0;
    return;
  }
  await save();
});

// Tapping a number selects it, ready to type over.
app.addEventListener('focusin', (event) => {
  if (event.target.inputMode === 'decimal') event.target.select();
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (state.info) run('close-info');
  else if (state.sheet) run('close');
});

let openedOn = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return savePlace();
  updateWakeLock();
  // Left open overnight: move on to the new day.
  if (daysBetween(openedOn, today())) {
    if (state.day === openedOn) Object.assign(state, { day: today(), month: today().slice(0, 7) });
    openedOn = today();
    if (state.view === 'calendar' && !state.sheet) draw();
  }
});

/* ---- Updates ---- */

let registration;
let updating = false;
function updateApp() {
  updating = true;
  registration.waiting?.postMessage('update');
}
async function watchForUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const offer = () =>
    registration.waiting &&
    navigator.serviceWorker.controller &&
    showToast({ text: 'A new version is ready.', update: true });
  navigator.serviceWorker.addEventListener('controllerchange', () => updating && location.reload());
  registration = await navigator.serviceWorker.register('sw.js');
  offer();
  registration.addEventListener('updatefound', () => {
    registration.installing?.addEventListener('statechange', offer);
  });
}

/* ---- Start ---- */

try {
  [state.db] = await Promise.all([store.open(), loadExercises()]);
  restorePlace();
  state.installTip = /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
  draw();
  updateWakeLock();
  navigator.storage?.persist?.().catch(() => {});
  watchForUpdates().catch(console.error);
} catch (error) {
  console.error(error);
  app.innerHTML =
    '<div class="top"><h1>Gym log could not open</h1></div><div class="scr"><p>Close it and open it again. If you are in a private window, use a normal one.</p></div>';
}
