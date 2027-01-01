// What each button and field does. Every handler changes `state`; main.js then saves and redraws.
import { shareBackup, readPhoto } from './files.js';
import { exercise } from './exercises.js';
import * as m from './model.js';
import { state, target } from './state.js';
import * as store from './store.js';

const workout = () => m.findWorkout(state.db, state.id);
const program = () => m.findProgram(state.db, state.id);
const entry = () => m.findEntry(state.db, state.id);
const open = (view, id = null) => Object.assign(state, { view, id, sheet: null, info: null });
const say = (text, extra = {}) => (state.toast = { text, ...extra });
const showDay = (date) => Object.assign(state, { day: date, month: date.slice(0, 7) });

/** Runs a change that the message lets the person undo. */
function undoable(text, change) {
  const undo = m.clone(state.db);
  change();
  say(text, { undo });
}
const move = (list, from, by) => list.splice(from + by, 0, ...list.splice(from, 1));

/** Every number that a change of measure applies to: the plan, or all rounds being logged. */
const column = () => {
  const { set, item, j, round } = target();
  return round === undefined ? [item] : set.rounds.map((r) => r[j]);
};
function setNumber(key, value) {
  const { set, cell, j, round } = target();
  const n = Math.min(99999, Math.max(key === 'n' ? 1 : 0, Math.round(value * 100) / 100));
  cell[key] = n;
  if (key === 'kg' && round !== undefined)
    for (const row of set.rounds.slice(round + 1)) if (!row[j].ok) row[j].kg = n;
}

