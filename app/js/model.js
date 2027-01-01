// Pure functions over the log. Nothing here touches the DOM or storage.
//
// db = { current, programs: [Program], log: [Entry], photos: { [exercise]: dataUrl } }
// Program = { id, name, workouts: [{ id, name, color, days: [0-6], sets: [Set] }] }
// Set     = { id, rounds, rest, items: [{ ex, by: 'reps' | 'time', n, kg | null }] }
// Entry   = { id, date, created, workoutId, name, color, note, done,
//             sets: [{ rest, items: [{ ex, by }], rounds: [[{ n, kg, ok }]] }] }

export const emptyDb = () => ({ current: null, programs: [], log: [], photos: {} });
export const clone = (value) => JSON.parse(JSON.stringify(value));
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join('');

/* Dates are local 'YYYY-MM-DD' strings, so a workout never moves with the time zone. */
const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => isoDate(new Date());
export const daysBetween = (from, to) => Math.round((toDate(to) - toDate(from)) / 864e5);

/* Lookups */
export const allWorkouts = (db) => db.programs.flatMap((p) => p.workouts);
export const findWorkout = (db, id) => allWorkouts(db).find((w) => w.id === id);
export const findProgram = (db, id) => db.programs.find((p) => p.id === id);
export const programOf = (db, workoutId) =>
  db.programs.find((p) => p.workouts.some((w) => w.id === workoutId));
export const findEntry = (db, id) => db.log.find((e) => e.id === id);
export const currentProgram = (db) => findProgram(db, db.current);
export const cellsOf = (entry) => entry.sets.flatMap((s) => s.rounds.flat());
export const exercisesOf = (workout) => workout.sets.flatMap((s) => s.items.map((i) => i.ex));

/** Workouts of the current program planned on this date. */
export const dueOn = (db, date) =>
  (currentProgram(db)?.workouts || []).filter(
    (w) => w.sets.length && w.days.includes(toDate(date).getDay()),
  );

/** With no weekdays in the current program, the workout after the last one logged. */
export function nextUp(db) {
  const ready = (currentProgram(db)?.workouts || []).filter((w) => w.sets.length);
  if (!ready.length || ready.some((w) => w.days.length)) return null;
  const latest = newestFirst(db.log.filter((e) => ready.some((w) => w.id === e.workoutId)))[0];
  return ready[(ready.findIndex((w) => w.id === latest?.workoutId) + 1) % ready.length];
}

const newestFirst = (entries) =>
  entries
    .map((e, i) => [e, i])
    .sort(([a, i], [b, j]) => b.date.localeCompare(a.date) || j - i)
    .map(([e]) => e);

/** What was done the last time: the ticked rounds of the latest finished workout with it. */
export function lastTime(db, ex, upTo, skipId) {
  const entries = db.log.filter((e) => e.done && e.id !== skipId && e.date <= upTo);
  for (const entry of newestFirst(entries))
    for (const set of entry.sets) {
      const j = set.items.findIndex((i) => i.ex === ex);
      const done = j < 0 ? [] : set.rounds.map((r) => r[j]).filter((c) => c.ok);
      if (done.length) return done;
    }
  return null;
}

/** Sets to fill in: reps from the workout, weight from last time. */
export const startSets = (db, sets, date) =>
  sets.map((set) => {
    const before = set.items.map((i) => lastTime(db, i.ex, date));
    return {
      rest: set.rest,
      items: set.items.map(({ ex, by }) => ({ ex, by })),
      rounds: Array.from({ length: set.rounds }, (_, r) =>
        set.items.map((item, j) => {
          const last = before[j] && (before[j][r] || before[j].at(-1));
          return { n: item.n, kg: item.kg === null ? null : (last?.kg ?? item.kg), ok: false };
        }),
      ),
    };
  });

