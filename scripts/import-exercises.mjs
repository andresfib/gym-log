// Rebuilds app/data/exercises.json from free-exercise-db (text only, never its photos):
//   curl -o /tmp/ex.json https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json
//   node scripts/import-exercises.mjs /tmp/ex.json
// Our own additions are in own-exercises.json, next to this file. Edit them there, then run this.
// Logs refer to exercises by name, so do not rename or drop existing ones.
import { readFileSync, writeFileSync } from 'node:fs';

const EQUIPMENT = {
  'body only': 'body weight',
  'e-z curl bar': 'EZ bar',
  'foam roll': 'foam roller',
};
const NO_WEIGHT = ['body weight', 'no equipment', 'bands', 'foam roller', 'exercise ball'];

const rows = JSON.parse(readFileSync(process.argv[2], 'utf8')).map((x) => {
  const equipment = EQUIPMENT[x.equipment] || x.equipment || 'no equipment';
  const timed = ['stretching', 'cardio'].includes(x.category) || x.name.includes('Plank');
  return {
    name: x.name,
    muscle: x.primaryMuscles[0] || '',
    equipment,
    kind: timed ? 'time' : NO_WEIGHT.includes(equipment) ? 'reps' : 'weight',
    level: x.level,
    also: x.secondaryMuscles,
    steps: x.instructions.map((s) => s.trim()).filter(Boolean),
  };
});
const own = JSON.parse(readFileSync(new URL('own-exercises.json', import.meta.url), 'utf8'));
for (const x of own)
  if (rows.some((r) => r.name.toLowerCase() === x.name.toLowerCase()))
    throw new Error(`${x.name} is already in the public list`);
rows.push(...own);
rows.sort((a, b) => a.name.localeCompare(b.name, 'en'));

const out = new URL('../app/data/exercises.json', import.meta.url);
writeFileSync(out, '[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n');
console.log(`${rows.length} exercises`);
