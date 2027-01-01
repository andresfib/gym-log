import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { GROUPS } from '../app/js/exercises.js';
import * as m from '../app/js/model.js';

const workout = (id, over = {}) => ({
  id,
  name: id,
  color: 0,
  days: [],
  sets: [{ id: 's', rounds: 2, rest: 90, items: [{ ex: 'Squat', by: 'reps', n: 5, kg: 60 }] }],
  ...over,
});
const entry = (id, date, cells, over = {}) => ({
  id,
  date,
  created: 1,
  workoutId: 'a',
  name: 'a',
  color: 0,
  note: '',
  done: true,
  sets: [
    {
      rest: 90,
      items: [{ ex: 'Squat', by: 'reps' }],
      rounds: cells.map(([n, kg, ok = true]) => [{ n, kg, ok }]),
    },
  ],
  ...over,
});
const make = (over = {}) => ({
  ...m.emptyDb(),
  current: 'p',
  programs: [{ id: 'p', name: 'P', workouts: [workout('a'), workout('b')] }],
  ...over,
});
const asMap = (records) => new Map(records.map((r) => [r.id, r]));

test('a new workout takes reps from the program and weight from last time', () => {
  const db = make({
    log: [
      entry('1', '2027-01-01', [
        [4, 70],
        [4, 65],
      ]),
      entry('2', '2027-01-05', [[9, 99]]),
    ],
  });
  const e = m.startEntry(db, db.programs[0].workouts[0], '2027-01-03');
  assert.deepEqual(e.sets[0].rounds.flat(), [
    { n: 5, kg: 70, ok: false },
    { n: 5, kg: 65, ok: false },
  ]);
});

test('last time ignores unfinished workouts and unticked rounds, and prefers the later of one day', () => {
  const log = [
    entry('1', '2027-01-01', [[5, 50]]),
    entry('2', '2027-01-01', [[5, 55]]),
    entry('3', '2027-01-02', [[5, 90, false]]),
    entry('4', '2027-01-03', [[5, 95]], { done: false }),
  ];
  assert.equal(m.lastTime(make({ log }), 'Squat', '2027-01-09')[0].kg, 55);
});

test('next workout follows the last one logged, and only when no weekdays are set', () => {
  assert.equal(m.nextUp(make()).id, 'a');
  const log = [entry('1', '2027-01-01', [[5, 50]])];
  assert.equal(m.nextUp(make({ log })).id, 'b');
  assert.equal(
    m.nextUp(make({ log: [...log, entry('2', '2027-01-02', [[5, 50]], { workoutId: 'b' })] })).id,
    'a',
  );
  const planned = make({
    programs: [{ id: 'p', name: '', workouts: [workout('a', { days: [5] })] }],
  });
  assert.equal(m.nextUp(planned), null);
  assert.equal(m.dueOn(planned, '2027-01-01').length, 1); // a Friday
});

test('personal bests: max weight with its reps, max reps with its weight, ticked rounds only', () => {
  const log = [
    entry('1', '2027-01-01', [
      [10, 50],
      [3, 80],
      [5, 80],
    ]),
    entry('2', '2027-01-04', [
      [10, 55],
      [20, 200, false],
    ]),
  ];
  const [best] = m.personalBests(make({ log }));
  assert.deepEqual([best.weight.kg, best.weight.n], [80, 5]);
  assert.deepEqual([best.reps.n, best.reps.kg], [10, 55]);
  assert.equal(best.date, '2027-01-04');
  assert.equal(best.history.length, 2);
});

test('the log survives storage unchanged, and an unchanged log writes nothing', () => {
  const db = make({
    log: [entry('1', '2027-01-01', [[5, null]])],
    photos: { Squat: 'data:image/jpeg;base64,AAAA' },
  });
  const records = m.changedRecords(new Map(), db, 1);
  assert.deepEqual(m.fromRecords(records), db);
  assert.deepEqual(m.changedRecords(asMap(records), db, 2), []);
});

test('deleting leaves a marker, and undoing brings the record back as newer', () => {
  const db = make({ log: [entry('1', '2027-01-01', [[5, 50]])] });
  const stored = asMap(m.changedRecords(new Map(), db, 10));
  const gone = m.changedRecords(stored, { ...db, log: [] }, 5); // the clock went back
  assert.deepEqual(gone, [{ id: '1', kind: 'entry', updated: 11, deleted: true }]);
  stored.set('1', gone[0]);
  assert.equal(m.changedRecords(stored, db, 20)[0].updated, 20);
});

test('merging keeps the newest version of each record', () => {
  const stored = asMap([
    { id: 'x', updated: 5 },
    { id: 'y', updated: 5 },
  ]);
  const incoming = [
    { id: 'x', updated: 4 },
    { id: 'y', updated: 6 },
    { id: 'z', updated: 1 },
  ];
  assert.deepEqual(
    m.newerRecords(stored, incoming).map((r) => r.id),
    ['y', 'z'],
  );
});

test('a backup reads back, and bad files are refused or cleaned', () => {
  const records = m.changedRecords(
    new Map(),
    make({ log: [entry('1', '2027-01-01', [[5, 50]])] }),
    1,
  );
  assert.deepEqual(m.readBackup(m.makeBackup(records)), { records, skipped: 0 });
  assert.throws(() => m.readBackup('hello'), /not a gym log/);
  assert.throws(() => m.readBackup('{"app":"other"}'), /not a gym log/);
  assert.throws(() => m.readBackup('{"app":"gym-log","format":99,"records":[]}'), /newer version/);
  const evil = entry('1', '2027-01-01', [['<img>', '<img>']], { color: '"><b>', workoutId: '<x>' });
  const file = {
    app: 'gym-log',
    format: 1,
    records: [
      { ...evil, kind: 'entry' },
      { ...evil, id: '"><b>', kind: 'entry' },
      { ...evil, id: '2', date: '2027-02-31', kind: 'entry' },
      { id: 'photo:x', kind: 'photo', ex: 'x', data: 'javascript:1' },
      { id: 'q', kind: 'constructor' },
      null,
    ],
  };
  const read = m.readBackup(JSON.stringify(file));
  assert.equal(read.skipped, 5);
  assert.ok(!JSON.stringify(read.records).includes('<'));
});

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));

test('the exercise list has unique names, known kinds and groups, and all our own exercises', () => {
  const list = json('../app/data/exercises.json');
  const muscles = Object.values(GROUPS).flat();
  assert.equal(new Set(list.map((x) => x.name.toLowerCase())).size, list.length);
  for (const x of list) {
    assert.ok(['weight', 'reps', 'time', 'weight-time'].includes(x.kind), x.name);
    assert.ok(muscles.includes(x.muscle), x.name);
  }
  for (const own of json('../scripts/own-exercises.json'))
    assert.deepEqual(
      list.find((x) => x.name === own.name),
      own,
    );
});
