import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile, readdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {gzipSync} from 'node:zlib';
import {launchBrowser} from './common.mjs';
import {verifyCustomHooks} from '../canary/sdk.mjs';

const dir = resolve(process.argv[2] || 'packages/amis/sdk');
const entries = ['sdk.js', 'sdk-lite.js', 'sdk-full.js'];
const files = new Map();
const sizes = {};
const names = (await readdir(dir)).filter(
  name => name.endsWith('.js') || name === 'sdk.css'
);
await Promise.all(
  names.map(async name => {
    const data = await readFile(resolve(dir, name));
    files.set('/' + name, [
      name.endsWith('.js') ? 'text/javascript' : 'text/css',
      data
    ]);
    sizes[name] = gzipSync(data).length;
  })
);
console.table(
  Object.fromEntries(
    Object.keys(sizes)
      .sort()
      .map(file => [file, {gzipBytes: sizes[file]}])
  )
);
const fixtures = [
  ['/simple.pdf', 'application/pdf', 'examples/static/simple.pdf'],
  [
    '/simple.docx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'examples/static/simple.docx'
  ],
  [
    '/thirds/pdfjs-dist/build/pdf.worker.min.mjs',
    'text/javascript',
    resolve(dir, 'thirds/pdfjs-dist/build/pdf.worker.min.mjs')
  ]
];
await Promise.all(
  fixtures.map(async ([url, mime, path]) => {
    files.set(url, [mime, await readFile(path)]);
  })
);
const monaco = 'thirds/monaco-editor/min/vs/';
const assets = await readdir(resolve(dir, monaco), {recursive: true});
await Promise.all(
  assets
    .filter(file => /\.(?:js|css|ttf)$/.test(file))
    .map(async file => {
      const mime = file.endsWith('.js')
        ? 'text/javascript'
        : file.endsWith('.css')
        ? 'text/css'
        : 'font/ttf';
      files.set('/' + monaco + file.replaceAll('\\', '/'), [
        mime,
        await readFile(resolve(dir, monaco, file))
      ]);
    })
);
for (const entry of entries) {
  files.set('/' + entry + '.html', [
    'text/html',
    '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="sdk.css">' +
      '<div id="root"></div><script src="' +
      entry +
      '"></script>'
  ]);
}

const server = createServer((request, response) => {
  if (request.url === '/favicon.ico') return response.writeHead(204).end();
  const file = files.get(request.url.split('?')[0]);
  if (!file) return response.writeHead(404).end();
  response.writeHead(200, {
    'Content-Type': file[0],
    'Cache-Control': 'no-store'
  });
  response.end(file[1]);
});

async function verify(browser, entry) {
  const page = await browser.newPage();
  const errors = [];
  const scripts = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('.js')) scripts.push(path.slice(1));
  });
  try {
    await page.goto(
      'http://127.0.0.1:' + server.address().port + '/' + entry + '.html'
    );
    await page.evaluate(async () => {
      const {embed} = amisRequire('amis/embed');
      const core = amisRequire('amis-core');
      await core.loadAsyncRenderersByType([
        'page',
        'form',
        'input-text',
        'button',
        'dialog',
        'crud',
        'table'
      ]);
      embed('#root', {
        type: 'page',
        body: {type: 'input-text', name: 'sample', value: 'ready'}
      });
    });
    await page.waitForSelector('input');
    const primary = entry === 'sdk.js' ? [entry, 'rest.js'] : [entry];
    assert.deepEqual(scripts, primary);
    await page.evaluate(async () => {
      const core = amisRequire('amis-core');
      await core.loadAllAsyncRenderers();
      const docs = await amisRequire('amis-formula').getFunctionsDoc();
      if (!docs.length) throw new Error('Missing formula docs');
      const types = [
        'chart',
        'grid-nav',
        'video',
        'json',
        'pdf-viewer',
        'office-viewer',
        'input-date',
        'table2'
      ];
      for (const type of types) {
        if (!core.resolveRenderer(type, {type})?.component)
          throw new Error('Missing renderer ' + type);
      }
      const container = document.createElement('div');
      document.body.appendChild(container);
      amisRequire('amis/embed').embed(container, {
        type: 'page',
        body: [
          {type: 'json', value: {sdk: 'ready'}},
          {type: 'markdown', value: '**Ready** [site](https://例子.测试)'},
          {
            type: 'chart',
            config: {animation: false, series: [{type: 'pie', data: [1, 2, 3]}]}
          },
          {type: 'office-viewer', src: '/simple.docx'},
          {type: 'pdf-viewer', src: '/simple.pdf'},
          {type: 'grid-nav', options: [{text: 'grid'}]}
        ]
      });
    });
    await page.waitForFunction(
      () =>
        document.querySelector('.markdown-body strong')?.textContent ===
          'Ready' &&
        document
          .querySelector('.markdown-body a')
          ?.getAttribute('href')
          ?.includes('xn--') &&
        document.querySelector('[_echarts_instance_] canvas') &&
        document.querySelector('.react-pdf__Page canvas') &&
        document
          .querySelector('.office-viewer')
          ?.textContent.includes('amis') &&
        document
          .querySelector('.react-json-view')
          ?.textContent.includes('ready') &&
        document.querySelector('.cxd-GridNavItem-text')?.textContent === 'grid'
    );
    console.log(entry, scripts.join(', '));
    if (entry === 'sdk-full.js') {
      assert.deepEqual(scripts, primary);
    } else {
      for (const chunk of [
        'charts.js',
        'json-view.js',
        'markdown.js',
        'office-viewer.js',
        'pdf-viewer.js'
      ]) {
        assert.ok(scripts.includes(chunk), 'Missing lazy chunk ' + chunk);
      }
    }
    // Monaco's loader and worker assets stay external in all variants.
    assert.ok(!scripts.some(file => file.includes('monaco-editor')));
    await page.evaluate(() => {
      const root = document.createElement('div');
      document.body.prepend(root);
      amisRequire('amis/embed').embed(root, {
        type: 'form',
        actions: [],
        body: [
          {type: 'editor', name: 'code', language: 'plaintext', value: 'ready'}
        ]
      });
    });
    await page.waitForFunction(() =>
      document
        .querySelector('.monaco-editor .view-lines')
        ?.textContent.includes('ready')
    );
    assert.ok(
      scripts.some(file => file.endsWith('monaco-editor/min/vs/loader.js'))
    );
    assert.ok(scripts.some(file => file.endsWith('editor/editor.main.js')));
    console.log(entry, 'Monaco loaded on demand');
    await verifyCustomHooks(page);
    console.log(entry, 'Custom renderer and update callbacks passed');
    assert.deepEqual(errors, []);
  } catch (error) {
    const state = await page.evaluate(() =>
      document.body.innerText.slice(0, 180)
    );
    throw new Error(
      [entry, error.message, ...errors, state, ...scripts].join('\n'),
      {cause: error}
    );
  } finally {
    await page.close();
  }
}

const browser = await launchBrowser();
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  for (const entry of entries) await verify(browser, entry);
} finally {
  await browser.close();
  server.close();
}

// Keep the 20% reduction relative to the recorded 1,216,241-byte React 18 SDK.
const initial = sizes['sdk.js'] + sizes['rest.js'];
console.log('Initial JS (gzip)', initial, 'bytes');
assert.ok(initial <= 972992, 'SDK initial JS gzip budget exceeded');
assert.ok(sizes['sdk-lite.js'] <= 972992, 'SDK lite gzip budget exceeded');
assert.ok(sizes['sdk.css'] <= 330000, 'SDK CSS gzip budget exceeded');
