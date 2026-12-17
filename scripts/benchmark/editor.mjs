// Run from the checkout to measure. Vite resolves the editor, renderers and
// formula library from that checkout. Production serves a pre-built demo.
import {parseArgs} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import {createServer, preview} from 'vite';
import {
  environment,
  launchBrowser,
  sampleOrder,
  save,
  summarize
} from './common.mjs';

const {values} = parseArgs({
  options: {
    out: {type: 'string'},
    baseline: {type: 'string'},
    production: {type: 'boolean'},
    rounds: {type: 'string', default: '1'}
  }
});

const rounds = Number(values.rounds);
if (!Number.isInteger(rounds) || rounds < 1)
  throw new Error('Invalid --rounds');
if (values.baseline && !values.production)
  throw new Error('--baseline requires --production');

async function openEditor(page, origin) {
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin === origin || ['data:', 'blob:'].includes(url.protocol)) {
      return request.continue();
    }
    return request.respond({status: 204});
  });
  await page.evaluateOnNewDocument(() => {
    const body = Array.from({length: 20}, (_, i) => ({
      label: 'Field ' + i,
      name: 'input' + i,
      type: 'input-text'
    }));
    localStorage.setItem(
      'editting_schema',
      JSON.stringify({
        type: 'page',
        title: 'Bench',
        body: [{type: 'form', body}]
      })
    );
  });
  // Vite re-optimizes dependencies on a cold start. Only collect timings after
  // a complete page load without invalidated modules.
  const errors = [];
  let stale = false;
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', res => {
    if (res.status() === 504 && res.url().includes('/.vite/')) stale = true;
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    errors.length = 0;
    stale = false;
    await page.goto(origin + '/packages/amis-editor/', {
      waitUntil: 'networkidle0',
      timeout: 90000
    });
    if (stale) continue;
    if (errors.length) throw new Error(errors.join('\n'));
    await page.waitForFunction(
      () => document.querySelectorAll('.ae-Main input[type=text]').length === 20
    );
    if (!errors.length) return errors;
    throw new Error(errors.join('\n'));
  }
  throw new Error('Vite failed to finish pre-bundling the editor');
}

// Only count the portion of a long task inside a measured interaction.
// Exclude the warmups, inspector preparation and synthetic mouse movement.
function startObserving() {
  const tasks = [];
  const record = entries => {
    for (const {startTime, duration} of entries) {
      tasks.push([startTime, startTime + duration]);
    }
  };
  const observer = new PerformanceObserver(list => record(list.getEntries()));
  observer.observe({type: 'longtask'});
  window.interactions = {preview: [], edit: [], drop: []};
  window.finishObserving = () => {
    record(observer.takeRecords());
    observer.disconnect();
    const results = {};
    for (const [name, windows] of Object.entries(window.interactions)) {
      let count = 0;
      let blockingMs = 0;
      for (const [start, end] of windows) {
        for (const [from, to] of tasks) {
          const overlap = Math.min(end, to) - Math.max(start, from);
          if (overlap > 50) {
            count++;
            blockingMs += overlap - 50;
          }
        }
      }
      results[name] = {actions: windows.length, count, blockingMs};
    }
    return results;
  };
}

async function switchModes() {
  const frame = () => new Promise(requestAnimationFrame);
  const previewMs = [],
    editMs = [];
  for (let i = 0; i < 24; i++) {
    const preview = i % 2 === 0;
    const button = Array.from(
      document.querySelectorAll('.header-action-btn')
    ).find(el => el.textContent.trim() === (preview ? '预览' : '编辑'));
    if (!button) throw new Error('Missing preview toggle');
    const start = performance.now();
    button.click();
    do {
      await frame();
      if (performance.now() - start > 5000)
        throw new Error('Editor switch timed out');
    } while (
      document.querySelector('.ae-Editor')?.classList.contains('preview') !==
        preview ||
      document.querySelectorAll('.ae-Main input[type=text]').length !== 20
    );
    await frame();
    if (i >= 4) {
      const end = performance.now();
      (preview ? previewMs : editMs).push(end - start);
      window.interactions[preview ? 'preview' : 'edit'].push([start, end]);
    }
  }
  return {previewMs, editMs};
}

