// Build the workspaces first. Resolve dependencies outside the monorepo so
// hoisted packages and source aliases cannot hide problems with the tarballs.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cp, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseArgs} from 'node:util';

// [@types/react, @types/react-dom] for each tested React minor.
const hosts = {
  '18.3.1': ['18.3.33', '18.3.7'],
  '19.0.9': ['19.0.14', '19.0.6'],
  '19.1.10': ['19.1.17', '19.1.11'],
  '19.2.9': ['19.2.18', '19.2.7'],
  '19.3.1': ['19.3.4', '19.3.0']
};
const {values} = parseArgs({
  options: {
    react: {type: 'string', multiple: true},
    offline: {type: 'boolean'}
  }
});
const versions = values.react ?? Object.keys(hosts);
for (const version of versions)
  assert.ok(Object.hasOwn(hosts, version), version);
const [root, lock] = await Promise.all(
  ['package.json', 'package-lock.json'].map(async name =>
    JSON.parse(await readFile(name, 'utf8'))
  )
);
const devDependencies = Object.fromEntries(
  ['typescript', 'esbuild', 'puppeteer-core', '@types/node'].map(name => [
    name,
    lock.packages['node_modules/' + name].version
  ])
);
const files = [
  'scripts/canary',
  'scripts/benchmark/common.mjs',
  'scripts/benchmark/consumer.tsx',
  'scripts/benchmark/tsconfig.consumer.json',
  ...[
    'Combo.jsx',
    'Custom.tsx',
    'FieldSetInTabs.jsx',
    'Formula.jsx',
    'Remote.jsx',
    'SubForm.jsx',
    'Table.jsx'
  ].map(name => 'examples/components/Form/' + name)
];

function npm(cwd, args, quiet = false) {
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd,
    stdio: ['ignore', quiet ? 'ignore' : 'inherit', 'inherit']
  });
}

const temp = await mkdtemp(join(tmpdir(), 'amis-consumer-'));
try {
  npm('.', [
    'pack',
    '--workspaces',
    '--ignore-scripts',
    '--silent',
    '--pack-destination',
    temp
  ]);
  const packages = (await readdir(temp)).filter(f => f.endsWith('.tgz'));
  assert.equal(packages.length, root.workspaces.length);
  for (const version of new Set(versions)) {
    console.log('Testing packed libraries with React', version);
    const cwd = join(temp, version);
    const [react, dom] = hosts[version];
    await Promise.all(
      files.map(file => cp(file, join(cwd, file), {recursive: true}))
    );
    const manifest = {
      private: true,
      dependencies: {'react': version, 'react-dom': version},
      devDependencies: {
        ...devDependencies,
        '@types/react': react,
        '@types/react-dom': dom
      }
    };
    await writeFile(join(cwd, 'package.json'), JSON.stringify(manifest));
    npm(cwd, [
      'install',
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
      values.offline ? '--offline' : '--prefer-offline',
      ...packages.map(name => join(temp, name))
    ]);
    npm(cwd, ['ls', '--all'], true);
    for (const args of [
      [
        'node_modules/typescript/bin/tsc',
        '--project',
        'scripts/benchmark/tsconfig.consumer.json'
      ],
      ['scripts/canary/run.mjs']
    ]) {
      execFileSync(process.execPath, args, {cwd, stdio: 'inherit'});
    }
    await rm(cwd, {recursive: true});
  }
} finally {
  await rm(temp, {recursive: true, force: true});
}
