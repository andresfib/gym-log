// Copies app/ to dist/ and gives the service worker its file list and a version that
// changes with the content, so phones pick up every release.
import { createHash } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
cpSync(join(root, 'app'), dist, { recursive: true });

const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => relative(dist, join(f.parentPath, f.name)).split(sep).join('/'))
  .sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(dist, f)));
const version = hash.digest('hex').slice(0, 12);

const swPath = join(dist, 'sw.js');
const sw = readFileSync(swPath, 'utf8')
  .replace("const VERSION = 'dev';", `const VERSION = '${version}';`)
  .replace(
    'const FILES = [];',
    `const FILES = ${JSON.stringify(files.filter((f) => f !== 'sw.js'))};`,
  );
if (!sw.includes(version) || sw.includes('FILES = []')) throw new Error('sw.js was not stamped');
writeFileSync(swPath, sw);
console.log(`dist/ ready, version ${version}, ${files.length} files`);
