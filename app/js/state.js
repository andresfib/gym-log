// What is on screen right now. `state.db` is the log itself (see model.js).
import { emptyDb, findEntry, findWorkout, today } from './model.js';

export const state = {
  db: emptyDb(),
  view: 'calendar', // calendar | programs | program | workout | log | exercises
  id: null, // the program, workout or entry that the view shows
  day: today(),
  month: today().slice(0, 7),
  sheet: null, // { type, ... } for the panel that slides over the view
  info: null, // name of the exercise whose page is open
  toast: null, // { text, undo?, action?, label? }
  restEnds: null,
  search: '',
  group: 'All',
  sortByName: false,
  installTip: false,
  lastBackup: null,
};

/** The set, item and numbers that the number sheet is editing. */
export function target() {
  const { s, j, r } = state.sheet;
  const logging = state.view === 'log';
  const set = (logging ? findEntry : findWorkout)(state.db, state.id).sets[s];
  const item = set.items[j];
  return { set, item, j, round: r, cell: r === undefined ? item : set.rounds[r][j] };
}
