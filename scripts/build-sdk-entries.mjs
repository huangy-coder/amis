import {readdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

// FIS emits a loader in sdk.js and module definitions in the other top-level
// JS files. Pre-registering factories avoids extra HTTP requests. A module
// still runs only when required. Workers and locale files live in subfolders.
const dir = resolve(process.argv[2] || 'packages/amis/sdk');
const entries = ['sdk.js', 'rest.js'];
const optional = (await readdir(dir))
  .filter(
    name =>
      name.endsWith('.js') &&
      !entries.includes(name) &&
      !['sdk-lite.js', 'sdk-full.js'].includes(name)
  )
  .sort();

const files = await Promise.all(
  [...entries, ...optional].map(name => readFile(resolve(dir, name), 'utf8'))
);
const bundle = parts => parts.join('\n;\n') + '\n';
await Promise.all([
  writeFile(
    resolve(dir, 'sdk-lite.js'),
    bundle(files.slice(0, entries.length))
  ),
  writeFile(resolve(dir, 'sdk-full.js'), bundle(files))
]);