export const actions = {
  /* Moving around */
  go: ({ v }) => open(v),
  program: ({ v }) => open('program', v),
  workout: ({ v }) => open('workout', v),
  open: ({ v }) => open('log', v),
  day: ({ v }) => showDay(v),
  now: () => showDay(m.today()),
  month({ v }) {
    const [y, mo] = state.month.split('-').map(Number);
    const month = m.isoDate(new Date(y, mo - 1 + Number(v), 1)).slice(0, 7);
    showDay(month === m.today().slice(0, 7) ? m.today() : `${month}-01`);
  },
  'show-day'({ v }) {
    open('calendar');
    showDay(v);
  },
  sheet: ({ v, s }) => (state.sheet = { type: v, s: Number(s) }),
  close: () => (state.sheet = null),
  info: ({ v }) => (state.info = v),
  'close-info': () => (state.info = null),
  'hide-tip': () => (state.installTip = false),
  sort: () => (state.sortByName = !state.sortByName),
  group: ({ v }) => (state.group = v),

  /* Programs */
  'new-program'() {
    const p = { id: m.uid(), name: '', workouts: [] };
    state.db.programs.push(p);
    if (!m.currentProgram(state.db)) state.db.current = p.id;
    open('program', p.id);
  },
  'make-current': () => (state.db.current = state.id),
  'copy-program'() {
    const copy = m.clone(program());
    copy.id = m.uid();
    copy.name = `${copy.name || 'Program'} copy`;
    for (const w of copy.workouts) w.id = m.uid();
    state.db.programs.push(copy);
    open('program', copy.id);
    say('Program duplicated');
  },
  'remove-program'() {
    undoable('Program deleted', () => {
      state.db.programs = state.db.programs.filter((p) => p.id !== state.id);
      if (!m.currentProgram(state.db)) state.db.current = state.db.programs[0]?.id ?? null;
      open('programs');
    });
  },

  /* Workouts in a program */
  'new-workout'() {
    const { workouts } = program();
    const unused = [0, 1, 2, 3].find((c) => !workouts.some((w) => w.color === c));
    const w = { id: m.uid(), name: '', color: unused ?? workouts.length % 4, days: [], sets: [] };
    workouts.push(w);
    open('workout', w.id);
  },
  color: ({ v }) => (workout().color = Number(v)),
  weekday({ v }) {
    const w = workout();
    const d = Number(v);
    w.days = w.days.includes(d) ? w.days.filter((x) => x !== d) : [...w.days, d];
  },
  'move-workout'({ v }) {
    const { workouts } = m.programOf(state.db, state.id);
    const from = workouts.findIndex((w) => w.id === state.id);
    move(workouts, from, Number(v));
    state.sheet = null;
    say(`Now workout ${from + Number(v) + 1} of ${workouts.length}`);
  },
  'copy-workout'() {
    const copy = { ...m.clone(workout()), id: m.uid(), days: [] };
    copy.name = `${copy.name || 'Workout'} copy`;
    m.programOf(state.db, state.id).workouts.push(copy);
    open('workout', copy.id);
    say('Workout duplicated');
  },
  'remove-workout'() {
    undoable('Workout deleted', () => {
      const p = m.programOf(state.db, state.id);
      p.workouts = p.workouts.filter((w) => w.id !== state.id);
      open('program', p.id);
    });
  },

  /* Sets */
  step({ s, k, v }) {
    const set = workout().sets[s];
    set[k] = Math.min(k === 'rest' ? 3600 : 99, Math.max(k === 'rest' ? 0 : 1, set[k] + Number(v)));
  },
  'move-set'({ v }) {
    move(workout().sets, state.sheet.s, Number(v));
    state.sheet = null;
  },
  'copy-set'() {
    const { sets } = workout();
    sets.splice(state.sheet.s + 1, 0, { ...m.clone(sets[state.sheet.s]), id: m.uid() });
    state.sheet = null;
  },
  'remove-set'() {
    undoable('Set removed', () => workout().sets.splice(state.sheet.s, 1));
    state.sheet = null;
  },
  'remove-exercise'() {
    const { s, j } = state.sheet;
    const { sets } = workout();
    undoable(`${sets[s].items[j].ex} removed`, () => {
      sets[s].items.splice(j, 1);
      if (!sets[s].items.length) sets.splice(s, 1);
    });
    state.sheet = null;
  },

  /* Numbers */
  numbers: ({ s, j, r, k }) =>
    (state.sheet = {
      type: 'numbers',
      s: Number(s),
      j: Number(j),
      r: r === undefined ? undefined : Number(r),
      focus: k,
    }),
  bump: ({ k, v }) => setNumber(k, target().cell[k] + Number(v)),
  measure({ v }) {
    const { item } = target();
    if (item.by === v) return;
    item.by = v;
    for (const c of column()) c.n = v === 'time' ? 30 : 10;
  },
  'uses-weight'() {
    const kg = target().cell.kg === null ? 10 : null;
    for (const c of column()) c.kg = kg;
  },

  /* Choosing exercises */
  picker: ({ s }) =>
    (state.sheet = {
      type: 'picker',
      s: Number(s),
      query: '',
      group: 'All',
      equipment: '',
      chosen: [],
    }),
  'picker-group': ({ v }) => (state.sheet.group = v),
  choose({ v }) {
    const { sheet } = state;
    const off = sheet.chosen.includes(v);
    sheet.chosen = off ? sheet.chosen.filter((n) => n !== v) : [...sheet.chosen, v.slice(0, 200)];
  },
  'choose-info'() {
    actions.choose({ v: state.info });
    state.info = null;
  },
  'add-exercises'({ v }) {
    const { s, chosen } = state.sheet;
    const items = chosen.map((ex) => {
      const { kind } = exercise(ex);
      const timed = kind === 'time' || kind === 'weight-time';
      return {
        ex,
        by: timed ? 'time' : 'reps',
        n: timed ? 30 : 10,
        kg: kind.startsWith('weight') ? 20 : null,
      };
    });
    const groups = v === 'apart' ? items.map((i) => [i]) : [items];
    const sets = groups.map((g) => ({ id: m.uid(), rounds: 3, rest: 90, items: g }));
    if (state.view === 'log') {
      entry().sets.push(...m.startSets(state.db, sets, entry().date));
    } else if (s >= 0) {
      workout().sets[s].items.push(...items);
    } else {
      workout().sets.push(...sets);
    }
    state.sheet = null;
    say(items.length === 1 ? `${items[0].ex} added` : `${items.length} exercises added`);
  },

  /* Logging */
  'choose-workout': () => (state.sheet = { type: 'chooseWorkout' }),
  start({ v }) {
    const date = state.view === 'calendar' ? state.day : m.today();
    // Starting the same workout twice on a day continues the one in progress.
    const running = state.db.log.find(
      (e) => !e.done && e.date === date && e.workoutId === (v || null),
    );
    const e = running || m.startEntry(state.db, v ? m.findWorkout(state.db, v) : null, date);
    if (!running) state.db.log.push(e);
    open('log', e.id);
  },
  tick({ s, r, j }) {
    const e = entry();
    const row = e.sets[s].rounds[r];
    row[j].ok = !row[j].ok;
    if (row[j].ok && !e.done && e.sets[s].rest && row.every((c) => c.ok))
      state.restEnds = Date.now() + e.sets[s].rest * 1000;
  },
  'add-round'({ s }) {
    const { rounds } = entry().sets[s];
    rounds.push(rounds.at(-1).map((c) => ({ ...c, ok: false })));
  },
  'drop-round': ({ s }) => void entry().sets[s].rounds.pop(),
  'longer-rest': () => (state.restEnds += 15000),
  'skip-rest': () => (state.restEnds = null),
  finish() {
    const e = entry();
    if (!m.cellsOf(e).some((c) => c.ok)) return say('Tick at least one round first');
    const wasDone = e.done;
    if (wasDone) say(`${e.name} saved`);
    else undoable(`${e.name} saved`, () => (e.done = true));
    state.restEnds = null;
    open('calendar');
    showDay(e.date);
  },
  'remove-entry'() {
    undoable('Workout deleted', () => {
      state.db.log = state.db.log.filter((e) => e.id !== state.id);
    });
    state.restEnds = null;
    open('calendar');
  },
  'remove-photo': () => undoable('Photo removed', () => delete state.db.photos[state.info]),

  /* Backup */
  backup: () => (state.sheet = { type: 'backup' }),
  async 'save-backup'() {
    const saved = await shareBackup(m.makeBackup(store.records()), `gym-log-${m.today()}.json`);
    if (!saved) return;
    state.lastBackup = m.today();
    state.sheet = null;
    say('Backup file saved');
  },
  async 'merge-backup'() {
    const undo = m.clone(state.db);
    state.db = await store.merge(state.sheet.backup.records);
    open('calendar');
    say('Backup restored', { undo });
  },
  'replace-log'() {
    const { records } = state.sheet.backup;
    undoable('Log replaced', () => (state.db = m.fromRecords(records)));
    open('calendar');
  },

  undo() {
    state.db = state.toast.undo;
    state.toast = null;
  },
};

/** Fields. Return 'list' to redraw only a list, or 'page' to redraw everything. */
export const inputs = {
  'program-name': (el) => void (program().name = el.value),
  'workout-name': (el) => void (workout().name = el.value),
  note: (el) => void (entry().note = el.value),
  n: (el) => void typed('n', el.value),
  kg: (el) => void typed('kg', el.value),
  'done-search'(el) {
    state.search = el.value;
    return 'list';
  },
  'picker-search'(el) {
    state.sheet.query = el.value;
    return 'list';
  },
  'picker-equipment'(el) {
    state.sheet.equipment = el.value;
    return 'list';
  },
  async photo(el) {
    const name = state.info;
    if (!el.files[0]) return;
    try {
      state.db.photos[name] = await readPhoto(el.files[0]);
    } catch {
      say('That photo could not be opened');
    }
    return 'page';
  },
  async restore(el) {
    if (!el.files[0]) return;
    try {
      state.sheet = { type: 'restore', backup: m.readBackup(await el.files[0].text()) };
    } catch (error) {
      say(error.message);
    }
    return 'page';
  },
};
function typed(key, text) {
  const n = parseFloat(text.replace(',', '.'));
  if (Number.isFinite(n)) setNumber(key, n);
}
