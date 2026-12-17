import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {
  environment,
  launchBrowser,
  save,
  sampleOrder,
  summarize
} from './common.mjs';
import {
  setupPage,
  mountTable,
  scrollTable,
  unmountTable,
  trackDialogReferences,
  measureForm,
  measureExpressions,
  measurePage
} from './scenarios.mjs';

const {values} = parseArgs({
  options: {
    'baseline': {type: 'string'},
    'upgrade': {type: 'string'},
    'sdk': {type: 'string', default: 'packages/amis/sdk'},
    'renderer': {type: 'string', default: 'crud'},
    'table-only': {type: 'boolean'},
    'rounds': {type: 'string', default: '5'},
    'memory': {type: 'boolean'},
    'dialog-opens': {type: 'string'},
    'heap-samples': {type: 'string'},
    'out': {type: 'string'}
  }
});
const rounds = Number(values.rounds);
if (!Number.isInteger(rounds) || rounds < 1) {
  throw new Error('--rounds must be a positive integer');
}
if (!['crud', 'table'].includes(values.renderer)) {
  throw new Error('--renderer must be crud or table');
}

const dialogOpens = Number(values['dialog-opens'] ?? 50);
const heapSamples = new Set(values['heap-samples']?.split(',').map(Number));
if (!values.memory && (values['dialog-opens'] || values['heap-samples'])) {
  throw new Error('Dialog profiling requires --memory');
}
for (const n of [dialogOpens, ...heapSamples]) {
  if (!Number.isInteger(n) || n < 10 || n > dialogOpens || n % 10) {
    throw new Error(
      'Dialog counts must be multiples of 10 up to --dialog-opens'
    );
  }
}

async function readSdk(path) {
  const [js, css, rest] = await Promise.all(
    ['sdk.js', 'sdk.css', 'rest.js'].map(name => readFile(resolve(path, name)))
  );
  return {
    js,
    css,
    rest,
    info: {
      sha256: createHash('sha256')
        .update(js)
        .update(rest)
        .update(css)
        .digest('hex'),
      gzipBytes: gzipSync(js).length + gzipSync(rest).length,
      cssGzipBytes: gzipSync(css).length
    }
  };
}

// Serve the SDK on loopback. Transferring rest.js over the debugger protocol
// would add a large base64 conversion to every measured async module load.
function serveSdk(sdk, errors) {
  const files = new Map([
    [
      '/',
      [
        'text/html',
        '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="sdk.css">' +
          '<style>html,body,#root{margin:0;height:100%}</style>' +
          '<div id="root"></div><script src="sdk.js"></script>'
      ]
    ],
    ['/sdk.js', ['application/javascript', sdk.js]],
    ['/rest.js', ['application/javascript', sdk.rest]],
    ['/sdk.css', ['text/css', sdk.css]]
  ]);
  return createServer((request, response) => {
    const path = request.url.split('?')[0];
    const file = files.get(path);
    if (!file) {
      if (request.headers['sec-fetch-dest'] === 'script') {
        errors.push('Missing script ' + path);
      }
      response.writeHead(204).end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': file[0],
      'Cache-Control': 'no-store',
      'Content-Security-Policy':
        "default-src 'self' 'unsafe-eval' 'unsafe-inline' data: blob:"
    });
    response.end(file[1]);
  });
}

async function heapUsage(page, client) {
  await client.send('HeapProfiler.collectGarbage');
  const [{JSHeapUsedSize}, {nodes, jsEventListeners}] = await Promise.all([
    page.metrics(),
    client.send('Memory.getDOMCounters')
  ]);
  return {JSHeapUsedSize, nodes, jsEventListeners};
}

// Discard raw heap contents after aggregation. Sizes are V8 shallow bytes,
// not retained sizes. Enable this only in a separate, untimed memory probe.
async function heapTypes(client) {
  const chunks = [];
  const onChunk = ({chunk}) => chunks.push(chunk);
  client.on('HeapProfiler.addHeapSnapshotChunk', onChunk);
  try {
    await client.send('HeapProfiler.takeHeapSnapshot', {reportProgress: false});
  } finally {
    client.off('HeapProfiler.addHeapSnapshotChunk', onChunk);
  }
  const {nodes, snapshot} = JSON.parse(chunks.join(''));
  const {node_fields: fields, node_types: types} = snapshot.meta;
  const type = fields.indexOf('type');
  const size = fields.indexOf('self_size');
  const totals = Object.create(null);
  for (let i = 0; i < nodes.length; i += fields.length) {
    const name = types[type][nodes[i + type]];
    const bucket = (totals[name] ??= {count: 0, bytes: 0});
    bucket.count++;
    bucket.bytes += nodes[i + size];
  }
  return totals;
}

