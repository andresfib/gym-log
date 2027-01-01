// The built-in exercise list. An exercise that is not in it is one the person added.
export let EXERCISES = [];
let byName = new Map();

export async function loadExercises() {
  const response = await fetch('data/exercises.json');
  if (!response.ok) throw new Error('The exercise list did not load.');
  EXERCISES = await response.json();
  byName = new Map(EXERCISES.map((x) => [x.name, x]));
}

export const builtIn = (name) => byName.has(name);
export const exercise = (name) =>
  byName.get(name) || {
    name,
    muscle: '',
    equipment: 'own exercise',
    kind: 'weight',
    level: '',
    also: [],
    steps: [],
  };

export const GROUPS = {
  Legs: ['quadriceps', 'hamstrings', 'calves', 'glutes', 'adductors', 'abductors'],
  Chest: ['chest'],
  Back: ['lats', 'middle back', 'lower back', 'traps'],
  Shoulders: ['shoulders', 'neck'],
  Arms: ['biceps', 'triceps', 'forearms'],
  Core: ['abdominals'],
};
export const inGroup = (name, group) =>
  group === 'All' || GROUPS[group].includes(exercise(name).muscle);
