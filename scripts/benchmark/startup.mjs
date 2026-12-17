// Include the initial script, CSS and the first renderer chunk in a browser
// navigation. The usual embed benchmark starts after the initial assets load.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {gzipSync} from 'node:zlib';
import {
  environment,
  launchBrowser,
  save,
  sampleOrder,
  summarize
} from './common.mjs';
import {setupPage, measurePage} from './scenarios.mjs';

const {values} = parseArgs({
  options: {
    baseline: {type: 'string'},
    sdk: {type: 'string', default: 'packages/amis/sdk'},
    rounds: {type: 'string', default: '6'},
    out: {type: 'string'}
  }
});
const rounds = Number(values.rounds);
if (!Number.isInteger(rounds) || rounds < 1)
  throw new Error('Invalid --rounds');

// Chrome uses bytes per second and milliseconds.
const network = {download: 1250000, upload: 625000, latency: 40};

async function prepare(dir, entry) {
  const names =
    entry === 'sdk.js' ? [entry, 'rest.js', 'sdk.css'] : [entry, 'sdk.css'];
  const buffers = await Promise.all(
    names.map(name => readFile(resolve(dir, name)))
  );
  const files = new Map(names.map((name, i) => [name, gzipSync(buffers[i])]));
  const sizes = Object.fromEntries(
    [...files].map(([name, file]) => [name, file.length])
  );
  const info = {
    sha256: createHash('sha256').update(Buffer.concat(buffers)).digest('hex'),
    files: sizes,
    gzipBytes: Object.values(sizes).reduce((a, b) => a + b, 0)
  };
  // Run in the page so a Puppeteer round-trip is never part of the measurement.
  const html =
    '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">' +
    '<link rel="stylesheet" href="sdk.css"><style>html,body,#root{margin:0;height:100%}</style><script src="' +
    entry +
    '"></script>' +
    '<div id="root"></div><script>(' +
    setupPage +
    ')();' +
    'window.ready = (' +
    measurePage +
    ')(false, 0);</script>';
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0].slice(1);
    res.setHeader('Cache-Control', 'no-store');
    if (!path) {
      return res
        .writeHead(200, {
          'Content-Type': 'text/html',
          'Content-Security-Policy':
            "default-src 'self' 'unsafe-eval' 'unsafe-inline' data: blob:"
        })
        .end(html);
    }
    const data = files.get(path);
    if (!data) return res.writeHead(404).end();
    res
      .writeHead(200, {
        'Content-Type': path.endsWith('.js')
          ? 'application/javascript'
          : 'text/css',
        'Content-Encoding': 'gzip',
        'Content-Length': data.length
      })
      .end(data);
  });
  return {server, info};
}

async function navigate(browser, {server, info}) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.setCacheEnabled(false);
    await page.emulateNetworkConditions(network);
    await page.goto('http://127.0.0.1:' + server.address().port + '/', {
      waitUntil: 'domcontentloaded'
    });
    const result = await page.evaluate(async () => {
      const timing = await window.ready;
      const files = performance
        .getEntriesByType('resource')
        .filter(e => /\.(js|css)$/.test(new URL(e.name).pathname))
        .map(e => [new URL(e.name).pathname.slice(1), e.encodedBodySize]);
      return {timing, files};
    });
    assert.deepEqual(errors, []);
    assert.equal(result.files.length, Object.keys(info.files).length);
    assert.deepEqual(Object.fromEntries(result.files), info.files);
    assert.ok(result.timing.navigationMs >= result.timing.pageMountMs);
    return result.timing;
  } finally {
    await page.close();
  }
}

const builds = {};
if (values.baseline) builds.baseline = await prepare(values.baseline, 'sdk.js');
builds.current = await prepare(values.sdk, 'sdk.js');
builds.lite = await prepare(values.sdk, 'sdk-lite.js');
const names = Object.keys(builds);
const browser = await launchBrowser();
try {
  const report = {
    ...(await environment(browser)),
    network,
    rounds,
    order: sampleOrder(names, rounds)
  };
  for (const name of names) {
    const {info, server} = builds[name];
    report[name] = {...info, samples: []};
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  for (const name of [...names].reverse())
    await navigate(browser, builds[name]);
  for (const order of report.order) {
    for (const name of order) {
      const sample = await navigate(browser, builds[name]);
      report[name].samples.push(sample);
      console.log(name, sample);
    }
  }
  for (const name of names) {
    const run = report[name];
    run.summary = summarize(run.samples);
  }
  console.table(
    Object.fromEntries(names.map(name => [name, report[name].summary]))
  );
  await save(report, values.out);
} finally {
  for (const {server} of Object.values(builds)) server.close();
  await browser.close();
}