async function reorder(page) {
  const position = index =>
    page.evaluate(i => {
      const field = document.querySelectorAll('.ae-Main input[type=text]')[i];
      const label = field.closest('[data-editor-id]').querySelector('label');
      const box = label.getBoundingClientRect();
      return {x: box.left + 90, y: box.top + box.height / 2, name: field.name};
    }, index);
  const dropMs = [];
  for (let i = 0; i < 11; i++) {
    // Selecting a field opens the inspector and can shift all coordinates.
    const field = await position(0);
    await page.mouse.click(field.x, field.y);
    await page.waitForFunction(() =>
      document
        .querySelector('.ae-Main input[type=text]')
        .closest('[draggable=true]')
    );
    // Let the inspector finish its layout transition before starting a drag.
    await delay(500);
    const [from, to] = await Promise.all([position(0), position(3)]);
    await page.evaluate(() => {
      window.dropStart = 0;
      document.addEventListener(
        'drop',
        () => {
          window.dropStart = performance.now();
        },
        {capture: true, once: true}
      );
    });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 10, from.y + 8, {steps: 4});
    await page.mouse.move(to.x, to.y, {steps: 20});
    await page.waitForSelector('.ae-Main .is-dragenter');
    await page.mouse.move(to.x + 2, to.y);
    await delay(150);
    await page.mouse.up();
    const ms = await page.evaluate(
      async (name, measured) => {
        const start = performance.now();
        while (performance.now() - start < 5000) {
          await new Promise(requestAnimationFrame);
          const inputs = document.querySelectorAll('.ae-Main input[type=text]');
          const saved = JSON.parse(localStorage.getItem('editting_schema'))
            .body[0].body;
          if (
            window.dropStart &&
            inputs.length === 20 &&
            inputs[2].name === name &&
            saved.length === 20 &&
            saved.every((item, i) => item.name === inputs[i].name)
          ) {
            const end = performance.now();
            if (measured)
              window.interactions.drop.push([window.dropStart, end]);
            return end - window.dropStart;
          }
        }
        throw new Error('Editor did not persist the reordered fields');
      },
      from.name,
      i > 0
    );
    if (i) dropMs.push(ms);
  }
  return dropMs;
}

function serveBuild(outDir) {
  return preview({
    configFile: false,
    build: {outDir},
    preview: {host: '127.0.0.1', port: 0, open: false},
    logLevel: 'error'
  });
}

async function measure(browser, server, result) {
  const page = await browser.newPage();
  try {
    const errors = await openEditor(
      page,
      'http://127.0.0.1:' + server.httpServer.address().port
    );
    await page.evaluate(startObserving);
    const modes = await page.evaluate(switchModes);
    const dropMs = await reorder(page);
    if (errors.length) throw new Error(errors.join('\n'));
    result.longTasks.push(await page.evaluate(() => window.finishObserving()));
    result.samples.push({...modes, dropMs});
  } finally {
    await page.close();
  }
}

const current = values.production
  ? await serveBuild('node_modules/.cache/amis-benchmark/editor')
  : await createServer({
      root: process.cwd(),
      server: {
        host: '127.0.0.1',
        port: 0,
        open: false,
        hmr: false,
        watch: {ignored: ['**/*']}
      },
      logLevel: 'error'
    });
const servers = {current};
let browser;
try {
  if (!values.production) await current.listen();
  if (values.baseline) servers.baseline = await serveBuild(values.baseline);
  browser = await launchBrowser(1440, 900);
  const report = await environment(browser);
  report.mode = values.production ? 'production' : 'development';
  report.rounds = rounds;
  const names = Object.keys(servers);
  const order = sampleOrder(names, rounds);
  if (values.baseline) report.order = order;
  // Keep the single-build report format used by earlier benchmarks.
  const results = values.baseline ? report : {current: report};
  for (const name of names) {
    results[name] ??= {};
    results[name].samples = [];
    results[name].longTasks = [];
  }
  for (const [i, builds] of order.entries()) {
    for (const name of builds) {
      await measure(browser, servers[name], results[name]);
      console.log('Round', i + 1, name);
    }
  }
  for (const name of names) {
    const result = results[name];
    result.summary = summarize(result.samples);
    if (!values.baseline && rounds === 1) result.samples = result.samples[0];
    console.log(name);
    console.table(result.summary);
  }
  await save(report, values.out);
} finally {
  await browser?.close();
  for (const server of Object.values(servers)) {
    if (server.close) await server.close();
    else server.httpServer.close();
  }
}
