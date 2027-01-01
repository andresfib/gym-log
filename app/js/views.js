// Builds the HTML of every screen from `state`. Buttons carry data-a="<action>" (see actions.js).
import { builtIn, exercise, EXERCISES, GROUPS, inGroup } from './exercises.js';
import * as m from './model.js';
import { state, target } from './state.js';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const html = (list, fn) => list.map(fn).join('');

const PATHS = {
  plus: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  close: 'M6 6l12 12M18 6L6 18',
  info: 'M12 11v5.5M12 7.5h.01M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0',
  calendar: 'M4 6h16v14H4zM4 10.5h16M8 3v4M16 3v4',
  programs: 'M3 12h18M6 7v10M18 7v10',
  exercises:
    'M7 4h10v5a5 5 0 0 1-10 0zM7 6H3.5c0 3 1.5 5 4 5M17 6h3.5c0 3-1.5 5-4 5M12 14v4M8 20h8',
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
const iconButton = (name, label, attrs) =>
  `<button class="ic" ${attrs} aria-label="${esc(label)}">${icon(name)}</button>`;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const COLORS = ['Red', 'Blue', 'Yellow', 'Green'];
const format = (date, options) => m.toDate(date).toLocaleDateString('en-GB', options);
const longDate = (date) => format(date, { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = (date) =>
  format(date, {
    day: 'numeric',
    month: 'short',
    ...(date.slice(0, 4) === m.today().slice(0, 4) ? {} : { year: 'numeric' }),
  });
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const letter = (i) => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1));
const programName = (p) => p?.name || 'Untitled program';
const workoutName = (w) => w.name || 'Untitled workout';
const dayNames = (w) =>
  html(
    WEEK.filter((d) => w.days.includes(d)),
    (d) => `, ${DAYS[d]}`,
  ).slice(2);

/** '6, 6, 5 × 80 kg', or each round with its own weight when they differ. */
function roundsText(cells, by) {
  const unit = by === 'time' ? ' s' : '';
  const { kg } = cells[0];
  if (cells.every((c) => c.kg === kg))
    return cells.map((c) => c.n).join(', ') + unit + (kg === null ? '' : ` × ${kg} kg`);
  return cells.map((c) => c.n + unit + (c.kg === null ? '' : ` × ${c.kg} kg`)).join(', ');
}
const targetText = ({ n, kg, by }) =>
  n + (by === 'time' ? ' s' : kg === null ? ' reps' : '') + (kg === null ? '' : ` × ${kg} kg`);

/* ---- Calendar ---- */

function calendar() {
  const { db, day, month } = state;
  const now = m.today();
  const [y, mo] = month.split('-').map(Number);
  const first = new Date(y, mo - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const length = new Date(y, mo, 0).getDate();
  const byDate = new Map();
  for (const e of db.log) byDate.set(e.date, [...(byDate.get(e.date) || []), e]);

  const cell = (_, i) => {
    const date = m.isoDate(new Date(y, mo - 1, i + 1 - lead));
    const entries = byDate.get(date) || [];
    const entry = entries.find((e) => e.done) || entries[0];
    const planned = !entry && date >= now ? m.dueOn(db, date)[0] : null;
    const mark = entry
      ? `${entry.done ? 'plate' : 'plan'} c${entry.color}`
      : planned
        ? `plan c${planned.color}`
        : '';
    const says = entry
      ? `, ${entry.name} ${entry.done ? 'logged' : 'in progress'}`
      : planned
        ? `, ${workoutName(planned)} planned`
        : '';
    return `<button data-a="day" data-v="${date}" aria-pressed="${date === day}"
      class="${date === now ? 'today' : ''} ${i < lead ? 'out' : ''}"
      aria-label="${esc(longDate(date) + says)}"><i class="${mark}">${m.toDate(date).getDate()}</i></button>`;
  };

  const count = db.log.filter((e) => e.done && e.date.startsWith(month)).length;
  const away = month !== now.slice(0, 7) || day !== now;
  return {
    top: `<h1>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h1>
      ${away ? '<button class="txt" data-a="now">Today</button>' : ''}
      ${iconButton('back', 'Previous month', 'data-a="month" data-v="-1"')}
      ${iconButton('next', 'Next month', 'data-a="month" data-v="1"')}`,
    body: `${state.installTip ? installTip() : ''}
      <div class="cal">${html(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], (d) => `<span>${d}</span>`)}
        ${Array.from({ length: lead + length }, cell).join('')}</div>
      <div class="key sm"><span><b></b>Logged</span><span><b class="o"></b>Planned</span><span>${count} this month</span></div>
      <div class="stack">${dayDetails(byDate.get(day) || [])}${backupLine()}</div>`,
  };
}

const installTip = () => `<div class="card tip stack" style="margin-bottom:14px">
  <h3>Add this to your Home Screen first</h3>
  <p>In Safari, tap Share, then Add to Home Screen, and log from there. The Home Screen app keeps its own log, separate from this page.</p>
  <button class="txt" data-a="hide-tip">Not now</button></div>`;

function dayDetails(entries) {
  const { db, day } = state;
  const now = m.today();
  const title = `<h2 class="sub">${day === now ? 'Today, ' : ''}${longDate(day)}</h2>`;
  if (!db.programs.length && !db.log.length)
    return `${title}<div class="card empty"><h2>Start with a program</h2>
      <p>Name it, add workouts, and choose exercises for each one.</p>
      <button class="big" data-a="new-program">Create a program</button></div>
      <button class="sec" data-a="start" data-v="">Log a workout without a program</button>`;
  const due = !entries.length && day >= now ? m.dueOn(db, day) : [];
  const next = !entries.length && day === now && !due.length ? m.nextUp(db) : null;
  const planned = next ? [next] : due;
  return `${title}${html(entries, entryCard)}
    ${html(
      planned,
      (w) => `<div class="card stack c${w.color}"><div class="row"><div class="plate disc"></div>
      <div class="grow"><h2>${esc(workoutName(w))}</h2>
      <p class="sm">${next ? 'Next in ' : ''}${esc(programName(m.currentProgram(db)))}</p>
      <p class="sm">${esc(m.exercisesOf(w).join(', '))}</p></div></div>
      ${day === now ? `<button class="big" data-a="start" data-v="${w.id}">Start ${esc(w.name || 'workout')}</button>` : ''}</div>`,
    )}
    ${!entries.length && !planned.length ? '<p class="sm">Nothing logged on this day.</p>' : ''}
    ${day <= now ? `<button class="sec" data-a="choose-workout">${entries.length || planned.length ? 'Log another workout' : 'Log a workout'}</button>` : ''}`;
}

function entryCard(e) {
  const cells = m.cellsOf(e);
  const ticked = cells.filter((c) => c.ok).length;
  const lines = e.sets.flatMap((s) =>
    s.items.map((item, j) => {
      const done = s.rounds.map((r) => r[j]).filter((c) => c.ok);
      return done.length
        ? `<span>${esc(item.ex)}</span><span>${roundsText(done, item.by)}</span>`
        : '';
    }),
  );
  return `<div class="card stack c${e.color}"><div class="row"><div class="plate disc"></div>
    <div class="grow"><h2>${esc(e.name)}</h2><p class="sm">${e.done ? '' : 'In progress, '}${ticked} of ${cells.length} done</p></div>
    ${e.done ? `<button class="txt" data-a="open" data-v="${e.id}">Edit</button>` : ''}</div>
    ${
      e.done
        ? `<div class="sum">${lines.join('')}</div>${e.note ? `<p>${esc(e.note)}</p>` : ''}`
        : `<button class="big" data-a="open" data-v="${e.id}">Continue workout</button>`
    }</div>`;
}

function backupLine() {
  const { lastBackup, db } = state;
  if (!db.log.length && !db.programs.length)
    return '<div class="row sm"><span class="grow">Already have a backup file?</span><button class="txt" data-a="backup">Restore</button></div>';
  const age = lastBackup ? m.daysBetween(lastBackup, m.today()) : null;
  const text =
    age === null
      ? 'Not backed up yet.'
      : age < 1
        ? 'Backed up today.'
        : `Last backup was ${plural(age, 'day')} ago.`;
  return `<div class="row sm"><span class="grow ${age === null || age >= 14 ? 'strong' : ''}">${text}</span><button class="txt" data-a="backup">Backup</button></div>`;
}

/* ---- Programs ---- */

const programs = () => ({
  top: `<h1>Programs</h1>${iconButton('plus', 'New program', 'data-a="new-program"')}`,
  body: `<div class="stack">${state.db.programs.length ? '' : '<p class="sm">A program is a set of workouts, such as Legs, Push and Pull.</p>'}
    ${html(
      state.db.programs,
      (
        p,
      ) => `<button class="card row" style="width:100%;text-align:left" data-a="program" data-v="${p.id}">
      <div class="grow"><h2>${esc(programName(p))}</h2>
      <p class="sm">${state.db.current === p.id ? '<span class="strong">Current program</span>, ' : ''}${plural(p.workouts.length, 'workout')}</p>
      <div class="row" style="flex-wrap:wrap;margin-top:10px;gap:8px 14px">${html(p.workouts, (w) => `<span class="row c${w.color}" style="gap:6px;font-weight:600"><i class="plate" style="width:20px;height:20px"></i>${esc(workoutName(w))}</span>`)}</div></div>${icon('next')}</button>`,
    )}
    <button class="sec" data-a="new-program">New program</button></div>`,
});

function program() {
  const p = m.findProgram(state.db, state.id);
  return {
    full: true,
    top: `${iconButton('back', 'Back to programs', 'data-a="go" data-v="programs"')}<h1>Program</h1>
      ${iconButton('more', 'Program options', 'data-a="sheet" data-v="programMenu"')}`,
    body: `<div class="stack"><div><label class="l" for="program-name">Name</label>
      <input class="field" id="program-name" data-in="program-name" value="${esc(p.name)}" maxlength="200" placeholder="For example, Winter strength" autocomplete="off"></div>
      ${
        state.db.current === p.id
          ? '<p class="sm"><span class="strong">This is your current program.</span> Its days show in the calendar.</p>'
          : '<button class="sec" data-a="make-current">Make this my current program</button>'
      }
      <h2 class="sub">Workouts</h2>
      ${
        html(
          p.workouts,
          (
            w,
          ) => `<button class="card row c${w.color}" style="width:100%;text-align:left" data-a="workout" data-v="${w.id}"><div class="plate disc"></div>
        <div class="grow"><h2>${esc(workoutName(w))}</h2><p style="font-weight:600;font-size:15px">${dayNames(w) || 'Any day'}</p>
        <p class="sm">${esc(m.exercisesOf(w).join(', ') || 'No exercises yet')}</p></div>${icon('next')}</button>`,
        ) || '<p class="sm">Add the first workout, such as Legs or Full body A.</p>'
      }
      <button class="sec" data-a="new-workout">Add workout</button>
      ${p.workouts.length > 1 && !p.workouts.some((w) => w.days.length) ? '<p class="sm">With no days set, the calendar suggests the next workout in this order.</p>' : ''}</div>`,
  };
}

function workout() {
  const w = m.findWorkout(state.db, state.id);
  const p = m.programOf(state.db, w.id);
  const stepper = (i, key, step, value, label) => `<div class="step">
    <button data-a="step" data-s="${i}" data-k="${key}" data-v="${-step}" aria-label="Less ${label}">−</button>
    <div><strong>${value}</strong><small>${label}</small></div>
    <button data-a="step" data-s="${i}" data-k="${key}" data-v="${step}" aria-label="More ${label}">+</button></div>`;
  return {
    full: true,
    color: w.color,
    top: `${iconButton('back', 'Back to program', `data-a="program" data-v="${p.id}"`)}
      <div class="grow"><h1>Workout</h1><p class="sm">${esc(programName(p))}</p></div>
      ${iconButton('more', 'Workout options', 'data-a="sheet" data-v="workoutMenu"')}`,
    body: `<div class="stack"><div><label class="l" for="workout-name">Name</label>
      <input class="field" id="workout-name" data-in="workout-name" value="${esc(w.name)}" maxlength="200" placeholder="For example, Legs" autocomplete="off"></div>
      <div class="sw" role="group" aria-label="Colour">${html(COLORS, (name, c) => `<button class="plate c${c}" data-a="color" data-v="${c}" aria-label="${name}" aria-pressed="${w.color === c}"></button>`)}</div>
      <div><p style="font-weight:600;margin-bottom:6px">Planned days <span class="sm">(optional)</span></p>
      <div class="days">${html(WEEK, (d) => `<button data-a="weekday" data-v="${d}" aria-pressed="${w.days.includes(d)}" aria-label="${DAYS[d]}">${DAYS[d][0]}</button>`)}</div></div>
      ${html(
        w.sets,
        (s, i) => `<section class="card"><div class="row"><h2 class="grow">Set ${letter(i)}</h2>
        ${iconButton('more', `Options for set ${letter(i)}`, `data-a="sheet" data-v="setMenu" data-s="${i}"`)}</div>
        <div class="row" style="margin:4px 0 10px">${stepper(i, 'rounds', 1, s.rounds, s.rounds === 1 ? 'round' : 'rounds')}${stepper(i, 'rest', 15, `${s.rest} s`, 'rest')}</div>
        ${html(s.items, (item, j) => `<button class="item" data-a="numbers" data-s="${i}" data-j="${j}"><span class="grow"><b>${esc(item.ex)}</b></span><span class="tgt">${targetText(item)}</span></button>`)}
        <button class="item" data-a="picker" data-s="${i}" style="font-weight:600">${icon('plus')} Add exercise to set ${letter(i)}</button></section>`,
      )}
      ${w.sets.length ? '' : '<p class="sm">Add exercises to make the first set.</p>'}
      <button class="sec" data-a="picker" data-s="-1">Add set</button>
      ${w.sets.length ? `<button class="big" data-a="start" data-v="${w.id}">Start workout</button>` : ''}</div>`,
  };
}

/* ---- Logging ---- */

const howToButton = (name) =>
  `<button class="nm" data-a="info" data-v="${esc(name)}" aria-label="About ${esc(name)}"><span>${esc(name)}</span>${icon('info')}</button>`;

function log() {
  const e = m.findEntry(state.db, state.id);
  const cells = m.cellsOf(e);
  const ticked = cells.filter((c) => c.ok).length;

  const line = (set, s, r, j, single, last) => {
    const c = set.rounds[r][j];
    const item = set.items[j];
    const at = `data-s="${s}" data-r="${r}" data-j="${j}"`;
    const label = `${esc(item.ex)}, round ${r + 1}`;
    const before = last && (last[r] || last.at(-1));
    return `<div class="lg"><div><b>${single ? `Round ${r + 1}` : howToButton(item.ex)}</b>
      <span class="sm">${before ? `Last ${before.n}${before.kg === null ? '' : ` × ${before.kg}`}` : 'First time'}</span></div>
      <button class="n ${c.kg === null ? 'wide' : ''}" data-a="numbers" data-k="n" ${at} aria-label="${c.n} ${item.by === 'time' ? 'seconds' : 'reps'}, ${label}">${c.n}<small>${item.by === 'time' ? 's' : 'reps'}</small></button>
      ${c.kg === null ? '' : `<button class="n" data-a="numbers" data-k="kg" ${at} aria-label="${c.kg} kg, ${label}">${c.kg}<small>kg</small></button>`}
      <button class="ck ${c.ok ? 'plate' : ''}" data-a="tick" ${at} aria-pressed="${c.ok}" aria-label="Done: ${label}">${icon('check')}</button></div>`;
  };

  const section = (set, s) => {
    const single = set.items.length === 1;
    const last = set.items.map((i) => m.lastTime(state.db, i.ex, e.date, e.id));
    const spare = set.rounds.length > 1 && set.rounds.at(-1).every((c) => !c.ok);
    return `<section class="card"><h2>${single ? howToButton(set.items[0].ex) : `Set ${letter(s)}`}</h2>
      <p class="sm">${single ? `Set ${letter(s)}` : `${set.items.length} exercises back to back`}, ${set.rest} s rest</p>
      ${html(set.rounds, (row, r) => (single ? '' : `<p class="rd">Round ${r + 1}</p>`) + html(row, (_, j) => line(set, s, r, j, single, last[j])))}
      <div class="row"><button class="txt" data-a="add-round" data-s="${s}">Add round</button>
      ${spare ? `<button class="txt" data-a="drop-round" data-s="${s}">Remove round</button>` : ''}</div></section>`;
  };

  return {
    full: true,
    color: e.color,
    progress: cells.length ? (ticked / cells.length) * 100 : 0,
    top: `${iconButton('back', 'Back to calendar', 'data-a="go" data-v="calendar"')}
      <div class="grow"><h1>${esc(e.name)}</h1><p class="sm">${longDate(e.date)}, ${ticked} of ${cells.length} done</p></div>
      ${iconButton('more', 'Workout options', 'data-a="sheet" data-v="logMenu"')}`,
    body: `<div class="stack">${html(e.sets, section)}
      <button class="sec" data-a="picker" data-s="-1">Add exercise</button>
      <div><label class="l" for="note">Note</label><textarea class="field" id="note" data-in="note" rows="2" maxlength="5000" placeholder="How did it go?">${esc(e.note)}</textarea></div>
      <button class="big" data-a="finish">${e.done ? 'Done' : 'Finish workout'}</button></div>`,
  };
}

/* ---- Exercises done, with personal bests ---- */

const withWeight = (c) => (c.kg === null ? '' : `at ${c.kg} kg`);
const groupChips = (action, active) =>
  `<div class="chips">${html(['All', ...Object.keys(GROUPS)], (g) => `<button data-a="${action}" data-v="${g}" aria-pressed="${g === active}">${g}</button>`)}</div>`;

const exercises = () => ({
  top: `<h1>Exercises</h1><button class="txt" data-a="sort">${state.sortByName ? 'Sort by latest' : 'Sort A to Z'}</button>`,
  body: `<input class="field" id="done-search" data-in="done-search" type="search" placeholder="Search exercises you have done" aria-label="Search exercises you have done" value="${esc(state.search)}" autocomplete="off">
    ${groupChips('group', state.group)}
    <div class="pb hd sm"><span>${state.sortByName ? 'Exercise' : 'Latest first'}</span><span class="v">Max weight</span><span class="v">Max reps</span></div>
    <div id="done-list">${doneList()}</div>`,
});

export function doneList() {
  const words = state.search.trim().toLowerCase();
  const list = m
    .personalBests(state.db)
    .filter((b) => inGroup(b.ex, state.group) && b.ex.toLowerCase().includes(words));
  if (state.sortByName) list.sort((a, b) => a.ex.localeCompare(b.ex));
  if (!list.length)
    return `<p class="sm" style="padding:14px 0">${state.db.log.length ? 'No exercise you have done matches.' : 'Exercises appear here once you log them.'}</p>`;
  return html(list, (b) => {
    const most = b.reps || b.time;
    return `<button class="pb" data-a="info" data-v="${esc(b.ex)}"><span><b>${esc(b.ex)}</b><span class="sm">${shortDate(b.date)}</span></span>
      <span class="v">${b.weight ? `<strong>${b.weight.kg} kg</strong><span class="sm">× ${b.weight.n}</span>` : '<span class="sm">No weight</span>'}</span>
      <span class="v"><strong>${most.n}${b.reps ? '' : ' s'}</strong><span class="sm">${withWeight(most)}</span></span></button>`;
  });
}

export function exercisePage() {
  const name = state.info;
  const x = exercise(name);
  const best = m.personalBests(state.db).find((b) => b.ex === name);
  const photo = Object.hasOwn(state.db.photos, name) ? state.db.photos[name] : null;
  const picking = state.sheet?.type === 'picker';
  const chosen = picking && state.sheet.chosen.includes(name);
  const box = (label, value, under) =>
    `<div class="card"><p class="sm">${label}</p><strong>${value}</strong><p class="sm">${under}</p></div>`;
  const bests = best
    ? `<div class="two">${best.weight ? box('Max weight', `${best.weight.kg} kg`, `× ${plural(best.weight.n, 'rep')}`) : ''}
      ${best.reps ? box('Max reps', best.reps.n, withWeight(best.reps) || 'no weight') : ''}
      ${best.time ? box('Longest time', `${best.time.n} s`, withWeight(best.time) || 'no weight') : ''}</div>`
    : '<p class="sm">You have not logged this exercise yet.</p>';
  const history = best
    ? `<div><h2 class="sub" style="margin-bottom:8px">History</h2>${html(best.history.slice(0, 30), (h) => `<button class="hs" data-a="show-day" data-v="${h.date}"><span class="sm">${shortDate(h.date)}</span><span style="font-weight:600">${roundsText(h.cells, h.by)}</span>${icon('next')}</button>`)}
      ${best.history.length > 30 ? `<p class="sm">And ${best.history.length - 30} earlier.</p>` : ''}</div>`
    : '';
  const fact = (label, value) => (value ? `<dt>${label}</dt><dd>${esc(value)}</dd>` : '');
  const howTo = builtIn(name)
    ? `<h2 class="sub">How to do it</h2>
      ${x.steps.length ? `<ol class="how">${html(x.steps, (s) => `<li>${esc(s)}</li>`)}</ol>` : '<p>There are no instructions for this one.</p>'}
      <dl class="facts">${fact('Main muscle', x.muscle)}${fact('Also works', x.also.join(', '))}${fact('Equipment', x.equipment)}${fact('Level', x.level)}</dl>`
    : '<p>This is your own exercise, so it has no instructions.</p>';
  const fromList = state.view === 'exercises';
  const photoLabel = photo ? 'Change my photo' : 'Add my own photo';
  return `<div class="pg" data-name="${esc(name)}" role="dialog" aria-modal="true" aria-label="${esc(name)}">
    <div class="top">${iconButton('back', 'Back', 'data-a="close-info"')}<h1>${esc(name)}</h1></div>
    <div class="scr stack ${picking ? '' : 'end'}">${photo ? `<img class="own" src="${photo}" alt="Your photo of ${esc(name)}">` : ''}
      ${bests}${fromList ? history + howTo : howTo + history}
      <label class="sec up">${photoLabel}<input type="file" accept="image/*" id="photo" data-in="photo" aria-label="${photoLabel}"></label>
      ${photo ? '<button class="sec" data-a="remove-photo">Remove photo</button>' : ''}</div>
    ${picking ? `<div class="foot"><button class="${chosen ? 'sec' : 'big'}" data-a="choose-info">${chosen ? 'Remove from selection' : 'Choose this exercise'}</button></div>` : ''}</div>`;
}

/* ---- Sheets ---- */

const sheetTitle = (title) =>
  `<div class="row"><h2 class="grow">${title}</h2>${iconButton('close', 'Close', 'data-a="close"')}</div>`;
const cancel = '<button class="big" data-a="close">Cancel</button>';
const choice = (action, label, attrs = '') =>
  `<button class="sec" data-a="${action}" ${attrs}>${label}</button>`;

const SHEETS = {
  numbers() {
    const { item, cell, round } = target();
    const timed = item.by === 'time';
    const field = (
      key,
      label,
      value,
      step,
    ) => `<div><p style="text-align:center;font-weight:600">${label}</p><div class="num">
      <button data-a="bump" data-k="${key}" data-v="${-step}" aria-label="Less ${label}">−</button>
      <input id="number-${key}" data-in="${key}" inputmode="decimal" value="${value}" aria-label="${label}" autocomplete="off">
      <button data-a="bump" data-k="${key}" data-v="${step}" aria-label="More ${label}">+</button></div></div>`;
    return `${sheetTitle(esc(item.ex))}
      ${round === undefined ? '' : `<p class="sm">Round ${round + 1}. A new weight also fills the rounds after it.</p>`}
      <div class="chips"><button data-a="measure" data-v="reps" aria-pressed="${!timed}">Reps</button>
        <button data-a="measure" data-v="time" aria-pressed="${timed}">Time</button>
        <button data-a="uses-weight" aria-pressed="${cell.kg !== null}">Uses weight</button></div>
      ${field('n', timed ? 'Seconds' : 'Reps', cell.n, timed ? 5 : 1)}${cell.kg === null ? '' : field('kg', 'Weight in kg', cell.kg, 2.5)}
      <button class="big" data-a="close">Done</button>
      ${choice('info', 'How to do it', `data-v="${esc(item.ex)}"`)}
      ${round === undefined ? choice('remove-exercise', 'Remove exercise') : ''}`;
  },

  picker() {
    const { s, query, group, equipment } = state.sheet;
    const kinds = [...new Set(EXERCISES.map((x) => x.equipment))].sort();
    return `${sheetTitle(s >= 0 ? `Add to set ${letter(s)}` : 'Choose exercises')}
      <input class="field" style="flex:none" id="picker-search" data-in="picker-search" type="search" placeholder="Search ${EXERCISES.length} exercises" aria-label="Search exercises" value="${esc(query)}" autocomplete="off">
      ${groupChips('picker-group', group)}
      <select class="field" style="flex:none" id="picker-equipment" data-in="picker-equipment" aria-label="Equipment"><option value="">Any equipment</option>${html(kinds, (k) => `<option${k === equipment ? ' selected' : ''}>${esc(k)}</option>`)}</select>
      <div class="list" id="picker-list">${pickerList()}</div><div>${pickerFoot()}</div>`;
  },

  chooseWorkout() {
    const { db, day } = state;
    const ready = db.programs
      .map((p) => ({ p, workouts: p.workouts.filter((w) => w.sets.length) }))
      .filter((g) => g.workouts.length)
      .sort((a, b) => (b.p.id === db.current) - (a.p.id === db.current));
    return `${sheetTitle('Log a workout')}<p class="sm">${longDate(day)}</p><div>
      ${html(ready, ({ p, workouts }) => `<p class="rd" style="padding-bottom:6px">${esc(programName(p))}</p>${html(workouts, (w) => `<button class="item c${w.color}" data-a="start" data-v="${w.id}"><span class="plate disc" style="width:34px;height:34px"></span><b class="grow">${esc(workoutName(w))}</b></button>`)}`)}
      <button class="item" data-a="start" data-v=""><b class="grow">Without a plan</b></button></div>`;
  },

  setMenu() {
    const { s } = state.sheet;
    const { sets } = m.findWorkout(state.db, state.id);
    return `<h2>Set ${letter(s)}</h2>${s ? choice('move-set', 'Move up', 'data-v="-1"') : ''}
      ${s < sets.length - 1 ? choice('move-set', 'Move down', 'data-v="1"') : ''}
      ${choice('copy-set', 'Duplicate')}${choice('remove-set', 'Remove set')}${cancel}`;
  },

  programMenu:
    () => `<h2>Program</h2>${choice('copy-program', 'Duplicate')}${choice('remove-program', 'Delete program')}
    <p class="sm">Workouts you already logged stay in the calendar.</p>${cancel}`,

  workoutMenu() {
    const { workouts } = m.programOf(state.db, state.id);
    const i = workouts.findIndex((w) => w.id === state.id);
    return `<h2>Workout</h2>${i ? choice('move-workout', 'Move earlier in the program', 'data-v="-1"') : ''}
      ${i < workouts.length - 1 ? choice('move-workout', 'Move later in the program', 'data-v="1"') : ''}
      ${choice('copy-workout', 'Duplicate')}${choice('remove-workout', 'Delete workout')}${cancel}`;
  },

  logMenu: () => `<h2>Workout</h2>${choice('remove-entry', 'Delete this workout')}${cancel}`,

  backup: () => `${sheetTitle('Backup')}
    <p>Your log is only on this device. A backup is one file with your programs, workouts and photos. Save it somewhere safe, such as iCloud Drive.</p>
    ${state.db.log.length || state.db.programs.length ? '<button class="big" data-a="save-backup">Save a backup file</button>' : ''}
    <label class="sec up">Restore from a file<input type="file" id="restore" data-in="restore" accept=".json,application/json" aria-label="Restore from a file"></label>`,

  restore() {
    const { records, skipped } = state.sheet.backup;
    const count = (kind) => records.filter((r) => r.kind === kind && !r.deleted).length;
    const hasLog = state.db.log.length || state.db.programs.length;
    return `${sheetTitle('Restore this backup?')}
      <p>It has ${plural(count('entry'), 'workout')} and ${plural(count('program'), 'program')}.${skipped ? ` ${plural(skipped, 'damaged item')} will be left out.` : ''}</p>
      <button class="big" data-a="merge-backup">${hasLog ? 'Combine with my log' : 'Restore'}</button>
      ${
        hasLog
          ? `<p class="sm">Where both have the same item, the newer one is kept. Things you deleted after the backup stay deleted.</p>
        ${choice('replace-log', 'Replace my log')}<p class="sm">Your log becomes exactly what is in the file.</p>`
          : ''
      }`;
  },
};

function pickerMatches() {
  const { query, group, equipment } = state.sheet;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const used = new Set([
    ...m.allWorkouts(state.db).flatMap(m.exercisesOf),
    ...state.db.log.flatMap(m.exercisesOf),
  ]);
  const own = [...new Set([...used, ...state.sheet.chosen])]
    .filter((n) => !builtIn(n))
    .map(exercise);
  return [...own, ...EXERCISES]
    .filter(
      (x) =>
        inGroup(x.name, group) &&
        (!equipment || x.equipment === equipment) &&
        words.every((w) => x.name.toLowerCase().includes(w)),
    )
    .map((x) => ({ ...x, used: used.has(x.name) }))
    .sort((a, b) => b.used - a.used);
}

export function pickerList() {
  const { chosen, query } = state.sheet;
  const list = pickerMatches();
  const typed = query.trim();
  const isNew =
    typed &&
    ![...chosen, ...EXERCISES.map((x) => x.name), ...list.map((x) => x.name)].some(
      (n) => n.toLowerCase() === typed.toLowerCase(),
    );
  return `${html(list.slice(0, 50), (x) => {
    const on = chosen.includes(x.name);
    return `<div class="pair"><button class="item" data-a="choose" data-v="${esc(x.name)}" aria-pressed="${on}"><span class="grow"><b>${esc(x.name)}</b>
      <span class="sm">${[x.muscle, x.equipment, x.used ? 'used before' : ''].filter(Boolean).join(', ')}</span></span><span class="ck ${on ? 'on' : ''}">${icon('check')}</span></button>
      ${iconButton('info', `About ${x.name}`, `data-a="info" data-v="${esc(x.name)}"`)}</div>`;
  })}
  ${list.length > 50 ? `<p class="sm" style="padding:12px 0">${list.length - 50} more. Search or filter to narrow the list.</p>` : ''}
  ${isNew ? `<button class="item" data-a="choose" data-v="${esc(typed)}">${icon('plus')}<b>Add “${esc(typed)}” as my own exercise</b></button>` : ''}`;
}

function pickerFoot() {
  const { chosen, s } = state.sheet;
  if (!chosen.length) return '<p class="sm">Tap one or more exercises.</p>';
  const names = `<p class="sm" style="margin-bottom:8px">${esc(chosen.join(', '))}</p>`;
  return chosen.length > 1 && s < 0
    ? `${names}<div class="row"><button class="big" data-a="add-exercises" data-v="together">One set, back to back</button><button class="big" data-a="add-exercises" data-v="apart">Separate sets</button></div>`
    : `${names}<button class="big" data-a="add-exercises" data-v="together">Add ${plural(chosen.length, 'exercise')}</button>`;
}

/* ---- The page ---- */

const VIEWS = { calendar, programs, program, workout, log, exercises };
const TABS = [
  ['calendar', 'Calendar'],
  ['programs', 'Programs'],
  ['exercises', 'Exercises'],
];

export function page() {
  const v = VIEWS[state.view]();
  const color = v.color === undefined ? '' : `c${v.color}`;
  const resting = state.view === 'log' && state.restEnds;
  const { toast, sheet } = state;
  return `<div class="top">${v.top}</div>
    ${v.progress === undefined ? '' : `<div class="bar ${color}"><i style="width:${v.progress}%"></i></div>`}
    <div class="scr ${color} ${v.full && !resting ? 'end' : ''}" id="view">${v.body}</div>
    ${resting ? '<div class="rest"><strong id="rest" role="timer"></strong><button data-a="longer-rest">+15 s</button><button data-a="skip-rest">Skip</button></div>' : ''}
    ${v.full ? '' : `<nav class="tabs">${html(TABS, ([id, label]) => `<button data-a="go" data-v="${id}" ${state.view === id ? 'aria-current="page"' : ''}>${icon(id)}${label}</button>`)}</nav>`}
    ${toast ? `<div class="toast" role="status"><span>${esc(toast.text)}</span>${toast.undo ? '<button class="txt" data-a="undo">Undo</button>' : ''}${toast.update ? '<button class="txt" data-a="update-app">Update</button>' : ''}</div>` : ''}
    ${sheet ? `<div class="shade" ${state.info ? 'inert' : ''}><div class="sheet ${sheet.type === 'picker' ? 'full' : ''}" role="dialog" aria-modal="true">${SHEETS[sheet.type]()}</div></div>` : ''}
    ${state.info ? exercisePage() : ''}`;
}
