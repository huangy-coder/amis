// Exercise the built packages in a consumer that does not use the Vite aliases.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {relative, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {build, stop} from 'esbuild';
import {launchBrowser} from '../benchmark/common.mjs';
import {checkEditor} from './editor.mjs';
import {checkCustom} from './custom.mjs';
import {checkDetails} from './details.mjs';
import {checkForm} from './form.mjs';
import {checkRemote} from './remote.mjs';

const suites = {
  form: checkForm,
  details: checkDetails,
  remote: checkRemote,
  custom: checkCustom,
  editor: checkEditor
};
const {values} = parseArgs({
  options: {
    suite: {type: 'string'},
    mode: {type: 'string'}
  }
});
const modes = ['development', 'production'];
if (values.mode) assert.ok(modes.includes(values.mode));
if (values.suite) assert.ok(Object.hasOwn(suites, values.suite));

async function serve(mode, names) {
  const output = resolve('out');
  const bundle = await build({
    logLevel: 'error',
    entryPoints: names.map(name => 'scripts/canary/' + name + '.tsx'),
    tsconfigRaw: {
      compilerOptions: {
        experimentalDecorators: true,
        useDefineForClassFields: false
      }
    },
    outdir: output,
    bundle: true,
    write: false,
    format: 'esm',
    splitting: true,
    target: 'es2020',
    jsx: 'automatic',
    define: {
      'process.env.NODE_ENV': JSON.stringify(mode),
      '__editor_i18n': 'false'
    },
    minify: mode === 'production',
    loader: {
      '.svg': 'file',
      '.ttf': 'file',
      '.woff': 'file',
      '.woff2': 'file',
      '.png': 'file'
    }
  });
  const assets = new Map(
    bundle.outputFiles.map(file => [
      '/' + relative(output, file.path).replaceAll('\\', '/'),
      file.contents
    ])
  );
  const [theme, editor] = await Promise.all([
    readFile(new URL(import.meta.resolve('amis/lib/themes/cxd.css'))),
    readFile(new URL(import.meta.resolve('amis-editor-core/lib/style.css')))
  ]);
  assets.set('/theme.css', theme);
  assets.set('/editor-style.css', editor);
  for (const name of names) {
    const sheet = '/' + name + '.css';
    assets.set(
      '/' + name,
      '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">' +
        '<link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/editor-style.css">' +
        (assets.has(sheet)
          ? '<link rel="stylesheet" href="' + sheet + '">'
          : '') +
        '<style>html,body,#app{height:100%;margin:0}</style>' +
        '<div id="app"></div><script type="module" src="/' +
        name +
        '.js"></script>'
    );
  }
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (!assets.has(path)) return res.writeHead(404).end();
    const type = path.endsWith('.js')
      ? 'application/javascript'
      : path.endsWith('.css')
      ? 'text/css'
      : 'text/html';
    res.writeHead(200, {'Content-Type': type}).end(assets.get(path));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

async function check(browser, origin, name, mode) {
  const page = await browser.newPage();
  const errors = [];
  const blocked = new Set();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.stack || error.message));
  page.on('console', msg => {
    if (!['error', 'warn', 'warning'].includes(msg.type())) return;
    const value = msg.text();
    errors.push(value);
  });
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin === origin || ['data:', 'blob:'].includes(url.protocol)) {
      return request.continue();
    }
    blocked.add(url.hostname);
    return request.respond({status: 204});
  });
  try {
    await page.goto(origin + '/' + name);
    await page.waitForFunction(() => !!window.canary);
    const version = await page.evaluate(() => window.canary.react);
    await suites[name](page);
    assert.deepEqual([...blocked], []);
    const failures = errors.filter(
      value =>
        !(
          version.startsWith('18.') &&
          (value.startsWith('Warning: findDOMNode is deprecated') ||
            value.includes('findDOMNode findDOMNode LegacyBoundary'))
        )
    );
    if (errors.length > failures.length) {
      console.warn('React 18 LegacyBoundary uses findDOMNode in StrictMode');
    }
    assert.deepEqual(failures, []);
    console.log('PASS', version, mode, name);
  } catch (error) {
    console.error(
      'FAIL',
      mode,
      name,
      errors.slice(0, 3).map(s => s.slice(0, 340))
    );
    throw error;
  } finally {
    await page.close();
  }
}

const browser = await launchBrowser(1440, 990, 30000);
const names = values.suite ? [values.suite] : Object.keys(suites);
try {
  for (const mode of values.mode ? [values.mode] : modes) {
    const server = await serve(mode, names);
    const origin = 'http://127.0.0.1:' + server.address().port;
    try {
      for (const name of names) await check(browser, origin, name, mode);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  }
} finally {
  await Promise.all([browser.close(), stop()]);
}