export const startEntry = (db, workout, date) => ({
  id: uid(),
  date,
  created: Date.now(),
  workoutId: workout?.id ?? null,
  name: workout ? workout.name || 'Workout' : 'Free workout',
  color: workout?.color ?? 3,
  note: '',
  done: false,
  sets: workout ? startSets(db, workout.sets, date) : [],
});

/** Every exercise done, with its heaviest weight, most reps, longest time and history. */
export function personalBests(db) {
  const all = new Map();
  for (const entry of newestFirst(db.log))
    for (const set of entry.sets)
      set.items.forEach(({ ex, by }, j) => {
        const done = set.rounds.map((r) => r[j]).filter((c) => c.ok);
        if (!done.length) return;
        if (!all.has(ex))
          all.set(ex, { ex, date: entry.date, weight: null, reps: null, time: null, history: [] });
        const best = all.get(ex);
        best.history.push({ date: entry.date, by, cells: done });
        for (const c of done) {
          if (by === 'time') {
            if (beats(c, best.time, 'n', 'kg')) best.time = c;
          } else {
            if (c.kg !== null && beats(c, best.weight, 'kg', 'n')) best.weight = c;
            if (beats(c, best.reps, 'n', 'kg')) best.reps = c;
          }
        }
      });
  return [...all.values()];
}
const beats = (a, b, first, second) =>
  !b || a[first] > b[first] || (a[first] === b[first] && (a[second] ?? 0) > (b[second] ?? 0));

/* ---- Records: how the log is stored, backed up and merged ----
 * Each program, entry, photo and the settings is one record with the time it last changed.
 * Deleting leaves a { deleted: true } record. That lets two copies of a log be merged record by
 * record, newest wins, which is what restoring a backup does today and what sync would need. */

const num = (v, min, max, fallback) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const arr = (v) => (Array.isArray(v) ? v : []);
const validId = (v) => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);
const safeId = (v) => (validId(v) ? v : uid());
const weight = (v) => (v === null || v === undefined ? null : num(v, 0, 2000, 0));
const color = (v) => Math.round(num(v, 0, 3, 0));
const isItem = (i) => i && typeof i.ex === 'string' && i.ex.trim();
const by = (v) => (v === 'time' ? 'time' : 'reps');
const validDate = (v) =>
  typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && isoDate(toDate(v)) === v;

const clean = {
  program: (r) => ({
    position: num(r.position, 0, 1e6, 0),
    name: str(r.name),
    workouts: arr(r.workouts).map((w) => ({
      id: safeId(w?.id),
      name: str(w?.name),
      color: color(w?.color),
      days: arr(w?.days).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
      sets: arr(w?.sets)
        .map((s) => ({
          id: safeId(s?.id),
          rounds: Math.round(num(s?.rounds, 1, 99, 3)),
          rest: num(s?.rest, 0, 3600, 90),
          items: arr(s?.items)
            .filter(isItem)
            .map((i) => ({
              ex: str(i.ex),
              by: by(i.by),
              n: num(i.n, 1, 1e5, 10),
              kg: weight(i.kg),
            })),
        }))
        .filter((s) => s.items.length),
    })),
  }),
  entry: (r) =>
    validDate(r.date) && {
      date: r.date,
      created: num(r.created, 0, 1e14, 0),
      workoutId: validId(r.workoutId) ? r.workoutId : null,
      name: str(r.name),
      color: color(r.color),
      note: str(r.note, 5000),
      done: r.done === true,
      sets: arr(r.sets)
        .filter((s) => arr(s?.items).length && s.items.every(isItem))
        .map((s) => ({
          rest: num(s.rest, 0, 3600, 90),
          items: s.items.map((i) => ({ ex: str(i.ex), by: by(i.by) })),
          rounds: arr(s.rounds)
            .filter((row) => Array.isArray(row) && row.length === s.items.length)
            .map((row) =>
              row.map((c) => ({ n: num(c?.n, 1, 1e5, 1), kg: weight(c?.kg), ok: c?.ok === true })),
            ),
        })),
    },
  photo: (r) =>
    isItem(r) &&
    typeof r.data === 'string' &&
    /^data:image\/jpeg;base64,[\w+/=]+$/.test(r.data) && { ex: str(r.ex), data: r.data },
  settings: (r) => ({ current: validId(r.current) ? r.current : null }),
};