async function measure(browser, sdk, scenario = 'timing') {
  const page = await browser.newPage();
  const errors = [];
  const server = serveSdk(sdk, errors);
  page.on('pageerror', error => errors.push(error.message));
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    await page.setCacheEnabled(false);
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    await page.evaluate(setupPage);
    if (scenario.endsWith('Unmount')) {
      const client = await page.createCDPSession();
      if (scenario === 'dialogUnmount') {
        await page.evaluate(trackDialogReferences);
        await page.evaluate(measurePage);
        await page.evaluate(() => amisRequire('amis-core').clearStoresCache());
      } else {
        await page.evaluate(unmountTable, scenario === 'quickEditUnmount');
      }
      // Let deferred callbacks finish. Read weak references only after GC.
      await delay(600);
      const heap = await heapUsage(page, client);
      const refs = await page.evaluate(() =>
        window.bench.dialogReferences
          ? window.bench.dialogReferences()
          : {retained: !!window.bench.firstRow.deref()}
      );
      if (errors.length) throw new Error('SDK error');
      return {...heap, ...refs};
    }
    if (scenario === 'dialogMemory') {
      // Keep forced GC out of the timed runs. Sample the same mounted page.
      const client = await page.createCDPSession();
      const snapshots = [];
      await page.exposeFunction('sampleHeap', async opens => {
        const sample = {opens, ...(await heapUsage(page, client))};
        if (heapSamples.has(opens)) sample.types = await heapTypes(client);
        snapshots.push(sample);
        if (opens % 100 === 0)
          console.log(
            'GC after dialogs',
            opens,
            sample.JSHeapUsedSize,
            sample.nodes,
            sample.jsEventListeners
          );
      });
      await page.evaluate(measurePage, true, dialogOpens);
      if (errors.length || snapshots.length !== dialogOpens / 10) {
        throw new Error('Invalid dialog samples');
      }
      return snapshots;
    }
    const table = await page.evaluate(mountTable, values.renderer);
    const before = await page.metrics();
    const scroll = await page.evaluate(scrollTable);
    const after = await page.metrics();
    const tableMetrics = {
      ...table,
      ...scroll,
      scrollTaskMs: (after.TaskDuration - before.TaskDuration) * 1000,
      scrollScriptMs: (after.ScriptDuration - before.ScriptDuration) * 1000
    };
    if (errors.length) throw new Error('SDK error');
    if (values['table-only']) return tableMetrics;
    // Recreate the document so table work and lazy modules cannot prime the form.
    await page.reload();
    await page.evaluate(setupPage);
    const form = await page.evaluate(measureForm);
    const expressions = await page.evaluate(measureExpressions);
    await page.reload();
    await page.evaluate(setupPage);
    const composite = await page.evaluate(measurePage);
    if (errors.length) throw new Error('SDK error');
    return {...tableMetrics, ...form, ...expressions, ...composite};
  } catch (error) {
    throw new Error([error.message, ...errors].join('\n'), {cause: error});
  } finally {
    server.close();
    await page.close();
  }
}

if (values.upgrade && !values.baseline) {
  throw new Error('--upgrade requires --baseline');
}
const sdks = {};
if (values.baseline) sdks.baseline = await readSdk(values.baseline);
if (values.upgrade) sdks.upgrade = await readSdk(values.upgrade);
sdks.current = await readSdk(values.sdk);
// The entire dialog loop runs inside one page.evaluate call, including animations.
const browser = await launchBrowser(
  1280,
  800,
  Math.max(420000, dialogOpens * 1500)
);
try {
  const report = {
    ...(await environment(browser)),
    renderer: values.renderer,
    rounds
  };
  const names = Object.keys(sdks);
  for (const name of names) {
    report[name] = {...sdks[name].info, samples: []};
  }
  report.order = sampleOrder(names, rounds);
  for (let i = 0; i <= rounds; i++) {
    for (const name of i ? report.order[i - 1] : [...names].reverse()) {
      const metrics = await measure(browser, sdks[name]);
      console.log(i ? 'Round ' + i : 'Warmup', name, summarize([metrics]));
      if (i) report[name].samples.push(metrics);
    }
    if (i) await save(report, values.out);
  }
  for (const name of names) {
    report[name].summary = {
      ...summarize(report[name].samples),
      gzipBytes: report[name].gzipBytes
    };
    if (values.memory) {
      for (const scenario of [
        'dialogMemory',
        'dialogUnmount',
        'plainUnmount',
        'quickEditUnmount'
      ]) {
        report[name][scenario] = await measure(browser, sdks[name], scenario);
        console.log(name, scenario, 'after GC');
        console.table(report[name][scenario]);
      }
    }
  }
  const rows = {};
  for (const [key, current] of Object.entries(report.current.summary)) {
    const baseline = report.baseline?.summary[key];
    rows[key] = {
      ...(baseline == null ? {} : {baseline: baseline.toFixed(2)}),
      ...(report.upgrade
        ? {upgrade: report.upgrade.summary[key].toFixed(2)}
        : {}),
      current: current.toFixed(2),
      ...(baseline
        ? {change: ((current / baseline - 1) * 100).toFixed(1) + '%'}
        : {})
    };
  }
  console.table(rows);
  await save(report, values.out);
} finally {
  await browser.close();
}