/** A record with only known, well-formed fields, or null. Backup files are untrusted input. */
export function cleanRecord(r) {
  if (!r || typeof r !== 'object' || !Object.hasOwn(clean, r.kind)) return null;
  if (typeof r.id !== 'string' || !r.id || r.id.length > 300) return null;
  if (['program', 'entry'].includes(r.kind) && !validId(r.id)) return null;
  const head = { id: r.id, kind: r.kind, updated: num(r.updated, 0, 1e14, 0) };
  if (r.deleted === true) return { ...head, deleted: true };
  const body = clean[r.kind](r);
  return body ? { ...head, ...body } : null;
}

export function toRecords(db) {
  return [
    ...(db.current ? [{ id: 'settings', kind: 'settings', current: db.current }] : []),
    ...db.programs.map((p, position) => ({ ...p, kind: 'program', position })),
    ...db.log.map((e) => ({ ...e, kind: 'entry' })),
    ...Object.entries(db.photos).map(([ex, data]) => ({
      id: `photo:${ex}`,
      kind: 'photo',
      ex,
      data,
    })),
  ].map((r) => cleanRecord({ ...r, updated: 0 }));
}

export function fromRecords(records) {
  const db = emptyDb();
  const live = records.filter((r) => !r.deleted);
  const strip = ({ kind, updated, position, ...rest }) => clone(rest);
  db.programs = live
    .filter((r) => r.kind === 'program')
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .map(strip);
  db.log = live
    .filter((r) => r.kind === 'entry')
    .sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created)
    .map(strip);
  for (const r of live) if (r.kind === 'photo') db.photos[r.ex] = r.data;
  const current = live.find((r) => r.kind === 'settings')?.current;
  db.current = (findProgram(db, current) || db.programs[0])?.id ?? null;
  return db;
}

const content = (r) => JSON.stringify({ ...r, updated: 0 });

/** Records to write so that `stored` (a Map by id) matches `db`. */
export function changedRecords(stored, db, now = Date.now()) {
  const next = toRecords(db);
  const ids = new Set(next.map((r) => r.id));
  const stamp = (r) => ({ ...r, updated: Math.max(now, (stored.get(r.id)?.updated ?? 0) + 1) });
  const changed = next.filter((r) => !stored.has(r.id) || content(stored.get(r.id)) !== content(r));
  const removed = [...stored.values()].filter((r) => !r.deleted && !ids.has(r.id));
  return [
    ...changed.map(stamp),
    ...removed.map(({ id, kind }) => stamp({ id, kind, deleted: true })),
  ];
}

/** Incoming records that are newer than, or missing from, `stored`. */
export const newerRecords = (stored, incoming) =>
  incoming.filter((r) => r.updated > (stored.get(r.id)?.updated ?? -1));

/* Backup file */
export const FORMAT = 1;
export const makeBackup = (records) =>
  JSON.stringify({ app: 'gym-log', format: FORMAT, exported: new Date().toISOString(), records });

export function readBackup(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This is not a gym log backup file.');
  }
  if (file?.app !== 'gym-log' || !Array.isArray(file.records))
    throw new Error('This is not a gym log backup file.');
  if (!(file.format <= FORMAT))
    throw new Error('This backup is from a newer version of the app. Update the app first.');
  const byId = new Map();
  for (const r of file.records.map(cleanRecord)) if (r) byId.set(r.id, r);
  const records = [...byId.values()];
  if (file.records.length && !records.length) throw new Error('This backup file is damaged.');
  return { records, skipped: file.records.length - records.length };
}
